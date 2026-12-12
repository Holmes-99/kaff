/**
 * Give two-handed signs their second hand:
 *   node tools/two_hands.mjs
 *
 * PopSign was recorded for a phone game, so its signers use one hand even for
 * signs that take two. Checked against Lifeprint and Handspeak, these signs
 * need the other hand, in one of three ways:
 *
 *   mirror  both hands make the same movement (SAD, NOW, CRY, ROOM)
 *   base    the other hand is held still and the first touches it
 *           (TIME, TOUCH, FIRST, FALL, BROTHER, EVERY)
 *   built   the recording is a different sign, so both hands are built by
 *           hand (KISS: two flat-O hands meeting; GO: index fingers arcing forward)
 *
 * The other hand is written into each frame as `other`, in the same form as
 * a tracked hand. Running it again starts from the recordings each time.
 */
import fs from "node:fs";
import { HANDS, F, T, shape, add, sub, mul, mix, unit, cross } from "./build_letters.mjs";

const METRES = 0.177; // one face height, as in build_letters.mjs
const PICTURE = 1.1;
const round = (x) => Math.round(x * 10000) / 10000;

const flatO = shape({ index: [50, 25, 10], middle: [50, 25, 10], ring: [52, 25, 10], pinky: [55, 25, 10], spread: 0.3, thumb: T.touch(12, -0.02) });
const indexUp = HANDS[1];

/**
 * Turn a hand from its own frame (x towards the thumb, y up the fingers, z out
 * of the palm) into the picture, given where its fingers point and its palm
 * faces, for either hand.
 */
function place(joints, side, fingers, palm) {
  const u = unit(fingers);
  const n = unit(sub(palm, mul(u, palm.reduce((s, x, i) => s + x * u[i], 0))));
  const thumb = side === "right" ? cross(u, n) : cross(n, u);
  return joints.map(([a, b, c]) => add(add(mul(thumb, a), mul(u, b)), mul(n, c)));
}

/** A hand in the recordings' form, its wrist at `wrist` in the picture. */
function tracked(world, wrist) {
  return {
    at: world.map((p) => [round(wrist[0] + p[0] * PICTURE), round(wrist[1] + p[1] * PICTURE)]),
    shape: world.map((p) => p.map((x) => round(x * METRES))),
  };
}

const mirrorHand = (h) => h && {
  at: h.at.map(([x, y]) => [round(-x), y]),
  shape: h.shape.map(([x, y, z]) => [round(-x), y, z]),
};

/** In the picture, towards the body's middle, for a hand on `side` (the signer's right is the viewer's left). */
const inward = (side) => (side === "right" ? [1, 0, 0] : [-1, 0, 0]);
const towards = (...parts) => parts.reduce((s, [v, k]) => add(s, mul(v, k)), [0, 0, 0]);
const UPV = [0, 1, 0], DOWNV = [0, -1, 0], FWD = [0, 0, 1];

/**
 * The still hands. `shape` and how it is held; `touch`, the joint of the still
 * hand that the moving hand reaches; `by`, the moving hand's joint that touches
 * it; `when`, the moment they touch: the moving joint's lowest point while signing, the first
 * or last frame, or the middle.
 */
const BASES = {
  time: { // index taps the back of the other wrist
    shape: HANDS.s, fingers: (i) => towards([i, 0.75], [FWD, 0.6]), palm: () => DOWNV,
    touch: 0, lift: 0.1, by: 8, when: "lowest",
  },
  touch: { // middle finger touches the back of the other hand
    shape: HANDS.b, fingers: (i) => towards([i, 0.8], [FWD, 0.6]), palm: () => DOWNV,
    touch: 9, lift: 0.08, by: 12, when: "lowest",
  },
  first: { // index strikes the other hand's raised thumb
    shape: HANDS[10], fingers: () => FWD, palm: (i) => i,
    touch: 4, lift: 0, by: 8, when: "lowest",
  },
  fall: { // the V stands on the other palm before it falls
    shape: HANDS.b, fingers: (i) => towards([i, 0.6], [FWD, 0.8]), palm: () => UPV,
    touch: 9, lift: 0.06, by: 12, when: "first",
  },
  brother: { // ends with the index fingers side by side
    shape: indexUp, fingers: (i) => towards([FWD, 0.9], [i, 0.4]), palm: () => DOWNV,
    touch: 6, lift: 0.08, by: 6, when: "last",
  },
  every: { // the knuckles brush down the other hand's thumb
    shape: HANDS[10], fingers: () => FWD, palm: (i) => i,
    touch: 3, lift: 0, by: 5, when: "middle",
  },
};

const MIRROR = ["sad", "now", "cry", "room"];

function contactFrame(frames, by, when) {
  const seen = frames.filter((f) => f.hand);
  if (when === "first") return seen[0];
  if (when === "last") return seen[seen.length - 1];
  if (when === "middle") return seen[Math.floor(seen.length / 2)];
  // The lowest point while signing, not as the hand drops away at the end.
  const during = seen.slice(Math.floor(seen.length * 0.2), Math.ceil(seen.length * 0.75));
  return during.reduce((a, b) => (b.hand.at[by][1] < a.hand.at[by][1] ? b : a));
}

function withBase(sign, base) {
  const side = sign.hand === "right" ? "left" : "right";
  const world = place(base.shape, side, base.fingers(inward(side)), base.palm(inward(side)));
  const hit = contactFrame(sign.frames, base.by, base.when).hand.at[base.by];
  // Put the still hand's touching joint just under the moving hand's.
  const wrist = [hit[0] - world[base.touch][0] * PICTURE, hit[1] - base.lift - world[base.touch][1] * PICTURE];
  const other = tracked(world, wrist);
  return sign.frames.map((f) => ({ ...f, other }));
}

/** KISS: two flat-O hands, fingertips towards each other, meet twice in front of the chin while the lips pucker. */
function buildKiss(sign) {
  const fps = 30, seconds = 1.6;
  const pucker = sign.faceShapes.indexOf("mouthPucker");
  const still = sign.frames.find((f) => f.pose) ?? sign.frames[0];
  const frames = [];
  for (let i = 0; i <= seconds * fps; i++) {
    const t = i / fps;
    // Apart, meet, part a little, meet again, hold.
    const k = t < 0.35 ? t / 0.35 : t < 0.6 ? 1 : t < 0.8 ? 1 - 0.35 * Math.sin(((t - 0.6) / 0.2) * Math.PI) : 1;
    const gap = mix([0.55], [0.13], Math.min(1, k))[0];
    const hand = (side) => {
      const i = inward(side);
      const world = place(flatO, side, towards([i, 1], [FWD, 0.35], [UPV, 0.15]), towards([DOWNV, 1], [FWD, 0.2]));
      // Fingertips (12) meet in the middle, a little below the chin.
      const tipX = side === "right" ? -gap / 2 : gap / 2;
      return tracked(world, [tipX - world[12][0] * PICTURE, -1.05 - world[12][1] * PICTURE]);
    };
    const face = still.face ? still.face.slice() : null;
    if (face && pucker >= 0) face[pucker] = Math.max(face[pucker], 0.7 * Math.min(1, t / 0.35));
    frames.push({ t: round(t), hand: hand("right"), other: hand("left"), pose: still.pose, head: still.head, face });
  }
  return { ...sign, seconds, fps, tracked: [0, seconds], frames };
}

/** GO: both index fingers start upright in front of the chest and arc forward and out, pointing ahead. */
function buildGo(sign) {
  const fps = 30, seconds = 1.0;
  const still = sign.frames.find((f) => f.pose) ?? sign.frames[0];
  const frames = [];
  for (let i = 0; i <= seconds * fps; i++) {
    const t = i / fps;
    const k = Math.min(1, Math.max(0, (t - 0.15) / 0.55));
    const e = k * k * (3 - 2 * k);
    const hand = (side) => {
      const i = inward(side);
      const fingers = towards([UPV, 1 - e], [FWD, 0.2 + 1.1 * e], [i, 0.1]);
      const world = place(indexUp, side, fingers, towards([i, 0.7], [FWD, -0.3]));
      const x = (side === "right" ? -1 : 1) * (0.5 + 0.15 * e);
      return tracked(world, [x, -1.75 + 0.25 * e]);
    };
    frames.push({ t: round(t), hand: hand("right"), other: hand("left"), pose: still.pose, head: still.head, face: still.face });
  }
  return { ...sign, seconds, fps, tracked: [0, seconds], frames };
}

const NOTES = {
  kiss: "Both hands in a flat O, fingertips meeting in front of you, lips puckered. Some signers touch the lips and then the cheek with one hand.",
  go: "Both index fingers point up, then arc forward to point the way you go. One hand is common in quick signing.",
  sad: "Both open hands, palms facing you, slide down in front of your face.",
  now: "Both Y hands, palms up, drop a little in front of you.",
  cry: "Both index fingers trace tears down your cheeks. One hand is also used.",
  room: "Both flat hands show the walls of the room.",
  time: "Tap the back of your other wrist with a bent index finger.",
  touch: "The middle finger touches the back of your other hand.",
  first: "Your index finger strikes the thumb of your other hand.",
  fall: "Two fingers stand on your other palm, then fall off it.",
  brother: "From your forehead, bring your hand down beside your other index finger.",
  every: "Brush the knuckles of one thumbs-up hand down the thumb of the other.",
};

const index = JSON.parse(fs.readFileSync("public/signs/index.json", "utf8"));
const original = (id) => JSON.parse(fs.readFileSync(`public/signs/${id}.json`, "utf8"));

const changed = [];
for (const id of [...MIRROR, ...Object.keys(BASES), "kiss", "go"]) {
  let sign = original(id);
  // Start again from the recording: drop any second hand from an earlier run.
  sign.frames = sign.frames.map(({ other, ...f }) => f);
  if (id === "kiss") sign = buildKiss(sign);
  else if (id === "go") sign = buildGo(sign);
  else if (MIRROR.includes(id)) sign.frames = sign.frames.map((f) => ({ ...f, other: mirrorHand(f.hand) }));
  else sign.frames = withBase(sign, BASES[id]);
  sign.note = NOTES[id];
  if (id === "kiss" || id === "go") {
    sign.foundPct = 100;
    sign.source = {
      ...sign.source,
      dataset: "Kaff",
      by: "Built by hand, following Lifeprint and Handspeak",
      licence: "MIT",
      file: "tools/two_hands.mjs",
      changes: "The PopSign recording showed a different form, so both hands are set joint by joint; arm and face from one moment of it (PopSign v1.0, CC BY 4.0).",
    };
  } else {
    sign.source = { ...sign.source, changes: `${sign.source.changes.replace(/ The other hand .*$/, "")} The other hand was added by tools/two_hands.mjs.` };
  }
  fs.writeFileSync(`public/signs/${id}.json`, JSON.stringify(sign));
  const entry = index.find((s) => s.id === id);
  if (entry) Object.assign(entry, { note: sign.note, seconds: sign.seconds, fps: sign.fps, tracked: sign.tracked, foundPct: sign.foundPct, source: sign.source });
  changed.push(id);
}
fs.writeFileSync("public/signs/index.json", JSON.stringify(index, null, 1) + "\n");
console.log(`two hands: ${changed.join(", ")}`);
