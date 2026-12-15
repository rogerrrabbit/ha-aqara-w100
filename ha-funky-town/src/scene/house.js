import * as THREE from 'three';
import {
  PALETTE,
  getToonGradient,
  toonMat,
  addInkEdges,
  addHullOutline,
  tagInteractive,
} from './palette.js';

const FLOOR_H = 1.68;
const SLAB_H = 0.12;
const WALL_T = 0.13;
const CUTAWAY_FRONT_H = 0.62;

const ROOM_FLOOR_COLORS = {
  salon: PALETTE.floorSalon,
  cuisine: PALETTE.floorCuisine,
  chambre: PALETTE.floorChambre,
  sdb: 0xd5edf0,
  bureau: 0xf1e8d6,
  entree: 0xe6dfd0,
  garage: 0xd4d2ca,
  generic: 0xede7d8,
};

function disposeObjectTree(obj) {
  obj.traverse((child) => {
    if (child.geometry) child.geometry.dispose();
    if (child.material) {
      if (Array.isArray(child.material)) {
        child.material.forEach((m) => m.dispose());
      } else {
        child.material.dispose();
      }
    }
  });
}

/**
 * Découpe l'emprise intérieure (innerW × innerD) en rectangles propres et équilibrés
 * pour N pièces sur un étage.
 */
function layoutRoomsOnFloor(rooms, innerW, innerD) {
  const n = Math.max(1, rooms.length);
  const rects = [];
  const x0 = -innerW / 2;
  const z0 = -innerD / 2;

  if (n === 1) {
    rects.push({ x: 0, z: 0, w: innerW, d: innerD });
  } else if (n === 2) {
    const wL = innerW * 0.54;
    const wR = innerW - wL;
    rects.push({ x: x0 + wL / 2, z: 0, w: wL, d: innerD });
    rects.push({ x: x0 + wL + wR / 2, z: 0, w: wR, d: innerD });
  } else if (n === 3) {
    // Plan classique La Domaniale : grande pièce à gauche + 2 pièces empilées à droite
    const wL = innerW * 0.51;
    const wR = innerW - wL;
    const dTop = innerD * 0.52;
    const dBot = innerD - dTop;
    rects.push({ x: x0 + wL / 2, z: 0, w: wL, d: innerD });
    rects.push({ x: x0 + wL + wR / 2, z: z0 + dTop / 2, w: wR, d: dTop });
    rects.push({ x: x0 + wL + wR / 2, z: z0 + dTop + dBot / 2, w: wR, d: dBot });
  } else {
    const topCount = Math.ceil(n / 2);
    const botCount = n - topCount;
    const dTop = innerD * 0.5;
    const dBot = innerD - dTop;
    for (let i = 0; i < topCount; i++) {
      const w = innerW / topCount;
      rects.push({ x: x0 + (i + 0.5) * w, z: z0 + dTop / 2, w, d: dTop });
    }
    for (let i = 0; i < botCount; i++) {
      const w = innerW / botCount;
      rects.push({ x: x0 + (i + 0.5) * w, z: z0 + dTop + dBot / 2, w, d: dBot });
    }
  }

  return rooms.map((room, idx) => ({
    room,
    rect: rects[idx],
  }));
}

/**
 * Construit un mur percé d'une vraie ouverture (fenêtre ou porte) afin que les vitres
 * semi-transparentes laissent réellement apercevoir l'intérieur.
 */
function addWallWithOpening(parent, mat, {
  axis = 'x', // 'x' (mur parallèle à X) ou 'z' (mur parallèle à Z)
  centerX,
  centerZ,
  baseY,
  length,
  height,
  thickness,
  opening = null, // { offset, width, bottom, top } relatif au centre du mur
}) {
  const addSeg = (segOffset, segLen, segBottom, segTop) => {
    const segH = segTop - segBottom;
    if (segLen <= 0.04 || segH <= 0.04) return;
    const geo =
      axis === 'x'
        ? new THREE.BoxGeometry(segLen, segH, thickness)
        : new THREE.BoxGeometry(thickness, segH, segLen);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(
      axis === 'x' ? centerX + segOffset : centerX,
      baseY + segBottom + segH / 2,
      axis === 'z' ? centerZ + segOffset : centerZ
    );
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    addInkEdges(mesh, 26);
    parent.add(mesh);
  };

  if (!opening) {
    addSeg(0, length, 0, height);
    return;
  }

  const halfLen = length / 2;
  const openStart = Math.max(-halfLen + 0.14, opening.offset - opening.width / 2);
  const openEnd = Math.min(halfLen - 0.14, opening.offset + opening.width / 2);
  const openBottom = Math.max(0, Math.min(height, opening.bottom));
  const openTop = Math.max(openBottom, Math.min(height, opening.top));

  // Piédroit gauche
  const leftLen = openStart - -halfLen;
  addSeg(-halfLen + leftLen / 2, leftLen, 0, height);

  // Piédroit droit
  const rightLen = halfLen - openEnd;
  addSeg(openEnd + rightLen / 2, rightLen, 0, height);

  // Allège sous ouverture
  if (openBottom > 0.04) {
    addSeg((openStart + openEnd) / 2, openEnd - openStart, 0, openBottom);
  }
  // Linteau au-dessus de l'ouverture
  if (height - openTop > 0.04) {
    addSeg((openStart + openEnd) / 2, openEnd - openStart, openTop, height);
  }
}

/**
 * Crée une fenêtre avec vitre semi-transparente, cadre bois/charbon, croisillon
 * et battant ouvrant animé + rubans d'air frais.
 */
function createTranslucentWindow({ width = 0.88, height = 0.72, axis = 'x', x, y, z }) {
  const frameGroup = new THREE.Group();
  frameGroup.position.set(x, y, z);
  frameGroup.rotation.y = axis === 'z' ? Math.PI / 2 : 0;

  const frameMat = toonMat(0x49574c);
  const barT = 0.055;
  const depth = WALL_T + 0.04;

  // Cadre périmétrique (4 montants, centre vraiment vide !)
  const topBar = new THREE.Mesh(new THREE.BoxGeometry(width + 0.06, barT, depth), frameMat);
  topBar.position.y = height / 2;
  const botBar = new THREE.Mesh(new THREE.BoxGeometry(width + 0.08, barT * 1.2, depth + 0.05), toonMat(PALETTE.stone));
  botBar.position.y = -height / 2;
  const leftBar = new THREE.Mesh(new THREE.BoxGeometry(barT, height, depth), frameMat);
  leftBar.position.x = -width / 2;
  const rightBar = new THREE.Mesh(new THREE.BoxGeometry(barT, height, depth), frameMat);
  rightBar.position.x = width / 2;
  [topBar, botBar, leftBar, rightBar].forEach((b) => {
    addInkEdges(b, 25);
    frameGroup.add(b);
  });

  // Battant vitré pivotant (vitre semi-transparente !)
  const pivot = new THREE.Group();
  pivot.position.set(-width / 2 + barT * 0.5, 0, 0);
  frameGroup.add(pivot);

  const paneW = width - barT;
  const paneH = height - barT;
  const glassMat = new THREE.MeshToonMaterial({
    color: 0xa6e3f7,
    gradientMap: getToonGradient(),
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(paneW, paneH), glassMat);
  glass.position.set(paneW / 2, 0, 0);
  pivot.add(glass);

  // Petit meneau central + traverse fine sur le battant
  const mullionV = new THREE.Mesh(new THREE.BoxGeometry(0.03, paneH, 0.03), frameMat);
  mullionV.position.set(paneW / 2, 0, 0);
  const mullionH = new THREE.Mesh(new THREE.BoxGeometry(paneW, 0.025, 0.03), frameMat);
  mullionH.position.set(paneW / 2, 0.04, 0);
  pivot.add(mullionV, mullionH);

  // Rubans d'air frais quand la fenêtre est ouverte
  const ribbons = [];
  for (let i = 0; i < 2; i++) {
    const rMat = new THREE.MeshBasicMaterial({
      color: PALETTE.coolBlue,
      transparent: true,
      opacity: 0.72,
    });
    const r = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.045, 0.62), rMat);
    r.position.set(0, (i - 0.5) * 0.2, 0.1);
    r.userData.phase = i * 0.5;
    r.visible = false;
    frameGroup.add(r);
    ribbons.push(r);
  }

  return { group: frameGroup, pivot, ribbons };
}

/**
 * Crée une porte (entrée extérieure ou porte intérieure entre pièces) avec battant pivotant.
 */
function createDoorAssembly({
  width = 0.68,
  height = 1.18,
  axis = 'x',
  x,
  y,
  z,
  exterior = false,
  initialAngle = 0,
}) {
  const doorGroup = new THREE.Group();
  doorGroup.position.set(x, y, z);
  doorGroup.rotation.y = axis === 'z' ? Math.PI / 2 : 0;

  const frameMat = toonMat(exterior ? 0x4b3b2c : 0x7b5c3e);
  const leafColor = exterior ? 0x3b768f : 0xc9a374;
  const barT = 0.055;
  const depth = WALL_T + 0.04;

  // Chambranle (haut, gauche, droite)
  const topBar = new THREE.Mesh(new THREE.BoxGeometry(width + 0.08, barT, depth), frameMat);
  topBar.position.y = height;
  const leftBar = new THREE.Mesh(new THREE.BoxGeometry(barT, height, depth), frameMat);
  leftBar.position.set(-width / 2, height / 2, 0);
  const rightBar = new THREE.Mesh(new THREE.BoxGeometry(barT, height, depth), frameMat);
  rightBar.position.set(width / 2, height / 2, 0);
  [topBar, leftBar, rightBar].forEach((b) => {
    addInkEdges(b, 25);
    doorGroup.add(b);
  });

  // Vantail articulé
  const pivot = new THREE.Group();
  pivot.position.set(-width / 2 + barT * 0.5, 0, 0);
  pivot.rotation.y = initialAngle;
  doorGroup.add(pivot);

  const leafW = width - barT;
  const leaf = new THREE.Mesh(new THREE.BoxGeometry(leafW, height - 0.03, 0.055), toonMat(leafColor));
  leaf.position.set(leafW / 2, (height - 0.03) / 2, 0);
  leaf.castShadow = true;
  addInkEdges(leaf, 25);
  pivot.add(leaf);

  // Petit vitrage semi-transparent en haut de la porte d'entrée
  if (exterior) {
    const trans = new THREE.Mesh(
      new THREE.BoxGeometry(leafW * 0.62, 0.24, 0.065),
      new THREE.MeshBasicMaterial({ color: 0xb6ebfa, transparent: true, opacity: 0.48 })
    );
    trans.position.set(leafW / 2, height * 0.74, 0);
    pivot.add(trans);
  }

  // Poignée laiton
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.038, 8, 6), toonMat(0xe5b842));
  knob.position.set(leafW - 0.1, height * 0.48, 0.055);
  pivot.add(knob);
  const knobBack = knob.clone();
  knobBack.position.z = -0.055;
  pivot.add(knobBack);

  return { group: doorGroup, pivot, defaultAngle: initialAngle };
}

/**
 * Escalier 3D cel-shaded en bois/pierre reliant un étage au suivant,
 * avec marches, limons et rampe.
 */
function createStaircase(height = FLOOR_H) {
  const stairs = new THREE.Group();
  const steps = 9;
  const run = 1.48;
  const stairW = 0.64;
  const stepH = height / steps;
  const stepD = run / steps;

  const woodMat = toonMat(PALETTE.wood);
  const riserMat = toonMat(PALETTE.cream);
  const railMat = toonMat(0x465245);

  for (let i = 0; i < steps; i++) {
    const tread = new THREE.Mesh(
      new THREE.BoxGeometry(stairW, stepH * 0.45, stepD + 0.04),
      woodMat
    );
    tread.position.set(0, (i + 1) * stepH - stepH * 0.22, -run / 2 + (i + 0.5) * stepD);
    tread.castShadow = true;
    tread.receiveShadow = true;
    addInkEdges(tread, 28);
    stairs.add(tread);

    const riser = new THREE.Mesh(
      new THREE.BoxGeometry(stairW - 0.04, stepH, 0.03),
      riserMat
    );
    riser.position.set(0, (i + 0.5) * stepH, -run / 2 + i * stepD);
    stairs.add(riser);
  }

  // Limons latéraux + rampe diagonale
  const diagLen = Math.hypot(run, height);
  const slopeAngle = Math.atan2(height, run);
  for (const side of [-1, 1]) {
    const sx = side * (stairW / 2 + 0.03);
    const stringer = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.14, diagLen), woodMat);
    stringer.position.set(sx, height / 2 - 0.04, 0);
    stringer.rotation.x = -slopeAngle;
    addInkEdges(stringer, 25);
    stairs.add(stringer);

    if (side === 1) {
      const handrail = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.055, diagLen), railMat);
      handrail.position.set(sx, height / 2 + 0.48, 0);
      handrail.rotation.x = -slopeAngle;
      addInkEdges(handrail, 25);
      stairs.add(handrail);

      for (const frac of [0.1, 0.5, 0.9]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.54, 0.04), railMat);
        post.position.set(sx, frac * height + 0.24, -run / 2 + frac * run);
        stairs.add(post);
      }
    }
  }

  return stairs;
}

/**
 * Personnage articulé cel-shaded avec tête, torse, 2 bras et 2 jambes
 * capables de se dandiner et danser au rythme Funky Town (122 BPM) !
 */
function createPersonFigure(shirtHex, pantsHex, hairHex) {
  const root = new THREE.Group();
  const hips = new THREE.Group();
  hips.position.y = 0.34;
  root.add(hips);

  const skinMat = toonMat(0xf4d3b4);
  const shirtMat = toonMat(shirtHex);
  const pantsMat = toonMat(pantsHex);
  const hairMat = toonMat(hairHex);
  const shoeMat = toonMat(0x2f352e);

  // ---- Jambes articulées (pivots aux hanches) ----
  function makeLeg(side) {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.085, -0.02, 0);

    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.046, 0.28, 10), pantsMat);
    leg.position.y = -0.14;
    leg.castShadow = true;
    addHullOutline(leg, 0.015, PALETTE.ink);
    pivot.add(leg);

    const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.06, 0.145), shoeMat);
    shoe.position.set(0, -0.295, 0.025);
    shoe.castShadow = true;
    addInkEdges(shoe, 25);
    pivot.add(shoe);

    return pivot;
  }

  const leftLeg = makeLeg(-1);
  const rightLeg = makeLeg(1);
  hips.add(leftLeg, rightLeg);

  // ---- Torse + Ceinture ----
  const torsoGroup = new THREE.Group();
  hips.add(torsoGroup);

  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.135, 0.32, 12), shirtMat);
  torso.position.y = 0.16;
  torso.castShadow = true;
  addHullOutline(torso, 0.017, PALETTE.ink);
  torsoGroup.add(torso);

  const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.138, 0.138, 0.045, 12), shoeMat);
  belt.position.y = 0.02;
  torsoGroup.add(belt);

  // ---- Bras articulés (pivots aux épaules) ----
  function makeArm(side) {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.145, 0.285, 0);

    const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.038, 0.22, 10), shirtMat);
    sleeve.position.y = -0.11;
    sleeve.castShadow = true;
    addHullOutline(sleeve, 0.014, PALETTE.ink);
    pivot.add(sleeve);

    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.046, 10, 8), skinMat);
    hand.position.y = -0.245;
    addHullOutline(hand, 0.012, PALETTE.ink);
    pivot.add(hand);

    return pivot;
  }

  const leftArm = makeArm(-1);
  const rightArm = makeArm(1);
  torsoGroup.add(leftArm, rightArm);

  // ---- Tête + Cheveux + Yeux ----
  const headGroup = new THREE.Group();
  headGroup.position.y = 0.42;
  torsoGroup.add(headGroup);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.125, 12, 10), skinMat);
  head.castShadow = true;
  addHullOutline(head, 0.017, PALETTE.ink);
  headGroup.add(head);

  const hair = new THREE.Mesh(
    new THREE.SphereGeometry(0.132, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.54),
    hairMat
  );
  hair.position.y = 0.015;
  hair.rotation.x = -0.18;
  addHullOutline(hair, 0.014, PALETTE.ink);
  headGroup.add(hair);

  const eyeMat = new THREE.MeshBasicMaterial({ color: PALETTE.ink });
  for (const sx of [-0.042, 0.042]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.016, 6, 6), eyeMat);
    eye.position.set(sx, 0.01, 0.112);
    headGroup.add(eye);
  }

  return {
    root,
    hips,
    torsoGroup,
    headGroup,
    leftArm,
    rightArm,
    leftLeg,
    rightLeg,
    baseY: 0,
  };
}

/**
 * Mobilier miniature cel-shaded adapté au type de pièce.
 */
function furnishRoom(parent, kind, rect) {
  const { x, z, w, d } = rect;
  const sx = Math.min(1, w / 2.6);
  const sz = Math.min(1, d / 2.2);
  const s = Math.max(0.58, Math.min(sx, sz));
  const f = new THREE.Group();
  f.position.set(x, 0.04, z);
  f.scale.setScalar(s);
  parent.add(f);

  const musicNotes = [];

  if (kind === 'salon') {
    const rug = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.025, 1.15), toonMat(0xd99e6c));
    rug.position.set(0, 0.02, 0.1);
    f.add(rug);

    const sofaBase = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.28, 0.62), toonMat(0x528096));
    sofaBase.position.set(0, 0.17, -0.58);
    sofaBase.castShadow = true;
    addInkEdges(sofaBase, 24);
    f.add(sofaBase);

    const sofaBack = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.3, 0.16), toonMat(0x40687a));
    sofaBack.position.set(0, 0.4, -0.82);
    sofaBack.castShadow = true;
    addInkEdges(sofaBack, 24);
    f.add(sofaBack);

    const table = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.2, 0.46), toonMat(PALETTE.wood));
    table.position.set(0, 0.13, 0.12);
    table.castShadow = true;
    addInkEdges(table, 24);
    f.add(table);

    // Meuble Hi-Fi Denon CEOL
    const stand = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.36, 0.36), toonMat(0x3a4238));
    stand.position.set(-0.62, 0.2, 0.72);
    stand.castShadow = true;
    addInkEdges(stand, 24);
    f.add(stand);

    const denon = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.16, 0.24), toonMat(0xe5e2d9));
    denon.position.set(-0.62, 0.46, 0.72);
    addInkEdges(denon, 24);
    f.add(denon);

    const noteColors = [PALETTE.electricCyan, PALETTE.warnAmber, PALETTE.heatCoral];
    for (let i = 0; i < 4; i++) {
      const note = new THREE.Group();
      const mat = new THREE.MeshBasicMaterial({ color: noteColors[i % noteColors.length] });
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 8), mat);
      const stem = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.22, 0.03), mat);
      stem.position.set(0.06, 0.1, 0);
      note.add(head, stem);
      note.position.set(-0.62, 0.75, 0.72);
      note.userData = { phase: i * 0.25, baseX: -0.62, baseZ: 0.72 };
      note.visible = false;
      f.add(note);
      musicNotes.push(note);
    }
  } else if (kind === 'cuisine') {
    const counter = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.52, 0.5), toonMat(0xdbe3d5));
    counter.position.set(0, 0.28, -0.62);
    counter.castShadow = true;
    addInkEdges(counter, 24);
    f.add(counter);

    const island = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.48, 0.55), toonMat(PALETTE.wood));
    island.position.set(0, 0.26, 0.25);
    island.castShadow = true;
    addInkEdges(island, 24);
    f.add(island);

    const coffee = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.26, 0.22), toonMat(0x414842));
    coffee.position.set(0.55, 0.67, -0.62);
    addInkEdges(coffee, 24);
    f.add(coffee);
  } else if (kind === 'chambre') {
    const bed = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.22, 1.45), toonMat(PALETTE.wood));
    bed.position.set(0.1, 0.14, 0.05);
    bed.castShadow = true;
    addInkEdges(bed, 24);
    f.add(bed);

    const duvet = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.13, 1.02), toonMat(0x7ca2b8));
    duvet.position.set(0.1, 0.3, 0.22);
    addInkEdges(duvet, 24);
    f.add(duvet);

    const pillow = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.09, 0.3), toonMat(0xf8f5eb));
    pillow.position.set(0.1, 0.3, -0.46);
    addInkEdges(pillow, 24);
    f.add(pillow);

    const nightStand = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.28, 0.32), toonMat(PALETTE.cream));
    nightStand.position.set(-0.74, 0.16, -0.45);
    addInkEdges(nightStand, 24);
    f.add(nightStand);
  } else if (kind === 'sdb') {
    const tub = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.36, 0.64), toonMat(0xf8fbfc));
    tub.position.set(0, 0.2, -0.45);
    tub.castShadow = true;
    addInkEdges(tub, 24);
    f.add(tub);

    const water = new THREE.Mesh(
      new THREE.BoxGeometry(1.1, 0.04, 0.48),
      new THREE.MeshBasicMaterial({ color: 0x89d5ed, transparent: true, opacity: 0.72 })
    );
    water.position.set(0, 0.37, -0.45);
    f.add(water);

    const vanity = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.44, 0.4), toonMat(PALETTE.cream));
    vanity.position.set(-0.2, 0.24, 0.42);
    addInkEdges(vanity, 24);
    f.add(vanity);
  } else if (kind === 'bureau') {
    const desk = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.46, 0.56), toonMat(PALETTE.wood));
    desk.position.set(0, 0.25, -0.35);
    desk.castShadow = true;
    addInkEdges(desk, 24);
    f.add(desk);

    const monitor = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.28, 0.05), toonMat(0x2e3b38));
    monitor.position.set(0, 0.64, -0.45);
    addInkEdges(monitor, 24);
    f.add(monitor);

    const chair = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.36, 0.38), toonMat(0x4b7f96));
    chair.position.set(0, 0.2, 0.3);
    addInkEdges(chair, 24);
    f.add(chair);
  } else if (kind === 'entree') {
    const mat = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.03, 0.5), toonMat(0xb67b4d));
    mat.position.set(0, 0.025, 0.42);
    f.add(mat);

    const consoleTbl = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.44, 0.32), toonMat(PALETTE.wood));
    consoleTbl.position.set(0, 0.24, -0.5);
    addInkEdges(consoleTbl, 24);
    f.add(consoleTbl);
  } else if (kind === 'garage') {
    const bench = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.52, 0.48), toonMat(0x7c857d));
    bench.position.set(0, 0.28, -0.55);
    addInkEdges(bench, 24);
    f.add(bench);
  } else {
    const tbl = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.38, 0.6), toonMat(PALETTE.wood));
    tbl.position.set(0, 0.21, 0);
    tbl.castShadow = true;
    addInkEdges(tbl, 24);
    f.add(tbl);
  }

  return { musicNotes };
}

function buildingSignature(building) {
  const floors = building?.floors || [];
  return floors
    .map(
      (fl) =>
        `${fl.floorId}:${fl.level}:` +
        (fl.rooms || [])
          .map((r) => `${r.slug}/${r.kind}/${r.radiators?.length || 0}`)
          .join(',')
    )
    .join('|');
}

export function buildHouse() {
  const group = new THREE.Group();
  const origin = new THREE.Vector3(3.3, 0.14, 2.6);
  group.position.copy(origin);

  const dynamicRoot = new THREE.Group();
  group.add(dynamicRoot);

  const houseAnchor = new THREE.Object3D();
  houseAnchor.position.set(0.8, 3.2, -0.4);
  group.add(houseAnchor);

  // Personnages articulés persistants (avec bras et jambes)
  const personSpecs = [
    [0x2b7fb8, 0x324354, 0x4b3625], // Bleu cobalt
    [0xd95f44, 0x3b483d, 0x2d241e], // Corail
    [0x6ea644, 0x454f5e, 0x7c5333], // Olive
    [0xd99b2e, 0x394552, 0x2b2520], // Ambre
  ];
  const personFigures = personSpecs.map(([shirt, pants, hair], idx) => {
    const fig = createPersonFigure(shirt, pants, hair);
    fig.phase = idx * 1.15;
    fig.root.visible = false;
    group.add(fig.root);
    return fig;
  });

  // Boule à facettes disco (descend doucement dans la maison en mode Funky !)
  const discoGroup = new THREE.Group();
  const discoCord = new THREE.Mesh(
    new THREE.CylinderGeometry(0.015, 0.015, 0.45, 6),
    new THREE.MeshBasicMaterial({ color: 0x333333 })
  );
  discoCord.position.y = 0.25;
  const discoBallMat = new THREE.MeshToonMaterial({
    color: 0xf4f8ff,
    emissive: 0x44d8ff,
    emissiveIntensity: 0.55,
    gradientMap: getToonGradient(),
  });
  const discoBall = new THREE.Mesh(new THREE.IcosahedronGeometry(0.22, 1), discoBallMat);
  addInkEdges(discoBall, 12, 0x5c7c99, 0.65);
  const discoLight = new THREE.PointLight(0xff66cc, 0, 7, 1.5);
  discoGroup.add(discoCord, discoBall, discoLight);
  discoGroup.visible = false;
  group.add(discoGroup);

  // Lumière intérieure globale douce
  const interiorLight = new THREE.PointLight(0xffcf86, 0.0, 11, 1.5);
  interiorLight.position.set(0, 1.6, 0);
  group.add(interiorLight);

  // État dynamique du bâtiment généré
  let currentSig = '';
  let buildingDims = { W: 6.4, D: 4.6, floorCount: 1 };
  let floorVisuals = []; // [{ floorIndex, level, group, cutawayFrontGroup, fullFrontGroup, baseY, curY, rooms: Map }]
  let roomVisuals = new Map(); // slug -> { floorIndex, rect, floorMat, baseColor, radiators, windows, doors, w100LedMat, musicNotes }
  let roofGroup = null;
  let umbrellaGroup = null;
  let personHomeSpots = [];
  let personAwaySpots = [];
  let discoHomeSpot = new THREE.Vector3(-1.4, 1.4, 0.1);

  let cutaway = true;
  let activeFloor = null; // null = tous les étages, sinon index 0..floorCount-1
  let funkyMode = false;
  let roofLift = 1;
  let currentModel = {
    zones: [],
    building: { floors: [] },
    mediaPlaying: 0,
    nHome: 0,
    isNight: false,
    umbrella: false,
    persons: [],
  };

  function rebuildBuilding(building) {
    // Nettoyer l'ancien bâtiment proprement
    while (dynamicRoot.children.length > 0) {
      const ch = dynamicRoot.children[0];
      dynamicRoot.remove(ch);
      disposeObjectTree(ch);
    }

    floorVisuals = [];
    roomVisuals = new Map();
    personHomeSpots = [];

    const floors =
      building?.floors?.length > 0
        ? building.floors
        : [{ floorId: 'rdc', name: 'Rez-de-chaussée', level: 0, rooms: [] }];
    const maxRoomsPerFloor = Math.max(1, ...floors.map((f) => f.rooms?.length || 1));

    const W = maxRoomsPerFloor >= 5 ? 7.4 : maxRoomsPerFloor >= 4 ? 7.0 : 6.4;
    const D = maxRoomsPerFloor >= 4 ? 5.0 : 4.6;
    const innerW = W - WALL_T * 2;
    const innerD = D - WALL_T * 2;
    buildingDims = { W, D, floorCount: floors.length };

    // Socle pierre & perron d'entrée
    const foundation = new THREE.Mesh(
      new THREE.BoxGeometry(W + 0.5, 0.18, D + 0.6),
      toonMat(PALETTE.stone)
    );
    foundation.position.y = 0.09;
    foundation.receiveShadow = true;
    foundation.castShadow = true;
    addInkEdges(foundation, 26);
    dynamicRoot.add(foundation);

    const porchX = -W * 0.18;
    const porch = new THREE.Mesh(
      new THREE.BoxGeometry(1.5, 0.14, 0.92),
      toonMat(PALETTE.cream)
    );
    porch.position.set(porchX, 0.14, D / 2 + 0.36);
    porch.receiveShadow = true;
    addInkEdges(porch, 24);
    dynamicRoot.add(porch);

    // Parapluie sur le perron
    umbrellaGroup = new THREE.Group();
    umbrellaGroup.position.set(porchX + 0.55, 0.22, D / 2 + 0.44);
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
    dynamicRoot.add(umbrellaGroup);

    const wallMat = toonMat(PALETTE.cream);
    const slabMat = toonMat(PALETTE.stone);

    // Construire chaque étage
    floors.forEach((floor, fIdx) => {
      const floorGroup = new THREE.Group();
      const baseY = 0.18 + fIdx * (FLOOR_H + SLAB_H);
      floorGroup.position.y = baseY;
      dynamicRoot.add(floorGroup);

      // Dalle de l'étage (légèrement saillante façon bandeau architectural)
      const slab = new THREE.Mesh(
        new THREE.BoxGeometry(W + 0.16, SLAB_H, D + 0.16),
        slabMat
      );
      slab.position.y = SLAB_H / 2;
      slab.castShadow = true;
      slab.receiveShadow = true;
      addInkEdges(slab, 28);
      floorGroup.add(slab);

      const roomsList =
        floor.rooms && floor.rooms.length > 0
          ? floor.rooms
          : [{ slug: `etage_${fIdx}`, name: floor.name, kind: 'generic', radiators: [] }];
      const layout = layoutRoomsOnFloor(roomsList, innerW, innerD);

      // Murs extérieurs arrière (Nord & Ouest) toujours pleine hauteur, percés de fenêtres transparentes !
      const northRooms = layout.filter(({ rect }) => rect.z - rect.d / 2 <= -innerD / 2 + 0.08);
      const northWallSegments = northRooms.length > 0 ? northRooms : [layout[0]];
      for (const { room, rect } of northWallSegments) {
        const winW = Math.min(0.92, rect.w * 0.44);
        addWallWithOpening(floorGroup, wallMat, {
          axis: 'x',
          centerX: rect.x,
          centerZ: -D / 2 + WALL_T / 2,
          baseY: SLAB_H,
          length: rect.w + WALL_T,
          height: FLOOR_H,
          thickness: WALL_T,
          opening: { offset: 0, width: winW, bottom: 0.56, top: 1.32 },
        });
        const win = createTranslucentWindow({
          width: winW,
          height: 0.76,
          axis: 'x',
          x: rect.x,
          y: SLAB_H + 0.94,
          z: -D / 2 + WALL_T / 2,
        });
        floorGroup.add(win.group);
        room._winNorth = win;
      }

      // Mur Ouest (gauche) percé d'une fenêtre transparente par pièce bordant l'ouest
      const westRooms = layout.filter(({ rect }) => rect.x - rect.w / 2 <= -innerW / 2 + 0.08);
      for (const { room, rect } of westRooms) {
        const winW = Math.min(0.88, rect.d * 0.42);
        addWallWithOpening(floorGroup, wallMat, {
          axis: 'z',
          centerX: -W / 2 + WALL_T / 2,
          centerZ: rect.z,
          baseY: SLAB_H,
          length: rect.d + WALL_T,
          height: FLOOR_H,
          thickness: WALL_T,
          opening: { offset: 0, width: winW, bottom: 0.56, top: 1.32 },
        });
        const win = createTranslucentWindow({
          width: winW,
          height: 0.76,
          axis: 'z',
          x: -W / 2 + WALL_T / 2,
          y: SLAB_H + 0.94,
          z: rect.z,
        });
        floorGroup.add(win.group);
        room._winWest = win;
      }

      // Murs avant (Sud & Est) : 2 variantes (Coupe basse vs Façades complètes vitrées pour mode Toit)
      const cutawayFrontGroup = new THREE.Group();
      const fullFrontGroup = new THREE.Group();
      floorGroup.add(cutawayFrontGroup, fullFrontGroup);

      // Façade Sud (avec porte d'entrée au RDC + fenêtres semi-transparentes)
      const southRooms = layout.filter(({ rect }) => rect.z + rect.d / 2 >= innerD / 2 - 0.08);
      southRooms.forEach(({ room, rect }, sIdx) => {
        const isFrontDoorRoom = fIdx === 0 && sIdx === 0;
        if (isFrontDoorRoom) {
          const doorW = 0.72;
          const doorOffset = Math.max(-rect.w * 0.28, Math.min(rect.w * 0.28, porchX - rect.x));
          // Version coupe : mur bas avec passage porte ouvert
          addWallWithOpening(cutawayFrontGroup, wallMat, {
            axis: 'x',
            centerX: rect.x,
            centerZ: D / 2 - WALL_T / 2,
            baseY: SLAB_H,
            length: rect.w + WALL_T,
            height: CUTAWAY_FRONT_H,
            thickness: WALL_T,
            opening: { offset: doorOffset, width: doorW, bottom: 0, top: CUTAWAY_FRONT_H },
          });
          // Version toit fermé : mur complet avec porte d'entrée vitrée + petite fenêtre
          addWallWithOpening(fullFrontGroup, wallMat, {
            axis: 'x',
            centerX: rect.x,
            centerZ: D / 2 - WALL_T / 2,
            baseY: SLAB_H,
            length: rect.w + WALL_T,
            height: FLOOR_H,
            thickness: WALL_T,
            opening: { offset: doorOffset, width: doorW, bottom: 0, top: 1.24 },
          });
          // La porte d'entrée reste présente dans les deux modes !
          const frontDoor = createDoorAssembly({
            width: doorW,
            height: 1.22,
            axis: 'x',
            x: rect.x + doorOffset,
            y: SLAB_H,
            z: D / 2 - WALL_T / 2,
            exterior: true,
            initialAngle: 0,
          });
          floorGroup.add(frontDoor.group);
          room._frontDoor = frontDoor;
        } else {
          const winW = Math.min(0.86, rect.w * 0.44);
          addWallWithOpening(cutawayFrontGroup, wallMat, {
            axis: 'x',
            centerX: rect.x,
            centerZ: D / 2 - WALL_T / 2,
            baseY: SLAB_H,
            length: rect.w + WALL_T,
            height: CUTAWAY_FRONT_H,
            thickness: WALL_T,
          });
          addWallWithOpening(fullFrontGroup, wallMat, {
            axis: 'x',
            centerX: rect.x,
            centerZ: D / 2 - WALL_T / 2,
            baseY: SLAB_H,
            length: rect.w + WALL_T,
            height: FLOOR_H,
            thickness: WALL_T,
            opening: { offset: 0, width: winW, bottom: 0.56, top: 1.32 },
          });
          const win = createTranslucentWindow({
            width: winW,
            height: 0.76,
            axis: 'x',
            x: rect.x,
            y: SLAB_H + 0.94,
            z: D / 2 - WALL_T / 2,
          });
          fullFrontGroup.add(win.group);
          room._winSouth = win;
        }
      });

      // Façade Est (droite) : mur coupe bas vs façade complète vitrée transparente
      const eastRooms = layout.filter(({ rect }) => rect.x + rect.w / 2 >= innerW / 2 - 0.08);
      for (const { room, rect } of eastRooms) {
        const winW = Math.min(0.84, rect.d * 0.44);
        addWallWithOpening(cutawayFrontGroup, wallMat, {
          axis: 'z',
          centerX: W / 2 - WALL_T / 2,
          centerZ: rect.z,
          baseY: SLAB_H,
          length: rect.d + WALL_T,
          height: 0.88,
          thickness: WALL_T,
          opening: { offset: 0, width: winW, bottom: 0.56, top: 0.88 },
        });
        addWallWithOpening(fullFrontGroup, wallMat, {
          axis: 'z',
          centerX: W / 2 - WALL_T / 2,
          centerZ: rect.z,
          baseY: SLAB_H,
          length: rect.d + WALL_T,
          height: FLOOR_H,
          thickness: WALL_T,
          opening: { offset: 0, width: winW, bottom: 0.56, top: 1.32 },
        });
        const win = createTranslucentWindow({
          width: winW,
          height: 0.74,
          axis: 'z',
          x: W / 2 - WALL_T / 2,
          y: SLAB_H + 0.93,
          z: rect.z,
        });
        floorGroup.add(win.group);
        room._winEast = win;
      }

      // Cloisons intérieures avec vraies portes de communication entre pièces adjacentes
      const addedPartitions = new Set();
      for (let i = 0; i < layout.length; i++) {
        for (let j = i + 1; j < layout.length; j++) {
          const a = layout[i].rect;
          const b = layout[j].rect;

          // Frontière verticale partagée (le long de Z)
          const aRight = a.x + a.w / 2;
          const bLeft = b.x - b.w / 2;
          const bRight = b.x + b.w / 2;
          const aLeft = a.x - a.w / 2;
          const sharedX =
            Math.abs(aRight - bLeft) < 0.08
              ? aRight
              : Math.abs(bRight - aLeft) < 0.08
                ? bRight
                : null;
          if (sharedX !== null) {
            const zLo = Math.max(a.z - a.d / 2, b.z - b.d / 2);
            const zHi = Math.min(a.z + a.d / 2, b.z + b.d / 2);
            const span = zHi - zLo;
            if (span > 0.5) {
              const key = `v:${sharedX.toFixed(2)}:${zLo.toFixed(2)}:${zHi.toFixed(2)}`;
              if (!addedPartitions.has(key)) {
                addedPartitions.add(key);
                const doorW = Math.min(0.62, span * 0.42);
                const midZ = (zLo + zHi) / 2;
                addWallWithOpening(floorGroup, wallMat, {
                  axis: 'z',
                  centerX: sharedX,
                  centerZ: midZ,
                  baseY: SLAB_H,
                  length: span,
                  height: FLOOR_H * 0.82,
                  thickness: WALL_T * 0.72,
                  opening: { offset: 0, width: doorW, bottom: 0, top: 1.08 },
                });
                const innerDoor = createDoorAssembly({
                  width: doorW,
                  height: 1.06,
                  axis: 'z',
                  x: sharedX,
                  y: SLAB_H,
                  z: midZ,
                  exterior: false,
                  initialAngle: 0.42,
                });
                floorGroup.add(innerDoor.group);
              }
            }
          }

          // Frontière horizontale partagée (le long de X)
          const aBot = a.z + a.d / 2;
          const bTop = b.z - b.d / 2;
          const bBot = b.z + b.d / 2;
          const aTop = a.z - a.d / 2;
          const sharedZ =
            Math.abs(aBot - bTop) < 0.08
              ? aBot
              : Math.abs(bBot - aTop) < 0.08
                ? bBot
                : null;
          if (sharedZ !== null) {
            const xLo = Math.max(a.x - a.w / 2, b.x - b.w / 2);
            const xHi = Math.min(a.x + a.w / 2, b.x + b.w / 2);
            const span = xHi - xLo;
            if (span > 0.5) {
              const key = `h:${sharedZ.toFixed(2)}:${xLo.toFixed(2)}:${xHi.toFixed(2)}`;
              if (!addedPartitions.has(key)) {
                addedPartitions.add(key);
                const doorW = Math.min(0.62, span * 0.42);
                const midX = (xLo + xHi) / 2;
                addWallWithOpening(floorGroup, wallMat, {
                  axis: 'x',
                  centerX: midX,
                  centerZ: sharedZ,
                  baseY: SLAB_H,
                  length: span,
                  height: FLOOR_H * 0.82,
                  thickness: WALL_T * 0.72,
                  opening: { offset: 0, width: doorW, bottom: 0, top: 1.08 },
                });
                const innerDoor = createDoorAssembly({
                  width: doorW,
                  height: 1.06,
                  axis: 'x',
                  x: midX,
                  y: SLAB_H,
                  z: sharedZ,
                  exterior: false,
                  initialAngle: -0.38,
                });
                floorGroup.add(innerDoor.group);
              }
            }
          }
        }
      }

      // Escalier reliant cet étage à l'étage supérieur (si immeuble multi-étages)
      if (floors.length > 1) {
        const stairX = -innerW / 2 + 0.58;
        const stairZ = -innerD / 2 + 0.92;
        if (fIdx < floors.length - 1) {
          const stairs = createStaircase(FLOOR_H + SLAB_H);
          stairs.position.set(stairX, SLAB_H, stairZ);
          floorGroup.add(stairs);
        } else {
          // Garde-corps autour de la trémie d'escalier au dernier étage
          const railMat = toonMat(0x465245);
          const guardRail = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.48, 1.45), railMat);
          guardRail.position.set(stairX + 0.36, SLAB_H + 0.24, stairZ);
          addInkEdges(guardRail, 24);
          floorGroup.add(guardRail);
        }
      }

      // Sols, mobilier, radiateurs et capteurs W100 pour chaque pièce de l'étage
      const floorRoomMap = new Map();
      for (const { room, rect } of layout) {
        const rGroup = new THREE.Group();
        rGroup.position.y = SLAB_H;
        const baseColor = ROOM_FLOOR_COLORS[room.kind] || ROOM_FLOOR_COLORS.generic;
        const floorMat = toonMat(baseColor);
        const floorMesh = new THREE.Mesh(
          new THREE.BoxGeometry(rect.w - 0.04, 0.05, rect.d - 0.04),
          floorMat
        );
        floorMesh.position.set(rect.x, 0.025, rect.z);
        floorMesh.receiveShadow = true;
        addInkEdges(floorMesh, 30, PALETTE.ink, 0.28);
        rGroup.add(floorMesh);

        const { musicNotes } = furnishRoom(rGroup, room.kind, rect);

        // Radiateurs Legrand + vagues de chaleur
        const radCount = Math.max(room.radiators?.length || 0, room.vtherm ? 1 : 0);
        const radVisuals = [];
        for (let rIdx = 0; rIdx < radCount; rIdx++) {
          const radGroup = new THREE.Group();
          const rx = rIdx === 0 ? rect.x - rect.w * 0.22 : rect.x + rect.w * 0.22;
          const rz = rect.z - rect.d / 2 + 0.14;
          radGroup.position.set(rx, 0.38, rz);

          const mat = toonMat(0xf5f2e8, { emissive: 0x000000, emissiveIntensity: 0 });
          const body = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.36, 0.1), mat);
          body.castShadow = true;
          addInkEdges(body, 22);
          radGroup.add(body);

          const waves = [];
          for (let wIdx = 0; wIdx < 3; wIdx++) {
            const wMat = new THREE.MeshBasicMaterial({
              color: PALETTE.heatGlow,
              transparent: true,
              opacity: 0,
            });
            const wave = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.045, 0.05), wMat);
            wave.position.set(0, 0.24 + wIdx * 0.16, 0);
            wave.userData = { baseY: 0.24, phase: wIdx * 0.33 };
            wave.visible = false;
            radGroup.add(wave);
            waves.push(wave);
          }
          rGroup.add(radGroup);
          radVisuals.push({ mesh: body, mat, waves });
        }

        // Petit capteur mural Aqara W100 si thermostat / sonde dans la pièce
        let w100LedMat = null;
        if (room.vtherm || room.w100 || room.currentTemp !== null) {
          const wBox = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.22, 0.05), toonMat(0xffffff));
          wBox.position.set(rect.x + rect.w * 0.34, 0.85, rect.z - rect.d / 2 + 0.1);
          addInkEdges(wBox, 20);
          w100LedMat = new THREE.MeshBasicMaterial({ color: PALETTE.okGreen });
          const screen = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.09, 0.02), w100LedMat);
          screen.position.set(0, 0.02, 0.032);
          wBox.add(screen);
          rGroup.add(wBox);
        }

        tagInteractive(rGroup, { landmarkId: 'house', roomSlug: room.slug });
        floorGroup.add(rGroup);

        const roomWindows = [room._winNorth, room._winWest, room._winEast, room._winSouth].filter(Boolean);
        const roomDoors = [room._frontDoor].filter(Boolean);
        delete room._winNorth;
        delete room._winWest;
        delete room._winEast;
        delete room._winSouth;
        delete room._frontDoor;

        const rv = {
          floorIndex: fIdx,
          slug: room.slug,
          kind: room.kind,
          rect,
          floorMat,
          baseColor,
          radiators: radVisuals,
          windows: roomWindows,
          doors: roomDoors,
          w100LedMat,
          musicNotes,
          mediaPlaying: false,
        };
        floorRoomMap.set(room.slug, rv);
        roomVisuals.set(room.slug, rv);

        // Emplacement pour les personnages présents dans la maison (priorité au Salon / pièces de vie)
        personHomeSpots.push({
          floorIndex: fIdx,
          x: rect.x + (room.kind === 'salon' ? 0.35 : 0.05),
          z: rect.z + (room.kind === 'salon' ? 0.42 : 0.22),
          priority: room.kind === 'salon' ? 0 : room.kind === 'cuisine' ? 1 : room.kind === 'bureau' ? 2 : 3,
        });
        if (room.kind === 'salon' && fIdx === 0) {
          discoHomeSpot.set(rect.x, baseY + SLAB_H + 1.38, rect.z + 0.1);
        }
      }

      floorVisuals.push({
        floorIndex: fIdx,
        level: floor.level,
        group: floorGroup,
        cutawayFrontGroup,
        fullFrontGroup,
        baseY,
        curY: baseY,
        rooms: floorRoomMap,
      });
    });

    personHomeSpots.sort((a, b) => a.priority - b.priority || a.floorIndex - b.floorIndex);
    if (personHomeSpots.length === 0) {
      personHomeSpots.push({ floorIndex: 0, x: 0, z: 0, priority: 0 });
    }
    personAwaySpots = [
      new THREE.Vector3(-W / 2 + 0.4, 0.02, D / 2 + 1.15),
      new THREE.Vector3(-W / 2 - 0.35, 0.02, D / 2 + 0.95),
      new THREE.Vector3(-W / 2 + 1.1, 0.02, D / 2 + 1.25),
      new THREE.Vector3(-W / 2 - 0.9, 0.02, D / 2 + 0.75),
    ];

    // Toit terre cuite amovible (au-dessus du dernier étage)
    roofGroup = new THREE.Group();
    const roofBaseY = 0.18 + floors.length * (FLOOR_H + SLAB_H);
    const roofH = 1.48;
    const roofMesh = new THREE.Mesh(
      new THREE.ConeGeometry(1, roofH, 4),
      toonMat(PALETTE.terracotta)
    );
    roofMesh.rotation.y = Math.PI / 4;
    roofMesh.scale.set((W + 0.7) / Math.SQRT2, 1, (D + 0.7) / Math.SQRT2);
    roofMesh.position.y = roofBaseY + roofH / 2 - 0.04;
    roofMesh.castShadow = true;
    roofMesh.receiveShadow = true;
    addInkEdges(roofMesh, 22);
    roofGroup.add(roofMesh);

    const chimney = new THREE.Mesh(
      new THREE.BoxGeometry(0.42, 0.92, 0.42),
      toonMat(PALETTE.terracottaDark)
    );
    chimney.position.set(-W * 0.22, roofBaseY + 0.85, -D * 0.14);
    chimney.castShadow = true;
    addInkEdges(chimney, 22);
    roofGroup.add(chimney);

    tagInteractive(roofGroup, { landmarkId: 'house' });
    dynamicRoot.add(roofGroup);
  }

  function setCutaway(val) {
    cutaway = Boolean(val);
  }

  function setActiveFloor(floorIdx) {
    activeFloor = floorIdx === null || floorIdx === undefined ? null : Number(floorIdx);
  }

  function setFunkyMode(val) {
    funkyMode = Boolean(val);
  }

  function applyModel(model) {
    currentModel = model;
    const sig = buildingSignature(model.building);
    if (sig !== currentSig) {
      currentSig = sig;
      rebuildBuilding(model.building);
    }

    if (umbrellaGroup) {
      umbrellaGroup.visible = Boolean(model.umbrella);
    }

    const allRooms = [];
    for (const fl of model.building?.floors || []) {
      for (const r of fl.rooms || []) allRooms.push(r);
    }

    let anyLightsOn = false;
    for (const r of allRooms) {
      const rv = roomVisuals.get(r.slug);
      if (!rv) continue;

      if (r.lightsOn) anyLightsOn = true;

      // Teinte subtile du sol selon chauffe / fraîcheur / lumière allumée
      const col = new THREE.Color(rv.baseColor);
      if (r.heating) {
        col.lerp(new THREE.Color(0xf7c29f), 0.34);
      } else if (
        Number.isFinite(r.currentTemp) &&
        Number.isFinite(r.targetTemp) &&
        r.currentTemp < r.targetTemp - 1.0
      ) {
        col.lerp(new THREE.Color(0xb8dcef), 0.34);
      }
      if (r.lightsOn && model.isNight) {
        col.lerp(new THREE.Color(0xfff1c4), 0.26);
      }
      rv.floorMat.color.copy(col);

      // Radiateurs Legrand
      rv.radiators.forEach((radObj, idx) => {
        const radData = r.radiators?.[idx];
        const active = radData
          ? (radData.powerW ?? 0) > 0.5 || (radData.on && r.heating)
          : Boolean(r.heating);
        radObj.mat.color.setHex(active ? PALETTE.heatCoral : 0xf5f2e8);
        radObj.mat.emissive.setHex(active ? PALETTE.heatGlow : 0x000000);
        radObj.mat.emissiveIntensity = active ? 0.55 : 0;
        for (const w of radObj.waves) w.visible = active;
      });

      // LED W100
      if (rv.w100LedMat) {
        if (r.heating) rv.w100LedMat.color.setHex(PALETTE.heatCoral);
        else if (r.hvacMode === 'off') rv.w100LedMat.color.setHex(0x888e84);
        else rv.w100LedMat.color.setHex(PALETTE.okGreen);
      }

      // Fenêtres ouvrantes
      for (const win of rv.windows) {
        win.pivot.userData.targetAngle = r.windowOpen ? -1.15 : 0;
        for (const rib of win.ribbons) rib.visible = Boolean(r.windowOpen);
      }

      // Portes extérieures ouvrantes
      for (const door of rv.doors) {
        door.pivot.userData.targetAngle = r.doorOpen ? -1.25 : door.defaultAngle;
      }

      rv.mediaPlaying = Boolean(r.mediaPlaying || (r.kind === 'salon' && (model.mediaPlaying || 0) > 0));
    }

    // Positionnement des bonhommes (à l'intérieur selon présence, sinon dehors sur le chemin)
    const persons = model.persons || [];
    let homeIdx = 0;
    let awayIdx = 0;
    personFigures.forEach((fig, idx) => {
      const p = persons[idx];
      if (!p) {
        fig.hasPerson = false;
        fig.root.visible = false;
        return;
      }
      fig.hasPerson = true;
      fig.root.visible = true;
      if (p.home) {
        const spot = personHomeSpots[homeIdx % personHomeSpots.length];
        fig.assignedFloor = spot.floorIndex;
        fig.localX = spot.x + (homeIdx >= personHomeSpots.length ? 0.45 : 0);
        fig.localZ = spot.z;
        fig.isHome = true;
        fig.root.scale.setScalar(1.0);
        homeIdx += 1;
      } else {
        const away = personAwaySpots[awayIdx % personAwaySpots.length];
        fig.assignedFloor = -1;
        fig.root.position.copy(away);
        fig.isHome = false;
        fig.root.scale.setScalar(0.84);
        awayIdx += 1;
      }
    });

    // Lumière chaude intérieure
    if (model.nHome > 0 || anyLightsOn) {
      interiorLight.intensity = model.isNight ? 2.5 : anyLightsOn ? 0.95 : 0.55;
    } else {
      interiorLight.intensity = 0;
    }
  }

  function update(elapsed, dt) {
    const smooth = Math.min(1, dt * 8);

    // 1. Animation du toit & de la pile d'étages (Coupe éclatée / filtre d'étage / Toit fermé)
    const targetLift = cutaway ? 1 : 0;
    roofLift += (targetLift - roofLift) * smooth;
    if (roofGroup) {
      roofGroup.position.y = roofLift * 4.2;
      roofGroup.visible = roofLift < 0.96;
    }

    let highestVisibleTopY = 2.6;
    for (const fv of floorVisuals) {
      const hiddenBySlice = cutaway && activeFloor !== null && fv.floorIndex > activeFloor;
      const explodeOffset =
        cutaway && activeFloor === null && floorVisuals.length > 1
          ? fv.floorIndex * 1.05
          : 0;
      const targetY = hiddenBySlice ? fv.baseY + 5.2 : fv.baseY + explodeOffset;
      fv.curY += (targetY - fv.curY) * smooth;
      fv.group.position.y = fv.curY;
      fv.group.visible = !(hiddenBySlice && fv.curY > fv.baseY + 4.4);

      fv.cutawayFrontGroup.visible = cutaway;
      fv.fullFrontGroup.visible = !cutaway;

      if (fv.group.visible) {
        highestVisibleTopY = Math.max(highestVisibleTopY, fv.curY + FLOOR_H + SLAB_H + 0.55);
      }
    }

    // Repère ① suit dynamiquement la hauteur réelle de l'immeuble
    const anchorTargetY = cutaway ? highestVisibleTopY : highestVisibleTopY + 1.0;
    houseAnchor.position.y += (anchorTargetY - houseAnchor.position.y) * smooth;

    // 2. Vagues de chaleur, fenêtres/portes animées & notes Denon
    for (const rv of roomVisuals.values()) {
      for (const rad of rv.radiators) {
        for (const w of rad.waves) {
          if (!w.visible) continue;
          const t = (elapsed * 0.75 + w.userData.phase) % 1;
          w.position.y = w.userData.baseY + t * 0.58;
          w.position.x = Math.sin(elapsed * 5 + w.userData.phase * 10) * 0.04;
          w.material.opacity = Math.sin(t * Math.PI) * 0.82;
        }
      }

      for (const win of rv.windows) {
        const tgt = win.pivot.userData.targetAngle || 0;
        win.pivot.rotation.y += (tgt - win.pivot.rotation.y) * smooth;
        for (const rib of win.ribbons) {
          if (!rib.visible) continue;
          const t = (elapsed * 0.9 + rib.userData.phase) % 1;
          rib.position.z = 0.25 - t * 0.95;
          rib.material.opacity = Math.sin(t * Math.PI) * 0.78;
        }
      }

      for (const door of rv.doors) {
        const tgt = door.pivot.userData.targetAngle ?? door.defaultAngle;
        door.pivot.rotation.y += (tgt - door.pivot.rotation.y) * smooth;
      }

      for (const note of rv.musicNotes) {
        note.visible = rv.mediaPlaying;
        if (!rv.mediaPlaying) continue;
        const t = (elapsed * 0.55 + note.userData.phase) % 1;
        note.position.set(
          note.userData.baseX + Math.sin(t * Math.PI * 2 + note.userData.phase * 8) * 0.3,
          0.72 + t * 1.25,
          note.userData.baseZ + Math.cos(t * Math.PI * 2) * 0.18
        );
        note.rotation.y = elapsed * 1.4;
        note.scale.setScalar(0.75 + Math.sin(t * Math.PI) * 0.45);
      }
    }

    // 3. Boule disco en mode Funky !
    const rdcFloor = floorVisuals[0];
    const rdcY = rdcFloor ? rdcFloor.curY : 0.18;
    discoGroup.visible = funkyMode && cutaway;
    if (discoGroup.visible) {
      discoGroup.position.set(discoHomeSpot.x, rdcY + SLAB_H + 1.42, discoHomeSpot.z);
      discoBall.rotation.y = elapsed * 2.4;
      const hue = (elapsed * 0.35) % 1;
      discoBallMat.emissive.setHSL(hue, 0.9, 0.55);
      discoLight.color.setHSL((hue + 0.33) % 1, 0.95, 0.6);
      discoLight.intensity = 1.65;
    } else {
      discoLight.intensity = 0;
    }

    // 4. Animation des bonhommes (repos vs GROOVE FUNKY TOWN 122 BPM !)
    const bpmRad = (122 / 60) * Math.PI; // 1 demi-cycle par temps
    for (const fig of personFigures) {
      if (!fig.hasPerson) {
        fig.root.visible = false;
        continue;
      }

      if (fig.isHome) {
        const fv = floorVisuals[fig.assignedFloor] || floorVisuals[0];
        if (fv) {
          fig.root.visible = fv.group.visible;
          fig.root.position.set(fig.localX, fv.curY + SLAB_H + 0.05, fig.localZ);
        }
      } else {
        fig.root.visible = true;
      }
      if (!fig.root.visible) continue;

      if (funkyMode) {
        const beat = elapsed * bpmRad + fig.phase;
        const halfBeat = beat * 0.5;
        const bounce = Math.abs(Math.sin(beat));
        const sway = Math.sin(beat);

        // Rebond genoux / hanches + déhanché latéral + twist joyeux
        fig.hips.position.y = 0.33 + bounce * 0.085;
        fig.hips.position.x = sway * 0.055;
        fig.hips.rotation.z = sway * 0.16;
        fig.hips.rotation.y = Math.sin(halfBeat) * 0.52;

        // Jambes qui se dandinent / piétinent en rythme
        fig.leftLeg.rotation.x = Math.sin(beat) * 0.42;
        fig.rightLeg.rotation.x = -Math.sin(beat) * 0.42;
        fig.leftLeg.rotation.z = -Math.max(0, sway) * 0.18;
        fig.rightLeg.rotation.z = Math.max(0, -sway) * 0.18;

        // Chorégraphie disco des bras : alternance bras pointé en l'air / bras sur la hanche
        const rightUp = Math.sin(halfBeat) >= 0;
        const pump = Math.sin(beat * 2) * 0.18;
        const targetLRotZ = rightUp ? 0.55 + pump : 2.35 + pump;
        const targetRRotZ = rightUp ? -2.35 - pump : -0.55 - pump;
        fig.leftArm.rotation.z += (targetLRotZ - fig.leftArm.rotation.z) * Math.min(1, dt * 14);
        fig.rightArm.rotation.z += (targetRRotZ - fig.rightArm.rotation.z) * Math.min(1, dt * 14);
        fig.leftArm.rotation.x = -0.35 + Math.cos(beat) * 0.32;
        fig.rightArm.rotation.x = -0.35 - Math.cos(beat) * 0.32;

        // Hochement de tête dans le rythme
        fig.headGroup.rotation.x = -0.08 + bounce * 0.22;
        fig.headGroup.rotation.z = -sway * 0.14;
      } else {
        // Posture calme naturelle avec respiration subtile
        const idle = Math.sin(elapsed * 1.4 + fig.phase);
        fig.hips.position.y += (0.34 + idle * 0.008 - fig.hips.position.y) * smooth;
        fig.hips.position.x += (0 - fig.hips.position.x) * smooth;
        fig.hips.rotation.z += (0 - fig.hips.rotation.z) * smooth;
        fig.hips.rotation.y += (Math.sin(elapsed * 0.55 + fig.phase) * 0.28 - fig.hips.rotation.y) * smooth;

        fig.leftLeg.rotation.x += (0 - fig.leftLeg.rotation.x) * smooth;
        fig.rightLeg.rotation.x += (0 - fig.rightLeg.rotation.x) * smooth;
        fig.leftLeg.rotation.z += (0 - fig.leftLeg.rotation.z) * smooth;
        fig.rightLeg.rotation.z += (0 - fig.rightLeg.rotation.z) * smooth;

        fig.leftArm.rotation.z += (0.14 - fig.leftArm.rotation.z) * smooth;
        fig.rightArm.rotation.z += (-0.14 - fig.rightArm.rotation.z) * smooth;
        fig.leftArm.rotation.x += (0 - fig.leftArm.rotation.x) * smooth;
        fig.rightArm.rotation.x += (0 - fig.rightArm.rotation.x) * smooth;

        fig.headGroup.rotation.x += (0 - fig.headGroup.rotation.x) * smooth;
        fig.headGroup.rotation.z += (idle * 0.04 - fig.headGroup.rotation.z) * smooth;
      }
    }
  }

  return {
    group,
    anchors: { house: houseAnchor },
    setCutaway,
    setActiveFloor,
    setFunkyMode,
    applyModel,
    update,
  };
}
