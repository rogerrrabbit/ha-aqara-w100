import * as THREE from 'three';

export const PALETTE = {
  // Ciel (gradient CSS & fog)
  skyDayTop: '#249EC1',
  skyDayBot: '#73D6EA',
  skyRainTop: '#5E8599',
  skyRainBot: '#9CB8C6',
  skyStormTop: '#364A5E',
  skyStormBot: '#6E8594',
  skyDuskTop: '#4E5D8A',
  skyDuskBot: '#D88E68',
  skyNightTop: '#0F2235',
  skyNightBot: '#214563',

  // Terrain & Eau (Areva 2005)
  grass: 0x8ba839,
  grassLight: 0x9db948,
  grassDark: 0x6f8b29,
  soilTop: 0xc2b07e,
  soilDeep: 0x8c7855,
  sandPath: 0xddd4b6,
  water: 0x4f7e94,
  waterShallow: 0x70a0b4,
  waterReflect: 0xb7d8e2,

  // Architecture & Encre
  ink: 0x263223,
  cream: 0xece6d2,
  stone: 0xd4ccb6,
  concrete: 0xb8b3a2,
  terracotta: 0xc45e43,
  terracottaDark: 0x9b4530,
  wood: 0x996b45,
  floorSalon: 0xefe5c8,
  floorCuisine: 0xe2ebdf,
  floorChambre: 0xe6e0ea,

  // Énergie & Statuts sémantiques
  heatCoral: 0xe85d3f,
  heatGlow: 0xff8f52,
  coolBlue: 0x5ec2eb,
  okGreen: 0x4ea348,
  warnAmber: 0xe7a228,
  alertRed: 0xd84135,
  electricCyan: 0x25c6e8,
  turbineRed: 0xc74338,
  turbineBlue: 0x2f6ba8,
  darkSteel: 0x3b483d,
};

let sharedGradientMap = null;

/**
 * GradientMap 4 paliers nette (NearestFilter, sans mipmaps) pour un cel-shading
 * proche des aplats de l'illustration Areva 2005.
 */
export function getToonGradient() {
  if (sharedGradientMap) return sharedGradientMap;
  const bands = [148, 194, 232, 255];
  const data = new Uint8Array(bands.length * 4);
  for (let i = 0; i < bands.length; i++) {
    const v = bands[i];
    data[i * 4] = v;
    data[i * 4 + 1] = v;
    data[i * 4 + 2] = v;
    data[i * 4 + 3] = 255;
  }
  const tex = new THREE.DataTexture(data, bands.length, 1, THREE.RGBAFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  sharedGradientMap = tex;
  return tex;
}

export function toonMat(hex, opts = {}) {
  return new THREE.MeshToonMaterial({
    color: hex,
    gradientMap: getToonGradient(),
    ...opts,
  });
}

/**
 * Arêtes nettes pour les volumes architecturaux (murs, toits, cabines).
 */
export function addInkEdges(mesh, thresholdAngle = 26, color = PALETTE.ink, opacity = 0.72) {
  const edgesGeo = new THREE.EdgesGeometry(mesh.geometry, thresholdAngle);
  const lineMat = new THREE.LineBasicMaterial({
    color,
    transparent: opacity < 1,
    opacity,
  });
  const lines = new THREE.LineSegments(edgesGeo, lineMat);
  lines.renderOrder = 1;
  mesh.add(lines);
  return lines;
}

/**
 * Coque d'encre extrudée le long des normales moyennées par position.
 * Évite les fissures sur les cylindres, LatheGeometry, sphères et nuages.
 */
export function addHullOutline(mesh, thickness = 0.045, color = PALETTE.ink) {
  const src = mesh.geometry;
  const geom = src.clone();
  const posAttr = geom.attributes.position;
  if (!posAttr) return null;

  if (!geom.attributes.normal) {
    geom.computeVertexNormals();
  }
  const normAttr = geom.attributes.normal;

  const accum = new Map();
  const keyOf = (i) =>
    `${posAttr.getX(i).toFixed(4)}_${posAttr.getY(i).toFixed(4)}_${posAttr.getZ(i).toFixed(4)}`;

  for (let i = 0; i < posAttr.count; i++) {
    const k = keyOf(i);
    let acc = accum.get(k);
    if (!acc) {
      acc = new THREE.Vector3();
      accum.set(k, acc);
    }
    acc.x += normAttr.getX(i);
    acc.y += normAttr.getY(i);
    acc.z += normAttr.getZ(i);
  }

  for (let i = 0; i < posAttr.count; i++) {
    const avg = accum.get(keyOf(i)).clone();
    if (avg.lengthSq() > 1e-8) {
      avg.normalize();
      posAttr.setXYZ(
        i,
        posAttr.getX(i) + avg.x * thickness,
        posAttr.getY(i) + avg.y * thickness,
        posAttr.getZ(i) + avg.z * thickness
      );
    }
  }
  posAttr.needsUpdate = true;

  const outlineMat = new THREE.MeshBasicMaterial({
    color,
    side: THREE.BackSide,
  });
  const outlineMesh = new THREE.Mesh(geom, outlineMat);
  outlineMesh.castShadow = false;
  outlineMesh.receiveShadow = false;
  mesh.add(outlineMesh);
  return outlineMesh;
}

export function tagInteractive(object3d, meta) {
  object3d.traverse((child) => {
    child.userData = { ...child.userData, ...meta };
  });
}
