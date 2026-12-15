/**
 * Adaptateur natif pour l'objet `hass` fourni par le frontend Home Assistant
 * (panneau personnalisé `panel_custom` ou carte Lovelace).
 * Aucun jeton requis : utilise directement WebSocket + API authentifiée de la session HA.
 */

export function toNaiveLocalIso(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  const ss = String(date.getSeconds()).padStart(2, '0');
  return `${y}-${m}-${d}T${hh}:${mm}:${ss}`;
}

export function extractStatesFromHass(hass) {
  if (!hass || !hass.states || typeof hass.states !== 'object') return [];
  return Object.values(hass.states);
}

/**
 * Lit les registres étages / pièces / entités / appareils exposés directement
 * sur l'objet `hass` du frontend Home Assistant (HA 2024.4+).
 */
export function extractRegistriesFromHass(hass) {
  if (!hass || typeof hass !== 'object') {
    return { floors: {}, areas: {}, entities: {}, devices: {} };
  }
  return {
    floors: hass.floors && typeof hass.floors === 'object' ? hass.floors : {},
    areas: hass.areas && typeof hass.areas === 'object' ? hass.areas : {},
    entities: hass.entities && typeof hass.entities === 'object' ? hass.entities : {},
    devices: hass.devices && typeof hass.devices === 'object' ? hass.devices : {},
  };
}

function indexByKey(list, key) {
  const out = {};
  if (!Array.isArray(list)) return out;
  for (const item of list) {
    if (item && item[key]) out[item[key]] = item;
  }
  return out;
}

/**
 * Fallback WebSocket si `hass.floors` ou `hass.areas` n'est pas encore peuplé.
 */
export async function fetchRegistriesFromHass(hass) {
  const base = extractRegistriesFromHass(hass);
  const hasAreas = Object.keys(base.areas).length > 0;
  const hasFloors = Object.keys(base.floors).length > 0;
  if (hasAreas && hasFloors) return base;
  if (!hass || typeof hass.callWS !== 'function') return base;

  const next = { ...base };
  try {
    if (!hasFloors) {
      const fl = await hass.callWS({ type: 'config/floor_registry/list' });
      next.floors = indexByKey(fl, 'floor_id');
    }
  } catch {
    // Certains HA plus anciens n'ont pas de floor_registry
  }
  try {
    if (!hasAreas) {
      const ar = await hass.callWS({ type: 'config/area_registry/list' });
      next.areas = indexByKey(ar, 'area_id');
    }
  } catch {
    // ignore
  }
  try {
    if (Object.keys(next.entities).length === 0) {
      const en = await hass.callWS({ type: 'config/entity_registry/list' });
      next.entities = indexByKey(en, 'entity_id');
    }
  } catch {
    // ignore
  }
  try {
    if (Object.keys(next.devices).length === 0) {
      const dv = await hass.callWS({ type: 'config/device_registry/list' });
      next.devices = indexByKey(dv, 'id');
    }
  } catch {
    // ignore
  }
  return next;
}

export function collectHistoryEntityIds(states) {
  const ids = ['sensor.zlinky_tic_ccasn', 'sensor.zlinky_tic_east'];
  for (const slug of ['salon', 'cuisine', 'chambre']) {
    const energy = states.find(
      (s) =>
        s.entity_id.startsWith('sensor.') &&
        s.entity_id.includes(slug) &&
        s.entity_id.endsWith('_energy')
    );
    if (energy) ids.push(energy.entity_id);
  }
  return ids;
}

export function parseHistorySeries(raw, ids, states) {
  const byId = new Map(states.map((s) => [s.entity_id, s]));
  const power = [];
  const totals = {};

  if (Array.isArray(raw)) {
    ids.forEach((eid, idx) => {
      const series = raw[idx];
      if (!Array.isArray(series)) return;
      const pts = [];
      for (const rec of series) {
        const val = Number(rec?.state);
        if (rec?.state !== '' && Number.isFinite(val)) {
          const tsRaw = rec.last_changed ?? rec.lu;
          let ts = 0;
          if (typeof tsRaw === 'number' && Number.isFinite(tsRaw)) {
            ts = tsRaw > 1e12 ? Math.floor(tsRaw / 1000) : Math.floor(tsRaw);
          } else if (typeof tsRaw === 'string') {
            const tsMs = Date.parse(tsRaw);
            ts = Number.isFinite(tsMs) ? Math.floor(tsMs / 1000) : 0;
          }
          pts.push([ts, val]);
        }
      }
      if (eid === 'sensor.zlinky_tic_ccasn') {
        pts.sort((a, b) => a[0] - b[0]);
        power.push(...pts);
      }
      if (pts.length > 0) {
        const unit = byId.get(eid)?.attributes?.unit_of_measurement;
        if (unit) {
          totals[eid] = {
            first: pts[0][1],
            last: pts[pts.length - 1][1],
            unit,
          };
        }
      }
    });
  }

  return { power, totals };
}

function parseStatTimestampSec(rawStart) {
  if (typeof rawStart === 'number' && Number.isFinite(rawStart)) {
    return rawStart > 1e12 ? Math.floor(rawStart / 1000) : Math.floor(rawStart);
  }
  if (typeof rawStart === 'string') {
    const ms = Date.parse(rawStart);
    return Number.isFinite(ms) ? Math.floor(ms / 1000) : null;
  }
  return null;
}

export function parseStatisticsArray(arr) {
  if (!Array.isArray(arr)) return [];
  const out = [];
  for (const r of arr) {
    const ts = parseStatTimestampSec(r?.start);
    const ch = r?.change;
    if (ts !== null && typeof ch === 'number' && Number.isFinite(ch)) {
      out.push([ts, ch]);
    }
  }
  return out;
}

export async function fetchHistoryFromHass(hass, states, now = new Date()) {
  if (!hass) {
    return { power: [], totals: {}, hourlyChange: [], fetched: new Date(now) };
  }

  const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0);
  const start = toNaiveLocalIso(midnight);
  const ids = collectHistoryEntityIds(states);

  let power = [];
  let totals = {};

  if (typeof hass.callApi === 'function') {
    try {
      const qs = new URLSearchParams({
        filter_entity_id: ids.join(','),
        minimal_response: 'true',
        no_attributes: 'true',
      });
      const raw = await hass.callApi(
        'GET',
        `history/period/${encodeURIComponent(start)}?${qs.toString()}`
      );
      const parsed = parseHistorySeries(raw, ids, states);
      power = parsed.power;
      totals = parsed.totals;
    } catch {
      // Garde des séries vides si le recorder / history n'est pas disponible
    }
  }

  let hourlyChange = [];
  const statsStart = new Date(now.getTime() - 62 * 86400 * 1000);

  if (typeof hass.callWS === 'function') {
    try {
      const wsResp = await hass.callWS({
        type: 'recorder/statistics_during_period',
        start_time: statsStart.toISOString(),
        statistic_ids: ['sensor.zlinky_tic_east'],
        period: 'hour',
        types: ['change'],
      });
      hourlyChange = parseStatisticsArray(wsResp?.['sensor.zlinky_tic_east']);
    } catch {
      hourlyChange = [];
    }
  }

  if (hourlyChange.length === 0 && typeof hass.callApi === 'function') {
    try {
      const apiResp = await hass.callApi(
        'POST',
        'services/recorder/get_statistics?return_response',
        {
          statistic_ids: ['sensor.zlinky_tic_east'],
          start_time: toNaiveLocalIso(statsStart),
          period: 'hour',
          types: ['change'],
        }
      );
      const arr =
        apiResp?.service_response?.statistics?.['sensor.zlinky_tic_east'] || [];
      hourlyChange = parseStatisticsArray(arr);
    } catch {
      hourlyChange = [];
    }
  }

  return {
    power,
    totals,
    hourlyChange,
    fetched: new Date(now),
  };
}

export async function callServiceOnHass(hass, domain, service, data) {
  if (!hass || typeof hass.callService !== 'function') {
    throw new Error('Session Home Assistant indisponible.');
  }
  await hass.callService(domain, service, data);
}
