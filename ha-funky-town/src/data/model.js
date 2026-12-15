/**
 * Port fidèle du modèle de données de `ha-tui/src/model.rs` vers JavaScript,
 * enrichi avec des détails de pièces/médias utiles au diorama 3D et aux cartes UI.
 */

export function frWeather(code) {
  switch (code) {
    case 'clear-night':
      return 'Ciel dégagé (nuit)';
    case 'sunny':
    case 'clear-day':
      return 'Ensoleillé';
    case 'partlycloudy':
      return 'Peu nuageux';
    case 'cloudy':
      return 'Nuageux';
    case 'rainy':
    case 'pouring':
      return 'Pluvieux';
    case 'snowy':
    case 'snowy-rainy':
      return 'Neigeux';
    case 'windy':
    case 'windy-variant':
      return 'Venteux';
    case 'foggy':
      return 'Brouillard';
    case 'thunderstorm':
      return 'Orageux';
    case 'exceptional':
      return 'Exceptionnel';
    default:
      return code || '—';
  }
}

export function windFrench(deg) {
  if (!Number.isFinite(deg)) return null;
  const DIRS = ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'];
  const norm = ((deg % 360) + 360) % 360;
  const idx = Math.floor((norm + 22.5) / 45) % 8;
  return DIRS[idx];
}

export function tsHm(iso) {
  if (!iso || typeof iso !== 'string') return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

export function deltaKwh(hist, eid) {
  const entry = hist?.totals?.[eid];
  if (!entry) return null;
  const { first, last, unit } = entry;
  if (!Number.isFinite(first) || !Number.isFinite(last)) return null;
  const v = last >= first ? last - first : last;
  if (unit === 'kWh') return v;
  if (unit === 'Wh') return v / 1000;
  return null;
}

export function windowSum(pts, a, b) {
  if (!Array.isArray(pts) || pts.length === 0) return 0;
  let sum = 0;
  for (const [ts, v] of pts) {
    const lo = Math.max(ts, a);
    const hi = Math.min(ts + 3600, b);
    if (hi > lo) {
      sum += v * ((hi - lo) / 3600);
    }
  }
  return sum;
}

export function windowDelta(pts, nowSec, spanSec) {
  const last = windowSum(pts, nowSec - spanSec, nowSec);
  const prev = windowSum(pts, nowSec - 2 * spanSec, nowSec - spanSec);
  if (prev > 0) {
    return (100 * (last - prev)) / prev;
  }
  return null;
}

export function comfortMarks(cur, set, hum) {
  const marks = [];
  if (Number.isFinite(cur) && Number.isFinite(set)) {
    const d = cur - set;
    if (d < -1.0) marks.push({ label: 'froid', warn: true });
    else if (d > 1.5) marks.push({ label: 'trop chaud', warn: true });
  }
  if (Number.isFinite(hum)) {
    if (hum < 35.0) marks.push({ label: 'sec', warn: true });
    else if (hum > 65.0) marks.push({ label: 'humide', warn: true });
  }
  return marks;
}

export function airVerdict(idx) {
  if (idx <= 50) return { label: 'bonne', good: true };
  if (idx <= 100) return { label: 'modérée', good: false };
  return { label: 'mauvaise', good: false };
}

function prettifyPrefix(k) {
  if (k.startsWith('machine_a_cafe')) return 'Machine à café';
  if (k.startsWith('lixee_zlinky')) return 'Coûts Linky';
  const s = k.replace(/_/g, ' ');
  return s ? s[0].toUpperCase() + s.slice(1) : 'Inconnu';
}

function numVal(st) {
  if (!st || typeof st.state !== 'string') return null;
  const n = Number(st.state);
  return st.state.trim() !== '' && Number.isFinite(n) ? n : null;
}

function fattr(st, key) {
  const v = st?.attributes?.[key];
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v))) return Number(v);
  return null;
}

function sattr(st, key) {
  const v = st?.attributes?.[key];
  return typeof v === 'string' ? v : null;
}

function friendlyName(st) {
  return sattr(st, 'friendly_name') || st?.entity_id || '';
}

function isSameLocalDay(isoA, dateB) {
  if (!isoA) return false;
  const d = new Date(isoA);
  if (Number.isNaN(d.getTime())) return false;
  return (
    d.getFullYear() === dateB.getFullYear() &&
    d.getMonth() === dateB.getMonth() &&
    d.getDate() === dateB.getDate()
  );
}

function formatRadiatorName(entityId, slug) {
  const rest = entityId.replace(/^switch\.legrand_radiateur_/, '');
  return rest
    .split('_')
    .filter((p) => p && p !== slug)
    .map((p) => p[0].toUpperCase() + p.slice(1))
    .join(' ');
}

function normalizeKey(str) {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

const OUTDOOR_AREA_RE =
  /\b(jardin|exterieur|terrasse|balcon|piscine|cour|allee|potager|pelouse|outside|garden|patio|yard|balcony)\b/;

export function inferRoomKind(name = '', icon = '') {
  const txt = `${normalizeKey(name).replace(/_/g, ' ')} ${String(icon || '').toLowerCase()}`;
  if (/(salon|sejour|living|sofa|tv|television)/.test(txt)) return 'salon';
  if (/(cuisine|kitchen|silverware|stove|repas|manger|dining)/.test(txt)) return 'cuisine';
  if (/(chambre|bedroom|suite|dortoir|bed|nuit)/.test(txt)) return 'chambre';
  if (/(salle de bain|sdb|bain|douche|bath|shower|wc|toilette)/.test(txt)) return 'sdb';
  if (/(bureau|office|desk|etude|travail|atelier)/.test(txt)) return 'bureau';
  if (/(entree|couloir|hall|palier|escalier|vestibule|door|foyer)/.test(txt)) return 'entree';
  if (/(garage|cave|buanderie|cellier|sous sol|chaufferie|laundry|basement)/.test(txt)) return 'garage';
  return 'generic';
}

function buildBuilding(states, zones, hist, registries) {
  const byId = new Map();
  for (const s of states) {
    if (s && s.entity_id) byId.set(s.entity_id, s);
  }
  const get = (eid) => byId.get(eid) || null;
  const num = (eid) => numVal(get(eid));

  const areasMap = registries?.areas && typeof registries.areas === 'object' ? registries.areas : {};
  const floorsMap = registries?.floors && typeof registries.floors === 'object' ? registries.floors : {};
  const entitiesMap =
    registries?.entities && typeof registries.entities === 'object' ? registries.entities : {};
  const devicesMap =
    registries?.devices && typeof registries.devices === 'object' ? registries.devices : {};

  const areaValues = Object.values(areasMap).filter((a) => a && a.area_id);
  const zonesBySlug = new Map(zones.map((z) => [normalizeKey(z.slug || z.name), z]));

  // Repli 1 étage classique (Salon, Cuisine, Chambre) si aucun registre d'aires HA n'est défini
  if (areaValues.length === 0) {
    const fallbackDoors = states
      .filter(
        (s) =>
          s.entity_id.startsWith('binary_sensor.') &&
          ['door', 'garage_door', 'opening'].includes(sattr(s, 'device_class') || '')
      )
      .map((s) => ({
        entityId: s.entity_id,
        name: friendlyName(s),
        open: s.state === 'on',
      }));
    const mediaPlayingAny = states.some(
      (s) => s.entity_id.startsWith('media_player.') && s.state === 'playing'
    );
    const rooms = zones.map((z) => ({
      areaId: z.slug,
      slug: z.slug,
      name: z.name,
      floorId: 'rdc',
      kind: inferRoomKind(z.name),
      vtherm: z.vtherm,
      w100: z.w100,
      currentTemp: z.currentTemp,
      targetTemp: z.targetTemp,
      minTemp: z.minTemp,
      maxTemp: z.maxTemp,
      step: z.step,
      hvacMode: z.hvacMode,
      presetMode: z.presetMode,
      heating: z.heating,
      humidityVal: z.humidityVal,
      comfortMarks: z.comfortMarks,
      radiators: z.radiators,
      todayKwh: z.todayKwh,
      windowOpen: z.windowOpen,
      windows: z.windowEid ? [{ entityId: z.windowEid, name: `Fenêtre ${z.name}`, open: z.windowOpen }] : [],
      doors: z.slug === 'salon' ? fallbackDoors : [],
      doorOpen: z.slug === 'salon' && fallbackDoors.some((d) => d.open),
      lightsOn: false,
      mediaPlaying: z.slug === 'salon' && mediaPlayingAny,
    }));
    return {
      hasRegistry: false,
      floors: [
        {
          floorId: 'rdc',
          name: 'Rez-de-chaussée',
          level: 0,
          rooms,
        },
      ],
      totalRooms: rooms.length,
    };
  }

  // Indexer les entités HA par area_id (via entity_registry puis device_registry)
  const entitiesByArea = new Map();
  for (const s of states) {
    const reg = entitiesMap[s.entity_id];
    const devArea = reg?.device_id ? devicesMap[reg.device_id]?.area_id : null;
    const areaId = reg?.area_id || devArea || null;
    if (areaId) {
      if (!entitiesByArea.has(areaId)) entitiesByArea.set(areaId, []);
      entitiesByArea.get(areaId).push(s);
    }
  }

  // Filtrer les zones clairement extérieures qui n'ont pas d'étage attribué
  const interiorAreas = areaValues.filter((a) => {
    if (a.floor_id) return true;
    const norm = normalizeKey(a.name || a.area_id).replace(/_/g, ' ');
    return !OUTDOOR_AREA_RE.test(norm);
  });
  const activeAreas = interiorAreas.length > 0 ? interiorAreas : areaValues;

  // Regrouper par étage
  const floorBuckets = new Map();
  for (const area of activeAreas) {
    const fObj = area.floor_id ? floorsMap[area.floor_id] : null;
    const floorId = fObj ? fObj.floor_id : '__rdc__';
    if (!floorBuckets.has(floorId)) {
      floorBuckets.set(floorId, {
        floorId,
        name: fObj?.name || 'Rez-de-chaussée',
        level: Number.isFinite(Number(fObj?.level)) ? Number(fObj.level) : 0,
        rooms: [],
      });
    }

    const slug = normalizeKey(area.area_id || area.name);
    const kind = inferRoomKind(area.name, area.icon);
    const zoneMatch =
      zonesBySlug.get(slug) ||
      zonesBySlug.get(normalizeKey(area.name)) ||
      null;

    const areaEntities = entitiesByArea.get(area.area_id) || [];
    const climates = areaEntities.filter((s) => s.entity_id.startsWith('climate.'));
    const vthermState =
      climates.find((s) => s.entity_id.includes('versatile')) ||
      climates.find((s) => !s.entity_id.includes('aqara')) ||
      climates[0] ||
      (zoneMatch?.vtherm ? get(zoneMatch.vtherm) : null);
    const w100State =
      climates.find((s) => s.entity_id.includes('aqara')) ||
      (zoneMatch?.w100 ? get(zoneMatch.w100) : null);

    const tempSensor =
      (area.temperature_entity_id ? get(area.temperature_entity_id) : null) ||
      areaEntities.find(
        (s) => s.entity_id.startsWith('sensor.') && sattr(s, 'device_class') === 'temperature'
      );
    const humSensor =
      (area.humidity_entity_id ? get(area.humidity_entity_id) : null) ||
      areaEntities.find(
        (s) => s.entity_id.startsWith('sensor.') && sattr(s, 'device_class') === 'humidity'
      );

    const currentTemp =
      fattr(vthermState, 'current_temperature') ??
      fattr(w100State, 'current_temperature') ??
      numVal(tempSensor) ??
      zoneMatch?.currentTemp ??
      null;
    const targetTemp =
      fattr(vthermState, 'temperature') ??
      fattr(w100State, 'temperature') ??
      zoneMatch?.targetTemp ??
      null;
    const humidityVal = numVal(humSensor) ?? zoneMatch?.humidityVal ?? null;
    const hvacMode = vthermState?.state ?? w100State?.state ?? zoneMatch?.hvacMode ?? null;
    const heating =
      sattr(vthermState, 'hvac_action') === 'heating' ||
      Boolean(zoneMatch?.heating);

    // Radiateurs dans l'aire (ou repris de zoneMatch)
    let radiators = zoneMatch?.radiators ? [...zoneMatch.radiators] : [];
    if (radiators.length === 0) {
      for (const s of areaEntities) {
        if (
          s.entity_id.startsWith('switch.') &&
          (s.entity_id.includes('radiateur') || s.entity_id.includes('heater')) &&
          !s.entity_id.endsWith('_device_mode')
        ) {
          const powerEid = `sensor.${s.entity_id.slice(7)}_power`;
          radiators.push({
            name: friendlyName(s),
            sw: s.entity_id,
            powerEid,
            powerW: num(powerEid),
            on: s.state === 'on',
          });
        }
      }
    }

    const energySensor = areaEntities.find(
      (s) => s.entity_id.startsWith('sensor.') && s.entity_id.endsWith('_energy')
    );
    const todayKwh =
      zoneMatch?.todayKwh ?? (energySensor ? deltaKwh(hist, energySensor.entity_id) : null);

    const windows = areaEntities
      .filter(
        (s) =>
          s.entity_id.startsWith('binary_sensor.') &&
          (sattr(s, 'device_class') === 'window' ||
            s.entity_id.includes('window') ||
            s.entity_id.includes('fenetre'))
      )
      .map((s) => ({
        entityId: s.entity_id,
        name: friendlyName(s),
        open: s.state === 'on',
      }));
    if (windows.length === 0 && zoneMatch?.windowEid) {
      windows.push({
        entityId: zoneMatch.windowEid,
        name: `Fenêtre ${area.name}`,
        open: zoneMatch.windowOpen,
      });
    }

    const doors = areaEntities
      .filter(
        (s) =>
          s.entity_id.startsWith('binary_sensor.') &&
          (['door', 'garage_door', 'opening'].includes(sattr(s, 'device_class') || '') ||
            s.entity_id.includes('porte') ||
            s.entity_id.includes('door'))
      )
      .map((s) => ({
        entityId: s.entity_id,
        name: friendlyName(s),
        open: s.state === 'on',
      }));

    const lightsOn = areaEntities.some(
      (s) => s.entity_id.startsWith('light.') && s.state === 'on'
    );
    const mediaPlaying = areaEntities.some(
      (s) => s.entity_id.startsWith('media_player.') && s.state === 'playing'
    );

    floorBuckets.get(floorId).rooms.push({
      areaId: area.area_id,
      slug,
      name: area.name || area.area_id,
      floorId,
      kind,
      vtherm: vthermState ? vthermState.entity_id : zoneMatch?.vtherm || null,
      w100: w100State ? w100State.entity_id : zoneMatch?.w100 || null,
      currentTemp,
      targetTemp,
      minTemp: fattr(vthermState, 'min_temp') ?? zoneMatch?.minTemp ?? 5,
      maxTemp: fattr(vthermState, 'max_temp') ?? zoneMatch?.maxTemp ?? 30,
      step: fattr(vthermState, 'target_temp_step') ?? zoneMatch?.step ?? 0.5,
      hvacMode,
      presetMode: sattr(vthermState, 'preset_mode') ?? zoneMatch?.presetMode ?? null,
      heating,
      humidityVal,
      comfortMarks: comfortMarks(currentTemp, targetTemp, humidityVal),
      radiators,
      todayKwh,
      windowOpen: windows.some((w) => w.open),
      windows,
      doors,
      doorOpen: doors.some((d) => d.open),
      lightsOn,
      mediaPlaying,
    });
  }

  // Tri des étages par level croissant, et des pièces (pièces de vie en premier)
  const kindOrder = { salon: 0, cuisine: 1, entree: 2, chambre: 3, bureau: 4, sdb: 5, garage: 6, generic: 7 };
  const floors = Array.from(floorBuckets.values())
    .sort((a, b) => a.level - b.level || a.name.localeCompare(b.name, 'fr'))
    .map((fl) => ({
      ...fl,
      rooms: fl.rooms.sort(
        (a, b) => (kindOrder[a.kind] ?? 9) - (kindOrder[b.kind] ?? 9) || a.name.localeCompare(b.name, 'fr')
      ),
    }));

  const totalRooms = floors.reduce((sum, fl) => sum + fl.rooms.length, 0);
  return { hasRegistry: true, floors, totalRooms };
}

export function buildModel(states = [], hist = {}, options = {}) {
  const admin = Array.isArray(options.adminPersons) ? options.adminPersons : [];
  const billingDay = Number.isFinite(options.billingDay) ? options.billingDay : 1;
  const priceKwh = Number.isFinite(options.priceKwh) ? options.priceKwh : null;
  const nowDate = options.now instanceof Date ? options.now : new Date();
  const nowTs = Math.floor(nowDate.getTime() / 1000);
  const registries = options.registries || null;

  const byId = new Map();
  for (const s of states) {
    if (s && s.entity_id) byId.set(s.entity_id, s);
  }
  const get = (eid) => byId.get(eid) || null;
  const num = (eid) => numVal(get(eid));
  const txt = (eid) => {
    const s = get(eid);
    return s ? s.state : null;
  };

  // ---- Zones de chauffage (Salon, Cuisine, Chambre) ----
  const zones = [];
  let heatingW = 0;
  let heatingOn = 0;
  let heatingTotal = 0;
  const heatingZones = [];
  const zoneKwh = [];

  for (const slug of ['salon', 'cuisine', 'chambre']) {
    const name = slug[0].toUpperCase() + slug.slice(1);
    const vthermState =
      states.find(
        (s) =>
          s.entity_id.startsWith('climate.') &&
          s.entity_id.includes(slug) &&
          s.entity_id.includes('versatile')
      ) || null;
    const vtherm = vthermState ? vthermState.entity_id : null;
    const isHeating = sattr(vthermState, 'hvac_action') === 'heating';
    if (isHeating) heatingZones.push(name);

    const w100State =
      states.find(
        (s) =>
          s.entity_id.startsWith('climate.') &&
          s.entity_id.includes('aqara') &&
          s.entity_id.includes(slug)
      ) || null;
    const w100 = w100State ? w100State.entity_id : null;

    const humEid = `sensor.aqara_w100_${slug}_humidity`;
    const humidity = get(humEid) ? humEid : null;
    const humidityVal = num(humEid);

    const radiators = [];
    for (const s of states) {
      if (
        s.entity_id.startsWith('switch.legrand_radiateur_') &&
        s.entity_id.includes(slug) &&
        !s.entity_id.endsWith('_device_mode')
      ) {
        const powerEid = `sensor.${s.entity_id.slice(7)}_power`;
        const powerVal = num(powerEid);
        const on = s.state === 'on';
        radiators.push({
          name: formatRadiatorName(s.entity_id, slug) || name,
          sw: s.entity_id,
          powerEid,
          powerW: powerVal,
          on,
        });
        heatingTotal += 1;
        if (powerVal !== null) {
          heatingW += powerVal;
          if (powerVal > 0.5) heatingOn += 1;
        }
      }
    }

    const energyState =
      states.find(
        (s) =>
          s.entity_id.startsWith('sensor.') &&
          s.entity_id.includes(slug) &&
          s.entity_id.endsWith('_energy')
      ) || null;
    const energy = energyState ? energyState.entity_id : null;
    const kwhToday = energy ? deltaKwh(hist, energy) : null;
    if (energy) {
      zoneKwh.push({ slug, name, kwh: kwhToday });
    }

    const windowSensor =
      states.find(
        (s) =>
          s.entity_id.startsWith('binary_sensor.') &&
          s.entity_id.includes(slug) &&
          (s.entity_id.includes('window') || s.entity_id.includes('fenetre'))
      ) || null;

    const currentTemp =
      fattr(vthermState, 'current_temperature') ?? fattr(w100State, 'current_temperature');
    const targetTemp = fattr(vthermState, 'temperature') ?? fattr(w100State, 'temperature');
    const hvacMode = vthermState?.state ?? w100State?.state ?? null;
    const presetMode = sattr(vthermState, 'preset_mode');
    const marks = comfortMarks(currentTemp, targetTemp, humidityVal);

    zones.push({
      slug,
      name,
      vtherm,
      w100,
      humidity,
      humidityVal,
      radiators,
      energy,
      todayKwh: kwhToday,
      currentTemp,
      targetTemp,
      minTemp: fattr(vthermState, 'min_temp') ?? 5,
      maxTemp: fattr(vthermState, 'max_temp') ?? 30,
      step: fattr(vthermState, 'target_temp_step') ?? 0.5,
      hvacMode,
      presetMode,
      heating: isHeating,
      comfortMarks: marks,
      windowEid: windowSensor ? windowSensor.entity_id : null,
      windowOpen: windowSensor ? windowSensor.state === 'on' : false,
      w100Mode: w100State?.state ?? null,
      w100Target: fattr(w100State, 'temperature'),
    });
  }

  const schedulers = states
    .filter((s) => s.entity_id.startsWith('switch.schedule_'))
    .map((s) => ({
      entityId: s.entity_id,
      friendly: friendlyName(s),
      on: s.state === 'on',
    }));

  // ---- Extérieur ----
  const outdoorTemp = num('sensor.avon_temperature');
  const weatherEntity = get('weather.avon');
  const weatherCode = weatherEntity ? weatherEntity.state : null;
  const weather = weatherCode ? frWeather(weatherCode) : null;
  const wind = fattr(weatherEntity, 'wind_speed');
  const windBearing = fattr(weatherEntity, 'wind_bearing');
  const windDir = windBearing !== null ? windFrench(windBearing) : null;
  const humidityOut = num('sensor.avon_humidity');
  const rainChance = num('sensor.avon_rain_chance');
  const nextRainIso = txt('sensor.avon_next_rain');
  const nextRain = tsHm(nextRainIso);
  const rainToday = isSameLocalDay(nextRainIso, nowDate);
  const umbrella = (rainChance ?? 0) >= 30 || rainToday;

  const airIndexState =
    states.find(
      (s) =>
        s.entity_id.includes('indice_de_qualite_de_l_air') ||
        s.entity_id.startsWith('sensor.air_quality')
    ) || null;
  const airIndex = numVal(airIndexState);
  const airQualityVerdict = airIndex !== null ? airVerdict(airIndex) : null;

  const rawAlert = txt('sensor.77_weather_alert');
  const alertMap = {
    green: 'verte',
    yellow: 'jaune',
    orange: 'orange',
    red: 'rouge',
  };
  const weatherAlert = rawAlert ? alertMap[rawAlert] || rawAlert : null;
  const cloud = num('sensor.avon_cloud_cover');
  const uv = num('sensor.avon_uv');

  // ---- Énergie ----
  const linkyNowW = num('sensor.zlinky_tic_ccasn');
  const linkySinstsVa = num('sensor.zlinky_tic_sinsts');
  const linkyVolt = num('sensor.zlinky_tic_umoy1');
  const linkyPrefKva = num('sensor.zlinky_tic_pref');
  const linkyTarif = txt('sensor.zlinky_tic_current_tarif');
  const carbon = num('sensor.electricity_maps_intensite_carbone');
  const fossilPct = num('sensor.electricity_maps_pourcentage_d_energies_fossiles_du_reseau');
  const todayKwh = deltaKwh(hist, 'sensor.zlinky_tic_east');
  const hourlyChange = Array.isArray(hist?.hourlyChange) ? hist.hourlyChange : [];
  const trend24h = windowDelta(hourlyChange, nowTs, 86400);
  const trend30d = windowDelta(hourlyChange, nowTs, 30 * 86400);

  // Période de facturation : du dernier renouvellement au prochain
  const d = Math.min(28, Math.max(1, Math.round(billingDay)));
  const y = nowDate.getFullYear();
  const m = nowDate.getMonth(); // 0..11
  const dom = nowDate.getDate();

  let sy = y;
  let sm = m;
  let ey = y;
  let em = m;
  if (dom >= d) {
    if (m === 11) {
      ey = y + 1;
      em = 0;
    } else {
      em = m + 1;
    }
  } else {
    if (m === 0) {
      sy = y - 1;
      sm = 11;
    } else {
      sm = m - 1;
    }
  }
  const periodStart = new Date(sy, sm, d, 0, 0, 0, 0);
  const periodEnd = new Date(ey, em, d, 0, 0, 0, 0);
  const periodStartTs = Math.floor(periodStart.getTime() / 1000);
  const periodEndTs = Math.floor(periodEnd.getTime() / 1000);

  const kwhSince =
    hourlyChange.length > 0 ? windowSum(hourlyChange, periodStartTs, nowTs) : null;
  const daysLeft = Math.floor(Math.max(0, periodEndTs - nowTs) / 86400);

  let kwhProj = null;
  let costSince = null;
  let costProj = null;
  if (kwhSince !== null) {
    const elapsedDays = Math.max(1, nowTs - periodStartTs) / 86400;
    kwhProj = kwhSince + (kwhSince / elapsedDays) * daysLeft;
    if (priceKwh !== null) {
      costSince = kwhSince * priceKwh;
      costProj = kwhProj * priceKwh;
    }
  }

  const powerLimitW = num('input_number.limite_puissance_soutiree');

  // Série de puissance du jour par tranches de 10 minutes
  const powerSeries = [];
  const powerPoints = [];
  let pmin = Infinity;
  let pmax = -Infinity;
  let psum = 0;
  let pn = 0;
  const rawPower = Array.isArray(hist?.power) ? hist.power : [];
  if (rawPower.length > 0) {
    const bucket = 600;
    const start = Math.floor(rawPower[0][0] / bucket) * bucket;
    let cur = start;
    powerSeries.push(0);
    powerPoints.push({ ts: cur, w: 0 });
    let bi = 0;
    for (const [ts, w] of rawPower) {
      while (cur + bucket <= ts) {
        cur += bucket;
        bi += 1;
        powerSeries.push(0);
        powerPoints.push({ ts: cur, w: 0 });
      }
      const clamped = Math.max(0, Math.round(w));
      powerSeries[bi] = clamped;
      powerPoints[bi] = { ts: cur, w: clamped };
      pmin = Math.min(pmin, w);
      pmax = Math.max(pmax, w);
      psum += w;
      pn += 1;
    }
  }
  const powerMinAvgMax = pn > 0 ? { min: pmin, avg: psum / pn, max: pmax } : null;

  // ---- Maison ----
  const persons = states
    .filter((s) => s.entity_id.startsWith('person.'))
    .filter((s) => {
      const id = s.entity_id.replace(/^person\./, '');
      const fn = friendlyName(s);
      return !admin.some(
        (a) => a.toLowerCase() === id.toLowerCase() || a.toLowerCase() === fn.toLowerCase()
      );
    })
    .map((s) => ({
      entityId: s.entity_id,
      name: friendlyName(s),
      home: s.state === 'home',
    }))
    .sort((a, b) => Number(b.home) - Number(a.home) || a.name.localeCompare(b.name, 'fr'));

  const nHome = persons.filter((p) => p.home).length;

  const trackers = states
    .filter((s) => s.entity_id.startsWith('device_tracker.'))
    .map((s) => ({
      name: friendlyName(s),
      state: s.state === 'home' ? 'maison' : s.state === 'not_home' ? 'absent' : s.state,
    }));

  const windowsOpen = states
    .filter(
      (s) =>
        s.entity_id.startsWith('binary_sensor.') &&
        sattr(s, 'device_class') === 'window' &&
        s.state === 'on'
    )
    .map((s) => friendlyName(s));

  const mediaRank = (st) => {
    switch (st) {
      case 'playing':
        return 0;
      case 'on':
      case 'idle':
        return 1;
      case 'paused':
      case 'standby':
        return 2;
      case 'off':
        return 3;
      default:
        return 4;
    }
  };
  const media = states
    .filter((s) => s.entity_id.startsWith('media_player.'))
    .map((s) => ({
      entityId: s.entity_id,
      friendlyName: friendlyName(s),
      state: s.state,
      volumePct: Math.round((fattr(s, 'volume_level') ?? 0) * 100),
      muted: Boolean(s.attributes?.is_volume_muted),
      source: sattr(s, 'source'),
      mediaTitle: sattr(s, 'media_title'),
      mediaArtist: sattr(s, 'media_artist'),
    }))
    .sort(
      (a, b) => mediaRank(a.state) - mediaRank(b.state) || a.entityId.localeCompare(b.entityId)
    );
  const mediaPlaying = media.filter((m) => m.state === 'playing').length;

  // ---- Système ----
  const wanState = get('binary_sensor.bbox_etat_du_reseau_etendu_wan');
  const wanOk = wanState ? wanState.state === 'on' : null;
  const wanIp = txt('sensor.bbox_ip_externe');

  const rpiState = get('binary_sensor.rpi_power_status');
  // Inversé : problem == 'on' signifie défaut d'alimentation
  const rpiPowerOk = rpiState ? rpiState.state !== 'on' : null;

  const z2mState = get('binary_sensor.zigbee2mqtt_bridge_connection_state');
  const z2mOk = z2mState ? z2mState.state === 'on' : null;
  const z2mVersion = txt('sensor.zigbee2mqtt_bridge_version');

  const sshState = get('binary_sensor.terminal_ssh_en_cours_d_execution');
  const sshUp = sshState ? sshState.state === 'on' : null;
  const sshCpu = num('sensor.terminal_ssh_pourcentage_du_processeur');
  const sshMem = num('sensor.terminal_ssh_pourcentage_de_memoire');

  const mosqState = get('binary_sensor.mosquitto_broker_en_cours_d_execution');
  const mosqUp = mosqState ? mosqState.state === 'on' : null;
  const mosqCpu = num('sensor.mosquitto_broker_pourcentage_du_processeur');
  const mosqMem = num('sensor.mosquitto_broker_pourcentage_de_memoire');

  const parseDate = (iso) => {
    if (!iso) return null;
    const dt = new Date(iso);
    return Number.isNaN(dt.getTime()) ? null : dt;
  };
  const backupLast = parseDate(txt('sensor.backup_derniere_sauvegarde_automatique_reussie'));
  const backupNext = parseDate(txt('sensor.backup_prochaine_sauvegarde_automatique_programmee'));
  const backupState = txt('sensor.backup_etat_du_gestionnaire_de_sauvegarde');
  const onedrive = txt('sensor.onedrive_etat_du_drive');

  const updates = states.filter((s) => s.entity_id.startsWith('update.'));
  const updatesTotal = updates.length;
  const updatesPending = updates.filter(
    (s) => s.state !== 'off' && s.state !== 'unknown'
  ).length;

  const unavailMap = new Map();
  for (const s of states) {
    if (s.state === 'unavailable') {
      const part = (s.entity_id.split('.')[1] || '').split('_').slice(0, 3).join('_');
      unavailMap.set(part, (unavailMap.get(part) || 0) + 1);
    }
  }
  const unavailableGroups = Array.from(unavailMap.entries())
    .map(([k, count]) => ({ name: prettifyPrefix(k), count }))
    .sort((a, b) => b.count - a.count);

  const airPollutants = [
    ["Dioxyde d'azote", 'sensor.zone_rurale_sud_est_foret_de_fontainebleau_paris_nitrogen_dioxide'],
    ['Ozone', 'sensor.zone_rurale_sud_est_foret_de_fontainebleau_paris_ozone'],
    ['PM10', 'sensor.zone_rurale_sud_est_foret_de_fontainebleau_paris_pm10'],
    ['PM2.5', 'sensor.zone_rurale_sud_est_foret_de_fontainebleau_paris_pm2_5'],
  ]
    .map(([label, eid]) => {
      const st = get(eid);
      if (!st) return null;
      const unit = sattr(st, 'unit_of_measurement') || '';
      const valNum = numVal(st);
      return {
        label,
        value: `${st.state.trim()} ${unit.trim()}`.trim(),
        num: valNum,
        unit: unit.trim(),
      };
    })
    .filter(Boolean);

  const sunEntity = get('sun.sun');
  const sunRise = tsHm(txt('sensor.sun_next_rising') || sattr(sunEntity, 'next_rising'));
  const sunSet = tsHm(txt('sensor.sun_next_setting') || sattr(sunEntity, 'next_setting'));
  const isNight =
    sunEntity?.state === 'below_horizon' || weatherCode === 'clear-night';

  // ---- Alertes ----
  const alerts = [];
  for (const g of unavailableGroups) {
    alerts.push({
      warn: true,
      category: 'unavailable',
      msg: `${g.name} indisponible (${g.count} entités)`,
    });
  }
  for (const w of windowsOpen) {
    alerts.push({
      warn: false,
      category: 'window',
      msg: `Fenêtre ouverte : ${w}`,
    });
  }
  for (const s of states) {
    if (s.entity_id.startsWith('sensor.') && sattr(s, 'device_class') === 'battery') {
      const v = numVal(s);
      if (v !== null && v < 20) {
        alerts.push({
          warn: v >= 10,
          category: 'battery',
          msg: `Batterie faible : ${friendlyName(s)} (${Math.trunc(v)} %)`,
        });
      }
    }
  }
  if (rpiPowerOk === false) {
    alerts.push({
      warn: false,
      category: 'rpi',
      msg: 'Alimentation du Raspberry Pi en problème',
    });
  }
  if (wanOk === false) {
    alerts.push({
      warn: false,
      category: 'wan',
      msg: 'Bbox : réseau étendu (WAN) hors ligne',
    });
  }
  for (const s of states) {
    if (
      s.entity_id.startsWith('binary_sensor.') &&
      sattr(s, 'device_class') === 'safety' &&
      s.state === 'on'
    ) {
      alerts.push({
        warn: false,
        category: 'safety',
        msg: `Alarme : ${friendlyName(s)}`,
      });
    }
  }
  if (backupLast) {
    const ageHours = (nowDate.getTime() - backupLast.getTime()) / 3600000;
    if (ageHours > 26) {
      const dd = String(backupLast.getDate()).padStart(2, '0');
      const mm = String(backupLast.getMonth() + 1).padStart(2, '0');
      const hh = String(backupLast.getHours()).padStart(2, '0');
      const mi = String(backupLast.getMinutes()).padStart(2, '0');
      alerts.push({
        warn: true,
        category: 'backup',
        msg: `Dernière sauvegarde réussie il y a plus de 24 h (${dd}/${mm} ${hh}:${mi})`,
      });
    }
  }
  if (onedrive && onedrive !== 'normal') {
    alerts.push({
      warn: true,
      category: 'onedrive',
      msg: `OneDrive : état « ${onedrive} »`,
    });
  }

  const doorsOpen = states
    .filter(
      (s) =>
        s.entity_id.startsWith('binary_sensor.') &&
        ['door', 'garage_door', 'opening'].includes(sattr(s, 'device_class') || '') &&
        s.state === 'on'
    )
    .map((s) => friendlyName(s));

  const building = buildBuilding(states, zones, hist, registries);

  return {
    zones,
    building,
    schedulers,
    outdoorTemp,
    weather,
    weatherCode,
    wind,
    windBearing,
    windDir,
    humidityOut,
    rainChance,
    nextRain,
    umbrella,
    weatherAlert,
    cloud,
    uv,
    linkyNowW,
    linkySinstsVa,
    linkyVolt,
    linkyPrefKva,
    linkyTarif,
    carbon,
    fossilPct,
    todayKwh,
    trend24h,
    trend30d,
    periodStart,
    periodEnd,
    daysLeft,
    kwhSince,
    kwhProj,
    costSince,
    costProj,
    zoneKwh,
    powerSeries,
    powerPoints,
    powerMinAvgMax,
    heatingW,
    heatingOn,
    heatingTotal,
    heatingZones,
    powerLimitW,
    persons,
    nHome,
    trackers,
    windowsOpen,
    doorsOpen,
    media,
    mediaPlaying,
    wanOk,
    wanIp,
    rpiPowerOk,
    z2mOk,
    z2mVersion,
    sshUp,
    sshCpu,
    sshMem,
    mosqUp,
    mosqCpu,
    mosqMem,
    backupLast,
    backupNext,
    backupState,
    onedrive,
    updatesPending,
    updatesTotal,
    unavailableGroups,
    air: airPollutants,
    airIndex,
    airVerdict: airQualityVerdict,
    sunRise,
    sunSet,
    isNight,
    alerts,
    entityCount: states.length,
  };
}
