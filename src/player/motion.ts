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
