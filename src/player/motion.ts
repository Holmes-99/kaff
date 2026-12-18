// Tracked movement arrives as 30 samples a second with some jitter. These
// helpers smooth it and play it back along curves instead of straight lines.
// A missing value is NaN, and stays missing.

/** A value sampled over time: one row of numbers per moment. */
export interface Track {
  t: number[];
  rows: number[][];
}

/**
 * Gaussian smoothing over time. `sigma` is in samples. It looks both ways, so
 * nothing is delayed, and edges use only the samples that exist.
 */
export function smooth(track: Track, sigma: number): Track {
  const reach = Math.ceil(sigma * 2.5);
  const weights = Array.from({ length: reach * 2 + 1 }, (_, i) =>
    Math.exp(-((i - reach) ** 2) / (2 * sigma * sigma)));
  const rows = track.rows.map((row, i) => row.map((own, c) => {
    if (Number.isNaN(own)) return NaN;
    let sum = 0;
    let total = 0;
    for (let d = -reach; d <= reach; d++) {
      const value = track.rows[i + d]?.[c];
      if (value === undefined || Number.isNaN(value)) continue;
      sum += value * weights[d + reach];
      total += weights[d + reach];
    }
    return sum / total;
  }));
  return { t: track.t, rows };
}

function catmullRom(p0: number, p1: number, p2: number, p3: number, k: number) {
  if (Number.isNaN(p1) || Number.isNaN(p2)) return Number.isNaN(p1) ? p2 : p1;
  if (Number.isNaN(p0)) p0 = p1;
  if (Number.isNaN(p3)) p3 = p2;
  const k2 = k * k;
  return 0.5 * (2 * p1 + (p2 - p0) * k + (2 * p0 - 5 * p1 + 4 * p2 - p3) * k2
    + (3 * p1 - p0 - 3 * p2 + p3) * k2 * k);
}

/** The track at time `t`, on a smooth curve through the samples. */
export function sample(track: Track, t: number): number[] {
  const { t: times, rows } = track;
  const last = times.length - 1;
  if (t <= times[0]) return rows[0].slice();
  if (t >= times[last]) return rows[last].slice();
  // The last sample at or before `t`, found by halving (tracks can be minutes long).
  let lo = 0;
  let hi = last - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (times[mid] <= t) lo = mid;
    else hi = mid - 1;
  }
  const i = lo;
  const k = (t - times[i]) / (times[i + 1] - times[i]);
  const [a, b, c, d] = [rows[Math.max(0, i - 1)], rows[i], rows[i + 1], rows[Math.min(last, i + 2)]];
  return b.map((_, n) => catmullRom(a[n], b[n], c[n], d[n], k));
}

/** Smootherstep: starts and ends at rest, for the hand rising and lowering. */
export const ease = (k: number) => {
  const x = Math.min(1, Math.max(0, k));
  return x * x * x * (x * (x * 6 - 15) + 10);
};

// Steadier hands. A signer's hand moves along a clean path and holds still
// between movements; tracking adds a shiver on top of both. The wrist is
// smoothed hard while it is slow and lightly while it moves fast, so holds stay
// put and quick taps keep their snap. The fingers are smoothed as a shape
// around the wrist, and while the hand holds, its shape is locked.

/** Smoothing of the wrist, in seconds: while it holds, and while it moves fast. */
const WRIST_SLOW = 0.11;
const WRIST_FAST = 0.05;
/** Smoothing of the finger shape and the elbow, in seconds. */
const FINGERS = 0.07;
const ELBOW = 0.1;
/** Wrist speeds, in face heights a second: below HOLD_SPEED it holds, above MOVE_SPEED it moves. */
const HOLD_SPEED = 0.7;
const MOVE_SPEED = 2.6;
/** A hold must last this long (seconds) for its shape to be locked. */
const HOLD_MIN = 0.12;

/** Gaussian smoothing of some columns, each sample with its own width (in samples). */
function smoothCols(rows: number[][], cols: number[], sigma: (i: number) => number) {
  return rows.map((row, i) => {
    const s = Math.max(0.3, sigma(i));
    const reach = Math.ceil(s * 2.5);
    const out = row.slice();
    for (const c of cols) {
      if (Number.isNaN(row[c])) continue;
      let sum = 0;
      let total = 0;
      for (let d = -reach; d <= reach; d++) {
        const value = rows[i + d]?.[c];
        if (value === undefined || Number.isNaN(value)) continue;
        const w = Math.exp(-(d * d) / (2 * s * s));
        sum += value * w;
        total += w;
      }
      out[c] = sum / total;
    }
    return out;
  });
}

const range = (a: number, b: number) => Array.from({ length: b - a }, (_, i) => a + i);
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

/**
 * Smooth a hand track (wrist 0-2, 21 joints 3-65, elbow 66-68) into steady
 * movement: clean paths, firm holds, still fingers.
 */
export function steady(track: Track): Track {
  const { t } = track;
  const n = t.length;
  if (n < 3) return smooth(track, 1);
  const step = (t[n - 1] - t[0]) / (n - 1);
  const samples = (seconds: number) => seconds / step;

  // How fast the wrist moves at each sample, measured on a lightly smoothed copy.
  const light = smooth(track, 1.2).rows;
  const speed = light.map((_, i) => {
    const a = light[Math.max(0, i - 1)];
    const b = light[Math.min(n - 1, i + 1)];
    const dt = t[Math.min(n - 1, i + 1)] - t[Math.max(0, i - 1)];
    return dt > 0 ? Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / dt : 0;
  });
  const moving = speed.map((v) => clamp01((v - HOLD_SPEED) / (MOVE_SPEED - HOLD_SPEED)));

  // The wrist and elbow.
  let rows = smoothCols(track.rows, [0, 1, 2], (i) => samples(WRIST_SLOW + (WRIST_FAST - WRIST_SLOW) * moving[i]));
  rows = smoothCols(rows, [66, 67, 68], () => samples(ELBOW));

  // The fingers, as a shape around the raw wrist, smoothed.
  const joints = range(3, 66);
  const shape = track.rows.map((row) => row.map((v, c) => (c >= 3 && c < 66 ? v - row[c % 3] : v)));
  let fingers = smoothCols(shape, joints, () => samples(FINGERS));

  // Holds: runs where the hand is slow. Each takes the average shape of its run.
  const holding = moving.map((m) => m < 0.35);
  const lock = new Array<number>(n).fill(0);
  const locked = fingers.map((row) => row.slice());
  for (let i = 0; i < n;) {
    if (!holding[i]) { i++; continue; }
    let j = i;
    while (j + 1 < n && holding[j + 1]) j++;
    if (t[j] - t[i] >= HOLD_MIN) {
      for (const c of joints) {
        let sum = 0;
        let count = 0;
        for (let k = i; k <= j; k++) if (!Number.isNaN(fingers[k][c])) { sum += fingers[k][c]; count++; }
        if (count > 0) for (let k = i; k <= j; k++) locked[k][c] = sum / count;
      }
      for (let k = i; k <= j; k++) lock[k] = 1;
    }
    i = j + 1;
  }
  // Ease in and out of each lock so the fingers never snap.
  const lockSoft = smooth({ t, rows: lock.map((v) => [v]) }, samples(0.05)).rows.map((r) => r[0]);
  fingers = fingers.map((row, i) => row.map((v, c) =>
    (c >= 3 && c < 66 && !Number.isNaN(v) ? v + (locked[i][c] - v) * lockSoft[i] : v)));

  // Put the shape back on the smoothed wrist.
  rows = rows.map((row, i) => row.map((v, c) => (c >= 3 && c < 66 ? fingers[i][c] + row[c % 3] : v)));
  return { t, rows };
}
