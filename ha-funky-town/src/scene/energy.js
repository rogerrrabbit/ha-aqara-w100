import * as THREE from 'three';
import { PALETTE, toonMat, addInkEdges, addHullOutline, tagInteractive } from './palette.js';

/**
 * Construit le pôle Énergie & Réseau (hommage direct à la pub Areva 2005) :
 * - Centrale nucléaire + 2 tours aéroréfrigérantes hyperboliques + 4 moutons + unité fossile (landmark 'mix')
 * - 4 éoliennes offshore dans la baie avec pointes bleu/rouge et reflets sur l'eau (landmark 'wind')
 * - 2 pylônes treillis, poste de transformation et borne Linky avec flux animé (landmark 'energy')
 */
export function buildEnergySystems() {
  const group = new THREE.Group();

  const mixGroup = new THREE.Group();
  const windGroup = new THREE.Group();
  const gridGroup = new THREE.Group();
  group.add(mixGroup, windGroup, gridGroup);

  // ============================================================================
  // 1. CENTRALE NUCLÉAIRE & UNITÉ FOSSILE ('mix') — Presqu'île gauche
  // ============================================================================
  const plantOrigin = new THREE.Vector3(-6.4, 0.14, 1.4);
  const plant = new THREE.Group();
  plant.position.copy(plantOrigin);
  mixGroup.add(plant);

  // Dalle béton de la centrale
  const pad = new THREE.Mesh(
    new THREE.BoxGeometry(5.6, 0.08, 4.8),
    toonMat(PALETTE.stone)
  );
  pad.position.set(0, 0.04, 0);
  pad.receiveShadow = true;
  addInkEdges(pad, 30);
  plant.add(pad);

  // Profil hyperbolique des tours aéroréfrigérantes (LatheGeometry)
  function createCoolingTower(scale = 1) {
    const towerGroup = new THREE.Group();
    const pts = [];
    const h = 3.1 * scale;
    const steps = 16;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const y = t * h;
      // Rétrécissement au col (t ~ 0.72), puis léger évasement en haut
      const r =
        (1.05 * Math.pow(1 - t * 0.75, 1.35) + 0.44 + 0.14 * Math.pow(Math.max(0, t - 0.72) / 0.28, 1.8)) *
        scale;
      pts.push(new THREE.Vector2(r, y));
    }
    // Lèvre intérieure en haut pour un rebord épais propre
    const topR = pts[pts.length - 1].x;
    pts.push(new THREE.Vector2(topR - 0.08 * scale, h));
    pts.push(new THREE.Vector2(topR - 0.12 * scale, h - 0.45 * scale));

    const latheGeo = new THREE.LatheGeometry(pts, 28);
    const towerMat = toonMat(PALETTE.cream);
    const towerMesh = new THREE.Mesh(latheGeo, towerMat);
    towerMesh.castShadow = true;
    towerMesh.receiveShadow = true;
    addHullOutline(towerMesh, 0.042 * scale, PALETTE.ink);
    towerGroup.add(towerMesh);

    // Intérieur sombre du sommet
    const core = new THREE.Mesh(
      new THREE.CylinderGeometry(topR - 0.11 * scale, topR * 0.7, 0.25 * scale, 20),
      new THREE.MeshBasicMaterial({ color: 0x3b4439 })
    );
    core.position.y = h - 0.24 * scale;
    towerGroup.add(core);

    // Colonnade d'entrée d'air en base
    const baseRing = new THREE.Mesh(
      new THREE.CylinderGeometry(1.12 * scale, 1.18 * scale, 0.22 * scale, 22),
      toonMat(PALETTE.darkSteel)
    );
    baseRing.position.y = 0.11 * scale;
    baseRing.castShadow = true;
    towerGroup.add(baseRing);

    return towerGroup;
  }

  const tower1 = createCoolingTower(1.05);
  tower1.position.set(-1.15, 0.08, -0.75);
  plant.add(tower1);

  const tower2 = createCoolingTower(0.92);
  tower2.position.set(0.95, 0.08, -1.15);
  plant.add(tower2);

  // Dôme réacteur cylindrique
  const reactorBody = new THREE.Mesh(
    new THREE.CylinderGeometry(0.78, 0.8, 1.15, 22),
    toonMat(PALETTE.cream)
  );
  reactorBody.position.set(-0.2, 0.65, 1.1);
  reactorBody.castShadow = true;
  reactorBody.receiveShadow = true;
  addHullOutline(reactorBody, 0.036, PALETTE.ink);
  plant.add(reactorBody);

  const reactorDome = new THREE.Mesh(
    new THREE.SphereGeometry(0.78, 22, 14, 0, Math.PI * 2, 0, Math.PI / 2),
    toonMat(PALETTE.cream)
  );
  reactorDome.position.set(-0.2, 1.22, 1.1);
  reactorDome.castShadow = true;
  addHullOutline(reactorDome, 0.036, PALETTE.ink);
  plant.add(reactorDome);

  // Bâtiments salle des machines
  const turbineHall = new THREE.Mesh(
    new THREE.BoxGeometry(1.45, 0.65, 1.1),
    toonMat(PALETTE.stone)
  );
  turbineHall.position.set(1.25, 0.4, 0.9);
  turbineHall.castShadow = true;
  turbineHall.receiveShadow = true;
  addInkEdges(turbineHall, 24);
  plant.add(turbineHall);

  const auxBuilding = new THREE.Mesh(
    new THREE.BoxGeometry(0.75, 0.48, 0.72),
    toonMat(PALETTE.cream)
  );
  auxBuilding.position.set(-1.6, 0.32, 1.15);
  auxBuilding.castShadow = true;
  addInkEdges(auxBuilding, 24);
  plant.add(auxBuilding);

  // Petite centrale thermique/fossile annexe (cheminées actives selon fossilPct)
  const fossilHall = new THREE.Mesh(
    new THREE.BoxGeometry(1.1, 0.5, 0.9),
    toonMat(PALETTE.concrete)
  );
  fossilHall.position.set(1.85, 0.33, -0.1);
  fossilHall.castShadow = true;
  addInkEdges(fossilHall, 24);
  plant.add(fossilHall);

  const chimneyPositions = [
    new THREE.Vector3(1.65, 0.58, -0.25),
    new THREE.Vector3(2.05, 0.58, 0.05),
  ];
  for (const cp of chimneyPositions) {
    const stack = new THREE.Mesh(
      new THREE.CylinderGeometry(0.11, 0.15, 1.1, 14),
      toonMat(PALETTE.cream)
    );
    stack.position.set(cp.x, cp.y + 0.55, cp.z);
    stack.castShadow = true;
    addHullOutline(stack, 0.02, PALETTE.ink);
    plant.add(stack);

    const band = new THREE.Mesh(
      new THREE.CylinderGeometry(0.118, 0.122, 0.22, 14),
      toonMat(PALETTE.terracotta)
    );
    band.position.set(cp.x, cp.y + 0.92, cp.z);
    plant.add(band);
  }

  // Panaches de vapeur blanche (tours aéroréfrigérantes)
  const steamPuffs = [];
  const puffGeo = new THREE.SphereGeometry(0.32, 10, 8);
  const steamSources = [
    new THREE.Vector3(plantOrigin.x - 1.15, 3.45, plantOrigin.z - 0.75),
    new THREE.Vector3(plantOrigin.x + 0.95, 3.05, plantOrigin.z - 1.15),
  ];
  for (let s = 0; s < steamSources.length; s++) {
    for (let i = 0; i < 6; i++) {
      const mat = new THREE.MeshToonMaterial({
        color: 0xffffff,
        gradientMap: toonMat(0xffffff).gradientMap,
        transparent: true,
        opacity: 0.78,
      });
      const m = new THREE.Mesh(puffGeo, mat);
      m.userData = {
        origin: steamSources[s],
        phase: i / 6 + s * 0.27,
      };
      mixGroup.add(m);
      steamPuffs.push(m);
    }
  }

  // Panaches fumée fossile (visibilité / densité pilotée par fossilPct)
  const fossilPuffs = [];
  for (let s = 0; s < chimneyPositions.length; s++) {
    const worldSrc = chimneyPositions[s].clone().add(plantOrigin).add(new THREE.Vector3(0, 1.15, 0));
    for (let i = 0; i < 5; i++) {
      const mat = new THREE.MeshToonMaterial({
        color: 0x7e796d,
        gradientMap: toonMat(0x7e796d).gradientMap,
        transparent: true,
        opacity: 0.0,
      });
      const m = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 6), mat);
      m.userData = { origin: worldSrc, phase: i / 5 + s * 0.35 };
      mixGroup.add(m);
      fossilPuffs.push(m);
    }
  }

  // 4 moutons blancs broutant près des tours (clin d'œil exact à l'illustration Areva !)
  const sheepList = [];
  const sheepCoords = [
    [-7.3, -2.2],
    [-6.1, -2.5],
    [-5.0, -2.1],
    [-4.3, -2.7],
  ];
  for (let i = 0; i < sheepCoords.length; i++) {
    const [sx, sz] = sheepCoords[i];
    const sheep = new THREE.Group();
    const wool = new THREE.Mesh(
      new THREE.SphereGeometry(0.18, 10, 8),
      toonMat(0xfaf8f2)
    );
    wool.scale.set(1.35, 0.9, 0.95);
    wool.position.y = 0.2;
    wool.castShadow = true;
    addHullOutline(wool, 0.018, PALETTE.ink);
    sheep.add(wool);

    const head = new THREE.Mesh(
      new THREE.SphereGeometry(0.09, 8, 6),
      toonMat(0x2f352e)
    );
    head.position.set(0.22, 0.22, 0);
    sheep.add(head);

    sheep.position.set(sx, 0.14, sz);
    sheep.rotation.y = (i * 1.4) % (Math.PI * 2);
    sheep.userData.phase = i * 1.3;
    sheep.userData.head = head;
    mixGroup.add(sheep);
    sheepList.push(sheep);
  }

  const mixAnchor = new THREE.Object3D();
  mixAnchor.position.set(plantOrigin.x - 0.5, 4.1, plantOrigin.z - 0.5);
  mixGroup.add(mixAnchor);
  tagInteractive(mixGroup, { landmarkId: 'mix' });

  // ============================================================================
  // 2. PARC ÉOLIEN OFFSHORE ('wind') — Baie nord-est
  // ============================================================================
  const turbineCoords = [
    [-1.8, -10.8],
    [1.8, -9.8],
    [5.4, -8.8],
    [9.0, -7.8],
  ];
  const turbines = [];
  const tipGeo = new THREE.BoxGeometry(0.12, 0.38, 0.05);

  for (let i = 0; i < turbineCoords.length; i++) {
    const [tx, tz] = turbineCoords[i];
    const tRoot = new THREE.Group();
    tRoot.position.set(tx, -0.02, tz);
    windGroup.add(tRoot);

    // Socle marin
    const base = new THREE.Mesh(
      new THREE.CylinderGeometry(0.22, 0.28, 0.3, 14),
      toonMat(PALETTE.stone)
    );
    base.position.y = 0.12;
    addHullOutline(base, 0.022, PALETTE.ink);
    tRoot.add(base);

    // Mât blanc effilé
    const mast = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.16, 4.1, 16),
      toonMat(0xf5f2e8)
    );
    mast.position.y = 2.15;
    mast.castShadow = true;
    addHullOutline(mast, 0.024, PALETTE.ink);
    tRoot.add(mast);

    // Nacelle orientable selon le vent
    const yawGroup = new THREE.Group();
    yawGroup.position.y = 4.22;
    tRoot.add(yawGroup);

    const nacelle = new THREE.Mesh(
      new THREE.BoxGeometry(0.24, 0.24, 0.58),
      toonMat(0xf5f2e8)
    );
    nacelle.position.z = -0.05;
    nacelle.castShadow = true;
    addInkEdges(nacelle, 24);
    yawGroup.add(nacelle);

    // Rotor 3 pales (avec pointes rayées rouge/bleu Areva !)
    const rotor = new THREE.Group();
    rotor.position.set(0, 0, 0.26);
    yawGroup.add(rotor);

    const nose = new THREE.Mesh(
      new THREE.ConeGeometry(0.12, 0.3, 14),
      toonMat(0xf5f2e8)
    );
    nose.rotation.x = Math.PI / 2;
    nose.position.z = 0.12;
    addHullOutline(nose, 0.018, PALETTE.ink);
    rotor.add(nose);

    for (let b = 0; b < 3; b++) {
      const bladeWrap = new THREE.Group();
      bladeWrap.rotation.z = (b * Math.PI * 2) / 3;

      const blade = new THREE.Mesh(
        new THREE.BoxGeometry(0.11, 1.45, 0.045),
        toonMat(0xf7f5ee)
      );
      blade.position.y = 0.78;
      blade.castShadow = true;
      addInkEdges(blade, 28, PALETTE.ink, 0.65);
      bladeWrap.add(blade);

      // Bout tricolore/rouge-bleu fidèle à l'image Areva 2005
      const tipRed = new THREE.Mesh(tipGeo, toonMat(PALETTE.turbineRed));
      tipRed.position.y = 1.62;
      bladeWrap.add(tipRed);

      const tipBlue = new THREE.Mesh(
        new THREE.BoxGeometry(0.12, 0.22, 0.052),
        toonMat(PALETTE.turbineBlue)
      );
      tipBlue.position.y = 1.38;
      bladeWrap.add(tipBlue);

      rotor.add(bladeWrap);
    }

    // Reflet vertical pâle sur l'eau de la baie (signature visuelle Areva !)
    const reflectMat = new THREE.MeshBasicMaterial({
      color: PALETTE.waterReflect,
      transparent: true,
      opacity: 0.42,
    });
    const reflection = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.02, 2.5), reflectMat);
    reflection.position.set(0, 0.025, 1.3);
    reflection.userData.phase = i * 0.9;
    tRoot.add(reflection);

    turbines.push({
      yawGroup,
      rotor,
      reflection,
      phase: i * 1.1,
    });
  }

  const windAnchor = new THREE.Object3D();
  windAnchor.position.set(3.8, 5.2, -9.2);
  windGroup.add(windAnchor);
  tagInteractive(windGroup, { landmarkId: 'wind' });

  // ============================================================================
  // 3. RÉSEAU HAUTE TENSION & POSTE LINKY ('energy')
  // ============================================================================
  function createPylon(x, z, rotY = 0) {
    const pylon = new THREE.Group();
    pylon.position.set(x, 0.14, z);
    pylon.rotation.y = rotY;

    const steelMat = toonMat(PALETTE.darkSteel);
    const body = new THREE.Mesh(
      new THREE.CylinderGeometry(0.12, 0.42, 2.7, 4),
      steelMat
    );
    body.position.y = 1.35;
    body.rotation.y = Math.PI / 4;
    body.castShadow = true;
    addInkEdges(body, 15, PALETTE.ink, 0.85);
    pylon.add(body);

    for (const armY of [1.95, 2.45]) {
      const w = armY > 2.2 ? 1.35 : 1.75;
      const arm = new THREE.Mesh(new THREE.BoxGeometry(w, 0.08, 0.12), steelMat);
      arm.position.y = armY;
      arm.castShadow = true;
      addInkEdges(arm, 25);
      pylon.add(arm);
    }
    return pylon;
  }

  const pylon1 = createPylon(-3.6, 8.6, 0.25);
  const pylon2 = createPylon(2.6, 9.8, -0.2);
  gridGroup.add(pylon1, pylon2);

  // Poste de transformation Areva (vert & crème comme les repères ③ du visuel)
  const substation = new THREE.Group();
  substation.position.set(-1.3, 0.14, 5.6);
  gridGroup.add(substation);

  const subPad = new THREE.Mesh(
    new THREE.BoxGeometry(2.2, 0.08, 1.8),
    toonMat(PALETTE.stone)
  );
  subPad.position.y = 0.04;
  subPad.receiveShadow = true;
  addInkEdges(subPad, 25);
  substation.add(subPad);

  const subCabinet = new THREE.Mesh(
    new THREE.BoxGeometry(1.15, 0.85, 0.85),
    toonMat(PALETTE.cream)
  );
  subCabinet.position.set(-0.25, 0.48, -0.15);
  subCabinet.castShadow = true;
  subCabinet.receiveShadow = true;
  addInkEdges(subCabinet, 24);
  substation.add(subCabinet);

  const subRoof = new THREE.Mesh(
    new THREE.BoxGeometry(1.26, 0.14, 0.96),
    toonMat(PALETTE.okGreen)
  );
  subRoof.position.set(-0.25, 0.96, -0.15);
  subRoof.castShadow = true;
  addInkEdges(subRoof, 24);
  substation.add(subRoof);

  // Compteur / Colonne-jauge Linky 3D devant la maison
  const linkyBox = new THREE.Mesh(
    new THREE.BoxGeometry(0.58, 1.05, 0.5),
    toonMat(0x9bc944)
  );
  linkyBox.position.set(0.58, 0.58, 0.22);
  linkyBox.castShadow = true;
  addInkEdges(linkyBox, 22);
  substation.add(linkyBox);

  // Colonne jauge verticale animée (charge vs limite)
  const gaugeTrack = new THREE.Mesh(
    new THREE.BoxGeometry(0.18, 0.85, 0.08),
    toonMat(0x283324)
  );
  gaugeTrack.position.set(0.58, 0.62, 0.49);
  substation.add(gaugeTrack);

  const gaugeFillMat = new THREE.MeshBasicMaterial({ color: PALETTE.electricCyan });
  const gaugeFill = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.8, 0.09), gaugeFillMat);
  gaugeFill.position.set(0.58, 0.22, 0.5);
  substation.add(gaugeFill);

  // Câbles aériens & souterrains reliant Centrale -> Éoliennes -> Pylônes -> Poste -> Maison
  const linePaths = [
    new THREE.CatmullRomCurve3([
      new THREE.Vector3(plantOrigin.x + 1.25, 0.9, plantOrigin.z + 0.9),
      new THREE.Vector3(-4.5, 1.4, 4.8),
      new THREE.Vector3(-3.6, 2.4, 8.6),
    ]),
    new THREE.CatmullRomCurve3([
      new THREE.Vector3(-3.6, 2.4, 8.6),
      new THREE.Vector3(-0.5, 1.65, 9.2),
      new THREE.Vector3(2.6, 2.4, 9.8),
    ]),
    new THREE.CatmullRomCurve3([
      new THREE.Vector3(-3.6, 2.4, 8.6),
      new THREE.Vector3(-2.4, 1.45, 7.0),
      new THREE.Vector3(-1.3, 1.05, 5.6),
    ]),
    new THREE.CatmullRomCurve3([
      new THREE.Vector3(-1.3, 0.65, 5.6),
      new THREE.Vector3(0.4, 0.4, 4.6),
      new THREE.Vector3(1.8, 0.45, 3.8),
    ]),
    new THREE.CatmullRomCurve3([
      new THREE.Vector3(1.8, 0.08, -9.8),
      new THREE.Vector3(0.4, 0.22, -4.4),
      new THREE.Vector3(-0.6, 0.35, 1.5),
      new THREE.Vector3(-1.3, 0.85, 5.6),
    ]),
  ];

  const cableMat = new THREE.MeshBasicMaterial({ color: PALETTE.ink });
  for (const curve of linePaths) {
    const cableGeo = new THREE.TubeGeometry(curve, 24, 0.025, 5, false);
    const cableMesh = new THREE.Mesh(cableGeo, cableMat);
    gridGroup.add(cableMesh);
  }

  // Impulsions lumineuses circulant sur le réseau vers La Domaniale
  const pulseGeo = new THREE.SphereGeometry(0.085, 8, 8);
  const pulseMat = new THREE.MeshBasicMaterial({ color: PALETTE.electricCyan });
  const pulses = [];
  const activeCurves = [linePaths[0], linePaths[2], linePaths[3], linePaths[4]];
  for (let c = 0; c < activeCurves.length; c++) {
    for (let k = 0; k < 3; k++) {
      const m = new THREE.Mesh(pulseGeo, pulseMat);
      m.userData = { curve: activeCurves[c], offset: k / 3 };
      gridGroup.add(m);
      pulses.push(m);
    }
  }

  const energyAnchor = new THREE.Object3D();
  energyAnchor.position.set(-2.0, 2.1, 7.2);
  gridGroup.add(energyAnchor);
  tagInteractive(gridGroup, { landmarkId: 'energy' });

  // État courant appliqué au ticker d'animation
  let state = {
    windSpeed: 5.5,
    windBearing: 315,
    linkyW: 1600,
    limitW: 4500,
    fossilPct: 8,
    carbon: 40,
  };

  function applyModel(model) {
    state.windSpeed = model.wind ?? 4.5;
    state.windBearing = model.windBearing ?? 300;
    state.linkyW = model.linkyNowW ?? model.heatingW ?? 600;
    state.limitW = model.powerLimitW ?? (model.linkyPrefKva ? model.linkyPrefKva * 1000 : 4500);
    state.fossilPct = model.fossilPct ?? 10;
    state.carbon = model.carbon ?? 45;

    // Couleur de la jauge Linky et des impulsions électriques
    const ratio = state.limitW > 0 ? Math.min(1, state.linkyW / state.limitW) : 0.3;
    const clampedH = Math.max(0.08, ratio);
    gaugeFill.scale.y = clampedH;
    gaugeFill.position.y = 0.22 + clampedH * 0.4;

    if (ratio >= 0.85) {
      gaugeFillMat.color.setHex(PALETTE.alertRed);
    } else if (ratio >= 0.6) {
      gaugeFillMat.color.setHex(PALETTE.warnAmber);
    } else {
      gaugeFillMat.color.setHex(PALETTE.electricCyan);
    }

    if (state.carbon > 120) {
      pulseMat.color.setHex(PALETTE.warnAmber);
    } else {
      pulseMat.color.setHex(PALETTE.electricCyan);
    }
  }

  function update(elapsed, dt) {
    // Rotation des éoliennes selon vitesse du vent + orientation nacelle
    const targetYaw = ((state.windBearing - 180) * Math.PI) / 180;
    const rotSpeed = 0.35 + Math.min(4.2, state.windSpeed * 0.28);
    for (const t of turbines) {
      t.yawGroup.rotation.y += (targetYaw - t.yawGroup.rotation.y) * Math.min(1, dt * 2.5);
      t.rotor.rotation.z -= rotSpeed * dt;
      t.reflection.scale.x = 0.9 + Math.sin(elapsed * 2.2 + t.phase) * 0.14;
    }

    // Vapeur nucléaire douce
    for (const p of steamPuffs) {
      const t = (elapsed * 0.22 + p.userData.phase) % 1;
      const o = p.userData.origin;
      p.position.set(
        o.x + Math.sin(elapsed * 0.7 + p.userData.phase * 6) * 0.18 + t * 0.6,
        o.y + t * 2.1,
        o.z - t * 0.25
      );
      const sc = 0.55 + t * 1.15;
      p.scale.set(sc, sc * 0.85, sc);
      p.material.opacity = Math.sin(t * Math.PI) * 0.72;
    }

    // Fumée fossile modulée par fossilPct
    const fossilAlpha = Math.min(0.85, Math.max(0, state.fossilPct / 45));
    for (const f of fossilPuffs) {
      const t = (elapsed * 0.3 + f.userData.phase) % 1;
      const o = f.userData.origin;
      f.position.set(o.x + t * 0.7, o.y + t * 1.45, o.z - t * 0.2);
      const sc = 0.45 + t * 0.9;
      f.scale.setScalar(sc);
      f.material.opacity = Math.sin(t * Math.PI) * fossilAlpha;
      f.visible = fossilAlpha > 0.04;
    }

    // Moutons qui broutent doucement
    for (const s of sheepList) {
      const nod = Math.sin(elapsed * 1.8 + s.userData.phase);
      s.userData.head.position.y = 0.2 + nod * 0.035;
    }

    // Impulsions électriques proportionnelles à linkyNowW
    const flowSpeed = 0.18 + Math.min(0.95, state.linkyW / 3800);
    for (const pulse of pulses) {
      const t = (elapsed * flowSpeed + pulse.userData.offset) % 1;
      pulse.userData.curve.getPoint(t, pulse.position);
    }
  }

  return {
    group,
    anchors: {
      mix: mixAnchor,
      wind: windAnchor,
      energy: energyAnchor,
    },
    applyModel,
    update,
  };
}
