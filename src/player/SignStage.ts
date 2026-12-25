import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { withExpression } from "./expressions";
import { FINGER_THICKNESS, poseSign, type BodySurface } from "./handPose";
import { ease, sample, smooth, steady, type Track } from "./motion";
import { Signer, SWINGS } from "./signer";
import { bodySurface } from "./surface";
import type { Performance, Side, SignData, SignFrame } from "./types";

export type ViewName = "front" | "side" | "mine" | "hand";

// The camera looks at the middle of the signing space. Measured over every sign
// (both signers), the signing hands reach from the top of the head (0.8) down
// to -3.5 and from -2.4 to 2.1 across, in face heights.
const TARGET = new THREE.Vector3(0, -1.45, 0.15);
/** Half the height and half the width the front view always shows: that space, a margin, and room for hands nearer the camera, which look bigger. */
const FRAME_HALF_HEIGHT = 2.6;
const FRAME_HALF_WIDTH = 2.9;

// One loop: the hand rises from rest, signs, holds the last shape, lowers and
// pauses. Only the signing part changes with the speed.
const RISE = 0.7;
const HOLD = 0.6;
const LOWER = 0.7;
const PAUSE = 0.5;
const MOVE = 0.45; // from the end of one sign in a phrase to the start of the next

// Following a song. Fluent signers rarely drop their hands between words: they
// glide straight into the next sign, or dip to a relaxed height and come back.
/** Gaps up to this long (seconds) flow straight from one sign into the next. */
const GLIDE = 1.8;
/** Gaps longer than this rest the hands fully, like an instrumental break. */
const BREAK = 5;
/** How raised a hand stays while it waits between words (0 rest, 1 signing). */
const READY = 0.4;
/** A short settle at the end of a sign before gliding on. */
const SETTLE = 0.12;
/** The least time a move into the next sign gets, when signs are sped up. */
const MIN_MOVE = 0.3;

// Whole performances.
/** A hand lost for longer than this (seconds) ends its stretch. */
const PART_GAP = 0.25;
/** Stretches shorter than this are tracking noise and are left out. */
const PART_MIN = 0.4;
/** How long an arm takes to rise from rest at the start of a stretch, and to settle at its end. */
const PART_FADE = 0.3;
/**
 * A wrist further than this from where its neighbouring frames put it is a
 * tracker mistake, not a movement (in the tracker's units the shoulders are
 * about 1.75 apart, so this is half a shoulder width within a tenth of a second).
 */
const GLITCH = 0.8;
/** Two hands closer than this are one hand found twice. */
const TWIN = 0.2;

type Frames = Performance["frames"];
const wristOf = (f: Frames[number], side: Side) => f[side]?.at?.[0];

/**
 * Drop the hand frames a video tracker gets wrong, which the avatar would
 * otherwise copy as a flick of the arm: a wrist that jumps away for a moment
 * and comes back, and one hand reported as both. A dropped frame is filled in
 * from its neighbours.
 */
function withoutGlitches(frames: Frames): Frames {
  const bad = { left: new Set<number>(), right: new Set<number>() };
  for (const side of ["left", "right"] as Side[]) {
    frames.forEach((f, i) => {
      const w = wristOf(f, side);
      if (!w) return;
      const near: number[][] = [];
      for (let d = -3; d <= 3; d++) {
        const n = d === 0 ? undefined : frames[i + d] && wristOf(frames[i + d], side);
        if (n) near.push(n);
      }
      if (near.length < 2) return;
      const mid = (k: number) => near.map((v) => v[k]).sort((a, b) => a - b)[near.length >> 1];
      if (Math.hypot(w[0] - mid(0), w[1] - mid(1)) > GLITCH) bad[side].add(i);
    });
  }
  frames.forEach((f, i) => {
    const r = wristOf(f, "right");
    const l = wristOf(f, "left");
    if (!r || !l || Math.hypot(r[0] - l[0], r[1] - l[1]) > TWIN) return;
    // Keep the hand that stayed nearer to where it was a frame ago.
    const moved = (side: Side, w: number[]) => {
      const before = i > 0 ? wristOf(frames[i - 1], side) : undefined;
      return before ? Math.hypot(w[0] - before[0], w[1] - before[1]) : Infinity;
    };
    bad[moved("right", r) > moved("left", l) ? "right" : "left"].add(i);
  });
  return frames.map((f, i) => (bad.left.has(i) || bad.right.has(i)
    ? { ...f, left: bad.left.has(i) ? null : f.left, right: bad.right.has(i) ? null : f.right }
    : f));
}

const PATH_COLOUR = "#1b2257"; // indigo: stands out on the pink shirt and the turquoise stage
const PATH_SEGMENTS = 120;
const PATH_SIDES = 8;

/**
 * How much of a recorded head turn the avatar copies. Signers glance at their
 * phone or lyrics while filming; copied in full, the avatar looks away from the
 * learner. The eyes then find the viewer (see Signer.lookAt).
 */
const HEAD_KEEP = 0.6;

function headTurn(head: SignFrame["head"]): THREE.Quaternion | null {
  if (!head) return null;
  const [x, y, z] = head.map((v) => new THREE.Vector3(...v));
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
}

/** A hand row holds the wrist (3), 21 joints (63) and the tracked elbow (3, NaN when unseen). */
function handPose(row: number[]) {
  const vec = (n: number) => new THREE.Vector3(row[n], row[n + 1], row[n + 2]);
  return {
    wrist: vec(0),
    joints: Array.from({ length: 21 }, (_, k) => vec(3 + k * 3)),
    elbow: Number.isNaN(row[66]) ? null : vec(66),
    swing: row[69] ?? 0,
    push: row[70] ?? 0,
  };
}

/** What a radian of elbow swing costs against a unit of arm inside the body. */
const SWING_COST = 0.04;
/** What changing the swing costs, per radian, from one frame to the next: it keeps the elbow from jumping. */
const SWING_CHANGE = 0.25;

/**
 * The elbow swing for every frame that keeps the arm out of the body, chosen
 * over the whole track at once (the cheapest path through the swings, frame by
 * frame), so the elbow moves round the body smoothly instead of flicking.
 */
function swingPath(depths: number[][]): number[] {
  const n = SWINGS.length;
  const here = (i: number, a: number) => depths[i][a] + SWING_COST * Math.abs(SWINGS[a]);
  let cost = SWINGS.map((_, a) => here(0, a));
  const back: Int16Array[] = [];
  // The swings are evenly spaced, so the cheapest way into each swing is found
  // in one sweep up and one down instead of trying every pair.
  const stepCost = SWING_CHANGE * (SWINGS[1] - SWINGS[0]);
  for (let i = 1; i < depths.length; i++) {
    const from = new Int16Array(n);
    const best = cost.slice();
    for (let a = 0; a < n; a++) from[a] = a;
    for (let a = 1; a < n; a++) {
      if (best[a - 1] + stepCost < best[a]) { best[a] = best[a - 1] + stepCost; from[a] = from[a - 1]; }
    }
    for (let a = n - 2; a >= 0; a--) {
      if (best[a + 1] + stepCost < best[a]) { best[a] = best[a + 1] + stepCost; from[a] = from[a + 1]; }
    }
    back.push(from);
    cost = best.map((c, a) => c + here(i, a));
  }
  let a = cost.indexOf(Math.min(...cost));
  const path = [SWINGS[a]];
  for (let i = back.length - 1; i >= 0; i--) {
    a = back[i][a];
    path.unshift(SWINGS[a]);
  }
  return path;
}

type Ends = Record<"first" | "last" | "readyFirst" | "readyLast", THREE.Quaternion[]>;

/** One sign, ready to play. */
interface Clip {
  sign: SignData;
  start: number;
  end: number;
  hand: Track;
  head: Track | null;
  face: Track | null;
  /** Arm bone rotations at the first and last moment. */
  first: THREE.Quaternion[];
  last: THREE.Quaternion[];
  /** The same, partly lowered towards rest: where a hand waits between words. */
  readyFirst: THREE.Quaternion[];
  readyLast: THREE.Quaternion[];
  path: THREE.Group;
  drawn: THREE.Mesh | null;
  /** In a two-handed sign, the other hand's track and its arm at the ends. */
  other: (Ends & { side: Side; hand: Track }) | null;
}

interface Part {
  kind: "rise" | "sign" | "move" | "hold" | "lower" | "pause";
  clip: number;
  seconds: number;
}

/** Draws the signer. It shows whatever time it is given; the app owns playback. */
export class SignStage {
  readonly renderer: THREE.WebGLRenderer;
  readonly camera = new THREE.PerspectiveCamera(27, 1, 0.1, 40);
  readonly controls: OrbitControls;
  /** Called when the learner turns the character by hand. */
  onOrbit: (() => void) | null = null;

  private scene = new THREE.Scene();
  private signer!: Signer;
  private surface!: BodySurface;
  private clips: Clip[] = [];
  private rest: Record<Side, THREE.Quaternion[]> = { left: [], right: [] };
  private path = new THREE.Group();
  private view: ViewName = "front";
  private flight: {
    from: THREE.Vector3; to: THREE.Vector3; fromFocus: THREE.Vector3; toFocus: THREE.Vector3;
    start: number; ms: number;
  } | null = null;
  /** The sign being shown, so the Hand view knows which hand to follow. */
  private current = 0;
  /** A whole signed performance, when one is loaded: each hand's tracked stretches. */
  private performance: {
    parts: Record<Side, { t0: number; t1: number; hand: Track }[]>;
    head: Track | null;
    face: Track | null;
    shapes: string[];
  } | null = null;
  private dirty = true;
  private raf = 0;
  private nextBlink = 1;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.NoToneMapping;

    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.target.copy(TARGET);
    this.controls.enablePan = false;
    this.controls.enableZoom = false; // keeps page scrolling normal
    canvas.style.touchAction = "pan-y"; // swipe sideways to turn, up or down to scroll
    this.controls.minPolarAngle = Math.PI * 0.3;
    this.controls.maxPolarAngle = Math.PI * 0.62;
    this.controls.rotateSpeed = 0.7;
    this.controls.addEventListener("change", () => (this.dirty = true));
    this.controls.addEventListener("start", () => {
      this.flight = null;
      this.limitTurn(true);
      this.onOrbit?.();
    });

    this.addLights();
    this.path.visible = false; // off until the learner asks for it
    this.scene.add(this.path);
    this.setView("front", false);
  }

  private addLights() {
    this.scene.add(new THREE.HemisphereLight("#fff4ea", "#5a5f9a", 1.75));
    const key = new THREE.DirectionalLight("#fff1e0", 2.5);
    key.position.set(-2.4, 2.6, 4.6);
    key.target.position.set(0, -0.4, 0);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.radius = 4;
    key.shadow.bias = -0.0006;
    key.shadow.normalBias = 0.012;
    Object.assign(key.shadow.camera, { left: -4, right: 4, top: 3, bottom: -5, near: 1, far: 14 });
    const rim = new THREE.DirectionalLight("#9fe8ff", 1.5);
    rim.position.set(3.2, 1.8, -2.6);
    // A soft light from the viewer's side, so a hand in the head's shadow stays readable.
    const front = new THREE.DirectionalLight("#fff6ee", 0.9);
    front.position.set(0.6, 0.4, 6);
    this.scene.add(key, key.target, rim, front);
  }

  async load(url: string): Promise<void> {
    const { scene: model } = await new GLTFLoader().loadAsync(url);
    this.signer = new Signer(model);
    this.scene.add(this.signer.root);
    this.surface = bodySurface(this.signer.meshes);
    this.signer.relax("right");
    this.signer.relax("left");
    this.dirty = true;
  }

  /** Show one sign. */
  setSign(sign: SignData) {
    this.setSigns([sign]);
  }

  /** Show a phrase: the signs one after another, the hand moving from one into the next. */
  setSigns(signs: SignData[]) {
    this.signer.relax("right");
    this.signer.relax("left");
    this.rest = { right: this.signer.armPose("right"), left: this.signer.armPose("left") };
    this.clips = signs.flatMap((sign) => {
      const clip = this.prepare(sign);
      return clip ? [clip] : [];
    });
    this.buildPaths();
    this.showLoop(0, 1);
  }

  /** Pose a hand's recorded frames and smooth them into a track. */
  private track(sign: SignData, start: number, end: number): Track | null {
    const posed = poseSign(sign, this.surface).filter((p) => p.t >= start && p.t <= end);
    if (posed.length === 0) return null;
    // Tracking jitters from frame to frame, so every track is steadied first.
    return this.inFront(steady({
      t: posed.map((p) => p.t),
      rows: posed.map((p) => [
        ...p.position.toArray(),
        ...p.joints.flatMap((v) => v.toArray()),
        ...(p.elbow ? p.elbow.toArray() : [NaN, NaN, NaN]),
      ]),
    }));
  }

  /**
   * Steadying changes the finger shape a little, so a fingertip that touched
   * the chin can end up inside it. Bring the hand forward until every joint is
   * in front of the face and body again.
   */
  private inFront(track: Track): Track {
    const need = track.rows.map((row) => {
      let z = 0;
      for (let j = 0; j < 21; j++) {
        const d = this.surface(row[3 + j * 3], row[4 + j * 3]);
        if (d > -Infinity) z = Math.max(z, d + FINGER_THICKNESS - row[5 + j * 3]);
      }
      return z;
    });
    if (need.every((z) => z === 0)) return track;
    const held = need.map((_, i) => Math.max(...need.slice(Math.max(0, i - 2), i + 3)));
    const amount = smooth({ t: track.t, rows: held.map((x) => [x]) }, 2).rows.map((r, i) => Math.max(r[0], need[i]));
    return { t: track.t, rows: track.rows.map((row, i) => row.map((x, c) => (c < 66 && c % 3 === 2 ? x + amount[i] : x))) };
  }

  /**
   * In a two-handed sign, move the main hand out of the other wherever they
   * would pass through each other. Touching stays; going through doesn't.
   */
  private apart(side: Side, hand: Track, other: Side, otherHand: Track): Track {
    const pose = (i: number) => {
      this.signer.reach(side, handPose(hand.rows[i]));
      this.signer.reach(other, handPose(sample(otherHand, hand.t[i])));
    };
    // Move away from the other palm, in a direction smoothed over time so the
    // hand doesn't wobble while it is moved.
    const away = hand.t.map((_, i) => {
      pose(i);
      return this.signer.palmCentre(side).sub(this.signer.palmCentre(other)).normalize().toArray();
    });
    const dirs = smooth({ t: hand.t, rows: away }, 3).rows.map((r) => new THREE.Vector3().fromArray(r).normalize());
    const need = hand.t.map((_, i) => {
      pose(i);
      return this.signer.handClearance(side, dirs[i]);
    });
    this.signer.relax(side);
    this.signer.relax(other);
    if (need.every((x) => x === 0)) return hand;
    // Smoothed, but never less than a frame needs.
    const held = need.map((_, i) => Math.max(...need.slice(Math.max(0, i - 2), i + 3)));
    const amount = smooth({ t: hand.t, rows: held.map((x) => [x]) }, 2).rows.map((r, i) => Math.max(r[0], need[i]));
    return {
      t: hand.t,
      rows: hand.rows.map((row, i) =>
        row.map((x, c) => (c < 66 ? x + dirs[i].getComponent(c % 3) * amount[i] : x))),
    };
  }

  /**
   * Plan how the arm stays out of the body over a whole track: the elbow's
   * swing and how far the hand comes forward, added to every row.
   */
  private clear(side: Side, track: Track, stride = 1): Track {
    // A whole song is planned on every third frame (`stride`; the body doesn't
    // change quickly) and filled in between, so it loads quickly.
    const at = track.t.map((_, i) => i).filter((i) => i % stride === 0 || i === track.t.length - 1);
    const sigma = 2 / stride;
    const depths = at.map((i) => {
      this.signer.reach(side, handPose(track.rows[i]));
      return this.signer.clearance(side, this.surface);
    });
    const swings = smooth({ t: at.map((i) => track.t[i]), rows: swingPath(depths).map((a) => [a]) }, sigma).rows.map((r) => r[0]);
    const needed = at.map((i, k) => {
      this.signer.reach(side, handPose(track.rows[i]));
      return this.signer.pushNeeded(side, this.surface, swings[k]);
    });
    // Smoothed, but never below what a frame needs nearby.
    const reach = Math.ceil(3 / stride);
    const held = needed.map((_, i) => Math.max(...needed.slice(Math.max(0, i - reach), i + reach + 1)));
    const pushes = smooth({ t: at.map((i) => track.t[i]), rows: held.map((x) => [x]) }, sigma).rows.map((r) => r[0]);
    this.signer.relax(side);
    const plan = { t: at.map((i) => track.t[i]), rows: at.map((_, k) => [swings[k], pushes[k]]) };
    return { t: track.t, rows: track.rows.map((row, i) => [...row.slice(0, 69), ...(stride === 1 ? plan.rows[i] : sample(plan, track.t[i]))]) };
  }


  /** The arm at the first and last moment of a track, and the same partly lowered. */
  private ends(side: Side, hand: Track, start: number, end: number): Ends {
    this.signer.reach(side, handPose(sample(hand, start)));
    const first = this.signer.armPose(side);
    this.signer.reach(side, handPose(sample(hand, end)));
    const last = this.signer.armPose(side);
    this.signer.blendArm(side, this.rest[side], first, READY);
    const readyFirst = this.signer.armPose(side);
    this.signer.blendArm(side, this.rest[side], last, READY);
    const readyLast = this.signer.armPose(side);
    this.signer.blendArm(side, this.rest[side], this.rest[side], 0);
    return { first, last, readyFirst, readyLast };
  }

  private prepare(sign: SignData): Clip | null {
    const [start, end] = sign.tracked;
    let hand = this.track(sign, start, end);
    if (!hand) return null;

    // Head turns are measured from the clip's middle pose, which removes the
    // tilt caused by holding a phone low.
    const turns = sign.frames.flatMap((f) => {
      const q = headTurn(f.head);
      return q ? [{ t: f.t, q }] : [];
    });
    const undo = (turns[Math.floor(turns.length / 2)]?.q ?? new THREE.Quaternion()).clone().invert();
    let previous = new THREE.Quaternion();
    const headRows = turns.map(({ q }) => {
      q.multiply(undo);
      q.copy(new THREE.Quaternion().slerp(q, HEAD_KEEP));
      if (q.dot(previous) < 0) q.set(-q.x, -q.y, -q.z, -q.w); // the same turn, written nearer the last
      previous = q;
      return q.toArray() as number[];
    });
    const faces = sign.frames.filter((f) => f.face);

    // A two-handed sign carries the other hand in each frame.
    const otherSide: Side = sign.hand === "right" ? "left" : "right";
    let otherHand = sign.frames.some((f) => f.other)
      ? this.track({ ...sign, hand: otherSide, frames: sign.frames.map((f) => ({ ...f, hand: f.other ?? null })) }, start, end)
      : null;
    if (otherHand) hand = this.apart(sign.hand, hand, otherSide, otherHand);
    hand = this.clear(sign.hand, hand);
    if (otherHand) otherHand = this.clear(otherSide, otherHand);

    return {
      sign, start, end, hand,
      head: turns.length === 0 ? null : smooth({ t: turns.map((x) => x.t), rows: headRows }, 2),
      face: faces.length === 0 ? null
        : smooth({ t: faces.map((f) => f.t), rows: faces.map((f) => f.face!) }, 2),
      ...this.ends(sign.hand, hand, start, end),
      path: new THREE.Group(), drawn: null,
      other: otherHand ? { side: otherSide, hand: otherHand, ...this.ends(otherSide, otherHand, start, end) } : null,
    };
  }

  /** Where `side`'s arm is at one end of a clip: signing, or resting if the clip doesn't use it. */
  private armAt(clip: Clip, side: Side, end: keyof Ends) {
    if (clip.sign.hand === side) return clip[end];
    if (clip.other?.side === side) return clip.other[end];
    return this.rest[side];
  }

  /** Both arms part way from the end of one clip to the start of the next. */
  private blendBoth(from: Clip, fromEnd: keyof Ends, to: Clip, toEnd: keyof Ends, k: number) {
    for (const side of ["right", "left"] as Side[]) {
      this.signer.blendArm(side, this.armAt(from, side, fromEnd), this.armAt(to, side, toEnd), k);
    }
  }

  /** The parts of one loop, in order, with how long each lasts at this speed. */
  private parts(speed: number): Part[] {
    const parts: Part[] = [];
    if (this.clips.length === 0) return parts;
    parts.push({ kind: "rise", clip: 0, seconds: RISE });
    this.clips.forEach((clip, i) => {
      if (i > 0) parts.push({ kind: "move", clip: i, seconds: MOVE });
      parts.push({ kind: "sign", clip: i, seconds: (clip.end - clip.start) / speed });
    });
    const last = this.clips.length - 1;
    parts.push({ kind: "hold", clip: last, seconds: HOLD });
    parts.push({ kind: "lower", clip: last, seconds: LOWER });
    parts.push({ kind: "pause", clip: last, seconds: PAUSE });
    return parts;
  }

  /**
   * Follow a song instead of looping. `cues` are the moments, in song seconds,
   * when each sign's word is sung, and each sign starts on its word. A sign is
   * sped up (never slowed below 0.8) when the next word comes quickly. Between
   * words the hand glides straight on, dips to a relaxed height, or rests for a
   * long break, depending on the gap. Returns the sign it is on.
   */
  showTimeline(time: number, cues: number[]) {
    const n = Math.min(cues.length, this.clips.length);
    if (n === 0) return 0;
    let i = -1;
    while (i + 1 < n && cues[i + 1] <= time) i++;
    if (i < 0) {
      // Before the first word: rise in time for it.
      const k = (time - (cues[0] - RISE)) / RISE;
      this.show(0, this.clips[0].start, k <= 0 ? 0 : ease(Math.min(1, k)));
      return 0;
    }
    const clip = this.clips[i];
    const recorded = clip.end - clip.start;
    const room = i + 1 < n ? cues[i + 1] - cues[i] - MIN_MOVE : Infinity;
    const rate = THREE.MathUtils.clamp(recorded / Math.max(0.1, room), 0.8, 2.5);
    const seconds = recorded / rate;
    const into = time - cues[i];
    if (into < seconds) {
      this.show(i, clip.start + into * rate);
      return i;
    }
    const s = into - seconds;
    if (i + 1 >= n) {
      // The last word: hold a moment, then rest.
      this.show(i, clip.end, s < HOLD ? 1 : 1 - ease(Math.min(1, (s - HOLD) / LOWER)));
      return i;
    }
    const gap = cues[i + 1] - (cues[i] + seconds);
    if (gap <= GLIDE) {
      // Close words: straight from the end of this sign into the next.
      const settle = Math.min(SETTLE, gap * 0.2);
      if (s < settle) this.show(i, clip.end);
      else this.move(i + 1, ease(Math.min(1, (s - settle) / Math.max(0.05, gap - settle))));
      return i;
    }
    const full = gap > BREAK;
    const wait = full ? 0 : READY;
    const down = full ? LOWER : 0.6;
    const up = full ? RISE : 0.6;
    if (s < down) {
      this.show(i, clip.end, 1 - (1 - wait) * ease(s / down));
    } else if (s > gap - up) {
      this.show(i + 1, this.clips[i + 1].start, wait + (1 - wait) * ease(Math.min(1, (s - (gap - up)) / up)));
    } else if (full) {
      this.show(i, clip.end, 0);
    } else {
      this.drift(i, ease((s - down) / Math.max(0.05, gap - down - up)));
    }
    return i;
  }

  /** Between two words, both hands partly lowered: drift from the end of sign `i` towards the start of the next. */
  private drift(i: number, k: number) {
    const from = this.clips[i];
    const to = this.clips[i + 1];
    this.current = i;
    const life = this.life();
    this.signer.breathe(life.breath);
    this.blendBoth(from, "readyLast", to, "readyFirst", k);
    const rest = new THREE.Quaternion();
    const h0 = rest.clone().slerp(this.headAt(from, from.end), READY);
    const h1 = rest.clone().slerp(this.headAt(to, to.start), READY);
    this.signer.turnHead(h0.slerp(h1, k).multiply(life.sway));
    const f0 = this.faceAt(from, from.end);
    const f1 = this.faceAt(to, to.start);
    this.signer.setFace(to.sign.faceShapes, f1.map((v, j) => ((f0[j] ?? 0) + (v - (f0[j] ?? 0)) * k) * READY), life.blink);
    this.drawPath(i, 1);
    this.dirty = true;
  }

  /**
   * Load a whole signed performance. Each hand is split into the stretches
   * where the tracker could see it; between them the arm relaxes to rest.
   */
  setPerformance(p: Performance) {
    this.signer.relax("right");
    this.signer.relax("left");
    this.rest = { right: this.signer.armPose("right"), left: this.signer.armPose("left") };
    // Any signs already set stay, for the part of the song the performance doesn't cover.
    const parts: Record<Side, { t0: number; t1: number; hand: Track }[]> = { left: [], right: [] };
    const frames = withoutGlitches(p.frames);
    for (const side of ["left", "right"] as Side[]) {
      // Short losses (under a quarter of a second) stay inside one stretch.
      let run: Frames = [];
      let lastSeen = -Infinity;
      const close = () => {
        const seen = run.filter((f) => f[side]);
        if (seen.length > 0 && seen[seen.length - 1].t - seen[0].t >= PART_MIN) {
          const sign = {
            hand: side, faceShapes: p.faceShapes,
            frames: run.map((f) => ({ t: f.t, hand: f[side], pose: f.pose, head: f.head, face: f.face })),
          } as unknown as SignData;
          const posed = poseSign(sign, this.surface);
          if (posed.length > 1) {
            const hand = this.clear(side, this.inFront(steady({
              t: posed.map((x) => x.t),
              rows: posed.map((x) => [
                ...x.position.toArray(),
                ...x.joints.flatMap((v) => v.toArray()),
                ...(x.elbow ? x.elbow.toArray() : [NaN, NaN, NaN]),
              ]),
            })), 3);
            parts[side].push({ t0: posed[0].t, t1: posed[posed.length - 1].t, hand });
          }
        }
        run = [];
      };
      for (const f of frames) {
        if (f[side]) {
          if (f.t - lastSeen > PART_GAP) close();
          lastSeen = f.t;
        }
        if (run.length > 0 || f[side]) run.push(f);
      }
      close();
    }
    const turns = p.frames.flatMap((f) => {
      const q = headTurn(f.head);
      return q ? [{ t: f.t, q }] : [];
    });
    const undo = (turns[Math.floor(turns.length / 2)]?.q ?? new THREE.Quaternion()).clone().invert();
    let previous = new THREE.Quaternion();
    const headRows = turns.map(({ q }) => {
      q.multiply(undo);
      q.copy(new THREE.Quaternion().slerp(q, HEAD_KEEP));
      if (q.dot(previous) < 0) q.set(-q.x, -q.y, -q.z, -q.w);
      previous = q;
      return q.toArray() as number[];
    });
    const faces = p.frames.filter((f) => f.face);
    this.performance = {
      parts,
      head: turns.length === 0 ? null : smooth({ t: turns.map((x) => x.t), rows: headRows }, 2),
      face: faces.length === 0 ? null : smooth({ t: faces.map((f) => f.t), rows: faces.map((f) => f.face!) }, 2),
      shapes: p.faceShapes,
    };
    this.showPerformance(0);
  }

  /** Show the loaded performance `t` seconds in: both arms, the head and the face. */
  showPerformance(t: number) {
    const p = this.performance;
    if (!p) return;
    const life = this.life();
    this.signer.breathe(life.breath);
    for (const side of ["left", "right"] as Side[]) {
      const part = p.parts[side].find((x) => t >= x.t0 && t <= x.t1);
      if (!part) {
        this.signer.blendArm(side, this.rest[side], this.rest[side], 0);
        continue;
      }
      // Hands come in from rest and go back to it at the ends of a stretch.
      const w = ease(Math.min(1, (t - part.t0) / PART_FADE, (part.t1 - t) / PART_FADE));
      this.signer.reach(side, handPose(sample(part.hand, t)));
      if (w < 1) this.signer.blendArm(side, this.rest[side], this.signer.armPose(side), w);
    }
    const q = p.head ? new THREE.Quaternion().fromArray(sample(p.head, t)).normalize() : new THREE.Quaternion();
    this.signer.turnHead(q.multiply(life.sway));
    this.signer.setFace(p.shapes, p.face ? sample(p.face, t) : [], life.blink);
    this.dirty = true;
  }

  /** When sign `index` begins in the loop: the start of the move into it. */
  signStart(index: number, speed: number) {
    let at = 0;
    for (const part of this.parts(speed)) {
      if (part.clip === index && (part.kind === "move" || part.kind === "rise" || part.kind === "sign")) return at;
      at += part.seconds;
    }
    return 0;
  }

  /** Which sign the loop is on `at` seconds in. */
  signAt(at: number, speed: number) {
    let s = at;
    for (const part of this.parts(speed)) {
      if (s < part.seconds) return part.clip;
      s -= part.seconds;
    }
    return Math.max(0, this.clips.length - 1);
  }

  /** How long one loop takes at this speed (1 = as recorded), in seconds. */
  loopSeconds(speed: number) {
    return Math.max(1, this.parts(speed).reduce((sum, p) => sum + p.seconds, 0));
  }

  /**
   * Show the loop `at` seconds in: the hand rises from rest, signs each sign
   * (moving smoothly between them), holds the last shape, lowers and pauses.
   */
  showLoop(at: number, speed: number) {
    let s = at;
    for (const part of this.parts(speed)) {
      if (s >= part.seconds && part.kind !== "pause") {
        s -= part.seconds;
        continue;
      }
      const k = Math.min(1, s / part.seconds);
      const clip = this.clips[part.clip];
      switch (part.kind) {
        case "rise": return this.show(part.clip, clip.start, ease(k));
        case "sign": return this.show(part.clip, clip.start + s * speed);
        case "move": return this.move(part.clip, ease(k));
        case "hold": return this.show(part.clip, clip.end);
        case "lower": return this.show(part.clip, clip.end, 1 - ease(k));
        case "pause": return this.show(part.clip, clip.end, 0);
      }
    }
  }

  /**
   * Show sign `index` at `t` seconds. `weight` blends from the resting pose (0)
   * to the sign (1). Times outside the tracked part are clamped.
   */
  show(index: number, t: number, weight = 1) {
    const clip = this.clips[index];
    if (!clip) return;
    this.current = index;
    const side = clip.sign.hand;
    const time = THREE.MathUtils.clamp(t, clip.start, clip.end);
    const life = this.life();
    this.signer.breathe(life.breath);
    this.restOther(side);
    this.signer.reach(side, handPose(sample(clip.hand, time)));
    if (weight < 1) this.signer.blendArm(side, this.rest[side], this.signer.armPose(side), weight);
    if (clip.other) {
      const o = clip.other.side;
      this.signer.reach(o, handPose(sample(clip.other.hand, time)));
      if (weight < 1) this.signer.blendArm(o, this.rest[o], this.signer.armPose(o), weight);
    }
    this.signer.turnHead(new THREE.Quaternion().slerp(this.headAt(clip, time), weight).multiply(life.sway));
    this.signer.setFace(clip.sign.faceShapes, this.faceAt(clip, time).map((v) => v * weight), life.blink);
    this.drawPath(index, (time - clip.start) / Math.max(1e-6, clip.end - clip.start));
    this.dirty = true;
  }

  /** Move from the end of the sign before `index` to the start of sign `index`. */
  private move(index: number, k: number) {
    const from = this.clips[index - 1];
    const to = this.clips[index];
    this.current = index;
    const life = this.life();
    this.signer.breathe(life.breath);
    // A hand the next sign doesn't use lowers while the other rises.
    this.blendBoth(from, "last", to, "first", k);
    this.signer.turnHead(this.headAt(from, from.end).slerp(this.headAt(to, to.start), k).multiply(life.sway));
    const f0 = this.faceAt(from, from.end);
    const f1 = this.faceAt(to, to.start);
    // Both recordings share the same face shape names.
    this.signer.setFace(to.sign.faceShapes, f1.map((v, i) => (f0[i] ?? 0) + (v - (f0[i] ?? 0)) * k), life.blink);
    this.drawPath(index, 0);
    this.dirty = true;
  }

  /**
   * Small movements that keep a still person alive: breathing, blinking every
   * few seconds and a slight drift of the head. They never touch the hands.
   */
  private life() {
    const t = performance.now() / 1000;
    if (t > this.nextBlink + 0.2) this.nextBlink = t + 2.5 + Math.random() * 3;
    const into = t - this.nextBlink;
    const blink = into >= 0 && into < 0.2 ? Math.sin((into / 0.2) * Math.PI) : 0;
    const sway = new THREE.Quaternion().setFromEuler(new THREE.Euler(
      Math.sin(t * 0.7) * 0.012, Math.sin(t * 0.43 + 1) * 0.018, Math.sin(t * 0.55 + 2) * 0.01));
    return { breath: Math.sin((t * 2 * Math.PI) / 4.2), blink, sway };
  }

  private restOther(side: Side) {
    const other: Side = side === "right" ? "left" : "right";
    this.signer.blendArm(other, this.rest[other], this.rest[other], 0);
  }

  private headAt(clip: Clip, t: number) {
    const q = new THREE.Quaternion();
    return clip.head ? q.fromArray(sample(clip.head, t)).normalize() : q;
  }

  private faceAt(clip: Clip, t: number): number[] {
    const recorded = clip.face ? sample(clip.face, t) : [];
    return withExpression(clip.sign.id, clip.sign.faceShapes, recorded, t, clip.start);
  }

  // ---------------------------------------------------------------- path

  /**
   * Each sign's path as a smooth line: faint for the whole sign, solid for the
   * part already signed, with a dot where it starts and an arrow where it ends.
   * Only the sign being signed shows its path.
   */
  private buildPaths() {
    this.path.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.geometry.dispose();
      (mesh.material as THREE.Material).dispose();
    });
    this.path.clear();

    for (const clip of this.clips) {
      // The middle of the palm follows the hand without the fingers' movement.
      const points = Array.from({ length: 40 }, (_, n) => {
        const j = handPose(sample(clip.hand, clip.start + ((clip.end - clip.start) * n) / 39)).joints;
        return j[0].clone().add(j[9]).multiplyScalar(0.5);
      });
      const curve = new THREE.CatmullRomCurve3(points, false, "centripetal");
      const material = (opacity: number) => new THREE.MeshBasicMaterial({
        color: PATH_COLOUR, transparent: true, opacity, depthTest: false, depthWrite: false });

      const ghost = new THREE.Mesh(new THREE.TubeGeometry(curve, PATH_SEGMENTS, 0.016, PATH_SIDES), material(0.35));
      const drawn = new THREE.Mesh(new THREE.TubeGeometry(curve, PATH_SEGMENTS, 0.03, PATH_SIDES), material(0.95));
      const dot = new THREE.Mesh(new THREE.SphereGeometry(0.05, 16, 12), material(1));
      dot.position.copy(points[0]);
      const arrow = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.15, 16), material(1));
      arrow.position.copy(curve.getPoint(1));
      arrow.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), curve.getTangent(1));
      // Drawn over everything, so the hand never hides its own path.
      for (const [n, m] of [ghost, drawn, dot, arrow].entries()) m.renderOrder = 10 + n;
      clip.path.add(ghost, drawn, dot, arrow);
      clip.path.visible = false;
      clip.drawn = drawn;
      this.path.add(clip.path);
    }
  }

  private drawPath(index: number, done: number) {
    this.clips.forEach((clip, i) => (clip.path.visible = i === index));
    // A tube is drawn segment by segment, 6 indices for each side.
    this.clips[index]?.drawn?.geometry.setDrawRange(0, Math.round(done * PATH_SEGMENTS) * PATH_SIDES * 6);
  }

  setPath(on: boolean) {
    this.path.visible = on;
    this.dirty = true;
  }

  // ---------------------------------------------------------------- camera

  setView(view: ViewName, animate = true) {
    this.view = view;
    const mine = view === "mine";
    const left = this.clips[0]?.sign.hand === "left";
    // The Hand view moves in close and follows the hand, to show its shape.
    const focus = view === "hand" ? this.handFocus() : TARGET.clone();
    const d = this.distance() * { front: 1, side: 1, mine: 0.85, hand: 0.36 }[view];
    const angle = { front: 0, side: left ? 0.95 : -0.95, mine: Math.PI, hand: left ? 0.3 : -0.3 }[view];
    // Front and side sit level with the eyes, a touch above, the way a person
    // across a table sees you; from lower down she seemed to tower over the learner.
    const lift = { front: 1, side: 1, mine: 1.1, hand: 0.15 }[view];
    const to = new THREE.Vector3(
      focus.x + Math.sin(angle) * d, focus.y + lift, focus.z + Math.cos(angle) * d);
    // "My view" looks over the signer's shoulder, as if the arm were the
    // learner's own. The head is hidden so it doesn't block the hand.
    this.signer?.showHead(!mine);
    this.limitTurn(false);
    if (animate) {
      this.flight = {
        from: this.camera.position.clone(), to, fromFocus: this.controls.target.clone(), toFocus: focus,
        start: performance.now(), ms: 550,
      };
    } else {
      this.flight = null;
      this.controls.target.copy(focus);
      this.camera.position.copy(to);
      this.limitTurn(true);
      this.controls.update();
    }
    this.dirty = true;
  }

  /**
   * Estimated depth gets less convincing as the camera moves away from the front,
   * so dragging stops before a full side view. No limit applies between views.
   */
  private limitTurn(on: boolean) {
    const [middle, range] = this.view === "mine" ? [Math.PI, 0.6] : [0, 1.05];
    const max = middle + range;
    this.controls.minAzimuthAngle = on ? middle - range : -Infinity;
    this.controls.maxAzimuthAngle = !on ? Infinity : max > Math.PI ? max - 2 * Math.PI : max;
  }

  private handFocus(): THREE.Vector3 {
    const side = this.clips[this.current]?.sign.hand;
    if (!side || !this.signer) return TARGET.clone();
    // Signs happen above the waist. When the arm rests between loops the camera
    // stays at chest height instead of dropping to her hips.
    const palm = this.signer.palm(side);
    palm.y = Math.max(palm.y, -1.8);
    return palm;
  }

  /** In the Hand view, drift after the hand so it stays in the middle. */
  private follow() {
    if (this.view !== "hand" || this.flight) return;
    const delta = this.handFocus().sub(this.controls.target).multiplyScalar(0.08);
    if (delta.lengthSq() < 1e-9) return;
    this.controls.target.add(delta);
    this.camera.position.add(delta);
    this.dirty = true;
  }

  private distance() {
    // Fit the whole signing space on tall and wide screens alike: on a narrow
    // phone screen the width is the edge that matters.
    const half = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
    return Math.max(FRAME_HALF_HEIGHT / half, FRAME_HALF_WIDTH / (half * this.camera.aspect));
  }

  private fly(now: number) {
    if (!this.flight) return;
    const { from, to, fromFocus, toFocus, start, ms } = this.flight;
    const k = Math.min(1, (now - start) / ms);
    const eased = 1 - (1 - k) ** 4;
    // Move around the character instead of straight through it.
    const focus = fromFocus.clone().lerp(toFocus, eased);
    this.controls.target.copy(focus);
    const a = new THREE.Spherical().setFromVector3(from.clone().sub(fromFocus));
    const b = new THREE.Spherical().setFromVector3(to.clone().sub(toFocus));
    let turn = b.theta - a.theta;
    turn -= Math.round(turn / (2 * Math.PI)) * 2 * Math.PI;
    this.camera.position.setFromSpherical(new THREE.Spherical(
      a.radius + (b.radius - a.radius) * eased,
      a.phi + (b.phi - a.phi) * eased,
      a.theta + turn * eased)).add(focus);
    this.dirty = true;
    if (k === 1) {
      this.flight = null;
      this.limitTurn(true);
    }
  }

  // ---------------------------------------------------------------- drawing

  resize(width: number, height: number) {
    if (width < 1 || height < 1) return;
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.setView(this.view, false);
  }

  render() {
    // Eye contact: the eyes find the camera after every pose change.
    this.signer?.lookAt(this.camera.position);
    this.renderer.render(this.scene, this.camera);
    this.dirty = false;
  }

  /** Redraw only when something changes, which saves battery. */
  start() {
    const loop = (now: number) => {
      this.raf = requestAnimationFrame(loop);
      this.fly(now);
      this.follow();
      if (this.dirty) {
        if (this.flight) this.camera.lookAt(this.controls.target);
        else this.controls.update();
        this.render();
      }
    };
    this.raf = requestAnimationFrame(loop);
  }

  dispose() {
    cancelAnimationFrame(this.raf);
    this.controls.dispose();
    this.scene.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.geometry.dispose();
      for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) m.dispose();
    });
    this.renderer.dispose();
  }
}
