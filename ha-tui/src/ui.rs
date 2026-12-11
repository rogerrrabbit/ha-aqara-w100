use crate::app::{App, HeatRow, TABS};
use crate::model::{Model, Zone};
use ratatui::{
    layout::{Alignment, Constraint, Layout, Rect},
    style::{Color, Modifier, Style},
    text::{Line, Span},
    widgets::{Block, BorderType, Borders, Clear, Paragraph},
    Frame,
};

fn title() -> Style {
    Style::default().fg(Color::Cyan).add_modifier(Modifier::BOLD)
}

fn ok(s: impl Into<String>) -> Line<'static> {
    Line::from(s.into()).style(Style::default().fg(Color::Green))
}
fn warn(s: impl Into<String>) -> Line<'static> {
    Line::from(s.into()).style(Style::default().fg(Color::Yellow))
}
fn bad(s: impl Into<String>) -> Line<'static> {
    Line::from(s.into()).style(Style::default().fg(Color::Red))
}
fn dim(s: impl Into<String>) -> Line<'static> {
    Line::from(s.into()).style(Style::default().fg(Color::DarkGray))
}
fn val(s: impl Into<String>) -> Line<'static> {
    Line::from(s.into()).style(Style::default().fg(Color::White).add_modifier(Modifier::BOLD))
}

fn card<'a>(title: &str, lines: Vec<Line<'a>>, selected: bool) -> Paragraph<'a> {
    let border = if selected {
        Style::default().fg(Color::Cyan)
    } else {
        Style::default().fg(Color::DarkGray)
    };
    Paragraph::new(lines).block(
        Block::new()
            .title(format!(" {title} "))
            .borders(Borders::ALL)
            .border_type(BorderType::Rounded)
            .border_style(border),
    )
}

fn cell(s: &str, w: usize) -> String {
    format!("{s:<w$}")
}

fn spark(data: &[u64]) -> String {
    const B: [char; 8] = ['▁', '▂', '▃', '▄', '▅', '▆', '▇', '█'];
    if data.is_empty() {
        return String::new();
    }
    let max = data.iter().copied().max().unwrap_or(1).max(1);
    data.iter()
        .map(|v| B[(*v as f64 / max as f64 * 7.0) as usize])
        .collect()
}

fn bar(pct: f64, width: usize) -> String {
    let filled = (pct / 100.0 * width as f64).round().clamp(0.0, width as f64) as usize;
    format!(
        "{}{}",
        "█".repeat(filled),
        "░".repeat(width.saturating_sub(filled))
    )
}

fn fmt1(o: Option<f64>, unit: &str) -> String {
    o.map(|v| format!("{v:.1} {unit}"))
        .unwrap_or_else(|| "—".into())
}

fn fmt0(o: Option<f64>, unit: &str) -> String {
    o.map(|v| format!("{v:.0} {unit}"))
        .unwrap_or_else(|| "—".into())
}

fn zone_of<'a>(m: &'a Model, eid: &str) -> Option<&'a Zone> {
    m.zones.iter().find(|z| {
        z.vtherm.as_deref() == Some(eid)
            || z.w100.as_deref() == Some(eid)
            || z.radiators.iter().any(|r| r.sw == eid)
    })
}

pub fn draw(f: &mut Frame, app: &mut App) {
    let root = f.area();
    let chunks = Layout::vertical([Constraint::Length(3), Constraint::Min(1), Constraint::Length(1)])
        .split(root);
    tabs(f, chunks[0], app);
    match app.tab {
        0 => accueil(f, chunks[1], app),
        1 => chauffage(f, chunks[1], app),
        2 => energie(f, chunks[1], app),
        3 => medias(f, chunks[1], app),
        _ => systeme(f, chunks[1], app),
    }
    statusbar(f, chunks[2], app);
    if app.help {
        help_overlay(f, root);
    }
}

fn tabs(f: &mut Frame, area: Rect, app: &App) {
    let titles: Vec<Line> = TABS
        .iter()
        .enumerate()
        .map(|(i, t)| Line::from(format!(" {} {} ", i + 1, t)))
        .collect();
    let w = ratatui::widgets::Tabs::new(titles)
        .select(app.tab)
        .divider(" │ ")
        .highlight_style(
            Style::default()
                .fg(Color::Yellow)
                .add_modifier(Modifier::BOLD | Modifier::UNDERLINED),
        );
    f.render_widget(w, area);
}

fn sp(s: impl Into<String>, style: Style) -> Span<'static> {
    Span::styled(s.into(), style)
}

fn trend_line(label: &str, pct: f64) -> Line<'static> {
    let (arrow, st) = if pct > 5.0 {
        ("^", Style::default().fg(Color::Red))
    } else if pct < -5.0 {
        ("v", Style::default().fg(Color::Green))
    } else {
        ("→", Style::default().fg(Color::DarkGray))
    };
    Line::from(format!("{label} : {arrow} {pct:+.0} %")).style(st)
}

/// Petit pictogramme ASCII (3 lignes) selon le code météo.
fn weather_art(code: Option<&str>) -> ([&'static str; 3], Style) {
    let y = Style::default().fg(Color::Yellow);
    let g = Style::default().fg(Color::Gray);
    let b = Style::default().fg(Color::LightBlue);
    let w = Style::default().fg(Color::White);
    let d = Style::default().fg(Color::DarkGray);
    match code.unwrap_or("") {
        "sunny" | "clear-night" => (["\\ | /", "- O -", "/ | \\"], y),
        "partlycloudy" => (["\\ | /", "  _  ", "( )__"], y),
        "cloudy" => (["  ___  ", " ( )__ ", "(_____)"], g),
        "rainy" | "pouring" => (["  ___  ", " ( )__ ", " \\ \\ \\ "], b),
        "snowy" | "blizzard" => (["  ___  ", " ( )__ ", " * * * "], w),
        "thunderstorm" => (["  ___  ", " ( )__ ", " / / / "], y),
        "foggy" => (["______", "______", "______"], d),
        "windy" | "windy-variant" => ([" ~~~ ", " ~~~ ", " ~~~ "], g),
        _ => (["", "", ""], d),
    }
}

fn statusbar(f: &mut Frame, area: Rect, app: &App) {
    let gray = Style::default().fg(Color::DarkGray);
    let mut l = Line::from(vec![
        sp(format!(" {}", TABS[app.tab]), gray),
        sp(format!(" · {} entités", app.states.len()), gray),
    ]);
    if let Some(d) = app.last_fetch {
        l.push_span(sp(format!(" · MAJ {}", d.format("%H:%M:%S")), gray));
    }
    if app.loading {
        l.push_span(sp(" · chargement…", gray));
    }
    if let Some(e) = &app.error {
        l.push_span(sp(format!(" ✗ {e}"), Style::default().fg(Color::Red)));
    } else if !app.status.is_empty() {
        l.push_span(sp(format!(" ✓ {}", app.status), Style::default().fg(Color::Green)));
    }
    l.push_span(sp("   ? aide · q quitte", gray));
    f.render_widget(Paragraph::new(l), area);
}

fn help_overlay(f: &mut Frame, area: Rect) {
    let w = 66u16.min(area.width.saturating_sub(4));
    let h = 20u16.min(area.height.saturating_sub(2));
    let r = Rect {
        x: area.x + (area.width - w) / 2,
        y: area.y + (area.height - h) / 2,
        width: w,
        height: h,
    };
    f.render_widget(Clear, r);
    let lines = vec![
        Line::from("Aide — ha-tui").style(title()),
        dim("─".repeat(40)),
        Line::from("Tab / Maj+Tab   onglet suivant / précédent"),
        Line::from("1…5             aller directement à l'onglet"),
        Line::from("↑ ↓ (z s)       naviguer dans la liste"),
        Line::from("Entrée          mode chauf. : chauffe/off · radiateur : oscillation"),
        Line::from("                  média : lecture/pause"),
        Line::from("← → (- +)       chauf. : consigne ±0,5 °C · média : volume ±5 %"),
        Line::from("m               muet / restore (média)"),
        Line::from("r               rafraîchir les états"),
        Line::from("h               rafraîchir l'historique (courbe, kWh du jour)"),
        Line::from("?               cette aide"),
        Line::from("q / Échap       quitter"),
    ];
    f.render_widget(
        Paragraph::new(lines).block(
            Block::new()
                .borders(Borders::ALL)
                .border_type(BorderType::Rounded)
                .title(" aide ")
                .title_alignment(Alignment::Center),
        ),
        r,
    );
}


fn accueil(f: &mut Frame, area: Rect, app: &App) {
    let m = &app.model;
    let n_alert = (m.alerts.len() as u16 + 2).min(8);
    let rows = Layout::vertical([Constraint::Min(6), Constraint::Length(n_alert)]).split(area);
    let grid = Layout::vertical([Constraint::Ratio(1, 2); 2]).split(rows[0]);
    let r1 = Layout::horizontal([Constraint::Ratio(1, 3); 3]).split(grid[0]);
    let r2 = Layout::horizontal([Constraint::Ratio(1, 3); 3]).split(grid[1]);

    // Extérieur
    let (art, ast) = weather_art(m.weather_code.as_deref());
    let (air_txt, air_st) = match m.air_index {
        Some(i) => {
            let (v, _) = crate::model::air_verdict(i);
            let st = if i <= 50.0 {
                Style::default().fg(Color::Green)
            } else if i <= 100.0 {
                Style::default().fg(Color::Yellow)
            } else {
                Style::default().fg(Color::Red)
            };
            (format!("air : {:.0} · {v}", i), st)
        }
        None => ("air : —".to_string(), Style::default().fg(Color::DarkGray)),
    };
    let mut ext: Vec<(String, Style)> = vec![
        (
            format!("{} · {}", fmt1(m.outdoor_temp, "°C"), m.weather.as_deref().unwrap_or("—")),
            Style::default().fg(Color::White),
        ),
        ("─".repeat(18), Style::default().fg(Color::DarkGray)),
        (
            format!("vent {} ({})", fmt1(m.wind, "m/s"), m.wind_dir.as_deref().unwrap_or("—")),
            Style::default(),
        ),
        (format!("humidité {}", fmt1(m.humidity_out, "%")), Style::default()),
        (format!("nuages {} · UV {}", fmt0(m.cloud, "%"), fmt0(m.uv, "")), Style::default()),
        (
            format!("pluie {} · dès {}", fmt0(m.rain_chance, "%"), m.next_rain.as_deref().unwrap_or("—")),
            Style::default(),
        ),
        (air_txt, air_st),
        (
            format!("☂ parapluie : {}", if m.umbrella { "oui" } else { "non" }),
            if m.umbrella {
                Style::default().fg(Color::Yellow)
            } else {
                Style::default().fg(Color::DarkGray)
            },
        ),
    ];
    if let Some(a) = &m.weather_alert {
        let st = match a.as_str() {
            "verte" => Color::Green,
            "jaune" => Color::Yellow,
            "orange" => Color::Rgb(255, 140, 0),
            _ => Color::Red,
        };
        ext.push((format!("⚠ alerte météo : {a}"), Style::default().fg(st)));
    }
    let mut extl: Vec<Line> = Vec::new();
    for (i, (txt, st)) in ext.iter().enumerate() {
        if i < art.len() && !art[i].is_empty() {
            extl.push(Line::from(vec![sp(art[i], ast), sp(format!(" {txt}"), *st)]));
        } else {
            extl.push(Line::from(txt.clone()).style(*st));
        }
    }
    f.render_widget(card("Extérieur", extl, false), r1[0]);

    // Intérieur
    let mut interior = Vec::new();
    for z in &m.zones {
        let temp = z
            .vtherm
            .as_ref()
            .and_then(|e| app.state(e))
            .and_then(|s| s.fattr("current_temperature"))
            .map(|v| format!("{v:.1} °C"))
            .unwrap_or_else(|| "—".into());
        let heating = m.heating_zones.contains(&z.name);
        let mut l = Line::from(vec![sp(
            format!("  {:<8}", z.name),
            Style::default().fg(Color::White),
        )]);
        l.push_span(sp(format!("{temp:>7}"), Style::default().fg(Color::White)));
        if let Some(h) = z
            .humidity
            .as_ref()
            .and_then(|e| app.state(e))
            .map(|s| s.state.clone())
        {
            l.push_span(sp(format!("  {h} %"), Style::default().fg(Color::Gray)));
        }
        if heating {
            l.push_span(sp("  ● chauffe", Style::default().fg(Color::Red)));
        }
        let cur = z
            .vtherm
            .as_ref()
            .and_then(|e| app.state(e))
            .and_then(|s| s.fattr("current_temperature"));
        let set = z
            .vtherm
            .as_ref()
            .and_then(|e| app.state(e))
            .and_then(|s| s.fattr("temperature"));
        let hum_f = z
            .humidity
            .as_ref()
            .and_then(|e| app.state(e))
            .and_then(|s| s.state.parse::<f64>().ok());
        let marks = crate::model::comfort_marks(cur, set, hum_f);
        if !marks.is_empty() {
            l.push_span(sp(
                format!("  {}", marks.iter().map(|(l, _)| *l).collect::<Vec<_>>().join("·")),
                Style::default().fg(Color::Yellow),
            ));
        }
        interior.push(l);
    }
    f.render_widget(card("Intérieur", interior, false), r1[1]);

    // Énergie
    let mut energy = vec![
        val(format!("Linky {}", fmt0(m.linky_now_w, "W"))),
        dim("──────────────────"),
        Line::from(format!("aujourd'hui {}", fmt1(m.today_kwh, "kWh"))),
        Line::from(format!("carbone {}", fmt0(m.carbon, "g/kWh"))),
        Line::from(format!("fossile {}", fmt0(m.fossil_pct, "%"))),
        Line::from(format!("tension {}", fmt0(m.linky_volt, "V"))),
    ];
    if let Some(t) = m.trend_24h {
        energy.push(trend_line("24 h", t));
    }
    if let Some(t) = m.trend_30d {
        energy.push(trend_line("30 j", t));
    }
    if let (Some(ps), Some(k)) = (m.period_start, m.kwh_since) {
        let lbl = format!("depuis le {}", ps.format("%-d %b"));
        energy.push(match m.cost_since {
            Some(c) => Line::from(format!("{lbl} : {k:.0} kWh · {c:.2} €")),
            None => Line::from(format!("{lbl} : {k:.0} kWh")),
        });
    }
    if let Some(k) = m.kwh_proj {
        energy.push(match m.cost_proj {
            Some(c) => Line::from(format!("facture proj. : {c:.2} € ({k:.0} kWh)")),
            None => Line::from(format!("proj. période : {k:.0} kWh")),
        });
    }
    f.render_widget(card("Énergie", energy, false), r1[2]);

    // Chauffage
    let mut heat = vec![val(if m.heating_zones.is_empty() {
        "au repos".to_string()
    } else {
        format!("chauffe : {}", m.heating_zones.join(", "))
    })];
    heat.push(dim("──────────────────"));
    heat.push(Line::from(format!(
        "radiateurs {}/{} · {:.0} W",
        m.heating_on, m.heating_total, m.heating_w
    )));
    if let Some(l) = m.power_limit_w {
        heat.push(Line::from(format!("limite {:.0} W", l)));
        if l > 0.0 {
            let pct = ((m.heating_w / l) * 100.0).round().clamp(0.0, 100.0) as usize;
            let filled = pct * 10 / 100;
            let bar = "▰".repeat(filled) + &"▱".repeat(10 - filled);
            let st = if pct == 0 {
                Style::default().fg(Color::DarkGray)
            } else {
                Style::default().fg(Color::Yellow)
            };
            heat.push(Line::from(format!("niveau : {bar} {pct} %")).style(st));
        }
    }
    f.render_widget(card("Chauffage", heat, false), r2[0]);

    // Maison
    let n_home = m.persons.iter().filter(|(_, h)| *h).count();
    let (hart, hast) = if n_home > 0 {
        ([" __ ", " _/ \\_ ", "| ** |", "|____|"], Style::default().fg(Color::Yellow))
    } else {
        ([" __ ", " _/ \\_ ", "|    |", "|____|"], Style::default().fg(Color::DarkGray))
    };
    let mut t: Vec<(String, Style)> = Vec::new();
    for (name, home) in &m.persons {
        t.push(if *home {
            (format!("{name} : à la maison"), Style::default().fg(Color::Green))
        } else {
            (format!("{name} : absent"), Style::default().fg(Color::DarkGray))
        });
    }
    t.push(if m.windows_open.is_empty() {
        ("fenêtres fermées".to_string(), Style::default())
    } else {
        (
            format!("fenêtres ouvertes : {}", m.windows_open.join(", ")),
            Style::default().fg(Color::Yellow),
        )
    });
    t.push((format!("médias : {} en lecture", m.media_playing), Style::default()));
    let mut maison: Vec<Line> = Vec::new();
    for (i, line) in hart.iter().enumerate() {
        let (txt, st) = t.get(i).cloned().unwrap_or_default();
        maison.push(Line::from(vec![sp(*line, hast), sp(format!(" {txt}"), st)]));
    }
    for (txt, st) in t.iter().skip(hart.len()) {
        maison.push(Line::from(txt.clone()).style(*st));
    }
    maison.push(Line::from(format!(
        "=> {}",
        if n_home == 0 {
            "maison vide".to_string()
        } else {
            format!("{n_home} à la maison")
        }
    ))
    .style(if n_home > 0 {
        Style::default().fg(Color::Green)
    } else {
        Style::default().fg(Color::DarkGray)
    }));
    f.render_widget(card("Maison", maison, false), r2[1]);

    // Divers
    let mut divers = vec![Line::from(format!(
        "lever {} · coucher {}",
        m.sun_rise.as_deref().unwrap_or("—"),
        m.sun_set.as_deref().unwrap_or("—")
    ))];
    divers.push(dim("──────────────────"));
    divers.push(Line::from(format!(
        "sauvegarde {}",
        m.backup_state.as_deref().unwrap_or("—")
    )));
    divers.push(Line::from(format!("OneDrive {}", m.onedrive.as_deref().unwrap_or("—"))));
    divers.push(Line::from(format!(
        "mises à jour : {}/{}",
        m.updates_pending, m.updates_total
    )));
    f.render_widget(card("Divers", divers, false), r2[2]);

    // Alertes
    let mut alerts: Vec<Line> = if m.alerts.is_empty() {
        vec![ok("✓ aucun problème détecté")]
    } else {
        m.alerts
            .iter()
            .map(|a| {
                if a.warn {
                    warn(format!("!  {}", a.msg))
                } else {
                    bad(format!("✗  {}", a.msg))
                }
            })
            .collect()
    };
    alerts.truncate(6);
    f.render_widget(card("Alertes", alerts, false), rows[1]);
}

const COLW: [usize; 8] = [9, 23, 10, 6, 16, 8, 9, 9];

fn window_state(app: &App, z: &Zone) -> Option<String> {
    let needle = z.name.to_lowercase();
    app.states.iter().find(|s| {
        s.entity_id.starts_with("binary_sensor.")
            && s.entity_id.contains(&needle)
            && (s.entity_id.contains("window") || s.entity_id.contains("fenetre"))
    }).map(|s| s.state.clone())
}

fn chauffage(f: &mut Frame, area: Rect, app: &App) {
    let m = &app.model;
    let rows = Layout::vertical([Constraint::Length(1), Constraint::Length(1), Constraint::Min(3)])
        .split(area);
    let gray = Style::default().fg(Color::Gray);
    let mut strip = Line::from(vec![sp(
        format!(
            " Extérieur {} {}",
            fmt1(m.outdoor_temp, "°C"),
            m.weather.as_deref().unwrap_or("—")
        ),
        gray,
    )]);
    strip.push_span(sp("  ·  ", Style::default().fg(Color::DarkGray)));
    strip.push_span(sp(
        if m.heating_zones.is_empty() {
            "au repos".to_string()
        } else {
            format!("chauffe : {}", m.heating_zones.join(", "))
        },
        if m.heating_zones.is_empty() {
            gray
        } else {
            Style::default().fg(Color::Red)
        },
    ));
    strip.push_span(sp(
        format!(
            "  ·  radiateurs {}/{} · {:.0} W",
            m.heating_on, m.heating_total, m.heating_w
        ),
        gray,
    ));
    if let Some(l) = m.power_limit_w {
        strip.push_span(sp(format!("  ·  limite {:.0} W", l), gray));
    }
    f.render_widget(Paragraph::new(strip), rows[0]);

    let header = Line::from(vec![
        sp(cell("Pièce", COLW[0]), title()),
        sp(cell("Élément", COLW[1]), title()),
        sp(cell("Mode", COLW[2]), title()),
        sp(cell("Temp", COLW[3]), title()),
        sp(cell("Consigne", COLW[4]), title()),
        sp(cell("Puiss.", COLW[5]), title()),
        sp(cell("Fenêtre", COLW[6]), title()),
        sp(cell("Auj.", COLW[7]), title()),
    ]);
    f.render_widget(Paragraph::new(header), rows[1]);

    let sel = app.heat_ts.selected().unwrap_or(0);
    let visible = rows[2].height as usize;
    let offset = sel.saturating_sub(visible.saturating_sub(2));
    let body: Vec<Line> = app
        .heat_rows
        .iter()
        .enumerate()
        .skip(offset)
        .take(visible)
        .map(|(i, row)| heat_line(app, m, row, i == sel))
        .collect();
    f.render_widget(Paragraph::new(body), rows[2]);
}

fn heat_line(app: &App, m: &Model, row: &HeatRow, selected: bool) -> Line<'static> {
    let marker = if selected { "►" } else { " " };
    let base = Style::default();
    let mut spans: Vec<Span> = Vec::new();
    match row {
        HeatRow::Header(name) => {
            let kwh = m
                .zone_kwh
                .iter()
                .find(|(n, _)| n == name)
                .and_then(|(_, v)| *v);
            spans.push(sp(
                format!("{} {}", marker, cell(name, COLW[0])),
                Style::default().fg(Color::Cyan).add_modifier(Modifier::BOLD),
            ));
            for i in 1..7 {
                spans.push(sp(cell("", COLW[i]), base));
            }
            spans.push(sp(
                cell(
                    &kwh.map(|v| format!("{v:.1} kWh")).unwrap_or_default(),
                    COLW[7],
                ),
                Style::default().fg(Color::Yellow),
            ));
        }
        HeatRow::Vtherm(eid) | HeatRow::W100(eid) => {
            let z = zone_of(m, eid);
            let s = app.state(eid);
            let piece = z.map(|z| z.name.clone()).unwrap_or_default();
            let elem = if matches!(row, HeatRow::W100(_)) { "W100" } else { "Thermostat" };
            let mode = s.map(|s| s.state.clone()).unwrap_or_else(|| "—".into());
            let heating = s.and_then(|s| s.sattr("hvac_action")) == Some("heating");
            let temp = s
                .and_then(|s| s.fattr("current_temperature"))
                .map(|v| format!("{v:.1}"))
                .unwrap_or_else(|| "—".into());
            let consigne = match (s.and_then(|s| s.fattr("temperature")), s.and_then(|s| s.sattr("preset_mode"))) {
                (Some(t), Some(p)) => format!("{t:.1} · {p}"),
                (Some(t), None) => format!("{t:.1}"),
                _ => "—".into(),
            };
            let fen = z.and_then(|z| window_state(app, z)).map(|st| match st.as_str() {
                "on" => "ouverte".to_string(),
                "off" => "fermée".to_string(),
                _ => "?".into(),
            });
            spans.push(sp(format!("{}{}", marker, cell(&piece, COLW[0])), base));
            spans.push(sp(cell(elem, COLW[1]), Style::default().fg(Color::White)));
            spans.push(sp(
                cell(
                    &if heating { format!("▲ {mode}") } else { mode.clone() },
                    COLW[2],
                ),
                if heating {
                    Style::default().fg(Color::Red)
                } else if mode == "off" {
                    Style::default().fg(Color::DarkGray)
                } else {
                    Style::default().fg(Color::Green)
                },
            ));
            spans.push(sp(cell(&temp, COLW[3]), Style::default().fg(Color::White)));
            spans.push(sp(cell(&consigne, COLW[4]), Style::default().fg(Color::White)));
            spans.push(sp(cell("—", COLW[5]), Style::default().fg(Color::DarkGray)));
            let fen_style = match fen.as_deref() {
                Some("ouverte") => Style::default().fg(Color::Red),
                Some(_) => Style::default().fg(Color::DarkGray),
                None => Style::default().fg(Color::DarkGray),
            };
            spans.push(sp(cell(&fen.unwrap_or_default(), COLW[6]), fen_style));
            spans.push(sp(cell("", COLW[7]), base));
        }
        HeatRow::Rad(sw) => {
            let z = zone_of(m, sw);
            let r = z.and_then(|z| z.radiators.iter().find(|r| r.sw == *sw));
            let s = app.state(sw);
            let on = s.map(|s| s.is("on")).unwrap_or(false);
            let pw = r
                .and_then(|r| r.power.as_ref())
                .and_then(|e| app.state(e))
                .map(|s| format!("{} W", s.state))
                .unwrap_or_else(|| "—".into());
            spans.push(sp(
                format!("{}{}", marker, cell(&z.map(|z| z.name.clone()).unwrap_or_default(), COLW[0])),
                base,
            ));
            spans.push(sp(
                cell(&r.map(|r| r.name.clone()).unwrap_or_default(), COLW[1]),
                Style::default().fg(Color::White),
            ));
            spans.push(sp(
                cell(if on { "● ON" } else { "○ off" }, COLW[2]),
                if on {
                    Style::default().fg(Color::Green)
                } else {
                    Style::default().fg(Color::DarkGray)
                },
            ));
            for i in 3..5 {
                spans.push(sp(cell("", COLW[i]), base));
            }
            spans.push(sp(cell(&pw, COLW[5]), Style::default().fg(Color::Cyan)));
            spans.push(sp(cell("", COLW[6]), base));
            spans.push(sp(cell("", COLW[7]), base));
        }
        HeatRow::Sched(eid) => {
            let friendly = m
                .schedulers
                .iter()
                .find(|(e, _)| e == eid)
                .map(|(_, f)| f.clone())
                .unwrap_or_else(|| eid.to_string());
            let on = app.state(eid).map(|s| s.is("on")).unwrap_or(false);
            spans.push(sp(format!("{}{}", marker, cell("", COLW[0])), base));
            spans.push(sp(cell(&friendly, COLW[1]), Style::default().fg(Color::White)));
            spans.push(sp(
                cell(if on { "● ON" } else { "○ off" }, COLW[2]),
                if on {
                    Style::default().fg(Color::Green)
                } else {
                    Style::default().fg(Color::DarkGray)
                },
            ));
            for i in 3..8 {
                spans.push(sp(cell("", COLW[i]), base));
            }
        }
    }
    let line = Line::from(spans);
    if selected {
        line.style(Style::default().bg(Color::DarkGray))
    } else {
        line
    }
}

fn energie(f: &mut Frame, area: Rect, app: &App) {
    let m = &app.model;
    let rows =
        Layout::vertical([Constraint::Ratio(1, 2), Constraint::Length(4), Constraint::Min(4)])
            .split(area);
    let top = Layout::horizontal([Constraint::Ratio(1, 2); 2]).split(rows[0]);

    let mut linky = vec![
        val(format!("{}", fmt0(m.linky_now_w, "W"))),
        dim("────────────────────────"),
    ];
    let s = spark(&m.power_series);
    if !s.is_empty() {
        linky.push(Line::from(s).style(Style::default().fg(Color::Cyan)));
    }
    if let Some((mn, avg, mx)) = m.power_min_avg_max {
        linky.push(Line::from(format!(
            "min {} · moy {} · max {} W",
            mn as i64,
            avg as i64,
            mx as i64
        )));
    }
    linky.push(Line::from(format!("aujourd'hui {}", fmt1(m.today_kwh, "kWh"))));
    linky.push(Line::from(format!(
        "tarif {}",
        m.linky_tarif.as_deref().unwrap_or("—")
    )));
    if let (Some(ps), Some(k)) = (m.period_start, m.kwh_since) {
        let lbl = format!("depuis le {}", ps.format("%-d %b"));
        linky.push(match m.cost_since {
            Some(c) => Line::from(format!("{lbl} : {k:.0} kWh · {c:.2} €")),
            None => Line::from(format!("{lbl} : {k:.0} kWh")),
        });
    }
    if let Some(d) = m.days_left {
        linky.push(match m.cost_proj {
            Some(c) => Line::from(format!("facture proj. (J-{d}) : {c:.2} €")),
            None => Line::from(format!("fin de période : J-{d}")),
        });
    }
    f.render_widget(card("Linky", linky, false), top[0]);

    let net = vec![
        val(format!("carbone {}", fmt0(m.carbon, "gCO₂/kWh"))),
        dim("────────────────────────"),
        Line::from(format!("fossile {}", fmt0(m.fossil_pct, "%"))),
        Line::from(format!("tension {}", fmt0(m.linky_volt, "V"))),
        Line::from(format!("soutirés {}", fmt0(m.linky_sinsts_va, "VA"))),
        Line::from(format!("souscription {}", fmt0(m.linky_pref_kva, "kVA"))),
    ];
    f.render_widget(card("Réseau", net, false), top[1]);

    let mut kwh = Line::from(vec![]);
    for (name, v) in &m.zone_kwh {
        kwh.push_span(sp(
            format!(
                "  {} {}",
                name,
                v.map(|x| format!("{x:.1} kWh")).unwrap_or_else(|| "—".into())
            ),
            Style::default().fg(Color::White),
        ));
        kwh.push_span(sp("  ·", Style::default().fg(Color::DarkGray)));
    }
    let total: f64 = m.zone_kwh.iter().filter_map(|(_, v)| *v).sum();
    kwh.push_span(sp(
        format!("   total {:.1} kWh", total),
        Style::default().fg(Color::Yellow).add_modifier(Modifier::BOLD),
    ));
    f.render_widget(card("Chauffage aujourd'hui", vec![kwh], false), rows[1]);

    let mut rads: Vec<Line> = Vec::new();
    for z in &m.zones {
        for r in &z.radiators {
            let st = app
                .state(&r.sw)
                .map(|s| s.state.clone())
                .unwrap_or_else(|| "—".into());
            let pw = r
                .power
                .as_ref()
                .and_then(|e| app.state(e))
                .map(|s| s.state.clone())
                .unwrap_or_else(|| "—".into());
            rads.push(Line::from(vec![
                sp(format!("  {:<22}", r.name), Style::default().fg(Color::White)),
                sp(format!("{:>5} W", pw), Style::default().fg(Color::Cyan)),
                sp(
                    if st == "on" { "  ● " } else { "  ○ " },
                    if st == "on" {
                        Style::default().fg(Color::Green)
                    } else {
                        Style::default().fg(Color::DarkGray)
                    },
                ),
            ]));
        }
    }
    if rads.is_empty() {
        rads.push(dim("  aucun radiateur déclaré"));
    }
    f.render_widget(card("Radiateurs", rads, false), rows[2]);
}

fn medias(f: &mut Frame, area: Rect, app: &App) {
    let m = &app.model;
    let grid = Layout::vertical([Constraint::Ratio(1, 3); 3]).split(area);
    for (row_i, row_area) in grid.into_iter().enumerate() {
        let cols = Layout::horizontal([Constraint::Ratio(1, 2); 2]).split(*row_area);
        for (col_i, col_area) in cols.into_iter().enumerate() {
            let idx = row_i * 2 + col_i;
            let Some(eid) = m.media.get(idx) else { continue };
            let Some(s) = app.state(eid) else { continue };
            let selected = idx == app.media_sel;
            let state_style = match s.state.as_str() {
                "playing" => Style::default().fg(Color::Green),
                "paused" | "buffering" => Style::default().fg(Color::Yellow),
                "off" | "standby" => Style::default().fg(Color::DarkGray),
                "unavailable" | "unknown" => Style::default().fg(Color::Red),
                _ => Style::default().fg(Color::White),
            };
            let vol = s.fattr("volume_level").unwrap_or(0.0) * 100.0;
            let muted = s
                .attributes
                .get("is_volume_muted")
                .and_then(|v| v.as_bool())
                .unwrap_or(false);
            let mut lines = vec![
                Line::from(s.state.clone()).style(state_style.add_modifier(Modifier::BOLD)),
                dim("──────────────────"),
                Line::from(format!("{} {} %", bar(vol, 20), vol as i64)),
            ];
            if muted {
                lines.push(warn("muet"));
            }
            if let Some(src) = s.sattr("source") {
                lines.push(dim(src.to_string()));
            }
            f.render_widget(card(s.friendly(), lines, selected), *col_area);
        }
    }
    if m.media.is_empty() {
        f.render_widget(card("Médias", vec![dim("aucun média disponible")], false), area);
    }
}

fn systeme(f: &mut Frame, area: Rect, app: &App) {
    let m = &app.model;
    let grid = Layout::vertical([Constraint::Ratio(1, 2); 2]).split(area);
    let r1 = Layout::horizontal([Constraint::Ratio(1, 3); 3]).split(grid[0]);
    let r2 = Layout::horizontal([Constraint::Ratio(1, 3); 3]).split(grid[1]);

    let mut services = Vec::new();
    services.push(match m.wan_ok {
        Some(true) => ok(format!("WAN ok ({})", m.wan_ip.as_deref().unwrap_or("—"))),
        Some(false) => bad("WAN KO"),
        None => dim("WAN —"),
    });
    services.push(match m.rpi_power_ok {
        Some(true) => ok("alimentation RPi ok"),
        Some(false) => bad("alimentation RPi en défaut"),
        None => dim("alimentation RPi —"),
    });
    services.push(match (m.z2m_ok, &m.z2m_version) {
        (Some(true), Some(v)) => ok(format!("Zigbee2MQTT {v}")),
        (Some(false), _) => bad("Zigbee2MQTT KO"),
        _ => dim("Zigbee2MQTT —"),
    });
    services.push(match m.ssh_up {
        Some(true) => ok(format!(
            "SSH up · CPU {:.0} % · RAM {:.0} %",
            m.ssh_cpu.unwrap_or(0.0),
            m.ssh_mem.unwrap_or(0.0)
        )),
        Some(false) => bad("SSH KO"),
        None => dim("SSH —"),
    });
    services.push(match m.mosq_up {
        Some(true) => ok(format!(
            "Mosquitto · CPU {:.0} % · RAM {:.0} %",
            m.mosq_cpu.unwrap_or(0.0),
            m.mosq_mem.unwrap_or(0.0)
        )),
        Some(false) => bad("Mosquitto KO"),
        None => dim("Mosquitto —"),
    });
    f.render_widget(card("Services", services, false), r1[0]);

    let mut backups = vec![Line::from(format!(
        "dernière : {}",
        m.backup_last
            .map(|d| d.format("%d/%m %H:%M").to_string())
            .unwrap_or_else(|| "—".into())
    ))];
    backups.push(Line::from(format!(
        "prochaine : {}",
        m.backup_next
            .map(|d| d.format("%d/%m %H:%M").to_string())
            .unwrap_or_else(|| "—".into())
    )));
    backups.push(Line::from(format!(
        "état : {}",
        m.backup_state.as_deref().unwrap_or("—")
    )));
    backups.push(Line::from(format!(
        "OneDrive : {}",
        m.onedrive.as_deref().unwrap_or("—")
    )));
    f.render_widget(card("Sauvegardes", backups, false), r1[1]);

    let mut updates = vec![Line::from(format!(
        "{} en attente sur {}",
        m.updates_pending, m.updates_total
    ))];
    if m.updates_pending > 0 {
        updates.push(warn("pensez à mettre à jour"));
    } else {
        updates.push(ok("à jour"));
    }
    f.render_widget(card("Mises à jour", updates, false), r1[2]);

    let mut unavail: Vec<Line> = m
        .unavailable_groups
        .iter()
        .map(|(g, n)| warn(format!("{g} ({n})")))
        .collect();
    if unavail.is_empty() {
        unavail.push(ok("aucune entité indisponible"));
    }
    f.render_widget(card("Indisponibles", unavail, false), r2[0]);

    let mut air = Vec::new();
    for (name, v) in &m.air {
        air.push(Line::from(format!("{name} : {v}")));
    }
    air.push(dim("──────────────────"));
    air.push(Line::from(format!(
        "lever {} · coucher {}",
        m.sun_rise.as_deref().unwrap_or("—"),
        m.sun_set.as_deref().unwrap_or("—")
    )));
    f.render_widget(card("Air & soleil", air, false), r2[1]);

    let mut people = Vec::new();
    for (name, home) in &m.persons {
        people.push(if *home {
            ok(format!("{name} : à la maison"))
        } else {
            dim(format!("{name} : absent"))
        });
    }
    for (name, state) in &m.trackers {
        people.push(dim(format!("{name} : {state}")));
    }
    f.render_widget(card("Personnes", people, false), r2[2]);
}