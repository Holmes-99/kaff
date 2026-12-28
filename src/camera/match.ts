import type { SignData, TrackedHand, Vec3 } from "../player/types";

/**
 * Telling signs apart from a webcam. A sign is read as three things that
 * signers use too: the handshape, which way the palm faces, and where the hand
 * is and moves relative to the face. The learner's try is compared with every
 * sign it could be, in time-stretched order (dynamic time warping), so signing
 * slower or faster than the recording doesn't matter.
 *
 * Hands come in the same form as the recordings (see tools/extract_motion.py):
 * `at` in face heights from the face centre, `shape` in metres from the wrist.
 */

export interface Features {
  /** Bend of each finger joint and how far the thumb tip is from each fingertip. */
  shape: number[];
  /** Palm normal and finger direction, unit vectors. */
  facing: number[];
  /** Middle of the hand relative to the face, in face heights. */
  place: [number, number];
  /** Which way the hand is moving, as a share of its usual speed in that sign. */
  motion?: [number, number];
}

const FINGERS = [[1, 2, 3, 4], [5, 6, 7, 8], [9, 10, 11, 12], [13, 14, 15, 16], [17, 18, 19, 20]];

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const len = (a: Vec3) => Math.hypot(a[0], a[1], a[2]);
const unit = (a: Vec3): Vec3 => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** The same hand as seen in a mirror: a left-handed signer, or a flipped camera. */
export function mirror(hand: TrackedHand): TrackedHand {
  return {
    at: hand.at.map(([x, y]) => [-x, y]),
    shape: hand.shape.map(([x, y, z]) => [-x, y, z]),
  };
}

export function features(hand: TrackedHand): Features {
  const p = hand.shape;
  const palm = len(sub(p[9], p[0])) || 0.08;
  const shape: number[] = [];
  for (const ids of FINGERS) {
    let prev = sub(ids === FINGERS[0] ? p[1] : p[ids[0]], p[0]);
    for (let k = 0; k < 3; k++) {
      const bone = sub(p[ids[k + 1]], p[ids[k]]);
      shape.push(Math.acos(Math.max(-1, Math.min(1, dot(unit(prev), unit(bone))))));
      prev = bone;
    }
  }
  for (const tip of [8, 12, 16, 20]) shape.push(Math.min(1.5, len(sub(p[4], p[tip])) / palm));
  const up = unit(sub(p[9], p[0]));
  const across = unit(sub(p[5], p[17]));
  const normal = unit(cross(across, up));
  // How far apart neighbouring fingers are (U or V, 4 or B), counted twice
  // because it is the only difference between some letters.
  for (const [i, j] of [[5, 9], [9, 13], [13, 17]]) {
    const gap = Math.acos(Math.max(-1, Math.min(1, dot(unit(sub(p[i + 2], p[i])), unit(sub(p[j + 2], p[j]))))));
    shape.push(2 * gap, 2 * gap);
  }
  // R: the middle finger crosses over the index.
  shape.push(3 * Math.max(-0.5, Math.min(0.5, dot(sub(p[8], p[12]), across) / palm)));
  const [x, y] = [0, 9].reduce(([sx, sy], i) => [sx + hand.at[i][0] / 2, sy + hand.at[i][1] / 2], [0, 0]);
  return { shape, facing: [...normal, ...up], place: [x, y] };
}

/** How different two moments are: handshape, facing, place and movement. */
function apart(a: Features, b: Features): [number, number, number, number] {
  let s = 0;
  for (let i = 0; i < a.shape.length; i++) s += Math.abs(a.shape[i] - b.shape[i]);
  let f = 0;
  for (let i = 0; i < 6; i++) f += (a.facing[i] - b.facing[i]) ** 2;
  const l = Math.hypot(a.place[0] - b.place[0], a.place[1] - b.place[1]);
  const ma = a.motion ?? [0, 0], mb = b.motion ?? [0, 0];
  return [s / a.shape.length, Math.sqrt(f / 2), l, Math.min(2, Math.hypot(ma[0] - mb[0], ma[1] - mb[1]))];
}

/**
 * How much each part counts. A wrong handshape matters most; place is forgiving.
 * Movement tells apart signs made in the same place, like HAPPY (brushing up) and MY.
 */
const WEIGHT = [1.6, 0.8, 0.45, 0.4];

/** Below this speed (face heights per moment) a hand counts as still, not as moving slowly. */
const STILL_SPEED = 0.05;

/** Add which way the hand moves at each moment, measured against its usual speed in the sign. */
function withMotion(frames: Features[]): Features[] {
  const n = frames.length;
  if (n < 3) return frames;
  const step = (i: number, j: number): [number, number] =>
    [frames[j].place[0] - frames[i].place[0], frames[j].place[1] - frames[i].place[1]];
  let total = 0;
  for (let i = 1; i < n; i++) total += Math.hypot(...step(i - 1, i));
  const usual = Math.max(total / (n - 1), STILL_SPEED);
  return frames.map((f, i) => {
    const [dx, dy] = step(Math.max(0, i - 1), Math.min(n - 1, i + 1));
    const k = (i === 0 || i === n - 1 ? 1 : 0.5) / usual;
    return { ...f, motion: [dx * k, dy * k] };
  });
}

/** At most this many moments are compared, evenly spread, to keep it quick. */
const SAMPLES = 24;

function spread<T>(list: T[], n = SAMPLES): T[] {
  if (list.length <= n) return list;
  return Array.from({ length: n }, (_, i) => list[Math.round((i * (list.length - 1)) / (n - 1))]);
}

/** A recorded sign as the moments the hand was tracked, ready to compare. */
export interface Reference {
  id: string;
  moving: boolean;
  frames: Features[];
}

/** How far the hand travels in a sign, in face heights. Letters barely move. */
function travel(frames: Features[]) {
  let d = 0;
  for (let i = 1; i < frames.length; i++) {
    d += Math.hypot(frames[i].place[0] - frames[i - 1].place[0], frames[i].place[1] - frames[i - 1].place[1]);
  }
  return d;
}

export function reference(sign: SignData): Reference {
  const hands = sign.frames
    .filter((f) => f.hand && f.t >= sign.tracked[0] && f.t <= sign.tracked[1])
    .map((f) => (sign.hand === "left" ? mirror(f.hand!) : f.hand!));
  const frames = spread(hands).map(features);
  return { id: sign.id, moving: travel(frames) > 0.35, frames };
}

export interface Score {
  id: string;
  /** Lower is closer. */
  cost: number;
  /** Above this, a try isn't counted as the sign even when it is the closest. */
  limit: number;
  /** The average difference in handshape, facing and place along the best match. */
  parts: [number, number, number];
}

/**
 * Compare a try with a recorded sign. A sign that moves is matched along its
 * whole path, and with its direction of movement; the try may start before the
 * sign and end after it (the hand coming up and going down). A held one (most
 * letters) is matched against how the try ended, where the learner held their
 * hand still.
 */
export function compare(attempt: Features[], ref: Reference): Score {
  const open = ref.moving;
  const a = open ? withMotion(spread(attempt)) : spread(attempt.slice(-Math.max(3, Math.round(attempt.length / 3))), 8);
  const b = open ? withMotion(ref.frames) : spread(ref.frames.slice(Math.floor(ref.frames.length / 3)), 8);
  const n = a.length, m = b.length;
  const INF = Infinity;
  const cost = Array.from({ length: n + 1 }, () => new Float64Array(m + 1).fill(INF));
  const steps = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  const sums = Array.from({ length: n + 1 }, () => Array.from({ length: m + 1 }, () => [0, 0, 0]));
  cost[0][0] = 0;
  // Frames before the sign starts are skipped for free.
  if (open) for (let i = 1; i <= n; i++) cost[i][0] = 0;
  for (let i = 1; i <= n; i++) {
    for (let j = 1; j <= m; j++) {
      const d = apart(a[i - 1], b[j - 1]);
      const here = d[0] * WEIGHT[0] + d[1] * WEIGHT[1] + d[2] * WEIGHT[2] + d[3] * WEIGHT[3];
      let best = cost[i - 1][j - 1], from: [number, number] = [i - 1, j - 1];
      if (cost[i - 1][j] < best) { best = cost[i - 1][j]; from = [i - 1, j]; }
      if (cost[i][j - 1] < best) { best = cost[i][j - 1]; from = [i, j - 1]; }
      cost[i][j] = best + here;
      steps[i][j] = steps[from[0]][from[1]] + 1;
      const s = sums[from[0]][from[1]];
      sums[i][j] = [s[0] + d[0], s[1] + d[1], s[2] + d[2]];
    }
  }
  // So are frames after it ends, as long as at least half the try is the sign.
  let end = n;
  if (open) {
    let best = Infinity;
    for (let i = Math.ceil(n / 2); i <= n; i++) {
      const v = cost[i][m] / (steps[i][m] || 1);
      if (v < best && steps[i][m] >= Math.max(m, n / 2)) { best = v; end = i; }
    }
  }
  const k = steps[end][m] || 1;
  const s = sums[end][m];
  return { id: ref.id, cost: cost[end][m] / k, limit: open ? CLOSE_ENOUGH_MOVING : CLOSE_ENOUGH, parts: [s[0] / k, s[1] / k, s[2] / k] };
}

/** Best guesses first. Each try is read as both hands, so left-handed learners are matched too. */
export function rank(attempt: TrackedHand[], refs: Reference[]): Score[] {
  const as = attempt.map(features);
  const flipped = attempt.map((h) => features(mirror(h)));
  return refs
    .map((r) => {
      const x = compare(as, r), y = compare(flipped, r);
      return x.cost <= y.cost ? x : y;
    })
    .sort((p, q) => p.cost - q.cost);
}

/** Above this, a held sign isn't counted as right even when it is the closest. */
export const CLOSE_ENOUGH = 0.75;

/**
 * The same for a sign that moves. Its cost also counts movement, so it runs
 * higher: this passes 9 in 10 correct tries by real signers (half of the
 * PopSign test signers; the other half were kept to check it).
 */
export const CLOSE_ENOUGH_MOVING = 1.15;
