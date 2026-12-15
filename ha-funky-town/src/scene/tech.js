import * as THREE from 'three';
import { PALETTE, toonMat, addInkEdges, addHullOutline, tagInteractive } from './palette.js';

/**
 * Infrastructure Domotique & Système ('system') — Avant-droit du diorama :
 * - Mât Fibre Bbox avec anneaux d'ondes WAN pulsants
 * - Kiosque technique RPi + Zigbee2MQTT + Mosquitto/SSH (LEDs de statut + paquets radio Zigbee)
 * - Parabole Cloud Sauvegardes / OneDrive
 * - Balise d'alerte flottante si alertes actives
 */
export function buildTechInfra() {
  const group = new THREE.Group();
  const origin = new THREE.Vector3(9.0, 0.14, 7.0);
  group.position.copy(origin);

  // Dalle technique
  const pad = new THREE.Mesh(
    new THREE.BoxGeometry(3.4, 0.08, 2.8),
    toonMat(PALETTE.stone)
  );
  pad.position.y = 0.04;
  pad.receiveShadow = true;
  addInkEdges(pad, 26);
  group.add(pad);

  // Kiosque RPi + Zigbee2MQTT (style petit poste vert/crème Areva)
  const kiosk = new THREE.Mesh(
    new THREE.BoxGeometry(1.3, 1.0, 1.05),
    toonMat(PALETTE.cream)
  );
  kiosk.position.set(-0.65, 0.54, -0.35);
  kiosk.castShadow = true;
  kiosk.receiveShadow = true;
  addInkEdges(kiosk, 24);
  group.add(kiosk);

  const kioskRoof = new THREE.Mesh(
    new THREE.BoxGeometry(1.42, 0.14, 1.18),
    toonMat(PALETTE.okGreen)
  );
  kioskRoof.position.set(-0.65, 1.1, -0.35);
  kioskRoof.castShadow = true;
  addInkEdges(kioskRoof, 24);
  group.add(kioskRoof);

  // 3 voyants LED sur la façade avant du kiosque (RPi Alim, Z2M, Mosquitto/SSH)
  const ledMats = [
    new THREE.MeshBasicMaterial({ color: PALETTE.okGreen }),
    new THREE.MeshBasicMaterial({ color: PALETTE.okGreen }),
    new THREE.MeshBasicMaterial({ color: PALETTE.okGreen }),
  ];
  ledMats.forEach((mat, i) => {
    const led = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 0.06), mat);
    led.position.set(-0.98 + i * 0.32, 0.65, 0.2);
    group.add(led);
  });

  // Mât Bbox WAN
  const wanMast = new THREE.Mesh(
    new THREE.CylinderGeometry(0.06, 0.09, 2.2, 12),
    toonMat(0xf4f1e6)
  );
  wanMast.position.set(0.85, 1.14, -0.5);
  wanMast.castShadow = true;
  addHullOutline(wanMast, 0.02, PALETTE.ink);
  group.add(wanMast);

  const wanTipMat = new THREE.MeshBasicMaterial({ color: PALETTE.electricCyan });
  const wanTip = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), wanTipMat);
  wanTip.position.set(0.85, 2.28, -0.5);
  addHullOutline(wanTip, 0.018, PALETTE.ink);
  group.add(wanTip);

  // Anneaux d'ondes WAN pulsants
  const wanRings = [];
  for (let i = 0; i < 3; i++) {
    const rMat = new THREE.MeshBasicMaterial({
      color: PALETTE.electricCyan,
      transparent: true,
      opacity: 0.7,
      side: THREE.DoubleSide,
    });
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.22, 0.28, 22), rMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(0.85, 2.28, -0.5);
    ring.userData.phase = i / 3;
    group.add(ring);
    wanRings.push(ring);
  }

  // Parabole Cloud / Sauvegardes OneDrive
  const dishStand = new THREE.Mesh(
    new THREE.CylinderGeometry(0.06, 0.08, 0.55, 10),
    toonMat(PALETTE.darkSteel)
  );
  dishStand.position.set(0.65, 0.32, 0.68);
  group.add(dishStand);

  const dish = new THREE.Mesh(
    new THREE.SphereGeometry(0.42, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.42),
    toonMat(0xf5f2e8)
  );
  dish.position.set(0.65, 0.72, 0.68);
  dish.rotation.x = 0.75;
  dish.rotation.z = -0.35;
  dish.castShadow = true;
  addHullOutline(dish, 0.02, PALETTE.ink);
  group.add(dish);

  const backupLedMat = new THREE.MeshBasicMaterial({ color: PALETTE.okGreen });
  const backupLed = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 8), backupLedMat);
  backupLed.position.set(0.65, 0.92, 0.68);
  group.add(backupLed);

  // Paquets radio Zigbee du kiosque vers La Domaniale
  const zigbeeCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.65, 1.15, -0.35),
    new THREE.Vector3(-3.0, 1.6, -2.0),
    new THREE.Vector3(-5.7, 1.1, -4.4),
  ]);
  const z2mPackets = [];
  const pktGeo = new THREE.SphereGeometry(0.075, 8, 8);
  const pktMat = new THREE.MeshBasicMaterial({ color: 0xf4b63d });
  for (let i = 0; i < 2; i++) {
    const p = new THREE.Mesh(pktGeo, pktMat);
    p.userData.phase = i * 0.5;
    group.add(p);
    z2mPackets.push(p);
  }

  // Balise d'alerte flottante au-dessus du poste système
  const alertDiamondMat = new THREE.MeshBasicMaterial({ color: PALETTE.warnAmber });
  const alertDiamond = new THREE.Mesh(new THREE.OctahedronGeometry(0.28, 0), alertDiamondMat);
  alertDiamond.position.set(0, 2.75, 0.15);
  addInkEdges(alertDiamond, 15);
  alertDiamond.visible = false;
  group.add(alertDiamond);

  const sysAnchor = new THREE.Object3D();
  sysAnchor.position.set(0, 2.8, 0);
  group.add(sysAnchor);
  tagInteractive(group, { landmarkId: 'system' });

  let wanOnline = true;
  let z2mOnline = true;
  let hasAlerts = false;

  function applyModel(model) {
    wanOnline = model.wanOk !== false;
    z2mOnline = model.z2mOk !== false;
    hasAlerts = (model.alerts || []).length > 0;
    const hasCritical = (model.alerts || []).some((a) => !a.warn);

    ledMats[0].color.setHex(model.rpiPowerOk === false ? PALETTE.alertRed : PALETTE.okGreen);
    ledMats[1].color.setHex(model.z2mOk === false ? PALETTE.alertRed : PALETTE.okGreen);
    ledMats[2].color.setHex(
      model.mosqUp === false || model.sshUp === false ? PALETTE.warnAmber : PALETTE.okGreen
    );

    wanTipMat.color.setHex(wanOnline ? PALETTE.electricCyan : PALETTE.alertRed);

    const backupOk = !model.onedrive || model.onedrive === 'normal';
    backupLedMat.color.setHex(backupOk ? PALETTE.okGreen : PALETTE.warnAmber);

    alertDiamond.visible = hasAlerts;
    alertDiamondMat.color.setHex(hasCritical ? PALETTE.alertRed : PALETTE.warnAmber);
  }

  function update(elapsed) {
    // Ondes WAN
    for (const ring of wanRings) {
      ring.visible = wanOnline;
      if (!wanOnline) continue;
      const t = (elapsed * 0.55 + ring.userData.phase) % 1;
      const s = 0.6 + t * 2.4;
      ring.scale.setScalar(s);
      ring.material.opacity = (1 - t) * 0.72;
    }

    // Paquets Zigbee2MQTT vers La Domaniale
    for (const pkt of z2mPackets) {
      pkt.visible = z2mOnline;
      if (!z2mOnline) continue;
      const t = (elapsed * 0.42 + pkt.userData.phase) % 1;
      zigbeeCurve.getPoint(t, pkt.position);
    }

    // Balise d'alerte flottante
    if (alertDiamond.visible) {
      alertDiamond.position.y = 2.65 + Math.sin(elapsed * 3.1) * 0.16;
      alertDiamond.rotation.y = elapsed * 2.0;
    }
  }

  return {
    group,
    anchors: { system: sysAnchor },
    applyModel,
    update,
  };
}
