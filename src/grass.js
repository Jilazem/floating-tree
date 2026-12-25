import * as THREE from "three";
import { WIND_DIR } from "./world.js";

const UP = new THREE.Vector3(0, 1, 0);
const _axis = new THREE.Vector3();
const _qTilt = new THREE.Quaternion();
const _qYaw = new THREE.Quaternion();
const _q = new THREE.Quaternion();
const _v = new THREE.Vector3();
const _s = new THREE.Vector3();
const _m = new THREE.Matrix4();

export function tickGrass(blades, grassMesh, t, wind) {
  if (!grassMesh || !Array.isArray(blades)) return;
  const w = Number.isFinite(wind) ? wind : 0;
  const n = Math.min(blades.length, grassMesh.count);

  // The wind is horizontal; rotating around cross(up, windDir) leans the
  // blade toward the wind while its base stays put at the origin.
  _axis.set(WIND_DIR.z, 0, -WIND_DIR.x);
  if (_axis.lengthSq() < 1e-6) _axis.set(0, 0, -1);
  _axis.normalize();

  for (let i = 0; i < n; i++) {
    const b = blades[i];
    const phase = b.phase || 0;
    const wave =
      0.55 +
      0.45 *
        Math.sin(
          t * 1.85 + phase + (b.x || 0) * 0.55 + (b.z || 0) * 0.42
        );
    const bend = w * (b.bend || 0.6) * wave;

    _qTilt.setFromAxisAngle(_axis, bend);
    _qYaw.setFromAxisAngle(UP, b.rotY || 0);
    _q.copy(_qTilt).multiply(_qYaw);
    _v.set(b.x, b.y, b.z);
    _s.set(b.scaleW || 1, b.scaleH || 1, 1);
    _m.compose(_v, _q, _s);
    grassMesh.setMatrixAt(i, _m);
  }

  grassMesh.instanceMatrix.needsUpdate = true;
}
