import * as THREE from "three";
import { makeCanvas, WIND_DIR } from "./world.js";

export const GRASS_Y = 0;
export const PLATEAU_R = 5.1;
export const FLOOR = GRASS_Y - 9;
export const ISLAND_TOP_R = 5.4;
export const LAKE_R = 1.2;
const LAKE_X = 3.8;
const LAKE_Z = 0.7;
const LAKE_Y = GRASS_Y + 0.32;
const LAKE_DEPTH = 0.2;
const ISLAND_H = 7.4;
const GRASS_N = 8000;
const CAP_RISE = 0.35;

const UP = new THREE.Vector3(0, 1, 0);
const _v = new THREE.Vector3();
const _c = new THREE.Color();

function seeded(i) {
  const x = Math.sin(i * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

function rngFactory(seed) {
  let s = (seed >>> 0) || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function hexRgb(h) {
  return [
    parseInt(h.slice(1, 3), 16),
    parseInt(h.slice(3, 5), 16),
    parseInt(h.slice(5, 7), 16),
  ];
}

// Height of the domed grass cap at (x, z).
export function capY(x, z) {
  const d = Math.hypot(x, z);
  if (d >= ISLAND_TOP_R) return GRASS_Y;
  const t = d / ISLAND_TOP_R;
  return GRASS_Y + CAP_RISE * (1 - t * t);
}

// ---------------------------------------------------------------------------
// Procedural rock textures (headless-safe: bare textures when no canvas).
// ---------------------------------------------------------------------------
const ROCK_BANDS = [
  "#8d8478",
  "#756d61",
  "#9a9184",
  "#a89b86",
  "#6b6257",
  "#857a6c",
  "#948a7c",
];

function rockTextures() {
  const W = 512;
  const H = 512;
  const cCol = makeCanvas(W, H);
  const cN = makeCanvas(W, H);
  if (!cCol || !cN) {
    return { map: new THREE.Texture(), normalMap: new THREE.Texture() };
  }
  const rnd = rngFactory(4217);

  // Sediment bands with variable heights.
  const bands = [];
  let y = 0;
  while (y < H) {
    const bh = Math.max(16, Math.floor(22 + rnd() * 58));
    const hex = ROCK_BANDS[Math.floor(rnd() * ROCK_BANDS.length)];
    bands.push({ y0: y, y1: Math.min(H, y + bh), rgb: hexRgb(hex) });
    y += bh;
  }
  const bandAt = new Int16Array(H);
  for (let b = 0; b < bands.length; b++) {
    for (let yy = bands[b].y0; yy < bands[b].y1; yy++) bandAt[yy] = b;
  }

  // Vertical fractures: 16 wandering cracks.
  const fracX = [];
  const fracs = [];
  for (let k = 0; k < 16; k++) {
    fracs.push({
      x0: rnd() * W,
      drift: (rnd() - 0.5) * 30,
      f1: 0.015 + rnd() * 0.03,
      f2: 0.05 + rnd() * 0.05,
      ph: rnd() * Math.PI * 2,
    });
  }
  for (let yy = 0; yy < H; yy++) {
    const row = new Float32Array(fracs.length);
    for (let k = 0; k < fracs.length; k++) {
      const f = fracs[k];
      row[k] =
        f.x0 +
        f.drift * Math.sin(yy * f.f1 + f.ph) +
        6 * Math.sin(yy * f.f2 + f.ph * 2.1);
    }
    fracX.push(row);
  }

  const height = new Float32Array(W * H);
  const g = cCol.getContext("2d");
  const img = g.createImageData(W, H);

  for (let yy = 0; yy < H; yy++) {
    const b = bands[bandAt[yy]];
    const seamY = Math.min(yy - b.y0, b.y1 - 1 - yy);
    const fx = fracX[yy];
    for (let xx = 0; xx < W; xx++) {
      const n1 = seeded(xx * 13.7 + yy * 71.3 + 5);
      const n2 = seeded(xx * 3.1 + yy * 17.9 + 91);
      let r = b.rgb[0];
      let gg = b.rgb[1];
      let bb = b.rgb[2];
      let h = 0.45 + (n1 - 0.5) * 0.22 + (b.rgb[0] / 255) * 0.15;

      // Grain speckle.
      const sp = (n2 - 0.5) * 28;
      r += sp;
      gg += sp;
      bb += sp;

      // Dark seams between sediment bands.
      if (seamY < 3) {
        const k = 0.62 + 0.12 * seamY;
        r *= k;
        gg *= k;
        bb *= k;
        h -= 0.22;
      }

      // Fractures.
      let fd = 1e9;
      for (let k = 0; k < fx.length; k++) {
        const d = Math.abs(xx - fx[k]);
        if (d < fd) fd = d;
      }
      if (fd < 2.6) {
        const k = 0.5 + 0.18 * fd;
        r *= k;
        gg *= k;
        bb *= k;
        h -= 0.34 * (1 - fd / 2.6);
      }

      const idx = (yy * W + xx) * 4;
      img.data[idx] = Math.max(0, Math.min(255, r));
      img.data[idx + 1] = Math.max(0, Math.min(255, gg));
      img.data[idx + 2] = Math.max(0, Math.min(255, bb));
      img.data[idx + 3] = 255;
      height[yy * W + xx] = Math.max(0, Math.min(1, h));
    }
  }
  g.putImageData(img, 0, 0);

  // Height -> normal map (finite differences).
  const gn = cN.getContext("2d");
  const nImg = gn.createImageData(W, H);
  const STR = 4.0;
  for (let yy = 0; yy < H; yy++) {
    const y0 = Math.max(0, yy - 1);
    const y1 = Math.min(H - 1, yy + 1);
    for (let xx = 0; xx < W; xx++) {
      const x0 = Math.max(0, xx - 1);
      const x1 = Math.min(W - 1, xx + 1);
      const dx = (height[yy * W + x1] - height[yy * W + x0]) * STR;
      const dy = (height[y1 * W + xx] - height[y0 * W + xx]) * STR;
      let nx = -dx;
      let ny = dy;
      let nz = 1;
      const l = Math.hypot(nx, ny, nz) || 1;
      nx /= l;
      ny /= l;
      nz /= l;
      const idx = (yy * W + xx) * 4;
      nImg.data[idx] = (nx * 0.5 + 0.5) * 255;
      nImg.data[idx + 1] = (ny * 0.5 + 0.5) * 255;
      nImg.data[idx + 2] = (nz * 0.5 + 0.5) * 255;
      nImg.data[idx + 3] = 255;
    }
  }
  gn.putImageData(nImg, 0, 0);

  const map = new THREE.CanvasTexture(cCol);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(5, 2.2);
  const normalMap = new THREE.CanvasTexture(cN);
  normalMap.wrapS = normalMap.wrapT = THREE.RepeatWrapping;
  normalMap.repeat.set(5, 2.2);
  return { map, normalMap };
}

// ---------------------------------------------------------------------------
// Island cliff mesh.
// ---------------------------------------------------------------------------
function buildIslandMesh(tex) {
  const geo = new THREE.CylinderGeometry(
    ISLAND_TOP_R,
    0.42,
    ISLAND_H,
    128,
    48,
    false
  );
  geo.translate(0, -ISLAND_H / 2, 0); // top rim sits at y = 0

  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let z = pos.getZ(i);
    const y = pos.getY(i);
    const r = Math.hypot(x, z);
    if (r < 0.06) continue;
    const ang = Math.atan2(z, x);
    const yn = THREE.MathUtils.clamp((y + ISLAND_H) / ISLAND_H, 0, 1);

    // Layered sine rockBump, craggier toward the hanging base.
    const cragg = 0.35 + 0.95 * (1 - yn);
    let off =
      (Math.sin(ang * 7 + yn * 5.2) * 0.20 +
        Math.sin(ang * 13 - yn * 8.1) * 0.11 +
        Math.sin(yn * 17 + ang * 2.3) * 0.13) *
      cragg;

    // Upper ~40%: near-vertical blocky cliff columns and ledges.
    if (yn > 0.6) {
      off +=
        Math.sin(ang * 22 + 0.7) * 0.10 +
        Math.sin(ang * 31 - 1.3) * 0.05 +
        Math.sin(yn * 44) * 0.045;
    }

    // Horizontal shelves.
    off += Math.sin(yn * 26 + 1.0) * 0.10 * (1 - yn * 0.4);

    const nr = Math.max(0.05, r + off);
    pos.setX(i, (x / r) * nr);
    pos.setZ(i, (z / r) * nr);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();

  const mat = new THREE.MeshStandardMaterial({
    map: tex.map,
    normalMap: tex.normalMap,
    color: 0xffffff,
    roughness: 1.0,
    metalness: 0.0,
  });
  const island = new THREE.Mesh(geo, mat);
  island.castShadow = true;
  island.receiveShadow = true;
  return island;
}

// ---------------------------------------------------------------------------
// Domed grass cap.
// ---------------------------------------------------------------------------
function buildCapGeometry(R, rise, rings, segs) {
  const verts = [[0, 0]];
  for (let r = 1; r <= rings; r++) {
    const rad = R * Math.pow(r / rings, 0.85);
    for (let s = 0; s < segs; s++) {
      const a = (s / segs) * Math.PI * 2;
      verts.push([Math.cos(a) * rad, Math.sin(a) * rad]);
    }
  }
  const idx = [];
  for (let s = 0; s < segs; s++) {
    idx.push(0, 1 + s, 1 + ((s + 1) % segs));
  }
  for (let r = 0; r < rings - 1; r++) {
    const o0 = 1 + r * segs;
    const o1 = 1 + (r + 1) * segs;
    for (let s = 0; s < segs; s++) {
      const s1 = (s + 1) % segs;
      const a = o0 + s;
      const b = o0 + s1;
      const c = o1 + s;
      const d = o1 + s1;
      idx.push(a, c, b, b, c, d);
    }
  }
  const n = verts.length;
  const posArr = new Float32Array(n * 3);
  const colArr = new Float32Array(n * 3);
  const cA = new THREE.Color("#4c8a32");
  const cB = new THREE.Color("#5d9a3c");
  for (let i = 0; i < n; i++) {
    const x = verts[i][0];
    const z = verts[i][1];
    const d = Math.hypot(x, z);
    const t = d / R;
    const y =
      GRASS_Y +
      rise * (1 - t * t) +
      (t > 0.02 ? (seeded(i * 3.1 + 2) - 0.5) * 0.03 : 0);
    posArr[i * 3] = x;
    posArr[i * 3 + 1] = y;
    posArr[i * 3 + 2] = z;
    _c.copy(cA).lerp(cB, seeded(i * 5.3 + 1) * 0.55);
    colArr[i * 3] = _c.r;
    colArr[i * 3 + 1] = _c.g;
    colArr[i * 3 + 2] = _c.b;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(posArr, 3));
  geo.setAttribute("color", new THREE.BufferAttribute(colArr, 3));
  geo.setIndex(idx);
  const flat = geo.toNonIndexed();
  flat.computeVertexNormals();
  return flat;
}

// ---------------------------------------------------------------------------
// Grass blade geometry + instanced field.
// ---------------------------------------------------------------------------
function bladeGeometry() {
  const W = 0.075;
  const H = 0.62;
  const seg = 4;
  const g = new THREE.PlaneGeometry(W, H, 1, seg);
  g.translate(0, H / 2, 0);
  const pos = g.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const cBase = new THREE.Color("#35631f");
  const cTip = new THREE.Color("#82c247");
  for (let i = 0; i < pos.count; i++) {
    const t = Math.max(0, Math.min(1, pos.getY(i) / H));
    const x = pos.getX(i) * (1 - Math.pow(t, 1.7) * 0.93);
    const z = 0.10 * t * t;
    pos.setX(i, x);
    pos.setZ(i, z);
    _c.copy(cBase).lerp(cTip, t);
    colors[i * 3] = _c.r;
    colors[i * 3 + 1] = _c.g;
    colors[i * 3 + 2] = _c.b;
  }
  g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  g.computeVertexNormals();
  return g;
}

function buildGrass(scene) {
  const geo = bladeGeometry();
  const mat = new THREE.MeshLambertMaterial({
    vertexColors: true,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.InstancedMesh(geo, mat, GRASS_N);
  mesh.receiveShadow = true;
  mesh.castShadow = false;
  mesh.frustumCulled = false;

  const blades = [];
  const rnd = rngFactory(90210);
  let i = 0;
  let guard = 0;
  while (i < GRASS_N && guard < GRASS_N * 40) {
    guard++;
    const x = (rnd() * 2 - 1) * ISLAND_TOP_R;
    const z = (rnd() * 2 - 1) * ISLAND_TOP_R;
    const d = Math.hypot(x, z);
    if (d > ISLAND_TOP_R - 0.28) continue;
    if (d < 1.85) continue; // clearing at the trunk
    if (Math.hypot(x - LAKE_X, z - LAKE_Z) < LAKE_R + 0.15) continue; // pond ring
    const b = {
      x,
      y: capY(x, z) - 0.01,
      z,
      phase: rnd() * Math.PI * 2,
      bend: 0.45 + rnd() * 0.45,
      rotY: rnd() * Math.PI * 2,
      scaleW: 0.75 + rnd() * 0.6,
      scaleH: 0.62 + rnd() * 0.85,
    };
    blades.push(b);
    i++;
  }
  // Fallback fill (should not happen, keeps the count exact).
  while (i < GRASS_N) {
    const a = (i / GRASS_N) * Math.PI * 2 * 37;
    const rad = 2.0 + (i % 40) * 0.075;
    const x = Math.cos(a) * rad;
    const z = Math.sin(a) * rad;
    blades.push({
      x,
      y: capY(x, z) - 0.01,
      z,
      phase: rnd() * Math.PI * 2,
      bend: 0.5,
      rotY: rnd() * Math.PI * 2,
      scaleW: 1,
      scaleH: 1,
    });
    i++;
  }

  // Initial matrices (straight up).
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const s = new THREE.Vector3();
  const p = new THREE.Vector3();
  for (let k = 0; k < blades.length; k++) {
    const b = blades[k];
    q.setFromAxisAngle(UP, b.rotY);
    p.set(b.x, b.y, b.z);
    s.set(b.scaleW, b.scaleH, 1);
    m.compose(p, q, s);
    mesh.setMatrixAt(k, m);
  }
  mesh.instanceMatrix.needsUpdate = true;
  scene.add(mesh);
  return { blades, grassMesh: mesh };
}

// ---------------------------------------------------------------------------
// Flora: wildflowers, pebbles, shrubs.
// ---------------------------------------------------------------------------
const PETALS = ["#ffffff", "#fff3a0", "#ff9ec2", "#ff6f6f", "#b58cff", "#fff7d6", "#ff7fb0"];
const LEAF_TONES = [
  ["#7cbf52", "#4f8a30"],
  ["#6aa83f", "#467c2a"],
  ["#8fc55d", "#5c9a38"],
  ["#5d9836", "#3c6b25"],
  ["#c9a84a", "#9c7e2e"],
];

function buildFlowers(scene) {
  const flowers = [];
  const rnd = rngFactory(7771);
  const petalGeo = new THREE.SphereGeometry(0.09, 8, 6);
  const centerGeo = new THREE.SphereGeometry(0.055, 8, 6);
  const stemGeo = new THREE.CylinderGeometry(0.014, 0.022, 0.36, 5);
  let tries = 0;
  while (flowers.length < 16 && tries < 400) {
    tries++;
    const a = rnd() * Math.PI * 2;
    const rad = 1.9 + rnd() * 3.1;
    const x = Math.cos(a) * rad;
    const z = Math.sin(a) * rad;
    if (Math.hypot(x - LAKE_X, z - LAKE_Z) < LAKE_R + 0.25) continue;
    const base = capY(x, z);
    const grp = new THREE.Group();
    grp.position.set(x, base, z);

    const stemMat = new THREE.MeshLambertMaterial({ color: "#4f7a2e" });
    const stem = new THREE.Mesh(stemGeo, stemMat);
    stem.position.y = 0.17;
    grp.add(stem);

    const petalMat = new THREE.MeshStandardMaterial({
      color: PETALS[Math.floor(rnd() * PETALS.length)],
      roughness: 0.8,
      flatShading: false,
    });
    const nPetal = 5 + Math.floor(rnd() * 3); // 5..7
    const headY = 0.38;
    for (let p = 0; p < nPetal; p++) {
      const pa = (p / nPetal) * Math.PI * 2 + rnd() * 0.3;
      const pm = new THREE.Mesh(petalGeo, petalMat);
      pm.position.set(Math.cos(pa) * 0.105, headY, Math.sin(pa) * 0.105);
      pm.scale.set(1.0, 0.35, 0.78);
      pm.rotation.y = pa;
      pm.rotation.z = 0.25;
      grp.add(pm);
    }
    const cMat = new THREE.MeshStandardMaterial({
      color: "#f4c430",
      emissive: new THREE.Color("#3a2c00"),
      emissiveIntensity: 0.8,
      roughness: 0.7,
    });
    const center = new THREE.Mesh(centerGeo, cMat);
    center.position.set(0, headY + 0.03, 0);
    grp.add(center);

    flowers.push(grp);
    scene.add(grp);
  }
  return flowers;
}

function buildPebbles(scene) {
  const pebbles = [];
  const rnd = rngFactory(3131);
  const geo = new THREE.DodecahedronGeometry(0.2, 0);
  const cols = ["#8d8478", "#756d61", "#9a9184"];
  let tries = 0;
  while (pebbles.length < 8 && tries < 200) {
    tries++;
    const a = rnd() * Math.PI * 2;
    const rad = 1.7 + rnd() * 3.3;
    const x = Math.cos(a) * rad;
    const z = Math.sin(a) * rad;
    if (Math.hypot(x - LAKE_X, z - LAKE_Z) < LAKE_R + 0.2) continue;
    const mat = new THREE.MeshStandardMaterial({
      color: cols[Math.floor(rnd() * cols.length)],
      roughness: 1.0,
      flatShading: true,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, capY(x, z) + 0.05, z);
    mesh.scale.set(0.8 + rnd() * 0.7, 0.38 + rnd() * 0.28, 0.8 + rnd() * 0.5);
    mesh.rotation.set(rnd() * 0.4, rnd() * Math.PI * 2, rnd() * 0.4);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    pebbles.push(mesh);
    scene.add(mesh);
  }
  return pebbles;
}

function shrubLeafGeometry() {
  const g = new THREE.PlaneGeometry(0.2, 0.36, 1, 2);
  g.translate(0, 0.18, 0);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const t = Math.max(0, Math.min(1, pos.getY(i) / 0.36));
    const prof = Math.pow(Math.sin(Math.PI * Math.pow(t, 0.8)), 0.8) * 0.9 + 0.1;
    pos.setX(i, pos.getX(i) * prof);
    pos.setZ(i, 0.06 * t * t + 0.05 * Math.pow(pos.getX(i) / 0.1, 2));
  }
  g.computeVertexNormals();
  return g;
}

function buildShrubs(scene) {
  const shrubs = [];
  const rnd = rngFactory(5519);
  const leafGeo = shrubLeafGeometry();
  const trunkGeo = new THREE.CylinderGeometry(0.05, 0.09, 0.5, 6);
  const trunkMat = new THREE.MeshStandardMaterial({
    color: "#5c4033",
    roughness: 0.95,
  });
  let tries = 0;
  while (shrubs.length < 12 && tries < 300) {
    tries++;
    const a = rnd() * Math.PI * 2;
    const rad = 3.5 + rnd() * 1.45;
    const x = Math.cos(a) * rad;
    const z = Math.sin(a) * rad;
    if (Math.hypot(x - LAKE_X, z - LAKE_Z) < LAKE_R + 0.35) continue;
    const base = capY(x, z);
    const grp = new THREE.Group();
    grp.position.set(x, base, z);

    const trunk = new THREE.Mesh(trunkGeo, trunkMat);
    trunk.position.y = 0.25;
    trunk.scale.setScalar(0.8 + rnd() * 0.6);
    grp.add(trunk);

    const clusters = 2 + Math.floor(rnd() * 2); // 2..3
    for (let c = 0; c < clusters; c++) {
      const tone = LEAF_TONES[Math.floor(rnd() * LEAF_TONES.length)];
      const mat = new THREE.MeshStandardMaterial({
        color: tone[0],
        emissive: new THREE.Color(tone[0]).multiplyScalar(0.05),
        side: THREE.DoubleSide,
        roughness: 0.85,
      });
      const count = 14;
      const inst = new THREE.InstancedMesh(leafGeo, mat, count);
      const cx = (rnd() - 0.5) * 0.35;
      const cz = (rnd() - 0.5) * 0.35;
      const cy = 0.55 + rnd() * 0.25;
      const m = new THREE.Matrix4();
      const p = new THREE.Vector3();
      const q = new THREE.Quaternion();
      const s = new THREE.Vector3();
      const dir = new THREE.Vector3();
      const basis = new THREE.Matrix4();
      const xAxis = new THREE.Vector3();
      const yAxis = new THREE.Vector3();
      const zAxis = new THREE.Vector3();
      const tmp = new THREE.Vector3();
      for (let k = 0; k < count; k++) {
        dir
          .set(rnd() * 2 - 1, rnd() * 1.4 - 0.3, rnd() * 2 - 1)
          .normalize();
        p.set(
          cx + dir.x * (0.12 + rnd() * 0.16),
          cy + dir.y * (0.10 + rnd() * 0.14),
          cz + dir.z * (0.12 + rnd() * 0.16)
        );
        zAxis.copy(dir);
        tmp.set(rnd() - 0.5, 0.4, rnd() - 0.5);
        yAxis.crossVectors(zAxis, tmp);
        if (yAxis.lengthSq() < 1e-5) yAxis.set(0.3, 0, 1);
        yAxis.normalize();
        xAxis.crossVectors(yAxis, zAxis).normalize();
        basis.makeBasis(xAxis, yAxis, zAxis);
        q.setFromRotationMatrix(basis);
        s.setScalar(0.8 + rnd() * 0.6);
        m.compose(p, q, s);
        inst.setMatrixAt(k, m);
      }
      inst.instanceMatrix.needsUpdate = true;
      grp.add(inst);
    }
    shrubs.push(grp);
    scene.add(grp);
  }
  return shrubs;
}

// ---------------------------------------------------------------------------
// Goblin village houses.
// ---------------------------------------------------------------------------
function buildHouse(x, z, rotY) {
  const grp = new THREE.Group();
  grp.position.set(x, capY(x, z), z);
  grp.rotation.y = rotY;

  const wallMat = new THREE.MeshStandardMaterial({
    color: "#5c4033",
    roughness: 0.95,
    flatShading: true,
  });
  const roofMat = new THREE.MeshStandardMaterial({
    color: "#3d2b1f",
    roughness: 0.95,
    flatShading: true,
  });
  const doorMat = new THREE.MeshStandardMaterial({
    color: "#2a1f0f",
    roughness: 1.0,
    flatShading: true,
  });
  const chimMat = new THREE.MeshStandardMaterial({
    color: "#4a3a30",
    roughness: 1.0,
    flatShading: true,
  });

  const walls = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.7, 0.9), wallMat);
  walls.position.y = 0.35;
  walls.castShadow = true;
  walls.receiveShadow = true;
  grp.add(walls);

  // Two slanted roof slabs meeting at the ridge.
  const slabGeo = new THREE.BoxGeometry(0.95, 0.06, 0.62);
  const ridgeY = 0.88;
  for (const side of [-1, 1]) {
    const slab = new THREE.Mesh(slabGeo, roofMat);
    slab.position.set(0, ridgeY - 0.14, side * 0.23);
    slab.rotation.x = side * 0.72;
    slab.castShadow = true;
    grp.add(slab);
  }
  // Ridge cap.
  const ridge = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.05, 0.1), roofMat);
  ridge.position.set(0, ridgeY + 0.02, 0);
  grp.add(ridge);

  // Door on the +z face.
  const door = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.36, 0.04), doorMat);
  door.position.set(0.12, 0.18, 0.46);
  grp.add(door);

  // Chimney.
  const chimney = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.44, 0.14), chimMat);
  chimney.position.set(-0.28, 0.86, -0.2);
  chimney.castShadow = true;
  grp.add(chimney);

  // Window (warm glow, twinkles at night).
  const windows = [];
  const winMat = new THREE.MeshStandardMaterial({
    color: "#ffcf7a",
    emissive: new THREE.Color("#ff9a3c"),
    emissiveIntensity: 1.2,
    roughness: 0.6,
  });
  const win = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.16, 0.04), winMat);
  win.position.set(-0.2, 0.42, 0.46);
  win.userData.phase = 0.7;
  grp.add(win);
  windows.push(win);

  // Chimney smoke puffs (local to the house group, ticked in main.js).
  const smokes = [];
  const smokeGeo = new THREE.SphereGeometry(0.07, 6, 5);
  const chimTop = new THREE.Vector3(-0.28, 1.06, -0.2);
  for (let i = 0; i < 6; i++) {
    const mat = new THREE.MeshBasicMaterial({
      color: "#b9b3a6",
      transparent: true,
      opacity: 0.5,
      depthWrite: false,
    });
    const puff = new THREE.Mesh(smokeGeo, mat);
    puff.position.copy(chimTop);
    puff.userData = {
      baseX: chimTop.x,
      baseY: chimTop.y,
      baseZ: chimTop.z,
      phase: i / 6,
      speed: 0.22 + i * 0.02,
      height: 1.5,
      sway: 0.5 + i * 0.1,
    };
    grp.add(puff);
    smokes.push(puff);
  }

  grp.userData.smokes = smokes;
  grp.userData.windows = windows;
  grp.userData.windowBase = 1.2;
  grp.smokes = smokes;
  return grp;
}

// ---------------------------------------------------------------------------
// The pond, lily pads, fireflies.
// ---------------------------------------------------------------------------
function buildLake(scene) {
  const geo = new THREE.CircleGeometry(LAKE_R, 32);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const d = Math.hypot(x, y) / LAKE_R;
    // lighter shoreline gradient: centre 1.0 -> edge 1.32
    const k = 1.0 + 0.32 * d * d;
    colors[i * 3] = k;
    colors[i * 3 + 1] = k;
    colors[i * 3 + 2] = k;
  }
  geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));

  const mat = new THREE.MeshPhongMaterial({
    color: "#2a7fff",
    specular: "#99ddff",
    shininess: 110,
    transparent: true,
    opacity: 0.93,
    side: THREE.DoubleSide,
    vertexColors: true,
  });
  const lake = new THREE.Mesh(geo, mat);
  lake.rotation.x = -Math.PI / 2;
  lake.position.set(LAKE_X, LAKE_Y, LAKE_Z);
  lake.receiveShadow = true;
  scene.add(lake);

  // Darker bed disc underneath (depth 0.20).
  const bedGeo = new THREE.CircleGeometry(LAKE_R * 0.92, 32);
  const bedMat = new THREE.MeshBasicMaterial({ color: "#16304a" });
  const bed = new THREE.Mesh(bedGeo, bedMat);
  bed.rotation.x = -Math.PI / 2;
  bed.position.set(LAKE_X, LAKE_Y - LAKE_DEPTH, LAKE_Z);
  scene.add(bed);

  return lake;
}

function buildLilyPads(scene) {
  const pads = [];
  const rnd = rngFactory(8844);
  const mat = new THREE.MeshStandardMaterial({
    color: "#2a5c3a",
    roughness: 0.75,
    side: THREE.DoubleSide,
  });
  for (let i = 0; i < 11; i++) {
    const size = 0.16 + rnd() * 0.11;
    const geo = new THREE.CircleGeometry(size, 6);
    const mesh = new THREE.Mesh(geo, mat);
    const a = rnd() * Math.PI * 2;
    const r = Math.sqrt(rnd()) * 0.65 * LAKE_R;
    const px = LAKE_X + Math.cos(a) * r;
    const pz = LAKE_Z + Math.sin(a) * r;
    mesh.position.set(px, LAKE_Y + 0.012, pz);
    mesh.rotation.x = -Math.PI / 2 + (rnd() - 0.5) * 0.16;
    mesh.rotation.y = rnd() * Math.PI * 2;
    mesh.userData = {
      baseY: LAKE_Y + 0.012,
      phase: rnd() * Math.PI * 2,
      bobSpeed: 0.7 + rnd() * 0.5,
      tiltX: mesh.rotation.x,
      tiltZ: mesh.rotation.z,
    };
    pads.push(mesh);
    scene.add(mesh);
  }
  return pads;
}

function buildFireflies(scene) {
  const flies = [];
  const rnd = rngFactory(1212);
  const geo = new THREE.SphereGeometry(0.055, 8, 6);
  const mat = new THREE.MeshBasicMaterial({
    color: "#fff066",
    transparent: true,
    opacity: 0.9,
    fog: false,
  });
  for (let i = 0; i < 32; i++) {
    const mesh = new THREE.Mesh(geo, mat);
    const bx = (rnd() * 2 - 1) * 4.5;
    const bz = (rnd() * 2 - 1) * 4.5;
    const by = 0.8 + rnd() * 5.7;
    mesh.position.set(bx, by, bz);
    mesh.userData = {
      bx,
      by,
      bz,
      phase: rnd() * Math.PI * 2,
      speed: 0.5 + rnd() * 0.8,
      ax: 0.5 + rnd() * 1.2,
      az: 0.5 + rnd() * 1.2,
      ay: 0.35 + rnd() * 0.9,
    };
    flies.push(mesh);
    scene.add(mesh);
  }
  return flies;
}

// ---------------------------------------------------------------------------
// Flying goblins.
// ---------------------------------------------------------------------------
function buildGoblin(i) {
  const grp = new THREE.Group();
  const skinMat = new THREE.MeshStandardMaterial({
    color: "#6f8f3f",
    roughness: 0.85,
    flatShading: true,
  });
  const darkMat = new THREE.MeshStandardMaterial({
    color: "#5a7531",
    roughness: 0.9,
    flatShading: true,
  });
  const clothMat = new THREE.MeshStandardMaterial({
    color: "#6b4a2a",
    roughness: 1.0,
    flatShading: true,
  });
  const eyeMat = new THREE.MeshStandardMaterial({
    color: "#ffd24a",
    emissive: new THREE.Color("#6a4e00"),
    emissiveIntensity: 1.6,
    roughness: 0.5,
  });

  // body
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), skinMat);
  body.scale.set(1.0, 1.25, 0.9);
  grp.add(body);

  // loincloth
  const cloth = new THREE.Mesh(
    new THREE.CylinderGeometry(0.13, 0.17, 0.16, 8),
    clothMat
  );
  cloth.position.y = -0.14;
  grp.add(cloth);

  // legs
  for (const sx of [-1, 1]) {
    const leg = new THREE.Mesh(
      new THREE.CylinderGeometry(0.04, 0.045, 0.22, 6),
      darkMat
    );
    leg.position.set(sx * 0.08, -0.3, 0);
    leg.rotation.z = sx * 0.12;
    grp.add(leg);
    const foot = new THREE.Mesh(
      new THREE.SphereGeometry(0.045, 6, 5),
      darkMat
    );
    foot.position.set(sx * 0.1, -0.42, 0.03);
    foot.scale.set(1, 0.6, 1.4);
    grp.add(foot);
  }

  // arms
  for (const sx of [-1, 1]) {
    const arm = new THREE.Mesh(
      new THREE.CylinderGeometry(0.032, 0.038, 0.26, 6),
      skinMat
    );
    arm.position.set(sx * 0.2, 0.02, 0.02);
    arm.rotation.z = sx * 0.9;
    grp.add(arm);
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.045, 6, 5), darkMat);
    hand.position.set(sx * 0.32, -0.08, 0.05);
    grp.add(hand);
  }

  // head
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), skinMat);
  head.position.y = 0.26;
  head.scale.set(1.05, 0.95, 1.0);
  grp.add(head);

  // ears
  for (const sx of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.16, 6), darkMat);
    ear.position.set(sx * 0.16, 0.32, 0);
    ear.rotation.z = sx * -1.25;
    grp.add(ear);
  }

  // nose
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.12, 6), skinMat);
  nose.position.set(0, 0.25, 0.15);
  nose.rotation.x = Math.PI / 2;
  grp.add(nose);

  // glowing eyes
  for (const sx of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.024, 6, 5), eyeMat);
    eye.position.set(sx * 0.055, 0.29, 0.115);
    grp.add(eye);
  }

  // mouth
  const mouth = new THREE.Mesh(
    new THREE.SphereGeometry(0.03, 6, 5),
    new THREE.MeshStandardMaterial({ color: "#2a1a10", roughness: 1 })
  );
  mouth.position.set(0, 0.19, 0.12);
  mouth.scale.set(1.5, 0.4, 0.5);
  grp.add(mouth);

  grp.userData.phase = i * 2.4 + 0.6;
  return grp;
}

function buildGoblins(scene) {
  const goblins = [];
  for (let i = 0; i < 2; i++) {
    const grp = buildGoblin(i);
    const phase = i * 2.4 + 0.6;
    const orbitR = 3.5 + (i === 0 ? 1.1 : -0.5);
    const baseY = 8.2 + i * 1.1;
    grp.position.set(Math.cos(phase) * orbitR, baseY, Math.sin(phase) * orbitR);
    grp.scale.setScalar(1.4);
    scene.add(grp);
    goblins.push({
      grp,
      baseY,
      phase,
      orbitR,
      speed: 0.42 + i * 0.16,
      vel: new THREE.Vector3(),
    });
  }
  return goblins;
}

export function tickGoblins(goblins, t, dt) {
  if (!Array.isArray(goblins)) return;
  const d = Math.min(Math.max(dt || 0.016, 0), 0.05);
  for (const g of goblins) {
    if (!g || !g.grp) continue;
    const p = g.grp.position;
    if (!g.vel) g.vel = new THREE.Vector3();
    const a = t * g.speed + g.phase;
    const r = g.orbitR + Math.sin(t * 0.6 + g.phase * 1.7) * 1.1;
    const tx = Math.cos(a) * r;
    const tz = Math.sin(a * 0.9 + g.phase * 0.6) * r;
    const ty =
      g.baseY +
      Math.sin(t * 0.8 + g.phase) * 1.4 +
      Math.sin(t * 0.37 + g.phase * 2.1) * 0.6;

    // Occasional fly-away impulse.
    const imp = Math.max(0, Math.sin(t * 0.21 + g.phase * 3.3) - 0.82) * 16;
    const jx = Math.sin(t * 3.1 + g.phase) * 0.55;
    const jy = Math.sin(t * 2.7 + g.phase * 1.9) * 0.45;
    const jz = Math.cos(t * 3.6 + g.phase * 0.8) * 0.55;

    g.vel.x += ((tx - p.x) * 0.9 + jx + imp * Math.cos(g.phase * 5)) * d;
    g.vel.y += ((ty - p.y) * 0.9 + jy) * d;
    g.vel.z += ((tz - p.z) * 0.9 + jz + imp * Math.sin(g.phase * 5)) * d;
    g.vel.multiplyScalar(1 - 0.35 * d);

    p.addScaledVector(g.vel, d);

    // Soft floor: never below y ~7 world.
    if (p.y < 7.0) {
      p.y = 7.0;
      if (g.vel.y < 0) g.vel.y = 0;
    }

    // Subtle scale pulse.
    const s = 1.4 * (1 + 0.06 * Math.sin(t * 2.3 + g.phase * 1.4));
    g.grp.scale.setScalar(s);
  }
}

// ---------------------------------------------------------------------------
// Tick helpers for main.js.
// ---------------------------------------------------------------------------
export function rippleLake(lake, t) {
  if (!lake || !lake.geometry) return;
  const pos = lake.geometry.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z =
      Math.sin(x * 4.2 + t * 1.7) * 0.022 +
      Math.sin(y * 5.3 - t * 2.2) * 0.016 +
      Math.sin((x + y) * 3.1 + t * 0.9) * 0.012;
    pos.setZ(i, z);
  }
  pos.needsUpdate = true;
}

export function bobLilyPads(pads, t) {
  if (!Array.isArray(pads)) return;
  for (const pad of pads) {
    const u = pad.userData || {};
    pad.position.y =
      (u.baseY ?? pad.position.y) + 0.022 * Math.sin(t * (u.bobSpeed ?? 0.9) + (u.phase ?? 0));
    pad.rotation.x = (u.tiltX ?? -Math.PI / 2) + 0.06 * Math.sin(t * 0.8 + (u.phase ?? 0));
  }
}

export function driftFireflies(flies, t, nightness) {
  if (!Array.isArray(flies)) return;
  const n = Math.max(0, Math.min(1, nightness));
  for (const f of flies) {
    const u = f.userData || {};
    const sp = u.speed ?? 0.8;
    f.position.set(
      (u.bx ?? 0) + Math.sin(t * sp + (u.phase ?? 0)) * (u.ax ?? 0.8),
      (u.by ?? 3) + Math.sin(t * sp * 0.7 + (u.phase ?? 0) * 1.3) * (u.ay ?? 0.5),
      (u.bz ?? 0) + Math.cos(t * sp * 0.85 + (u.phase ?? 0) * 0.7) * (u.az ?? 0.8)
    );
    if (f.material) {
      f.material.opacity = 0.22 + 0.78 * n;
      f.material.color.setRGB(
        0.7 + 0.3 * n,
        0.58 + 0.34 * n,
        0.18 + 0.42 * n
      );
    }
  }
}

export function riseSmoke(houses, t) {
  if (!Array.isArray(houses)) return;
  for (const h of houses) {
    const smokes = h.smokes || h.userData?.smokes || [];
    for (const s of smokes) {
      const u = s.userData;
      const loop = ((t * u.speed + u.phase) % 1 + 1) % 1;
      s.position.set(
        u.baseX + Math.sin(t * 0.9 + u.phase * 5) * 0.08 * loop,
        u.baseY + loop * u.height,
        u.baseZ + Math.cos(t * 0.7 + u.phase * 4) * 0.06 * loop
      );
      const sc = 0.65 + loop * 1.3;
      s.scale.setScalar(sc);
      if (s.material) s.material.opacity = Math.max(0, 0.55 * (1 - loop));
    }
  }
}

export function twinkleWindows(houses, t, nightness) {
  if (!Array.isArray(houses)) return;
  const n = Math.max(0, Math.min(1, nightness));
  for (const h of houses) {
    const wins = h.userData?.windows || [];
    const base = h.userData?.windowBase ?? 1.2;
    for (const w of wins) {
      const ph = w.userData?.phase ?? 0;
      w.material.emissiveIntensity =
        base * (0.2 + 1.6 * n) * (0.7 + 0.3 * Math.sin(t * 3.1 + ph));
    }
  }
}

// ---------------------------------------------------------------------------
// Main island builder.
// ---------------------------------------------------------------------------
export function buildIsland(scene) {
  const tex = rockTextures();
  const island = buildIslandMesh(tex);
  scene.add(island);

  // Soil rim under the grass lip.
  const rimMat = new THREE.MeshStandardMaterial({
    color: "#4a3826",
    roughness: 1.0,
  });
  const rim = new THREE.Mesh(
    new THREE.CylinderGeometry(ISLAND_TOP_R + 0.04, ISLAND_TOP_R + 0.04, 0.26, 48, 1, true),
    rimMat
  );
  rim.position.y = -0.13;
  rim.receiveShadow = true;
  scene.add(rim);

  // Domed grass cap.
  const capGeo = buildCapGeometry(ISLAND_TOP_R, CAP_RISE, 12, 48);
  const capMat = new THREE.MeshStandardMaterial({
    color: "#4c8a32",
    flatShading: true,
    vertexColors: true,
    roughness: 0.92,
  });
  const grassCap = new THREE.Mesh(capGeo, capMat);
  grassCap.receiveShadow = true;
  grassCap.castShadow = false;
  scene.add(grassCap);

  // Hanging vines under the lip.
  const vines = [];
  const vineMat = new THREE.MeshStandardMaterial({
    color: "#4a6b2e",
    roughness: 0.95,
  });
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.4;
    const len = 0.8 + seeded(i * 7 + 3) * 1.0;
    const geo = new THREE.CylinderGeometry(0.028, 0.014, len, 5);
    const vine = new THREE.Mesh(geo, vineMat);
    const rad = ISLAND_TOP_R - 0.1;
    vine.position.set(Math.cos(a) * rad, -len / 2 - 0.05, Math.sin(a) * rad);
    vine.rotation.z = Math.cos(a) * 0.14;
    vine.rotation.x = -Math.sin(a) * 0.14;
    vines.push(vine);
    scene.add(vine);
  }

  const grass = buildGrass(scene);
  const flowers = buildFlowers(scene);
  const pebbles = buildPebbles(scene);
  const shrubs = buildShrubs(scene);
  const lake = buildLake(scene);
  const lilyPads = buildLilyPads(scene);
  const fireflies = buildFireflies(scene);
  const goblins = buildGoblins(scene);

  const houses = [
    buildHouse(2.9, 2.4, 0.8),
    buildHouse(0.8, -3.6, -2.1),
  ];
  for (const h of houses) scene.add(h);

  return {
    island,
    grassCap,
    blades: grass.blades,
    grassMesh: grass.grassMesh,
    vines,
    flowers,
    pebbles,
    goblins,
    shrubs,
    houses,
    lake,
    lilyPads,
    fireflies,
    GRASS_Y,
    LAKE_R,
    PLATEAU_R,
    FLOOR,
    lakeCenter: new THREE.Vector2(LAKE_X, LAKE_Z),
  };
}
