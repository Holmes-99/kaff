import { MathUtils, Matrix4, Quaternion, Vector3 } from "three";
import rest from "./hand-rest.json";
import type { PosePoint, Side, SignData, TrackedHand, Vec3 } from "./types";

/** Finger name -> MediaPipe joints, from the knuckle to the tip. */
export const FINGERS = {
  thumb: [1, 2, 3, 4],
  index: [5, 6, 7, 8],
  middle: [9, 10, 11, 12],
  ring: [13, 14, 15, 16],
  pinky: [17, 18, 19, 20],
} as const;
export type Finger = keyof typeof FINGERS;
export const FINGER_NAMES = Object.keys(FINGERS) as Finger[];

export interface PosedFrame {
  t: number;
  position: Vector3;
  /** World rotation away from the resting pose: wrist first, then each finger bone. */
  turns: Quaternion[];
  /** All 21 joints after posing, in player space. */
  joints: Vector3[];
  /** Tracked elbow position in the picture (x and y only). */
  elbow: Vector3 | null;
}

export function restJoints(side: Side): Vector3[] {
  const sx = side === "right" ? 1 : -1;
  return rest.joints.map(([x, y, z]) => new Vector3(x * sx, y, z));
}

/** Orientation of the palm, worked out the same way for resting and tracked hands. */
function palmTurn(p: Vector3[]): Quaternion {
  const up = new Vector3().add(p[5]).add(p[9]).add(p[13]).add(p[17])
    .multiplyScalar(0.25).sub(p[0]).normalize();
  const across = p[5].clone().sub(p[17]);
  across.addScaledVector(up, -across.dot(up)).normalize();
  const normal = across.clone().cross(up);
  return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(across, up, normal));
}

/**
 * Pose a hand with fixed bone lengths. Tracking sets only the direction of each
 * bone, so fingers can't stretch. Each joint takes the shortest turn from its
 * parent, like a hinge.
 */
function poseHand(shape: Vec3[], restPts: Vector3[], restPalm: Quaternion) {
  const pts = shape.map((v) => new Vector3(...v));
  const palm = palmTurn(pts).multiply(restPalm.clone().invert());
  const turns = [palm];
  const joints: Vector3[] = Array.from({ length: 21 }, () => new Vector3());
  for (const name of FINGER_NAMES) {
    const ids = FINGERS[name];
    joints[ids[0]].copy(restPts[ids[0]]).applyQuaternion(palm);
    let parent = palm;
    for (let k = 0; k < 3; k++) {
      const segment = restPts[ids[k + 1]].clone().sub(restPts[ids[k]]);
      const want = pts[ids[k + 1]].clone().sub(pts[ids[k]]).normalize();
      const have = segment.clone().normalize().applyQuaternion(parent);
      const turn = new Quaternion().setFromUnitVectors(have, want).multiply(parent);
      turns.push(turn);
      joints[ids[k + 1]].copy(segment).applyQuaternion(turn).add(joints[ids[k]]);
      parent = turn;
    }
  }
  return { turns, joints };
}

/** Simple shapes that match the character, used to keep hand joints outside it. */
const SOLIDS: { c: Vec3; r: Vec3 }[] = [
  { c: [0, 0.13, -0.1], r: [0.435, 0.56, 0.5] },
  { c: [0, -0.15, 0.015], r: [0.35, 0.365, 0.345] },
  { c: [0, -0.06, 0.4], r: [0.06, 0.09, 0.08] },
  { c: [0, -0.96, -0.13], r: [0.38, 0.26, 0.29] },
  { c: [0, -1.45, -0.14], r: [0.66, 0.68, 0.36] },
];
const FINGER_THICKNESS = 0.05;

function frontSurface(x: number, y: number): number {
  let z = -Infinity;
  for (const { c, r } of SOLIDS) {
    const k = 1 - ((x - c[0]) / r[0]) ** 2 - ((y - c[1]) / r[1]) ** 2;
    if (k > 0) z = Math.max(z, c[2] + r[2] * Math.sqrt(k));
  }
  return z;
}

/**
 * Slide the hand to match the video. Signers' hands are nearer the phone, so they
 * look larger than the character's and not every joint can match. Near the face,
 * the closest joint matters most because it may be touching. Further away, the
 * whole hand is matched evenly. The change between them is gradual.
 */
function placeXY(hand: TrackedHand, joints: Vector3[]): [number, number] {
  const far = hand.at.map(([x, y]) => Math.hypot(x, y));
  const nearest = Math.min(...far);
  const near = 1 - MathUtils.smoothstep(nearest, 0.4, 0.85);
  let sx = 0;
  let sy = 0;
  let sw = 0;
  hand.at.forEach(([x, y], i) => {
    const w = 1 - near + near * Math.exp(-(far[i] - nearest) / 0.06);
    sx += w * (x - joints[i].x);
    sy += w * (y - joints[i].y);
    sw += w;
  });
  return [sx / sw, sy / sw];
}

/** Estimated arm reach in metres -> player units, softened because it is unreliable. */
function roughDepth(wrist: PosePoint, a: PosePoint, b: PosePoint): number {
  const reach = wrist.world[2] - (a.world[2] + b.world[2]) / 2;
  return 0.42 + 1.8 * (Math.min(0.45, Math.max(0.15, reach)) - 0.28);
}

export function poseSign(sign: SignData): PosedFrame[] {
  const restPts = restJoints(sign.hand);
  const restPalm = palmTurn(restPts);
  const suffix = sign.hand === "left" ? "L" : "R";
  const posed: PosedFrame[] = [];
  let depth = 0.45;

  for (const f of sign.frames) {
    if (!f.hand) continue; // gaps stay gaps; the player marks and bridges them
    const { turns, joints } = poseHand(f.hand.shape, restPts, restPalm);
    const [x, y] = placeXY(f.hand, joints);
    if (f.pose) {
      depth = roughDepth(f.pose[`wrist${suffix}`], f.pose.shoulderL, f.pose.shoulderR);
    }
    const elbow = f.pose?.[`elbow${suffix}`];
    posed.push({
      t: f.t,
      position: new Vector3(x, y, depth),
      turns,
      joints,
      elbow: elbow ? new Vector3(elbow.at[0], elbow.at[1], 0) : null,
    });
  }

  // Only the estimated depth is smoothed (over about 0.1 s). Hand shape, screen
  // position and timing stay as recorded.
  const needed = posed.map((p) => {
    let z = p.position.z;
    for (const j of p.joints) {
      const surface = frontSurface(p.position.x + j.x, p.position.y + j.y);
      if (surface > -Infinity) z = Math.max(z, surface + FINGER_THICKNESS - j.z);
    }
    return z;
  });
  posed.forEach((p, i) => {
    let sum = 0;
    let weight = 0;
    posed.forEach((q, k) => {
      const w = Math.exp(-(((q.t - p.t) / 0.05) ** 2));
      sum += w * needed[k];
      weight += w;
    });
    p.position.z = Math.max(sum / weight, needed[i]);
  });
  for (const p of posed) for (const j of p.joints) j.add(p.position);
  return posed;
}

/** Times where the hand was lost inside the part that plays. */
export function trackingGaps(sign: SignData): [number, number][] {
  const inside = sign.frames.filter((f) => f.t >= sign.tracked[0] && f.t <= sign.tracked[1]);
  const gaps: [number, number][] = [];
  let lastSeen = sign.tracked[0];
  let missing = false;
  for (const f of inside) {
    if (!f.hand) {
      missing = true;
      continue;
    }
    if (missing) gaps.push([lastSeen, f.t]);
    missing = false;
    lastSeen = f.t;
  }
  return gaps;
}
