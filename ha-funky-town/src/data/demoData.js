/**
 * Simulateur Home Assistant réaliste pour La Domaniale (mode Démo interactif).
 * Produit des HaState[] et HistData 100 % compatibles avec model.js,
 * avec 4 scénarios météo/énergie/occupation et support des commandes interactives.
 */

export const DEMO_SCENARIOS = [
  {
    id: 'winter_morning',
    label: "Matin d'hiver clair",
    short: 'Hiver clair',
    desc: 'Soleil bas, 5.5 °C, mix très décarboné (32 gCO₂), Salon en chauffe',
  },
  {
    id: 'rainy_peak',
    label: 'Soirée pluvieuse & pic Linky',
    short: 'Pluie & pic',
    desc: 'Pluie animée, parapluie conseillé, 3 850 W Linky, musique Denon CEOL',
  },
  {
    id: 'storm_empty',
    label: 'Vigilance orage & maison vide',
    short: 'Orage & alerte',
    desc: 'Vigilance orange, éclairs 3D, maison vide, fenêtre Chambre ouverte',
  },
  {
    id: 'autumn_night',
    label: "Nuit calme d'automne",
    short: 'Nuit calme',
    desc: 'Ciel étoilé, air modéré (IQA 64), lumière intérieure douce',
  },
];

function clone(obj) {
  return JSON.parse(JSON.stringify(obj));
}

function buildScenarioStates(scenarioId, now = new Date()) {
  const hour = (offsetHours) => new Date(now.getTime() + offsetHours * 3600000).toISOString();

  const presets = {
    winter_morning: {
      weather: 'sunny',
      outTemp: 5.5,
      wind: 5.8,
      bearing: 315,
      humOut: 71,
      rainChance: 10,
      nextRain: hour(18),
      cloud: 18,
      uv: 2,
      alert: 'green',
      airIndex: 28,
      no2: 14,
      o3: 48,
      pm10: 11,
      pm25: 6,
      sunState: 'above_horizon',
      carbon: 32,
      fossilPct: 6,
      tarif: 'HC / Base',
      volt: 233,
      vincent: 'home',
      gaelle: 'home',
      salonCur: 20.1,
      salonTarget: 20.5,
      salonAction: 'heating',
      salonMode: 'heat',
      salonHum: 46,
      cuisineCur: 19.3,
      cuisineTarget: 19.0,
      cuisineAction: 'idle',
      cuisineMode: 'heat',
      cuisineHum: 51,
      chambreCur: 17.8,
      chambreTarget: 17.5,
      chambreAction: 'idle',
      chambreMode: 'heat',
      chambreHum: 49,
      radSalonSud: ['on', 980],
      radSalonNord: ['on', 760],
      radCuisine: ['off', 0],
      radChambre: ['off', 0],
      winSalon: 'off',
      winCuisine: 'off',
      winChambre: 'off',
      baseLoadW: 410,
      denonState: 'paused',
      denonVol: 0.34,
      denonMuted: false,
      denonSource: 'FIP Radio',
      tvState: 'off',
      wan: 'on',
      rpiProblem: 'off',
      z2m: 'on',
      coffeeAvail: 'off',
      w100Bat: 86,
      winBat: 74,
      backupHoursAgo: 5,
      onedrive: 'normal',
      updates: 1,
    },
    rainy_peak: {
      weather: 'pouring',
      outTemp: 7.2,
      wind: 8.6,
      bearing: 235,
      humOut: 92,
      rainChance: 85,
      nextRain: hour(0.2),
      cloud: 94,
      uv: 1,
      alert: 'yellow',
      airIndex: 36,
      no2: 22,
      o3: 39,
      pm10: 16,
      pm25: 9,
      sunState: 'above_horizon',
      carbon: 118,
      fossilPct: 28,
      tarif: 'HP Bleu',
      volt: 228,
      vincent: 'home',
      gaelle: 'home',
      salonCur: 19.4,
      salonTarget: 21.0,
      salonAction: 'heating',
      salonMode: 'heat',
      salonHum: 54,
      cuisineCur: 19.8,
      cuisineTarget: 20.0,
      cuisineAction: 'heating',
      cuisineMode: 'heat',
      cuisineHum: 57,
      chambreCur: 17.4,
      chambreTarget: 19.0,
      chambreAction: 'heating',
      chambreMode: 'heat',
      chambreHum: 53,
      radSalonSud: ['on', 1200],
      radSalonNord: ['on', 950],
      radCuisine: ['on', 680],
      radChambre: ['on', 790],
      winSalon: 'off',
      winCuisine: 'off',
      winChambre: 'off',
      baseLoadW: 520,
      denonState: 'playing',
      denonVol: 0.48,
      denonMuted: false,
      denonSource: 'Spotify — Funky Town (1979)',
      tvState: 'on',
      wan: 'on',
      rpiProblem: 'off',
      z2m: 'on',
      coffeeAvail: 'unavailable',
      w100Bat: 82,
      winBat: 68,
      backupHoursAgo: 7,
      onedrive: 'normal',
      updates: 2,
    },
    storm_empty: {
      weather: 'thunderstorm',
      outTemp: 11.4,
      wind: 14.2,
      bearing: 265,
      humOut: 89,
      rainChance: 95,
      nextRain: hour(0.1),
      cloud: 100,
      uv: 1,
      alert: 'orange',
      airIndex: 44,
      no2: 19,
      o3: 55,
      pm10: 18,
      pm25: 10,
      sunState: 'above_horizon',
      carbon: 146,
      fossilPct: 35,
      tarif: 'HP Blanc',
      volt: 224,
      vincent: 'not_home',
      gaelle: 'not_home',
      salonCur: 17.2,
      salonTarget: 16.0,
      salonAction: 'idle',
      salonMode: 'heat',
      salonHum: 62,
      cuisineCur: 17.6,
      cuisineTarget: 16.0,
      cuisineAction: 'idle',
      cuisineMode: 'heat',
      cuisineHum: 64,
      chambreCur: 15.8,
      chambreTarget: 16.0,
      chambreAction: 'idle',
      chambreMode: 'off',
      chambreHum: 68,
      radSalonSud: ['off', 0],
      radSalonNord: ['off', 0],
      radCuisine: ['off', 0],
      radChambre: ['off', 0],
      winSalon: 'off',
      winCuisine: 'off',
      winChambre: 'on',
      baseLoadW: 245,
      denonState: 'off',
      denonVol: 0.25,
      denonMuted: false,
      denonSource: 'Radio Nova',
      tvState: 'off',
      wan: 'on',
      rpiProblem: 'off',
      z2m: 'on',
      coffeeAvail: 'unavailable',
      w100Bat: 14,
      winBat: 59,
      backupHoursAgo: 31,
      onedrive: 'syncing',
      updates: 3,
    },
    autumn_night: {
      weather: 'clear-night',
      outTemp: 9.8,
      wind: 3.1,
      bearing: 72,
      humOut: 78,
      rainChance: 5,
      nextRain: hour(26),
      cloud: 12,
      uv: 0,
      alert: 'green',
      airIndex: 64,
      no2: 34,
      o3: 72,
      pm10: 29,
      pm25: 18,
      sunState: 'below_horizon',
      carbon: 58,
      fossilPct: 12,
      tarif: 'HC Bleu',
      volt: 235,
      vincent: 'home',
      gaelle: 'not_home',
      salonCur: 20.6,
      salonTarget: 20.5,
      salonAction: 'idle',
      salonMode: 'heat',
      salonHum: 48,
      cuisineCur: 19.9,
      cuisineTarget: 19.5,
      cuisineAction: 'idle',
      cuisineMode: 'heat',
      cuisineHum: 50,
      chambreCur: 18.2,
      chambreTarget: 18.5,
      chambreAction: 'heating',
      chambreMode: 'heat',
      chambreHum: 47,
      radSalonSud: ['off', 0],
      radSalonNord: ['off', 0],
      radCuisine: ['off', 0],
      radChambre: ['on', 620],
      winSalon: 'off',
      winCuisine: 'off',
      winChambre: 'off',
      baseLoadW: 340,
      denonState: 'playing',
      denonVol: 0.28,
      denonMuted: false,
      denonSource: 'AirPlay — Jazz Nocturne',
      tvState: 'standby',
      wan: 'on',
      rpiProblem: 'off',
      z2m: 'on',
      coffeeAvail: 'off',
      w100Bat: 79,
      winBat: 70,
      backupHoursAgo: 3,
      onedrive: 'normal',
      updates: 0,
    },
  };

  const p = presets[scenarioId] || presets.winter_morning;
  const totalRadW = p.radSalonSud[1] + p.radSalonNord[1] + p.radCuisine[1] + p.radChambre[1];
  const linkyW = p.baseLoadW + totalRadW;

  const sunriseDate = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 8, 28, 0);
  const sunsetDate = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 17, 12, 0);

  return [
    // Personnes & Trackers
    {
      entity_id: 'person.vincent',
      state: p.vincent,
      attributes: { friendly_name: 'Vincent' },
    },
    {
      entity_id: 'person.gaelle',
      state: p.gaelle,
      attributes: { friendly_name: 'Gaëlle' },
    },
    {
      entity_id: 'person.admin_ha',
      state: p.vincent === 'home' || p.gaelle === 'home' ? 'home' : 'not_home',
      attributes: { friendly_name: 'Admin HA' },
    },
    {
      entity_id: 'device_tracker.vincent',
      state: p.vincent,
      attributes: { friendly_name: 'Pixel Vincent' },
    },
    {
      entity_id: 'device_tracker.gaelle',
      state: p.gaelle,
      attributes: { friendly_name: 'iPhone Gaëlle' },
    },

    // Météo & Environnement Avon / Fontainebleau
    {
      entity_id: 'weather.avon',
      state: p.weather,
      attributes: {
        friendly_name: 'Météo Avon',
        wind_speed: p.wind,
        wind_bearing: p.bearing,
      },
    },
    {
      entity_id: 'sensor.avon_temperature',
      state: String(p.outTemp),
      attributes: { friendly_name: 'Température Avon', unit_of_measurement: '°C' },
    },
    {
      entity_id: 'sensor.avon_humidity',
      state: String(p.humOut),
      attributes: { friendly_name: 'Humidité Avon', unit_of_measurement: '%' },
    },
    {
      entity_id: 'sensor.avon_rain_chance',
      state: String(p.rainChance),
      attributes: { friendly_name: 'Risque de pluie', unit_of_measurement: '%' },
    },
    {
      entity_id: 'sensor.avon_next_rain',
      state: p.nextRain,
      attributes: { friendly_name: 'Prochaine pluie' },
    },
    {
      entity_id: 'sensor.avon_cloud_cover',
      state: String(p.cloud),
      attributes: { friendly_name: 'Couverture nuageuse', unit_of_measurement: '%' },
    },
    {
      entity_id: 'sensor.avon_uv',
      state: String(p.uv),
      attributes: { friendly_name: 'Indice UV' },
    },
    {
      entity_id: 'sensor.77_weather_alert',
      state: p.alert,
      attributes: { friendly_name: 'Vigilance Seine-et-Marne' },
    },
    {
      entity_id: 'sensor.air_quality_indice_de_qualite_de_l_air',
      state: String(p.airIndex),
      attributes: { friendly_name: 'Indice qualité de l’air' },
    },
    {
      entity_id: 'sensor.zone_rurale_sud_est_foret_de_fontainebleau_paris_nitrogen_dioxide',
      state: String(p.no2),
      attributes: { friendly_name: 'NO₂ Fontainebleau', unit_of_measurement: 'µg/m³' },
    },
    {
      entity_id: 'sensor.zone_rurale_sud_est_foret_de_fontainebleau_paris_ozone',
      state: String(p.o3),
      attributes: { friendly_name: 'Ozone Fontainebleau', unit_of_measurement: 'µg/m³' },
    },
    {
      entity_id: 'sensor.zone_rurale_sud_est_foret_de_fontainebleau_paris_pm10',
      state: String(p.pm10),
      attributes: { friendly_name: 'PM10 Fontainebleau', unit_of_measurement: 'µg/m³' },
    },
    {
      entity_id: 'sensor.zone_rurale_sud_est_foret_de_fontainebleau_paris_pm2_5',
      state: String(p.pm25),
      attributes: { friendly_name: 'PM2.5 Fontainebleau', unit_of_measurement: 'µg/m³' },
    },
    {
      entity_id: 'sun.sun',
      state: p.sunState,
      attributes: {
        friendly_name: 'Soleil',
        next_rising: sunriseDate.toISOString(),
        next_setting: sunsetDate.toISOString(),
      },
    },
    {
      entity_id: 'sensor.sun_next_rising',
      state: sunriseDate.toISOString(),
      attributes: { friendly_name: 'Lever du soleil' },
    },
    {
      entity_id: 'sensor.sun_next_setting',
      state: sunsetDate.toISOString(),
      attributes: { friendly_name: 'Coucher du soleil' },
    },

    // Thermostats & Capteurs W100 (Salon, Cuisine, Chambre)
    {
      entity_id: 'climate.salon_versatile',
      state: p.salonMode,
      attributes: {
        friendly_name: 'Thermostat Salon',
        current_temperature: p.salonCur,
        temperature: p.salonTarget,
        hvac_action: p.salonAction,
        preset_mode: p.salonAction === 'heating' ? 'Confort' : 'Éco',
        min_temp: 7,
        max_temp: 26,
        target_temp_step: 0.5,
      },
    },
    {
      entity_id: 'climate.aqara_w100_salon',
      state: p.salonMode,
      attributes: {
        friendly_name: 'Aqara W100 Salon',
        current_temperature: p.salonCur,
        temperature: p.salonTarget,
        min_temp: 7,
        max_temp: 26,
        target_temp_step: 0.5,
      },
    },
    {
      entity_id: 'sensor.aqara_w100_salon_humidity',
      state: String(p.salonHum),
      attributes: { friendly_name: 'Humidité Salon', unit_of_measurement: '%' },
    },

    {
      entity_id: 'climate.cuisine_versatile',
      state: p.cuisineMode,
      attributes: {
        friendly_name: 'Thermostat Cuisine',
        current_temperature: p.cuisineCur,
        temperature: p.cuisineTarget,
        hvac_action: p.cuisineAction,
        preset_mode: p.cuisineAction === 'heating' ? 'Confort' : 'Éco',
        min_temp: 7,
        max_temp: 26,
        target_temp_step: 0.5,
      },
    },
    {
      entity_id: 'climate.aqara_w100_cuisine',
      state: p.cuisineMode,
      attributes: {
        friendly_name: 'Aqara W100 Cuisine',
        current_temperature: p.cuisineCur,
        temperature: p.cuisineTarget,
        min_temp: 7,
        max_temp: 26,
        target_temp_step: 0.5,
      },
    },
    {
      entity_id: 'sensor.aqara_w100_cuisine_humidity',
      state: String(p.cuisineHum),
      attributes: { friendly_name: 'Humidité Cuisine', unit_of_measurement: '%' },
    },

    {
      entity_id: 'climate.chambre_versatile',
      state: p.chambreMode,
      attributes: {
        friendly_name: 'Thermostat Chambre',
        current_temperature: p.chambreCur,
        temperature: p.chambreTarget,
        hvac_action: p.chambreAction,
        preset_mode: p.chambreAction === 'heating' ? 'Confort' : 'Nuit',
        min_temp: 7,
        max_temp: 26,
        target_temp_step: 0.5,
      },
    },
    {
      entity_id: 'climate.aqara_w100_chambre',
      state: p.chambreMode,
      attributes: {
        friendly_name: 'Aqara W100 Chambre',
        current_temperature: p.chambreCur,
        temperature: p.chambreTarget,
        min_temp: 7,
        max_temp: 26,
        target_temp_step: 0.5,
      },
    },
    {
      entity_id: 'sensor.aqara_w100_chambre_humidity',
      state: String(p.chambreHum),
      attributes: { friendly_name: 'Humidité Chambre', unit_of_measurement: '%' },
    },

    // Radiateurs Legrand
    {
      entity_id: 'switch.legrand_radiateur_sud_salon',
      state: p.radSalonSud[0],
      attributes: { friendly_name: 'Radiateur Sud Salon', nominal_w: 1200 },
    },
    {
      entity_id: 'sensor.legrand_radiateur_sud_salon_power',
      state: String(p.radSalonSud[1]),
      attributes: { friendly_name: 'Puissance Radiateur Sud Salon', unit_of_measurement: 'W' },
    },
    {
      entity_id: 'switch.legrand_radiateur_nord_salon',
      state: p.radSalonNord[0],
      attributes: { friendly_name: 'Radiateur Nord Salon', nominal_w: 950 },
    },
    {
      entity_id: 'sensor.legrand_radiateur_nord_salon_power',
      state: String(p.radSalonNord[1]),
      attributes: { friendly_name: 'Puissance Radiateur Nord Salon', unit_of_measurement: 'W' },
    },
    {
      entity_id: 'switch.legrand_radiateur_cuisine',
      state: p.radCuisine[0],
      attributes: { friendly_name: 'Radiateur Cuisine', nominal_w: 680 },
    },
    {
      entity_id: 'sensor.legrand_radiateur_cuisine_power',
      state: String(p.radCuisine[1]),
      attributes: { friendly_name: 'Puissance Radiateur Cuisine', unit_of_measurement: 'W' },
    },
    {
      entity_id: 'switch.legrand_radiateur_chambre',
      state: p.radChambre[0],
      attributes: { friendly_name: 'Radiateur Chambre', nominal_w: 790 },
    },
    {
      entity_id: 'sensor.legrand_radiateur_chambre_power',
      state: String(p.radChambre[1]),
      attributes: { friendly_name: 'Puissance Radiateur Chambre', unit_of_measurement: 'W' },
    },

    // Énergie cumulée par zone
    {
      entity_id: 'sensor.chauffage_salon_energy',
      state: '1428.4',
      attributes: { friendly_name: 'Énergie Salon', unit_of_measurement: 'kWh' },
    },
    {
      entity_id: 'sensor.chauffage_cuisine_energy',
      state: '642.8',
      attributes: { friendly_name: 'Énergie Cuisine', unit_of_measurement: 'kWh' },
    },
    {
      entity_id: 'sensor.chauffage_chambre_energy',
      state: '814.2',
      attributes: { friendly_name: 'Énergie Chambre', unit_of_measurement: 'kWh' },
    },

    // Programmateurs Tempo
    {
      entity_id: 'switch.schedule_chauffage_jour',
      state: 'on',
      attributes: { friendly_name: 'Programmateur Tempo Jour' },
    },
    {
      entity_id: 'switch.schedule_chauffage_nuit',
      state: p.chambreMode === 'heat' ? 'on' : 'off',
      attributes: { friendly_name: 'Programmateur Nuit Chambre' },
    },

    // Fenêtres & Portes
    {
      entity_id: 'binary_sensor.fenetre_salon',
      state: p.winSalon,
      attributes: { friendly_name: 'Fenêtre Salon', device_class: 'window' },
    },
    {
      entity_id: 'binary_sensor.fenetre_cuisine',
      state: p.winCuisine,
      attributes: { friendly_name: 'Fenêtre Cuisine', device_class: 'window' },
    },
    {
      entity_id: 'binary_sensor.fenetre_chambre',
      state: p.winChambre,
      attributes: { friendly_name: 'Fenêtre Chambre', device_class: 'window' },
    },
    {
      entity_id: 'binary_sensor.porte_entree',
      state: 'off',
      attributes: { friendly_name: "Porte d'entrée", device_class: 'door' },
    },
    {
      entity_id: 'light.salon',
      state: p.vincent === 'home' || p.gaelle === 'home' ? 'on' : 'off',
      attributes: { friendly_name: 'Lumière Salon' },
    },
    {
      entity_id: 'light.bureau',
      state: p.vincent === 'home' ? 'on' : 'off',
      attributes: { friendly_name: 'Lampe Bureau' },
    },
    {
      entity_id: 'sensor.bureau_temperature',
      state: String((p.chambreCur + 1.1).toFixed(1)),
      attributes: {
        friendly_name: 'Température Bureau',
        device_class: 'temperature',
        unit_of_measurement: '°C',
      },
    },
    {
      entity_id: 'sensor.salle_de_bain_humidity',
      state: String(Math.min(78, p.chambreHum + 11)),
      attributes: {
        friendly_name: 'Humidité Salle de bain',
        device_class: 'humidity',
        unit_of_measurement: '%',
      },
    },

    // Linky & Mix Réseau
    {
      entity_id: 'sensor.zlinky_tic_ccasn',
      state: String(linkyW),
      attributes: {
        friendly_name: 'Linky Puissance instantanée',
        unit_of_measurement: 'W',
        base_load_w: p.baseLoadW,
      },
    },
    {
      entity_id: 'sensor.zlinky_tic_sinsts',
      state: String(Math.round(linkyW * 1.04)),
      attributes: { friendly_name: 'Linky VA soutirés', unit_of_measurement: 'VA' },
    },
    {
      entity_id: 'sensor.zlinky_tic_umoy1',
      state: String(p.volt),
      attributes: { friendly_name: 'Tension réseau', unit_of_measurement: 'V' },
    },
    {
      entity_id: 'sensor.zlinky_tic_pref',
      state: '9',
      attributes: { friendly_name: 'Puissance souscrite', unit_of_measurement: 'kVA' },
    },
    {
      entity_id: 'sensor.zlinky_tic_current_tarif',
      state: p.tarif,
      attributes: { friendly_name: 'Tarif Linky actuel' },
    },
    {
      entity_id: 'sensor.zlinky_tic_east',
      state: '18452.6',
      attributes: { friendly_name: 'Linky Index Total', unit_of_measurement: 'kWh' },
    },
    {
      entity_id: 'input_number.limite_puissance_soutiree',
      state: '4500',
      attributes: { friendly_name: 'Limite puissance soutirée', unit_of_measurement: 'W' },
    },
    {
      entity_id: 'sensor.electricity_maps_intensite_carbone',
      state: String(p.carbon),
      attributes: { friendly_name: 'Intensité carbone', unit_of_measurement: 'gCO₂eq/kWh' },
    },
    {
      entity_id: 'sensor.electricity_maps_pourcentage_d_energies_fossiles_du_reseau',
      state: String(p.fossilPct),
      attributes: { friendly_name: 'Énergies fossiles réseau', unit_of_measurement: '%' },
    },

    // Médias
    {
      entity_id: 'media_player.denon_ceol',
      state: p.denonState,
      attributes: {
        friendly_name: 'Denon CEOL Salon',
        volume_level: p.denonVol,
        is_volume_muted: p.denonMuted,
        source: p.denonSource,
      },
    },
    {
      entity_id: 'media_player.tv_salon',
      state: p.tvState,
      attributes: {
        friendly_name: 'TV Salon',
        volume_level: 0.22,
        is_volume_muted: false,
        source: 'HDMI 1',
      },
    },

    // Système & Infrastructure
    {
      entity_id: 'binary_sensor.bbox_etat_du_reseau_etendu_wan',
      state: p.wan,
      attributes: { friendly_name: 'Bbox WAN' },
    },
    {
      entity_id: 'sensor.bbox_ip_externe',
      state: '89.156.42.118',
      attributes: { friendly_name: 'Bbox IP externe' },
    },
    {
      entity_id: 'binary_sensor.rpi_power_status',
      state: p.rpiProblem,
      attributes: { friendly_name: 'Alimentation RPi', device_class: 'problem' },
    },
    {
      entity_id: 'binary_sensor.zigbee2mqtt_bridge_connection_state',
      state: p.z2m,
      attributes: { friendly_name: 'Zigbee2MQTT Bridge' },
    },
    {
      entity_id: 'sensor.zigbee2mqtt_bridge_version',
      state: '2.1.3',
      attributes: { friendly_name: 'Version Zigbee2MQTT' },
    },
    {
      entity_id: 'binary_sensor.terminal_ssh_en_cours_d_execution',
      state: 'on',
      attributes: { friendly_name: 'Terminal & SSH' },
    },
    {
      entity_id: 'sensor.terminal_ssh_pourcentage_du_processeur',
      state: '1.2',
      attributes: { friendly_name: 'CPU SSH', unit_of_measurement: '%' },
    },
    {
      entity_id: 'sensor.terminal_ssh_pourcentage_de_memoire',
      state: '3.8',
      attributes: { friendly_name: 'RAM SSH', unit_of_measurement: '%' },
    },
    {
      entity_id: 'binary_sensor.mosquitto_broker_en_cours_d_execution',
      state: 'on',
      attributes: { friendly_name: 'Mosquitto Broker' },
    },
    {
      entity_id: 'sensor.mosquitto_broker_pourcentage_du_processeur',
      state: '2.4',
      attributes: { friendly_name: 'CPU Mosquitto', unit_of_measurement: '%' },
    },
    {
      entity_id: 'sensor.mosquitto_broker_pourcentage_de_memoire',
      state: '4.1',
      attributes: { friendly_name: 'RAM Mosquitto', unit_of_measurement: '%' },
    },
    {
      entity_id: 'sensor.backup_derniere_sauvegarde_automatique_reussie',
      state: hour(-p.backupHoursAgo),
      attributes: { friendly_name: 'Dernière sauvegarde' },
    },
    {
      entity_id: 'sensor.backup_prochaine_sauvegarde_automatique_programmee',
      state: hour(24 - p.backupHoursAgo),
      attributes: { friendly_name: 'Prochaine sauvegarde' },
    },
    {
      entity_id: 'sensor.backup_etat_du_gestionnaire_de_sauvegarde',
      state: 'idle',
      attributes: { friendly_name: 'État sauvegardes' },
    },
    {
      entity_id: 'sensor.onedrive_etat_du_drive',
      state: p.onedrive,
      attributes: { friendly_name: 'OneDrive' },
    },

    // Mises à jour
    {
      entity_id: 'update.home_assistant_core_update',
      state: p.updates >= 1 ? 'on' : 'off',
      attributes: { friendly_name: 'Home Assistant Core' },
    },
    {
      entity_id: 'update.zigbee2mqtt_update',
      state: p.updates >= 2 ? 'on' : 'off',
      attributes: { friendly_name: 'Zigbee2MQTT' },
    },
    {
      entity_id: 'update.esp_home_update',
      state: p.updates >= 3 ? 'on' : 'off',
      attributes: { friendly_name: 'ESPHome' },
    },

    // Batteries & Entités indisponibles éventuelles
    {
      entity_id: 'sensor.aqara_w100_chambre_battery',
      state: String(p.w100Bat),
      attributes: {
        friendly_name: 'Aqara W100 Chambre Batterie',
        device_class: 'battery',
        unit_of_measurement: '%',
      },
    },
    {
      entity_id: 'sensor.fenetre_chambre_battery',
      state: String(p.winBat),
      attributes: {
        friendly_name: 'Capteur Fenêtre Chambre Batterie',
        device_class: 'battery',
        unit_of_measurement: '%',
      },
    },
    {
      entity_id: 'sensor.machine_a_cafe_etat',
      state: p.coffeeAvail,
      attributes: { friendly_name: 'Machine à café État' },
    },
    {
      entity_id: 'switch.machine_a_cafe_power',
      state: p.coffeeAvail,
      attributes: { friendly_name: 'Machine à café Prise' },
    },
  ];
}

function buildScenarioHist(scenarioId, now = new Date()) {
  const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0);
  const startTs = Math.floor(midnight.getTime() / 1000);
  const nowTs = Math.floor(now.getTime() / 1000);
  const span = Math.max(3600, nowTs - startTs);
  const step = 600; // 10 min

  const scale =
    scenarioId === 'rainy_peak'
      ? 1.45
      : scenarioId === 'storm_empty'
        ? 0.55
        : scenarioId === 'autumn_night'
          ? 0.88
          : 1.0;

  const power = [];
  for (let ts = startTs; ts <= nowTs; ts += step) {
    const h = new Date(ts * 1000).getHours() + new Date(ts * 1000).getMinutes() / 60;
    let w = 260;
    if (h >= 6.5 && h <= 9.5) w = 1850 + Math.sin((h - 6.5) * 1.1) * 750;
    else if (h > 9.5 && h < 17.5) w = 520 + Math.sin(h * 1.7) * 260;
    else if (h >= 17.5 && h <= 22.5) w = 2100 + Math.cos((h - 19.5) * 0.9) * 850;
    else w = 310 + Math.sin(h * 2.1) * 80;
    power.push([ts, Math.max(180, Math.round(w * scale))]);
  }

  // Fallback si on démarre juste après minuit : garantir au moins quelques points
  if (power.length < 18) {
    power.length = 0;
    for (let i = 36; i >= 0; i--) {
      const ts = nowTs - i * step;
      const w = Math.round((780 + Math.sin(i * 0.45) * 520 + (i < 6 ? 700 : 0)) * scale);
      power.push([ts, Math.max(180, w)]);
    }
  }

  const todayLinkyKwh = Number((14.2 * scale * Math.max(0.35, span / 86400)).toFixed(1));
  const salonKwh = Number((5.8 * scale).toFixed(1));
  const cuisineKwh = Number((2.1 * scale).toFixed(1));
  const chambreKwh = Number((3.0 * scale).toFixed(1));

  // Série horaire sur 62 jours pour tendances 24h / 30j et projection mensuelle
  const hourlyChange = [];
  const totalHours = 62 * 24;
  const currentHourTs = Math.floor(nowTs / 3600) * 3600;
  for (let i = totalHours; i >= 0; i--) {
    const ts = currentHourTs - i * 3600;
    const h = new Date(ts * 1000).getHours();
    const base = h >= 6 && h <= 22 ? 0.85 : 0.35;
    const wave = 0.25 * Math.sin(i * 0.27);
    const recentBoost = i < 24 ? (scenarioId === 'rainy_peak' ? 1.28 : 0.96) : 1.0;
    hourlyChange.push([ts, Math.max(0.12, Number(((base + wave) * recentBoost).toFixed(3)))]);
  }

  return {
    power,
    totals: {
      'sensor.zlinky_tic_east': { first: 18438.4, last: 18438.4 + todayLinkyKwh, unit: 'kWh' },
      'sensor.chauffage_salon_energy': { first: 1422.6, last: 1422.6 + salonKwh, unit: 'kWh' },
      'sensor.chauffage_cuisine_energy': { first: 640.7, last: 640.7 + cuisineKwh, unit: 'kWh' },
      'sensor.chauffage_chambre_energy': { first: 811.2, last: 811.2 + chambreKwh, unit: 'kWh' },
    },
    hourlyChange,
    fetched: new Date(now),
  };
}

export function buildDemoRegistries() {
  return {
    floors: {
      rdc: { floor_id: 'rdc', name: 'Rez-de-chaussée', level: 0, icon: 'mdi:home-floor-0' },
      etage_1: { floor_id: 'etage_1', name: '1er étage', level: 1, icon: 'mdi:home-floor-1' },
    },
    areas: {
      salon: { area_id: 'salon', name: 'Salon', floor_id: 'rdc', icon: 'mdi:sofa' },
      cuisine: { area_id: 'cuisine', name: 'Cuisine', floor_id: 'rdc', icon: 'mdi:silverware-fork-knife' },
      entree: { area_id: 'entree', name: 'Entrée', floor_id: 'rdc', icon: 'mdi:door' },
      chambre: { area_id: 'chambre', name: 'Chambre', floor_id: 'etage_1', icon: 'mdi:bed' },
      bureau: { area_id: 'bureau', name: 'Bureau', floor_id: 'etage_1', icon: 'mdi:desk' },
      salle_de_bain: { area_id: 'salle_de_bain', name: 'Salle de bain', floor_id: 'etage_1', icon: 'mdi:shower' },
    },
    entities: {
      'climate.salon_versatile': { entity_id: 'climate.salon_versatile', area_id: 'salon' },
      'climate.aqara_w100_salon': { entity_id: 'climate.aqara_w100_salon', area_id: 'salon' },
      'sensor.aqara_w100_salon_humidity': { entity_id: 'sensor.aqara_w100_salon_humidity', area_id: 'salon' },
      'switch.legrand_radiateur_sud_salon': { entity_id: 'switch.legrand_radiateur_sud_salon', area_id: 'salon' },
      'switch.legrand_radiateur_nord_salon': { entity_id: 'switch.legrand_radiateur_nord_salon', area_id: 'salon' },
      'binary_sensor.fenetre_salon': { entity_id: 'binary_sensor.fenetre_salon', area_id: 'salon' },
      'media_player.denon_ceol': { entity_id: 'media_player.denon_ceol', area_id: 'salon' },
      'light.salon': { entity_id: 'light.salon', area_id: 'salon' },
      'climate.cuisine_versatile': { entity_id: 'climate.cuisine_versatile', area_id: 'cuisine' },
      'climate.aqara_w100_cuisine': { entity_id: 'climate.aqara_w100_cuisine', area_id: 'cuisine' },
      'sensor.aqara_w100_cuisine_humidity': { entity_id: 'sensor.aqara_w100_cuisine_humidity', area_id: 'cuisine' },
      'switch.legrand_radiateur_cuisine': { entity_id: 'switch.legrand_radiateur_cuisine', area_id: 'cuisine' },
      'binary_sensor.fenetre_cuisine': { entity_id: 'binary_sensor.fenetre_cuisine', area_id: 'cuisine' },
      'binary_sensor.porte_entree': { entity_id: 'binary_sensor.porte_entree', area_id: 'entree' },
      'climate.chambre_versatile': { entity_id: 'climate.chambre_versatile', area_id: 'chambre' },
      'climate.aqara_w100_chambre': { entity_id: 'climate.aqara_w100_chambre', area_id: 'chambre' },
      'sensor.aqara_w100_chambre_humidity': { entity_id: 'sensor.aqara_w100_chambre_humidity', area_id: 'chambre' },
      'switch.legrand_radiateur_chambre': { entity_id: 'switch.legrand_radiateur_chambre', area_id: 'chambre' },
      'binary_sensor.fenetre_chambre': { entity_id: 'binary_sensor.fenetre_chambre', area_id: 'chambre' },
      'light.bureau': { entity_id: 'light.bureau', area_id: 'bureau' },
      'sensor.bureau_temperature': { entity_id: 'sensor.bureau_temperature', area_id: 'bureau' },
      'sensor.salle_de_bain_humidity': { entity_id: 'sensor.salle_de_bain_humidity', area_id: 'salle_de_bain' },
    },
    devices: {},
  };
}

export class DemoSimulator {
  constructor(initialScenario = 'winter_morning') {
    this.scenarioId = initialScenario;
    this.states = buildScenarioStates(initialScenario);
    this.hist = buildScenarioHist(initialScenario);
    this.registries = buildDemoRegistries();
  }

  setScenario(scenarioId) {
    this.scenarioId = scenarioId;
    this.states = buildScenarioStates(scenarioId);
    this.hist = buildScenarioHist(scenarioId);
  }

  getStates() {
    return clone(this.states);
  }

  getRegistries() {
    return clone(this.registries);
  }

  getHist() {
    return {
      power: this.hist.power.map((p) => [...p]),
      totals: clone(this.hist.totals),
      hourlyChange: this.hist.hourlyChange.map((p) => [...p]),
      fetched: new Date(this.hist.fetched),
    };
  }

  _find(eid) {
    return this.states.find((s) => s.entity_id === eid) || null;
  }

  _recomputePower() {
    let radSum = 0;
    for (const s of this.states) {
      if (s.entity_id.startsWith('sensor.legrand_radiateur_') && s.entity_id.endsWith('_power')) {
        radSum += Number(s.state) || 0;
      }
    }
    const linky = this._find('sensor.zlinky_tic_ccasn');
    const sinsts = this._find('sensor.zlinky_tic_sinsts');
    if (linky) {
      const baseLoad = Number(linky.attributes?.base_load_w) || 360;
      const total = Math.round(baseLoad + radSum);
      linky.state = String(total);
      if (sinsts) sinsts.state = String(Math.round(total * 1.04));
      const nowTs = Math.floor(Date.now() / 1000);
      if (this.hist.power.length > 0) {
        this.hist.power[this.hist.power.length - 1] = [nowTs, total];
      }
    }
  }

  tick() {
    const linky = this._find('sensor.zlinky_tic_ccasn');
    if (linky) {
      const base = Number(linky.attributes?.base_load_w) || 360;
      const jitter = Math.round((Math.random() - 0.5) * 44);
      linky.attributes.base_load_w = Math.max(180, Math.min(750, base + jitter));
    }
    const weather = this._find('weather.avon');
    if (weather && typeof weather.attributes.wind_speed === 'number') {
      const w = weather.attributes.wind_speed + (Math.random() - 0.5) * 0.5;
      weather.attributes.wind_speed = Number(Math.max(0.5, Math.min(22, w)).toFixed(1));
    }
    this._recomputePower();
  }

  applyService(domain, service, data = {}) {
    const eid = data.entity_id;
    const target = eid ? this._find(eid) : null;
    if (!target) return false;

    if (domain === 'climate' && service === 'set_hvac_mode') {
      const mode = data.hvac_mode === 'off' ? 'off' : 'heat';
      target.state = mode;
      const slug = ['salon', 'cuisine', 'chambre'].find((z) => eid.includes(z));
      if (slug) {
        const cur = Number(target.attributes.current_temperature ?? 19);
        const set = Number(target.attributes.temperature ?? 19);
        const shouldHeat = mode === 'heat' && cur < set + 0.2;
        target.attributes.hvac_action = shouldHeat ? 'heating' : mode === 'off' ? 'off' : 'idle';
        this._syncZoneRadiators(slug, shouldHeat);
      }
      this._recomputePower();
      return true;
    }

    if (domain === 'climate' && service === 'set_temperature') {
      const temp = Number(data.temperature);
      if (Number.isFinite(temp)) {
        target.attributes.temperature = temp;
        const slug = ['salon', 'cuisine', 'chambre'].find((z) => eid.includes(z));
        if (slug) {
          const cur = Number(target.attributes.current_temperature ?? 19);
          const shouldHeat = target.state !== 'off' && temp > cur - 0.1;
          target.attributes.hvac_action = shouldHeat ? 'heating' : target.state === 'off' ? 'off' : 'idle';
          // Synchroniser W100 / Versatile dans la même pièce
          for (const st of this.states) {
            if (st.entity_id.startsWith('climate.') && st.entity_id.includes(slug)) {
              st.attributes.temperature = temp;
              if (st.attributes.hvac_action !== undefined) {
                st.attributes.hvac_action = target.attributes.hvac_action;
              }
            }
          }
          this._syncZoneRadiators(slug, shouldHeat);
        }
        this._recomputePower();
        return true;
      }
    }

    if (domain === 'switch' && service === 'toggle') {
      const next = target.state === 'on' ? 'off' : 'on';
      target.state = next;
      if (eid.startsWith('switch.legrand_radiateur_')) {
        const powerEid = `sensor.${eid.slice(7)}_power`;
        const pSensor = this._find(powerEid);
        if (pSensor) {
          const nominal = Number(target.attributes.nominal_w || 850);
          pSensor.state = next === 'on' ? String(nominal) : '0';
        }
        this._recomputePower();
      }
      return true;
    }

    if (domain === 'media_player' && service === 'play_pause') {
      target.state = target.state === 'playing' ? 'paused' : 'playing';
      return true;
    }

    if (domain === 'media_player' && service === 'volume_set') {
      const lvl = Number(data.volume_level);
      if (Number.isFinite(lvl)) {
        target.attributes.volume_level = Math.max(0, Math.min(1, lvl));
      }
      return true;
    }

    if (domain === 'media_player' && service === 'volume_mute') {
      target.attributes.is_volume_muted = Boolean(data.is_volume_muted);
      return true;
    }

    return false;
  }

  _syncZoneRadiators(slug, active) {
    for (const st of this.states) {
      if (
        st.entity_id.startsWith('switch.legrand_radiateur_') &&
        st.entity_id.includes(slug) &&
        !st.entity_id.endsWith('_device_mode')
      ) {
        st.state = active ? 'on' : 'off';
        const pSensor = this._find(`sensor.${st.entity_id.slice(7)}_power`);
        if (pSensor) {
          const nominal = Number(st.attributes.nominal_w || 850);
          pSensor.state = active ? String(nominal) : '0';
        }
      }
    }
  }
}
