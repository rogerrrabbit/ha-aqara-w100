import { DEMO_SCENARIOS } from '../data/demoData.js';

export const LANDMARK_META = [
  { id: 'house', num: 1, title: 'La Domaniale', short: 'Maison' },
  { id: 'energy', num: 2, title: 'Poste Linky & Conso', short: 'Linky' },
  { id: 'mix', num: 3, title: 'Centrale & Mix CO₂', short: 'Mix' },
  { id: 'wind', num: 4, title: 'Parc Éolien & Vent', short: 'Éolien' },
  { id: 'weather', num: 5, title: 'Fontainebleau & Météo', short: 'Météo' },
  { id: 'system', num: 6, title: 'Infra & Alertes', short: 'Système' },
];

export function formatPinSummary(id, model) {
  switch (id) {
    case 'house': {
      const salon = model.zones?.find((z) => z.slug === 'salon');
      const t = salon?.currentTemp !== null && salon?.currentTemp !== undefined
        ? `${salon.currentTemp.toFixed(1)} °C`
        : '—';
      return model.heatingZones?.length
        ? `${t} · Chauffe`
        : `${t} · ${model.nHome > 0 ? `${model.nHome} prés.` : 'Vide'}`;
    }
    case 'energy':
      return model.linkyNowW !== null && model.linkyNowW !== undefined
        ? `${Math.round(model.linkyNowW)} W`
        : '—';
    case 'mix':
      return model.carbon !== null && model.carbon !== undefined
        ? `${Math.round(model.carbon)} gCO₂`
        : '—';
    case 'wind':
      return model.wind !== null && model.wind !== undefined
        ? `${model.wind.toFixed(1)} m/s ${model.windDir || ''}`.trim()
        : '—';
    case 'weather':
      return model.outdoorTemp !== null && model.outdoorTemp !== undefined
        ? `${model.outdoorTemp.toFixed(1)} °C`
        : '—';
    case 'system':
      return model.alerts?.length
        ? `${model.alerts.length} alerte${model.alerts.length > 1 ? 's' : ''}`
        : 'OK';
    default:
      return '';
  }
}

export class HudController {
  constructor(root, handlers, options = {}) {
    this.root = root;
    this.handlers = handlers;
    this.nativeHass = Boolean(options.nativeHass);
    this.compact = Boolean(options.compact);
    this.pinElements = new Map();
    this.pinsVisible = options.initialPins !== undefined ? Boolean(options.initialPins) : true;
    this.selectedLandmarkId = null;
    this._renderChrome();
  }

  _renderChrome() {
    this.root.innerHTML = `
      <header class="hud-top">
        <div class="hud-brand-card" id="hud-brand-card">
          <div class="brand-row">
            <button id="btn-ha-menu" class="menu-toggle-btn hidden" type="button" title="Menu Home Assistant" aria-label="Ouvrir le menu Home Assistant">☰</button>
            <h1>LA DOMANIALE</h1>
            <span id="hud-mode-badge" class="mode-badge ${this.nativeHass ? 'live' : 'demo'}">${this.nativeHass ? 'HA NATIF' : 'DÉMO'}</span>
          </div>
          <div class="brand-meta" id="hud-brand-meta">Avon · Forêt de Fontainebleau (77)</div>
          <div class="brand-summary" id="hud-brand-summary">Chargement du diorama…</div>
        </div>

        <nav class="hud-toolbar" aria-label="Contrôles du diorama">
          <div class="scenario-wrap ${this.nativeHass ? 'hidden' : ''}" id="scenario-wrap">
            <label for="scenario-select" class="sr-only">Scénario démo</label>
            <select id="scenario-select" class="btn-select" title="Scénario de démonstration">
              ${DEMO_SCENARIOS.map((s) => `<option value="${s.id}">${s.short}</option>`).join('')}
            </select>
          </div>
          <div class="floor-wrap hidden" id="floor-wrap">
            <label for="floor-select" class="sr-only">Étage affiché</label>
            <select id="floor-select" class="btn-select" title="Filtrer par étage en vue coupe"></select>
          </div>
          <button id="btn-cutaway" class="hud-btn active" type="button" title="Basculer vue coupe / toit (T)">
            Coupe
          </button>
          <button id="btn-pins" class="hud-btn ${this.pinsVisible ? 'active' : ''}" type="button" title="Afficher/masquer les pastilles ①–⑥ (L)">
            Repères
          </button>
          <button id="btn-funky" class="hud-btn" type="button" title="Musique synthé rétro (M)">
            ♪ Funky
          </button>
          <button id="btn-reset-cam" class="hud-btn" type="button" title="Recentrer la vue isométrique (0)">
            ↺ Vue
          </button>
          <button id="btn-refresh" class="hud-btn" type="button" title="Rafraîchir les données (R)">
            ⟳ MAJ
          </button>
          ${
            this.nativeHass
              ? ''
              : `<button id="btn-settings" class="hud-btn" type="button" title="Connexion Home Assistant & Réglages">⚙ HA</button>`
          }
        </nav>
      </header>

      <div id="pins-layer" class="pins-layer ${this.pinsVisible ? '' : 'hidden'}" aria-label="Repères interactifs du diorama"></div>

      <footer class="hud-bottom">
        <div class="legend-strip" id="legend-strip">
          ${LANDMARK_META.map(
            (m) => `
            <button type="button" class="legend-chip" data-landmark="${m.id}" id="chip-${m.id}">
              <span class="chip-num">${m.num}</span>
              <span class="chip-label">${m.short}</span>
            </button>`
          ).join('')}
          <button type="button" class="legend-chip alert-pill hidden" id="chip-alerts" data-landmark="system">
            <span id="chip-alerts-text">0 alerte</span>
          </button>
        </div>
        ${
          this.compact
            ? ''
            : `<div class="hud-hint" id="hud-hint">Cliquer un repère ou une pièce · Glisser pour tourner · Molette pour zoomer</div>`
        }
      </footer>
    `;

    this.btnHaMenu = this.root.querySelector('#btn-ha-menu');
    this.modeBadge = this.root.querySelector('#hud-mode-badge');
    this.brandMeta = this.root.querySelector('#hud-brand-meta');
    this.brandSummary = this.root.querySelector('#hud-brand-summary');
    this.scenarioWrap = this.root.querySelector('#scenario-wrap');
    this.scenarioSelect = this.root.querySelector('#scenario-select');
    this.floorWrap = this.root.querySelector('#floor-wrap');
    this.floorSelect = this.root.querySelector('#floor-select');
    this._floorSig = '';
    this.btnCutaway = this.root.querySelector('#btn-cutaway');
    this.btnPins = this.root.querySelector('#btn-pins');
    this.btnFunky = this.root.querySelector('#btn-funky');
    this.btnReset = this.root.querySelector('#btn-reset-cam');
    this.btnRefresh = this.root.querySelector('#btn-refresh');
    this.btnSettings = this.root.querySelector('#btn-settings');
    this.pinsLayer = this.root.querySelector('#pins-layer');
    this.alertChip = this.root.querySelector('#chip-alerts');
    this.alertChipText = this.root.querySelector('#chip-alerts-text');

    for (const meta of LANDMARK_META) {
      const el = document.createElement('button');
      el.type = 'button';
      el.className = 'areva-pin';
      el.id = `pin-${meta.id}`;
      el.innerHTML = `<span class="pin-circle">${meta.num}</span><span class="pin-pill">${meta.short}</span>`;
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        this.handlers.onSelectLandmark(meta.id);
      });
      this.pinsLayer.appendChild(el);
      this.pinElements.set(meta.id, {
        el,
        pill: el.querySelector('.pin-pill'),
      });
    }

    if (this.btnHaMenu && this.handlers.onToggleHaMenu) {
      this.btnHaMenu.addEventListener('click', () => this.handlers.onToggleHaMenu());
    }
    if (this.scenarioSelect) {
      this.scenarioSelect.addEventListener('change', () => {
        if (this.handlers.onScenarioChange) {
          this.handlers.onScenarioChange(this.scenarioSelect.value);
        }
      });
    }
    if (this.floorSelect) {
      this.floorSelect.addEventListener('change', () => {
        if (this.handlers.onFloorChange) {
          const val = this.floorSelect.value;
          this.handlers.onFloorChange(val === 'all' ? null : Number(val));
        }
      });
    }
    this.btnCutaway.addEventListener('click', () => this.handlers.onToggleCutaway());
    this.btnPins.addEventListener('click', () => this.togglePins());
    this.btnFunky.addEventListener('click', () => this.handlers.onToggleFunky());
    this.btnReset.addEventListener('click', () => this.handlers.onResetView());
    this.btnRefresh.addEventListener('click', () => this.handlers.onRefresh());
    if (this.btnSettings && this.handlers.onOpenSettings) {
      this.btnSettings.addEventListener('click', () => this.handlers.onOpenSettings());
    }

    this.root.querySelectorAll('.legend-chip').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.handlers.onSelectLandmark(btn.dataset.landmark);
      });
    });
  }

  setNarrowMenuVisible(visible) {
    if (this.btnHaMenu) {
      this.btnHaMenu.classList.toggle('hidden', !visible);
    }
  }

  togglePins(force) {
    this.pinsVisible = typeof force === 'boolean' ? force : !this.pinsVisible;
    this.pinsLayer.classList.toggle('hidden', !this.pinsVisible);
    this.btnPins.classList.toggle('active', this.pinsVisible);
  }

  setCutawayState(cutaway) {
    this.btnCutaway.classList.toggle('active', cutaway);
    this.btnCutaway.textContent = cutaway ? 'Coupe' : 'Toit';
  }

  setFunkyState(playing) {
    this.btnFunky.classList.toggle('active', playing);
    this.btnFunky.textContent = playing ? '♪ Funky ON' : '♪ Funky';
  }

  setSelectedLandmark(id) {
    this.selectedLandmarkId = id;
    this.root.querySelectorAll('.legend-chip').forEach((c) => {
      c.classList.toggle('active', c.dataset.landmark === id);
    });
    for (const [k, obj] of this.pinElements.entries()) {
      obj.el.classList.toggle('active', k === id);
    }
  }

  updateStatus({ mode, scenarioId, lastFetch, error, statusMsg, model }) {
    if (mode === 'native') {
      this.modeBadge.textContent = error ? 'ERREUR HA' : 'HA NATIF';
      this.modeBadge.className = `mode-badge ${error ? 'error' : 'live'}`;
      this.scenarioWrap.classList.add('hidden');
    } else if (mode === 'live') {
      this.modeBadge.textContent = error ? 'ERREUR HA' : 'LIVE HA';
      this.modeBadge.className = `mode-badge ${error ? 'error' : 'live'}`;
      this.scenarioWrap.classList.add('hidden');
    } else {
      this.modeBadge.textContent = 'DÉMO';
      this.modeBadge.className = 'mode-badge demo';
      this.scenarioWrap.classList.remove('hidden');
      if (scenarioId && this.scenarioSelect && this.scenarioSelect.value !== scenarioId) {
        this.scenarioSelect.value = scenarioId;
      }
    }

    const upd = lastFetch
      ? lastFetch.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
      : '—';
    this.brandMeta.textContent = statusMsg
      ? `Avon · 77 — ${statusMsg}`
      : `Avon · 77 · ${model.entityCount} entités · MAJ ${upd}`;

    if (error) {
      this.brandSummary.textContent = `✗ ${error}`;
      this.brandSummary.classList.add('error-text');
    } else {
      this.brandSummary.classList.remove('error-text');
      const ext = model.outdoorTemp !== null ? `${model.outdoorTemp.toFixed(1)} °C` : '—';
      const wth = model.weather || '—';
      const pw = model.linkyNowW !== null ? `${Math.round(model.linkyNowW)} W` : '—';
      const co2 = model.carbon !== null ? `${Math.round(model.carbon)} gCO₂/kWh` : '—';
      this.brandSummary.textContent = `${ext} (${wth}) · Linky ${pw} · ${co2}`;
    }

    // Sélecteur d'étages (affiché automatiquement si l'immeuble a plusieurs étages)
    const floors = model.building?.floors || [];
    if (this.floorWrap && this.floorSelect) {
      if (floors.length > 1) {
        const sig = floors.map((f, i) => `${i}:${f.name}`).join('|');
        if (sig !== this._floorSig) {
          const prev = this.floorSelect.value || 'all';
          this._floorSig = sig;
          this.floorSelect.innerHTML =
            `<option value="all">Tous étages (${floors.length})</option>` +
            floors.map((f, i) => `<option value="${i}">${f.name}</option>`).join('');
          this.floorSelect.value =
            prev === 'all' || Number(prev) < floors.length ? prev : 'all';
        }
        this.floorWrap.classList.remove('hidden');
      } else {
        this.floorWrap.classList.add('hidden');
      }
    }

    // Pastilles 2D valeurs
    for (const meta of LANDMARK_META) {
      const item = this.pinElements.get(meta.id);
      if (item) {
        item.pill.textContent = `${meta.short} · ${formatPinSummary(meta.id, model)}`;
      }
    }

    // Pilule alertes
    const nAlerts = model.alerts?.length || 0;
    if (nAlerts > 0) {
      const hasCrit = model.alerts.some((a) => !a.warn);
      this.alertChip.classList.remove('hidden', 'warn', 'crit');
      this.alertChip.classList.add(hasCrit ? 'crit' : 'warn');
      this.alertChipText.textContent = `${nAlerts} alerte${nAlerts > 1 ? 's' : ''}`;
    } else {
      this.alertChip.classList.add('hidden');
    }
  }

  updateProjectedPins(pins) {
    if (!this.pinsVisible) return;
    const vw = this.root.clientWidth || window.innerWidth || 1280;
    const vh = this.root.clientHeight || window.innerHeight || 800;
    const drawerClearRight = this.selectedLandmarkId && vw > 760 ? vw - 420 : vw - 40;

    for (const p of pins) {
      const item = this.pinElements.get(p.id);
      if (!item) continue;
      const inBounds =
        p.visible &&
        p.y >= 88 &&
        p.y <= vh - 68 &&
        p.x >= 50 &&
        p.x <= drawerClearRight;
      if (!inBounds) {
        item.el.style.opacity = '0';
        item.el.style.pointerEvents = 'none';
      } else {
        item.el.style.opacity = '1';
        item.el.style.pointerEvents = 'auto';
        item.el.style.transform = `translate(${Math.round(p.x)}px, ${Math.round(p.y)}px) translate(-50%, -100%)`;
      }
    }
  }
}
