import { computeHeosVolumeLevel } from '../data/haClient.js';

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function fmt(val, digits = 1, unit = '') {
  if (val === null || val === undefined || Number.isNaN(val)) return '—';
  const s = Number(val).toFixed(digits);
  return unit ? `${s} ${unit}` : s;
}

function fmtDateShort(d) {
  if (!(d instanceof Date) || Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
}

function fmtDateTime(d) {
  if (!(d instanceof Date) || Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('fr-FR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function renderPowerChartSvg(points, limitW) {
  if (!points || points.length < 2) {
    return '<div class="empty-note">Historique du jour indisponible.</div>';
  }
  const w = 310;
  const h = 110;
  const padL = 8;
  const padR = 8;
  const padT = 12;
  const padB = 20;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const maxVal = Math.max(
    500,
    limitW || 0,
    ...points.map((p) => p.w)
  );
  const coords = points.map((p, i) => {
    const x = padL + (i / (points.length - 1)) * plotW;
    const y = padT + plotH - (p.w / maxVal) * plotH;
    return [x, y];
  });
  const linePts = coords.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  const areaPts = `${padL},${padT + plotH} ${linePts} ${padL + plotW},${padT + plotH}`;

  const firstTime = new Date(points[0].ts * 1000).toLocaleTimeString('fr-FR', {
    hour: '2-digit',
    minute: '2-digit',
  });
  const lastTime = new Date(points[points.length - 1].ts * 1000).toLocaleTimeString('fr-FR', {
    hour: '2-digit',
    minute: '2-digit',
  });

  let limitLine = '';
  if (limitW && limitW > 0) {
    const ly = padT + plotH - (Math.min(limitW, maxVal) / maxVal) * plotH;
    limitLine = `<line x1="${padL}" y1="${ly.toFixed(1)}" x2="${padL + plotW}" y2="${ly.toFixed(1)}" stroke="#e05638" stroke-width="1.2" stroke-dasharray="4 3" />`;
  }

  return `
    <svg class="power-svg" viewBox="0 0 ${w} ${h}" role="img" aria-label="Courbe de puissance Linky du jour">
      <polygon points="${areaPts}" fill="rgba(34, 195, 230, 0.22)" />
      <polyline points="${linePts}" fill="none" stroke="#1887a8" stroke-width="2" stroke-linejoin="round" />
      ${limitLine}
      <line x1="${padL}" y1="${padT + plotH}" x2="${padL + plotW}" y2="${padT + plotH}" stroke="#263223" stroke-opacity="0.35" stroke-width="1" />
      <text x="${padL}" y="${h - 4}" class="svg-lbl">${esc(firstTime)}</text>
      <text x="${padL + plotW}" y="${h - 4}" text-anchor="end" class="svg-lbl">${esc(lastTime)}</text>
      <text x="${padL + plotW}" y="${padT + 9}" text-anchor="end" class="svg-lbl">max ${Math.round(maxVal)} W</text>
    </svg>
  `;
}

function renderWindRoseSvg(bearing, dirLabel) {
  const angle = Number.isFinite(bearing) ? bearing : 0;
  return `
    <svg class="wind-rose" viewBox="0 0 110 110" role="img" aria-label="Rose des vents">
      <circle cx="55" cy="55" r="42" fill="#f5f1e4" stroke="#263223" stroke-width="1.5" />
      <circle cx="55" cy="55" r="24" fill="none" stroke="#263223" stroke-opacity="0.2" stroke-dasharray="3 3" />
      <text x="55" y="10" text-anchor="middle" class="rose-lbl">N</text>
      <text x="102" y="59" text-anchor="middle" class="rose-lbl">E</text>
      <text x="55" y="106" text-anchor="middle" class="rose-lbl">S</text>
      <text x="8" y="59" text-anchor="middle" class="rose-lbl">O</text>
      <g transform="translate(55,55) rotate(${angle})">
        <polygon points="0,-34 7,10 0,3 -7,10" fill="#1e9bbe" stroke="#263223" stroke-width="1.2" />
      </g>
      <text x="55" y="60" text-anchor="middle" class="rose-center">${esc(dirLabel || '—')}</text>
    </svg>
  `;
}

export class InspectorPanel {
  constructor(root, { onClose, onCommand, onFocusRoom }) {
    this.root = root;
    this.onClose = onClose;
    this.onCommand = onCommand;
    this.onFocusRoom = onFocusRoom;
    this.landmarkId = null;
    this.roomSlug = null;
    this.houseTab = 'heating'; // 'heating' | 'living'
    this.lastModel = null;
    this.lastHtml = '';
    this.pointerActive = false;
    this.pendingRender = false;
    this._bindEvents();
  }

  open(landmarkId, roomSlug = null, model = null) {
    this.landmarkId = landmarkId;
    if (roomSlug) this.roomSlug = roomSlug;
    if (model) this.lastModel = model;
    this.root.classList.add('open');
    if (this.lastModel) this.render(this.lastModel, true);
  }

  close() {
    this.landmarkId = null;
    this.lastHtml = '';
    this.root.classList.remove('open');
    this.onClose();
  }

  dispose() {
    if (this._endPtr) {
      window.removeEventListener('pointerup', this._endPtr);
      window.removeEventListener('pointercancel', this._endPtr);
    }
  }

  _bindEvents() {
    this.root.addEventListener('pointerdown', () => {
      this.pointerActive = true;
    });
    this._endPtr = () => {
      if (!this.pointerActive) return;
      this.pointerActive = false;
      if (this.pendingRender && this.lastModel) {
        this.pendingRender = false;
        window.requestAnimationFrame(() => {
          if (this.landmarkId && this.lastModel) this.render(this.lastModel);
        });
      }
    };
    window.addEventListener('pointerup', this._endPtr);
    window.addEventListener('pointercancel', this._endPtr);

    this.root.addEventListener('click', (e) => {
      const target = e.target.closest('[data-action]');
      if (!target) return;
      const action = target.dataset.action;

      if (action === 'close') {
        this.close();
        return;
      }
      if (action === 'house-tab') {
        this.houseTab = target.dataset.tab;
        if (this.lastModel) this.render(this.lastModel, true);
        return;
      }
      if (action === 'select-room') {
        this.roomSlug = target.dataset.room;
        if (this.lastModel) this.render(this.lastModel, true);
        if (this.onFocusRoom) this.onFocusRoom(this.roomSlug);
        return;
      }
      if (action === 'temp-step') {
        const eid = target.dataset.eid;
        const cur = Number(target.dataset.cur);
        const step = Number(target.dataset.step) || 0.5;
        const min = Number(target.dataset.min) || 5;
        const max = Number(target.dataset.max) || 30;
        const dir = Number(target.dataset.dir) || 1;
        const next = Math.round(Math.min(max, Math.max(min, cur + dir * step)) * 10) / 10;
        this.onCommand('climate', 'set_temperature', { entity_id: eid, temperature: next }, `Consigne ${next.toFixed(1)} °C`);
        return;
      }
      if (action === 'hvac-toggle') {
        const eid = target.dataset.eid;
        const cur = target.dataset.mode;
        const to = cur === 'heat' ? 'off' : 'heat';
        this.onCommand('climate', 'set_hvac_mode', { entity_id: eid, hvac_mode: to }, `Mode ${to}`);
        return;
      }
      if (action === 'switch-toggle') {
        const eid = target.dataset.eid;
        const label = target.dataset.label || eid;
        this.onCommand('switch', 'toggle', { entity_id: eid }, `${label} basculé`);
        return;
      }
      if (action === 'media-play') {
        const eid = target.dataset.eid;
        this.onCommand('media_player', 'play_pause', { entity_id: eid }, 'Lecture / Pause');
        return;
      }
      if (action === 'media-mute') {
        const eid = target.dataset.eid;
        const muted = target.dataset.muted === 'true';
        this.onCommand(
          'media_player',
          'volume_mute',
          { entity_id: eid, is_volume_muted: !muted },
          !muted ? 'Son coupé' : 'Son rétabli'
        );
        return;
      }
      if (action === 'media-vol') {
        const eid = target.dataset.eid;
        const curPct = Number(target.dataset.vol) || 0;
        const delta = Number(target.dataset.delta) || 0;
        const nextPct = Math.min(100, Math.max(0, curPct + delta));
        this.onCommand(
          'media_player',
          'volume_set',
          { entity_id: eid, volume_level: computeHeosVolumeLevel(nextPct) },
          `Volume ${nextPct} %`
        );
      }
    });
  }

  render(model, force = false) {
    this.lastModel = model;
    if (!this.landmarkId) return;
    if (this.pointerActive && !force) {
      this.pendingRender = true;
      return;
    }

    let title = '';
    let subtitle = '';
    let body = '';

    switch (this.landmarkId) {
      case 'house':
        title = '① La Domaniale';
        subtitle = model.heatingZones.length
          ? `Chauffe active : ${model.heatingZones.join(', ')}`
          : 'Chauffage au repos';
        body = this._renderHouse(model);
        break;
      case 'energy':
        title = '② Linky & Consommation';
        subtitle = `${fmt(model.linkyNowW, 0, 'W')} · Tarif ${model.linkyTarif || '—'}`;
        body = this._renderEnergy(model);
        break;
      case 'mix':
        title = '③ Centrale & Mix Réseau';
        subtitle = `${fmt(model.carbon, 0, 'gCO₂/kWh')} · ${fmt(model.fossilPct, 0, '%')} fossile`;
        body = this._renderMix(model);
        break;
      case 'wind':
        title = '④ Parc Éolien & Vent';
        subtitle = `Vent ${fmt(model.wind, 1, 'm/s')} (${model.windDir || '—'})`;
        body = this._renderWind(model);
        break;
      case 'weather':
        title = '⑤ Fontainebleau & Météo';
        subtitle = `${fmt(model.outdoorTemp, 1, '°C')} · ${model.weather || '—'}`;
        body = this._renderWeather(model);
        break;
      case 'system':
        title = '⑥ Système & Alertes';
        subtitle = `${model.alerts.length} alerte${model.alerts.length > 1 ? 's' : ''} active${model.alerts.length > 1 ? 's' : ''}`;
        body = this._renderSystem(model);
        break;
      default:
        return;
    }

    const nextHtml = `
      <div class="inspector-header">
        <div>
          <h2 id="inspector-title">${esc(title)}</h2>
          <div class="inspector-sub">${esc(subtitle)}</div>
        </div>
        <button id="btn-close-inspector" class="icon-close" type="button" data-action="close" aria-label="Fermer le panneau">✕</button>
      </div>
      <div class="inspector-body">${body}</div>
    `;

    if (nextHtml === this.lastHtml) return;
    const prevScroll = this.root.querySelector('.inspector-body')?.scrollTop || 0;
    this.lastHtml = nextHtml;
    this.root.innerHTML = nextHtml;
    const bodyEl = this.root.querySelector('.inspector-body');
    if (bodyEl && prevScroll > 0) bodyEl.scrollTop = prevScroll;
  }

  _renderHouse(m) {
    const tabs = `
      <div class="subtabs">
        <button type="button" class="subtab ${this.houseTab === 'heating' ? 'active' : ''}" data-action="house-tab" data-tab="heating">Pièces & Chauffage</button>
        <button type="button" class="subtab ${this.houseTab === 'living' ? 'active' : ''}" data-action="house-tab" data-tab="living">Présence & Médias</button>
      </div>
    `;

    if (this.houseTab === 'living') {
      const personsHtml = m.persons.length
        ? m.persons
            .map(
              (p) => `
            <div class="kv-row">
              <span>${esc(p.name)}</span>
              <span class="pill ${p.home ? 'ok' : 'muted'}">${p.home ? 'À la maison' : 'Absent'}</span>
            </div>`
            )
            .join('')
        : '<div class="empty-note">Aucune personne configurée</div>';

      const trackersHtml = m.trackers
        .map(
          (t) => `
          <div class="kv-row small">
            <span>${esc(t.name)}</span>
            <span>${esc(t.state)}</span>
          </div>`
        )
        .join('');

      const mediaHtml = m.media.length
        ? m.media
            .map(
              (pl) => `
            <div class="zone-card">
              <div class="zone-head">
                <strong>${esc(pl.friendlyName)}</strong>
                <span class="pill ${pl.state === 'playing' ? 'ok' : 'muted'}">${esc(pl.state)}</span>
              </div>
              ${pl.source ? `<div class="tiny-meta">${esc(pl.source)}</div>` : ''}
              <div class="media-controls">
                <button type="button" class="mini-btn" data-action="media-play" data-eid="${esc(pl.entityId)}">
                  ${pl.state === 'playing' ? '⏸ Pause' : '▶ Lecture'}
                </button>
                <button type="button" class="mini-btn" data-action="media-vol" data-eid="${esc(pl.entityId)}" data-vol="${pl.volumePct}" data-delta="-5">−5 %</button>
                <span class="vol-readout">${pl.volumePct} %</span>
                <button type="button" class="mini-btn" data-action="media-vol" data-eid="${esc(pl.entityId)}" data-vol="${pl.volumePct}" data-delta="5">+5 %</button>
                <button type="button" class="mini-btn ${pl.muted ? 'warn' : ''}" data-action="media-mute" data-eid="${esc(pl.entityId)}" data-muted="${pl.muted}">
                  ${pl.muted ? 'Muet' : 'Son'}
                </button>
              </div>
            </div>`
            )
            .join('')
        : '<div class="empty-note">Aucun lecteur média détecté</div>';

      return `
        ${tabs}
        <section class="panel-block">
          <h3>Occupants (${m.nHome > 0 ? `${m.nHome} à la maison` : 'maison vide'})</h3>
          ${personsHtml}
          <div class="divider"></div>
          ${trackersHtml}
          <div class="kv-row">
            <span>Fenêtres ouvertes</span>
            <span class="${m.windowsOpen.length ? 'text-alert' : 'text-ok'}">${m.windowsOpen.length ? esc(m.windowsOpen.join(', ')) : 'Toutes fermées'}</span>
          </div>
          <div class="kv-row">
            <span>Portes ouvertes</span>
            <span class="${m.doorsOpen?.length ? 'text-alert' : 'text-ok'}">${m.doorsOpen?.length ? esc(m.doorsOpen.join(', ')) : 'Toutes fermées'}</span>
          </div>
        </section>
        <section class="panel-block">
          <h3>Lecteurs Médias (${m.mediaPlaying} en lecture)</h3>
          ${mediaHtml}
        </section>
      `;
    }

    // Onglet Pièces & Chauffage (groupé par étage si l'immeuble a plusieurs étages)
    const floors = m.building?.floors?.length
      ? m.building.floors
      : [{ floorId: 'rdc', name: 'Rez-de-chaussée', level: 0, rooms: m.zones }];
    const showFloorHeaders = floors.length > 1;

    const renderRoomCard = (z) => {
      const selected = this.roomSlug === z.slug;
      const marks = (z.comfortMarks || [])
        .map((mk) => `<span class="pill warn">${esc(mk.label)}</span>`)
        .join('');
      const radsHtml = (z.radiators || [])
        .map(
          (r) => `
        <div class="rad-row">
          <span>${esc(r.name)}</span>
          <span class="rad-right">
            <span class="mono">${r.powerW !== null ? `${Math.round(r.powerW)} W` : '—'}</span>
            <button type="button" class="toggle-chip ${r.on ? 'on' : ''}" data-action="switch-toggle" data-eid="${esc(r.sw)}" data-label="${esc(r.name)}">
              ${r.on ? 'ON' : 'OFF'}
            </button>
          </span>
        </div>`
        )
        .join('');

      const metricParts = [];
      if (z.currentTemp !== null && z.currentTemp !== undefined) {
        metricParts.push(fmt(z.currentTemp, 1, '°C'));
      }
      if (z.humidityVal !== null && z.humidityVal !== undefined) {
        metricParts.push(fmt(z.humidityVal, 0, '%'));
      }
      const metricsTxt = metricParts.length ? metricParts.join(' · ') : '—';

      return `
      <div class="zone-card ${selected ? 'selected' : ''}" id="zone-card-${esc(z.slug)}">
        <div class="zone-head" data-action="select-room" data-room="${esc(z.slug)}">
          <div>
            <strong>${esc(z.name)}</strong>
            ${z.heating ? '<span class="pill heat">● Chauffe</span>' : ''}
            ${z.lightsOn ? '<span class="pill ok">☀ Lumière</span>' : ''}
            ${z.windowOpen ? '<span class="pill alert">Fenêtre ouverte</span>' : ''}
            ${z.doorOpen ? '<span class="pill alert">Porte ouverte</span>' : ''}
            ${marks}
          </div>
          <div class="zone-metrics mono">
            ${metricsTxt}
          </div>
        </div>

        ${
          z.vtherm
            ? `<div class="thermostat-bar">
                <button type="button" class="toggle-chip ${z.hvacMode === 'heat' ? 'on' : ''}"
                  data-action="hvac-toggle" data-eid="${esc(z.vtherm)}" data-mode="${esc(z.hvacMode)}">
                  ${z.hvacMode === 'heat' ? 'Chauffe' : 'Arrêt'}
                </button>
                <div class="stepper">
                  <button type="button" class="step-btn" data-action="temp-step" data-eid="${esc(z.vtherm)}"
                    data-cur="${z.targetTemp ?? 19}" data-step="${z.step}" data-min="${z.minTemp}" data-max="${z.maxTemp}" data-dir="-1">−</button>
                  <span class="mono target-val">${fmt(z.targetTemp, 1, '°C')}</span>
                  <button type="button" class="step-btn" data-action="temp-step" data-eid="${esc(z.vtherm)}"
                    data-cur="${z.targetTemp ?? 19}" data-step="${z.step}" data-min="${z.minTemp}" data-max="${z.maxTemp}" data-dir="1">+</button>
                </div>
                <span class="tiny-meta">${z.todayKwh !== null && z.todayKwh !== undefined ? `${z.todayKwh.toFixed(1)} kWh auj.` : ''}</span>
              </div>`
            : ''
        }

        ${radsHtml}
      </div>`;
    };

    const zonesHtml = floors
      .map((fl) => {
        const header = showFloorHeaders
          ? `<div class="floor-section-title">${esc(fl.name)} (${fl.rooms.length} pièce${fl.rooms.length > 1 ? 's' : ''})</div>`
          : '';
        return `${header}${fl.rooms.map(renderRoomCard).join('')}`;
      })
      .join('');

    const schedHtml = m.schedulers.length
      ? `
        <section class="panel-block">
          <h3>Programmateurs Tempo</h3>
          ${m.schedulers
            .map(
              (s) => `
            <div class="rad-row">
              <span>${esc(s.friendly)}</span>
              <button type="button" class="toggle-chip ${s.on ? 'on' : ''}" data-action="switch-toggle" data-eid="${esc(s.entityId)}" data-label="${esc(s.friendly)}">
                ${s.on ? 'ON' : 'OFF'}
              </button>
            </div>`
            )
            .join('')}
        </section>`
      : '';

    return `
      ${tabs}
      <section class="panel-block">
        <div class="kv-row">
          <span>Radiateurs actifs</span>
          <strong class="mono">${m.heatingOn}/${m.heatingTotal} · ${Math.round(m.heatingW)} W</strong>
        </div>
      </section>
      ${zonesHtml}
      ${schedHtml}
    `;
  }

  _renderEnergy(m) {
    const limitPct =
      m.powerLimitW && m.powerLimitW > 0
        ? Math.min(100, Math.round((m.heatingW / m.powerLimitW) * 100))
        : null;

    const trendRow = (label, val) => {
      if (val === null || val === undefined) return '';
      const cls = val > 5 ? 'text-alert' : val < -5 ? 'text-ok' : '';
      const arrow = val > 5 ? '▲' : val < -5 ? '▼' : '→';
      return `<div class="kv-row"><span>${label}</span><strong class="mono ${cls}">${arrow} ${val >= 0 ? '+' : ''}${val.toFixed(0)} %</strong></div>`;
    };

    const maxZone = Math.max(0.5, ...m.zoneKwh.map((z) => z.kwh || 0));
    const zonesBars = m.zoneKwh
      .map((z) => {
        const pct = z.kwh !== null ? Math.min(100, (z.kwh / maxZone) * 100) : 0;
        return `
          <div class="bar-row">
            <span class="bar-lbl">${esc(z.name)}</span>
            <div class="bar-track"><div class="bar-fill" style="width:${pct.toFixed(0)}%"></div></div>
            <span class="mono bar-val">${z.kwh !== null ? `${z.kwh.toFixed(1)} kWh` : '—'}</span>
          </div>`;
      })
      .join('');

    return `
      <section class="panel-block">
        <div class="big-stat-grid">
          <div class="big-stat">
            <span class="stat-label">Linky instantané</span>
            <strong class="stat-val mono">${fmt(m.linkyNowW, 0, 'W')}</strong>
          </div>
          <div class="big-stat">
            <span class="stat-label">Aujourd'hui</span>
            <strong class="stat-val mono">${fmt(m.todayKwh, 1, 'kWh')}</strong>
          </div>
        </div>
        <div class="kv-row"><span>Puissance apparente</span><span class="mono">${fmt(m.linkySinstsVa, 0, 'VA')}</span></div>
        <div class="kv-row"><span>Tension réseau</span><span class="mono">${fmt(m.linkyVolt, 0, 'V')}</span></div>
        <div class="kv-row"><span>Souscription · Tarif</span><span class="mono">${fmt(m.linkyPrefKva, 0, 'kVA')} · ${esc(m.linkyTarif || '—')}</span></div>
        ${
          limitPct !== null
            ? `<div class="bar-row">
                <span class="bar-lbl">Chauffage / Limite (${Math.round(m.powerLimitW)} W)</span>
                <div class="bar-track"><div class="bar-fill heat" style="width:${limitPct}%"></div></div>
                <span class="mono bar-val">${limitPct} %</span>
              </div>`
            : ''
        }
      </section>

      <section class="panel-block">
        <h3>Puissance du jour (tranches 10 min)</h3>
        ${renderPowerChartSvg(m.powerPoints, m.powerLimitW)}
        ${
          m.powerMinAvgMax
            ? `<div class="tiny-meta mono">Min ${Math.round(m.powerMinAvgMax.min)} · Moy ${Math.round(m.powerMinAvgMax.avg)} · Max ${Math.round(m.powerMinAvgMax.max)} W</div>`
            : ''
        }
      </section>

      <section class="panel-block">
        <h3>Tendances & Facturation</h3>
        ${trendRow('Tendance 24 h', m.trend24h)}
        ${trendRow('Tendance 30 j', m.trend30d)}
        ${
          m.kwhSince !== null
            ? `<div class="kv-row"><span>Depuis le ${fmtDateShort(m.periodStart)}</span><strong class="mono">${m.kwhSince.toFixed(0)} kWh${m.costSince !== null ? ` · ${m.costSince.toFixed(2)} €` : ''}</strong></div>`
            : ''
        }
        ${
          m.kwhProj !== null
            ? `<div class="kv-row"><span>Projection (J-${m.daysLeft ?? '?'})</span><strong class="mono">${m.kwhProj.toFixed(0)} kWh${m.costProj !== null ? ` · ${m.costProj.toFixed(2)} €` : ''}</strong></div>`
            : ''
        }
      </section>

      <section class="panel-block">
        <h3>Chauffage du jour par pièce</h3>
        ${zonesBars || '<div class="empty-note">Aucune mesure par zone</div>'}
      </section>
    `;
  }

  _renderMix(m) {
    const fossil = m.fossilPct !== null ? Math.min(100, Math.max(0, m.fossilPct)) : 0;
    const lowCarbon = 100 - fossil;
    return `
      <section class="panel-block">
        <div class="big-stat-grid">
          <div class="big-stat">
            <span class="stat-label">Intensité carbone</span>
            <strong class="stat-val mono">${fmt(m.carbon, 0, 'gCO₂')}</strong>
          </div>
          <div class="big-stat">
            <span class="stat-label">Part fossile</span>
            <strong class="stat-val mono">${fmt(m.fossilPct, 0, '%')}</strong>
          </div>
        </div>
        <div class="mix-bar" title="Bas-carbone ${lowCarbon.toFixed(0)}% / Fossile ${fossil.toFixed(0)}%">
          <div class="mix-low" style="width:${lowCarbon.toFixed(0)}%"></div>
          <div class="mix-fossil" style="width:${fossil.toFixed(0)}%"></div>
        </div>
        <div class="kv-row small">
          <span>Nucléaire & renouvelables : ${lowCarbon.toFixed(0)} %</span>
          <span>Thermique fossile : ${fossil.toFixed(0)} %</span>
        </div>
        <p class="explain-note">
          Dans le diorama, les 2 tours aéroréfrigérantes et les 4 éoliennes offshore alimentent
          le réseau à bas carbone. Les cheminées annexes n'émettent de la fumée qu'à proportion
          du pourcentage d'énergies fossiles du réseau (Electricity Maps).
        </p>
      </section>
    `;
  }

  _renderWind(m) {
    const kmh = m.wind !== null ? m.wind * 3.6 : null;
    return `
      <section class="panel-block wind-layout">
        ${renderWindRoseSvg(m.windBearing, m.windDir)}
        <div>
          <div class="kv-row"><span>Vitesse du vent</span><strong class="mono">${fmt(m.wind, 1, 'm/s')}</strong></div>
          <div class="kv-row"><span>En km/h</span><span class="mono">${fmt(kmh, 0, 'km/h')}</span></div>
          <div class="kv-row"><span>Secteur</span><strong>${esc(m.windDir || '—')}</strong></div>
          <div class="kv-row"><span>Conditions</span><span>${esc(m.weather || '—')}</span></div>
        </div>
      </section>
      <section class="panel-block">
        <p class="explain-note">
          Les 4 éoliennes de la baie orientent leurs nacelles selon le gisement du vent
          (${m.windBearing !== null ? `${Math.round(m.windBearing)}°` : '—'}) et ajustent leur vitesse de rotation.
        </p>
      </section>
    `;
  }

  _renderWeather(m) {
    const airBadge = m.airVerdict
      ? `<span class="pill ${m.airVerdict.good ? 'ok' : 'warn'}">${fmt(m.airIndex, 0)} · ${esc(m.airVerdict.label)}</span>`
      : '—';
    const alertBadge = m.weatherAlert
      ? `<span class="pill ${m.weatherAlert === 'verte' ? 'ok' : m.weatherAlert === 'jaune' ? 'warn' : 'alert'}">${esc(m.weatherAlert)}</span>`
      : 'aucune';

    return `
      <section class="panel-block">
        <div class="big-stat-grid">
          <div class="big-stat">
            <span class="stat-label">Extérieur Avon</span>
            <strong class="stat-val mono">${fmt(m.outdoorTemp, 1, '°C')}</strong>
          </div>
          <div class="big-stat">
            <span class="stat-label">Parapluie</span>
            <strong class="stat-val">${m.umbrella ? '☂ Oui' : 'Non'}</strong>
          </div>
        </div>
        <div class="kv-row"><span>Temps</span><strong>${esc(m.weather || '—')}</strong></div>
        <div class="kv-row"><span>Humidité · Nuages · UV</span><span class="mono">${fmt(m.humidityOut, 0, '%')} · ${fmt(m.cloud, 0, '%')} · UV ${fmt(m.uv, 0)}</span></div>
        <div class="kv-row"><span>Pluie · Prochaine</span><span class="mono">${fmt(m.rainChance, 0, '%')} · ${esc(m.nextRain || '—')}</span></div>
        <div class="kv-row"><span>Vigilance 77</span>${alertBadge}</div>
        <div class="kv-row"><span>Soleil (lever · coucher)</span><span class="mono">${esc(m.sunRise || '—')} · ${esc(m.sunSet || '—')}</span></div>
      </section>

      <section class="panel-block">
        <h3>Qualité de l'air — Fontainebleau</h3>
        <div class="kv-row"><span>Indice global</span>${airBadge}</div>
        ${m.air
          .map(
            (a) => `<div class="kv-row small"><span>${esc(a.label)}</span><span class="mono">${esc(a.value)}</span></div>`
          )
          .join('')}
      </section>
    `;
  }

  _renderSystem(m) {
    const statusPill = (ok, okTxt = 'OK', koTxt = 'KO') => {
      if (ok === true) return `<span class="pill ok">${okTxt}</span>`;
      if (ok === false) return `<span class="pill alert">${koTxt}</span>`;
      return '<span class="pill muted">—</span>';
    };

    const alertsHtml = m.alerts.length
      ? m.alerts
          .map(
            (a) =>
              `<div class="alert-item ${a.warn ? 'warn' : 'crit'}">${a.warn ? '!' : '✗'} ${esc(a.msg)}</div>`
          )
          .join('')
      : '<div class="alert-item ok">✓ Aucun problème détecté</div>';

    return `
      <section class="panel-block">
        <h3>Alertes actives</h3>
        ${alertsHtml}
      </section>

      <section class="panel-block">
        <h3>Services & Infrastructure</h3>
        <div class="kv-row"><span>Bbox WAN (${esc(m.wanIp || '—')})</span>${statusPill(m.wanOk)}</div>
        <div class="kv-row"><span>Alimentation RPi</span>${statusPill(m.rpiPowerOk)}</div>
        <div class="kv-row"><span>Zigbee2MQTT (${esc(m.z2mVersion || '—')})</span>${statusPill(m.z2mOk)}</div>
        <div class="kv-row"><span>SSH (${fmt(m.sshCpu, 0, '%')} CPU · ${fmt(m.sshMem, 0, '%')} RAM)</span>${statusPill(m.sshUp)}</div>
        <div class="kv-row"><span>Mosquitto (${fmt(m.mosqCpu, 0, '%')} CPU · ${fmt(m.mosqMem, 0, '%')} RAM)</span>${statusPill(m.mosqUp)}</div>
      </section>

      <section class="panel-block">
        <h3>Sauvegardes & Mises à jour</h3>
        <div class="kv-row"><span>Dernière sauvegarde</span><span class="mono">${fmtDateTime(m.backupLast)}</span></div>
        <div class="kv-row"><span>Prochaine sauvegarde</span><span class="mono">${fmtDateTime(m.backupNext)}</span></div>
        <div class="kv-row"><span>État · OneDrive</span><span>${esc(m.backupState || '—')} · ${esc(m.onedrive || '—')}</span></div>
        <div class="kv-row"><span>Mises à jour en attente</span><strong class="mono">${m.updatesPending} / ${m.updatesTotal}</strong></div>
      </section>

      ${
        m.unavailableGroups.length
          ? `<section class="panel-block">
              <h3>Entités indisponibles</h3>
              ${m.unavailableGroups
                .map((g) => `<div class="kv-row small"><span>${esc(g.name)}</span><span class="pill warn">${g.count}</span></div>`)
                .join('')}
            </section>`
          : ''
      }
    `;
  }
}
