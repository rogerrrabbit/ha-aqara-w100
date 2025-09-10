# ha-aqara-w100

Ce projet Home Assistant permet d’intégrer le capteur de climat Aqara W100 via Zigbee2MQTT, avec automatisations et scripts pour la gestion du chauffage selon la présence et la synchronisation des états entre le thermostat et le capteur.

## Structure du projet

- `configuration.yaml` : Configuration principale Home Assistant, intégration des fichiers d’automatisation, scripts, groupes et entrées numériques PMTSD.
- `automations.yaml` : Automatisations pour la gestion du volume, du chauffage, de la présence et de la synchronisation avec le capteur W100.
- `scripts.yaml` : Scripts pour convertir et synchroniser les états entre le thermostat et le capteur W100 (PMTSD).
- `pmtsd_helpers.yaml` : Définition des entrées numériques pour les paramètres P, M, T, S, D.
- `zigbee2mqtt/external_converters/lumi.sensor_ht.agl001.js` : Convertisseur Zigbee2MQTT personnalisé pour le capteur Aqara W100, gérant les échanges PMTSD et le mode thermostat.

## Fonctionnalités principales

- **Synchronisation thermostat ↔️ capteur W100** : Les scripts et automatisations assurent la cohérence des états entre le thermostat Home Assistant et le capteur Aqara W100.
- **Gestion intelligente du chauffage** : Automatisation selon la présence à la maison (`group.presence_maison`), avec extinction/allumage automatique.
- **Contrôle via télécommande Flirc** : Automatisations pour le volume et le mute du média player.
- **Convertisseur Zigbee2MQTT** : [zigbee2mqtt/external_converters/lumi.sensor_ht.agl001.js](zigbee2mqtt/external_converters/lumi.sensor_ht.agl001.js) gère les frames PMTSD et le mode thermostat du W100.

## Installation

1. Copier les fichiers YAML dans le dossier de configuration Home Assistant.
2. Ajouter le convertisseur JS dans `zigbee2mqtt/external_converters/`.
3. Redémarrer Home Assistant et Zigbee2MQTT.
4. Associer le capteur Aqara W100 à Zigbee2MQTT.

## Utilisation

- Les scripts et automatisations gèrent automatiquement la synchronisation et le contrôle du chauffage.
- Les entrées numériques PMTSD sont utilisées pour transférer les états entre le thermostat et le capteur.
- Les actions sur le capteur ou le thermostat déclenchent les scripts de conversion et publication MQTT.

## Fichiers importants

- [configuration.yaml](configuration.yaml)
- [automations.yaml](automations.yaml)
- [scripts.yaml](scripts.yaml)
- [pmtsd_helpers.yaml](pmtsd_helpers.yaml)
- [zigbee2mqtt/external_converters/lumi.sensor_ht.agl001.js](zigbee2mqtt/external_converters/lumi.sensor_ht.agl001.js)

## Remerciements

Merci à [greenspeedracer](https://github.com/greenspeedracer/W100-Scripts) pour son travail initial sur l’intégration du capteur Aqara W100 avec Home Assistant.