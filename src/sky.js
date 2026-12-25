import * as THREE from "three";
import { SUN_DIR, makeCanvas } from "./world.js";

const DOME_VERT = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const DOME_FRAG = /* glsl */ `
  precision highp float;
  uniform vec3 cTop;
  uniform vec3 cMid;
  uniform vec3 cLow;
  uniform vec3 uSunDir;
  uniform float uGlow;
  varying vec3 vDir;

  void main() {
    vec3 d = normalize(vDir);
    float h = clamp(d.y, 0.0, 1.0);
    vec3 col = mix(cLow, cMid, smoothstep(0.0, 0.30, h));
    col = mix(col, cTop, smoothstep(0.30, 0.80, h));

    // Soft horizon haze band so sky and island silhouette meet softly.
    float haze = exp(-abs(d.y) * 14.0);
    vec3 hazeCol = mix(cLow, vec3(1.0), 0.35);
    col = mix(col, hazeCol, haze * 0.40);

    // Below the horizon fade the warm band into paler air (no flat fill behind the island).
    col = mix(col, hazeCol, smoothstep(0.0, 0.42, -d.y) * 0.30);

    vec3 sd = normalize(uSunDir);
    float sdot = max(dot(d, sd), 0.0);
    float horizon = exp(-abs(d.y) * 8.0);
    float core = pow(sdot, 34.0);
    float wide = pow(sdot, 5.0);
    float glow = (core * 0.9 + wide * 0.28 * horizon) * uGlow;
    col += vec3(1.0, 0.68, 0.34) * glow;

    gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
    #include <colorspace_fragment>
  }
`;

const STAR_VERT = /* glsl */ `
  attribute float aSize;
  attribute float aPhase;
  uniform float uTime;
  uniform float uPixelRatio;
  varying float vTw;
  void main() {
    float tw = 0.62 + 0.38 * sin(uTime * 1.7 + aPhase);
    vTw = tw;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = aSize * uPixelRatio * (260.0 / max(-mv.z, 1.0)) * (0.72 + 0.28 * tw);
    gl_Position = projectionMatrix * mv;
  }
`;

const STAR_FRAG = /* glsl */ `
  precision highp float;
  uniform float uStar;
  uniform vec3 uColor;
  varying float vTw;
  void main() {
    vec2 c = gl_PointCoord - vec2(0.5);
    float r = length(c);
    if (r > 0.5) discard;
    float a = smoothstep(0.5, 0.0, r);
    float alpha = a * a * vTw * uStar;
    gl_FragColor = vec4(uColor * alpha, alpha);
    #include <colorspace_fragment>
  }
`;

const KEYFRAMES = [
  {
    tod: 0.0,
    top: [0.27, 0.5, 0.86],
    mid: [0.56, 0.72, 0.92],
    low: [0.82, 0.9, 0.97],
    fog: [0.82, 0.9, 0.97],
    glow: 0.45,
    star: 0.0,
    moon: 0.0,
    sun: "#fff4d4",
    sunI: 1.35,
    hemiSky: "#bfd6ff",
    hemiGround: "#55503f",
    hemiI: 0.9,
    fill: "#9fb3df",
    fillI: 0.34,
  },
  {
    tod: 0.22,
    top: [0.1, 0.12, 0.3],
    mid: [0.45, 0.34, 0.52],
    low: [0.98, 0.66, 0.4],
    fog: [0.97, 0.69, 0.43],
    glow: 1.0,
    star: 0.12,
    moon: 0.0,
    sun: "#ffd49a",
    sunI: 1.2,
    hemiSky: "#ffd9a0",
    hemiGround: "#261d33",
    hemiI: 0.62,
    fill: "#6878b8",
    fillI: 0.32,
  },
  {
    tod: 0.5,
    top: [0.004, 0.006, 0.03],
    mid: [0.012, 0.02, 0.075],
    low: [0.03, 0.05, 0.15],
    fog: [0.02, 0.03, 0.09],
    glow: 0.0,
    star: 1.0,
    moon: 1.0,
    sun: "#9fb4e8",
    sunI: 0.3,
    hemiSky: "#2a3568",
    hemiGround: "#06080f",
    hemiI: 0.45,
    fill: "#3550a0",
    fillI: 0.24,
  },
  {
    tod: 0.78,
    top: [0.12, 0.12, 0.32],
    mid: [0.5, 0.36, 0.46],
    low: [0.98, 0.72, 0.5],
    fog: [0.98, 0.74, 0.52],
    glow: 0.9,
    star: 0.12,
    moon: 0.25,
    sun: "#ffdca6",
    sunI: 1.1,
    hemiSky: "#ffe0b0",
    hemiGround: "#2a2238",
    hemiI: 0.6,
    fill: "#7080c0",
    fillI: 0.3,
  },
];

const _cA = new THREE.Color();
const _cB = new THREE.Color();
const _fA = new THREE.Color();
const _fB = new THREE.Color();

function mixHex(a, b, t, out) {
  _cA.set(a);
  _cB.set(b);
  out.copy(_cA).lerp(_cB, t);
  return out;
}

function radialTexture(size, stops) {
  const c = makeCanvas(size, size);
  if (!c) return new THREE.Texture();
  const g = c.getContext("2d");
  const grd = g.createRadialGradient(
    size / 2,
    size / 2,
    0,
    size / 2,
    size / 2,
    size / 2
  );
  for (const [off, color] of stops) grd.addColorStop(off, color);
  g.fillStyle = grd;
  g.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function fireflyGlowTexture() {
  return radialTexture(64, [
    [0, "rgba(255,250,220,1)"],
    [0.35, "rgba(255,215,130,0.5)"],
    [1, "rgba(255,180,80,0)"],
  ]);
}

function seeded(i) {
  const x = Math.sin(i * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

export function buildSky(scene) {
  // ---- dome ----
  const uniforms = {
    cTop: { value: new THREE.Color(0.085, 0.1, 0.26) },
    cMid: { value: new THREE.Color(0.42, 0.33, 0.5) },
    cLow: { value: new THREE.Color(0.98, 0.66, 0.4) },
    uSunDir: { value: SUN_DIR.clone() },
    uGlow: { value: 1.0 },
  };
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(280, 40, 24),
    new THREE.ShaderMaterial({
      uniforms,
      vertexShader: DOME_VERT,
      fragmentShader: DOME_FRAG,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    })
  );
  dome.renderOrder = -100;
  scene.add(dome);

  // ---- stars ----
  const STAR_N = 650;
  const pos = new Float32Array(STAR_N * 3);
  const sizes = new Float32Array(STAR_N);
  const phases = new Float32Array(STAR_N);
  for (let i = 0; i < STAR_N; i++) {
    const az = seeded(i + 1) * Math.PI * 2;
    const y = 0.06 + seeded(i + 77) * 0.94;
    const r = Math.sqrt(Math.max(0, 1 - y * y));
    const rad = 250;
    pos[i * 3] = Math.cos(az) * r * rad;
    pos[i * 3 + 1] = y * rad;
    pos[i * 3 + 2] = Math.sin(az) * r * rad;
    const mag = seeded(i + 190);
    sizes[i] = 0.8 + Math.pow(mag, 3) * 2.6;
    phases[i] = seeded(i + 330) * Math.PI * 2;
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  starGeo.setAttribute("aSize", new THREE.BufferAttribute(sizes, 1));
  starGeo.setAttribute("aPhase", new THREE.BufferAttribute(phases, 1));
  const starMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uStar: { value: 0.12 },
      uPixelRatio: { value: 1 },
      uColor: { value: new THREE.Color(0.82, 0.88, 1.0) },
    },
    vertexShader: STAR_VERT,
    fragmentShader: STAR_FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: false,
  });
  const stars = new THREE.Points(starGeo, starMat);
  stars.renderOrder = -90;
  stars.frustumCulled = false;
  scene.add(stars);

  // ---- sun ----
  const sunHaloTex = radialTexture(256, [
    [0, "rgba(255,248,215,0.95)"],
    [0.12, "rgba(255,238,190,0.82)"],
    [0.32, "rgba(255,222,155,0.36)"],
    [0.65, "rgba(255,190,100,0.1)"],
    [1, "rgba(255,160,60,0)"],
  ]);
  const sunCoreTex = radialTexture(128, [
    [0, "rgba(255,252,235,1)"],
    [0.35, "rgba(255,244,205,0.95)"],
    [0.7, "rgba(255,210,140,0.35)"],
    [1, "rgba(255,180,90,0)"],
  ]);
  const sun = new THREE.Group();
  const haloMat = new THREE.SpriteMaterial({
    map: sunHaloTex,
    color: 0xffffff,
    transparent: true,
    opacity: 1,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fog: false,
  });
  const coreMat = new THREE.SpriteMaterial({
    map: sunCoreTex,
    color: 0xffffff,
    transparent: true,
    opacity: 1,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fog: false,
  });
  const sunHalo = new THREE.Sprite(haloMat);
  sunHalo.scale.set(52, 52, 1);
  const sunCore = new THREE.Sprite(coreMat);
  sunCore.scale.set(23, 23, 1);
  sun.add(sunHalo, sunCore);
  sun.position.copy(SUN_DIR).multiplyScalar(232);
  sun.position.y = Math.max(sun.position.y, 22);
  sun.renderOrder = -80;
  scene.add(sun);

  // ---- moon ----
  const moonTex = radialTexture(256, [
    [0, "rgba(232,238,255,1)"],
    [0.15, "rgba(224,232,252,1)"],
    [0.19, "rgba(196,208,240,0.2)"],
    [0.42, "rgba(150,172,225,0.14)"],
    [1, "rgba(100,130,200,0)"],
  ]);
  const moonMat = new THREE.SpriteMaterial({
    map: moonTex,
    color: 0xffffff,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fog: false,
  });
  const moon = new THREE.Sprite(moonMat);
  moon.scale.set(44, 44, 1);
  moon.position.set(0.5, 0.76, 0.43).normalize().multiplyScalar(238);
  moon.renderOrder = -79;
  scene.add(moon);

  // ---- blocky voxel clouds ----
  const coolA = new THREE.Color("#7c74a4");
  const coolB = new THREE.Color("#5e5d8f");
  const gold = new THREE.Color("#f4c882");
  const sunAz = Math.atan2(SUN_DIR.z, SUN_DIR.x);
  const defs = [
    { a: -1.45, dist: 108, y: 27, scale: 1.0 },
    { a: -1.02, dist: 132, y: 35, scale: 1.12 },
    { a: -2.15, dist: 118, y: 32, scale: 0.94 },
    { a: -2.66, dist: 138, y: 39, scale: 1.06 },
    { a: 0.15, dist: 146, y: 33, scale: 1.0 },
    { a: 2.1, dist: 126, y: 36, scale: 0.92 },
  ];
  const clouds = [];
  const boxGeo = new THREE.BoxGeometry(1, 1, 1);
  for (let ci = 0; ci < defs.length; ci++) {
    const d = defs[ci];
    const prox = Math.cos(d.a - sunAz);
    const baseColor = prox > 0.72 ? gold : coolA.clone().lerp(coolB, seeded(ci + 9) * 0.7);
    const mat = new THREE.MeshBasicMaterial({ color: baseColor, fog: true });
    const grp = new THREE.Group();
    const blocks = 11;
    for (let b = 0; b < blocks; b++) {
      const sx = 5 + seeded(ci * 31 + b * 7 + 1) * 9;
      const sy = 3 + seeded(ci * 31 + b * 7 + 2) * 4.5;
      const sz = 5 + seeded(ci * 31 + b * 7 + 3) * 8;
      const mesh = new THREE.Mesh(boxGeo, mat);
      mesh.scale.set(sx * d.scale, sy * d.scale, sz * d.scale);
      mesh.position.set(
        (seeded(ci * 31 + b * 7 + 4) - 0.5) * 22 * d.scale,
        (seeded(ci * 31 + b * 7 + 5) - 0.5) * 4.5 * d.scale,
        (seeded(ci * 31 + b * 7 + 6) - 0.5) * 14 * d.scale
      );
      mesh.rotation.y = (seeded(ci + b * 13) - 0.5) * 0.4;
      grp.add(mesh);
    }
    grp.position.set(
      Math.cos(d.a) * d.dist,
      d.y,
      Math.sin(d.a) * d.dist
    );
    grp.userData.baseColor = baseColor;
    grp.userData.mat = mat;
    grp.userData.prox = prox;
    scene.add(grp);
    clouds.push(grp);
  }

  // ---- lights lookup (may be added before or after this call) ----
  let sunLight = null;
  let hemiLight = null;
  let fillLight = null;
  scene.traverse((o) => {
    if (o.isDirectionalLight) {
      if (o.castShadow) sunLight = o;
      else fillLight = o;
    } else if (o.isHemisphereLight) {
      hemiLight = o;
    }
  });
  if (!scene.fog) {
    scene.fog = new THREE.Fog(new THREE.Color(0.97, 0.69, 0.43), 34, 165);
  }

  let currentTod = 0.22;
  const current = {
    top: new THREE.Color(0.1, 0.12, 0.3),
    mid: new THREE.Color(0.45, 0.34, 0.52),
    low: new THREE.Color(0.98, 0.66, 0.4),
    fog: new THREE.Color(0.97, 0.69, 0.43),
  };
  const tmpSun = new THREE.Color();
  const tmpHemiSky = new THREE.Color();
  const tmpHemiGround = new THREE.Color();
  const tmpFill = new THREE.Color();
  const tmpFog = new THREE.Color();

  function applyDayNight(tod) {
    let t = Number.isFinite(tod) ? ((tod % 1) + 1) % 1 : 0.22;
    currentTod = t;

    // Find bracketing keyframes around the 0..1 loop.
    let a = KEYFRAMES[KEYFRAMES.length - 1];
    let b = KEYFRAMES[0];
    let span = 1 - a.tod + b.tod;
    let local = t + (1 - a.tod);
    for (let i = 0; i < KEYFRAMES.length - 1; i++) {
      if (t >= KEYFRAMES[i].tod && t <= KEYFRAMES[i + 1].tod) {
        a = KEYFRAMES[i];
        b = KEYFRAMES[i + 1];
        span = b.tod - a.tod;
        local = t - a.tod;
        break;
      }
    }
    const f = span > 1e-6 ? Math.min(1, Math.max(0, local / span)) : 0;

    current.top.copy(_cB.set(a.top[0], a.top[1], a.top[2])).lerp(
      _cA.set(b.top[0], b.top[1], b.top[2]),
      f
    );
    current.mid.copy(_cB.set(a.mid[0], a.mid[1], a.mid[2])).lerp(
      _cA.set(b.mid[0], b.mid[1], b.mid[2]),
      f
    );
    current.low.copy(_cB.set(a.low[0], a.low[1], a.low[2])).lerp(
      _cA.set(b.low[0], b.low[1], b.low[2]),
      f
    );
    current.fog.copy(_cB.set(a.fog[0], a.fog[1], a.fog[2])).lerp(
      _cA.set(b.fog[0], b.fog[1], b.fog[2]),
      f
    );

    uniforms.cTop.value.copy(current.top);
    uniforms.cMid.value.copy(current.mid);
    uniforms.cLow.value.copy(current.low);
    uniforms.uGlow.value = THREE.MathUtils.lerp(a.glow, b.glow, f);

    starMat.uniforms.uStar.value = THREE.MathUtils.lerp(a.star, b.star, f);

    const moonOp = THREE.MathUtils.lerp(a.moon, b.moon, f);
    moonMat.opacity = moonOp;
    moon.visible = moonOp > 0.004;

    const glow = uniforms.uGlow.value;
    sun.visible = glow > 0.01;
    haloMat.opacity = Math.min(1, glow * 1.0);
    coreMat.opacity = Math.min(1, glow * 1.0);

    // Clouds dim toward night so they do not read as daylight shapes.
    const cloudDim = 0.28 + 0.72 * Math.max(0, Math.min(1, glow));
    for (const c of clouds) {
      const u = c.userData || {};
      if (u.mat && u.baseColor) {
        u.mat.color.copy(u.baseColor).multiplyScalar(cloudDim);
      }
    }

    // fog colour
    tmpFog.copy(_fB.set(a.fog[0], a.fog[1], a.fog[2])).lerp(
      _fA.set(b.fog[0], b.fog[1], b.fog[2]),
      f
    );
    if (scene.fog && scene.fog.color) scene.fog.color.copy(tmpFog);

    // lights
    mixHex(a.sun, b.sun, f, tmpSun);
    const sunI = THREE.MathUtils.lerp(a.sunI, b.sunI, f);
    if (sunLight) {
      sunLight.color.copy(tmpSun);
      sunLight.intensity = sunI;
    }
    mixHex(a.hemiSky, b.hemiSky, f, tmpHemiSky);
    mixHex(a.hemiGround, b.hemiGround, f, tmpHemiGround);
    const hemiI = THREE.MathUtils.lerp(a.hemiI, b.hemiI, f);
    if (hemiLight) {
      hemiLight.color.copy(tmpHemiSky);
      hemiLight.groundColor.copy(tmpHemiGround);
      hemiLight.intensity = hemiI;
    }
    mixHex(a.fill, b.fill, f, tmpFill);
    const fillI = THREE.MathUtils.lerp(a.fillI, b.fillI, f);
    if (fillLight) {
      fillLight.color.copy(tmpFill);
      fillLight.intensity = fillI;
    }
  }

  applyDayNight(0.22);

  return {
    dome,
    stars,
    sun,
    moon,
    clouds,
    applyDayNight,
    updateTime(t) {
      starMat.uniforms.uTime.value = t;
    },
    get tod() {
      return currentTod;
    },
  };
}
