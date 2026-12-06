/**
 * Build the fingerspelled letters A to Z and the numbers 0 to 10:
 *   node tools/build_letters.mjs
 *
 * PopSign has no letters or numbers, so these are built by hand. Each one is a
 * handshape (how far each finger joint bends and where the thumb tip goes), an
 * orientation, and for J, Z and 10 a movement. They are written as sign files
 * like the recorded ones, so the player and the course treat them the same.
 * The arm and face come from one still moment of the recorded sign BYE, where
 * the hand is up beside the shoulder, the place you fingerspell.
 *
 * Handshapes follow the standard ASL manual alphabet and number signs. Numbers
 * 1 to 5 face the signer; letters and 6 to 9 face the viewer.
 */
import fs from "node:fs";
import { pathToFileURL } from "node:url";

const rest = JSON.parse(fs.readFileSync("src/player/hand-rest.json", "utf8")).joints;
const bye = JSON.parse(fs.readFileSync("public/signs/bye.json", "utf8"));

// ---------- small vector helpers ----------
const add = (a, b) => a.map((x, i) => x + b[i]);
const sub = (a, b) => a.map((x, i) => x - b[i]);
const mul = (a, s) => a.map((x) => x * s);
const dot = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0);
const len = (a) => Math.hypot(...a);
const unit = (a) => mul(a, 1 / (len(a) || 1));
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const mix = (a, b, t) => a.map((x, i) => x + (b[i] - x) * t);
const rad = (d) => (d * Math.PI) / 180;
/** Rotate v about a unit axis by an angle (Rodrigues). */
function turn(v, axis, angle) {
  const c = Math.cos(angle), s = Math.sin(angle);
  return add(add(mul(v, c), mul(cross(axis, v), s)), mul(axis, dot(axis, v) * (1 - c)));
}

// ---------- the resting hand in its own frame ----------
// a: across the palm towards the thumb, u: up the fingers, n: out of the palm.
// In the picture a right hand facing the viewer has a = +x, u = +y, n = +z.
const U0 = unit([5, 9, 13, 17].reduce((s, i) => add(s, mul(rest[i], 0.25)), [0, 0, 0]));
let A0 = sub(rest[5], rest[17]);
A0 = unit(sub(A0, mul(U0, dot(A0, U0))));
const N0 = cross(A0, U0);
const local = rest.map((p) => [dot(p, A0), dot(p, U0), dot(p, N0)]);
const bone = (i, j) => len(sub(local[j], local[i]));
const L = len(local[9]); // wrist to middle knuckle
const A = [1, 0, 0], UP = [0, 1, 0], N = [0, 0, 1];

const CHAINS = { index: [5, 6, 7, 8], middle: [9, 10, 11, 12], ring: [13, 14, 15, 16], pinky: [17, 18, 19, 20] };
const SPREAD = { index: 1, middle: -0.4, ring: -1, pinky: -1.8 };

/** Finger states: knuckle, middle and end joint bends in degrees, towards the palm. */
const F = {
  up: [0, 0, 0],
  fist: [88, 100, 65],
  flat: [88, 0, 0], // bent only at the knuckle
  curve: [35, 45, 30], // C
  round: [45, 70, 45], // O
  claw: [40, 122, 82], // E: tips curled tight, down onto the thumb
  hook: [15, 95, 55], // X
  drape: [80, 95, 40], // M and N, over the thumb
  bend: [55, 70, 35], // the folded finger of 6 to 9, down to meet the thumb
};

/**
 * One finger's joints. spread tilts it sideways in degrees per SPREAD step;
 * cross lays the middle finger over the index for R.
 */
function finger(name, [k, m, e], spread = 4, crossOver = 0) {
  const ids = CHAINS[name];
  let dir = turn(UP, N, rad(-SPREAD[name] * spread));
  if (crossOver) dir = turn(dir, N, rad(-crossOver));
  const side = unit(cross(N, dir)); // the hinge axis
  const pts = [local[ids[0]]];
  if (crossOver > 0) pts[0] = add(pts[0], [0, 0, 0.07]); // R: the middle finger crosses in front
  let angle = 0;
  [k, m, e].forEach((b, s) => {
    angle += rad(b);
    const d = turn(dir, side, -angle);
    pts.push(add(pts[s], mul(d, bone(ids[s], ids[s + 1]))));
  });
  return pts;
}

// ---------- the thumb ----------
// The thumb is set by angles, like a real one, rather than pulled to a point:
// yaw swings it across the palm (0 is straight up the hand, 90 out to the
// side, below 0 across the palm), lift brings it forward out of the palm, and
// mcp and ip bend its two outer joints. It curls towards the point `curl`.
const TL = [bone(1, 2), bone(2, 3), bone(3, 4)];
const CURL = [0.02, 0.3, 0.32]; // in front of the palm
const LIMITS = [[-50, 95], [-10, 95], [-10, 75], [-15, 90]];
const clamp = (x, [lo, hi]) => Math.min(hi, Math.max(lo, x));

function thumbJoints([yaw, lift, mcp, ip], curl = CURL) {
  const plane = add(mul(UP, Math.cos(rad(yaw))), mul(A, Math.sin(rad(yaw))));
  const d1 = unit(add(mul(plane, Math.cos(rad(lift))), mul(N, Math.sin(rad(lift)))));
  const p1 = local[1];
  const p2 = add(p1, mul(d1, TL[0]));
  let f = sub(curl, p2);
  f = unit(sub(f, mul(d1, dot(f, d1))));
  const axis = unit(cross(d1, f));
  const p3 = add(p2, mul(turn(d1, axis, rad(mcp)), TL[1]));
  const p4 = add(p3, mul(turn(d1, axis, rad(mcp + ip)), TL[2]));
  return [p1, p2, p3, p4];
}

/**
 * The thumb angles that put its tip at `tip` (and its middle joint near `via`,
 * if given), staying inside what a thumb can do and close to `start`.
 */
function reach(tip, { via = null, start = [15, 45, 20, 20], curl = CURL, limits = LIMITS } = {}) {
  const cost = (q) => {
    const t = thumbJoints(q, curl);
    let c = len(sub(t[3], tip)) ** 2;
    if (via) c += 0.5 * len(sub(t[2], via)) ** 2;
    return c + 1e-6 * q.reduce((s, x, i) => s + (x - start[i]) ** 2, 0);
  };
  const descend = (from) => {
    let p = from.map((x, i) => clamp(x, limits[i]));
    let best = cost(p);
    for (let step = 16; step > 0.05; step /= 2) {
      for (let it = 0; it < 80; it++) {
        let moved = false;
        for (let i = 0; i < 4; i++) {
          for (const s of [step, -step]) {
            const q = [...p];
            q[i] = clamp(q[i] + s, limits[i]);
            const c = cost(q);
            if (c < best) { best = c; p = q; moved = true; }
          }
        }
        if (!moved) break;
      }
    }
    return [best, p];
  };
  // Start from the suggested pose and from a spread of others; keep the best.
  let best = descend(start);
  for (const yaw of [-40, -10, 20, 50, 80])
    for (const lift of [0, 30, 60, 90])
      for (const bend of [0, 40]) {
        const r = descend([yaw, lift, bend, bend]);
        if (r[0] < best[0] - 1e-5) best = r;
      }
  return best[1];
}

/**
 * A handshape: each finger's state and the thumb. thumb is a function of the
 * posed fingers giving { tip, via, start, curl } to reach for, or fixed angles.
 */
function shape({ index = "fist", middle = "fist", ring = "fist", pinky = "fist", spread = 3, cross: crossOver = 0, thumb: th }) {
  const st = (s) => (typeof s === "string" ? F[s] : s);
  const j = new Array(21);
  j[0] = [0, 0, 0];
  const f = {
    index: finger("index", st(index), spread, crossOver ? -crossOver * 0.4 : 0),
    middle: finger("middle", st(middle), spread, crossOver),
    ring: finger("ring", st(ring), spread),
    pinky: finger("pinky", st(pinky), spread),
  };
  for (const [name, ids] of Object.entries(CHAINS)) ids.forEach((id, k) => (j[id] = f[name][k]));
  const want = th(j);
  const angles = Array.isArray(want) ? want : reach(want.tip, want);
  thumbJoints(angles, want.curl).forEach((p, k) => (j[1 + k] = p));
  return j;
}

// Where the thumb goes. Distances are in hand units: wrist to middle knuckle is
// about 0.53, a finger is about 0.11 thick and the thumb a little more.
const front = (p, d) => add(p, [0, 0, d]);
const T = {
  /** Folded across the palm, below the fingers (B, 4). */
  across: () => ({ tip: [-0.08, 0.4, 0.13], via: [0.12, 0.36, 0.16], start: [-20, 50, 30, 10], curl: [-0.5, 0.35, 0.1] }),
  /** Straight up the side of the fist, against the index finger (A). */
  side: () => ({ tip: [0.25, 0.5, 0.1], via: [0.29, 0.36, 0.1], start: [40, 5, 30, 0], curl: [-0.2, 0.9, 0.1], limits: [[0, 65], [-10, 30], [-10, 55], [-10, 30]] }),
  /** Straight up, clear of the fist (10). */
  up: () => ({ tip: [0.3, 0.72, 0.1], start: [15, 15, 0, 0] }),
  /** Across the front of the fingers, over the middle joints of index and middle (S, I). */
  overFist: (j) => ({ tip: front(add(mix(j[7], j[11], 0.8), [0, 0.05, 0]), 0.13), via: front(add(j[7], [0.1, 0.03, 0]), 0.14), start: [-10, 60, 30, 20], curl: [-0.5, 0.4, 0.3] }),
  /** Holding down a curled finger by its middle joint. */
  hold: (...ids) => (j) => ({ tip: front(mix(...ids.map((i) => j[i]), 0.5), 0.12), start: [-10, 60, 30, 20] }),
  /** Out to the side (L, Y, 3, 5). */
  out: () => [80, 20, 0, 5],
  /** Tucked low across the palm, under the curled fingertips (E). */
  underTips: (j) => ({ tip: add(mix(j[12], j[16], 0.5), [0, -0.08, 0]), via: add(j[8], [0.04, -0.08, 0]), start: [-20, 55, 30, 15], curl: [-0.5, 0.35, 0.12] }),
  /** Under the draped fingers, the tip showing between two of them (T, N, M). */
  between: (a, b) => (j) => ({ tip: add(mix(j[a], j[b], 0.5), [0, -0.11, -0.06]), via: [0.1, 0.33, 0.08], start: [-15, 50, 25, 15], curl: [-0.5, 0.35, 0.05] }),
  /** Touching a fingertip (O, F, D, 6 to 9). */
  touch: (tip, lift = 0) => (j) => ({ tip: add(j[tip], [0.03, lift, 0.04]), start: [0, 55, 20, 20] }),
  /** Opposite the fingertips with a gap (C). */
  gap: (j) => ({ tip: add(j[8], [0.06, -0.34, 0.02]), start: [20, 55, 10, 10] }),
  /** Alongside the index, pointing the same way (G, Q). */
  alongIndex: () => ({ tip: [0.25, 0.64, 0.13], start: [10, 25, 0, 0] }),
  /** Between index and middle, against the middle finger (K, P). */
  betweenUp: (j) => ({ tip: add(mix(j[9], j[10], 0.6), [0.06, 0, 0.03]), start: [0, 45, 20, 10] }),
};

const HANDS = {
  a: shape({ thumb: T.side }),
  b: shape({ index: "up", middle: "up", ring: "up", pinky: "up", spread: 0.6, thumb: T.across }),
  c: shape({ index: "curve", middle: "curve", ring: "curve", pinky: "curve", spread: 0.5, thumb: T.gap }),
  d: shape({ index: "up", middle: "round", ring: "round", pinky: "round", thumb: T.touch(12) }),
  e: shape({ index: "claw", middle: "claw", ring: "claw", pinky: "claw", spread: 0.3, thumb: T.underTips }),
  f: shape({ index: "round", middle: "up", ring: "up", pinky: "up", spread: 6, thumb: T.touch(8) }),
  g: shape({ index: "up", thumb: T.alongIndex }),
  h: shape({ index: "up", middle: "up", spread: 0.5, thumb: T.hold(14, 18) }),
  i: shape({ pinky: "up", thumb: T.overFist }),
  k: shape({ index: "up", middle: [40, 0, 0], spread: 6, thumb: T.betweenUp }),
  l: shape({ index: "up", thumb: T.out }),
  m: shape({ index: "drape", middle: "drape", ring: "drape", thumb: T.between(15, 19) }),
  n: shape({ index: "drape", middle: "drape", thumb: T.between(11, 15) }),
  o: shape({ index: "round", middle: "round", ring: "round", pinky: "round", spread: 0.5, thumb: T.touch(8, -0.02) }),
  r: shape({ index: "up", middle: "up", spread: -0.5, cross: 14, thumb: T.hold(14, 18) }),
  s: shape({ thumb: T.overFist }),
  t: shape({ index: [70, 100, 55], thumb: (j) => ({ tip: add(mix(j[5], j[9], 0.5), [0, 0.04, 0.16]), via: [0.24, 0.44, 0.24], start: [-5, 55, 25, 10] }) }),
  u: shape({ index: "up", middle: "up", spread: 0.4, thumb: T.hold(14, 18) }),
  v: shape({ index: "up", middle: "up", spread: 14, thumb: T.hold(14, 18) }),
  w: shape({ index: "up", middle: "up", ring: "up", spread: 9, thumb: T.hold(18, 19) }),
  x: shape({ index: "hook", thumb: T.hold(10, 14) }),
  y: shape({ pinky: "up", spread: 10, thumb: T.out }),
  4: shape({ index: "up", middle: "up", ring: "up", pinky: "up", spread: 6, thumb: T.across }),
  5: shape({ index: "up", middle: "up", ring: "up", pinky: "up", spread: 10, thumb: T.out }),
  3: shape({ index: "up", middle: "up", spread: 12, thumb: T.out }),
  6: shape({ index: "up", middle: "up", ring: "up", pinky: "bend", spread: 7, thumb: T.touch(20) }),
  7: shape({ index: "up", middle: "up", ring: "bend", pinky: "up", spread: 7, thumb: T.touch(16) }),
  8: shape({ index: "up", middle: "bend", ring: "up", pinky: "up", spread: 7, thumb: T.touch(12) }),
  9: shape({ index: "bend", middle: "up", ring: "up", pinky: "up", spread: 7, thumb: T.touch(8) }),
};
HANDS.j = HANDS.i;
HANDS.z = shape({ index: "up", thumb: T.hold(10, 14) });
HANDS.p = HANDS.k;
HANDS.q = HANDS.g;
HANDS[0] = HANDS.o;
HANDS[1] = shape({ index: "up", thumb: T.hold(10, 14) });
HANDS[2] = HANDS.v;
HANDS[10] = shape({ thumb: T.up });

/** Orientation as a list of [axis, degrees] turns, applied in order. */
const FACE_VIEWER = [[UP, -12]]; // a little towards the middle, as people hold it
const FACE_SIGNER = [[UP, 180 - 12]];
const SIDEWAYS = [[N, -90], [A, 180]]; // fingers point across to the middle, thumb on top, palm to the signer
const DOWN = [[A, 115], [UP, 60]]; // fingers down and forward, seen from the side
// Palm forward and a little towards the middle, the way the wrist sits naturally.
// The circle of fingers then faces the viewer and the middle, as in a printed "d".
const HALF_SIDE = [[UP, 25]];
const OPEN_SIDE = [[UP, 70]]; // palm to the middle, so the shape shows

function orient(joints, turns) {
  return joints.map((p) => turns.reduce((v, [axis, deg]) => turn(v, axis, rad(deg)), p));
}


/** How to make each one, shown when it is met. */
const NOTES = {
  a: "A fist with the thumb straight up its side.",
  b: "Fingers straight up and together, thumb folded across the palm.",
  c: "Curve the hand into a C, as if holding a cup.",
  d: "Index up, palm facing out; the other fingertips curve down to touch the thumb tip, making a circle. For 1 the palm faces you.",
  e: "Curl the fingers tight so their tips rest on the thumb, folded low across the palm.",
  f: "Index and thumb tips touch in a circle; the other three fingers stand up.",
  g: "Index and thumb point sideways, parallel, the rest of the hand closed.",
  h: "Index and middle together, pointing sideways.",
  i: "A fist with the little finger up.",
  j: "Make I, then draw a J in the air with the little finger.",
  k: "Index up, middle angled forward, thumb tip between them.",
  l: "Index up and thumb out: an L.",
  m: "Three fingers folded over the thumb; its tip shows between the ring and little fingers.",
  n: "Two fingers folded over the thumb; its tip shows between the middle and ring fingers.",
  o: "All fingertips meet the thumb in an O.",
  p: "K, pointed down.",
  q: "G, pointed down.",
  r: "Index and middle up and crossed.",
  s: "A fist with the thumb flat across the front of the fingers. (In A it is up the side.)",
  t: "Index curled over the thumb, whose tip pokes up between the index and middle fingers.",
  u: "Index and middle up, together.",
  v: "Index and middle up, apart: a V.",
  w: "Index, middle and ring up and apart; the thumb holds the little finger.",
  x: "Index bent like a hook, the rest of the hand closed.",
  y: "Thumb and little finger out, the middle three closed.",
  z: "Draw a Z in the air with the index finger.",
  0: "All fingertips meet the thumb in an O.",
  1: "Index up, palm towards you.",
  2: "Index and middle up and apart, palm towards you.",
  3: "Thumb, index and middle up, palm towards you.",
  4: "Four fingers up and apart, thumb folded in, palm towards you.",
  5: "All five fingers spread, palm towards you.",
  6: "Thumb touches the little fingertip; the others stand up.",
  7: "Thumb touches the ring fingertip.",
  8: "Thumb touches the middle fingertip.",
  9: "Thumb touches the index fingertip.",
  10: "Thumb up from a fist, and twist the wrist side to side.",
};

// ---------- each sign: handshape, orientation and movement over time ----------
const HOLD = 1.1;
const SIGNS = [
  ..."abcdefghijklmnopqrstuvwxyz".split("").map((c) => ({ id: c, turns: FACE_VIEWER })),
  ...[0, 1, 2, 3, 4, 5].map((n) => ({ id: String(n), turns: FACE_SIGNER })),
  ...[6, 7, 8, 9].map((n) => ({ id: String(n), turns: FACE_VIEWER })),
  { id: "10" },
];
const special = {
  c: OPEN_SIDE,
  d: HALF_SIDE,
  o: OPEN_SIDE,
  0: OPEN_SIDE,
  g: SIDEWAYS,
  h: SIDEWAYS,
  p: DOWN,
  q: DOWN,
};

/** The pose at moment s (0 to 1) of a sign: hand joints in the picture's frame, and a shift. */
function at(id, s) {
  const hand = HANDS[id];
  if (id === "j") {
    // The little finger draws a J: down, then hooking in as the palm turns to the signer.
    const k = Math.min(1, s * 1.3);
    const hook = Math.max(0, (k - 0.5) / 0.5);
    return { joints: orient(hand, [[UP, -12 + 100 * hook]]), shift: [0.22 * hook, -0.35 * Math.min(1, k / 0.6) - 0.05 * hook, 0] };
  }
  if (id === "z") {
    // The index draws a Z, as the signer sees it: across, down-back, across.
    const k = Math.min(1, s * 1.25);
    const P = [[0.1, 0.12], [-0.22, 0.12], [0.1, -0.2], [-0.22, -0.2]];
    const seg = Math.min(2, Math.floor(k * 3));
    const f = k * 3 - seg;
    const [x, y] = mix(P[seg], P[seg + 1], f);
    return { joints: orient(hand, [[UP, -12], [A, 15]]), shift: [x, y, 0] };
  }
  if (id === "10") {
    // Thumb up, the wrist twisting twice.
    return { joints: orient(hand, [[UP, 25 * Math.sin(s * Math.PI * 4)]]), shift: [0, 0, 0] };
  }
  const turns = special[id] ?? (SIGNS.find((x) => x.id === id).turns);
  // Hands turned sideways or down are lifted, so they stay beside the chin.
  const lift = special[id] === SIDEWAYS ? 0.4 : special[id] === DOWN ? 0.85 : 0;
  // A held letter is still, but a living hand drifts a little.
  return { joints: orient(hand, turns), shift: [(special[id] === DOWN ? -0.25 : 0) + 0.008 * Math.sin(s * 5), lift + 0.01 * Math.sin(s * 3.3), 0] };
}

// Handshapes and turns, for tools that build two-handed signs (tools/two_hands.mjs).
export { HANDS, F, T, shape, A, UP, N, turn, rad, unit, cross, add, sub, mul, mix };

// Built only when run directly, not when another tool imports the handshapes.
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  // The arm and face from the moment BYE's hand is highest and straightest.
  const still = bye.frames.filter((f) => f.hand).reduce((a, b) => (b.hand.at[12][1] > a.hand.at[12][1] ? b : a));
  // Fingerspelling sits lower and further out than a wave: beside the chin, in
  // front of the shoulder, so the face stays clear.
  const wrist = [still.hand.at[0][0] - 0.35, still.hand.at[0][1] - 0.45];
  const METRES = 0.177; // one rest unit is a face height
  const PICTURE = 1.1; // and appears about this many face heights across in the picture
  const round = (x) => Math.round(x * 10000) / 10000;

  const index = JSON.parse(fs.readFileSync("public/signs/index.json", "utf8")).filter((s) => !["Letters", "Numbers"].includes(s.group));
  const built = [];
  for (const { id } of SIGNS) {
    const number = /^\d+$/.test(id);
    const seconds = id === "j" || id === "z" ? 1.4 : id === "10" ? 1.3 : HOLD;
    const fps = 30;
    const frames = [];
    for (let i = 0; i <= Math.round(seconds * fps); i++) {
      const t = i / fps;
      const { joints, shift } = at(id, t / seconds);
      frames.push({
        t: round(t),
        hand: {
          at: joints.map((p) => [round(wrist[0] + shift[0] + p[0] * PICTURE), round(wrist[1] + shift[1] + p[1] * PICTURE)]),
          shape: joints.map((p) => p.map((x) => round(x * METRES))),
        },
        pose: still.pose,
        head: still.head,
        face: still.face,
      });
    }
    const info = {
      id: number ? `number-${id}` : `letter-${id}`,
      label: id.toUpperCase(),
      group: number ? "Numbers" : "Letters",
      hand: "right",
      note: NOTES[id],
      seconds,
      fps,
      tracked: [0, seconds],
      foundPct: 100,
      reviewed: false,
      source: {
        dataset: "Kaff",
        by: "Built by hand from the ASL manual alphabet and number signs",
        licence: "MIT",
        file: "tools/build_letters.mjs",
        clipStart: 0,
        changes: "Handshape and movement set joint by joint; arm and face from one moment of BYE (PopSign v1.0, CC BY 4.0).",
      },
    };
    fs.writeFileSync(`public/signs/${info.id}.json`, JSON.stringify({ ...info, faceShapes: bye.faceShapes, frames }));
    built.push(info);
  }
  fs.writeFileSync("public/signs/index.json", JSON.stringify([...built, ...index], null, 1) + "\n");
  console.log(`${built.length} letters and numbers built`);
}
