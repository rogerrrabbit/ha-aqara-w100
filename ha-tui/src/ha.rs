use anyhow::{bail, Result};
use serde::Deserialize;
use serde_json::{Map, Value};
use std::collections::HashMap;
use std::time::Duration;

#[derive(Debug, Clone, Deserialize)]
pub struct HaState {
    pub entity_id: String,
    pub state: String,
    #[serde(default)]
    pub attributes: Map<String, Value>,
}

impl HaState {
    pub fn friendly(&self) -> &str {
        self.attributes
            .get("friendly_name")
            .and_then(|v| v.as_str())
            .unwrap_or(&self.entity_id)
    }
    pub fn fattr(&self, key: &str) -> Option<f64> {
        self.attributes.get(key).and_then(|v| v.as_f64())
    }
    pub fn sattr(&self, key: &str) -> Option<&str> {
        self.attributes.get(key).and_then(|v| v.as_str())
    }
    pub fn unit(&self) -> Option<&str> {
        self.sattr("unit_of_measurement")
    }
    /// Valeur numérique de l'état (les capteurs HA envoient des chaînes).
    pub fn num(&self) -> Option<f64> {
        self.state.parse::<f64>().ok()
    }
    pub fn is(&self, s: &str) -> bool {
        self.state == s
    }
}

#[derive(Clone)]
pub struct HaClient {
    http: reqwest::Client,
    base: String,
    token: String,
}

impl HaClient {
    pub fn new(base: &str, token: &str) -> Result<HaClient> {
        let http = reqwest::Client::builder()
            .timeout(Duration::from_secs(15))
            .build()?;
        Ok(HaClient {
            http,
            base: base.to_string(),
            token: token.to_string(),
        })
    }

    async fn get_json(&self, path: &str, query: &[(&str, String)]) -> Result<Value> {
        let mut url = format!("{}{}", self.base, path);
        if !query.is_empty() {
            let qs: Vec<String> = query
                .iter()
                .map(|(k, v)| format!("{}={}", enc(k), enc(v)))
                .collect();
            url.push('?');
            url.push_str(&qs.join("&"));
        }
        let resp = self.http.get(&url).bearer_auth(&self.token).send().await?;
        let status = resp.status();
        if status == reqwest::StatusCode::UNAUTHORIZED || status == reqwest::StatusCode::FORBIDDEN {
            bail!("jeton refusé par Home Assistant ({})", status);
        }
        if !status.is_success() {
            bail!("Home Assistant a répondu HTTP {}", status);
        }
        Ok(resp.json().await?)
    }

    pub async fn states(&self) -> Result<Vec<HaState>> {
        let v = self.get_json("/api/states", &[]).await?;
        Ok(serde_json::from_value(v)?)
    }

    /// Historique depuis `start` (ISO local naïf, ex: 2026-12-11T00:00:00)
    /// pour les entités `ids`. Retourne entity_id -> points (ts unix, valeur).
    pub async fn history(
        &self,
        start: &str,
        ids: &[String],
    ) -> Result<HashMap<String, Vec<(i64, f64)>>> {
        let filter = ids.join(",");
        let v = self
            .get_json(
                &format!("/api/history/period/{}", enc(start)),
                &[
                    ("filter_entity_id", filter),
                    ("minimal_response", "true".into()),
                    ("no_attributes", "true".into()),
                ],
            )
            .await?;
        let mut out = HashMap::new();
        if let Some(arr) = v.as_array() {
            // Une série par entité, dans l'ordre de filter_entity_id.
            for (i, series) in arr.iter().enumerate() {
                let Some(eid) = ids.get(i) else { continue };
                let Some(recs) = series.as_array() else { continue };
                let mut pts = Vec::with_capacity(recs.len());
                for r in recs {
                    let Some(st) = r.get("state").and_then(|v| v.as_str()) else {
                        continue;
                    };
                    let Ok(f) = st.parse::<f64>() else {
                        continue;
                    };
                    let ts = r
                        .get("last_changed")
                        .and_then(|v| v.as_str())
                        .and_then(parse_rfc3339_ts)
                        .unwrap_or(0);
                    pts.push((ts, f));
                }
                out.insert(eid.clone(), pts);
            }
        }
        Ok(out)
    }

    /// Statistiques long terme (recorder.get_statistics) : variation (`change`)
    /// par période horaire, depuis `start`. Nécessite `?return_response`.
    pub async fn statistics_change(
        &self,
        eid: &str,
        start: &str,
        period: &str,
    ) -> Result<Vec<(i64, f64)>> {
        let url = format!(
            "{}/api/services/recorder/get_statistics?return_response",
            self.base
        );
        let data = serde_json::json!({
            "statistic_ids": [eid],
            "start_time": start,
            "period": period,
            "types": ["change"],
        });
        let resp = self
            .http
            .post(&url)
            .bearer_auth(&self.token)
            .json(&data)
            .send()
            .await?;
        if !resp.status().is_success() {
            bail!("Home Assistant a répondu HTTP {}", resp.status());
        }
        let v: Value = resp.json().await?;
        let mut out = Vec::new();
        let Some(arr) = v
            .get("service_response")
            .and_then(|sr| sr.get("statistics"))
            .and_then(|st| st.get(eid))
            .and_then(|a| a.as_array())
        else {
            return Ok(out);
        };
        for r in arr {
            let Some(ts) = r
                .get("start")
                .and_then(|v| v.as_str())
                .and_then(parse_rfc3339_ts)
            else {
                continue;
            };
            let Some(ch) = r.get("change").and_then(|v| v.as_f64()) else {
                continue;
            };
            out.push((ts, ch));
        }
        Ok(out)
    }

    pub async fn call_service(&self, domain: &str, service: &str, data: Value) -> Result<()> {
        let url = format!("{}/api/services/{}/{}", self.base, domain, service);
        let resp = self
            .http
            .post(&url)
            .bearer_auth(&self.token)
            .json(&data)
            .send()
            .await?;
        if resp.status().is_success() {
            Ok(())
        } else {
            bail!("le service {}{} a répondu HTTP {}", domain, service, resp.status())
        }
    }
}

fn parse_rfc3339_ts(s: &str) -> Option<i64> {
    chrono::DateTime::parse_from_rfc3339(s).ok().map(|d| d.timestamp())
}

fn enc(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    for b in s.bytes() {
        match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => {
                out.push(b as char)
            }
            _ => out.push_str(&format!("%{:02X}", b)),
        }
    }
    out
}