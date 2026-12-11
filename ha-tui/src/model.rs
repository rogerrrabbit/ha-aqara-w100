use crate::ha::HaState;
use chrono::{DateTime, Datelike, Local, NaiveDate};
use std::collections::HashMap;

/// Données d'historique (depuis minuit) utilisées par les tableaux de bord.
#[derive(Default)]
pub struct HistData {
    /// Puissance Linky brute : (ts unix, W), trié.
    pub power: Vec<(i64, f64)>,
    /// entity_id -> (première valeur, dernière valeur, unité)
    pub totals: HashMap<String, (f64, f64, String)>,
    /// Variation horaire (kWh) du compteur Linky, pour les tendances.
    pub hourly_change: Vec<(i64, f64)>,
    pub fetched: Option<DateTime<Local>>,
}

impl HistData {
    /// Delta du jour en kWh pour un compteur total_increasing.
    pub fn delta_kwh(&self, eid: &str) -> Option<f64> {
        let (first, last, unit) = self.totals.get(eid)?;
        let v = if *last >= *first {
            *last - *first
        } else {
            *last // remise à zéro du compteur en cours de journée
        };
        match unit.as_str() {
            "kWh" => Some(v),
            "Wh" => Some(v / 1000.0),
            _ => None,
        }
    }
}

pub struct Radiator {
    pub name: String,
    pub sw: String,
    pub power: Option<String>,
}

pub struct Zone {
    pub name: String,
    pub vtherm: Option<String>,
    pub w100: Option<String>,
    pub humidity: Option<String>,
    pub radiators: Vec<Radiator>,
    pub energy: Option<String>,
}

pub struct Alert {
    pub warn: bool,
    pub msg: String,
}

pub struct Model {
    pub zones: Vec<Zone>,
    pub schedulers: Vec<(String, String)>, // (entity_id, friendly)

    // Extérieur
    pub outdoor_temp: Option<f64>,
    pub weather: Option<String>,
    pub wind: Option<f64>,
    pub wind_dir: Option<String>,
    pub humidity_out: Option<f64>,
    pub rain_chance: Option<f64>,
    pub next_rain: Option<String>,
    pub umbrella: bool,
    pub weather_alert: Option<String>,
    pub cloud: Option<f64>,
    pub uv: Option<f64>,
    pub weather_code: Option<String>,

    // Énergie
    pub linky_now_w: Option<f64>,
    pub linky_sinsts_va: Option<f64>,
    pub linky_volt: Option<f64>,
    pub linky_pref_kva: Option<f64>,
    pub linky_tarif: Option<String>,
    pub carbon: Option<f64>,
    pub fossil_pct: Option<f64>,
    pub today_kwh: Option<f64>,
    pub trend_24h: Option<f64>,
    pub trend_30d: Option<f64>,
    /// Début de la période de facturation (renouvellement du contrat).
    pub period_start: Option<DateTime<Local>>,
    pub days_left: Option<u32>,
    pub kwh_since: Option<f64>,
    pub kwh_proj: Option<f64>,
    pub cost_since: Option<f64>,
    pub cost_proj: Option<f64>,
    pub zone_kwh: Vec<(String, Option<f64>)>,
    pub power_series: Vec<u64>,
    pub power_min_avg_max: Option<(f64, f64, f64)>,
    pub heating_w: f64,
    pub heating_on: usize,
    pub heating_total: usize,
    pub heating_zones: Vec<String>,
    pub power_limit_w: Option<f64>,

    // Maison
    pub persons: Vec<(String, bool)>,
    pub trackers: Vec<(String, String)>,
    pub windows_open: Vec<String>,
    pub media: Vec<String>, // entity_ids de media_player, triés
    pub media_playing: usize,

    // Système
    pub wan_ok: Option<bool>,
    pub wan_ip: Option<String>,
    pub rpi_power_ok: Option<bool>,
    pub z2m_ok: Option<bool>,
    pub z2m_version: Option<String>,
    pub ssh_up: Option<bool>,
    pub ssh_cpu: Option<f64>,
    pub ssh_mem: Option<f64>,
    pub mosq_up: Option<bool>,
    pub mosq_cpu: Option<f64>,
    pub mosq_mem: Option<f64>,
    pub backup_last: Option<DateTime<Local>>,
    pub backup_next: Option<DateTime<Local>>,
    pub backup_state: Option<String>,
    pub onedrive: Option<String>,
    pub updates_pending: usize,
    pub updates_total: usize,
    pub unavailable_groups: Vec<(String, usize)>,
    pub air: Vec<(String, String)>,
    pub air_index: Option<f64>,
    pub sun_rise: Option<String>,
    pub sun_set: Option<String>,
    pub alerts: Vec<Alert>,
}

pub fn build(
    states: &[HaState],
    hist: &HistData,
    admin: &[String],
    billing_day: u32,
    price_kwh: Option<f64>,
) -> Model {
    let get = |eid: &str| states.iter().find(|s| s.entity_id == eid);
    let num = |eid: &str| get(eid).and_then(|s| s.num());
    let txt = |eid: &str| get(eid).map(|s| s.state.clone());

    // ---- Zones de chauffage (Salon, Cuisine, Chambre) ----
    let mut zones = Vec::new();
    let mut heating_w = 0.0;
    let mut heating_on = 0;
    let mut heating_total = 0;
    let mut heating_zones = Vec::new();
    let mut zone_kwh = Vec::new();
    for slug in ["salon", "cuisine", "chambre"] {
        let name = slug[..1].to_uppercase() + &slug[1..];
        let vtherm = states
            .iter()
            .find(|s| {
                s.entity_id.starts_with("climate.")
                    && s.entity_id.contains(slug)
                    && s.entity_id.contains("versatile")
            })
            .map(|s| s.entity_id.clone());
        if let Some(vt) = vtherm.as_ref().and_then(|e| get(e)) {
            if vt.sattr("hvac_action") == Some("heating") {
                heating_zones.push(name.clone());
            }
        }
        let w100 = states
            .iter()
            .find(|s| {
                s.entity_id.starts_with("climate.")
                    && s.entity_id.contains("aqara")
                    && s.entity_id.contains(slug)
            })
            .map(|s| s.entity_id.clone());
        let humidity = format!("sensor.aqara_w100_{slug}_humidity");
        let mut radiators = Vec::new();
        for s in states.iter().filter(|s| {
            s.entity_id.starts_with("switch.legrand_radiateur_")
                && s.entity_id.contains(slug)
                && !s.entity_id.ends_with("_device_mode")
        }) {
            let side = s
                .entity_id
                .trim_start_matches("switch.legrand_radiateur_")
                .trim_end_matches(&format!("_{slug}"))
                .to_string();
            let _ = side;
            // nom lisible : "Salon Sud"
            let rest = s.entity_id.trim_start_matches("switch.legrand_radiateur_");
            let nm = rest
                .split('_')
                .map(|p| {
                    if p == slug {
                        String::new()
                    } else {
                        let mut ch = p.chars();
                        match ch.next() {
                            Some(c0) => c0.to_uppercase().collect::<String>() + ch.as_str(),
                            None => String::new(),
                        }
                    }
                })
                .collect::<Vec<_>>()
                .join(" ");
            let nm = nm.split_whitespace().collect::<Vec<_>>().join(" ");
            radiators.push(Radiator {
                name: nm,
                sw: s.entity_id.clone(),
                power: Some(format!("sensor.{}_power", &s.entity_id[7..])),
            });
        }
        for r in &radiators {
            heating_total += 1;
            if let Some(p) = &r.power {
                if let Some(w) = num(p) {
                    heating_w += w;
                    if w > 0.5 {
                        heating_on += 1;
                    }
                }
            }
        }
        let energy = states
            .iter()
            .find(|s| {
                s.entity_id.starts_with("sensor.")
                    && s.entity_id.contains(slug)
                    && s.entity_id.ends_with("_energy")
            })
            .map(|s| s.entity_id.clone());
        if let Some(e) = &energy {
            zone_kwh.push((name.clone(), hist.delta_kwh(e)));
        }
        zones.push(Zone {
            name,
            vtherm,
            w100,
            humidity: if get(&humidity).is_some() {
                Some(humidity)
            } else {
                None
            },
            radiators,
            energy,
        });
    }

    let schedulers: Vec<(String, String)> = states
        .iter()
        .filter(|s| s.entity_id.starts_with("switch.schedule_"))
        .map(|s| (s.entity_id.clone(), s.friendly().to_string()))
        .collect();

    // ---- Extérieur ----
    let outdoor_temp = num("sensor.avon_temperature");
    let weather = get("weather.avon").map(|s| fr_weather(&s.state).to_string());
    let weather_code = get("weather.avon").map(|s| s.state.clone());
    let wind = get("weather.avon").and_then(|s| s.fattr("wind_speed"));
    let wind_dir = get("weather.avon")
        .and_then(|s| s.fattr("wind_bearing"))
        .map(wind_french);
    let humidity_out = num("sensor.avon_humidity");
    let rain_chance = num("sensor.avon_rain_chance");
    let next_rain = ts_hm(txt("sensor.avon_next_rain").as_deref());
    let rain_today = txt("sensor.avon_next_rain")
        .and_then(|s| DateTime::parse_from_rfc3339(&s).ok())
        .map(|d| d.with_timezone(&Local).date_naive() == Local::now().date_naive())
        .unwrap_or(false);
    let umbrella = rain_chance.unwrap_or(0.0) >= 30.0 || rain_today;
    let air_index = states
        .iter()
        .find(|s| {
            s.entity_id.contains("indice_de_qualite_de_l_air")
                || s.entity_id.starts_with("sensor.air_quality")
        })
        .and_then(|s| s.state.parse::<f64>().ok());
    let weather_alert = txt("sensor.77_weather_alert").map(|s| match s.as_str() {
        "green" => "verte".to_string(),
        "yellow" => "jaune".to_string(),
        "orange" => "orange".to_string(),
        "red" => "rouge".to_string(),
        other => other.to_string(),
    });
    let cloud = num("sensor.avon_cloud_cover");
    let uv = num("sensor.avon_uv");

    // ---- Énergie ----
    let linky_now_w = num("sensor.zlinky_tic_ccasn");
    let linky_sinsts_va = num("sensor.zlinky_tic_sinsts");
    let linky_volt = num("sensor.zlinky_tic_umoy1");
    let linky_pref_kva = num("sensor.zlinky_tic_pref");
    let linky_tarif = txt("sensor.zlinky_tic_current_tarif");
    let carbon = num("sensor.electricity_maps_intensite_carbone");
    let fossil_pct = num("sensor.electricity_maps_pourcentage_d_energies_fossiles_du_reseau");
    let today_kwh = hist.delta_kwh("sensor.zlinky_tic_east");
    let now_ts = Local::now().timestamp();
    let trend_24h = window_delta(&hist.hourly_change, now_ts, 86_400);
    let trend_30d = window_delta(&hist.hourly_change, now_ts, 30 * 86_400);
    // Période de facturation : du dernier renouvellement (borné au 28) au prochain.
    let d = billing_day.clamp(1, 28);
    let today = Local::now().date_naive();
    let (sy, sm) = if today.day() >= d {
        (today.year(), today.month())
    } else if today.month() == 1 {
        (today.year() - 1, 12)
    } else {
        (today.year(), today.month() - 1)
    };
    let (ey, em) = if today.month() == 12 {
        (today.year() + 1, 1)
    } else {
        (today.year(), today.month() + 1)
    };
    let midnight = |y: i32, mo: u32| {
        NaiveDate::from_ymd_opt(y, mo, d)
            .and_then(|x| x.and_hms_opt(0, 0, 0))
            .and_then(|x| x.and_local_timezone(Local).single())
    };
    let period_start = midnight(sy, sm);
    let period_end = midnight(ey, em);
    let kwh_since = period_start.map(|ps| window_sum(&hist.hourly_change, ps.timestamp(), now_ts));
    let days_left = period_end.map(|pe| ((pe.timestamp() - now_ts).max(0) as f64 / 86_400.0) as u32);
    let (kwh_proj, cost_since, cost_proj) = match (price_kwh, kwh_since) {
        (Some(p), Some(kwh)) => {
            let elapsed = period_start
                .map(|ps| (now_ts - ps.timestamp()).max(1) as f64 / 86_400.0)
                .unwrap_or(1.0);
            let proj = kwh + (kwh / elapsed) * days_left.unwrap_or(0) as f64;
            (Some(proj), Some(kwh * p), Some(proj * p))
        }
        _ => (None, None, None),
    };
    let power_limit_w = get("input_number.limite_puissance_soutiree").and_then(|s| s.num());

    // Série de puissance du jour, par tranches de 10 minutes.
    let mut power_series: Vec<u64> = Vec::new();
    let mut pmin = f64::INFINITY;
    let mut pmax = f64::NEG_INFINITY;
    let mut psum = 0.0;
    let mut pn = 0;
    if !hist.power.is_empty() {
        let bucket = 600; // 10 min
        let start = hist.power[0].0 / bucket * bucket;
        let end = hist.power.last().map(|p| p.0).unwrap_or(start);
        let mut cur = start;
        power_series.push(0);
        let mut bi = 0usize;
        for (ts, w) in &hist.power {
            while cur + bucket <= *ts {
                cur += bucket;
                bi += 1;
                if power_series.len() <= bi {
                    power_series.resize(bi + 1, 0);
                }
            }
            power_series[bi] = (w.max(0.0) as u64).min(u32::MAX as u64);
            pmin = pmin.min(*w);
            pmax = pmax.max(*w);
            psum += *w;
            pn += 1;
        }
        let _ = end;
    }
    let power_min_avg_max = if pn > 0 {
        Some((pmin, psum / pn as f64, pmax))
    } else {
        None
    };

    // ---- Maison ----
    let mut persons: Vec<(String, bool)> = states
        .iter()
        .filter(|s| s.entity_id.starts_with("person."))
        .filter(|s| {
            let id = s.entity_id.trim_start_matches("person.");
            !admin
                .iter()
                .any(|a| a.eq_ignore_ascii_case(id) || a.eq_ignore_ascii_case(s.friendly()))
        })
        .map(|s| (s.friendly().to_string(), s.is("home")))
        .collect();
    persons.sort_by(|a, b| b.1.cmp(&a.1).then(a.0.cmp(&b.0)));
    let trackers: Vec<(String, String)> = states
        .iter()
        .filter(|s| s.entity_id.starts_with("device_tracker."))
        .map(|s| {
            (
                s.friendly().to_string(),
                match s.state.as_str() {
                    "home" => "maison".to_string(),
                    "not_home" => "absent".to_string(),
                    other => other.to_string(),
                },
            )
        })
        .collect();
    let windows_open: Vec<String> = states
        .iter()
        .filter(|s| {
            s.entity_id.starts_with("binary_sensor.")
                && s.sattr("device_class") == Some("window")
                && s.is("on")
        })
        .map(|s| s.friendly().to_string())
        .collect();
    let mut media: Vec<String> = states
        .iter()
        .filter(|s| s.entity_id.starts_with("media_player."))
        .map(|s| s.entity_id.clone())
        .collect();
    let rank = |eid: &str| match get(eid).map(|s| s.state.as_str()) {
        Some("playing") => 0,
        Some("on") | Some("idle") => 1,
        Some("paused") | Some("standby") => 2,
        Some("off") => 3,
        _ => 4,
    };
    media.sort_by_key(|e| (rank(e), e.clone()));
    let media_playing = media
        .iter()
        .filter(|e| get(e).map(|s| s.is("playing")).unwrap_or(false))
        .count();

    // ---- Système ----
    let wan_ok = get("binary_sensor.bbox_etat_du_reseau_etendu_wan").map(|s| s.is("on"));
    let wan_ip = txt("sensor.bbox_ip_externe");
    let rpi_power_ok = get("binary_sensor.rpi_power_status").map(|s| !s.is("on"));
    let z2m_ok = get("binary_sensor.zigbee2mqtt_bridge_connection_state").map(|s| s.is("on"));
    let z2m_version = txt("sensor.zigbee2mqtt_bridge_version");
    let ssh_up = get("binary_sensor.terminal_ssh_en_cours_d_execution").map(|s| s.is("on"));
    let ssh_cpu = num("sensor.terminal_ssh_pourcentage_du_processeur");
    let ssh_mem = num("sensor.terminal_ssh_pourcentage_de_memoire");
    let mosq_up = get("binary_sensor.mosquitto_broker_en_cours_d_execution").map(|s| s.is("on"));
    let mosq_cpu = num("sensor.mosquitto_broker_pourcentage_du_processeur");
    let mosq_mem = num("sensor.mosquitto_broker_pourcentage_de_memoire");
    let parse_ts = |t: Option<&String>| {
        t.and_then(|s| DateTime::parse_from_rfc3339(s).ok())
            .map(|d| d.with_timezone(&Local))
    };
    let backup_last = parse_ts(txt("sensor.backup_derniere_sauvegarde_automatique_reussie").as_ref());
    let backup_next = parse_ts(txt("sensor.backup_prochaine_sauvegarde_automatique_programmee").as_ref());
    let backup_state = txt("sensor.backup_etat_du_gestionnaire_de_sauvegarde");
    let onedrive = txt("sensor.onedrive_etat_du_drive");
    let updates: Vec<&HaState> = states
        .iter()
        .filter(|s| s.entity_id.starts_with("update."))
        .collect();
    let updates_total = updates.len();
    let updates_pending = updates
        .iter()
        .filter(|s| !s.is("off") && !s.is("unknown"))
        .count();

    let mut unavail: HashMap<String, usize> = HashMap::new();
    for s in states.iter().filter(|s| s.is("unavailable")) {
        let name = s.entity_id.split('.').nth(1).unwrap_or("");
        let key: String = name.split('_').take(3).collect::<Vec<_>>().join("_");
        *unavail.entry(key).or_default() += 1;
    }
    let mut unavailable_groups: Vec<(String, usize)> = unavail
        .into_iter()
        .map(|(k, n)| (prettify_prefix(&k), n))
        .collect();
    unavailable_groups.sort_by(|a, b| b.1.cmp(&a.1));

    let air: Vec<(String, String)> = [
        ("Dioxyde d'azote", "sensor.zone_rurale_sud_est_foret_de_fontainebleau_paris_nitrogen_dioxide"),
        ("Ozone", "sensor.zone_rurale_sud_est_foret_de_fontainebleau_paris_ozone"),
        ("PM10", "sensor.zone_rurale_sud_est_foret_de_fontainebleau_paris_pm10"),
        ("PM2.5", "sensor.zone_rurale_sud_est_foret_de_fontainebleau_paris_pm2_5"),
    ]
    .iter()
    .filter_map(|(label, eid)| {
        let s = get(eid)?;
        let unit = s.unit().unwrap_or("");
        Some((
            label.to_string(),
            format!("{} {}", s.state.trim(), unit.trim()),
        ))
    })
    .collect();

    let sun_rise = ts_hm(txt("sensor.sun_next_rising").as_deref());
    let sun_set = ts_hm(txt("sensor.sun_next_setting").as_deref());

    // ---- Alertes ----
    let mut alerts: Vec<Alert> = Vec::new();
    for (g, n) in &unavailable_groups {
        alerts.push(Alert {
            warn: true,
            msg: format!("{g} indisponible ({n} entités)"),
        });
    }
    for w in &windows_open {
        alerts.push(Alert {
            warn: false,
            msg: format!("Fenêtre ouverte : {w}"),
        });
    }
    for s in states.iter().filter(|s| {
        s.entity_id.starts_with("sensor.") && s.sattr("device_class") == Some("battery")
    }) {
        if let Some(v) = s.num() {
            if v < 20.0 {
                alerts.push(Alert {
                    warn: v >= 10.0,
                    msg: format!("Batterie faible : {} ({} %)", s.friendly(), v as i64),
                });
            }
        }
    }
    if rpi_power_ok == Some(false) {
        alerts.push(Alert {
            warn: false,
            msg: "Alimentation du Raspberry Pi en problème".into(),
        });
    }
    if wan_ok == Some(false) {
        alerts.push(Alert {
            warn: false,
            msg: "Bbox : réseau étendu (WAN) hors ligne".into(),
        });
    }
    for s in states.iter().filter(|s| {
        s.entity_id.starts_with("binary_sensor.")
            && s.sattr("device_class") == Some("safety")
            && s.is("on")
    }) {
        alerts.push(Alert {
            warn: false,
            msg: format!("Alarme : {} ", s.friendly()),
        });
    }
    if let Some(bl) = backup_last {
        if (Local::now() - bl).num_hours() > 26 {
            alerts.push(Alert {
                warn: true,
                msg: format!("Dernière sauvegarde réussie il y a plus de 24 h ({})", bl.format("%d/%m %H:%M")),
            });
        }
    }
    if let Some(o) = &onedrive {
        if o != "normal" {
            alerts.push(Alert {
                warn: true,
                msg: format!("OneDrive : état « {o} »"),
            });
        }
    }

    Model {
        zones,
        schedulers,
        outdoor_temp,
        weather,
        weather_code,
        wind,
        wind_dir,
        humidity_out,
        rain_chance,
        next_rain,
        umbrella,
        weather_alert,
        cloud,
        uv,
        linky_now_w,
        linky_sinsts_va,
        linky_volt,
        linky_pref_kva,
        linky_tarif,
        carbon,
        fossil_pct,
        today_kwh,
        trend_24h,
        trend_30d,
        period_start,
        days_left,
        kwh_since,
        kwh_proj,
        cost_since,
        cost_proj,
        zone_kwh,
        power_series,
        power_min_avg_max,
        heating_w,
        heating_on,
        heating_total,
        heating_zones,
        power_limit_w,
        persons,
        trackers,
        windows_open,
        media,
        media_playing,
        wan_ok,
        wan_ip,
        rpi_power_ok,
        z2m_ok,
        z2m_version,
        ssh_up,
        ssh_cpu,
        ssh_mem,
        mosq_up,
        mosq_cpu,
        mosq_mem,
        backup_last,
        backup_next,
        backup_state,
        onedrive,
        updates_pending,
        updates_total,
        unavailable_groups,
        air,
        air_index,
        sun_rise,
        sun_set,
        alerts,
    }
}

fn prettify_prefix(k: &str) -> String {
    if k.starts_with("machine_a_cafe") {
        return "Machine à café".to_string();
    }
    if k.starts_with("lixee_zlinky") {
        return "Coûts Linky".to_string();
    }
    let mut s = k.replace('_', " ");
    if let Some(first) = s.get_mut(0..1) {
        first.make_ascii_uppercase();
    }
    s
}

pub fn fr_weather(s: &str) -> &str {
    match s {
        "clear-night" => "Ciel dégagé (nuit)",
        "sunny" | "clear-day" => "Ensoleillé",
        "partlycloudy" => "Peu nuageux",
        "cloudy" => "Nuageux",
        "rainy" | "pouring" => "Pluvieux",
        "snowy" | "snowy-rainy" => "Neigeux",
        "windy" | "windy-variant" => "Venteux",
        "foggy" => "Brouillard",
        "thunderstorm" => "Orageux",
        "exceptional" => "Exceptionnel",
        other => other,
    }
}

fn wind_french(deg: f64) -> String {
    const DIRS: [&str; 8] = ["N", "NE", "E", "SE", "S", "SO", "O", "NO"];
    let idx = (((deg + 22.5) % 360.0) / 45.0).round() as usize % 8;
    DIRS[idx].to_string()
}

/// Horodatage ISO -> "HH:MM" en heure locale.
pub fn ts_hm(iso: Option<&str>) -> Option<String> {
    let s = iso?;
    let d = DateTime::parse_from_rfc3339(s).ok()?;
    Some(d.with_timezone(&Local).format("%H:%M").to_string())
}

/// Intégrale (kWh) de la série sur [a, b) : les buckets partiels sont au prorata.
fn window_sum(pts: &[(i64, f64)], a: i64, b: i64) -> f64 {
    let mut s = 0.0;
    for (ts, v) in pts {
        let lo = (*ts).max(a);
        let hi = (*ts + 3_600).min(b);
        if hi > lo {
            s += *v * (hi - lo) as f64 / 3_600.0;
        }
    }
    s
}

/// % d'écart entre les `span` dernières heures (ancrées sur `now`) et les
/// `span` précédentes ; les buckets partiels sont au prorata des deux côtés.
fn window_delta(pts: &[(i64, f64)], now: i64, span: i64) -> Option<f64> {
    let last = window_sum(pts, now - span, now);
    let prev = window_sum(pts, now - 2 * span, now - span);
    if prev > 0.0 {
        Some(100.0 * (last - prev) / prev)
    } else {
        None
    }
}

/// Marques de confort d'une zone : (libellé, à signaler).
pub fn comfort_marks(
    cur: Option<f64>,
    set: Option<f64>,
    hum: Option<f64>,
) -> Vec<(&'static str, bool)> {
    let mut marks: Vec<(&'static str, bool)> = Vec::new();
    if let (Some(t), Some(sp)) = (cur, set) {
        let d = t - sp;
        if d < -1.0 {
            marks.push(("froid", true));
        } else if d > 1.5 {
            marks.push(("trop chaud", true));
        }
    }
    if let Some(h) = hum {
        if h < 35.0 {
            marks.push(("sec", true));
        } else if h > 65.0 {
            marks.push(("humide", true));
        }
    }
    marks
}

/// Verdict qualité de l'air : (libellé, bonne).
pub fn air_verdict(idx: f64) -> (&'static str, bool) {
    if idx <= 50.0 {
        ("bonne", true)
    } else if idx <= 100.0 {
        ("modérée", false)
    } else {
        ("mauvaise", false)
    }
}
