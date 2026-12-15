import test from 'node:test';
import assert from 'node:assert/strict';

import { parseToml } from '../server/config.mjs';
import {
  buildModel,
  comfortMarks,
  airVerdict,
  frWeather,
  windFrench,
  inferRoomKind,
} from '../src/data/model.js';
import { DemoSimulator, DEMO_SCENARIOS } from '../src/data/demoData.js';
import { HaClient, computeHeosVolumeLevel } from '../src/data/haClient.js';
import {
  extractStatesFromHass,
  extractRegistriesFromHass,
  fetchRegistriesFromHass,
  fetchHistoryFromHass,
  callServiceOnHass,
} from '../src/data/hassAdapter.js';
import worker from '../cloudflare/worker.js';

test('parseToml parses comments, strings, numbers, and arrays', () => {
  const raw = `
    # Configuration HA
    url = "http://192.168.1.10:8123/" # trailing comment
    token = "secret_tok"
    admin_persons = ["admin_ha", "bot"]
    billing_day = 10
    price_kwh = 0.251
  `;
  const parsed = parseToml(raw);
  assert.equal(parsed.url, 'http://192.168.1.10:8123/');
  assert.equal(parsed.token, 'secret_tok');
  assert.deepEqual(parsed.admin_persons, ['admin_ha', 'bot']);
  assert.equal(parsed.billing_day, 10);
  assert.equal(parsed.price_kwh, 0.251);
});

test('weather and comfort helper functions match ha-tui logic', () => {
  assert.equal(frWeather('partlycloudy'), 'Peu nuageux');
  assert.equal(frWeather('thunderstorm'), 'Orageux');
  assert.equal(windFrench(0), 'N');
  assert.equal(windFrench(315), 'NO');
  assert.deepEqual(airVerdict(42), { label: 'bonne', good: true });
  assert.deepEqual(airVerdict(75), { label: 'modérée', good: false });
  assert.deepEqual(airVerdict(130), { label: 'mauvaise', good: false });

  const marks = comfortMarks(17.0, 20.0, 30);
  assert.equal(marks.length, 2);
  assert.equal(marks[0].label, 'froid');
  assert.equal(marks[1].label, 'sec');
});

test('buildModel mirrors ha-tui model extraction, billing projection, and alerts', () => {
  const sim = new DemoSimulator('storm_empty');
  const states = sim.getStates();
  const hist = sim.getHist();
  const now = new Date('2026-12-14T12:00:00');

  const m = buildModel(states, hist, {
    adminPersons: ['admin_ha'],
    billingDay: 10,
    priceKwh: 0.25,
    now,
  });

  // Zones & radiateurs
  assert.equal(m.zones.length, 3);
  assert.deepEqual(
    m.zones.map((z) => z.name),
    ['Salon', 'Cuisine', 'Chambre']
  );
  assert.equal(m.heatingTotal, 4);
  assert.equal(m.heatingOn, 0);

  // Personnes (admin_ha filtré)
  assert.equal(m.persons.length, 2);
  assert.equal(m.nHome, 0);

  // Extérieur & vigilance
  assert.equal(m.weatherAlert, 'orange');
  assert.equal(m.umbrella, true);
  assert.equal(m.windDir, 'O');

  // Facturation depuis le 10 déc
  assert.ok(m.kwhSince > 0);
  assert.ok(m.costSince > 0);
  assert.ok(m.kwhProj > m.kwhSince);
  assert.equal(m.periodStart.getDate(), 10);

  // Alertes attendues dans storm_empty : Machine à café indispo, Fenêtre Chambre, Batterie W100 < 20%, Backup > 26h, OneDrive != normal
  assert.ok(m.alerts.some((a) => a.msg.includes('Machine à café')));
  assert.ok(m.alerts.some((a) => a.msg.includes('Fenêtre ouverte')));
  assert.ok(m.alerts.some((a) => a.msg.includes('Batterie faible')));
  assert.ok(m.alerts.some((a) => a.msg.includes('OneDrive')));
});

test('buildModel inverts rpi_power_status (on = problem)', () => {
  const mOk = buildModel([{ entity_id: 'binary_sensor.rpi_power_status', state: 'off', attributes: {} }], {});
  assert.equal(mOk.rpiPowerOk, true);

  const mKo = buildModel([{ entity_id: 'binary_sensor.rpi_power_status', state: 'on', attributes: {} }], {});
  assert.equal(mKo.rpiPowerOk, false);
  assert.ok(mKo.alerts.some((a) => a.msg.includes('Raspberry Pi')));
});

test('DemoSimulator supports all 4 scenarios and interactive service calls', () => {
  const sim = new DemoSimulator('winter_morning');
  for (const sc of DEMO_SCENARIOS) {
    sim.setScenario(sc.id);
    const model = buildModel(sim.getStates(), sim.getHist(), { adminPersons: ['admin_ha'] });
    assert.ok(model.zones.length === 3, `scenario ${sc.id} has 3 zones`);
    assert.ok(model.linkyNowW > 0, `scenario ${sc.id} has Linky W`);
  }

  sim.setScenario('winter_morning');
  const before = buildModel(sim.getStates(), sim.getHist(), {});
  // Monter la consigne Chambre pour activer son radiateur
  sim.applyService('climate', 'set_temperature', {
    entity_id: 'climate.chambre_versatile',
    temperature: 22.0,
  });
  // Lancer le Denon CEOL
  sim.applyService('media_player', 'play_pause', {
    entity_id: 'media_player.denon_ceol',
  });
  const after = buildModel(sim.getStates(), sim.getHist(), {});
  assert.ok(after.heatingW > before.heatingW);
  assert.ok(after.linkyNowW > before.linkyNowW);
  assert.equal(after.mediaPlaying, 1);
});

test('computeHeosVolumeLevel applies +0.5% truncation workaround below 100%', () => {
  assert.equal(computeHeosVolumeLevel(50), 0.505);
  assert.equal(computeHeosVolumeLevel(100), 1.0);
  assert.equal(computeHeosVolumeLevel(-5), 0.005);
});

test('HaClient supports proxy mode and direct mode without CORS proxy', async () => {
  const origFetch = globalThis.fetch;
  const calls = [];

  try {
    globalThis.fetch = async (url, init = {}) => {
      calls.push({ url, init });
      if (url === '/api/funky-config') {
        return new Response(JSON.stringify({ proxy: true, configured: false }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url === '/api/ha/states') {
        return new Response(JSON.stringify([{ entity_id: 'sun.sun', state: 'above_horizon' }]), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url === 'https://ha.ladomaniale.ovh/api/states') {
        return new Response(JSON.stringify([{ entity_id: 'person.vincent', state: 'home' }]), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url.startsWith('https://ha.ladomaniale.ovh/api/history/period/')) {
        return new Response(JSON.stringify([]), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url === 'https://ha.ladomaniale.ovh/api/services/recorder/get_statistics?return_response') {
        return new Response(JSON.stringify({ service_response: { statistics: {} } }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url === 'https://ha.ladomaniale.ovh/api/services/climate/set_temperature') {
        return new Response('[]', {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response('Unauthorized', { status: 401 });
    };

    // 1. Mode proxy détecté via /api/funky-config
    const client = new HaClient({ url: 'http://192.168.1.10:8123', token: 'tok_proxy' });
    const cfg = await client.fetchServerConfig();
    assert.equal(cfg.proxy, true);
    assert.equal(client.transport, 'proxy');

    const proxyStates = await client.fetchStates();
    assert.equal(proxyStates.length, 1);
    const proxyCall = calls.find((c) => c.url === '/api/ha/states');
    assert.equal(proxyCall.init.headers['X-HA-URL'], 'http://192.168.1.10:8123');
    assert.equal(proxyCall.init.headers['X-HA-Token'], 'tok_proxy');

    // 2. Passage en mode direct (hébergement statique Cloudflare Pages)
    client.setTransport('direct');
    client.setCredentials({ url: 'https://ha.ladomaniale.ovh/', token: 'tok_direct' });

    const directStates = await client.fetchStates();
    assert.equal(directStates[0].entity_id, 'person.vincent');
    const directCall = calls.find((c) => c.url === 'https://ha.ladomaniale.ovh/api/states');
    assert.equal(directCall.init.headers.Authorization, 'Bearer tok_direct');
    assert.equal(directCall.init.headers['X-HA-Token'], undefined);

    await client.fetchHistory([]);
    assert.ok(calls.some((c) => c.url.startsWith('https://ha.ladomaniale.ovh/api/history/period/')));
    assert.ok(
      calls.some(
        (c) =>
          c.url === 'https://ha.ladomaniale.ovh/api/services/recorder/get_statistics?return_response'
      )
    );

    await client.callService('climate', 'set_temperature', {
      entity_id: 'climate.salon_versatile',
      temperature: 21,
    });
    const svcCall = calls.find(
      (c) => c.url === 'https://ha.ladomaniale.ovh/api/services/climate/set_temperature'
    );
    assert.equal(svcCall.init.method, 'POST');
    assert.equal(svcCall.init.headers.Authorization, 'Bearer tok_direct');

    // 3. Fallback si /api/funky-config renvoie HTML (SPA fallback Pages) + rejet 401
    globalThis.fetch = async (url) => {
      if (url === '/api/funky-config') {
        return new Response('<!doctype html><html></html>', {
          status: 200,
          headers: { 'Content-Type': 'text/html' },
        });
      }
      return new Response('Unauthorized', { status: 401 });
    };
    const staticCfg = await client.fetchServerConfig();
    assert.equal(staticCfg.proxy, false);
    assert.equal(client.transport, 'direct');
    await assert.rejects(() => client.fetchStates(), /Jeton refusé par Home Assistant \(401\)/);
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('Cloudflare worker redirects /funky-town to /funky-town/ and proxies Pages assets', async () => {
  const origFetch = globalThis.fetch;
  const fetchedUrls = [];

  try {
    // 1. Redirection 308 sans slash final
    const redirResp = await worker.fetch(
      new Request('https://ha.ladomaniale.ovh/funky-town?demo=1'),
      { PAGES_ORIGIN: 'ha-funky-town.pages.dev' }
    );
    assert.equal(redirResp.status, 308);
    assert.equal(
      redirResp.headers.get('location'),
      'https://ha.ladomaniale.ovh/funky-town/?demo=1'
    );

    // 2. Proxy des assets + Cache-Control immutable
    globalThis.fetch = async (targetUrl) => {
      fetchedUrls.push(targetUrl);
      return new Response('console.log("ok")', {
        status: 200,
        headers: { 'Content-Type': 'application/javascript' },
      });
    };
    const assetResp = await worker.fetch(
      new Request('https://ha.ladomaniale.ovh/funky-town/assets/app.js'),
      { PAGES_ORIGIN: 'ha-funky-town.pages.dev' }
    );
    assert.equal(assetResp.status, 200);
    assert.equal(fetchedUrls[0], 'https://ha-funky-town.pages.dev/assets/app.js');
    assert.equal(assetResp.headers.get('Cache-Control'), 'public, max-age=31536000, immutable');

    // 3. Proxy racine /funky-town/ -> / avec no-cache HTML
    globalThis.fetch = async (targetUrl) => {
      fetchedUrls.push(targetUrl);
      return new Response('<html></html>', {
        status: 200,
        headers: { 'Content-Type': 'text/html; charset=utf-8' },
      });
    };
    const rootResp = await worker.fetch(
      new Request('https://ha.ladomaniale.ovh/funky-town/'),
      { PAGES_ORIGIN: 'ha-funky-town.pages.dev' }
    );
    assert.equal(rootResp.status, 200);
    assert.equal(fetchedUrls[1], 'https://ha-funky-town.pages.dev/');
    assert.equal(rootResp.headers.get('Cache-Control'), 'no-cache');
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('hassAdapter reads hass.states, fetches history/statistics natively, and calls services', async () => {
  const sim = new DemoSimulator('winter_morning');
  const stateList = sim.getStates();
  const statesDict = Object.fromEntries(stateList.map((s) => [s.entity_id, s]));
  const serviceCalls = [];
  const apiCalls = [];
  const wsCalls = [];

  const mockHass = {
    states: statesDict,
    async callApi(method, path, body) {
      apiCalls.push({ method, path, body });
      if (method === 'GET' && path.startsWith('history/period/')) {
        return [
          [
            { state: '1200', last_changed: '2026-12-15T06:00:00Z' },
            { state: '2150', last_changed: '2026-12-15T09:00:00Z' },
          ],
          [
            { state: '18400.0', last_changed: '2026-12-15T00:00:00Z' },
            { state: '18412.5', last_changed: '2026-12-15T09:00:00Z' },
          ],
        ];
      }
      return {};
    },
    async callWS(msg) {
      wsCalls.push(msg);
      return {
        'sensor.zlinky_tic_east': [
          { start: Date.parse('2026-12-14T08:00:00Z'), change: 1.2 },
          { start: '2026-12-14T09:00:00Z', change: 0.9 },
        ],
      };
    },
    async callService(domain, service, data) {
      serviceCalls.push({ domain, service, data });
    },
  };

  const extracted = extractStatesFromHass(mockHass);
  assert.equal(extracted.length, stateList.length);

  const hist = await fetchHistoryFromHass(mockHass, extracted, new Date('2026-12-15T10:00:00Z'));
  assert.equal(apiCalls.length, 1);
  assert.equal(wsCalls.length, 1);
  assert.equal(wsCalls[0].type, 'recorder/statistics_during_period');
  assert.equal(hist.power.length, 2);
  assert.equal(hist.totals['sensor.zlinky_tic_east'].last - hist.totals['sensor.zlinky_tic_east'].first, 12.5);
  assert.equal(hist.hourlyChange.length, 2);
  assert.equal(hist.hourlyChange[0][1], 1.2);
  assert.equal(hist.hourlyChange[1][1], 0.9);

  await callServiceOnHass(mockHass, 'climate', 'set_temperature', {
    entity_id: 'climate.salon_versatile',
    temperature: 21.5,
  });
  assert.deepEqual(serviceCalls[0], {
    domain: 'climate',
    service: 'set_temperature',
    data: { entity_id: 'climate.salon_versatile', temperature: 21.5 },
  });
});

test('buildModel auto-generates multi-floor building from HA floors, areas, entities, and devices', async () => {
  assert.equal(inferRoomKind('Salle de bain'), 'sdb');
  assert.equal(inferRoomKind('Bureau', 'mdi:desk'), 'bureau');
  assert.equal(inferRoomKind('Entrée'), 'entree');

  const sim = new DemoSimulator('winter_morning');
  const states = sim.getStates();
  // Ouvrir la porte d'entrée pour vérifier doorsOpen et room.doorOpen
  const frontDoor = states.find((s) => s.entity_id === 'binary_sensor.porte_entree');
  frontDoor.state = 'on';

  const m = buildModel(states, sim.getHist(), {
    adminPersons: ['admin_ha'],
    registries: sim.getRegistries(),
  });

  assert.equal(m.building.hasRegistry, true);
  assert.equal(m.building.floors.length, 2);
  assert.equal(m.building.floors[0].name, 'Rez-de-chaussée');
  assert.equal(m.building.floors[0].level, 0);
  assert.equal(m.building.floors[1].name, '1er étage');
  assert.equal(m.building.floors[1].level, 1);
  assert.equal(m.building.totalRooms, 6);

  const entree = m.building.floors[0].rooms.find((r) => r.slug === 'entree');
  assert.equal(entree.doorOpen, true);
  assert.ok(m.doorsOpen.includes("Porte d'entrée"));

  const bureau = m.building.floors[1].rooms.find((r) => r.slug === 'bureau');
  assert.equal(bureau.kind, 'bureau');
  assert.equal(bureau.lightsOn, true);
  assert.ok(bureau.currentTemp > 15);

  // Fallback WS quand hass.floors/areas sont absents
  const mockHassEmpty = {
    async callWS({ type }) {
      if (type === 'config/floor_registry/list') {
        return [{ floor_id: 'f0', name: 'RDC', level: 0 }, { floor_id: 'f1', name: 'Étage', level: 1 }];
      }
      if (type === 'config/area_registry/list') {
        return [{ area_id: 'a1', name: 'Salon', floor_id: 'f0' }];
      }
      if (type === 'config/entity_registry/list') {
        return [{ entity_id: 'light.salon', device_id: 'd1' }];
      }
      if (type === 'config/device_registry/list') {
        return [{ id: 'd1', area_id: 'a1' }];
      }
      return [];
    },
  };
  assert.deepEqual(extractRegistriesFromHass(mockHassEmpty).areas, {});
  const fetched = await fetchRegistriesFromHass(mockHassEmpty);
  assert.equal(Object.keys(fetched.floors).length, 2);
  assert.equal(fetched.areas.a1.name, 'Salon');
  assert.equal(fetched.devices.d1.area_id, 'a1');
});
