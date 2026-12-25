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

/**
 * The right hand at rest, as the signer on screen holds it. Each signer model
 * carries its own (see tools/build_signer.py); signs are posed against it.
 */
let restHand: number[][] = rest.joints;
export function useRestHand(joints: number[][]) {
  restHand = joints;
}

export function restJoints(side: Side): Vector3[] {
  const sx = side === "right" ? 1 : -1;
  return restHand.map(([x, y, z]) => new Vector3(x * sx, y, z));
}

/** Orientation of the palm, worked out the same way for resting and tracked hands. */
export function palmTurn(p: Vector3[]): Quaternion {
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
/**
 * How far the middle and end joints of a finger may bend, in radians: back
 * (negative) and towards the palm. A little looser than a typical hand.
 */
const BEND: [number, number][] = [
  [MathUtils.degToRad(-8), MathUtils.degToRad(110)],
  [MathUtils.degToRad(-15), MathUtils.degToRad(90)],
];

/** flex is 1 for the right hand and -1 for the left: which way a curl turns. */
function poseHand(shape: Vec3[], restPts: Vector3[], restPalm: Quaternion, flex: number) {
  const pts = shape.map((v) => new Vector3(...v));
  const palm = palmTurn(pts).multiply(restPalm.clone().invert());
  const turns = [palm];
  const joints: Vector3[] = Array.from({ length: 21 }, () => new Vector3());
  // Across the palm, from little finger to index, at rest. Finger joints bend around it.
  const across = restPts[5].clone().sub(restPts[17]).normalize();
  for (const name of FINGER_NAMES) {
    const ids = FINGERS[name];
    joints[ids[0]].copy(restPts[ids[0]]).applyQuaternion(palm);
    let parent = palm;
    for (let k = 0; k < 3; k++) {
      const segment = restPts[ids[k + 1]].clone().sub(restPts[ids[k]]);
      const want = pts[ids[k + 1]].clone().sub(pts[ids[k]]).normalize();
      const have = segment.clone().normalize().applyQuaternion(parent);
      // The middle and end joints of a finger are hinges: they only curl, never
      // twist sideways. Tracking noise that bends them sideways is removed, so
      // fingers stay clean and straight-edged. Knuckles and the thumb keep
      // their full freedom.
      if (k > 0 && name !== "thumb") {
        const axis = across.clone().applyQuaternion(parent);
        want.addScaledVector(axis, -want.dot(axis));
        if (want.lengthSq() < 1e-6) want.copy(have);
        want.normalize();
        // A real finger joint curls towards the palm and barely bends back.
        // Blurred frames often bend it back or fold it past its limit, which
        // looks broken, so each bend is kept within what a hand can do.
        const bone = joints[ids[k]].clone().sub(joints[ids[k - 1]]);
        bone.addScaledVector(axis, -bone.dot(axis)).normalize();
        const bend = flex * Math.sign(bone.clone().cross(want).dot(axis)) * bone.angleTo(want);
        const [least, most] = BEND[k - 1];
        const kept = MathUtils.clamp(bend, least, most);
        if (kept !== bend) want.copy(bone).applyAxisAngle(axis, kept * flex).normalize();
      }
      const turn = new Quaternion().setFromUnitVectors(have, want).multiply(parent);
      turns.push(turn);
      joints[ids[k + 1]].copy(segment).applyQuaternion(turn).add(joints[ids[k]]);
      parent = turn;
    }
  }
  return { turns, joints };
}

/** How far forward the signer's body is at (x, y); -Infinity where there is no body. */
export type BodySurface = (x: number, y: number) => number;
export const FINGER_THICKNESS = 0.06; // half a finger, from the joint to the skin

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

/**
 * In a fast move the hand blurs and the tracker guesses its fingers, so they
 * flicker. The faster the wrist moves, the more each frame's finger shape is
 * averaged with its neighbours' (up to about a tenth of a second). Still
 * hands keep every frame as recorded. Gaps are never averaged across.
 */
function steadyShapes(frames: SignData["frames"]): (Vec3[] | null)[] {
  const speed = frames.map((f, i) => {
    const a = frames[i - 1]?.hand, b = frames[i + 1]?.hand;
    if (!f.hand || !a || !b) return 0;
    const dt = frames[i + 1].t - frames[i - 1].t;
    return Math.hypot(b.at[0][0] - a.at[0][0], b.at[0][1] - a.at[0][1]) / Math.max(dt, 1e-3);
  });
  return frames.map((f, i) => {
    if (!f.hand) return null;
    const sigma = 0.015 + 0.05 * MathUtils.smoothstep(speed[i], 2, 8);
    const sum = f.hand.shape.map(() => [0, 0, 0]);
    let weight = 0;
    const add = (k: number) => {
      const w = Math.exp(-(((frames[k].t - f.t) / sigma) ** 2) / 2);
      frames[k].hand!.shape.forEach((v, j) => { sum[j][0] += w * v[0]; sum[j][1] += w * v[1]; sum[j][2] += w * v[2]; });
      weight += w;
    };
    for (let k = i; k >= 0 && frames[k].hand && f.t - frames[k].t < 3 * sigma; k--) add(k);
    for (let k = i + 1; k < frames.length && frames[k].hand && frames[k].t - f.t < 3 * sigma; k++) add(k);
    return sum.map(([x, y, z]) => [x / weight, y / weight, z / weight] as Vec3);
  });
}

export function poseSign(sign: SignData, frontSurface: BodySurface): PosedFrame[] {
  const restPts = restJoints(sign.hand);
  const restPalm = palmTurn(restPts);
  const suffix = sign.hand === "left" ? "L" : "R";
  const posed: PosedFrame[] = [];
  let depth = 0.45;

  const shapes = steadyShapes(sign.frames);
  sign.frames.forEach((f, i) => {
    if (!f.hand) return; // gaps stay gaps; the player marks and bridges them
    const { turns, joints } = poseHand(shapes[i]!, restPts, restPalm, sign.hand === "right" ? 1 : -1);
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
  });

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
    // Neighbours more than 0.2 s away weigh nothing, so only nearby frames are read.
    let sum = 0;
    let weight = 0;
    for (let k = i; k >= 0 && p.t - posed[k].t < 0.2; k--) {
      const w = Math.exp(-(((posed[k].t - p.t) / 0.05) ** 2));
      sum += w * needed[k];
      weight += w;
    }
    for (let k = i + 1; k < posed.length && posed[k].t - p.t < 0.2; k++) {
      const w = Math.exp(-(((posed[k].t - p.t) / 0.05) ** 2));
      sum += w * needed[k];
      weight += w;
    }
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
