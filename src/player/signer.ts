import * as THREE from "three";
import { FINGERS, FINGER_NAMES, palmTurn, restJoints, useRestHand, type BodySurface } from "./handPose";
import rest from "./hand-rest.json";
import type { Side } from "./types";

// The signer is a Microsoft Rocketbox avatar (MIT licence) prepared by
// tools/build_signer.py. Its skeleton uses 3ds Max Biped names.

const v = () => new THREE.Vector3();

// The tracker reads expressions weaker than they look on video, and a 3D face
// needs a little more to read at this size. Lowered brows and squints are kept
// mild: strengthened, they make a friendly signer look cross.
const FACE_GAIN: Record<string, number> = {
  browDownLeft: 1.1, browDownRight: 1.1, browInnerUp: 1.8, browOuterUpLeft: 1.8, browOuterUpRight: 1.8,
  eyeSquintLeft: 0.7, eyeSquintRight: 0.7, mouthFunnel: 1.4, mouthPucker: 1.4,
  mouthSmileLeft: 1.6, mouthSmileRight: 1.6, mouthFrownLeft: 1.6, mouthFrownRight: 1.6,
};
/**
 * The most a shape may show. Some avatars' jawOpen is a full gape that bares
 * the back teeth, so the jaw stops at an open, speaking mouth.
 */
const FACE_MAX: Record<string, number> = { jawOpen: 0.35, eyeSquintLeft: 0.4, eyeSquintRight: 0.4 };
/**
 * Avaturn faces open much further for the same value: past these the
 * lips spread and bare the teeth back to the molars.
 */
const AVATURN_MAX: Record<string, number> = {
  ...FACE_MAX, jawOpen: 0.15, mouthFunnel: 0.25, mouthPucker: 0.4, mouthSmileLeft: 0.4, mouthSmileRight: 0.4,
};
/**
 * Left and right are read separately and often disagree, which on a 3D face
 * looks like a wink or a smirk. Both sides get their average.
 */
const PAIRS = ["eyeBlink", "eyeSquint", "browDown", "browOuterUp", "mouthSmile", "mouthFrown"];
/** Recorded eyelids droop whenever the signer looks down; only a real blink closes them. */
const lid = (v: number) => (v < 0.55 ? v * 0.3 : 0.165 + ((v - 0.55) / 0.45) * 0.835);
/** How far the eyes may turn in their sockets to meet the viewer, in radians. */
const GAZE_LIMIT = 0.45;
// Keeping the arms out of the body, in player units (the face is 1 tall).
/** How thick the body is, front to back: further behind its front a point is behind it, not in it. */
const BODY_DEPTH = 1.2;
/** From the middle of the wrist and of the forearm to their skin. */
const WRIST_SKIN = 0.14;
const FOREARM_SKIN = 0.18;
/** Where along the upper arm (from the shoulder) and the forearm (from the elbow) to look for the body. */
const UPPER_CHECK = [0.5, 0.6, 0.7, 0.8, 0.9, 1];
const FOREARM_CHECK = [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1];
/** How far past the middle of the chest an elbow may cross. */
const ELBOW_ACROSS = 0.1;
/** The elbow swings up to this far (radians) to get clear, in these steps. */
const SWING_MAX = 2.1;
const SWING_STEPS = 30;
export const SWINGS = Array.from({ length: SWING_STEPS * 2 + 1 }, (_, i) => ((i - SWING_STEPS) / SWING_STEPS) * SWING_MAX);
/** The furthest the hand is brought forward to clear the body, and the step it is tried in. */
const PUSH_MAX = 0.6;
const PUSH_STEP = 0.02;
/** How thick the palm and the fingers are, as capsules round their bones, in player units. */
const PALM_RADIUS = 0.06;
const FINGER_RADIUS = 0.04;
/** The furthest one hand is moved to come out of the other. */
const APART_MAX = 0.5;

/** The closest points `p` on segment ab and `q` on segment cd. */
function closestOnSegments(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3,
  p: THREE.Vector3, q: THREE.Vector3) {
  const u = b.clone().sub(a);
  const w = d.clone().sub(c);
  const r = a.clone().sub(c);
  const uu = u.dot(u), ww = w.dot(w), uw = u.dot(w), ur = u.dot(r), wr = w.dot(r);
  const den = uu * ww - uw * uw;
  let s = den > 1e-9 ? THREE.MathUtils.clamp((uw * wr - ww * ur) / den, 0, 1) : 0;
  let t = ww > 1e-9 ? (uw * s + wr) / ww : 0;
  if (t < 0 || t > 1) {
    t = THREE.MathUtils.clamp(t, 0, 1);
    s = uu > 1e-9 ? THREE.MathUtils.clamp((uw * t - ur) / uu, 0, 1) : 0;
  }
  p.copy(a).addScaledVector(u, s);
  q.copy(c).addScaledVector(w, t);
}
/**
 * A soft, friendly resting face: a slight smile and lifted brows, like a teacher
 * who is glad you are here. It fades out when the recording frowns or lowers
 * its brows, so sad and angry signs still read clearly.
 */
const FACE_BASE: Record<string, number> = {
  mouthSmileLeft: 0.22, mouthSmileRight: 0.22, browOuterUpLeft: 0.12, browOuterUpRight: 0.12,
};
const FACE_AGAINST = ["mouthFrownLeft", "mouthFrownRight", "browDownLeft", "browDownRight"];
const q = () => new THREE.Quaternion();

/** World rotation that takes `fromA` to `toA` and turns `fromB` as close as possible to `toB`. */
function alignPair(fromA: THREE.Vector3, fromB: THREE.Vector3, toA: THREE.Vector3, toB: THREE.Vector3) {
  const basis = (a: THREE.Vector3, b: THREE.Vector3) => {
    const x = a.clone().normalize();
    const z = x.clone().cross(b).normalize();
    const y = z.clone().cross(x);
    return new THREE.Matrix4().makeBasis(x, y, z);
  };
  const m = basis(toA, toB).multiply(basis(fromA, fromB).invert());
  return q().setFromRotationMatrix(m);
}

interface Joint {
  bone: THREE.Bone;
  restWorld: THREE.Quaternion;
  restLocal: THREE.Quaternion;
  /** Direction the bone points at rest, towards its child (world). */
  restDir: THREE.Vector3;
}

interface Arm {
  shoulder: Joint;
  elbow: Joint;
  hand: Joint;
  /** Three bones per finger, in FINGER_NAMES order. */
  fingers: Joint[][];
  upper: number;
  forearm: number;
  restPalm: THREE.Quaternion;
  out: number;
}

export interface HandPose {
  /** Where the wrist is, in player units. */
  wrist: THREE.Vector3;
  /** All 21 hand joints, in player units. Only their directions are used. */
  joints: THREE.Vector3[];
  /** Tracked elbow in the picture (x and y), used to choose which way the arm bends. */
  elbow: THREE.Vector3 | null;
  /** Planned ahead to keep the arm out of the body (see clearance): the elbow's swing round the shoulder-wrist line, in radians, */
  swing?: number;
  /** and how far the hand comes forward, in player units. */
  push?: number;
}

export class Signer {
  readonly root = new THREE.Group();
  readonly meshes: THREE.Mesh[] = [];
  private arms: Record<Side, Arm>;
  private head: Joint;
  private neck: Joint;
  private eyes: Joint[] = [];
  private faceMax = FACE_MAX;
  private chest: Joint | null;
  private morphs: { mesh: THREE.Mesh; index: Map<string, number> }[] = [];
  /** A face drawn in code instead of shape keys, if the model brings one. */
  private faceRig: ((values: Record<string, number>, blink: number) => void) | null = null;

  constructor(model: THREE.Object3D) {
    // Put the avatar in player units: one face height, face centre at the origin.
    // Each model carries its own face measurements (see tools/build_signer.py).
    let own: typeof rest | null = null;
    model.traverse((node) => {
      if (!own && typeof node.userData.kaff === "string") own = JSON.parse(node.userData.kaff);
      if (typeof node.userData.kaffFace === "function") this.faceRig = node.userData.kaffFace;
    });
    const measured: typeof rest = own ?? rest;
    useRestHand(measured.joints);
    const s = 1 / measured.faceHeight;
    const [cx, cy, cz] = measured.faceCentre;
    this.root.add(model);
    this.root.scale.setScalar(s);
    this.root.position.set(-cx * s, -cy * s, -cz * s);
    this.root.updateMatrixWorld(true);

    model.traverse((node) => {
      const o = node as THREE.Mesh;
      if (!o.isMesh) return;
      o.castShadow = o.receiveShadow = true;
      o.frustumCulled = false;
      this.meshes.push(o);
      if (o.morphTargetDictionary) {
        this.morphs.push({ mesh: o, index: new Map(Object.entries(o.morphTargetDictionary)) });
      }
    });

    const find = (name: string) => {
      // GLTFLoader turns spaces in names into underscores.
      const bone = model.getObjectByName(name.replace(/ /g, "_")) ?? model.getObjectByName(name);
      if (!(bone as THREE.Bone | undefined)?.isBone) throw new Error(`The signer is missing "${name}".`);
      return bone as THREE.Bone;
    };
    const joint = (name: string, child?: string): Joint => {
      const bone = find(name);
      const at = bone.getWorldPosition(v());
      const restDir = child ? find(child).getWorldPosition(v()).sub(at).normalize() : v();
      return { bone, restWorld: bone.getWorldQuaternion(q()), restLocal: bone.quaternion.clone(), restDir };
    };

    const arm = (side: Side): Arm => {
      const p = side === "right" ? "Bip01 R" : "Bip01 L";
      const shoulder = joint(`${p} UpperArm`, `${p} Forearm`);
      const elbow = joint(`${p} Forearm`, `${p} Hand`);
      const hand = joint(`${p} Hand`, `${p} Finger2`);
      const fingers = FINGER_NAMES.map((_, f) => {
        const names = [`${p} Finger${f}`, `${p} Finger${f}1`, `${p} Finger${f}2`];
        return names.map((n, k) => {
          const j = joint(n, names[k + 1]);
          if (k === 2) {
            // The last bone has no child: it carries on from the one before.
            const before = find(names[1]).getWorldPosition(v());
            j.restDir = j.bone.getWorldPosition(v()).sub(before).normalize();
          }
          return j;
        });
      });
      const at = (j: Joint) => j.bone.getWorldPosition(v());
      return {
        shoulder, elbow, hand, fingers,
        upper: at(shoulder).distanceTo(at(elbow)),
        forearm: at(elbow).distanceTo(at(hand)),
        restPalm: palmTurn(restJoints(side)),
        out: side === "right" ? -1 : 1, // the signer's right is the viewer's left
      };
    };
    this.arms = { right: arm("right"), left: arm("left") };
    this.head = joint("Bip01 Head");
    this.neck = joint("Bip01 Neck");
    // Eyes, when the model has them: Rocketbox names, then Avaturn names.
    for (const pair of [["Bip01 LEye", "Bip01 REye"], ["LeftEye", "RightEye"]]) {
      if (this.eyes.length) break;
      try { this.eyes = pair.map((n) => joint(n)); } catch { this.eyes = []; }
    }
    if (model.getObjectByName("LeftEye")) this.faceMax = AVATURN_MAX;
    this.chest = model.getObjectByName("Bip01_Spine2") ? joint("Bip01 Spine2") : null;
  }

  // ---------------------------------------------------------------- arms

  /** Rest the arm by the signer's side, hand relaxed. */
  relax(side: Side) {
    const arm = this.arms[side];
    const s = arm.shoulder.bone.getWorldPosition(v());
    const wrist = s.clone().add(new THREE.Vector3(0.28 * arm.out, -(arm.upper + arm.forearm) * 0.96, 0.32));
    const elbow = this.solveElbow(arm, s, wrist, null);
    this.setArm(arm, s, elbow, wrist);
    // The hand keeps its resting angle to the forearm, fingers relaxed.
    const forearmTurn = this.world(arm.elbow).multiply(arm.elbow.restWorld.clone().invert());
    this.setWorld(arm.hand, forearmTurn.multiply(arm.hand.restWorld));
    for (const finger of arm.fingers) for (const j of finger) j.bone.quaternion.copy(j.restLocal);
  }

  /** Pose the arm so the hand matches a tracked frame. */
  reach(side: Side, pose: HandPose) {
    const arm = this.arms[side];
    const s = arm.shoulder.bone.getWorldPosition(v());
    let wrist = pose.wrist.clone();
    // Bones can't stretch: if the recording reaches further, stop at full reach.
    const span = (arm.upper + arm.forearm) * 0.999;
    if (wrist.distanceTo(s) > span) wrist = s.clone().add(wrist.sub(s).setLength(span));
    const elbow = this.solveElbow(arm, s, wrist, pose.elbow);

    // The hand turns with the palm: palm frame now, against the palm frame at rest.
    const turn = palmTurn(pose.joints).multiply(arm.restPalm.clone().invert());
    const hand = turn.clone().multiply(arm.hand.restWorld);
    this.setArm(arm, s, elbow, wrist, hand);
    this.setWorld(arm.hand, hand);

    // Each finger bone takes the shortest turn from where its parent left it.
    FINGER_NAMES.forEach((name, f) => {
      const ids = FINGERS[name];
      let parentTurn = turn;
      arm.fingers[f].forEach((j, k) => {
        const want = pose.joints[ids[k + 1]].clone().sub(pose.joints[ids[k]]).normalize();
        const have = j.restDir.clone().applyQuaternion(parentTurn);
        const own = q().setFromUnitVectors(have, want).multiply(parentTurn);
        this.setWorld(j, own.clone().multiply(j.restWorld));
        parentTurn = own;
      });
    });
    if (pose.swing || pose.push) this.swing(side, pose.swing ?? 0, pose.push ?? 0);
  }

  /**
   * How deep the arm, as posed now, would go inside the body for each elbow
   * swing in SWINGS, with the hand brought `push` forward. The player plans a
   * smooth swing over a whole sign from these (SignStage.clear), so the elbow
   * goes round the chest instead of through it, without jumping from frame to frame.
   */
  clearance(side: Side, front: BodySurface, push = 0): number[] {
    const { s, w, from, axis } = this.swingFrame(side, push);
    const elbow = v();
    return SWINGS.map((a) => this.armDepth(side, front, s, elbow.copy(from).applyAxisAngle(axis, a).add(s), w));
  }

  /** The least push forward that clears the body with this swing. */
  pushNeeded(side: Side, front: BodySurface, swing: number): number {
    for (let push = 0; push < PUSH_MAX; push += PUSH_STEP) {
      const { s, w, from, axis } = this.swingFrame(side, push);
      // Only the body counts here: coming forward can't uncross an elbow.
      if (this.armDepth(side, front, s, from.applyAxisAngle(axis, swing).add(s), w, false) < 0.01) return push;
    }
    return PUSH_MAX;
  }

  /** Swing the elbow round the shoulder-wrist line and bring the hand forward. The hand keeps its turn and shape. */
  swing(side: Side, angle: number, push: number) {
    const arm = this.arms[side];
    const hand = this.world(arm.hand);
    const { s, w, from, axis } = this.swingFrame(side, push);
    this.setArm(arm, s, from.applyAxisAngle(axis, angle).add(s), w, hand);
    this.setWorld(arm.hand, hand);
  }

  /** The middle of the palm: between the wrist and the knuckles. */
  palmCentre(side: Side): THREE.Vector3 {
    const arm = this.arms[side];
    const c = arm.hand.bone.getWorldPosition(v());
    for (const finger of arm.fingers) c.add(finger[0].bone.getWorldPosition(v()));
    return c.divideScalar(arm.fingers.length + 1);
  }

  /**
   * How far the `side` hand must move along `dir` to come out of the other
   * hand (0 if they only touch or are apart). Each hand is a few capsules: the
   * palm out to each knuckle, and every finger bone.
   */
  handClearance(side: Side, dir: THREE.Vector3): number {
    const other: Side = side === "right" ? "left" : "right";
    const mine = this.handCapsules(side);
    const theirs = this.handCapsules(other);
    const p = v();
    const q2 = v();
    const a0 = v();
    const a1 = v();
    const overlaps = (shift: number) => mine.some((a) => {
      a0.copy(a.from).addScaledVector(dir, shift);
      a1.copy(a.to).addScaledVector(dir, shift);
      return theirs.some((b) => {
        closestOnSegments(a0, a1, b.from, b.to, p, q2);
        return p.distanceTo(q2) < a.r + b.r;
      });
    });
    if (!overlaps(0)) return 0;
    let lo = 0;
    let hi = APART_MAX;
    if (overlaps(hi)) return hi;
    for (let i = 0; i < 12; i++) {
      const mid = (lo + hi) / 2;
      if (overlaps(mid)) lo = mid;
      else hi = mid;
    }
    return hi;
  }

  private handCapsules(side: Side) {
    const arm = this.arms[side];
    const wrist = arm.hand.bone.getWorldPosition(v());
    const out: { from: THREE.Vector3; to: THREE.Vector3; r: number }[] = [];
    for (const finger of arm.fingers) {
      const points = finger.map((j) => j.bone.getWorldPosition(v()));
      // The fingertip: the last bone, continued as far again.
      const n = points.length;
      points.push(points[n - 1].clone().lerp(points[n - 2], -0.85));
      out.push({ from: wrist, to: points[0], r: PALM_RADIUS });
      for (let k = 0; k + 1 < points.length; k++) out.push({ from: points[k], to: points[k + 1], r: FINGER_RADIUS });
    }
    return out;
  }

  private swingFrame(side: Side, push: number) {
    const arm = this.arms[side];
    const s = arm.shoulder.bone.getWorldPosition(v());
    const e = arm.elbow.bone.getWorldPosition(v());
    let w = arm.hand.bone.getWorldPosition(v());
    let elbow = e;
    if (push > 0) {
      w.z += push;
      // Bones can't stretch.
      const span = (arm.upper + arm.forearm) * 0.999;
      if (w.distanceTo(s) > span) w = s.clone().add(w.sub(s).setLength(span));
      // The elbow keeps pointing the way it did, on the new wrist's circle.
      elbow = this.bendTowards(arm, s, w, e.clone().sub(s));
    }
    return { s, w, from: elbow.clone().sub(s), axis: w.clone().sub(s).normalize() };
  }

  /** How far inside the body the arm reaches with this elbow and wrist (0 if it is clear). */
  private armDepth(side: Side, front: BodySurface, s: THREE.Vector3, elbow: THREE.Vector3, wrist: THREE.Vector3,
    across = true) {
    const p = v();
    const inside = (skin: number) => {
      const d = front(p.x, p.y);
      if (!Number.isFinite(d) || p.z < d - BODY_DEPTH) return 0;
      return Math.max(0, d + skin - p.z);
    };
    let worst = 0;
    for (const k of UPPER_CHECK) worst = Math.max(worst, (p.copy(s).lerp(elbow, k), inside(FOREARM_SKIN)));
    for (const k of FOREARM_CHECK) worst = Math.max(worst, (p.copy(elbow).lerp(wrist, k), inside(k === 1 ? WRIST_SKIN : FOREARM_SKIN)));
    // An elbow pulled across the middle of the chest is never how a signer stands.
    return worst + (across ? Math.max(0, -elbow.x * this.arms[side].out - ELBOW_ACROSS) : 0);
  }

  /** The arm's current bone rotations, to blend between later. */
  armPose(side: Side): THREE.Quaternion[] {
    return this.armJoints(side).map((j) => j.bone.quaternion.clone());
  }

  /** Put the arm part way between two saved poses (0 = `from`, 1 = `to`). */
  blendArm(side: Side, from: THREE.Quaternion[], to: THREE.Quaternion[], k: number) {
    this.armJoints(side).forEach((j, i) => j.bone.quaternion.slerpQuaternions(from[i], to[i], k));
    this.arms[side].shoulder.bone.updateMatrixWorld(true);
  }

  private armJoints(side: Side): Joint[] {
    const arm = this.arms[side];
    return [arm.shoulder, arm.elbow, arm.hand, ...arm.fingers.flat()];
  }

  private solveElbow(arm: Arm, s: THREE.Vector3, wrist: THREE.Vector3, seen: THREE.Vector3 | null) {
    // Elbows hang down and a little out and back, unless the video shows otherwise.
    const hint = s.clone().add(new THREE.Vector3(0.6 * arm.out, -1.2, -0.35));
    if (seen) hint.lerp(new THREE.Vector3(seen.x, Math.min(seen.y, s.y - 0.3), hint.z), 0.6);
    return this.bendTowards(arm, s, wrist, hint.sub(s));
  }

  /** The elbow for this wrist, bent the way `pole` points (from the shoulder). */
  private bendTowards(arm: Arm, s: THREE.Vector3, wrist: THREE.Vector3, pole: THREE.Vector3) {
    const line = wrist.clone().sub(s);
    const length = Math.max(1e-4, line.length());
    const dir = line.clone().divideScalar(length);
    const a = arm.upper;
    const b = arm.forearm;
    const along = (a * a - b * b + length * length) / (2 * length);
    const bend = Math.sqrt(Math.max(0, a * a - along * along));
    pole = pole.clone();
    pole.addScaledVector(dir, -pole.dot(dir));
    if (pole.lengthSq() < 1e-8) pole.set(0, -1, 0);
    return s.clone().addScaledVector(dir, along).addScaledVector(pole.normalize(), bend);
  }

  private setArm(arm: Arm, s: THREE.Vector3, elbow: THREE.Vector3, wrist: THREE.Vector3,
    hand?: THREE.Quaternion) {
    const upperDir = elbow.clone().sub(s);
    const foreDir = wrist.clone().sub(elbow);
    // The arm bends in the plane through shoulder, elbow and wrist.
    let normal = upperDir.clone().cross(foreDir);
    const restUpper = arm.shoulder.restDir;
    const restFore = arm.elbow.restDir;
    let restNormal = restUpper.clone().cross(restFore);
    if (normal.lengthSq() < 1e-6 || restNormal.lengthSq() < 1e-6) {
      normal = new THREE.Vector3(0, 0, 1).cross(upperDir);
      restNormal = new THREE.Vector3(0, 0, 1).cross(restUpper);
    }
    const upper = alignPair(restUpper, restNormal, upperDir, normal);
    this.setWorld(arm.shoulder, upper.clone().multiply(arm.shoulder.restWorld));

    let fore = alignPair(restFore, restNormal, foreDir, normal);
    if (hand) {
      // Share the wrist's twist with the forearm, as a real forearm does, so the
      // skin at the wrist doesn't wring.
      // What the wrist still has to do after the forearm's turn, split into a
      // swing and a twist about the forearm; the forearm takes half the twist.
      const left = hand.clone().multiply(arm.hand.restWorld.clone().invert()).multiply(fore.clone().invert());
      const axis = foreDir.clone().normalize();
      const along = axis.multiplyScalar(axis.dot(new THREE.Vector3(left.x, left.y, left.z)));
      const twist = q().set(along.x, along.y, along.z, left.w);
      if (twist.lengthSq() > 1e-8) fore = q().slerp(twist.normalize(), 0.5).multiply(fore);
    }
    this.setWorld(arm.elbow, fore.multiply(arm.elbow.restWorld));
  }

  private world(j: Joint) {
    return j.bone.getWorldQuaternion(q());
  }

  /** Set a bone's world rotation, leaving its parent alone. */
  private setWorld(j: Joint, world: THREE.Quaternion) {
    const parent = j.bone.parent!.getWorldQuaternion(q());
    j.bone.quaternion.copy(parent.invert().multiply(world));
    j.bone.updateMatrixWorld(true);
  }

  // ---------------------------------------------------------------- head and face

  /** Turn the head, shared between neck and head like a real neck. */
  turnHead(turn: THREE.Quaternion) {
    const half = q().slerp(turn, 0.4);
    this.setWorld(this.neck, half.clone().multiply(this.neck.restWorld));
    this.setWorld(this.head, turn.clone().multiply(this.head.restWorld));
  }

  /**
   * Turn the eyes towards a point (the viewer), within what eyes can do, so the
   * signer keeps eye contact even when the head turns.
   */
  lookAt(target: THREE.Vector3) {
    if (!this.eyes.length) return;
    const headNow = this.head.bone.getWorldQuaternion(q());
    const headTurned = headNow.multiply(this.head.restWorld.clone().invert());
    for (const eye of this.eyes) {
      const resting = headTurned.clone().multiply(eye.restWorld);
      // At rest every avatar faces the viewer along +z.
      const ahead = new THREE.Vector3(0, 0, 1).applyQuaternion(headTurned);
      const wanted = target.clone().sub(eye.bone.getWorldPosition(v())).normalize();
      let swing = q().setFromUnitVectors(ahead, wanted);
      const angle = 2 * Math.acos(Math.min(1, Math.abs(swing.w)));
      if (angle > GAZE_LIMIT) swing = q().slerp(swing, GAZE_LIMIT / angle);
      this.setWorld(eye, swing.multiply(resting));
    }
  }

  /** Set the recorded expressions, plus a blink (0 to 1). Missing names are left at zero. */
  setFace(names: string[], recorded: number[], blink = 0) {
    const values = recorded.slice();
    const at = new Map(names.map((name, i) => [name, i]));
    for (const pair of PAIRS) {
      const l = at.get(`${pair}Left`), r = at.get(`${pair}Right`);
      if (l === undefined || r === undefined) continue;
      const mean = ((values[l] ?? 0) + (values[r] ?? 0)) / 2;
      values[l] = values[r] = pair === "eyeBlink" ? lid(mean) : mean;
    }
    const against = Math.min(1, Math.max(0, ...names.map((name, i) =>
      FACE_AGAINST.includes(name) ? (values[i] ?? 0) * (FACE_GAIN[name] ?? 1) * 2 : 0)));
    const final: Record<string, number> = {};
    names.forEach((name, i) => {
      const value = (values[i] ?? 0) * (FACE_GAIN[name] ?? 1) + (FACE_BASE[name] ?? 0) * (1 - against);
      final[name] = THREE.MathUtils.clamp(value, 0, this.faceMax[name] ?? 1);
    });
    this.faceRig?.(final, blink);
    for (const { mesh, index } of this.morphs) {
      const influences = mesh.morphTargetInfluences!;
      influences.fill(0);
      for (const [name, value] of Object.entries(final)) {
        const at = index.get(name);
        if (at !== undefined) influences[at] = value;
      }
      for (const name of ["eyeBlinkLeft", "eyeBlinkRight"]) {
        const at = index.get(name);
        if (at !== undefined) influences[at] = Math.max(influences[at], blink);
      }
    }
  }

  /** Where the hand is, in player units. */
  palm(side: Side): THREE.Vector3 {
    return this.arms[side].hand.bone.getWorldPosition(v());
  }

  /** Breathing: the chest leans a little forward and back (-1 to 1). */
  breathe(amount: number) {
    if (!this.chest) return;
    const lean = q().setFromAxisAngle(new THREE.Vector3(1, 0, 0), amount * 0.012);
    this.setWorld(this.chest, lean.multiply(this.chest.restWorld));
  }

  /** Hide the head, for "My view", where the learner sees the arm as their own. */
  showHead(on: boolean) {
    this.head.bone.scale.setScalar(on ? 1 : 0.001);
    this.head.bone.updateMatrixWorld(true);
  }
}
