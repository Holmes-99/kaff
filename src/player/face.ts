import * as THREE from "three";

const INK = "#1b1626";
const EYE = { x: 0.158, y: 0.09 };
const BROW_Y = 0.225;
const MOUTH_Y = -0.27;

/** Eyes, brows and mouth, moved by the recorded expression. */
export class Face {
  readonly group = new THREE.Group();
  private names = new Map<string, number>();
  private values: number[] = [];
  private eyes: THREE.Group[] = [];
  private brows: THREE.Mesh[] = [];
  private lips: THREE.Mesh;
  private inside: THREE.Mesh;
  private ray = new THREE.Raycaster();
  private surfaceCache = new Map<string, number>();

  constructor(private head: THREE.Mesh) {
    head.updateMatrixWorld(true);
    const ink = new THREE.MeshStandardMaterial({ color: INK, roughness: 0.35 });
    const hair = new THREE.MeshStandardMaterial({ color: INK, roughness: 0.7 });
    const shine = new THREE.MeshBasicMaterial({ color: "#ffffff" });
    const lip = new THREE.MeshStandardMaterial({ color: "#7d3c3a", roughness: 0.6 });
    const dark = new THREE.MeshStandardMaterial({ color: "#4a1a26", roughness: 0.8 });
    const ball = new THREE.SphereGeometry(1, 24, 16);

    for (const s of [-1, 1]) {
      const eye = new THREE.Group();
      const iris = new THREE.Mesh(ball, ink);
      iris.scale.set(0.043, 0.058, 0.022);
      const glint = new THREE.Mesh(ball, shine);
      glint.scale.set(0.011, 0.013, 0.006);
      glint.position.set(-0.013, 0.021, 0.021);
      eye.add(iris, glint);
      eye.position.set(EYE.x * s, EYE.y, this.surface(EYE.x * s, EYE.y));
      this.eyes.push(eye);

      const brow = new THREE.Mesh(new THREE.BufferGeometry(), hair);
      this.brows.push(brow);
      this.group.add(eye, brow);
    }
    this.inside = new THREE.Mesh(ball, dark);
    this.lips = new THREE.Mesh(new THREE.BufferGeometry(), lip);
    this.group.add(this.inside, this.lips);
    this.update([]);
  }

  setShapes(names: string[]) {
    this.names = new Map(names.map((n, i) => [n, i]));
  }

  private get(name: string): number {
    const i = this.names.get(name);
    return i === undefined ? 0 : this.values[i] ?? 0;
  }

  /** How far forward the face is at this point. Measured once, before the head moves. */
  private surface(x: number, y: number): number {
    const key = `${x.toFixed(2)},${y.toFixed(2)}`;
    let z = this.surfaceCache.get(key);
    if (z === undefined) {
      // Test against the head's own geometry, whatever its current position.
      const probe = new THREE.Mesh(this.head.geometry, this.head.material);
      this.ray.set(new THREE.Vector3(x, y, 3), new THREE.Vector3(0, 0, -1));
      z = this.ray.intersectObject(probe)[0]?.point.z ?? 0.34;
      this.surfaceCache.set(key, z);
    }
    return z;
  }

  private line(mesh: THREE.Mesh, points: [number, number][], radius: number) {
    const curve = new THREE.CatmullRomCurve3(
      points.map(([x, y]) => new THREE.Vector3(x, y, this.surface(x, y) + radius * 0.35)));
    mesh.geometry.dispose();
    mesh.geometry = new THREE.TubeGeometry(curve, 16, radius, 8, false);
  }

  update(values: number[]) {
    this.values = values;
    const g = (name: string) => this.get(name);

    ([["Right", -1], ["Left", 1]] as const).forEach(([side, s], i) => {
      const closed = Math.min(1, g(`eyeBlink${side}`) * 1.15);
      const squint = g(`eyeSquint${side}`) * 0.25;
      this.eyes[i].scale.y = Math.max(0.1, 1 - closed - squint * (1 - closed));

      const raise = g(`browOuterUp${side}`) * 0.07;
      const inner = g("browInnerUp") * 0.075 - g(`browDown${side}`) * 0.07;
      const lower = g(`browDown${side}`) * 0.03;
      this.line(this.brows[i], [
        [0.085 * s, BROW_Y + inner],
        [0.165 * s, BROW_Y + 0.025 + (inner + raise) / 2 - lower / 2],
        [0.245 * s, BROW_Y - 0.008 + raise - lower],
      ], 0.0155);
    });

    const pucker = Math.min(1, g("mouthPucker") * 0.8 + g("mouthFunnel") * 0.6);
    const open = Math.min(1, g("jawOpen") * 1.3);
    const half = 0.105 * (1 - 0.5 * pucker) + 0.02 * (g("mouthSmileLeft") + g("mouthSmileRight"));
    const corner = (side: "Left" | "Right") =>
      0.014 + g(`mouthSmile${side}`) * 0.05 - g(`mouthFrown${side}`) * 0.045;
    const drop = open * 0.06;
    this.line(this.lips, [
      [-half, MOUTH_Y + corner("Right")],
      [-half * 0.5, MOUTH_Y - 0.002],
      [0, MOUTH_Y - 0.006],
      [half * 0.5, MOUTH_Y - 0.002],
      [half, MOUTH_Y + corner("Left")],
    ], 0.0125 + pucker * 0.008);
    this.inside.visible = drop > 0.008;
    this.inside.scale.set(half * 0.72, Math.max(0.001, drop), 0.012);
    const y = MOUTH_Y - 0.004 - drop * 0.75;
    this.inside.position.set(0, y, this.surface(0, y));
  }
}
