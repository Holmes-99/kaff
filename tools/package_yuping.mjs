/**
 * Package single signs from yuping's videos, shared with her permission:
 *   node tools/package_yuping.mjs <words.json> <motion dir>
 *
 * words.json lists each word she captioned on its own: the video, when the
 * caption was on screen, and which hand moved. <motion dir> holds the tracking
 * of each video from tools/extract_motion.py. Her videos, captions and tracking
 * stay out of the repository; only the chosen signs are written.
 *
 * Her front camera mirrored the videos (her bracelet is on the hand that
 * stays still, the left), so each sign is turned back the right way round.
 * A caption is on screen while the word is sung, which is shorter than the
 * sign, so a little before and after it is kept.
 */
import fs from "node:fs";

const [, , wordsPath, motionDir] = process.argv;

/** Kaff sign id, the word she captioned, its label and group, and which of her clips (0 = best tracked). */
export const SIGNS = [
  ["sorry", "sorry", "SORRY", "Everyday", 0],
  ["pretty", "pretty", "PRETTY", "Feelings", 0],
  ["afraid", "afraid", "AFRAID", "Feelings", 0],
  ["alone", "alone", "ALONE", "Feelings", 0],
  ["coconut", "coconut", "COCONUT", "Food", 0],
  ["cucumber", "cucumber", "CUCUMBER", "Food", 0],
  ["flower", "flowers", "FLOWER", "World", 0],
  ["inside", "inside", "INSIDE", "World", 0],
  ["colour", "colors", "COLOUR", "Colours", 0],
  ["today", "today", "TODAY", "Time", 0],
  ["someday", "someday", "SOMEDAY", "Time", 0],
  ["sometimes", "sometimes", "SOMETIMES", "Time", 0],
  ["forever", "forever", "FOREVER", "Time", 0],
  ["evening", "evening", "EVENING", "Time", 0],
  ["promise", "promise", "PROMISE", "Songs", 0],
  ["remember", "remember", "REMEMBER", "Songs", 0],
  ["dream", "dreaming", "DREAM", "Songs", 0],
];

const BEFORE = 0.35;
const AFTER = 0.45;

const mirrorAt = ([x, y]) => [-x, y];
const mirror3 = ([x, y, z]) => [-x, y, z];
const SWAP = (name) => name.replace(/L$/, "\0").replace(/R$/, "L").replace("\0", "R");
const swapSides = (name) => name.replace("Left", "\0").replace("Right", "Left").replace("\0", "Right");

function mirrorFrame(f, side, faceShapes) {
  const hand = f[side];
  const pose = f.pose && Object.fromEntries(Object.entries(f.pose).map(([k, p]) => [SWAP(k), { ...p, at: mirrorAt(p.at), world: mirror3(p.world) }]));
  const head = f.head && [[f.head[0][0], -f.head[0][1], -f.head[0][2]], mirror3(f.head[1]), mirror3(f.head[2])];
  const face = f.face && faceShapes.map((n) => f.face[faceShapes.indexOf(swapSides(n))]);
  return {
    t: f.t,
    hand: hand && { at: hand.at.map(mirrorAt), shape: hand.shape.map(mirror3) },
    pose,
    head,
    face,
  };
}

const words = JSON.parse(fs.readFileSync(wordsPath, "utf8"));
const index = JSON.parse(fs.readFileSync("public/signs/index.json", "utf8")).filter((s) => s.source.dataset !== "yuping");
const ids = new Set(index.map((s) => s.id));
const made = [];
for (const [id, word, label, group, pick] of SIGNS) {
  if (ids.has(id)) throw new Error(`${id} is already a Kaff sign`);
  const clip = words.filter((w) => w.word === word).sort((a, b) => b.pct - a.pct || b.move - a.move)[pick];
  if (!clip) throw new Error(`No clip of "${word}"`);
  const motion = JSON.parse(fs.readFileSync(`${motionDir}/${clip.video}.json`, "utf8"));
  const start = clip.start - BEFORE;
  const end = clip.end + AFTER;
  const frames = motion.frames
    .filter((f) => f.t >= start && f.t <= end)
    .map((f) => mirrorFrame({ ...f, t: Math.round((f.t - start) * 10000) / 10000 }, clip.hand, motion.faceShapes));
  const seen = frames.filter((f) => f.hand);
  const info = {
    id,
    label,
    group,
    hand: clip.hand === "left" ? "right" : "left",
    note: null,
    seconds: Math.round((end - start) * 1000) / 1000,
    fps: motion.fps,
    tracked: [seen[0].t, seen[seen.length - 1].t],
    foundPct: Math.round((100 * seen.length) / frames.length),
    reviewed: false,
    source: {
      dataset: "yuping",
      by: "yuping",
      licence: "Shared with her permission",
      file: `https://www.tiktok.com/@by.yuping/video/${clip.video}`,
      clipStart: Math.round(start * 1000) / 1000,
      changes: "Tracked from her video, which her camera had mirrored, so turned back the right way round.",
    },
  };
  fs.writeFileSync(`public/signs/${id}.json`, JSON.stringify({ ...info, faceShapes: motion.faceShapes, frames }));
  made.push(info);
}
fs.writeFileSync("public/signs/index.json", JSON.stringify([...index, ...made], null, 1) + "\n");
console.log(made.map((m) => `${m.id} ${m.seconds}s ${m.foundPct}%`).join("\n"));
