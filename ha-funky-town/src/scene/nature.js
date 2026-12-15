import * as THREE from 'three';
import { PALETTE, toonMat, addInkEdges, addHullOutline, tagInteractive } from './palette.js';

/**
 * Forêt de Fontainebleau, station Qualité de l'air, balise Vigilance 77,
 * et ciel météo 3D animé (Soleil/Lune, nuages dérivants, pluie, neige, éclairs).
 */
export function buildNatureAndWeather() {
  const group = new THREE.Group();
  const forestGroup = new THREE.Group();
  const skyGroup = new THREE.Group();
  group.add(forestGroup, skyGroup);

  // ============================================================================
  // 1. FORÊT DE FONTAINEBLEAU & ROCHERS DE GRÈS ('weather')
  // ============================================================================
  function createTree(type, x, z, scale = 1) {
    const t = new THREE.Group();
    t.position.set(x, 0.14, z);
    t.scale.setScalar(scale);

    const trunkH = type === 'poplar' ? 0.55 : 0.48;
    const trunk = new THREE.Mesh(
      new THREE.CylinderGeometry(0.07, 0.1, trunkH, 8),
      toonMat(PALETTE.wood)
    );
    trunk.position.y = trunkH / 2;
    trunk.castShadow = true;
    t.add(trunk);

    if (type === 'pine') {
      for (let i = 0; i < 2; i++) {
        const cone = new THREE.Mesh(
          new THREE.ConeGeometry(0.5 - i * 0.12, 0.85, 10),
          toonMat(i === 0 ? 0x4b7d31 : 0x5c913b)
        );
        cone.position.y = 0.72 + i * 0.45;
        cone.castShadow = true;
        addHullOutline(cone, 0.025, PALETTE.ink);
        t.add(cone);
      }
    } else if (type === 'poplar') {
      // Peuplier élancé typique du visuel Areva
      const crown = new THREE.Mesh(
        new THREE.SphereGeometry(0.32, 10, 10),
        toonMat(0x6d9e38)
      );
      crown.scale.set(0.7, 2.2, 0.7);
      crown.position.y = 1.15;
      crown.castShadow = true;
      addHullOutline(crown, 0.022, PALETTE.ink);
      t.add(crown);
    } else {
      const crown = new THREE.Mesh(
        new THREE.DodecahedronGeometry(0.48, 1),
        toonMat(0x5b8e36)
      );
      crown.position.y = 0.88;
      crown.castShadow = true;
      addHullOutline(crown, 0.025, PALETTE.ink);
      t.add(crown);
    }
    return t;
  }

  const treeSpecs = [
    ['pine', -9.4, -7.8, 1.15],
    ['oak', -8.0, -8.8, 1.05],
    ['poplar', -6.8, -7.2, 1.1],
    ['pine', -10.5, -5.8, 1.0],
    ['oak', -8.8, -5.2, 0.95],
    ['poplar', -5.4, -8.5, 1.0],
    ['pine', -7.2, -9.8, 0.9],
    ['oak', -4.2, -6.2, 0.9],
    // Quelques arbres de cadre à l'est et près de la maison (exactement comme Areva)
    ['poplar', 9.2, 0.8, 1.05],
    ['poplar', 10.1, 1.5, 0.92],
    ['oak', 10.8, 3.2, 1.0],
    ['pine', -2.6, 2.5, 0.85],
    ['poplar', 0.2, -3.2, 0.9],
  ];
  for (const [type, x, z, sc] of treeSpecs) {
    forestGroup.add(createTree(type, x, z, sc));
  }

  // Rochers de grès de Fontainebleau
  const boulders = [
    [-7.6, -5.9, 0.55],
    [-6.9, -5.4, 0.38],
    [-5.8, -6.5, 0.45],
  ];
  for (const [bx, bz, r] of boulders) {
    const rock = new THREE.Mesh(
      new THREE.DodecahedronGeometry(r, 0),
      toonMat(PALETTE.stone)
    );
    rock.scale.set(1.2, 0.72, 1.0);
    rock.position.set(bx, 0.14 + r * 0.3, bz);
    rock.castShadow = true;
    rock.receiveShadow = true;
    addInkEdges(rock, 24);
    forestGroup.add(rock);
  }

  // Station Météo & Totem Qualité de l'Air + Balise Vigilance 77
  const station = new THREE.Group();
  station.position.set(-4.3, 0.14, -4.4);
  forestGroup.add(station);

  const stPad = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.08, 1.4), toonMat(PALETTE.stone));
  stPad.position.y = 0.04;
  stPad.receiveShadow = true;
  addInkEdges(stPad, 24);
  station.add(stPad);

  const airTotem = new THREE.Mesh(
    new THREE.CylinderGeometry(0.18, 0.22, 1.25, 14),
    toonMat(PALETTE.cream)
  );
  airTotem.position.set(-0.28, 0.68, 0.1);
  airTotem.castShadow = true;
  addHullOutline(airTotem, 0.02, PALETTE.ink);
  station.add(airTotem);

  const airOrbMat = new THREE.MeshBasicMaterial({ color: PALETTE.okGreen });
  const airOrb = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 10), airOrbMat);
  airOrb.position.set(-0.28, 1.45, 0.1);
  addHullOutline(airOrb, 0.02, PALETTE.ink);
  station.add(airOrb);

  // Mât vigilance météo 77
  const alertMast = new THREE.Mesh(
    new THREE.CylinderGeometry(0.05, 0.06, 1.65, 10),
    toonMat(PALETTE.darkSteel)
  );
  alertMast.position.set(0.32, 0.85, -0.15);
  alertMast.castShadow = true;
  station.add(alertMast);

  const alertBeaconMat = new THREE.MeshBasicMaterial({ color: PALETTE.okGreen });
  const alertBeacon = new THREE.Mesh(new THREE.OctahedronGeometry(0.22, 0), alertBeaconMat);
  alertBeacon.position.set(0.32, 1.78, -0.15);
  addInkEdges(alertBeacon, 15);
  station.add(alertBeacon);

  const weatherAnchor = new THREE.Object3D();
  weatherAnchor.position.set(-7.2, 2.7, -6.8);
  forestGroup.add(weatherAnchor);
  tagInteractive(forestGroup, { landmarkId: 'weather' });

  // ============================================================================
  // 2. CIEL 3D DYNAMIQUE (Soleil/Lune, Nuages, Pluie, Neige, Éclairs)
  // ============================================================================
  const sunDisc = new THREE.Mesh(
    new THREE.SphereGeometry(0.85, 18, 14),
    new THREE.MeshBasicMaterial({ color: 0xffdf6b })
  );
  sunDisc.position.set(-9, 10.5, -10);
  addHullOutline(sunDisc, 0.04, 0xf2a72b);
  skyGroup.add(sunDisc);

  const moonDisc = new THREE.Mesh(
    new THREE.SphereGeometry(0.68, 16, 12),
    new THREE.MeshBasicMaterial({ color: 0xdfeeff })
  );
  moonDisc.position.set(8, 10.2, -10);
  addHullOutline(moonDisc, 0.03, 0x89add4);
  moonDisc.visible = false;
  skyGroup.add(moonDisc);

  // 7 nuages cel-shaded (affichés proportionnellement à cloud %)
  const clouds = [];
  function createCloud() {
    const c = new THREE.Group();
    const mat = toonMat(0xffffff);
    const puffs = [
      [0, 0, 0, 0.56],
      [-0.48, -0.06, 0.08, 0.42],
      [0.48, -0.05, -0.06, 0.44],
      [0.12, 0.2, 0.08, 0.4],
    ];
    for (const [px, py, pz, r] of puffs) {
      const m = new THREE.Mesh(new THREE.SphereGeometry(r, 14, 12), mat);
      m.position.set(px, py, pz);
      m.castShadow = true;
      c.add(m);
    }
    return { group: c, mat };
  }

  for (let i = 0; i < 7; i++) {
    const cl = createCloud();
    cl.group.position.set(-10 + i * 3.4, 7.6 + (i % 3) * 0.65, -7.5 + (i % 4) * 3.8);
    cl.group.userData = {
      baseX: cl.group.position.x,
      baseZ: cl.group.position.z,
      speedScale: 0.75 + (i % 3) * 0.25,
    };
    skyGroup.add(cl.group);
    clouds.push(cl);
  }

  // Pluie 3D (InstancedMesh ou groupe de fins traits inclinés)
  const rainCount = 90;
  const rainDrops = [];
  const dropGeo = new THREE.BoxGeometry(0.035, 0.45, 0.035);
  const dropMat = new THREE.MeshBasicMaterial({
    color: 0x9ce1ff,
    transparent: true,
    opacity: 0.72,
  });
  const rainGroup = new THREE.Group();
  for (let i = 0; i < rainCount; i++) {
    const d = new THREE.Mesh(dropGeo, dropMat);
    d.position.set(
      (Math.random() - 0.5) * 24,
      0.5 + Math.random() * 8.5,
      (Math.random() - 0.5) * 24
    );
    rainGroup.add(d);
    rainDrops.push(d);
  }
  rainGroup.visible = false;
  skyGroup.add(rainGroup);

  // Neige 3D
  const snowCount = 75;
  const snowFlakes = [];
  const flakeGeo = new THREE.SphereGeometry(0.075, 6, 6);
  const flakeMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const snowGroup = new THREE.Group();
  for (let i = 0; i < snowCount; i++) {
    const f = new THREE.Mesh(flakeGeo, flakeMat);
    f.position.set(
      (Math.random() - 0.5) * 24,
      0.5 + Math.random() * 8.5,
      (Math.random() - 0.5) * 24
    );
    f.userData.phase = Math.random() * Math.PI * 2;
    snowGroup.add(f);
    snowFlakes.push(f);
  }
  snowGroup.visible = false;
  skyGroup.add(snowGroup);

  // Éclairs stylisés (pour thunderstorm)
  const boltPts = [
    new THREE.Vector3(0, 7.6, 0),
    new THREE.Vector3(-0.4, 5.4, 0.2),
    new THREE.Vector3(0.3, 4.9, -0.1),
    new THREE.Vector3(-0.35, 2.2, 0.15),
  ];
  const boltGeo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(boltPts), 12, 0.09, 6, false);
  const boltMat = new THREE.MeshBasicMaterial({ color: 0xffe45e });
  const lightningBolt = new THREE.Mesh(boltGeo, boltMat);
  lightningBolt.position.set(-2.5, 0, -2.5);
  lightningBolt.visible = false;
  skyGroup.add(lightningBolt);

  let state = {
    weatherCode: 'sunny',
    cloudPct: 20,
    windSpeed: 5,
    windBearing: 300,
    isNight: false,
    airIndex: 28,
    weatherAlert: 'verte',
  };
  let lightningFlash = 0;
  let nextBoltAt = 2.5;

  function applyModel(model) {
    state.weatherCode = model.weatherCode || 'sunny';
    state.cloudPct = model.cloud ?? (state.weatherCode === 'sunny' ? 15 : 70);
    state.windSpeed = model.wind ?? 4;
    state.windBearing = model.windBearing ?? 300;
    state.isNight = Boolean(model.isNight);
    state.airIndex = model.airIndex ?? 30;
    state.weatherAlert = model.weatherAlert || 'verte';

    // Soleil / Lune
    sunDisc.visible = !state.isNight && state.weatherCode !== 'thunderstorm';
    moonDisc.visible = state.isNight;

    // Nombre et teinte des nuages
    const visibleCount = Math.max(
      state.weatherCode === 'sunny' || state.weatherCode === 'clear-night' ? 1 : 2,
      Math.round((state.cloudPct / 100) * clouds.length)
    );
    const stormColor =
      state.weatherCode === 'thunderstorm'
        ? 0x6c7a89
        : state.weatherCode === 'rainy' || state.weatherCode === 'pouring'
          ? 0xb6c7d1
          : 0xffffff;
    clouds.forEach((c, idx) => {
      c.group.visible = idx < visibleCount;
      c.mat.color.setHex(stormColor);
    });

    rainGroup.visible = ['rainy', 'pouring', 'thunderstorm', 'snowy-rainy'].includes(
      state.weatherCode
    );
    snowGroup.visible = ['snowy', 'snowy-rainy'].includes(state.weatherCode);

    // Qualité de l'air
    if (state.airIndex <= 50) airOrbMat.color.setHex(PALETTE.okGreen);
    else if (state.airIndex <= 100) airOrbMat.color.setHex(PALETTE.warnAmber);
    else airOrbMat.color.setHex(PALETTE.alertRed);

    // Vigilance 77
    const alertHex =
      state.weatherAlert === 'rouge'
        ? PALETTE.alertRed
        : state.weatherAlert === 'orange'
          ? 0xf07a22
          : state.weatherAlert === 'jaune'
            ? PALETTE.warnAmber
            : PALETTE.okGreen;
    alertBeaconMat.color.setHex(alertHex);
  }

  function update(elapsed, dt) {
    // Dérive des nuages selon vent
    const rad = ((state.windBearing - 180) * Math.PI) / 180;
    const vx = Math.sin(rad) * (0.25 + state.windSpeed * 0.08);
    const vz = Math.cos(rad) * (0.25 + state.windSpeed * 0.08);
    for (const c of clouds) {
      if (!c.group.visible) continue;
      c.group.position.x += vx * c.group.userData.speedScale * dt;
      c.group.position.z += vz * c.group.userData.speedScale * dt;
      if (c.group.position.x > 13) c.group.position.x = -13;
      if (c.group.position.x < -13) c.group.position.x = 13;
      if (c.group.position.z > 13) c.group.position.z = -13;
      if (c.group.position.z < -13) c.group.position.z = 13;
    }

    // Pluie
    if (rainGroup.visible) {
      rainGroup.rotation.z = Math.min(0.28, state.windSpeed * 0.018);
      for (const d of rainDrops) {
        d.position.y -= 13 * dt;
        if (d.position.y < 0.2) d.position.y = 8.8;
      }
    }

    // Neige
    if (snowGroup.visible) {
      for (const f of snowFlakes) {
        f.position.y -= 2.1 * dt;
        f.position.x += Math.sin(elapsed * 1.8 + f.userData.phase) * 0.6 * dt;
        if (f.position.y < 0.2) f.position.y = 8.8;
      }
    }

    // Éclairs d'orage
    if (state.weatherCode === 'thunderstorm') {
      if (elapsed > nextBoltAt) {
        lightningFlash = 1.0;
        nextBoltAt = elapsed + 2.8 + Math.random() * 4.2;
        lightningBolt.position.set((Math.random() - 0.5) * 14, 0, (Math.random() - 0.5) * 12);
      }
      lightningFlash = Math.max(0, lightningFlash - dt * 3.8);
      lightningBolt.visible = lightningFlash > 0.35;
    } else {
      lightningFlash = 0;
      lightningBolt.visible = false;
    }

    // Rotation douce de la balise vigilance
    alertBeacon.rotation.y = elapsed * 1.2;

    return { lightningFlash };
  }

  return {
    group,
    anchors: { weather: weatherAnchor },
    applyModel,
    update,
  };
}
