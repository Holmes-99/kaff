import * as THREE from "three";
import type { BodySurface } from "./handPose";

const CELL = 0.04; // player units, about 7 mm
const X = [-1.4, 1.4];
const Y = [-3.4, 1.2];
const ARM_BONES = /UpperArm|Forearm|Hand|Finger/;

/**
 * The front of the signer's head and body, seen from the camera, as a height
 * map. Hands are kept in front of it, so fingers touch the chin instead of
 * going through it. The arms are left out because they move.
 */
export function bodySurface(meshes: THREE.Mesh[]): BodySurface {
  const cols = Math.round((X[1] - X[0]) / CELL);
  const rows = Math.round((Y[1] - Y[0]) / CELL);
  const depth = new Float32Array(cols * rows).fill(-Infinity);
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();

  for (const mesh of meshes) {
    if (!(mesh as THREE.SkinnedMesh).isSkinnedMesh) continue;
    const skinned = mesh as THREE.SkinnedMesh;
    const geometry = mesh.geometry;
    const count = geometry.attributes.position.count;
    const skinIndex = geometry.attributes.skinIndex;
    const skinWeight = geometry.attributes.skinWeight;
    const armBones = new Set(skinned.skeleton.bones
      .map((bone, i) => (ARM_BONES.test(bone.name) ? i : -1)).filter((i) => i >= 0));

    const points: THREE.Vector3[] = [];
    const onArm: boolean[] = [];
    for (let i = 0; i < count; i++) {
      const p = new THREE.Vector3().fromBufferAttribute(geometry.attributes.position, i);
      skinned.applyBoneTransform(i, p);
      points.push(p.applyMatrix4(mesh.matrixWorld));
      let arm = 0;
      for (let k = 0; k < 4; k++) {
        if (armBones.has(skinIndex.getComponent(i, k))) arm += skinWeight.getComponent(i, k);
      }
      onArm.push(arm > 0.5);
    }

    const index = geometry.index;
    const corners = index ? index.count : count;
    for (let t = 0; t < corners; t += 3) {
      const ids = [0, 1, 2].map((k) => (index ? index.getX(t + k) : t + k));
      if (ids.some((i) => onArm[i])) continue;
      a.copy(points[ids[0]]);
      b.copy(points[ids[1]]);
      c.copy(points[ids[2]]);
      fill(a, b, c);
    }
  }

  // Write the triangle's depth into every cell it covers, keeping the nearest.
  function fill(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3) {
    const minX = Math.max(0, Math.floor((Math.min(a.x, b.x, c.x) - X[0]) / CELL));
    const maxX = Math.min(cols - 1, Math.ceil((Math.max(a.x, b.x, c.x) - X[0]) / CELL));
    const minY = Math.max(0, Math.floor((Math.min(a.y, b.y, c.y) - Y[0]) / CELL));
    const maxY = Math.min(rows - 1, Math.ceil((Math.max(a.y, b.y, c.y) - Y[0]) / CELL));
    const area = (b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y);
    if (Math.abs(area) < 1e-9) return;
    for (let row = minY; row <= maxY; row++) {
      const y = Y[0] + (row + 0.5) * CELL;
      for (let col = minX; col <= maxX; col++) {
        const x = X[0] + (col + 0.5) * CELL;
        const u = ((b.x - x) * (c.y - y) - (c.x - x) * (b.y - y)) / area;
        const v = ((c.x - x) * (a.y - y) - (a.x - x) * (c.y - y)) / area;
        const w = 1 - u - v;
        if (u < -0.02 || v < -0.02 || w < -0.02) continue;
        const z = u * a.z + v * b.z + w * c.z;
        const cell = row * cols + col;
        if (z > depth[cell]) depth[cell] = z;
      }
    }
  }

  return (x, y) => {
    const col = Math.floor((x - X[0]) / CELL);
    const row = Math.floor((y - Y[0]) / CELL);
    if (col < 0 || col >= cols || row < 0 || row >= rows) return -Infinity;
    return depth[row * cols + col];
  };
}
