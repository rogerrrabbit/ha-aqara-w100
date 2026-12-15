import * as THREE from 'three';
import { PALETTE, toonMat, addInkEdges } from './palette.js';

/**
 * Courbe de la côte de la baie nord-est : pour un X donné (-14..+14),
 * tout point avec Z < bayCoastZ(x) est dans la mer.
 */
export function bayCoastZ(x) {
  // Baie plus profonde côté haut-droite (+x, -z) comme sur la photo Areva
  if (x < -10.5) return -14.5;
  const t = (x + 10.5) / 24.5;
  return -13.6 + 10.2 * Math.pow(t, 1.35) + Math.sin(t * Math.PI * 1.4) * 1.1;
}

export function buildTerrain() {
  const group = new THREE.Group();

  // 1. Socle géologique en 3 strates (coupe de maquette propre)
  const size = 28;
  const half = size / 2;

  const deepGeo = new THREE.BoxGeometry(size, 1.3, size);
  const deepMesh = new THREE.Mesh(deepGeo, toonMat(PALETTE.soilDeep));
  deepMesh.position.y = -1.25;
  deepMesh.receiveShadow = true;
  addInkEdges(deepMesh, 40, PALETTE.ink, 0.55);
  group.add(deepMesh);

  const midGeo = new THREE.BoxGeometry(size, 0.45, size);
  const midMesh = new THREE.Mesh(midGeo, toonMat(PALETTE.soilTop));
  midMesh.position.y = -0.375;
  midMesh.receiveShadow = true;
  addInkEdges(midMesh, 40, PALETTE.ink, 0.55);
  group.add(midMesh);

  // 2. Plan d'eau de la baie (couche légèrement sous le niveau de l'herbe)
  const waterGeo = new THREE.BoxGeometry(size - 0.04, 0.28, size - 0.04);
  const waterMat = toonMat(PALETTE.water);
  const waterMesh = new THREE.Mesh(waterGeo, waterMat);
  waterMesh.position.y = -0.15;
  waterMesh.receiveShadow = true;
  group.add(waterMesh);

  // Bordure de rive claire sur l'eau
  const coastRimPts = [];
  for (let i = 0; i <= 32; i++) {
    const x = -11.5 + (i / 32) * 25.5;
    const z = Math.min(half, Math.max(-half, bayCoastZ(x)));
    coastRimPts.push(new THREE.Vector2(x, z));
  }

  // 3. Presqu'île d'herbe découpée (Shape extrudée sur XZ)
  // On trace le contour terrestre : bord ouest -> sud -> est -> courbe de côte -> nord-ouest
  const landShape = new THREE.Shape();
  landShape.moveTo(-half, half); // (-14, +14)
  landShape.lineTo(half, half); // (+14, +14)
  landShape.lineTo(half, bayCoastZ(half)); // (+14, coastZ)
  for (let i = 32; i >= 0; i--) {
    const pt = coastRimPts[i];
    landShape.lineTo(pt.x, pt.y);
  }
  landShape.lineTo(-half, -half); // (-14, -14)
  landShape.closePath();

  const landGeo = new THREE.ExtrudeGeometry(landShape, {
    depth: 0.24,
    bevelEnabled: false,
    curveSegments: 24,
  });
  // ExtrudeGeometry est dans XY avec +Z depth -> on tourne +90deg autour de X
  // Attention : rotateX(Math.PI / 2) envoie (x, y, z) -> (x, -z, y)
  // Donc y dans Shape devient +Z monde, et depth +z devient -Y !
  landGeo.rotateX(Math.PI / 2);
  landGeo.translate(0, 0.14, 0);

  const landMesh = new THREE.Mesh(landGeo, toonMat(PALETTE.grass));
  landMesh.receiveShadow = true;
  addInkEdges(landMesh, 32, PALETTE.ink, 0.6);
  group.add(landMesh);

  // Liseré sable / berge clair le long de la baie
  const beachCurvePts = coastRimPts.map((p) => new THREE.Vector3(p.x, 0.015, p.y));
  const beachCurve = new THREE.CatmullRomCurve3(beachCurvePts);
  const beachGeo = new THREE.TubeGeometry(beachCurve, 44, 0.28, 6, false);
  beachGeo.scale(1, 0.18, 1);
  const beachMesh = new THREE.Mesh(beachGeo, toonMat(PALETTE.waterShallow));
  beachMesh.receiveShadow = true;
  group.add(beachMesh);

  // 4. Rivière sinueuse contournant la presqu'île centrale (hommage au méandre Areva)
  const riverPts = [
    new THREE.Vector3(-13.8, 0.03, -8.5),
    new THREE.Vector3(-11.4, 0.03, -2.5),
    new THREE.Vector3(-11.6, 0.03, 4.2),
    new THREE.Vector3(-8.4, 0.03, 9.8),
    new THREE.Vector3(-2.6, 0.03, 12.2),
    new THREE.Vector3(2.8, 0.03, 13.8),
  ];
  const riverCurve = new THREE.CatmullRomCurve3(riverPts);
  const riverGeo = new THREE.TubeGeometry(riverCurve, 64, 0.78, 8, false);
  riverGeo.scale(1, 0.1, 1);
  const riverMat = toonMat(PALETTE.water);
  const riverMesh = new THREE.Mesh(riverGeo, riverMat);
  riverMesh.position.y = 0.115;
  riverMesh.receiveShadow = true;
  group.add(riverMesh);

  // Berge claire de la rivière
  const bankGeo = new THREE.TubeGeometry(riverCurve, 64, 0.96, 8, false);
  bankGeo.scale(1, 0.08, 1);
  const bankMesh = new THREE.Mesh(bankGeo, toonMat(PALETTE.grassLight));
  bankMesh.position.y = 0.095;
  bankMesh.receiveShadow = true;
  group.add(bankMesh);

  // Petit îlot vert dans le méandre gauche (exact clin d'œil Areva)
  const isletGeo = new THREE.CylinderGeometry(0.95, 1.05, 0.14, 14);
  isletGeo.scale(0.65, 1, 1.45);
  const islet = new THREE.Mesh(isletGeo, toonMat(PALETTE.grassLight));
  islet.position.set(-11.8, 0.13, 0.8);
  islet.rotation.y = 0.25;
  islet.receiveShadow = true;
  addInkEdges(islet, 28, PALETTE.ink, 0.55);
  group.add(islet);

  // 5. Petit pont blanc enjambant la rivière vers le sud
  const bridge = new THREE.Group();
  const deckGeo = new THREE.BoxGeometry(2.1, 0.14, 1.15);
  const deck = new THREE.Mesh(deckGeo, toonMat(PALETTE.cream));
  deck.position.y = 0.24;
  deck.castShadow = true;
  deck.receiveShadow = true;
  addInkEdges(deck, 20);
  bridge.add(deck);
  for (const sz of [-0.52, 0.52]) {
    const rail = new THREE.Mesh(
      new THREE.BoxGeometry(2.1, 0.22, 0.08),
      toonMat(PALETTE.stone)
    );
    rail.position.set(0, 0.4, sz);
    rail.castShadow = true;
    addInkEdges(rail, 20);
    bridge.add(rail);
  }
  bridge.position.set(-7.6, 0.05, 10.2);
  bridge.rotation.y = -0.65;
  group.add(bridge);

  // 6. Chemins gravillonnés & dalles paysagères douces
  const pathPts = [
    new THREE.Vector3(-8.2, 0.16, 10.6),
    new THREE.Vector3(-4.2, 0.16, 7.6),
    new THREE.Vector3(0.4, 0.16, 5.8),
    new THREE.Vector3(3.2, 0.16, 6.2),
    new THREE.Vector3(7.4, 0.16, 7.0),
  ];
  const pathCurve = new THREE.CatmullRomCurve3(pathPts);
  const pathGeo = new THREE.TubeGeometry(pathCurve, 40, 0.42, 6, false);
  pathGeo.scale(1, 0.08, 1);
  const pathMesh = new THREE.Mesh(pathGeo, toonMat(PALETTE.sandPath));
  pathMesh.position.y = 0.14;
  pathMesh.receiveShadow = true;
  group.add(pathMesh);

  // Petites touches de relief de pelouse (collines ultra-douces style maquette)
  const meadowPatches = [
    { x: 0.5, z: -1.5, rx: 3.4, rz: 2.2, col: PALETTE.grassLight },
    { x: 8.6, z: 3.2, rx: 2.6, rz: 2.2, col: PALETTE.grassLight },
    { x: -5.2, z: -5.4, rx: 3.2, rz: 2.4, col: PALETTE.grassDark },
  ];
  for (const mp of meadowPatches) {
    const patchGeo = new THREE.CylinderGeometry(mp.rx, mp.rx * 1.05, 0.05, 18);
    patchGeo.scale(1, 1, mp.rz / mp.rx);
    const patch = new THREE.Mesh(patchGeo, toonMat(mp.col));
    patch.position.set(mp.x, 0.145, mp.z);
    patch.receiveShadow = true;
    group.add(patch);
  }

  // 7. Vagues / miroitement animé sur la baie
  const ripples = [];
  const rippleGeo = new THREE.BoxGeometry(1.1, 0.02, 0.08);
  const rippleMat = new THREE.MeshBasicMaterial({
    color: PALETTE.waterReflect,
    transparent: true,
    opacity: 0.48,
  });
  const rippleCoords = [
    [-2.5, -11.5],
    [1.2, -12.4],
    [5.8, -11.2],
    [10.2, -10.5],
    [7.5, -5.6],
    [11.8, -4.4],
  ];
  for (const [rx, rz] of rippleCoords) {
    const r = new THREE.Mesh(rippleGeo, rippleMat);
    r.position.set(rx, 0.01, rz);
    r.userData.baseX = rx;
    r.userData.phase = rx * 0.7 + rz * 0.3;
    group.add(r);
    ripples.push(r);
  }

  function update(elapsed) {
    for (const r of ripples) {
      r.position.x = r.userData.baseX + Math.sin(elapsed * 0.9 + r.userData.phase) * 0.25;
    }
  }

  return { group, update };
}
