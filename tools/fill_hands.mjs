/**
 * Fill in a performance's lost hands where the arm is still seen:
 *   node tools/fill_hands.mjs <song id>
 *
 * The hand tracker loses a hand that turns side-on, blurs or crosses the
 * other one, while the body tracker still sees that wrist. In those frames the
 * hand is put back at the body tracker's wrist, in the shape of the nearest
 * frame where it was tracked, so the arm keeps signing instead of dropping to
 * rest. A wrist below the waist is left alone: there the hand really is down.
 */
import fs from "node:fs";

const SEEN = 0.8; // how sure the body tracker must be of the wrist
const WAIST = -3; // face-heights below the face centre
const NEAREST = 3; // seconds: the furthest a tracked hand is borrowed from
const round = (x) => Math.round(x * 1000) / 1000;

const id = process.argv[2];
const file = `public/performances/${id}.json`;
const p = JSON.parse(fs.readFileSync(file, "utf8"));
const frames = p.frames;

let filled = 0;
for (const [side, key] of [["left", "wristL"], ["right", "wristR"]]) {
  const tracked = frames.map((f, i) => (f[side] ? i : -1)).filter((i) => i >= 0);
  if (!tracked.length) continue;
  // Where the hand tracker's wrist sits against the body tracker's, near frame i.
  const offset = (i) => {
    const f = frames[i];
    const w = f.pose?.[key];
    return w ? [f[side].at[0][0] - w.at[0], f[side].at[0][1] - w.at[1]] : [0, 0];
  };
  let k = 0;
  frames.forEach((f, i) => {
    if (f[side]) return;
    const w = f.pose?.[key];
    if (!w || w.seen < SEEN || w.at[1] < WAIST) return;
    while (k + 1 < tracked.length && tracked[k + 1] < i) k++;
    const near = [tracked[k], tracked[k + 1]].filter((j) => j !== undefined)
      .sort((a, b) => Math.abs(frames[a].t - f.t) - Math.abs(frames[b].t - f.t))[0];
    if (Math.abs(frames[near].t - f.t) > NEAREST) return;
    const from = frames[near][side];
    const [ox, oy] = offset(near);
    const [x0, y0] = from.at[0];
    const dx = w.at[0] + ox - x0, dy = w.at[1] + oy - y0;
    f[side] = { at: from.at.map(([x, y]) => [round(x + dx), round(y + dy)]), shape: from.shape };
    filled++;
  });
}
fs.writeFileSync(file, JSON.stringify(p));
console.log(`${id}: filled ${filled} hands (${(filled / p.fps).toFixed(1)} s)`);
