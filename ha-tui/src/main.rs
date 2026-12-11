mod app;
mod config;
mod ha;
mod model;
mod ui;

use anyhow::Result;
use crossterm::{
    event::{DisableMouseCapture, EnableMouseCapture, Event},
    execute,
    terminal::{disable_raw_mode, enable_raw_mode, EnterAlternateScreen, LeaveAlternateScreen},
    ExecutableCommand,
};
use futures::StreamExt;
use ratatui::{backend::CrosstermBackend, Terminal};
use std::io;
use tokio::sync::mpsc;

fn restore_terminal() {
    let _ = execute!(io::stdout(), LeaveAlternateScreen, DisableMouseCapture);
    let _ = disable_raw_mode();
}

#[tokio::main]
async fn main() -> Result<()> {
    let cli = config::parse_cli();
    if cli.help {
        println!("{}", config::HELP);
        return Ok(());
    }
    let cfg = config::Config::load(&cli)?;
    let (tx, mut rx) = mpsc::unbounded_channel::<app::ActionJob>();
    let mut app = app::App::new(cfg, tx)?;
    app.refresh(false).await;

    if cli.dump {
        println!("{}", app.dump_text());
        return Ok(());
    }
    if cli.render {
        return render_test(&mut app);
    }

    enable_raw_mode()?;
    let mut stdout = io::stdout();
    stdout.execute(EnterAlternateScreen)?;
    stdout.execute(EnableMouseCapture)?;
    let backend = CrosstermBackend::new(stdout);
    let mut terminal = Terminal::new(backend)?;

    struct Guard;
    impl Drop for Guard {
        fn drop(&mut self) {
            restore_terminal();
        }
    }
    let _guard = Guard;
    std::panic::set_hook(Box::new(|info| {
        restore_terminal();
        eprintln!("panic : {info}");
    }));

    let mut events = crossterm::event::EventStream::new();
    let mut tick = tokio::time::interval(std::time::Duration::from_secs(app.cfg.poll_secs));
    tick.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Skip);
    loop {
        if app.quit {
            break;
        }
        tokio::select! {
            ev = events.next() => {
                match ev {
                    Some(Ok(Event::Key(k))) => app.key(k),
                    _ => {}
                }
                if app.force_refresh || app.force_hist {
                    let hist = app.force_hist;
                    app.force_refresh = false;
                    app.force_hist = false;
                    app.refresh(hist).await;
                }
            }
            _ = tick.tick() => {
                app.refresh(false).await;
            }
            job = rx.recv() => {
                if let Some(job) = job {
                    if let Err(e) = job.client.call_service(&job.domain, &job.service, job.data).await {
                        app.error = Some(format!("{} : {e:#}", job.label));
                    }
                }
            }
            _ = tokio::signal::ctrl_c() => break,
        }
        terminal.draw(|f| ui::draw(f, &mut app))?;
    }
    Ok(())
}

fn render_test(app: &mut app::App) -> Result<()> {
    use ratatui::backend::TestBackend;
    let mut term = Terminal::new(TestBackend::new(150, 44))?;
    for t in 0..app::TABS.len() {
        app.tab = t;
        term.draw(|f| ui::draw(f, app))?;
        println!("══════ Onglet {} : {} ══════", t + 1, app::TABS[t]);
        let buf = term.backend().buffer();
        let area = buf.area();
        for y in 0..area.height {
            let mut line = String::new();
            for x in 0..area.width {
                line.push_str(buf[(x, y)].symbol());
            }
            println!("{}", line.trim_end());
        }
        println!();
    }
    Ok(())
}