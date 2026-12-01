import * as THREE from "three";
import type { Side } from "./types";

const UPPER = 1.0;
const FOREARM = 0.98;
const ALONG = 28;
const AROUND = 18;

/** A sleeve that bends at the elbow and always joins the shoulder to the hand. */
export class Sleeve {
  readonly mesh: THREE.Mesh;
  private shoulder: THREE.Vector3;
  private out: number;
  private positions: THREE.BufferAttribute;

  constructor(side: Side, material: THREE.Material) {
    this.out = side === "right" ? -1 : 1; // the character's right is the viewer's left
    this.shoulder = new THREE.Vector3(0.58 * this.out, -1.04, -0.15);
    const geometry = new THREE.BufferGeometry();
    // One extra ring at each end closes the tube.
    this.positions = new THREE.BufferAttribute(new Float32Array((ALONG + 3) * AROUND * 3), 3);
    this.positions.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute("position", this.positions);
    const index: number[] = [];
    for (let i = 0; i < ALONG + 2; i++) {
      for (let j = 0; j < AROUND; j++) {
        const a = i * AROUND + j;
        const b = i * AROUND + ((j + 1) % AROUND);
        index.push(a, b, a + AROUND, b, b + AROUND, a + AROUND);
      }
    }
    geometry.setIndex(index);
    this.mesh = new THREE.Mesh(geometry, material);
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
  }

  /** Rest the unused arm by the character's side. */
  relax() {
    const hand = new THREE.Vector3(0.82 * this.out, -2.9, 0);
    this.reach(hand, new THREE.Vector3(0, 1, 0), null);
  }

  /**
   * @param wrist  where the hand is
   * @param back   direction from the hand towards the forearm
   * @param seen   tracked elbow (x and y), used to choose which way the arm bends
   */
  reach(wrist: THREE.Vector3, back: THREE.Vector3, seen: THREE.Vector3 | null) {
    const s = this.shoulder;
    const cuff = wrist.clone().addScaledVector(back, 0.09);
    const line = cuff.clone().sub(s);
    const length = line.length();
    const dir = line.clone().normalize();
    // Stretch both halves evenly if the recording reaches beyond the arm.
    const scale = Math.max(1, length / ((UPPER + FOREARM) * 0.995));
    const a = UPPER * scale;
    const b = FOREARM * scale;
    const along = (a * a - b * b + length * length) / (2 * length);
    const bend = Math.sqrt(Math.max(0, a * a - along * along));

    const hint = new THREE.Vector3(s.x + 0.5 * this.out, -2.1, 0.05);
    if (seen) hint.lerp(new THREE.Vector3(seen.x, Math.min(seen.y, -1.2), 0.05), 0.6);
    const pole = hint.sub(s);
    pole.addScaledVector(dir, -pole.dot(dir)).normalize();
    const elbow = s.clone().addScaledVector(dir, along).addScaledVector(pole, bend);

    const curve = new THREE.CatmullRomCurve3([
      s,
      s.clone().lerp(elbow, 0.5),
      s.clone().lerp(elbow, 0.86),
      elbow.clone().lerp(cuff, 0.14),
      elbow.clone().lerp(cuff, 0.6),
      cuff.clone().addScaledVector(back, 0.14).lerp(elbow.clone().lerp(cuff, 0.86), 0.4),
      cuff,
    ], false, "centripetal");
    this.tube(curve);
  }

  private tube(curve: THREE.Curve<THREE.Vector3>) {
    const normal = new THREE.Vector3(0, 0, 1);
    const p = new THREE.Vector3();
    const v = new THREE.Vector3();
    let n = 0;
    const ring = (centre: THREE.Vector3, side: THREE.Vector3, other: THREE.Vector3, r: number) => {
      for (let j = 0; j < AROUND; j++) {
        const angle = (j / AROUND) * Math.PI * 2;
        v.copy(centre)
          .addScaledVector(side, Math.cos(angle) * r)
          .addScaledVector(other, Math.sin(angle) * r);
        this.positions.setXYZ(n++, v.x, v.y, v.z);
      }
    };
    for (let i = 0; i <= ALONG; i++) {
      const t = i / ALONG;
      curve.getPoint(t, p);
      const tangent = curve.getTangent(t);
      normal.addScaledVector(tangent, -normal.dot(tangent)).normalize();
      const other = tangent.clone().cross(normal);
      // Slimmer towards the wrist, with a small rolled cuff at the end.
      const cuff = t > 0.93 ? 0.016 * Math.sin(((t - 0.93) / 0.07) * Math.PI) + 0.006 : 0;
      // The shoulder end is rounded because "My view" shows the arm on its own.
      const dome = t < 0.1 ? Math.sqrt(1 - (1 - t / 0.1) ** 2) : 1;
      const radius = Math.max(0.002, (0.188 - 0.068 * t) * dome + cuff);
      if (i === 0) ring(p, normal, other, 0.001);
      ring(p, normal, other, radius);
      if (i === ALONG) ring(p, normal, other, 0.001);
    }
    this.positions.needsUpdate = true;
    this.mesh.geometry.computeVertexNormals();
  }
}
