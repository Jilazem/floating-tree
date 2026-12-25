import * as THREE from "three";

// Shared scene directions (defined once so every module agrees).
export const SUN_DIR = new THREE.Vector3(-0.62, 0.10, -0.52).normalize();
export const WIND_DIR = new THREE.Vector3(0.85, 0, 0.22).normalize();

export const DEFAULT_VIEW = {
  target: new THREE.Vector3(0, 5.0, 0),
  radius: 21,
  theta: 0.55,
  phi: THREE.MathUtils.degToRad(78),
};

// Headless-safe canvas helper. In node / vitest document is undefined, so the
// procedural texture builders no-op and return bare THREE.Texture objects.
export function makeCanvas(w, h) {
  if (typeof document === "undefined") return null;
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
}

export function createWorld(options = {}) {
  const headless = options && options.headless === true;

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(new THREE.Color(0.97, 0.69, 0.43), 34, 165);

  const camera = new THREE.PerspectiveCamera(48, 1280 / 800, 0.1, 600);
  camera.isCamera = true;

  const hemi = new THREE.HemisphereLight(
    new THREE.Color("#ffd9a0"),
    new THREE.Color("#261d33"),
    0.62
  );
  hemi.position.set(0, 30, 0);

  const sun = new THREE.DirectionalLight(new THREE.Color("#ffd49a"), 1.20);
  sun.position.copy(SUN_DIR).multiplyScalar(45);
  sun.target.position.set(0, 4.0, 0);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.left = -12;
  sun.shadow.camera.right = 12;
  sun.shadow.camera.top = 12;
  sun.shadow.camera.bottom = -12;
  sun.shadow.camera.near = 0.5;
  sun.shadow.camera.far = 120;
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.02;
  sun.shadow.camera.updateProjectionMatrix();

  const fill = new THREE.DirectionalLight(new THREE.Color("#6878b8"), 0.32);
  fill.position.set(18, 14, 22);
  fill.target.position.set(0, 4.0, 0);

  scene.add(hemi, sun, sun.target, fill, fill.target);

  const lights = { hemi, sun, fill };

  let renderer;
  if (headless) {
    renderer = {
      render() {},
      setSize() {},
      shadowMap: {},
      domElement: {
        addEventListener() {},
        removeEventListener() {},
        style: {},
        getBoundingClientRect: () => ({ left: 0, top: 0, width: 1, height: 1 }),
        clientWidth: 1,
        clientHeight: 1,
      },
    };
  } else {
    renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: "high-performance",
    });
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    const w = typeof window !== "undefined" ? window.innerWidth : 1280;
    const h = typeof window !== "undefined" ? window.innerHeight : 800;
    const dpr =
      typeof window !== "undefined"
        ? Math.min(window.devicePixelRatio || 1, 2)
        : 1;
    renderer.setPixelRatio(dpr);
    renderer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    const app =
      typeof document !== "undefined" ? document.getElementById("app") : null;
    if (app) app.appendChild(renderer.domElement);
  }

  const controls = {
    target: DEFAULT_VIEW.target.clone(),
    radius: DEFAULT_VIEW.radius,
    theta: DEFAULT_VIEW.theta,
    phi: DEFAULT_VIEW.phi,
    minRadius: 9,
    maxRadius: 45,
    minPhi: THREE.MathUtils.degToRad(20),
    maxPhi: THREE.MathUtils.degToRad(100),

    update() {
      this.radius = THREE.MathUtils.clamp(
        this.radius,
        this.minRadius,
        this.maxRadius
      );
      this.phi = THREE.MathUtils.clamp(this.phi, this.minPhi, this.maxPhi);
      const sp = Math.sin(this.phi);
      const cp = Math.cos(this.phi);
      camera.position.set(
        this.target.x + this.radius * sp * Math.sin(this.theta),
        this.target.y + this.radius * cp,
        this.target.z + this.radius * sp * Math.cos(this.theta)
      );
      camera.lookAt(this.target);
      camera.updateMatrixWorld();
    },

    reset() {
      this.target.copy(DEFAULT_VIEW.target);
      this.radius = DEFAULT_VIEW.radius;
      this.theta = DEFAULT_VIEW.theta;
      this.phi = DEFAULT_VIEW.phi;
      this.update();
    },

    // DOM listeners are attached lazily here, never inside createWorld itself.
    connect(el) {
      if (!el || typeof el.addEventListener !== "function") return;
      if (el.style) el.style.touchAction = "none";

      const pointers = new Map();
      let dragging = false;
      let lastX = 0;
      let lastY = 0;
      let pinchDist = 0;

      const getDistance = () => {
        const pts = Array.from(pointers.values());
        if (pts.length < 2) return 0;
        const dx = pts[0].x - pts[1].x;
        const dy = pts[0].y - pts[1].y;
        return Math.hypot(dx, dy);
      };

      const onPointerDown = (e) => {
        pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (pointers.size === 1) {
          dragging = true;
          lastX = e.clientX;
          lastY = e.clientY;
          pinchDist = 0;
        } else if (pointers.size === 2) {
          dragging = false;
          pinchDist = getDistance();
        }
        if (typeof el.setPointerCapture === "function") {
          try {
            el.setPointerCapture(e.pointerId);
          } catch (_) {}
        }
      };

      const onPointerMove = (e) => {
        if (!pointers.has(e.pointerId)) return;
        pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (pointers.size >= 2) {
          const d = getDistance();
          if (pinchDist > 0 && d > 0) {
            this.radius *= pinchDist / d;
            pinchDist = d;
            this.update();
          }
          if (e.preventDefault) e.preventDefault();
          return;
        }
        if (dragging) {
          const dx = e.clientX - lastX;
          const dy = e.clientY - lastY;
          lastX = e.clientX;
          lastY = e.clientY;
          this.theta -= dx * 0.006;
          this.phi -= dy * 0.006;
          this.update();
          if (e.preventDefault) e.preventDefault();
        }
      };

      const onPointerUp = (e) => {
        pointers.delete(e.pointerId);
        if (pointers.size < 2) pinchDist = 0;
        if (pointers.size === 0) dragging = false;
        if (pointers.size === 1) {
          const p = pointers.values().next().value;
          dragging = true;
          lastX = p.x;
          lastY = p.y;
        }
      };

      const onWheel = (e) => {
        if (e.preventDefault) e.preventDefault();
        const dy = typeof e.deltaY === "number" ? e.deltaY : 0;
        this.radius *= Math.exp(dy * 0.0012);
        this.update();
      };

      el.addEventListener("pointerdown", onPointerDown);
      el.addEventListener("pointermove", onPointerMove);
      el.addEventListener("pointerup", onPointerUp);
      el.addEventListener("pointercancel", onPointerUp);
      el.addEventListener("pointerleave", onPointerUp);
      el.addEventListener("wheel", onWheel, { passive: false });
    },
  };

  controls.update();

  return { scene, camera, renderer, controls, lights };
}
