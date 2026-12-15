# ha-funky-town

Interface web 3D isométrique cel-shaded pour Home Assistant (**La Domaniale**, Avon / Forêt de Fontainebleau), inspirée des dioramas énergétiques Areva de 2005 (*Les Experts en Énergie*).

Elle reprend l'ensemble des indicateurs et commandes de [`ha-tui`](../ha-tui/README.md) dans une maquette vivante mettant en scène la maison, son réseau électrique, son mix carbone et son environnement météo.

## Repères du diorama

| # | Zone | Données & interactions |
|---|------|------------------------|
| ① | **La Domaniale** | Vue en coupe 3 pièces (Salon, Cuisine, Chambre) ou toit fermé : thermostats Versatile & Aqara W100, radiateurs Legrand (lueur + vagues de chaleur), fenêtres battantes, notes musicales Denon CEOL, présence & parapluie |
| ② | **Linky & Conso** | Flux réseau animé, borne-jauge de charge vs limite, courbe 10 min du jour, tendances 24 h / 30 j, période de facturation & projection |
| ③ | **Centrale & Mix CO₂** | Tours aéroréfrigérantes + moutons + unité fossile modulée par le % fossile réseau et l'intensité gCO₂/kWh |
| ④ | **Parc Éolien & Vent** | 4 éoliennes offshore orientées selon le vent avec vitesse proportionnelle, reflets sur l'eau et rose des vents |
| ⑤ | **Fontainebleau & Météo** | Forêt, rochers de grès, totem qualité de l'air (NO₂, O₃, PM10, PM2.5), balise Vigilance 77, ciel 3D (nuages, pluie, neige, éclairs) |
| ⑥ | **Infra & Alertes** | Mât Bbox WAN, kiosque RPi / Zigbee2MQTT / Mosquitto / SSH, parabole sauvegardes & OneDrive, alertes actives |

## Installation & Lancement

```sh
cd ha-funky-town
npm install
npm run dev
```

Pour construire et lancer le serveur de production autonome (sert `dist/` + proxy Home Assistant) :

```sh
npm run build
npm start
```

## Connexion Home Assistant & Mode Démo

- **Mode Démo immédiat** : si aucun serveur Home Assistant n'est configuré, l'application démarre avec un simulateur réaliste de La Domaniale et 4 scénarios commutables (*Hiver clair*, *Pluie & pic*, *Orage & alerte*, *Nuit calme*). Toutes les commandes (thermostats, radiateurs, médias) réagissent en direct dans le diorama.
- **Connexion réelle sans CORS** : copier `config.toml.example` vers `config.toml` et renseigner `url` et `token` (ou réutiliser automatiquement `../ha-tui/config.toml` s'il existe déjà, ou utiliser les variables `HA_URL` / `HA_TOKEN`, ou encore la fenêtre `⚙ HA` dans l'interface).

## Raccourcis clavier

- `1`–`6` : focaliser et inspecter les repères ① à ⑥
- `T` : basculer vue coupe / toit fermé
- `L` : afficher / masquer les pastilles ①–⑥
- `M` : activer / couper le synthétiseur disco rétro (désactivé par défaut)
- `0` : recentrer la vue isométrique
- `R` : rafraîchir les états et l'historique
- `Échap` : fermer le panneau d'inspection

## Intégration native Home Assistant (recommandé, compatible HACS)

L'intégration [`custom_components/funky_town/`](../custom_components/funky_town/__init__.py) embarque le bundle compilé (`www/funky-town-panel.js`) directement dans Home Assistant : **zéro jeton à saisir**, **mises à jour WebSocket temps réel**, **100 % local** (fonctionne directement sur web et dans l'app mobile Android/iOS).

### Installation

- **Via HACS** : *HACS → ⋮ → Dépôts personnalisés* → ajouter `https://github.com/rogerrrabbit/ha-aqara-w100` (catégorie **Intégration**), télécharger **La Domaniale — Funky Town**, puis redémarrer Home Assistant.
- **Manuel** : copier le dossier `custom_components/funky_town/` dans `/config/custom_components/funky_town/` puis redémarrer Home Assistant.

### Configuration

1. Aller dans **Paramètres → Appareils et services → Ajouter une intégration → La Domaniale — Funky Town**.
2. Renseigner éventuellement le titre/icône de la barre latérale, `billing_day`, `price_kwh` et `admin_persons` (modifiables ensuite à chaud via **Configurer**).
3. Le panneau **Funky Town** apparaît directement dans la barre latérale gauche.

### Carte Lovelace optionnelle

L'intégration enregistre automatiquement la ressource frontend ; vous pouvez aussi ajouter la carte sur n'importe quel tableau de bord :

```yaml
type: custom:funky-town-card
height: 560
cutaway: true
show_pins: true
billing_day: 10
price_kwh: 0.25
```

Pour recompiler le bundle après modification des sources dans `ha-funky-town/` :

```sh
cd ha-funky-town
npm run build:ha
```

## Déploiement Cloudflare Pages (`ha.ladomaniale.ovh/funky-town`)

Comme Cloudflare Pages se lie à la racine d'un nom de domaine, l'exposition sur le sous-chemin `https://ha.ladomaniale.ovh/funky-town` s'appuie sur deux briques :

1. **Cloudflare Pages** (`dist/`, chemins relatifs `base: './'`) sur `ha-funky-town.pages.dev` :
   ```sh
   npm run build
   npx wrangler pages deploy dist --project-name ha-funky-town
   ```
2. **Cloudflare Worker routeur** ([cloudflare/worker.js](cloudflare/worker.js) & [cloudflare/wrangler.toml](cloudflare/wrangler.toml)) attaché à `ha.ladomaniale.ovh/funky-town*`, sans toucher au reste du trafic Home Assistant :
   ```sh
   npx wrangler deploy --config cloudflare/wrangler.toml
   ```

Sur `https://ha.ladomaniale.ovh/funky-town/`, le client détecte l'absence de proxy local (`/api/funky-config`) et appelle directement Home Assistant sur la même origine (`window.location.origin`, sans CORS) avec le jeton enregistré dans `⚙ HA`.

## Tests

```sh
npm test
```
