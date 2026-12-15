/**
 * Client HTTP Home Assistant supportant :
 * - le mode proxy local (/api/ha/*) en dev / serveur Node autonome,
 * - le mode direct navigateur -> Home Assistant (même origine sans CORS sur ha.ladomaniale.ovh).
 */

function toNaiveLocalIso(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  const ss = String(date.getSeconds()).padStart(2, '0');
  return `${y}-${m}-${d}T${hh}:${mm}:${ss}`;
}

export class HaClient {
  constructor(credentials = {}) {
    this.url = (credentials.url || '').trim().replace(/\/+$/, '');
    this.token = (credentials.token || '').trim();
    this.transport = credentials.transport || 'proxy'; // 'proxy' | 'direct'
  }

  setCredentials({ url = '', token = '' } = {}) {
    this.url = url.trim().replace(/\/+$/, '');
    this.token = token.trim();
  }

  setTransport(mode) {
    this.transport = mode === 'direct' ? 'direct' : 'proxy';
  }

  _directBaseUrl() {
    if (this.url) return this.url;
    if (typeof window !== 'undefined' && window.location?.origin) {
      return window.location.origin;
    }
    return '';
  }

  _headers(extra = {}) {
    const h = { Accept: 'application/json', ...extra };
    if (this.transport === 'direct') {
      if (this.token) {
        h.Authorization = `Bearer ${this.token}`;
      }
    } else if (this.url && this.token) {
      h['X-HA-URL'] = this.url;
      h['X-HA-Token'] = this.token;
    }
    return h;
  }

  async _fetchJson(endpoint, init = {}) {
    if (this.transport === 'direct' && !this.token) {
      throw new Error("Jeton d'accès Home Assistant requis dans ⚙ HA.");
    }
    let resp;
    try {
      resp = await fetch(endpoint, {
        ...init,
        headers: this._headers(init.headers || {}),
      });
    } catch (err) {
      throw new Error(
        this.transport === 'direct'
          ? `Home Assistant injoignable (réseau ou CORS) : ${err?.message || err}`
          : `Proxy local injoignable : ${err?.message || err}`
      );
    }

    const text = await resp.text();
    let parsed = null;
    try {
      parsed = text ? JSON.parse(text) : null;
    } catch {
      parsed = null;
    }
    if (!resp.ok) {
      if (resp.status === 401 || resp.status === 403) {
        throw new Error(parsed?.error || `Jeton refusé par Home Assistant (${resp.status})`);
      }
      throw new Error(parsed?.error || `Home Assistant a répondu HTTP ${resp.status}`);
    }
    return parsed;
  }

  async fetchServerConfig() {
    try {
      const resp = await fetch('/api/funky-config', {
        headers: { Accept: 'application/json' },
      });
      if (!resp.ok) {
        this.transport = 'direct';
        return { proxy: false, configured: false };
      }
      const data = await resp.json();
      if (data && data.proxy === true) {
        this.transport = 'proxy';
        return data;
      }
    } catch {
      // Fallback statique sans proxy local
    }
    this.transport = 'direct';
    return { proxy: false, configured: false };
  }

  async fetchStates() {
    const endpoint =
      this.transport === 'direct'
        ? `${this._directBaseUrl()}/api/states`
        : '/api/ha/states';
    return this._fetchJson(endpoint);
  }

  async fetchHistory(states) {
    const now = new Date();
    const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0);
    const start = toNaiveLocalIso(midnight);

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

    let raw;
    if (this.transport === 'direct') {
      const qs = new URLSearchParams({
        filter_entity_id: ids.join(','),
        minimal_response: 'true',
        no_attributes: 'true',
      });
      raw = await this._fetchJson(
        `${this._directBaseUrl()}/api/history/period/${encodeURIComponent(start)}?${qs.toString()}`
      );
    } else {
      const qs = new URLSearchParams({
        start,
        ids: ids.join(','),
      });
      raw = await this._fetchJson(`/api/ha/history?${qs.toString()}`);
    }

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
            const tsMs = Date.parse(rec.last_changed || '');
            const ts = Number.isFinite(tsMs) ? Math.floor(tsMs / 1000) : 0;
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

    let hourlyChange = [];
    try {
      const statsStart = new Date(now.getTime() - 62 * 86400 * 1000);
      const statsEndpoint =
        this.transport === 'direct'
          ? `${this._directBaseUrl()}/api/services/recorder/get_statistics?return_response`
          : '/api/ha/statistics';
      const statsResp = await this._fetchJson(statsEndpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          statistic_ids: ['sensor.zlinky_tic_east'],
          start_time: toNaiveLocalIso(statsStart),
          period: 'hour',
          types: ['change'],
        }),
      });
      const arr =
        statsResp?.service_response?.statistics?.['sensor.zlinky_tic_east'] || [];
      hourlyChange = arr
        .map((r) => {
          const tsMs = Date.parse(r?.start || '');
          const ch = r?.change;
          if (!Number.isFinite(tsMs) || typeof ch !== 'number') return null;
          return [Math.floor(tsMs / 1000), ch];
        })
        .filter(Boolean);
    } catch {
      hourlyChange = [];
    }

    return {
      power,
      totals,
      hourlyChange,
      fetched: new Date(),
    };
  }

  async callService(domain, service, data) {
    const endpoint =
      this.transport === 'direct'
        ? `${this._directBaseUrl()}/api/services/${encodeURIComponent(domain)}/${encodeURIComponent(service)}`
        : `/api/ha/service/${encodeURIComponent(domain)}/${encodeURIComponent(service)}`;
    return this._fetchJson(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
  }
}

/**
 * Formate le volume pour contourner la troncature HEOS (int(v*100)).
 */
export function computeHeosVolumeLevel(pct) {
  const p = Math.min(100, Math.max(0, Math.round(pct)));
  return p >= 100 ? 1.0 : (p + 0.5) / 100;
}
