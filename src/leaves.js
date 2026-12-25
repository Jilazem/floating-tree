import * as THREE from "three";
import { makeCanvas, WIND_DIR } from "./world.js";
import { windSway } from "./tree.js";

export const ATTACHED = 0;
export const FALLING = 1;
export const LANDED = 2;
export const REGROW = 3;

export const GRAVITY = 3.2;
export const TERMINAL = 1.5;
export const LITTER_CAP = 700;

const GRASS_Y = 0;
const FLOOR = GRASS_Y - 9;
const PLATEAU_R = 5.1;

const TONES = ["#7cbf52", "#6aa83f", "#8fc55d", "#5d9836", "#c9a84a"];

const _m = new THREE.Matrix4();
const _p = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _s = new THREE.Vector3();
const _off = new THREE.Vector3();
const _qT = new THREE.Quaternion();
const _ax = new THREE.Vector3();
const _e = new THREE.Euler();

// ---------------------------------------------------------------------------
// Leaf texture: silhouette with veins, white-ish so material.color tints it.
// ---------------------------------------------------------------------------
function leafTexture() {
  const W = 128;
  const H = 256;
  const c = makeCanvas(W, H);
  if (!c) return new THREE.Texture();
  const g = c.getContext("2d");
  g.clearRect(0, 0, W, H);

  // Silhouette: stem at bottom centre, tip at top centre.
  g.beginPath();
  g.moveTo(64, 250);
  g.bezierCurveTo(8, 192, 12, 78, 64, 6);
  g.bezierCurveTo(116, 78, 120, 192, 64, 250);
  g.closePath();
  g.fillStyle = "rgba(248,248,248,1)";
  g.fill();
  g.strokeStyle = "rgba(150,150,150,0.95)";
  g.lineWidth = 3;
  g.stroke();

  // Midrib.
  g.beginPath();
  g.moveTo(64, 248);
  g.lineTo(64, 8);
  g.strokeStyle = "rgba(104,104,104,0.98)";
  g.lineWidth = 4;
  g.stroke();

  // Side veins.
  g.lineWidth = 2;
  g.strokeStyle = "rgba(126,126,126,0.92)";
  for (let i = 0; i < 8; i++) {
    const y = 226 - i * 26;
    const t = (y - 6) / 244;
    const w = 44 * Math.sin(Math.PI * Math.max(0, Math.min(1, t)));
    g.beginPath();
    g.moveTo(64, y);
    g.lineTo(64 - w * 0.78, y - 17);
    g.moveTo(64, y);
    g.lineTo(64 + w * 0.78, y - 17);
    g.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

// ---------------------------------------------------------------------------
// Leaf geometry: lanceolate plane, cupped across width, bowed along length.
// ---------------------------------------------------------------------------
function leafGeometry() {
  const g = new THREE.PlaneGeometry(0.46, 1.0, 4, 6);
  g.translate(0, 0.5, 0); // stem at origin, tip at y = 1
  const pos = g.attributes.position;
  const halfW = 0.23;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const t = Math.max(0, Math.min(1, y));
    const prof =
      Math.pow(Math.sin(Math.PI * Math.pow(t, 0.75)), 0.8) * 0.92 + 0.08;
    const nx = x * prof;
    const cup = 0.22 * Math.pow(nx / halfW, 2);
    const bow = 0.16 * Math.sin(Math.PI * t);
    pos.setX(i, nx);
    pos.setZ(i, cup + bow);
  }
  g.computeVertexNormals();
  return g;
}

export function buildLeaves(scene, leafSlots) {
  const slots = Array.isArray(leafSlots) ? leafSlots : [];
  const n = slots.length;
  const tex = leafTexture();
  const geo = leafGeometry();

  const buckets = [[], [], [], [], []];
  for (let i = 0; i < n; i++) buckets[i % 5].push(i);

  const leaves = new Array(n);
  const meshes = [];
  for (let tone = 0; tone < 5; tone++) {
    const b = buckets[tone];
    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      color: new THREE.Color(TONES[tone]),
      emissive: new THREE.Color(TONES[tone]).multiplyScalar(0.05),
      emissiveIntensity: 1.0,
      alphaTest: 0.35,
      side: THREE.DoubleSide,
      roughness: 0.72,
      metalness: 0.0,
    });
    const mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, b.length));
    mesh.count = b.length;
    mesh.customDepthMaterial = new THREE.MeshDepthMaterial({
      depthPacking: THREE.RGBADepthPacking,
      map: tex,
      alphaTest: 0.35,
    });
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    meshes.push(mesh);

    for (let k = 0; k < b.length; k++) {
      const idx = b[k];
      const slot = slots[idx] || {};
      leaves[idx] = {
        state: ATTACHED,
        home: (slot.pos ? slot.pos.clone() : new THREE.Vector3()),
        p: (slot.pos ? slot.pos.clone() : new THREE.Vector3()),
        v: new THREE.Vector3(),
        hidden: false,
        quat: slot.quat ? slot.quat.clone() : new THREE.Quaternion(),
        restQuat: new THREE.Quaternion(),
        size: slot.size != null ? slot.size : 0.5,
        flex: slot.flex != null ? slot.flex : 0.7,
        tone,
        meshIdx: tone,
        instIdx: k,
        grow: 1,
        phase: Math.random() * Math.PI * 2,
        timer: 0,
        rx: 0,
        ry: 0,
        rz: 0,
        rxRate: 0,
        ryRate: 0,
        rzRate: 0,
        inLitter: false,
      };
    }
    scene.add(mesh);
  }

  const litterQueue = [];

  function tick(dt, t, opts) {
    const o = opts || {};
    const d = Math.max(0, Math.min(Number.isFinite(dt) ? dt : 0.016, 0.05));
    const tt = Number.isFinite(t) ? t : 0;
    const wind = Number.isFinite(o.wind) ? o.wind : 1.0;
    const fallRate = Number.isFinite(o.fallRate) ? o.fallRate : 1.0;
    const active = Number.isFinite(o.activeCount)
      ? Math.max(0, Math.floor(o.activeCount))
      : n;

    for (let i = 0; i < n; i++) {
      const l = leaves[i];
      const thinned = i >= active;

      if (l.state === REGROW) {
        l.hidden = true;
        l.grow = Math.max(0, l.grow - d * 1.5);
        l.timer -= d;
        if (l.timer <= 0) {
          l.state = ATTACHED;
          l.p.copy(l.home);
          l.v.set(0, 0, 0);
          l.grow = 0;
          l.timer = 0;
          l.hidden = thinned;
        }
        continue;
      }

      if (l.state === ATTACHED) {
        l.hidden = thinned;
        l.grow = Math.min(1, l.grow + d * 2.5);
        if (!thinned && fallRate > 0) {
          const shedP = (fallRate * 0.02 + wind * 0.003) * d;
          if (Math.random() < shedP) {
            l.state = FALLING;
            l.p.copy(l.home);
            l.v.set(
              (Math.random() - 0.5) * 0.5 + WIND_DIR.x * wind * 0.25,
              -0.1 - Math.random() * 0.2,
              (Math.random() - 0.5) * 0.5 + WIND_DIR.z * wind * 0.25
            );
            l.rx = 0;
            l.ry = 0;
            l.rz = 0;
            l.rxRate = (Math.random() - 0.5) * 3.5;
            l.ryRate = (Math.random() - 0.5) * 3.0;
            l.rzRate = (Math.random() - 0.5) * 3.5;
          }
        }
        continue;
      }

      if (l.state === FALLING) {
        l.hidden = false;

        // Gravity with terminal velocity.
        l.v.y -= GRAVITY * d;
        if (l.v.y < -TERMINAL) l.v.y = -TERMINAL;

        // Wind push with air drag.
        l.v.x += (WIND_DIR.x * wind * 1.25 - l.v.x * 0.85) * d;
        l.v.z += (WIND_DIR.z * wind * 1.25 - l.v.z * 0.85) * d;

        // Sideways flutter.
        const ph = l.phase;
        l.v.x += Math.sin(tt * 3.1 + ph) * 0.55 * d;
        l.v.z += Math.cos(tt * 2.7 + ph * 1.4) * 0.55 * d;
        l.v.y += Math.sin(tt * 4.2 + ph * 2.0) * 0.35 * d;
        if (l.v.y < -TERMINAL) l.v.y = -TERMINAL;

        l.p.addScaledVector(l.v, d);
        l.rx += l.rxRate * d;
        l.ry += l.ryRate * d;
        l.rz += l.rzRate * d;

        // Fell past the abyss floor -> regrow.
        if (l.p.y < FLOOR) {
          l.state = REGROW;
          l.hidden = true;
          l.timer = 2.0 + Math.random() * 3.0;
          l.grow = 0;
          l.inLitter = false;
          continue;
        }

        // Land on the plateau.
        if (
          l.p.y <= GRASS_Y + 0.12 &&
          l.p.x * l.p.x + l.p.z * l.p.z <= PLATEAU_R * PLATEAU_R
        ) {
          l.p.y = GRASS_Y + 0.12 + Math.random() * 0.03;
          l.state = LANDED;
          l.v.set(0, 0, 0);
          l.hidden = false;
          _e.set(
            -Math.PI / 2 + (Math.random() - 0.5) * 0.22,
            Math.random() * Math.PI * 2,
            (Math.random() - 0.5) * 0.3,
            "YXZ"
          );
          l.restQuat.setFromEuler(_e);

          if (!l.inLitter) {
            l.inLitter = true;
            litterQueue.push(l);
          }
          while (litterQueue.length > LITTER_CAP) {
            const old = litterQueue.shift();
            if (!old || old.state !== LANDED) continue;
            old.inLitter = false;
            old.state = REGROW;
            old.hidden = true;
            old.timer = 2.5 + Math.random() * 2.5;
            old.grow = 0;
          }
        }
        continue;
      }

      if (l.state === LANDED) {
        l.hidden = false;
        if (l.p.y < GRASS_Y + 0.1) l.p.y = GRASS_Y + 0.1;
        continue;
      }
    }

    // ---- write instance matrices ----
    for (let i = 0; i < n; i++) {
      const l = leaves[i];
      let sc = 0;

      if (l.hidden) {
        _p.copy(l.p);
        _q.copy(l.quat);
        sc = 0;
      } else if (l.state === ATTACHED) {
        windSway(l.home.x, l.home.y, l.home.z, l.flex, tt, wind, _off);
        _p.set(
          l.home.x + _off.x + Math.sin(tt * 3.1 + l.phase) * 0.03,
          l.home.y + _off.y + Math.sin(tt * 4.0 + l.phase * 1.7) * 0.02,
          l.home.z + _off.z + Math.cos(tt * 2.6 + l.phase) * 0.03
        );
        const ang = 0.16 * Math.sin(tt * 2.7 + l.phase);
        _ax.set(Math.cos(l.phase * 1.3), 0.3, Math.sin(l.phase * 2.1));
        _ax.normalize();
        _qT.setFromAxisAngle(_ax, ang);
        _q.copy(l.quat).multiply(_qT);
        sc = l.size * l.grow;
      } else if (l.state === FALLING) {
        _p.copy(l.p);
        _e.set(l.rx, l.ry, l.rz, "XYZ");
        _qT.setFromEuler(_e);
        _q.copy(l.quat).multiply(_qT);
        sc = l.size;
      } else if (l.state === LANDED) {
        _p.copy(l.p);
        _q.copy(l.restQuat);
        sc = l.size;
      } else {
        _p.copy(l.p);
        _q.copy(l.quat);
        sc = 0;
      }

      _s.setScalar(sc);
      _m.compose(_p, _q, _s);
      const mesh = meshes[l.meshIdx];
      if (mesh) mesh.setMatrixAt(l.instIdx, _m);
    }
    for (let k = 0; k < meshes.length; k++) meshes[k].instanceMatrix.needsUpdate = true;
  }

  // Initial matrices.
  tick(0, 0, { wind: 0, activeCount: n, fallRate: 0 });

  return { leaves, meshes, tick };
}
