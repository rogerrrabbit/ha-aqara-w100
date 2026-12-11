use anyhow::{bail, Context, Result};
use serde::Deserialize;
use std::path::PathBuf;

#[derive(Debug, Clone, Deserialize)]
pub struct Config {
    pub url: String,
    pub token: String,
    #[serde(default)]
    pub admin_persons: Vec<String>,
    #[serde(default = "def_poll")]
    pub poll_secs: u64,
    #[serde(default = "def_hist")]
    pub history_secs: u64,
    /// Jour du mois de renouvellement du contrat (début de période de facturation).
    #[serde(default = "def_bill")]
    pub billing_day: u32,
    /// Prix du kWh (€/kWh TTC). Absent : aucun coût affiché.
    #[serde(default)]
    pub price_kwh: Option<f64>,
}

fn def_poll() -> u64 {
    5
}
fn def_hist() -> u64 {
    600
}
fn def_bill() -> u32 {
    1
}

#[derive(Debug, Default)]
pub struct Cli {
    pub url: Option<String>,
    pub token: Option<String>,
    pub config: Option<PathBuf>,
    pub dump: bool,
    pub render: bool,
    pub help: bool,
}

pub const HELP: &str = "\
ha-tui — tableaux de bord Home Assistant en terminal

Usage: ha-tui [OPTIONS]

Options:
  --url <URL>      URL de l'instance HA (ex: http://192.168.1.10:8123)
  --token <TOKEN>  jeton long-duration HA
  --config <FICH>  fichier de configuration (défaut: ./config.toml puis
                   ~/.config/ha-tui/config.toml)
  --dump           récupère les données une fois et affiche un résumé texte
  --render         affiche une frame par onglet (backend de test) et sort
  -h, --help       cette aide

Configuration (fichier TOML) :
  url = \"http://192.168.1.10:8123\"
  token = \"eyJ...\"
  poll_secs = 5        # Intervalle de rafraîchissement des états
  history_secs = 600   # Intervalle de rafraîchissement de l'historique

Les variables d'environnement HA_URL et HA_TOKEN ont la priorité sur le
fichier ; les options --url/--token ont la priorité sur tout le reste.
";

pub fn parse_cli() -> Cli {
    let mut cli = Cli::default();
    let mut args = std::env::args().skip(1);
    while let Some(a) = args.next() {
        match a.as_str() {
            "--url" => cli.url = args.next(),
            "--token" => cli.token = args.next(),
            "--config" => cli.config = args.next().map(PathBuf::from),
            "--dump" => cli.dump = true,
            "--render" => cli.render = true,
            "-h" | "--help" => cli.help = true,
            other => {
                eprintln!("option inconnue : {other}");
                std::process::exit(2);
            }
        }
    }
    cli
}

impl Config {
    pub fn load(cli: &Cli) -> Result<Config> {
        let path = cli.config.clone().unwrap_or_else(|| {
            let local = PathBuf::from("config.toml");
            if local.exists() {
                local
            } else {
                let home = std::env::var("HOME").unwrap_or_default();
                PathBuf::from(home).join(".config/ha-tui/config.toml")
            }
        });
        let mut cfg: Config = if path.exists() {
            let raw = std::fs::read_to_string(&path)
                .with_context(|| format!("lecture de {}", path.display()))?;
            toml::from_str(&raw)
                .with_context(|| format!("config invalide dans {}", path.display()))?
        } else {
            Config {
                url: String::new(),
                token: String::new(),
                admin_persons: Vec::new(),
                poll_secs: def_poll(),
                history_secs: def_hist(),
                billing_day: def_bill(),
                price_kwh: None,
            }
        };
        if let Ok(v) = std::env::var("HA_URL") {
            cfg.url = v;
        }
        if let Ok(v) = std::env::var("HA_TOKEN") {
            cfg.token = v;
        }
        if let Some(v) = &cli.url {
            cfg.url = v.clone();
        }
        if let Some(v) = &cli.token {
            cfg.token = v.clone();
        }
        cfg.url = cfg.url.trim_end_matches('/').to_string();
        if cfg.url.is_empty() || cfg.token.is_empty() {
            bail!(
                "url et token requis : config.toml (clés url/token), variables HA_URL/HA_TOKEN, ou --url/--token"
            );
        }
        Ok(cfg)
    }
}