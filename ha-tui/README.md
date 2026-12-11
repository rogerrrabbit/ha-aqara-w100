# ha-tui

Tableaux de bord Home Assistant en terminal (Rust + [ratatui](https://ratatui.rs/)),
connectés à l'instance en IP directe (pas besoin de mDNS/NabuCasa).

## Onglets

| # | Onglet   | Contenu |
|---|----------|---------|
| 1 | Accueil  | extérieur (météo, vent, pluie), intérieur (thermostats), énergie Linky, chauffage, maison (personnes, fenêtres), alertes |
| 2 | Chauffage | par pièce : thermostat, sonde, radiateurs (état + puissance), programmateurs Tempo |
| 3 | Énergie  | courbe Linky du jour, kWh par zone, empreinte carbone, tension |
| 4 | Médias   | lecteurs : état, volume, source |
| 5 | Système  | WAN, add-ons (Zigbee2MQTT, SSH, Mosquitto), sauvegardes, mises à jour, entités indisponibles |

## Installation

```sh
cargo build --release
```

## Configuration

```sh
cp config.toml.example config.toml
```

Puis remplir `url` et `token` (jeton long-duration : profil HA → Sécurité →
Jetons d'accès longue durée). `config.toml` est gitignoré.

Alternatives : variables d'environnement `HA_URL` / `HA_TOKEN`, ou options
`--url` / `--token` (prioritaires sur tout le reste).

## Usage

```sh
./ha-tui            # interface
./ha-tui --dump     # résumé texte en une passe
./ha-tui --render   # une frame par onglet (backend de test), puis sortie
```

Touches : `Tab` / `Maj+Tab` ou `1`-`5` changent d'onglet, `?` affiche l'aide,
`q` ou Échap quitte.