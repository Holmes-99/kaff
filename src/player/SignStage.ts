import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { Face } from "./face";
import { FINGER_NAMES, poseSign, type PosedFrame } from "./handPose";
import { Sleeve } from "./sleeve";
import type { Side, SignData, SignFrame } from "./types";

export type ViewName = "front" | "side" | "mine";

const TARGET = new THREE.Vector3(0, -0.36, 0.15);
const HEAD_PIVOT = new THREE.Vector3(0, -0.1, -0.1);
const TRAIL_STEP = 1 / 30; // one stitch per 1/30 s, so wider gaps mean faster movement
const TRAIL_MAX = 90;

interface HandRig {
  root: THREE.Object3D;
  /** Wrist first, then three bones per finger: the same order as PosedFrame.turns. */
  bones: THREE.Object3D[];
  rest: THREE.Quaternion[];
}

const fallbackHead = new THREE.Quaternion();

function headTurn(head: SignFrame["head"]): THREE.Quaternion | null {
  if (!head) return null;
  const [x, y, z] = head.map((v) => new THREE.Vector3(...v));
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
}

/** The two samples either side of `t`, and how far between them it is. */
function bracket<T extends { t: number }>(list: T[], t: number): [T, T, number] {
  let i = list.findIndex((f) => f.t >= t);
  if (i < 0) i = list.length - 1;
  const b = list[i];
  const a = list[Math.max(0, i - 1)];
  const k = b.t > a.t ? THREE.MathUtils.clamp((t - a.t) / (b.t - a.t), 0, 1) : 0;
  return [a, b, k];
}

/** Draws the signer. It shows whatever time it is given; the app owns playback. */
export class SignStage {
  readonly renderer: THREE.WebGLRenderer;
  readonly camera = new THREE.PerspectiveCamera(27, 1, 0.1, 40);
  readonly controls: OrbitControls;
  /** Called when the learner turns the character by hand. */
  onOrbit: (() => void) | null = null;

  private scene = new THREE.Scene();
  private head = new THREE.Group();
  private body: THREE.Object3D[] = [];
  private rigs: Partial<Record<Side, HandRig>> = {};
  private sleeves!: Record<Side, Sleeve>;
  private face!: Face;
  private trail: THREE.InstancedMesh;
  private trailPath: THREE.Vector3[] = [];
  private trailOn = false; // off until the learner asks for it
  private posed: PosedFrame[] = [];
  private sign: SignData | null = null;
  private headFrames: { t: number; q: THREE.Quaternion }[] = [];
  private faceFrames: { t: number; v: number[] }[] = [];
  private view: ViewName = "front";
  private flight: { from: THREE.Vector3; to: THREE.Vector3; start: number; ms: number } | null = null;
  private dirty = true;
  private raf = 0;
  private time = 0;

  constructor(canvas: HTMLCanvasElement, trailColour = "#ff4f8b") {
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
    const stitch = new THREE.CapsuleGeometry(0.016, 0.05, 4, 8);
    this.trail = new THREE.InstancedMesh(
      stitch, new THREE.MeshStandardMaterial({ color: trailColour, roughness: 0.8 }), TRAIL_MAX);
    this.trail.frustumCulled = false;
    this.trail.count = 0;
    this.scene.add(this.trail, this.head);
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
    this.scene.add(key, key.target, rim);
  }

  async load(url: string): Promise<void> {
    const { scene: model } = await new GLTFLoader().loadAsync(url);
    model.updateMatrixWorld(true);
    model.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      o.castShadow = o.receiveShadow = true;
      if (o instanceof THREE.SkinnedMesh) o.frustumCulled = false;
    });

    const need = (name: string) => {
      const found = model.getObjectByName(name);
      if (!found) throw new Error(`The character is missing "${name}".`);
      return found;
    };
    for (const [side, p] of [["right", "R"], ["left", "L"]] as const) {
      const names = [`${p}_wrist`,
        ...FINGER_NAMES.flatMap((f) => [0, 1, 2].map((k) => `${p}_${f}_${k}`))];
      const bones = names.map(need);
      this.rigs[side] = {
        root: need(`${p}_rig`),
        bones,
        rest: bones.map((b) => b.getWorldQuaternion(new THREE.Quaternion())),
      };
      this.rigs[side].root.visible = false;
    }

    const headMesh = need("head") as THREE.Mesh;
    const hair = need("hair");
    const torso = need("torso") as THREE.Mesh;
    this.scene.add(model);

    // The head turns around a point near the top of the neck.
    this.head.position.copy(HEAD_PIVOT);
    this.face = new Face(headMesh);
    for (const part of [headMesh, hair, this.face.group]) {
      part.position.sub(HEAD_PIVOT);
      this.head.add(part);
    }
    this.body = [torso, need("neck"), need("collar")];
    const cloth = torso.material as THREE.Material;
    this.sleeves = { right: new Sleeve("right", cloth), left: new Sleeve("left", cloth) };
    this.scene.add(this.sleeves.right.mesh, this.sleeves.left.mesh);
    this.sleeves.right.relax();
    this.sleeves.left.relax();
    this.dirty = true;
  }

  setSign(sign: SignData) {
    this.sign = sign;
    this.posed = poseSign(sign).filter((p) => p.t >= sign.tracked[0] && p.t <= sign.tracked[1]);

    // Head turns are measured from the clip's middle pose, which removes the
    // tilt caused by holding a phone low.
    const turns = sign.frames.flatMap((f) => {
      const q = headTurn(f.head);
      return q ? [{ t: f.t, q }] : [];
    });
    const middle = turns[Math.floor(turns.length / 2)]?.q ?? fallbackHead;
    const undo = middle.clone().invert();
    this.headFrames = turns.map(({ t, q }) => ({ t, q: q.multiply(undo) }));
    this.faceFrames = sign.frames.flatMap((f) => (f.face ? [{ t: f.t, v: f.face }] : []));
    this.face.setShapes(sign.faceShapes);

    for (const side of ["right", "left"] as const) {
      const active = side === sign.hand;
      this.rigs[side]!.root.visible = active;
      if (!active) this.sleeves[side].relax();
    }
    this.buildTrail();
    this.show(sign.tracked[0]);
  }

  /** Show the sign at `t` seconds. Times outside the tracked part are clamped. */
  show(t: number) {
    const sign = this.sign;
    if (!sign || this.posed.length === 0) return;
    this.time = THREE.MathUtils.clamp(t, sign.tracked[0], sign.tracked[1]);
    const rig = this.rigs[sign.hand]!;
    const [a, b, k] = bracket(this.posed, this.time);

    const at = a.position.clone().lerp(b.position, k);
    rig.root.position.copy(at);
    const world: THREE.Quaternion[] = [];
    const turn = new THREE.Quaternion();
    rig.bones.forEach((bone, i) => {
      turn.slerpQuaternions(a.turns[i], b.turns[i], k);
      world[i] = turn.clone().multiply(rig.rest[i]);
      // Bone order: 0 is the wrist; each finger is then a chain of three.
      const parent = i === 0 ? null : (i - 1) % 3 === 0 ? 0 : i - 1;
      const parentWorld = parent === null
        ? bone.parent!.getWorldQuaternion(new THREE.Quaternion())
        : world[parent];
      bone.quaternion.copy(parentWorld.clone().invert().multiply(world[i]));
    });

    const palm = new THREE.Quaternion().slerpQuaternions(a.turns[0], b.turns[0], k);
    const down = new THREE.Vector3(0, -1, 0).applyQuaternion(palm);
    const elbow = a.elbow && b.elbow ? a.elbow.clone().lerp(b.elbow, k) : null;
    this.sleeves[sign.hand].reach(at, down, elbow);

    if (this.headFrames.length > 0) {
      const [h0, h1, hk] = bracket(this.headFrames, this.time);
      this.head.quaternion.slerpQuaternions(h0.q, h1.q, hk);
    }
    if (this.faceFrames.length > 0) {
      const [f0, f1, fk] = bracket(this.faceFrames, this.time);
      this.face.update(f0.v.map((v, i) => v + (f1.v[i] - v) * fk));
    }
    this.drawTrail();
    this.dirty = true;
  }

  // ---------------------------------------------------------------- trail

  private buildTrail() {
    this.trailPath = [];
    if (!this.sign || this.posed.length === 0) return;
    const [start, end] = this.sign.tracked;
    for (let t = start; t <= end && this.trailPath.length < TRAIL_MAX; t += TRAIL_STEP) {
      const [a, b, k] = bracket(this.posed, t);
      // Joint 9, the middle knuckle, follows the hand without finger movement.
      this.trailPath.push(a.joints[9].clone().lerp(b.joints[9], k));
    }
  }

  private drawTrail() {
    const start = this.sign?.tracked[0] ?? 0;
    const shown = this.trailOn
      ? Math.min(this.trailPath.length, Math.floor((this.time - start) / TRAIL_STEP) + 1)
      : 0;
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    const one = new THREE.Vector3(1, 1, 1);
    for (let i = 0; i < shown; i++) {
      const before = this.trailPath[Math.max(0, i - 1)];
      const after = this.trailPath[Math.min(this.trailPath.length - 1, i + 1)];
      const dir = after.clone().sub(before);
      if (dir.lengthSq() > 1e-8) q.setFromUnitVectors(up, dir.normalize());
      this.trail.setMatrixAt(i, m.compose(this.trailPath[i], q, one));
    }
    this.trail.count = shown;
    this.trail.instanceMatrix.needsUpdate = true;
  }

  setTrail(on: boolean) {
    this.trailOn = on;
    this.drawTrail();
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
    // "My view" shows only the signing arm, as if it were the learner's own.
    this.head.visible = !mine;
    for (const part of this.body) part.visible = !mine;
    if (this.sleeves) {
      for (const side of ["right", "left"] as const) {
        this.sleeves[side].mesh.visible = !mine || side === this.sign?.hand;
      }
    }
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

  /** Turn the character a little: the button version of dragging. */
  nudge(direction: -1 | 1) {
    if (this.flight) return;
    const at = new THREE.Spherical().setFromVector3(this.camera.position.clone().sub(TARGET));
    at.theta += direction * 0.26;
    this.camera.position.setFromSpherical(at).add(TARGET);
    this.controls.update();
    this.dirty = true;
    this.onOrbit?.();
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
      if (!(o instanceof THREE.Mesh)) return;
      o.geometry.dispose();
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) m.dispose();
    });
    this.renderer.dispose();
  }
}
