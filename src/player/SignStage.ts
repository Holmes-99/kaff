import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { poseSign, type BodySurface } from "./handPose";
import { ease, sample, smooth, type Track } from "./motion";
import { Signer } from "./signer";
import { bodySurface } from "./surface";
import type { SignData, SignFrame } from "./types";

export type ViewName = "front" | "side" | "mine";

const TARGET = new THREE.Vector3(0, -0.36, 0.15);

// One loop: the hand rises from rest, signs, holds the last shape, lowers and
// pauses. Only the signing part changes with the speed.
const RISE = 0.7;
const HOLD = 0.6;
const LOWER = 0.7;
const PAUSE = 0.5;

const PATH_COLOUR = "#1b2257"; // indigo: stands out on the pink shirt and the turquoise stage
const PATH_SEGMENTS = 120;
const PATH_SIDES = 8;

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
  };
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
  private sign: SignData | null = null;
  private hand: Track | null = null;
  private head: Track | null = null;
  private face: Track | null = null;
  private restArm: THREE.Quaternion[] = [];
  private path = new THREE.Group();
  private pathDrawn: THREE.Mesh | null = null;
  private view: ViewName = "front";
  private flight: { from: THREE.Vector3; to: THREE.Vector3; start: number; ms: number } | null = null;
  private dirty = true;
  private raf = 0;
  private time = 0;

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
    Object.assign(key.shadow.camera, { left: -2, right: 2, top: 2, bottom: -2, near: 1, far: 11 });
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

  setSign(sign: SignData) {
    this.sign = sign;
    const [start, end] = sign.tracked;
    const posed = poseSign(sign, this.surface).filter((p) => p.t >= start && p.t <= end);
    // Tracking jitters from frame to frame, so every track is smoothed first.
    this.hand = posed.length === 0 ? null : smooth({
      t: posed.map((p) => p.t),
      rows: posed.map((p) => [
        ...p.position.toArray(),
        ...p.joints.flatMap((v) => v.toArray()),
        ...(p.elbow ? p.elbow.toArray() : [NaN, NaN, NaN]),
      ]),
    }, 1.2);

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
      if (q.dot(previous) < 0) q.set(-q.x, -q.y, -q.z, -q.w); // the same turn, written nearer the last
      previous = q;
      return q.toArray() as number[];
    });
    this.head = turns.length === 0 ? null : smooth({ t: turns.map((x) => x.t), rows: headRows }, 2);
    const faces = sign.frames.filter((f) => f.face);
    this.face = faces.length === 0 ? null
      : smooth({ t: faces.map((f) => f.t), rows: faces.map((f) => f.face!) }, 2);

    this.signer.relax(sign.hand === "right" ? "left" : "right");
    this.signer.relax(sign.hand);
    this.restArm = this.signer.armPose(sign.hand);
    this.buildPath();
    this.show(start);
  }

  /** How long one loop takes at this speed (1 = as recorded), in seconds. */
  loopSeconds(speed: number) {
    if (!this.sign) return 1;
    const [start, end] = this.sign.tracked;
    return RISE + (end - start) / speed + HOLD + LOWER + PAUSE;
  }

  /** Show the loop `at` seconds in: rise from rest, sign, hold, lower, pause. */
  showLoop(at: number, speed: number) {
    if (!this.sign) return;
    const [start, end] = this.sign.tracked;
    const signing = (end - start) / speed;
    let s = at;
    if (s < RISE) return this.show(start, ease(s / RISE));
    if ((s -= RISE) < signing) return this.show(start + s * speed);
    if ((s -= signing) < HOLD) return this.show(end);
    if ((s -= HOLD) < LOWER) return this.show(end, 1 - ease(s / LOWER));
    this.show(end, 0);
  }

  /**
   * Show the sign at `t` seconds. `weight` blends from the resting pose (0) to
   * the sign (1). Times outside the tracked part are clamped.
   */
  show(t: number, weight = 1) {
    const sign = this.sign;
    if (!sign || !this.hand) return;
    this.time = THREE.MathUtils.clamp(t, sign.tracked[0], sign.tracked[1]);
    this.signer.reach(sign.hand, handPose(sample(this.hand, this.time)));
    if (weight < 1) {
      this.signer.blendArm(sign.hand, this.restArm, this.signer.armPose(sign.hand), weight);
    }

    const turn = new THREE.Quaternion();
    if (this.head) turn.fromArray(sample(this.head, this.time)).normalize();
    this.signer.turnHead(new THREE.Quaternion().slerp(turn, weight));
    if (this.face) {
      this.signer.setFace(sign.faceShapes, sample(this.face, this.time).map((v) => v * weight));
    }
    this.drawPath();
    this.dirty = true;
  }

  // ---------------------------------------------------------------- path

  /**
   * The hand's path as a smooth line: faint for the whole sign, solid for the
   * part already signed, with a dot where it starts and an arrow where it ends.
   */
  private buildPath() {
    for (const child of [...this.path.children]) {
      this.path.remove(child);
      const mesh = child as THREE.Mesh;
      mesh.geometry.dispose();
      (mesh.material as THREE.Material).dispose();
    }
    this.pathDrawn = null;
    const hand = this.hand;
    if (!this.sign || !hand) return;

    // The middle of the palm follows the hand without the fingers' movement.
    const [start, end] = this.sign.tracked;
    const points = Array.from({ length: 40 }, (_, n) => {
      const j = handPose(sample(hand, start + ((end - start) * n) / 39)).joints;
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
    this.path.add(ghost, drawn, dot, arrow);
    this.pathDrawn = drawn;
    this.drawPath();
  }

  private drawPath() {
    if (!this.sign || !this.pathDrawn) return;
    const [start, end] = this.sign.tracked;
    const done = end > start ? (this.time - start) / (end - start) : 1;
    // A tube is drawn segment by segment, 6 indices for each side.
    this.pathDrawn.geometry.setDrawRange(0, Math.round(done * PATH_SEGMENTS) * PATH_SIDES * 6);
  }

  setPath(on: boolean) {
    this.path.visible = on;
    this.dirty = true;
  }

  // ---------------------------------------------------------------- camera

  setView(view: ViewName, animate = true) {
    this.view = view;
    const mine = view === "mine";
    const d = this.distance() * (mine ? 0.85 : 1);
    const angle = { front: 0, side: this.sign?.hand === "left" ? 0.95 : -0.95, mine: Math.PI }[view];
    const lift = mine ? 1.1 : 0.12;
    const to = new THREE.Vector3(
      TARGET.x + Math.sin(angle) * d, TARGET.y + lift, TARGET.z + Math.cos(angle) * d);
    // "My view" looks over the signer's shoulder, as if the arm were the
    // learner's own. The head is hidden so it doesn't block the hand.
    this.signer?.showHead(!mine);
    this.limitTurn(false);
    if (animate) {
      this.flight = { from: this.camera.position.clone(), to, start: performance.now(), ms: 550 };
    } else {
      this.flight = null;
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

  private distance() {
    // Fit the signing space in both tall and wide screens.
    const half = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
    return Math.max(1.5 / half, 1.2 / (half * this.camera.aspect));
  }

  private fly(now: number) {
    if (!this.flight) return;
    const { from, to, start, ms } = this.flight;
    const k = Math.min(1, (now - start) / ms);
    const eased = 1 - (1 - k) ** 4;
    // Move around the character instead of straight through it.
    const a = new THREE.Spherical().setFromVector3(from.clone().sub(TARGET));
    const b = new THREE.Spherical().setFromVector3(to.clone().sub(TARGET));
    let turn = b.theta - a.theta;
    turn -= Math.round(turn / (2 * Math.PI)) * 2 * Math.PI;
    this.camera.position.setFromSpherical(new THREE.Spherical(
      a.radius + (b.radius - a.radius) * eased,
      a.phi + (b.phi - a.phi) * eased,
      a.theta + turn * eased)).add(TARGET);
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
    this.renderer.render(this.scene, this.camera);
    this.dirty = false;
  }

  /** Redraw only when something changes, which saves battery. */
  start() {
    const loop = (now: number) => {
      this.raf = requestAnimationFrame(loop);
      this.fly(now);
      if (this.dirty) {
        if (this.flight) this.camera.lookAt(TARGET);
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
