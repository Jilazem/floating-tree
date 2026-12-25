import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { makeCanvas, WIND_DIR } from "./world.js";

const UP = new THREE.Vector3(0, 1, 0);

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

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function hexRgb(h) {
  return [
    parseInt(h.slice(1, 3), 16),
    parseInt(h.slice(3, 5), 16),
    parseInt(h.slice(5, 7), 16),
  ];
}

// ---------------------------------------------------------------------------
// JS mirror of the branch wind sway (leaves call this so they match exactly).
// ---------------------------------------------------------------------------
export function windSway(px, py, pz, flex, t, w, out) {
  const o = out || new THREE.Vector3();
  const phase = px * 0.6 + pz * 0.6 + py * 0.25;
  const osc =
    Math.sin(t * 1.4 + phase) * 0.6 + Math.sin(t * 2.3 + phase * 1.3) * 0.4;
  const amp = (flex || 0) * (w || 0) * 0.5;
  const k = amp * (0.5 + 0.5 * osc);
  o.set(WIND_DIR.x * k, -amp * 0.08, WIND_DIR.z * k);
  return o;
}

// ---------------------------------------------------------------------------
// Procedural bark textures (512x1024): height map -> colour + normal map.
// ---------------------------------------------------------------------------
function barkTextures() {
  const W = 512;
  const H = 1024;
  const cCol = makeCanvas(W, H);
  const cN = makeCanvas(W, H);
  if (!cCol || !cN) {
    return { map: new THREE.Texture(), normalMap: new THREE.Texture() };
  }
  const rnd = rngFactory(8801);
  const height = new Float32Array(W * H);

  // Broad vertical ridges + secondary ripple.
  for (let y = 0; y < H; y++) {
    const v = y / H;
    for (let x = 0; x < W; x++) {
      const u = x / W;
      const ridge =
        Math.sin(
          u * Math.PI * 2 * 7 +
            1.4 * Math.sin(v * Math.PI * 2 * 2.2) +
            0.8 * Math.sin(v * Math.PI * 2 * 5.1)
        ) * 0.22;
      const ripple = Math.sin(u * Math.PI * 2 * 17 + v * 3.1) * 0.09;
      height[y * W + x] = clamp01(0.52 + ridge + ripple);
    }
  }

  // 5200 fine fibres.
  for (let k = 0; k < 5200; k++) {
    const sx = rnd() * W;
    const sy = rnd() * H;
    const len = 8 + rnd() * 16;
    const drift = (rnd() - 0.5) * 3;
    const val = (rnd() < 0.5 ? -1 : 1) * (0.05 + rnd() * 0.11);
    const steps = Math.ceil(len);
    for (let s = 0; s < steps; s++) {
      const yy = ((Math.floor(sy + s) % H) + H) % H;
      const xx = ((Math.round(sx + drift * (s / len)) % W) + W) % W;
      height[yy * W + xx] = clamp01(height[yy * W + xx] + val);
    }
  }

  // 46 deep wandering grooves.
  for (let k = 0; k < 46; k++) {
    let x = rnd() * W;
    const drift = (rnd() - 0.5) * 0.55;
    const ph = rnd() * Math.PI * 2;
    const freq = 0.02 + rnd() * 0.022;
    const width = 2.4 + rnd() * 3.4;
    for (let y = 0; y < H; y++) {
      x += drift + Math.sin(y * freq + ph) * 0.5;
      const c = Math.round(x);
      const w = Math.ceil(width);
      for (let dx = -w; dx <= w; dx++) {
        const d = Math.abs(dx);
        if (d > width) continue;
        const wgt = 1 - d / width;
        const xx = ((c + dx) % W + W) % W;
        height[y * W + xx] = clamp01(height[y * W + xx] - 0.36 * wgt);
      }
    }
  }

  // 70 short cracks.
  for (let k = 0; k < 70; k++) {
    const sx = rnd() * W;
    const sy = rnd() * H;
    const len = 10 + rnd() * 22;
    const slope = (rnd() - 0.5) * 0.8;
    const width = 1.2 + rnd() * 1.4;
    for (let s = 0; s < len; s++) {
      const yy = ((Math.floor(sy + s) % H) + H) % H;
      const cx = sx + slope * s;
      const c = Math.round(cx);
      for (let dx = -2; dx <= 2; dx++) {
        const d = Math.abs(dx);
        if (d > width) continue;
        const xx = ((c + dx) % W + W) % W;
        height[yy * W + xx] = clamp01(height[yy * W + xx] - 0.26 * (1 - d / width));
      }
    }
  }

  // Colour map: warm brown derived from height, accent #9c8b7b, lichen flecks.
  const dark = hexRgb("#4b3626");
  const light = hexRgb("#a07b52");
  const accent = hexRgb("#9c8b7b");
  const lichen = hexRgb("#8a9a7a");
  const gc = cCol.getContext("2d");
  const img = gc.createImageData(W, H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const h = height[y * W + x];
      let r = dark[0] + (light[0] - dark[0]) * h;
      let g = dark[1] + (light[1] - dark[1]) * h;
      let b = dark[2] + (light[2] - dark[2]) * h;
      // ridge highlight accent
      if (h > 0.78) {
        const k = (h - 0.78) / 0.22;
        r += (accent[0] - r) * 0.4 * k;
        g += (accent[1] - g) * 0.4 * k;
        b += (accent[2] - b) * 0.4 * k;
      }
      // sparse grey-green lichen flecks in soft patches
      const cell = seeded(Math.floor(x / 14) * 7.3 + Math.floor(y / 18) * 13.1 + 4);
      if (cell < 0.09) {
        const k = 0.55 * clamp01(1 - cell / 0.09 + 0.35);
        r += (lichen[0] - r) * k;
        g += (lichen[1] - g) * k;
        b += (lichen[2] - b) * k;
      }
      const idx = (y * W + x) * 4;
      img.data[idx] = Math.max(0, Math.min(255, r));
      img.data[idx + 1] = Math.max(0, Math.min(255, g));
      img.data[idx + 2] = Math.max(0, Math.min(255, b));
      img.data[idx + 3] = 255;
    }
  }
  gc.putImageData(img, 0, 0);

  // Normal map via finite differences.
  const gn = cN.getContext("2d");
  const nImg = gn.createImageData(W, H);
  const STR = 5.0;
  for (let y = 0; y < H; y++) {
    const y0 = Math.max(0, y - 1);
    const y1 = Math.min(H - 1, y + 1);
    for (let x = 0; x < W; x++) {
      const x0 = Math.max(0, x - 1);
      const x1 = Math.min(W - 1, x + 1);
      const dx = (height[y * W + x1] - height[y * W + x0]) * STR;
      const dy = (height[y1 * W + x] - height[y0 * W + x]) * STR;
      let nx = -dx;
      let ny = dy;
      let nz = 1;
      const l = Math.hypot(nx, ny, nz) || 1;
      nx /= l;
      ny /= l;
      nz /= l;
      const idx = (y * W + x) * 4;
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
  map.repeat.set(3, 1.4);
  const normalMap = new THREE.CanvasTexture(cN);
  normalMap.wrapS = normalMap.wrapT = THREE.RepeatWrapping;
  normalMap.repeat.set(3, 1.4);
  return { map, normalMap };
}

// ---------------------------------------------------------------------------
// Trunk: twisted fluted cylinder with buttressed flare.
// ---------------------------------------------------------------------------
function buildTrunk(tex) {
  const H = 4.6;
  const geo = new THREE.CylinderGeometry(0.62, 1.55, H, 32, 20, false);
  geo.translate(0, H / 2, 0); // base at y = 0

  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x0 = pos.getX(i);
    const z0 = pos.getZ(i);
    const y = pos.getY(i);
    const r = Math.hypot(x0, z0);
    if (r < 1e-3) continue;
    const ang = Math.atan2(z0, x0);
    const a2 = ang + y * 0.16; // gentle twist
    let mult =
      1 +
      0.09 * Math.sin(a2 * 9 + y * 0.5) +
      0.055 * Math.sin(a2 * 15 - y * 1.3) +
      0.04 * Math.sin(y * 2.4);
    if (y < 1.7) {
      const f = Math.pow(1 - y / 1.7, 2);
      mult *= 1 + f * (0.18 + 0.16 * Math.cos(a2 * 5)); // buttress lobes
    }
    const nr = r * mult;
    const bend = Math.sin((Math.PI * y) / H);
    pos.setX(i, (x0 / r) * nr + bend * 0.17);
    pos.setZ(i, (z0 / r) * nr + bend * 0.06);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();

  const mat = new THREE.MeshStandardMaterial({
    map: tex.map,
    normalMap: tex.normalMap,
    color: 0xffffff,
    roughness: 0.95,
    metalness: 0.0,
  });
  const trunk = new THREE.Mesh(geo, mat);
  trunk.castShadow = true;
  trunk.receiveShadow = true;
  return trunk;
}

// ---------------------------------------------------------------------------
// Branch skeleton: recursive tapered segments merged into one mesh.
// ---------------------------------------------------------------------------
function addSegment(geos, p0, p1, r0, r1, flex0, flex1, radialSegs) {
  const len = p0.distanceTo(p1);
  if (len < 1e-4) return;
  const geo = new THREE.CylinderGeometry(r1, r0, len, radialSegs, 1, true);
  geo.translate(0, len / 2, 0); // base at 0, tip at +len
  const pos = geo.attributes.position;
  const flexArr = new Float32Array(pos.count);
  for (let i = 0; i < pos.count; i++) {
    const t = Math.max(0, Math.min(1, pos.getY(i) / len));
    flexArr[i] = flex0 + (flex1 - flex0) * t;
  }
  geo.setAttribute("aFlex", new THREE.BufferAttribute(flexArr, 1));

  const dir = p1.clone().sub(p0).normalize();
  const q = new THREE.Quaternion().setFromUnitVectors(UP, dir);
  const m = new THREE.Matrix4().makeRotationFromQuaternion(q);
  m.setPosition(p0);
  geo.applyMatrix4(m);
  geos.push(geo);
}

function buildBranchSkeleton() {
  const rng = rngFactory(20261225);
  const MAX_DEPTH = 5;
  const geos = [];
  const tips = [];
  const MAX_R = 5.8;
  const MAX_Y = 11.6;
  const MIN_Y = 4.3;

  function grow(p, dir, len, radius, flex, depth) {
    const end = p.clone().addScaledVector(dir, len);
    const endR = Math.hypot(end.x, end.z);
    if (endR > MAX_R) {
      const k = MAX_R / endR;
      end.x *= k;
      end.z *= k;
    }
    if (end.y > MAX_Y) end.y = MAX_Y;
    if (end.y < MIN_Y) end.y = MIN_Y;

    const actual = end.clone().sub(p);
    const alen = actual.length();
    if (alen < 1e-3) return;
    actual.normalize();

    const f1 = Math.min(1, flex * 1.22);
    addSegment(
      geos,
      p,
      end,
      radius,
      Math.max(0.02, radius * 0.74),
      flex,
      f1,
      depth < 1 ? 8 : 6
    );

    if (depth >= MAX_DEPTH) {
      tips.push({ pos: end.clone(), flex: f1 });
      return;
    }

    const radial = new THREE.Vector3(end.x, 0, end.z);
    if (radial.lengthSq() < 0.05) radial.set(rng() - 0.5, 0, rng() - 0.5);
    radial.normalize();

    const nChildren = 2 + (rng() < 0.42 ? 1 : 0);
    for (let c = 0; c < nChildren; c++) {
      const d = actual
        .clone()
        .multiplyScalar(0.74)
        .addScaledVector(radial, 0.22 + rng() * 0.22)
        .addScaledVector(UP, 0.24 + (rng() - 0.5) * 0.3);
      d.x += (rng() - 0.5) * 0.4;
      d.y += (rng() - 0.5) * 0.32;
      d.z += (rng() - 0.5) * 0.4;
      if (Math.hypot(end.x, end.z) > 4.9) d.addScaledVector(radial, -0.75);
      if (end.y > 10.3) d.y -= 0.65;
      if (d.lengthSq() < 1e-4) d.set(0, 1, 0);
      d.normalize();
      grow(
        end,
        d,
        len * 0.78,
        Math.max(0.03, radius * 0.74),
        Math.min(1, flex + 0.17),
        depth + 1
      );
    }
  }

  // Five primary limbs around the trunk top + one central leader.
  for (let i = 0; i < 5; i++) {
    const az = (i / 5) * Math.PI * 2 + 0.25 + (rng() - 0.5) * 0.35;
    const dir = new THREE.Vector3(
      Math.cos(az) * 0.78,
      0.76 + (rng() - 0.5) * 0.14,
      Math.sin(az) * 0.78
    ).normalize();
    const start = new THREE.Vector3(Math.cos(az) * 0.17, 4.32, Math.sin(az) * 0.17);
    grow(start, dir, 2.65, 0.28, 0.12, 0);
  }
  grow(
    new THREE.Vector3(0.04, 4.5, -0.03),
    new THREE.Vector3(0.06, 1, -0.05).normalize(),
    2.15,
    0.33,
    0.1,
    0
  );

  // Seven surface roots splaying onto the grass cap.
  for (let i = 0; i < 7; i++) {
    const az = (i / 7) * Math.PI * 2 + 0.15 + (rng() - 0.5) * 0.25;
    const cs = Math.cos(az);
    const sn = Math.sin(az);
    const p0 = new THREE.Vector3(cs * 1.12, 0.95, sn * 1.12);
    const p1 = new THREE.Vector3(cs * 1.85, 0.5, sn * 1.85);
    const endR = 2.6 + rng() * 0.5;
    const p2 = new THREE.Vector3(cs * endR, 0.42, sn * endR);
    addSegment(geos, p0, p1, 0.17, 0.1, 0, 0, 6);
    addSegment(geos, p1, p2, 0.1, 0.045, 0, 0, 6);
  }

  return { geos, tips };
}

// ---------------------------------------------------------------------------
// Leaf attachment slots: ~50 puffs x 180 leaves around the twig tips.
// ---------------------------------------------------------------------------
function buildLeafSlots(tips, rng) {
  const slots = [];
  const PUFFS = 56;
  const PER_PUFF = 205;
  const crownC = new THREE.Vector3(0, 8.6, 0);
  const step = Math.max(1, Math.floor(tips.length / PUFFS));
  const xAxis = new THREE.Vector3();
  const yAxis = new THREE.Vector3();
  const zAxis = new THREE.Vector3();
  const tmp = new THREE.Vector3();
  const basis = new THREE.Matrix4();

  for (let p = 0; p < PUFFS; p++) {
    const tip = tips[(p * step) % tips.length];
    const center = tip.pos.clone();
    const out = center.clone().sub(crownC);
    if (out.lengthSq() < 0.01) out.set(0, 1, 0);
    out.normalize();

    for (let k = 0; k < PER_PUFF; k++) {
      const d = new THREE.Vector3(
        rng() * 2 - 1,
        rng() * 2 - 1,
        rng() * 2 - 1
      )
        .multiplyScalar(0.78)
        .addScaledVector(out, 0.55);
      if (d.lengthSq() < 1e-4) d.copy(out);
      d.normalize();

      const rad = 0.32 + rng() * 0.52;
      const pos = center.clone().addScaledVector(d, rad);
      pos.y = Math.max(4.5, Math.min(11.9, pos.y));
      const hr = Math.hypot(pos.x, pos.z);
      if (hr > 6.3) {
        pos.x *= 6.3 / hr;
        pos.z *= 6.3 / hr;
      }

      // local +Z = leaf face normal (outward), +Y = drooping leaf length.
      zAxis.copy(d);
      tmp.set(rng() - 0.5, -0.55 - rng() * 0.45, rng() - 0.5);
      yAxis.crossVectors(zAxis, tmp);
      if (yAxis.lengthSq() < 1e-4) yAxis.set(0.2, 0, 1);
      yAxis.normalize();
      xAxis.crossVectors(yAxis, zAxis).normalize();
      basis.makeBasis(xAxis, yAxis, zAxis);
      const quat = new THREE.Quaternion().setFromRotationMatrix(basis);

      slots.push({
        pos,
        quat,
        size: 0.46 + rng() * 0.32,
        flex: tip.flex,
      });
    }
  }
  return slots;
}

export function buildTree(scene) {
  const tex = barkTextures();

  const trunk = buildTrunk(tex);
  scene.add(trunk);

  const { geos, tips } = buildBranchSkeleton();
  const merged = mergeGeometries(geos, false);
  for (const g of geos) g.dispose();

  const branchMat = new THREE.MeshStandardMaterial({
    map: tex.map.clone(),
    normalMap: tex.normalMap.clone(),
    color: 0xffffff,
    roughness: 0.92,
    metalness: 0.0,
  });
  branchMat.map.repeat.set(1.6, 1.0);
  branchMat.normalMap.repeat.set(1.6, 1.0);
  branchMat.map.needsUpdate = true;
  branchMat.normalMap.needsUpdate = true;

  // Wind sway injected into the vertex shader, driven by the per-vertex aFlex.
  branchMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = { value: 0 };
    shader.uniforms.uWind = { value: 1 };
    shader.uniforms.uWindDir = { value: WIND_DIR };
    shader.vertexShader =
      "attribute float aFlex;\n" +
      "uniform float uTime;\n" +
      "uniform float uWind;\n" +
      "uniform vec3 uWindDir;\n" +
      shader.vertexShader;
    shader.vertexShader = shader.vertexShader.replace(
      "#include <begin_vertex>",
      [
        "vec3 transformed = vec3( position );",
        "float wPhase = position.x * 0.6 + position.z * 0.6 + position.y * 0.25;",
        "float wOsc = sin(uTime * 1.4 + wPhase) * 0.6 + sin(uTime * 2.3 + wPhase * 1.3) * 0.4;",
        "float wAmp = aFlex * uWind * 0.5;",
        "transformed += uWindDir * (wAmp * (0.5 + 0.5 * wOsc));",
        "transformed.y -= wAmp * 0.08;",
      ].join("\n")
    );
    branchMat.userData.shader = shader;
  };
  branchMat.customProgramCacheKey = () => "branch-sway-v1";

  const branchMesh = new THREE.Mesh(merged, branchMat);
  branchMesh.castShadow = true;
  branchMesh.receiveShadow = true;
  branchMesh.frustumCulled = false;
  scene.add(branchMesh);

  const rng = rngFactory(9001);
  const leafSlots = buildLeafSlots(tips, rng);

  return { trunk, branchMesh, leafSlots, branchMaterial: branchMat };
}
