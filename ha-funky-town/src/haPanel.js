/**
 * Point d'entrée natif Home Assistant :
 * - <funky-town-panel> : panneau plein écran enregistré par custom_components/funky_town (panel_custom)
 * - <funky-town-card>  : carte Lovelace (type: custom:funky-town-card)
 *
 * Reçoit directement `this.hass` du frontend Home Assistant :
 * zéro jeton à configurer, mises à jour WebSocket temps réel, appels de services natifs.
 */

import styleCss from './style.css?inline';
import { buildModel } from './data/model.js';
import {
  extractStatesFromHass,
  extractRegistriesFromHass,
  fetchRegistriesFromHass,
  fetchHistoryFromHass,
  callServiceOnHass,
} from './data/hassAdapter.js';
import { IsometricWorld } from './scene/world.js';
import { buildTerrain } from './scene/terrain.js';
import { buildEnergySystems } from './scene/energy.js';
import { buildHouse } from './scene/house.js';
import { buildNatureAndWeather } from './scene/nature.js';
import { buildTechInfra } from './scene/tech.js';
import { HudController } from './ui/hud.js';
import { InspectorPanel } from './ui/inspector.js';
import { FunkySynth } from './audio/funkySynth.js';

function normalizeAdminPersons(raw) {
  if (Array.isArray(raw)) {
    return raw.map((x) => String(x).trim()).filter(Boolean);
  }
  if (typeof raw === 'string') {
    return raw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return [];
}

function normalizePriceKwh(raw) {
  if (raw === null || raw === undefined || raw === '') return null;
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? n : null;
}

class FunkyTownNativeRuntime {
  constructor(hostEl, shadowRoot, { isCard = false, config = {}, onToggleHaMenu = null } = {}) {
    this.hostEl = hostEl;
    this.shadowRoot = shadowRoot;
    this.isCard = isCard;
    this.onToggleHaMenu = onToggleHaMenu;

    this.cfg = {
      billingDay: 10,
      priceKwh: null,
      adminPersons: [],
      historySecs: 600,
      cutaway: true,
      showPins: true,
    };
    this._applyRawConfig(config);

    this.hass = null;
    this.states = [];
    this.registries = { floors: {}, areas: {}, entities: {}, devices: {} };
    this.registriesFetched = false;
    this.hist = {};
    this.currentModel = buildModel([], {});
    this.lastFetch = null;
    this.lastHistFetch = 0;
    this.histInFlight = false;
    this.lastError = null;
    this.transientStatus = '';
    this.selectedLandmark = null;
    this.cutaway = this.cfg.cutaway;
    this.narrow = false;

    this.rafId = null;
    this.lastTime = performance.now();
    this.throttleTimer = null;
    this.lastRenderAt = 0;
    this.statusTimer = null;
    this.disposed = false;

    this.funkySynth = new FunkySynth();
    this._mountDom();
    this._initSceneAndUi();
    this._bindKeyboard();
    this._startLoop();
  }

  _applyRawConfig(raw = {}) {
    if (!raw || typeof raw !== 'object') return;
    if (raw.billing_day !== undefined) {
      const d = Number(raw.billing_day);
      if (Number.isFinite(d)) this.cfg.billingDay = Math.min(28, Math.max(1, Math.round(d)));
    }
    if (raw.price_kwh !== undefined) {
      this.cfg.priceKwh = normalizePriceKwh(raw.price_kwh);
    }
    if (raw.admin_persons !== undefined) {
      this.cfg.adminPersons = normalizeAdminPersons(raw.admin_persons);
    }
    if (raw.history_secs !== undefined) {
      const hs = Number(raw.history_secs);
      if (Number.isFinite(hs) && hs >= 30) this.cfg.historySecs = hs;
    }
    if (raw.cutaway !== undefined) {
      this.cfg.cutaway = Boolean(raw.cutaway);
    }
    if (raw.show_pins !== undefined) {
      this.cfg.showPins = Boolean(raw.show_pins);
    }
  }

  _mountDom() {
    const hostStyle = this.isCard
      ? `:host { display: block; width: 100%; }
         .ft-card-shell { position: relative; width: 100%; border-radius: var(--ha-card-border-radius, 12px); overflow: hidden; border: 1px solid var(--divider-color, rgba(38,50,35,0.22)); }`
      : `:host { display: block; width: 100%; height: 100%; height: 100dvh; min-height: 420px; }`;

    this.shadowRoot.innerHTML = `
      <style>
        ${hostStyle}
        ${styleCss}
      </style>
      <div class="${this.isCard ? 'ft-card-shell ' : ''}ft-app" id="app">
        <div id="scene-container" aria-label="Diorama 3D isométrique de La Domaniale"></div>
        <div id="hud-root"></div>
        <aside id="inspector-root" class="inspector-drawer" aria-label="Détails de la zone sélectionnée"></aside>
      </div>
    `;

    this.appEl = this.shadowRoot.getElementById('app');
    this.sceneContainer = this.shadowRoot.getElementById('scene-container');
    this.hudRoot = this.shadowRoot.getElementById('hud-root');
    this.inspectorRoot = this.shadowRoot.getElementById('inspector-root');

    if (typeof ResizeObserver !== 'undefined') {
      this._compactObserver = new ResizeObserver(() => {
        const w = this.appEl?.clientWidth || 1280;
        this.appEl?.classList.toggle('is-compact', w < 760);
      });
      this._compactObserver.observe(this.appEl);
    }
  }

  _initSceneAndUi() {
    this.world = new IsometricWorld(this.sceneContainer, {
      onSelect: ({ landmarkId, roomSlug }) => {
        this.selectLandmark(landmarkId, roomSlug);
      },
    });

    if (this.world.webglSupported) {
      this.terrainMod = buildTerrain();
      this.energyMod = buildEnergySystems();
      this.houseMod = buildHouse();
      this.natureMod = buildNatureAndWeather();
      this.techMod = buildTechInfra();

      this.world.rootGroup.add(
        this.terrainMod.group,
        this.energyMod.group,
        this.houseMod.group,
        this.natureMod.group,
        this.techMod.group
      );

      this.world.registerPickable(this.houseMod.group);
      this.world.registerPickable(this.energyMod.group);
      this.world.registerPickable(this.natureMod.group);
      this.world.registerPickable(this.techMod.group);

      this.world.registerPinAnchor('house', this.houseMod.anchors.house);
      this.world.registerPinAnchor('energy', this.energyMod.anchors.energy);
      this.world.registerPinAnchor('mix', this.energyMod.anchors.mix);
      this.world.registerPinAnchor('wind', this.energyMod.anchors.wind);
      this.world.registerPinAnchor('weather', this.natureMod.anchors.weather);
      this.world.registerPinAnchor('system', this.techMod.anchors.system);
      this.houseMod.setCutaway(this.cutaway);
    } else {
      const fb = document.createElement('div');
      fb.className = 'webgl-fallback';
      fb.innerHTML =
        '<div><h2>WebGL indisponible dans ce navigateur</h2><p>Les données restent accessibles via les repères ci-dessous.</p></div>';
      this.sceneContainer.appendChild(fb);
    }

    this.inspector = new InspectorPanel(this.inspectorRoot, {
      onClose: () => {
        this.selectedLandmark = null;
        this.hud.setSelectedLandmark(null);
      },
      onCommand: async (domain, service, data, label) => {
        await this._executeCommand(domain, service, data, label);
      },
      onFocusRoom: () => {
        this.world.focusLandmark('house');
      },
    });

    this.hud = new HudController(
      this.hudRoot,
      {
        onSelectLandmark: (id) => this.selectLandmark(id, null),
        onFloorChange: (floorIdx) => {
          if (this.houseMod) this.houseMod.setActiveFloor(floorIdx);
        },
        onToggleCutaway: () => this.toggleCutaway(),
        onToggleFunky: () => {
          const playing = this.funkySynth.toggle();
          this.hud.setFunkyState(playing);
          if (this.houseMod) this.houseMod.setFunkyMode(playing);
        },
        onResetView: () => this.world.resetView(),
        onRefresh: () => this.refreshHistory(true),
        onToggleHaMenu: () => {
          if (this.onToggleHaMenu) this.onToggleHaMenu();
        },
      },
      {
        nativeHass: true,
        compact: this.isCard,
        initialPins: this.cfg.showPins,
      }
    );

    this.hud.setCutawayState(this.cutaway);
    this.hud.setNarrowMenuVisible(this.narrow);
  }

  _bindKeyboard() {
    if (this.isCard) return;
    this._onKeyDown = (e) => {
      const target = e.composedPath ? e.composedPath()[0] : e.target;
      if (target && ['INPUT', 'SELECT', 'TEXTAREA'].includes(target.tagName)) return;
      if (e.key === 't' || e.key === 'T') this.toggleCutaway();
      else if (e.key === 'l' || e.key === 'L') this.hud.togglePins();
      else if (e.key === 'm' || e.key === 'M') {
        const playing = this.funkySynth.toggle();
        this.hud.setFunkyState(playing);
        if (this.houseMod) this.houseMod.setFunkyMode(playing);
      }
      else if (e.key === '0') this.world.resetView();
      else if (e.key === 'r' || e.key === 'R') this.refreshHistory(true);
      else if (e.key === 'Escape') this.inspector.close();
      else if (e.key >= '1' && e.key <= '6') {
        const ids = ['house', 'energy', 'mix', 'wind', 'weather', 'system'];
        this.selectLandmark(ids[Number(e.key) - 1], null);
      }
    };
    window.addEventListener('keydown', this._onKeyDown);
  }

  setConfig(rawCfg) {
    this._applyRawConfig(rawCfg);
    this.cutaway = this.cfg.cutaway;
    if (this.houseMod) this.houseMod.setCutaway(this.cutaway);
    this.hud.setCutawayState(this.cutaway);
    this.hud.togglePins(this.cfg.showPins);
    if (this.states.length > 0) {
      this._applyModelToSceneAndUi();
    }
  }

  setCardHeight(height) {
    if (!this.isCard || !this.appEl) return;
    if (typeof height === 'number' && Number.isFinite(height)) {
      this.appEl.style.height = `${Math.max(280, height)}px`;
    } else if (typeof height === 'string' && height.trim()) {
      this.appEl.style.height = height.trim();
    } else {
      this.appEl.style.height = '540px';
    }
    this.world?.resize();
  }

  setNarrow(narrow) {
    this.narrow = Boolean(narrow);
    this.hud?.setNarrowMenuVisible(!this.isCard && this.narrow);
  }

  setHass(hass) {
    if (!hass || this.disposed) return;
    const isFirst = !this.hass;
    this.hass = hass;
    this.states = extractStatesFromHass(hass);
    const liveReg = extractRegistriesFromHass(hass);
    if (
      Object.keys(liveReg.areas).length > 0 ||
      Object.keys(liveReg.floors).length > 0
    ) {
      this.registries = liveReg;
    } else if (!this.registriesFetched) {
      this.registriesFetched = true;
      fetchRegistriesFromHass(hass).then((fetched) => {
        if (this.disposed) return;
        if (Object.keys(fetched.areas).length > 0) {
          this.registries = fetched;
          this._applyModelToSceneAndUi();
        }
      });
    }
    this.lastFetch = new Date();
    this.lastError = null;

    const nowMs = Date.now();
    if (isFirst || nowMs - this.lastRenderAt >= 250) {
      this.lastRenderAt = nowMs;
      this._applyModelToSceneAndUi();
    } else if (!this.throttleTimer) {
      this.throttleTimer = window.setTimeout(() => {
        this.throttleTimer = null;
        if (this.disposed) return;
        this.lastRenderAt = Date.now();
        this._applyModelToSceneAndUi();
      }, 250);
    }

    if (
      !this.histInFlight &&
      (this.lastHistFetch === 0 || nowMs - this.lastHistFetch >= this.cfg.historySecs * 1000)
    ) {
      this.refreshHistory(false);
    }
  }

  async refreshHistory(showStatus = false) {
    if (!this.hass || this.histInFlight || this.disposed) return;
    this.histInFlight = true;
    if (showStatus) {
      this._flashStatus('Actualisation de l’historique…');
    }
    try {
      this.hist = await fetchHistoryFromHass(this.hass, this.states);
      this.lastHistFetch = Date.now();
      this.lastError = null;
    } catch (err) {
      this.lastError = `Historique : ${err?.message || err}`;
    } finally {
      this.histInFlight = false;
      if (!this.disposed) {
        this._applyModelToSceneAndUi();
      }
    }
  }

  selectLandmark(id, roomSlug = null) {
    this.selectedLandmark = id;
    this.hud.setSelectedLandmark(id);
    this.world.focusLandmark(id);
    this.inspector.open(id, roomSlug, this.currentModel);
  }

  toggleCutaway() {
    this.cutaway = !this.cutaway;
    if (this.houseMod) this.houseMod.setCutaway(this.cutaway);
    this.hud.setCutawayState(this.cutaway);
  }

  _flashStatus(msg) {
    this.transientStatus = msg;
    if (this.statusTimer) clearTimeout(this.statusTimer);
    this.hud.updateStatus({
      mode: 'native',
      lastFetch: this.lastFetch,
      error: this.lastError,
      statusMsg: this.transientStatus,
      model: this.currentModel,
    });
    this.statusTimer = window.setTimeout(() => {
      this.transientStatus = '';
      if (!this.disposed) {
        this.hud.updateStatus({
          mode: 'native',
          lastFetch: this.lastFetch,
          error: this.lastError,
          statusMsg: '',
          model: this.currentModel,
        });
      }
    }, 2200);
  }

  async _executeCommand(domain, service, data, label) {
    this._flashStatus(label);
    try {
      await callServiceOnHass(this.hass, domain, service, data);
      this.lastError = null;
    } catch (err) {
      this.lastError = `${label} : ${err?.message || err}`;
      this._applyModelToSceneAndUi();
    }
  }

  _applyModelToSceneAndUi() {
    this.currentModel = buildModel(this.states, this.hist, {
      adminPersons: this.cfg.adminPersons,
      billingDay: this.cfg.billingDay,
      priceKwh: this.cfg.priceKwh,
      registries: this.registries,
    });

    if (this.world.webglSupported) {
      this.energyMod.applyModel(this.currentModel);
      this.houseMod.applyModel(this.currentModel);
      this.natureMod.applyModel(this.currentModel);
      this.techMod.applyModel(this.currentModel);
      this.world.setAtmosphere({
        weatherCode: this.currentModel.weatherCode,
        isNight: this.currentModel.isNight,
      });
    }

    this.hud.updateStatus({
      mode: 'native',
      lastFetch: this.lastFetch,
      error: this.lastError,
      statusMsg: this.transientStatus,
      model: this.currentModel,
    });

    this.inspector.render(this.currentModel);
  }

  _startLoop() {
    const tick = (now) => {
      if (this.disposed) return;
      this.rafId = requestAnimationFrame(tick);
      const dt = Math.min(0.05, (now - this.lastTime) / 1000);
      const elapsed = now / 1000;
      this.lastTime = now;

      if (this.world.webglSupported) {
        this.world.update(dt);
        this.terrainMod.update(elapsed);
        this.energyMod.update(elapsed, dt);
        this.houseMod.update(elapsed, dt);
        const { lightningFlash } = this.natureMod.update(elapsed, dt);
        if (this.currentModel.weatherCode === 'thunderstorm' || lightningFlash > 0) {
          this.world.setAtmosphere({
            weatherCode: this.currentModel.weatherCode,
            isNight: this.currentModel.isNight,
            flash: lightningFlash,
          });
        }
        this.techMod.update(elapsed);
        this.world.render();
        this.hud.updateProjectedPins(this.world.getProjectedPins());
      }
    };
    this.rafId = requestAnimationFrame(tick);
  }

  dispose() {
    this.disposed = true;
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);
    if (this.throttleTimer !== null) clearTimeout(this.throttleTimer);
    if (this.statusTimer !== null) clearTimeout(this.statusTimer);
    if (this._onKeyDown) window.removeEventListener('keydown', this._onKeyDown);
    if (this._compactObserver) this._compactObserver.disconnect();
    this.funkySynth.stop();
    this.inspector?.dispose();
    this.world?.dispose();
  }
}

/**
 * Panneau personnalisé Home Assistant (`panel_custom` → barre latérale).
 */
class FunkyTownPanel extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
    this._hass = null;
    this._panel = null;
    this._narrow = false;
    this._runtime = null;
  }

  connectedCallback() {
    if (this._runtime) return;
    this._runtime = new FunkyTownNativeRuntime(this, this.shadowRoot, {
      isCard: false,
      config: this._panel?.config || {},
      onToggleHaMenu: () => {
        this.dispatchEvent(new CustomEvent('hass-toggle-menu', { bubbles: true, composed: true }));
      },
    });
    this._runtime.setNarrow(this._narrow);
    if (this._hass) this._runtime.setHass(this._hass);
  }

  disconnectedCallback() {
    this._runtime?.dispose();
    this._runtime = null;
  }

  set hass(val) {
    this._hass = val;
    this._runtime?.setHass(val);
  }

  set panel(val) {
    this._panel = val;
    if (val?.config) {
      this._runtime?.setConfig(val.config);
    }
  }

  set narrow(val) {
    this._narrow = Boolean(val);
    this._runtime?.setNarrow(this._narrow);
  }
}

/**
 * Carte Lovelace native (`type: custom:funky-town-card`).
 */
class FunkyTownCard extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
    this._hass = null;
    this._config = { height: 540, cutaway: true, show_pins: true };
    this._runtime = null;
  }

  setConfig(config) {
    this._config = {
      height: 540,
      cutaway: true,
      show_pins: true,
      ...(config || {}),
    };
    if (this._runtime) {
      this._runtime.setConfig(this._config);
      this._runtime.setCardHeight(this._config.height);
    }
  }

  connectedCallback() {
    if (this._runtime) return;
    this._runtime = new FunkyTownNativeRuntime(this, this.shadowRoot, {
      isCard: true,
      config: this._config,
    });
    this._runtime.setCardHeight(this._config.height);
    if (this._hass) this._runtime.setHass(this._hass);
  }

  disconnectedCallback() {
    this._runtime?.dispose();
    this._runtime = null;
  }

  set hass(val) {
    this._hass = val;
    this._runtime?.setHass(val);
  }

  getCardSize() {
    return 8;
  }

  static getStubConfig() {
    return {
      height: 540,
      cutaway: true,
      show_pins: true,
      billing_day: 10,
      price_kwh: 0.25,
    };
  }
}

if (!customElements.get('funky-town-panel')) {
  customElements.define('funky-town-panel', FunkyTownPanel);
}
if (!customElements.get('funky-town-card')) {
  customElements.define('funky-town-card', FunkyTownCard);
}

window.customCards = window.customCards || [];
if (!window.customCards.some((c) => c.type === 'funky-town-card')) {
  window.customCards.push({
    type: 'funky-town-card',
    name: 'La Domaniale — Funky Town 3D',
    description:
      'Diorama 3D isométrique cel-shaded connecté nativement à Home Assistant (chauffage, Linky, météo, système).',
    preview: false,
  });
}
