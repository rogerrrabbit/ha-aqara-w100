import './style.css';
import { buildModel } from './data/model.js';
import { HaClient } from './data/haClient.js';
import { DemoSimulator } from './data/demoData.js';
import { IsometricWorld } from './scene/world.js';
import { buildTerrain } from './scene/terrain.js';
import { buildEnergySystems } from './scene/energy.js';
import { buildHouse } from './scene/house.js';
import { buildNatureAndWeather } from './scene/nature.js';
import { buildTechInfra } from './scene/tech.js';
import { HudController } from './ui/hud.js';
import { InspectorPanel } from './ui/inspector.js';
import { SettingsModal, loadBrowserSettings } from './ui/settingsModal.js';
import { FunkySynth } from './audio/funkySynth.js';

const sceneContainer = document.getElementById('scene-container');
const hudRoot = document.getElementById('hud-root');
const inspectorRoot = document.getElementById('inspector-root');
const settingsRoot = document.getElementById('settings-root');

const haClient = new HaClient();
const demoSim = new DemoSimulator('winter_morning');
const funkySynth = new FunkySynth();

let serverCfg = {
  proxy: false,
  configured: false,
  url: '',
  admin_persons: [],
  poll_secs: 5,
  history_secs: 600,
  billing_day: 1,
  price_kwh: null,
};

let appCfg = {
  mode: 'demo',
  url: '',
  token: '',
  billingDay: 10,
  priceKwh: 0.25,
  pollSecs: 5,
  historySecs: 600,
  adminPersons: [],
};

let states = [];
let hist = {};
let currentModel = buildModel([], {});
let lastFetch = null;
let lastHistFetch = 0;
let lastError = null;
let transientStatus = '';
let cutaway = true;
let selectedLandmark = null;
let pollTimer = null;

// ---- Moteur 3D Isométrique ----
const world = new IsometricWorld(sceneContainer, {
  onSelect: ({ landmarkId, roomSlug }) => {
    selectLandmark(landmarkId, roomSlug);
  },
});

let terrainMod = null;
let energyMod = null;
let houseMod = null;
let natureMod = null;
let techMod = null;

if (world.webglSupported) {
  terrainMod = buildTerrain();
  energyMod = buildEnergySystems();
  houseMod = buildHouse();
  natureMod = buildNatureAndWeather();
  techMod = buildTechInfra();

  world.rootGroup.add(
    terrainMod.group,
    energyMod.group,
    houseMod.group,
    natureMod.group,
    techMod.group
  );

  world.registerPickable(houseMod.group);
  world.registerPickable(energyMod.group);
  world.registerPickable(natureMod.group);
  world.registerPickable(techMod.group);

  world.registerPinAnchor('house', houseMod.anchors.house);
  world.registerPinAnchor('energy', energyMod.anchors.energy);
  world.registerPinAnchor('mix', energyMod.anchors.mix);
  world.registerPinAnchor('wind', energyMod.anchors.wind);
  world.registerPinAnchor('weather', natureMod.anchors.weather);
  world.registerPinAnchor('system', techMod.anchors.system);
} else {
  const fb = document.createElement('div');
  fb.className = 'webgl-fallback';
  fb.innerHTML =
    '<div><h2>WebGL indisponible dans ce navigateur</h2><p>Les données restent accessibles via les repères ci-dessous.</p></div>';
  sceneContainer.appendChild(fb);
}

// ---- UI ----
const inspector = new InspectorPanel(inspectorRoot, {
  onClose: () => {
    selectedLandmark = null;
    hud.setSelectedLandmark(null);
  },
  onCommand: async (domain, service, data, label) => {
    await executeCommand(domain, service, data, label);
  },
  onFocusRoom: () => {
    world.focusLandmark('house');
  },
});

const settingsModal = new SettingsModal(settingsRoot, {
  onTestConnection: async (draft) => {
    const tester = new HaClient({
      url: draft.url,
      token: draft.token,
      transport: serverCfg.proxy ? 'proxy' : 'direct',
    });
    const res = await tester.fetchStates();
    return Array.isArray(res) ? res.length : 0;
  },
  onApply: async (draft) => {
    appCfg = { ...appCfg, ...draft };
    haClient.setCredentials({ url: appCfg.url, token: appCfg.token });
    lastHistFetch = 0;
    restartPolling();
    await refreshData(true);
  },
});

const hud = new HudController(hudRoot, {
  onSelectLandmark: (id) => selectLandmark(id, null),
  onScenarioChange: async (scenarioId) => {
    demoSim.setScenario(scenarioId);
    await refreshData(true);
  },
  onFloorChange: (floorIdx) => {
    if (houseMod) houseMod.setActiveFloor(floorIdx);
  },
  onToggleCutaway: () => toggleCutaway(),
  onToggleFunky: () => {
    const playing = funkySynth.toggle();
    hud.setFunkyState(playing);
    if (houseMod) houseMod.setFunkyMode(playing);
  },
  onResetView: () => {
    world.resetView();
  },
  onRefresh: () => refreshData(true),
  onOpenSettings: () => settingsModal.open(appCfg, serverCfg),
});

function selectLandmark(id, roomSlug = null) {
  selectedLandmark = id;
  hud.setSelectedLandmark(id);
  world.focusLandmark(id);
  inspector.open(id, roomSlug, currentModel);
}

function toggleCutaway() {
  cutaway = !cutaway;
  if (houseMod) houseMod.setCutaway(cutaway);
  hud.setCutawayState(cutaway);
}

function applyModelToSceneAndUi() {
  currentModel = buildModel(states, hist, {
    adminPersons: appCfg.adminPersons,
    billingDay: appCfg.billingDay,
    priceKwh: appCfg.priceKwh,
    registries: appCfg.mode === 'demo' ? demoSim.getRegistries() : null,
  });

  if (world.webglSupported) {
    energyMod.applyModel(currentModel);
    houseMod.applyModel(currentModel);
    natureMod.applyModel(currentModel);
    techMod.applyModel(currentModel);
    world.setAtmosphere({
      weatherCode: currentModel.weatherCode,
      isNight: currentModel.isNight,
    });
  }

  hud.updateStatus({
    mode: appCfg.mode,
    scenarioId: demoSim.scenarioId,
    lastFetch,
    error: lastError,
    statusMsg: transientStatus,
    model: currentModel,
  });

  inspector.render(currentModel);
}

async function executeCommand(domain, service, data, label) {
  transientStatus = label;
  try {
    if (appCfg.mode === 'live') {
      await haClient.callService(domain, service, data);
      await refreshData(false);
    } else {
      demoSim.applyService(domain, service, data);
      states = demoSim.getStates();
      hist = demoSim.getHist();
      lastFetch = new Date();
      applyModelToSceneAndUi();
    }
  } catch (err) {
    lastError = `${label} : ${err.message}`;
    applyModelToSceneAndUi();
  } finally {
    window.setTimeout(() => {
      transientStatus = '';
      hud.updateStatus({
        mode: appCfg.mode,
        scenarioId: demoSim.scenarioId,
        lastFetch,
        error: lastError,
        statusMsg: '',
        model: currentModel,
      });
    }, 2200);
  }
}

async function refreshData(forceHistory = false) {
  if (appCfg.mode === 'demo') {
    if (!forceHistory) demoSim.tick();
    states = demoSim.getStates();
    hist = demoSim.getHist();
    lastFetch = new Date();
    lastError = null;
    applyModelToSceneAndUi();
    return;
  }

  try {
    states = await haClient.fetchStates();
    lastFetch = new Date();
    lastError = null;
    const nowMs = Date.now();
    if (forceHistory || nowMs - lastHistFetch >= (appCfg.historySecs || 600) * 1000) {
      try {
        hist = await haClient.fetchHistory(states);
        lastHistFetch = nowMs;
      } catch {
        // Garde l'historique existant si recorder indisponible
      }
    }
  } catch (err) {
    lastError = err.message;
  }
  applyModelToSceneAndUi();
}

function restartPolling() {
  if (pollTimer !== null) clearInterval(pollTimer);
  const secs = Math.max(2, Number(appCfg.pollSecs) || 5);
  pollTimer = window.setInterval(() => {
    refreshData(false);
  }, secs * 1000);
}

// Raccourcis clavier utiles (cohérents avec ha-tui)
window.addEventListener('keydown', (e) => {
  if (e.target && ['INPUT', 'SELECT', 'TEXTAREA'].includes(e.target.tagName)) return;
  if (e.key === 't' || e.key === 'T') toggleCutaway();
  else if (e.key === 'l' || e.key === 'L') hud.togglePins();
  else if (e.key === 'm' || e.key === 'M') {
    const playing = funkySynth.toggle();
    hud.setFunkyState(playing);
    if (houseMod) houseMod.setFunkyMode(playing);
  }
  else if (e.key === '0') world.resetView();
  else if (e.key === 'r' || e.key === 'R') refreshData(true);
  else if (e.key === 'Escape') inspector.close();
  else if (e.key >= '1' && e.key <= '6') {
    const ids = ['house', 'energy', 'mix', 'wind', 'weather', 'system'];
    selectLandmark(ids[Number(e.key) - 1], null);
  }
});

// Boucle de rendu 60fps
let lastTime = performance.now();
function animate(now) {
  requestAnimationFrame(animate);
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  const elapsed = now / 1000;
  lastTime = now;

  if (world.webglSupported) {
    world.update(dt);
    terrainMod.update(elapsed);
    energyMod.update(elapsed, dt);
    houseMod.update(elapsed, dt);
    const { lightningFlash } = natureMod.update(elapsed, dt);
    if (currentModel.weatherCode === 'thunderstorm' || lightningFlash > 0) {
      world.setAtmosphere({
        weatherCode: currentModel.weatherCode,
        isNight: currentModel.isNight,
        flash: lightningFlash,
      });
    }
    techMod.update(elapsed);
    world.render();
    hud.updateProjectedPins(world.getProjectedPins());
  }
}

async function boot() {
  const saved = loadBrowserSettings();
  try {
    serverCfg = await haClient.fetchServerConfig();
  } catch {
    serverCfg = { proxy: false, configured: false };
  }

  const transport = serverCfg.proxy ? 'proxy' : 'direct';
  haClient.setTransport(transport);

  const hasBrowserCreds = Boolean(saved.token && (saved.url || transport === 'direct'));
  const defaultMode =
    saved.mode || (serverCfg.configured || hasBrowserCreds ? 'live' : 'demo');

  const defaultDirectUrl =
    transport === 'direct' && window.location?.hostname === 'ha.ladomaniale.ovh'
      ? window.location.origin
      : '';

  appCfg = {
    mode: defaultMode,
    url: saved.url || defaultDirectUrl,
    token: saved.token || '',
    billingDay: saved.billingDay ?? serverCfg.billing_day ?? 10,
    priceKwh: saved.priceKwh ?? serverCfg.price_kwh ?? (defaultMode === 'demo' ? 0.25 : null),
    pollSecs: saved.pollSecs ?? serverCfg.poll_secs ?? 5,
    historySecs: serverCfg.history_secs ?? 600,
    adminPersons: saved.adminPersons?.length
      ? saved.adminPersons
      : serverCfg.admin_persons?.length
        ? serverCfg.admin_persons
        : defaultMode === 'demo'
          ? ['admin_ha']
          : [],
  };

  haClient.setCredentials({ url: appCfg.url, token: appCfg.token });
  hud.setCutawayState(cutaway);
  await refreshData(true);
  restartPolling();
  requestAnimationFrame(animate);
}

boot();
