use crate::config::Config;
use crate::ha::{HaClient, HaState};
use crate::model::{self, HistData, Model};
use anyhow::Result;
use chrono::{DateTime, Local};
use crossterm::event::{KeyCode, KeyEvent, KeyModifiers};
use ratatui::widgets::TableState;
use serde_json::{json, Value};
use std::collections::HashMap;
use tokio::sync::mpsc;

pub const TABS: [&str; 5] = ["Accueil", "Chauffage", "Énergie", "Médias", "Système"];

#[derive(Clone)]
pub struct ActionJob {
    pub client: HaClient,
    pub domain: String,
    pub service: String,
    pub data: Value,
    pub label: String,
}

pub enum HeatRow {
    Header(String),
    Vtherm(String),
    W100(String),
    Rad(String),
    Sched(String),
}

pub struct App {
    pub cfg: Config,
    pub client: HaClient,
    pub states: Vec<HaState>,
    pub hist: HistData,
    pub model: Model,
    pub tab: usize,
    pub heat_rows: Vec<HeatRow>,
    pub heat_ts: TableState,
    pub media_sel: usize,
    pub status: String,
    pub error: Option<String>,
    pub last_fetch: Option<DateTime<Local>>,
    pub loading: bool,
    pub quit: bool,
    pub help: bool,
    pub force_refresh: bool,
    pub force_hist: bool,
    tx: mpsc::UnboundedSender<ActionJob>,
}

impl App {
    pub fn new(cfg: Config, tx: mpsc::UnboundedSender<ActionJob>) -> Result<App> {
        let client = HaClient::new(&cfg.url, &cfg.token)?;
        let (billing_day, price_kwh) = (cfg.billing_day, cfg.price_kwh);
        let mut app = App {
            cfg,
            client,
            states: Vec::new(),
            hist: HistData::default(),
            model: model::build(
                &[],
                &HistData::default(),
                &[],
                billing_day,
                price_kwh,
            ),
            tab: 0,
            heat_rows: Vec::new(),
            heat_ts: TableState::default(),
            media_sel: 0,
            status: String::new(),
            error: None,
            last_fetch: None,
            loading: false,
            quit: false,
            help: false,
            force_refresh: false,
            force_hist: false,
            tx,
        };
        app.recompute();
        Ok(app)
    }

    pub fn state(&self, eid: &str) -> Option<&HaState> {
        self.states.iter().find(|s| s.entity_id == eid)
    }

    pub fn recompute(&mut self) {
        self.model = model::build(
            &self.states,
            &self.hist,
            &self.cfg.admin_persons,
            self.cfg.billing_day,
            self.cfg.price_kwh,
        );
        self.heat_rows = Vec::new();
        for z in &self.model.zones {
            self.heat_rows.push(HeatRow::Header(z.name.clone()));
            if let Some(e) = &z.vtherm {
                self.heat_rows.push(HeatRow::Vtherm(e.clone()));
            }
            if let Some(e) = &z.w100 {
                self.heat_rows.push(HeatRow::W100(e.clone()));
            }
            for r in &z.radiators {
                self.heat_rows.push(HeatRow::Rad(r.sw.clone()));
            }
        }
        if !self.model.schedulers.is_empty() {
            self.heat_rows.push(HeatRow::Header("Programmateurs".into()));
            for (e, _) in &self.model.schedulers {
                self.heat_rows.push(HeatRow::Sched(e.clone()));
            }
        }
        if let Some(i) = self.heat_ts.selected() {
            if i >= self.heat_rows.len() {
                self.heat_ts.select(None);
            }
        } else {
            self.move_heat(1);
        }
        if self.media_sel >= self.model.media.len() {
            self.media_sel = 0;
        }
    }

    pub async fn refresh(&mut self, force_hist: bool) {
        self.loading = true;
        match self.client.states().await {
            Ok(st) => {
                self.states = st;
                self.last_fetch = Some(Local::now());
                self.error = None;
                self.recompute();
            }
            Err(e) => {
                self.error = Some(format!("Home Assistant injoignable : {e:#}"));
            }
        }
        self.loading = false;
        let hist_due = self
            .hist
            .fetched
            .map(|f| (Local::now() - f).num_seconds() >= self.cfg.history_secs as i64)
            .unwrap_or(true);
        if force_hist || hist_due {
            if let Err(e) = self.refresh_history().await {
                if self.error.is_none() {
                    self.error = Some(format!("historique indisponible : {e:#}"));
                }
            }
        }
    }

    pub async fn refresh_history(&mut self) -> Result<()> {
        let start = Local::now().format("%Y-%m-%dT00:00:00").to_string();
        let mut ids: Vec<String> = vec![
            "sensor.zlinky_tic_ccasn".into(),
            "sensor.zlinky_tic_east".into(),
        ];
        for z in &self.model.zones {
            if let Some(e) = &z.energy {
                ids.push(e.clone());
            }
        }
        let raw = self.client.history(&start, &ids).await?;
        let mut power = raw.get("sensor.zlinky_tic_ccasn").cloned().unwrap_or_default();
        power.sort_by_key(|p| p.0);
        let mut totals: HashMap<String, (f64, f64, String)> = HashMap::new();
        for eid in &ids {
            if let (Some(pts), Some(s)) = (raw.get(eid), self.state(eid)) {
                if let (Some(first), Some(last)) = (pts.first(), pts.last()) {
                    if let Some(unit) = s.unit() {
                        totals.insert(eid.clone(), (first.1, last.1, unit.to_string()));
                    }
                }
            }
        }
        let hourly_change = self
            .client
            .statistics_change(
                "sensor.zlinky_tic_east",
                &(Local::now() - chrono::Duration::days(62))
                    .format("%Y-%m-%dT%H:%M:%S")
                    .to_string(),
                "hour",
            )
            .await
            .unwrap_or_default();
        self.hist = HistData {
            power,
            totals,
            hourly_change,
            fetched: Some(Local::now()),
        };
        self.recompute();
        Ok(())
    }
}

impl App {
    fn move_heat(&mut self, d: i64) {
        let n = self.heat_rows.len();
        if n == 0 {
            return;
        }
        let mut i = self.heat_ts.selected().unwrap_or(0) as i64;
        for _ in 0..n {
            i = (i + d).rem_euclid(n as i64);
            if !matches!(self.heat_rows[i as usize], HeatRow::Header(_)) {
                break;
            }
        }
        self.heat_ts.select(Some(i as usize));
    }

    fn move_media(&mut self, d: i64) {
        let n = self.model.media.len();
        if n == 0 {
            return;
        }
        self.media_sel = (self.media_sel as i64 + d).rem_euclid(n as i64) as usize;
    }

    fn dispatch(&mut self, domain: &str, service: &str, data: Value, label: String, msg: impl Into<String>) {
        let job = ActionJob {
            client: self.client.clone(),
            domain: domain.into(),
            service: service.into(),
            data,
            label: label.clone(),
        };
        self.status = msg.into();
        let _ = self.tx.send(job);
    }
}

impl App {
    fn move_nav(&mut self, d: i64) {
        match self.tab {
            3 => self.move_media(d),
            _ => self.move_heat(d),
        }
    }
}

impl App {
    fn activate(&mut self) {
        match self.tab {
            1 => self.activate_heat(),
            3 => self.activate_media(),
            _ => {}
        }
    }

    fn activate_heat(&mut self) {
        let Some(row) = self.heat_ts.selected().and_then(|i| self.heat_rows.get(i)) else {
            return;
        };
        let eid = match row {
            HeatRow::Vtherm(e) | HeatRow::W100(e) | HeatRow::Rad(e) | HeatRow::Sched(e) => e,
            HeatRow::Header(_) => return,
        };
        let Some(s) = self.state(eid) else { return };
        if s.entity_id.starts_with("climate.") {
            let to = if s.is("heat") { "off" } else { "heat" };
            let label = s.friendly().to_string();
            self.dispatch(
                "climate",
                "set_hvac_mode",
                json!({"entity_id": eid, "hvac_mode": to}),
                label,
                format!("mode {to}"),
            );
        } else {
            let label = s.friendly().to_string();
            self.dispatch(
                "switch",
                "toggle",
                json!({"entity_id": eid}),
                label,
                "oscillation basculée",
            );
        }
    }

    fn adjust(&mut self, dir: f64) {
        match self.tab {
            1 => {
                let Some(row) = self.heat_ts.selected().and_then(|i| self.heat_rows.get(i)) else {
                    return;
                };
                let eid = match row {
                    HeatRow::Vtherm(e) | HeatRow::W100(e) => e,
                    _ => return,
                };
                let Some(s) = self.state(eid) else { return };
                let cur = s.fattr("temperature").unwrap_or(19.0);
                let step = s.fattr("target_temp_step").unwrap_or(0.5);
                let min = s.fattr("min_temp").unwrap_or(5.0);
                let max = s.fattr("max_temp").unwrap_or(30.0);
                let nv = ((cur + dir * step).clamp(min, max) * 10.0).round() / 10.0;
                let label = s.friendly().to_string();
                self.dispatch(
                    "climate",
                    "set_temperature",
                    json!({"entity_id": eid, "temperature": nv}),
                    label,
                    format!("consigne {:.1} °C", nv),
                );
            }
            3 => {
                let Some(eid) = self.model.media.get(self.media_sel).cloned() else {
                    return;
                };
                let Some(s) = self.state(&eid) else { return };
                let cur = s.fattr("volume_level").unwrap_or(0.0);
                let p = ((cur * 100.0).round() + dir * 5.0).clamp(0.0, 100.0);
                // epsilon : l'intégration heos tronque int(v*100)
                let level = if p >= 100.0 { 1.0 } else { (p + 0.5) / 100.0 };
                let label = s.friendly().to_string();
                self.dispatch(
                    "media_player",
                    "volume_set",
                    json!({"entity_id": eid, "volume_level": level}),
                    label,
                    format!("volume {} %", p as i64),
                );
            }
            _ => {}
        }
    }
}

impl App {
    fn activate_media(&mut self) {
        let Some(eid) = self.model.media.get(self.media_sel).cloned() else {
            return;
        };
        let Some(s) = self.state(&eid) else { return };
        let label = s.friendly().to_string();
        self.dispatch(
            "media_player",
            "play_pause",
            json!({"entity_id": eid}),
            label,
            "lecture/pause",
        );
    }

    fn mute(&mut self) {
        if self.tab != 3 {
            return;
        }
        let Some(eid) = self.model.media.get(self.media_sel).cloned() else {
            return;
        };
        let muted = self
            .state(&eid)
            .and_then(|s| s.attributes.get("is_volume_muted"))
            .and_then(|v| v.as_bool())
            .unwrap_or(false);
        let label = self
            .state(&eid)
            .map(|s| s.friendly().to_string())
            .unwrap_or_default();
        let msg = if muted { "son rétabli" } else { "muet" };
        self.dispatch(
            "media_player",
            "volume_mute",
            json!({"entity_id": eid, "is_volume_muted": !muted}),
            label,
            msg,
        );
    }

    pub fn key(&mut self, k: KeyEvent) {
        if self.help && !matches!(k.code, KeyCode::Char('q') | KeyCode::Char('?') | KeyCode::Esc | KeyCode::F(1)) {
            self.help = false;
            return;
        }
        match (k.code, k.modifiers) {
            (KeyCode::Char('q'), _) | (KeyCode::Esc, _) | (KeyCode::Char('c'), KeyModifiers::CONTROL) => self.quit = true,
            (KeyCode::Tab, _) => self.tab = (self.tab + 1) % TABS.len(),
            (KeyCode::BackTab, _) => self.tab = (self.tab + TABS.len() - 1) % TABS.len(),
            (KeyCode::Char(c), _) if ('1'..='5').contains(&c) => self.tab = (c as u8 - b'1') as usize,
            (KeyCode::Up, _) | (KeyCode::Char('z'), _) | (KeyCode::Char('k'), _) => self.move_nav(-1),
            (KeyCode::Down, _) | (KeyCode::Char('s'), _) | (KeyCode::Char('j'), _) => self.move_nav(1),
            (KeyCode::Left, _) | (KeyCode::Char('-'), _) => self.adjust(-1.0),
            (KeyCode::Right, _) | (KeyCode::Char('+'), _) | (KeyCode::Char('='), _) => self.adjust(1.0),
            (KeyCode::Enter, _) | (KeyCode::Char(' '), _) => self.activate(),
            (KeyCode::Char('m'), _) => self.mute(),
            (KeyCode::Char('r'), _) => self.force_refresh = true,
            (KeyCode::Char('h'), _) | (KeyCode::Char('H'), _) => self.force_hist = true,
            (KeyCode::Char('?'), _) | (KeyCode::F(1), _) => self.help = !self.help,
            _ => {}
        }
    }
}

impl App {
    pub fn dump_text(&self) -> String {
        let m = &self.model;
        let f1 = |o: Option<f64>, u: &str| {
            o.map(|v| format!("{v:.1} {u}"))
                .unwrap_or_else(|| "—".into())
        };
        let mut s = String::new();
        s.push_str(&format!("LA DOMANIALE — résumé terminal ({})\n", self.cfg.url));
        s.push_str(&format!(
            "entités {} · états MAJ {} · historique MAJ {}\n\n",
            self.states.len(),
            self.last_fetch
                .map(|d| d.format("%H:%M:%S").to_string())
                .unwrap_or_else(|| "—".into()),
            self.hist
                .fetched
                .map(|d| d.format("%H:%M").to_string())
                .unwrap_or_else(|| "—".into()),
        ));
        s.push_str("── EXTÉRIEUR ──\n");
        s.push_str(&format!(
            "{} · {} · vent {} ({}) · humidité {}\n",
            f1(m.outdoor_temp, "°C"),
            m.weather.as_deref().unwrap_or("—"),
            f1(m.wind, "m/s"),
            m.wind_dir.as_deref().unwrap_or("—"),
            f1(m.humidity_out, "%"),
        ));
        s.push_str(&format!(
            "nuages {} · UV {} · pluie {} (prochaine {})\n",
            f1(m.cloud, "%"),
            m.uv.map(|v| format!("{v:.0}")).unwrap_or_else(|| "—".into()),
            f1(m.rain_chance, "%"),
            m.next_rain.as_deref().unwrap_or("—"),
        ));
        s.push_str(&format!("alerte météo {}\n", m.weather_alert.as_deref().unwrap_or("aucune")));
        if let Some(i) = m.air_index {
            let (v, _) = model::air_verdict(i);
            s.push_str(&format!("air : {:.0} · {}\n", i, v));
        }
        s.push_str(&format!(
            "parapluie aujourd'hui : {}\n\n",
            if m.umbrella { "oui" } else { "non" }
        ));
        s.push_str("── INTÉRIEUR ──\n");
        for z in &m.zones {
            let cur = z
                .vtherm
                .as_ref()
                .and_then(|e| self.state(e))
                .and_then(|s| s.fattr("current_temperature"));
            let set = z
                .vtherm
                .as_ref()
                .and_then(|e| self.state(e))
                .and_then(|s| s.fattr("temperature"));
            let hum_f = z
                .humidity
                .as_ref()
                .and_then(|e| self.state(e))
                .and_then(|s| s.state.parse::<f64>().ok());
            let temp = cur.map(|v| format!("{v:.1} °C")).unwrap_or_else(|| "—".into());
            let hum = hum_f.map(|v| format!("{v:.0}")).unwrap_or_else(|| "—".into());
            let marks = model::comfort_marks(cur, set, hum_f);
            let mark = if marks.is_empty() {
                String::new()
            } else {
                format!(" · {}", marks.iter().map(|(l, _)| *l).collect::<Vec<_>>().join(" · "))
            };
            s.push_str(&format!("  {:<9} {} · {} %{}\n", z.name, temp, hum, mark));
        }
        s.push('\n');
        s.push_str("── ÉNERGIE ──\n");
        s.push_str(&format!(
            "Linky {} · aujourd'hui {} · carbone {} · fossile {}\n",
            f1(m.linky_now_w, "W"),
            f1(m.today_kwh, "kWh"),
            f1(m.carbon, "g/kWh"),
            f1(m.fossil_pct, "%"),
        ));
        if let Some(t) = m.trend_24h {
            s.push_str(&format!("  tendance 24 h : {:+.0} %\n", t));
        }
        if let Some(t) = m.trend_30d {
            s.push_str(&format!("  tendance 30 j : {:+.0} %\n", t));
        }
        if let (Some(ps), Some(k)) = (m.period_start, m.kwh_since) {
            let lbl = ps.format("%-d %b").to_string();
            match m.cost_since {
                Some(c) => s.push_str(&format!("  depuis le {lbl} : {k:.0} kWh · {c:.2} €\n")),
                None => s.push_str(&format!("  depuis le {lbl} : {k:.0} kWh\n")),
            }
        }
        if let Some(k) = m.kwh_proj {
            match (m.cost_proj, m.days_left) {
                (Some(c), Some(d)) => {
                    s.push_str(&format!("  facture projetée (J-{d}) : {c:.2} € · {k:.0} kWh\n"))
                }
                (Some(c), None) => s.push_str(&format!("  facture projetée : {c:.2} € · {k:.0} kWh\n")),
                (None, _) => s.push_str(&format!("  projection fin de période : {k:.0} kWh\n")),
            }
        }
        s.push_str(&format!(
            "radiateurs en marche {} · {:.0} W · limite {}\n",
            m.heating_on,
            m.heating_w,
            m.power_limit_w.map(|v| format!("{v:.0} W")).unwrap_or_else(|| "—".into()),
        ));
        if let Some((mn, avg, mx)) = m.power_min_avg_max {
            s.push_str(&format!("  puissance du jour : min {} · moy {} · max {} W\n", mn as i64, avg as i64, mx as i64));
        }
        for (name, kwh) in &m.zone_kwh {
            s.push_str(&format!(
                "  zone {} : {} kWh auj.\n",
                name,
                kwh.map(|v| format!("{v:.1}")).unwrap_or_else(|| "—".into())
            ));
        }
        s.push('\n');
        s.push_str("── CHAUFFAGE ──\n");
        s.push_str(&format!(
            "en chauffe : {}\n",
            if m.heating_zones.is_empty() {
                "rien".to_string()
            } else {
                m.heating_zones.join(", ")
            },
        ));
        for (_, friendly) in &m.schedulers {
            s.push_str(&format!("  {}\n", friendly));
        }
        s.push('\n');
        s.push_str("── MÉDIAS ──\n");
        for eid in &m.media {
            if let Some(st) = self.state(eid) {
                s.push_str(&format!(
                    "  {:<22} {:<12} {}\n",
                    st.friendly(),
                    st.state,
                    st.sattr("source").unwrap_or("")
                ));
            }
        }
        s.push('\n');
        s.push_str("── MAISON ──\n");
        for (name, home) in &m.persons {
            s.push_str(&format!(
                "  {} : {}\n",
                name,
                if *home { "à la maison" } else { "absent" }
            ));
        }
        let n_home = m.persons.iter().filter(|(_, h)| *h).count();
        s.push_str(&format!(
            "  => {} à la maison\n",
            if n_home == 0 {
                "maison vide".to_string()
            } else {
                format!("{n_home} personne(s)")
            }
        ));
        s.push_str(&format!(
            "  fenêtres : {}\n",
            if m.windows_open.is_empty() {
                "fermées".to_string()
            } else {
                m.windows_open.join(", ")
            }
        ));
        s.push('\n');
        s.push_str("── SYSTÈME ──\n");
        s.push_str(&format!(
            "WAN {} ({}) · alim. RPi {} · Z2M {} · SSH {} ({:.0}% CPU) · Mosquitto {}\n",
            m.wan_ok.map(|b| if b { "ok" } else { "KO" }).unwrap_or("?"),
            m.wan_ip.as_deref().unwrap_or("—"),
            m.rpi_power_ok.map(|b| if b { "ok" } else { "KO" }).unwrap_or("?"),
            m.z2m_version.as_deref().unwrap_or("—"),
            m.ssh_up.map(|b| if b { "ok" } else { "KO" }).unwrap_or("?"),
            m.ssh_cpu.unwrap_or(0.0),
            m.mosq_up.map(|b| if b { "ok" } else { "KO" }).unwrap_or("?"),
        ));
        s.push_str(&format!(
            "sauvegarde {} → {} · OneDrive {}\n",
            m.backup_last
                .map(|d| d.format("%d/%m %H:%M").to_string())
                .unwrap_or_else(|| "—".into()),
            m.backup_next
                .map(|d| d.format("%d/%m %H:%M").to_string())
                .unwrap_or_else(|| "—".into()),
            m.onedrive.as_deref().unwrap_or("—"),
        ));
        s.push_str(&format!(
            "mises à jour : {} en attente sur {}\n",
            m.updates_pending, m.updates_total
        ));
        for (g, n) in &m.unavailable_groups {
            s.push_str(&format!("  indisponible : {} ({})\n", g, n));
        }
        s.push_str("\nALERTES :\n");
        if m.alerts.is_empty() {
            s.push_str("  aucune\n");
        } else {
            for a in &m.alerts {
                let mark = if a.warn { "!" } else { "✗" };
                s.push_str(&format!("  {} {}\n", mark, a.msg));
            }
        }
        s
    }
}