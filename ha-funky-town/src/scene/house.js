import * as THREE from 'three';
import { PALETTE, toonMat, addInkEdges, addHullOutline, tagInteractive } from './palette.js';

/**
 * La Domaniale — Héroïne centrale du diorama (vue en coupe 3 pièces + toit amovible).
 * Affiche :
 * - Salon, Cuisine, Chambre cliquables individuellement
 * - Température / confort par couleur subtile du sol
 * - Radiateurs Legrand lumineux + vagues de chaleur
 * - Fenêtres battantes qui s'ouvrent physiquement + rubans d'air frais
 * - Chaîne Denon CEOL avec notes de musique 3D ♪
 * - Personnes présentes/absentes, lumière intérieure nocturne, parapluie sur le porche
 */
export function buildHouse() {
  const group = new THREE.Group();
  const origin = new THREE.Vector3(3.3, 0.14, 2.6);
  group.position.copy(origin);

  const W = 6.4;
  const D = 4.6;
  const wallH = 1.68;
  const wallT = 0.14;

  // Socle pierre & terrasse d'entrée
  const foundation = new THREE.Mesh(
    new THREE.BoxGeometry(W + 0.5, 0.18, D + 0.6),
    toonMat(PALETTE.stone)
  );
  foundation.position.y = 0.09;
  foundation.receiveShadow = true;
  foundation.castShadow = true;
  addInkEdges(foundation, 26);
  group.add(foundation);

  // Perron devant le Salon
  const porch = new THREE.Mesh(
    new THREE.BoxGeometry(1.5, 0.14, 0.9),
    toonMat(PALETTE.cream)
  );
  porch.position.set(-1.1, 0.14, D / 2 + 0.35);
  porch.receiveShadow = true;
  addInkEdges(porch, 24);
  group.add(porch);

  // ============================================================================
  // DÉFINITION DES 3 PIÈCES (Salon gauche, Cuisine haut-droite, Chambre bas-droite)
  // ============================================================================
  const rooms = {};

  function createFloorZone(slug, x, z, w, d, baseColor) {
    const rGroup = new THREE.Group();
    const mat = toonMat(baseColor);
    const floor = new THREE.Mesh(new THREE.BoxGeometry(w, 0.06, d), mat);
    floor.position.set(x, 0.21, z);
    floor.receiveShadow = true;
    addInkEdges(floor, 30, PALETTE.ink, 0.35);
    rGroup.add(floor);
    tagInteractive(rGroup, { landmarkId: 'house', roomSlug: slug });
    group.add(rGroup);
    rooms[slug] = {
      group: rGroup,
      floorMat: mat,
      baseColor,
      radiators: [],
      heatWaves: [],
      windowPivot: null,
      windRibbons: [],
      w100LedMat: null,
    };
    return rGroup;
  }

  const salonGroup = createFloorZone('salon', -1.55, 0, 3.15, D - 0.24, PALETTE.floorSalon);
  const cuisineGroup = createFloorZone('cuisine', 1.55, -1.05, 3.05, 2.25, PALETTE.floorCuisine);
  const chambreGroup = createFloorZone('chambre', 1.55, 1.15, 3.05, 2.05, PALETTE.floorChambre);

  // ============================================================================
  // MURS EN COUPE (hauts à l'arrière, abaissés devant pour voir l'intérieur)
  // ============================================================================
  const wallMat = toonMat(PALETTE.cream);
  function addWall(x, y, z, w, h, d, parent = group) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wallMat);
    m.position.set(x, y + h / 2, z);
    m.castShadow = true;
    m.receiveShadow = true;
    addInkEdges(m, 26);
    parent.add(m);
    return m;
  }

  // Mur arrière complet (nord, z = -D/2)
  addWall(0, 0.18, -D / 2, W, wallH, wallT);
  // Mur gauche complet (ouest, x = -W/2)
  addWall(-W / 2, 0.18, 0, wallT, wallH, D);
  // Murs avant et droite partiellement découpés façon coupe architecturale
  addWall(-1.55, 0.18, D / 2, 3.15, 0.72, wallT);
  addWall(1.55, 0.18, D / 2, 3.05, 0.72, wallT);
  addWall(W / 2, 0.18, -1.05, wallT, 1.15, 2.2);
  addWall(W / 2, 0.18, 1.15, wallT, 1.15, 2.2);

  // Cloisons intérieures (hauteur coupe = 1.28)
  addWall(0.02, 0.18, -0.55, wallT * 0.85, 1.28, 3.25);
  addWall(1.58, 0.18, 0.08, 3.0, 1.28, wallT * 0.85);

  // ============================================================================
  // MOBILIER SCHÉMATIQUE PAR PIÈCE
  // ============================================================================
  // --- SALON ---
  const sofaBase = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.32, 0.68), toonMat(0x528096));
  sofaBase.position.set(-1.6, 0.4, -1.15);
  sofaBase.castShadow = true;
  addInkEdges(sofaBase, 24);
  salonGroup.add(sofaBase);
  const sofaBack = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.34, 0.18), toonMat(0x426a7d));
  sofaBack.position.set(-1.6, 0.65, -1.4);
  sofaBack.castShadow = true;
  addInkEdges(sofaBack, 24);
  salonGroup.add(sofaBack);

  const coffeeTable = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.22, 0.55), toonMat(PALETTE.wood));
  coffeeTable.position.set(-1.55, 0.35, -0.2);
  coffeeTable.castShadow = true;
  addInkEdges(coffeeTable, 24);
  salonGroup.add(coffeeTable);

  // Chaîne Hi-Fi Denon CEOL (meuble média)
  const mediaStand = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.42, 0.4), toonMat(0x3a4238));
  mediaStand.position.set(-2.45, 0.45, 1.1);
  mediaStand.castShadow = true;
  addInkEdges(mediaStand, 24);
  salonGroup.add(mediaStand);

  const denonUnit = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.18, 0.28), toonMat(0xe5e2d9));
  denonUnit.position.set(-2.45, 0.75, 1.1);
  addInkEdges(denonUnit, 24);
  salonGroup.add(denonUnit);

  // Notes de musique 3D ♪ au-dessus du Denon CEOL
  const musicNotes = [];
  const noteColors = [PALETTE.electricCyan, PALETTE.warnAmber, PALETTE.heatCoral];
  for (let i = 0; i < 4; i++) {
    const note = new THREE.Group();
    const head = new THREE.Mesh(
      new THREE.SphereGeometry(0.08, 8, 8),
      new THREE.MeshBasicMaterial({ color: noteColors[i % noteColors.length] })
    );
    const stem = new THREE.Mesh(
      new THREE.BoxGeometry(0.03, 0.22, 0.03),
      new THREE.MeshBasicMaterial({ color: noteColors[i % noteColors.length] })
    );
    stem.position.set(0.06, 0.1, 0);
    note.add(head, stem);
    note.position.set(-2.45, 1.05, 1.1);
    note.userData = { phase: i * 0.25, baseX: -2.45, baseZ: 1.1 };
    note.visible = false;
    salonGroup.add(note);
    musicNotes.push(note);
  }

  // --- CUISINE ---
  const counter = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.56, 0.55), toonMat(0xdbe3d5));
  counter.position.set(1.6, 0.5, -1.8);
  counter.castShadow = true;
  addInkEdges(counter, 24);
  cuisineGroup.add(counter);

  const island = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.52, 0.65), toonMat(PALETTE.wood));
  island.position.set(1.5, 0.48, -0.75);
  island.castShadow = true;
  addInkEdges(island, 24);
  cuisineGroup.add(island);

  // Petite machine à café (sur le comptoir)
  const coffeeMachine = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.28, 0.24), toonMat(0x414842));
  coffeeMachine.position.set(2.2, 0.92, -1.8);
  addInkEdges(coffeeMachine, 24);
  cuisineGroup.add(coffeeMachine);

  // --- CHAMBRE ---
  const bedFrame = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.24, 1.65), toonMat(PALETTE.wood));
  bedFrame.position.set(1.75, 0.34, 1.15);
  bedFrame.castShadow = true;
  addInkEdges(bedFrame, 24);
  chambreGroup.add(bedFrame);

  const duvet = new THREE.Mesh(new THREE.BoxGeometry(1.28, 0.14, 1.15), toonMat(0x7ca2b8));
  duvet.position.set(1.75, 0.52, 1.35);
  addInkEdges(duvet, 24);
  chambreGroup.add(duvet);

  const pillow = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.1, 0.34), toonMat(0xf8f5eb));
  pillow.position.set(1.75, 0.52, 0.56);
  addInkEdges(pillow, 24);
  chambreGroup.add(pillow);

  // ============================================================================
  // RADIATEURS LEGRAND + VAGUES DE CHALEUR + CAPTEURS W100 + FENÊTRES
  // ============================================================================
  function addRadiator(slug, parent, x, y, z, rotY = 0) {
    const radGroup = new THREE.Group();
    radGroup.position.set(x, y, z);
    radGroup.rotation.y = rotY;
    const mat = toonMat(0xf5f2e8, { emissive: 0x000000, emissiveIntensity: 0 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.42, 0.12), mat);
    body.castShadow = true;
    addInkEdges(body, 22);
    radGroup.add(body);
    parent.add(radGroup);

    const waves = [];
    for (let i = 0; i < 3; i++) {
      const wMat = new THREE.MeshBasicMaterial({
        color: PALETTE.heatGlow,
        transparent: true,
        opacity: 0,
      });
      const wave = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.05, 0.06), wMat);
      wave.position.set(0, 0.3 + i * 0.18, 0);
      wave.userData = { baseY: 0.28, phase: i * 0.33 };
      wave.visible = false;
      radGroup.add(wave);
      waves.push(wave);
    }

    rooms[slug].radiators.push({ mesh: body, mat, waves });
  }

  // Salon : Sud et Nord
  addRadiator('salon', salonGroup, -1.6, 0.56, 2.02, 0);
  addRadiator('salon', salonGroup, -2.92, 0.65, -0.5, Math.PI / 2);
  // Cuisine
  addRadiator('cuisine', cuisineGroup, 0.32, 0.62, -1.1, Math.PI / 2);
  // Chambre
  addRadiator('chambre', chambreGroup, 2.92, 0.62, 1.15, Math.PI / 2);

  // Capteurs muraux Aqara W100 (petits boîtiers blancs avec pastille LED)
  function addW100(slug, parent, x, y, z, rotY = 0) {
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.24, 0.06), toonMat(0xffffff));
    box.position.set(x, y, z);
    box.rotation.y = rotY;
    addInkEdges(box, 20);
    parent.add(box);
    const screenMat = new THREE.MeshBasicMaterial({ color: PALETTE.okGreen });
    const screen = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.1, 0.02), screenMat);
    screen.position.set(0, 0.03, 0.035);
    box.add(screen);
    rooms[slug].w100LedMat = screenMat;
  }

  addW100('salon', salonGroup, -0.1, 1.05, -0.9, -Math.PI / 2);
  addW100('cuisine', cuisineGroup, 0.2, 1.05, -0.35, Math.PI / 2);
  addW100('chambre', chambreGroup, 0.2, 1.05, 1.1, Math.PI / 2);

  // Fenêtres battantes (s'ouvrent physiquement si capteur fenêtre == 'on')
  function addWindow(slug, parent, x, y, z, rotY = 0) {
    const frame = new THREE.Mesh(
      new THREE.BoxGeometry(0.9, 0.62, 0.16),
      toonMat(0x526055)
    );
    frame.position.set(x, y, z);
    frame.rotation.y = rotY;
    addInkEdges(frame, 20);
    parent.add(frame);

    const pivot = new THREE.Group();
    pivot.position.set(-0.42, 0, 0);
    frame.add(pivot);

    const pane = new THREE.Mesh(
      new THREE.BoxGeometry(0.84, 0.54, 0.04),
      new THREE.MeshBasicMaterial({
        color: 0xb7e4f2,
        transparent: true,
        opacity: 0.65,
      })
    );
    pane.position.set(0.42, 0, 0);
    addInkEdges(pane, 20);
    pivot.add(pane);

    const ribbons = [];
    for (let i = 0; i < 2; i++) {
      const rMat = new THREE.MeshBasicMaterial({
        color: PALETTE.coolBlue,
        transparent: true,
        opacity: 0.72,
      });
      const r = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.05, 0.65), rMat);
      r.position.set(0.42, (i - 0.5) * 0.2, -0.2);
      r.userData.phase = i * 0.5;
      r.visible = false;
      frame.add(r);
      ribbons.push(r);
    }

    rooms[slug].windowPivot = pivot;
    rooms[slug].windRibbons = ribbons;
  }

  addWindow('salon', salonGroup, -1.65, 1.12, -D / 2, 0);
  addWindow('cuisine', cuisineGroup, 1.65, 1.12, -D / 2, 0);
  addWindow('chambre', chambreGroup, W / 2, 0.95, 1.15, Math.PI / 2);

  // ============================================================================
  // PERSONNES & PRÉSENCE + LUMIÈRE INTÉRIEURE + PARAPLUIE DE PORCHE
  // ============================================================================
  const personTokens = [];
  const personColors = [0x2a7fb8, 0xd86248, 0x6ea644, 0xd49d35];
  for (let i = 0; i < 4; i++) {
    const pGroup = new THREE.Group();
    const body = new THREE.Mesh(
      new THREE.CylinderGeometry(0.11, 0.15, 0.44, 12),
      toonMat(personColors[i % personColors.length])
    );
    body.position.y = 0.22;
    body.castShadow = true;
    addHullOutline(body, 0.018, PALETTE.ink);
    pGroup.add(body);

    const head = new THREE.Mesh(
      new THREE.SphereGeometry(0.12, 12, 10),
      toonMat(0xf3d4b8)
    );
    head.position.y = 0.54;
    head.castShadow = true;
    addHullOutline(head, 0.018, PALETTE.ink);
    pGroup.add(head);

    pGroup.visible = false;
    group.add(pGroup);
    personTokens.push(pGroup);
  }

  // Lampe intérieure chaude (allumée si maison occupée, intense la nuit)
  const interiorLight = new THREE.PointLight(0xffcf86, 0.0, 9.5, 1.5);
  interiorLight.position.set(-0.8, 1.55, 0.2);
  group.add(interiorLight);

  // Parapluie sur le perron (visible si model.umbrella === true)
  const umbrellaGroup = new THREE.Group();
  umbrellaGroup.position.set(-0.55, 0.22, D / 2 + 0.42);
  const umbPole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.025, 0.025, 0.72, 8),
    toonMat(PALETTE.wood)
  );
  umbPole.position.y = 0.36;
  const umbCanopy = new THREE.Mesh(
    new THREE.ConeGeometry(0.45, 0.22, 10),
    toonMat(0xe5a229)
  );
  umbCanopy.position.y = 0.72;
  umbCanopy.castShadow = true;
  addHullOutline(umbCanopy, 0.02, PALETTE.ink);
  umbrellaGroup.add(umbPole, umbCanopy);
  umbrellaGroup.visible = false;
  group.add(umbrellaGroup);

  // ============================================================================
  // TOIT AMOVIBLE ANIMÉ (Mode Coupe vs Mode Toit fermé)
  // ============================================================================
  const roofGroup = new THREE.Group();
  group.add(roofGroup);

  const roofH = 1.45;
  // Toit à 4 pans stylisé (ConeGeometry à 4 faces tournée à 45deg, aplatie au ratio W/D)
  const roofMesh = new THREE.Mesh(
    new THREE.ConeGeometry(1, roofH, 4),
    toonMat(PALETTE.terracotta)
  );
  roofMesh.rotation.y = Math.PI / 4;
  roofMesh.scale.set((W + 0.65) / Math.SQRT2, 1, (D + 0.65) / Math.SQRT2);
  roofMesh.position.y = 0.18 + wallH + roofH / 2 - 0.05;
  roofMesh.castShadow = true;
  roofMesh.receiveShadow = true;
  addInkEdges(roofMesh, 22);
  roofGroup.add(roofMesh);

  // Cheminée sur le toit
  const chimney = new THREE.Mesh(
    new THREE.BoxGeometry(0.42, 0.9, 0.42),
    toonMat(PALETTE.terracottaDark)
  );
  chimney.position.set(-1.3, 0.18 + wallH + 0.85, -0.55);
  chimney.castShadow = true;
  addInkEdges(chimney, 22);
  roofGroup.add(chimney);

  let cutaway = true;
  let roofLift = 1; // 1 = relevé/caché, 0 = posé sur les murs

  function setCutaway(val) {
    cutaway = Boolean(val);
  }

  let currentState = {
    zones: [],
    mediaPlaying: 0,
    nHome: 2,
    isNight: false,
    umbrella: false,
  };

  function applyModel(model) {
    currentState = model;
    umbrellaGroup.visible = Boolean(model.umbrella);

    // Mise à jour par pièce
    for (const z of model.zones || []) {
      const r = rooms[z.slug];
      if (!r) continue;

      // Couleur subtile du sol selon température / chauffe
      const base = new THREE.Color(r.baseColor);
      if (z.heating) {
        base.lerp(new THREE.Color(0xf7c5a3), 0.35);
      } else if (
        Number.isFinite(z.currentTemp) &&
        Number.isFinite(z.targetTemp) &&
        z.currentTemp < z.targetTemp - 1.0
      ) {
        base.lerp(new THREE.Color(0xb8dcef), 0.35);
      }
      r.floorMat.color.copy(base);

      // Radiateurs Legrand
      z.radiators.forEach((rad, idx) => {
        const obj = r.radiators[idx] || r.radiators[0];
        if (!obj) return;
        const active = (rad.powerW ?? 0) > 0.5 || (rad.on && z.heating);
        obj.mat.color.setHex(active ? PALETTE.heatCoral : 0xf5f2e8);
        obj.mat.emissive.setHex(active ? PALETTE.heatGlow : 0x000000);
        obj.mat.emissiveIntensity = active ? 0.55 : 0;
        for (const w of obj.waves) {
          w.visible = active;
        }
      });

      // LED W100
      if (r.w100LedMat) {
        if (z.heating) r.w100LedMat.color.setHex(PALETTE.heatCoral);
        else if (z.hvacMode === 'off') r.w100LedMat.color.setHex(0x888e84);
        else r.w100LedMat.color.setHex(PALETTE.okGreen);
      }

      // Fenêtre ouverte
      if (r.windowPivot) {
        r.windowPivot.userData.targetAngle = z.windowOpen ? -1.15 : 0;
      }
      for (const rib of r.windRibbons) {
        rib.visible = Boolean(z.windowOpen);
      }
    }

    // Personnes présentes dans la maison
    const persons = model.persons || [];
    const homeSpots = [
      new THREE.Vector3(-1.55, 0.24, 0.35),
      new THREE.Vector3(1.15, 0.24, -0.35),
      new THREE.Vector3(-0.7, 0.24, 1.15),
      new THREE.Vector3(1.5, 0.24, 0.8),
    ];
    const awaySpots = [
      new THREE.Vector3(-2.6, 0.04, 3.3),
      new THREE.Vector3(-3.3, 0.04, 3.1),
    ];
    let homeIdx = 0;
    let awayIdx = 0;
    personTokens.forEach((tok, idx) => {
      const p = persons[idx];
      if (!p) {
        tok.visible = false;
        return;
      }
      tok.visible = true;
      if (p.home) {
        tok.position.copy(homeSpots[homeIdx % homeSpots.length]);
        tok.scale.setScalar(1);
        homeIdx += 1;
      } else {
        tok.position.copy(awaySpots[awayIdx % awaySpots.length]);
        tok.scale.setScalar(0.75);
        awayIdx += 1;
      }
    });

    // Lumière chaude intérieure si occupée (beaucoup plus marquée la nuit)
    if (model.nHome > 0) {
      interiorLight.intensity = model.isNight ? 2.4 : 0.65;
    } else {
      interiorLight.intensity = 0;
    }
  }

  function update(elapsed, dt) {
    // Animation du toit amovible
    const targetLift = cutaway ? 1 : 0;
    roofLift += (targetLift - roofLift) * Math.min(1, dt * 8);
    roofGroup.position.y = roofLift * 3.8;
    roofGroup.visible = roofLift < 0.96;

    // Vagues de chaleur au-dessus des radiateurs allumés
    for (const r of Object.values(rooms)) {
      for (const rad of r.radiators) {
        for (const w of rad.waves) {
          if (!w.visible) continue;
          const t = (elapsed * 0.75 + w.userData.phase) % 1;
          w.position.y = w.userData.baseY + t * 0.62;
          w.position.x = Math.sin(elapsed * 5 + w.userData.phase * 10) * 0.04;
          w.material.opacity = Math.sin(t * Math.PI) * 0.82;
        }
      }

      // Fenêtre battante animée + rubans d'air frais
      if (r.windowPivot) {
        const tgt = r.windowPivot.userData.targetAngle || 0;
        r.windowPivot.rotation.y += (tgt - r.windowPivot.rotation.y) * Math.min(1, dt * 7);
      }
      for (const rib of r.windRibbons) {
        if (!rib.visible) continue;
        const t = (elapsed * 0.9 + rib.userData.phase) % 1;
        rib.position.z = 0.25 - t * 0.95;
        rib.material.opacity = Math.sin(t * Math.PI) * 0.78;
      }
    }

    // Notes de musique Denon CEOL
    const playing = (currentState.mediaPlaying || 0) > 0;
    for (const note of musicNotes) {
      note.visible = playing;
      if (!playing) continue;
      const t = (elapsed * 0.55 + note.userData.phase) % 1;
      note.position.set(
        note.userData.baseX + Math.sin(t * Math.PI * 2 + note.userData.phase * 8) * 0.3,
        0.95 + t * 1.35,
        note.userData.baseZ + Math.cos(t * Math.PI * 2) * 0.18
      );
      note.rotation.y = elapsed * 1.4;
      const s = 0.75 + Math.sin(t * Math.PI) * 0.45;
      note.scale.setScalar(s);
    }

    // Légère respiration des personnages présents
    personTokens.forEach((tok, idx) => {
      if (tok.visible) {
        tok.rotation.y = Math.sin(elapsed * 0.8 + idx) * 0.25;
      }
    });
  }

  const houseAnchor = new THREE.Object3D();
  houseAnchor.position.set(0.8, 3.2, -0.4);
  group.add(houseAnchor);

  return {
    group,
    anchors: { house: houseAnchor },
    setCutaway,
    applyModel,
    update,
  };
}
