import * as THREE from 'three';
import { PALETTE } from './palette.js';

const DEFAULT_AZIMUTH = Math.PI / 4; // 45 deg
const DEFAULT_ELEVATION = Math.atan(1 / Math.sqrt(2)); // ~35.264 deg iso classique
const DEFAULT_ZOOM = 1.0;
const BASE_HALF_SPAN = 14.2;

export const LANDMARK_CAMERA_TARGETS = {
  all: { target: new THREE.Vector3(0.4, 0.6, 0.2), zoom: 1.0 },
  house: { target: new THREE.Vector3(3.2, 1.0, 3.0), zoom: 1.85 },
  energy: { target: new THREE.Vector3(-0.8, 0.8, 6.2), zoom: 1.7 },
  mix: { target: new THREE.Vector3(-6.4, 1.4, 1.2), zoom: 1.6 },
  wind: { target: new THREE.Vector3(4.2, 1.6, -8.8), zoom: 1.6 },
  weather: { target: new THREE.Vector3(-6.2, 1.2, -5.8), zoom: 1.65 },
  system: { target: new THREE.Vector3(9.0, 1.0, 7.0), zoom: 1.85 },
};

export class IsometricWorld {
  constructor(container, { onSelect, onHover } = {}) {
    this.container = container;
    this.onSelect = onSelect || (() => {});
    this.onHover = onHover || (() => {});
    this.webglSupported = true;

    try {
      this.renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      this.webglSupported = false;
      return;
    }

    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    const initW = Math.max(1, container.clientWidth);
    const initH = Math.max(1, container.clientHeight);
    this.renderer.setSize(initW, initH);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();

    const aspect = Math.max(0.5, initW / initH);
    this.camera = new THREE.OrthographicCamera(
      -BASE_HALF_SPAN * aspect,
      BASE_HALF_SPAN * aspect,
      BASE_HALF_SPAN,
      -BASE_HALF_SPAN,
      -80,
      180
    );

    // État caméra courant + cibles d'interpolation
    this.azimuth = DEFAULT_AZIMUTH;
    this.elevation = DEFAULT_ELEVATION;
    this.zoom = DEFAULT_ZOOM;
    this.target = new THREE.Vector3(0.4, 0.6, 0.2);

    this.desiredAzimuth = DEFAULT_AZIMUTH;
    this.desiredElevation = DEFAULT_ELEVATION;
    this.desiredZoom = DEFAULT_ZOOM;
    this.desiredTarget = this.target.clone();

    // Éclairage Areva : soleil latéral net (ombres vers la droite)
    this.hemiLight = new THREE.HemisphereLight(0xd9f4ff, 0x7b9333, 0.85);
    this.scene.add(this.hemiLight);

    this.ambientLight = new THREE.AmbientLight(0xffffff, 0.25);
    this.scene.add(this.ambientLight);

    this.sunLight = new THREE.DirectionalLight(0xfff4d6, 1.55);
    this.sunLight.position.set(-16, 26, 10);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.left = -20;
    this.sunLight.shadow.camera.right = 20;
    this.sunLight.shadow.camera.top = 20;
    this.sunLight.shadow.camera.bottom = -20;
    this.sunLight.shadow.camera.near = 2;
    this.sunLight.shadow.camera.far = 75;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.025;
    this.scene.add(this.sunLight);

    // Groupes & ancres
    this.rootGroup = new THREE.Group();
    this.scene.add(this.rootGroup);
    this.pickables = [];
    this.pinAnchors = new Map();

    // Raycaster & interaction pointeur
    this.raycaster = new THREE.Raycaster();
    this.pointerNdc = new THREE.Vector2();
    this.dragState = null;
    this.hoveredMeta = null;
    this._onWindowResize = () => this.resize();
    this._resizeObserver = null;

    this._bindEvents();
    this._updateCameraTransform();
  }

  registerPickable(obj) {
    this.pickables.push(obj);
  }

  registerPinAnchor(id, obj) {
    this.pinAnchors.set(id, obj);
  }

  focusLandmark(id) {
    const cfg = LANDMARK_CAMERA_TARGETS[id] || LANDMARK_CAMERA_TARGETS.all;
    this.desiredTarget.copy(cfg.target);
    this.desiredZoom = cfg.zoom;
    if (id === 'all') {
      this.desiredAzimuth = DEFAULT_AZIMUTH;
      this.desiredElevation = DEFAULT_ELEVATION;
    }
  }

  resetView() {
    this.focusLandmark('all');
  }

  setAtmosphere({ weatherCode = 'sunny', isNight = false, flash = 0 } = {}) {
    if (!this.webglSupported) return;
    let sunIntensity = 1.55;
    let sunColor = 0xfff4d6;
    let hemiSky = 0xd9f4ff;
    let hemiGround = 0x7b9333;
    let hemiInt = 0.85;
    let ambInt = 0.25;
    let skyTop = PALETTE.skyDayTop;
    let skyBot = PALETTE.skyDayBot;

    if (isNight) {
      sunIntensity = 0.55;
      sunColor = 0x99c4f2;
      hemiSky = 0x3b6391;
      hemiGround = 0x26391e;
      hemiInt = 0.72;
      ambInt = 0.34;
      skyTop = PALETTE.skyNightTop;
      skyBot = PALETTE.skyNightBot;
      this.sunLight.position.set(14, 22, -12);
    } else if (weatherCode === 'thunderstorm') {
      sunIntensity = 0.9 + flash * 1.4;
      sunColor = flash > 0.2 ? 0xe6f6ff : 0xc5d6e3;
      hemiSky = 0x7692a6;
      hemiGround = 0x4e6325;
      hemiInt = 0.75;
      ambInt = 0.3;
      skyTop = flash > 0.2 ? '#7da0b8' : PALETTE.skyStormTop;
      skyBot = flash > 0.2 ? '#b7d0df' : PALETTE.skyStormBot;
      this.sunLight.position.set(-14, 24, 12);
    } else if (weatherCode === 'rainy' || weatherCode === 'pouring' || weatherCode === 'cloudy') {
      sunIntensity = 1.05;
      sunColor = 0xe6eff5;
      hemiSky = 0xb9d0db;
      hemiGround = 0x6a822d;
      hemiInt = 0.92;
      ambInt = 0.32;
      skyTop = PALETTE.skyRainTop;
      skyBot = PALETTE.skyRainBot;
      this.sunLight.position.set(-15, 25, 11);
    } else {
      this.sunLight.position.set(-16, 26, 10);
    }

    this.sunLight.intensity = sunIntensity;
    this.sunLight.color.setHex(sunColor);
    this.hemiLight.color.setHex(hemiSky);
    this.hemiLight.groundColor.setHex(hemiGround);
    this.hemiLight.intensity = hemiInt;
    this.ambientLight.intensity = ambInt;

    this.container.style.background = `linear-gradient(180deg, ${skyTop} 0%, ${skyBot} 100%)`;
  }

  getProjectedPins() {
    if (!this.webglSupported) return [];
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    const out = [];
    const vec = new THREE.Vector3();
    for (const [id, anchor] of this.pinAnchors.entries()) {
      anchor.getWorldPosition(vec);
      vec.project(this.camera);
      const visible = vec.z >= -1 && vec.z <= 1;
      out.push({
        id,
        x: (vec.x * 0.5 + 0.5) * w,
        y: (-vec.y * 0.5 + 0.5) * h,
        visible,
      });
    }
    return out;
  }

  resize() {
    if (!this.webglSupported) return;
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    const aspect = w / h;
    const halfH = BASE_HALF_SPAN / this.zoom;
    const halfW = halfH * aspect;
    this.camera.left = -halfW;
    this.camera.right = halfW;
    this.camera.top = halfH;
    this.camera.bottom = -halfH;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  _updateCameraTransform() {
    const dist = 42;
    const cosE = Math.cos(this.elevation);
    const cx = this.target.x + dist * cosE * Math.sin(this.azimuth);
    const cy = this.target.y + dist * Math.sin(this.elevation);
    const cz = this.target.z + dist * cosE * Math.cos(this.azimuth);
    this.camera.position.set(cx, cy, cz);
    this.camera.lookAt(this.target);

    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    const aspect = w / h;
    const halfH = BASE_HALF_SPAN / this.zoom;
    const halfW = halfH * aspect;
    this.camera.left = -halfW;
    this.camera.right = halfW;
    this.camera.top = halfH;
    this.camera.bottom = -halfH;
    this.camera.updateProjectionMatrix();
  }

  update(dt) {
    if (!this.webglSupported) return;
    const k = 1 - Math.exp(-Math.min(0.1, dt) * 9);
    this.azimuth += (this.desiredAzimuth - this.azimuth) * k;
    this.elevation += (this.desiredElevation - this.elevation) * k;
    this.zoom += (this.desiredZoom - this.zoom) * k;
    this.target.lerp(this.desiredTarget, k);
    this._updateCameraTransform();
  }

  render() {
    if (!this.webglSupported) return;
    this.renderer.render(this.scene, this.camera);
  }

  _pickAt(clientX, clientY) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    const hits = this.raycaster.intersectObjects(this.pickables, true);
    for (const hit of hits) {
      let cur = hit.object;
      while (cur) {
        if (cur.userData && cur.userData.landmarkId) {
          return {
            landmarkId: cur.userData.landmarkId,
            roomSlug: cur.userData.roomSlug || null,
          };
        }
        cur = cur.parent;
      }
    }
    return null;
  }

  _bindEvents() {
    const dom = this.renderer.domElement;

    dom.addEventListener('contextmenu', (e) => e.preventDefault());

    dom.addEventListener('pointerdown', (e) => {
      this.dragState = {
        id: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        lastX: e.clientX,
        lastY: e.clientY,
        moved: 0,
        mode: e.button === 2 || e.shiftKey ? 'pan' : 'orbit',
      };
      dom.setPointerCapture(e.pointerId);
    });

    dom.addEventListener('pointermove', (e) => {
      if (this.dragState && this.dragState.id === e.pointerId) {
        const dx = e.clientX - this.dragState.lastX;
        const dy = e.clientY - this.dragState.lastY;
        this.dragState.moved += Math.hypot(dx, dy);
        this.dragState.lastX = e.clientX;
        this.dragState.lastY = e.clientY;

        if (this.dragState.mode === 'pan') {
          const panScale = (BASE_HALF_SPAN / this.zoom) * 0.0032;
          const right = new THREE.Vector3(
            Math.cos(this.azimuth),
            0,
            -Math.sin(this.azimuth)
          );
          const forward = new THREE.Vector3(
            -Math.sin(this.azimuth),
            0,
            -Math.cos(this.azimuth)
          );
          this.desiredTarget.addScaledVector(right, -dx * panScale);
          this.desiredTarget.addScaledVector(forward, dy * panScale);
          this.desiredTarget.x = Math.max(-10, Math.min(10, this.desiredTarget.x));
          this.desiredTarget.z = Math.max(-10, Math.min(10, this.desiredTarget.z));
        } else {
          this.desiredAzimuth -= dx * 0.006;
          this.desiredElevation = Math.max(
            0.38,
            Math.min(1.02, this.desiredElevation + dy * 0.0045)
          );
        }
        return;
      }

      const meta = this._pickAt(e.clientX, e.clientY);
      const prevKey = this.hoveredMeta ? `${this.hoveredMeta.landmarkId}:${this.hoveredMeta.roomSlug}` : '';
      const nextKey = meta ? `${meta.landmarkId}:${meta.roomSlug}` : '';
      dom.style.cursor = meta ? 'pointer' : 'grab';
      if (prevKey !== nextKey) {
        this.hoveredMeta = meta;
        this.onHover(meta);
      }
    });

    const endPointer = (e) => {
      if (!this.dragState || this.dragState.id !== e.pointerId) return;
      const wasClick = this.dragState.moved < 5;
      this.dragState = null;
      if (dom.hasPointerCapture(e.pointerId)) {
        dom.releasePointerCapture(e.pointerId);
      }
      if (wasClick && e.type === 'pointerup' && e.button === 0) {
        const meta = this._pickAt(e.clientX, e.clientY);
        if (meta) {
          this.onSelect(meta);
        }
      }
    };

    dom.addEventListener('pointerup', endPointer);
    dom.addEventListener('pointercancel', endPointer);

    dom.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        const factor = Math.exp(-e.deltaY * 0.0011);
        this.desiredZoom = Math.max(0.62, Math.min(2.4, this.desiredZoom * factor));
      },
      { passive: false }
    );

    window.addEventListener('resize', this._onWindowResize);
    if (typeof ResizeObserver !== 'undefined') {
      this._resizeObserver = new ResizeObserver(() => this.resize());
      this._resizeObserver.observe(this.container);
    }
  }

  dispose() {
    if (!this.webglSupported) return;
    window.removeEventListener('resize', this._onWindowResize);
    if (this._resizeObserver) {
      this._resizeObserver.disconnect();
      this._resizeObserver = null;
    }
    if (this.renderer) {
      this.renderer.dispose();
      if (this.renderer.domElement?.parentNode) {
        this.renderer.domElement.parentNode.removeChild(this.renderer.domElement);
      }
    }
  }
}
