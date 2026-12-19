import * as THREE from "three";

/**
 * Kaff's signers: simple cartoon people built here in code, so there is no model
 * file to load. The movement is the star, so the body is thin and plain, the
 * hands are a little big, and the face is drawn large and clear: brows, lids
 * and mouth move with every word.
 *
 * The skeleton uses the 3ds Max Biped names the player expects (signer.ts),
 * stands in a T-pose facing +z, in metres, with every bone unrotated.
 */

export interface Look {
  skin: string;
  hair: string;
  hairStyle: "quiff" | "bob" | "curls";
  shirt: string;
  /** Collar and sleeve hems, a shade off the shirt. */
  collar: string;
  glasses: boolean;
  iris: string;
}

export const LOOKS: Record<string, Look> = {
  sami: { skin: "#f1c7a3", hair: "#2a211c", hairStyle: "quiff", shirt: "#f3f2ee", collar: "#dcdad3", glasses: true, iris: "#3a2a20" },
  noor: { skin: "#d7a07c", hair: "#3a2318", hairStyle: "bob", shirt: "#2f3a8f", collar: "#252e73", glasses: false, iris: "#3b2414" },
  adam: { skin: "#8e5b3c", hair: "#17110e", hairStyle: "curls", shirt: "#f0bf4c", collar: "#d9a73a", glasses: true, iris: "#1e130c" },
};

// ---------------------------------------------------------------- measurements (metres)

const HEAD = { x: 0.118, y: 0.155, z: 0.125, at: new THREE.Vector3(0, 1.665, 0) };
const EYE = { x: 0.044, y: 1.697, z: 0.09, r: 0.029 };
const SHOULDER = { x: 0.18, y: 1.415 };
const UPPER = 0.29;
const FORE = 0.26;
/** Where the face is and how big, in the units the recordings use. The face height is
 * measured from the shoulders (1.75 face heights apart in the recordings), not from
 * the drawn head, so a big cartoon head doesn't move chest-height signs down. */
/** The head is drawn at these sizes, then made this much bigger around its base, cartoon style. */
const HEAD_SCALE = 1.1;
const HEAD_BASE = new THREE.Vector3(0, 1.53, 0);
const FACE_CENTRE = new THREE.Vector3(0, 1.645, 0).sub(HEAD_BASE).multiplyScalar(HEAD_SCALE).add(HEAD_BASE);
const FACE_HEIGHT = (SHOULDER.x * 2) / 1.75;

/** Finger knuckles of the right hand from the wrist (x along the arm), with bone lengths and thickness. */
const FINGERS: { base: [number, number, number]; dir: [number, number, number]; len: number[]; r: number }[] = [
  { base: [-0.022, -0.006, 0.03], dir: [-0.55, -0.12, 0.83], len: [0.04, 0.033, 0.028], r: 0.0115 }, // thumb
  { base: [-0.092, 0, 0.03], dir: [-1, 0, 0.06], len: [0.047, 0.028, 0.023], r: 0.0098 },
  { base: [-0.096, 0, 0.009], dir: [-1, 0, 0], len: [0.051, 0.031, 0.024], r: 0.01 },
  { base: [-0.092, 0, -0.012], dir: [-1, 0, -0.05], len: [0.047, 0.029, 0.023], r: 0.0094 },
  { base: [-0.084, 0, -0.031], dir: [-1, 0, -0.12], len: [0.037, 0.022, 0.02], r: 0.0085 },
];

const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** How far forward the head's surface is at (x, y), for things drawn on the face. */
function headFront(x: number, y: number) {
  const k = 1 - ((x - HEAD.at.x) / HEAD.x) ** 2 - ((y - HEAD.at.y) / HEAD.y) ** 2;
  return HEAD.at.z + HEAD.z * Math.sqrt(Math.max(0, k));
}

// ---------------------------------------------------------------- geometry helpers

/** A capsule from a to b. */
function capsule(a: THREE.Vector3, b: THREE.Vector3, r: number, sides = 12) {
  const length = a.distanceTo(b);
  const g = new THREE.CapsuleGeometry(r, Math.max(1e-4, length), 4, sides);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(v3(0, 1, 0), b.clone().sub(a).normalize()));
  g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
  return g;
}

function ellipsoid(at: THREE.Vector3, rx: number, ry: number, rz: number, w = 32, h = 20) {
  const g = new THREE.SphereGeometry(1, w, h);
  g.scale(rx, ry, rz);
  g.translate(at.x, at.y, at.z);
  return g;
}

/** Bind every vertex to bones: `weights` gives up to two (bone, weight) pairs per vertex. */
function skin(g: THREE.BufferGeometry, weights: (p: THREE.Vector3) => [number, number, number, number]) {
  const pos = g.attributes.position;
  const index = new Uint16Array(pos.count * 4);
  const weight = new Float32Array(pos.count * 4);
  const p = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    const [a, wa, b, wb] = weights(p.fromBufferAttribute(pos, i));
    index[i * 4] = a;
    index[i * 4 + 1] = b;
    weight[i * 4] = wa;
    weight[i * 4 + 1] = wb;
  }
  g.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(index, 4));
  g.setAttribute("skinWeight", new THREE.Float32BufferAttribute(weight, 4));
  return g;
}

/** A tube along the arm (towards -x for the right arm), its radius changing along the way. */
function armTube(side: 1 | -1, stations: [number, number][], weights: (x: number) => [number, number, number, number]) {
  const around = 14;
  const pos: number[] = [];
  const idx: number[] = [];
  for (const [d, r] of stations) {
    for (let j = 0; j <= around; j++) {
      const a = (j / around) * Math.PI * 2;
      pos.push(side * (SHOULDER.x + d), SHOULDER.y + Math.cos(a) * r, Math.sin(a) * r * 0.92);
    }
  }
  for (let i = 0; i < stations.length - 1; i++) {
    for (let j = 0; j < around; j++) {
      const a = i * (around + 1) + j;
      const b = a + around + 1;
      if (side === 1) idx.push(a, b, a + 1, b, b + 1, a + 1);
      else idx.push(a, a + 1, b, b, a + 1, b + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return skin(g, (p) => weights(Math.abs(p.x) - SHOULDER.x));
}

const smooth01 = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

// ---------------------------------------------------------------- the character

export function buildCartoon(id: string): THREE.Group {
  const look = LOOKS[id] ?? LOOKS.sami;
  const mat = (colour: string, rough = 0.62) => new THREE.MeshStandardMaterial({ color: colour, roughness: rough, metalness: 0 });
  const skinMat = mat(look.skin, 0.55);
  const shirtMat = mat(look.shirt, 0.8);
  const nailMat = mat("#f1d4c8", 0.3);
  const hairMat = mat(look.hair, 0.7);

  const root = new THREE.Group();
  root.name = "cartoon";

  // Bones.
  const bones: THREE.Bone[] = [];
  const bone = (name: string, at: THREE.Vector3, parent: THREE.Object3D | null) => {
    const b = new THREE.Bone();
    b.name = name;
    const parentAt = parent && (parent as THREE.Bone).isBone ? (parent.userData.at as THREE.Vector3) : v3(0, 0, 0);
    b.position.copy(at).sub(parentAt);
    b.userData.at = at.clone();
    (parent ?? root).add(b);
    bones.push(b);
    return b;
  };
  const hip = bone("Bip01", v3(0, 0.95, 0), null);
  const pelvis = bone("Bip01_Pelvis", v3(0, 0.95, 0), hip);
  const spine = bone("Bip01_Spine", v3(0, 1.04, 0), pelvis);
  const spine1 = bone("Bip01_Spine1", v3(0, 1.16, 0), spine);
  const chest = bone("Bip01_Spine2", v3(0, 1.28, 0), spine1);
  const neck = bone("Bip01_Neck", v3(0, 1.44, 0), chest);
  const head = bone("Bip01_Head", HEAD_BASE.clone(), neck);
  const bigger = (p: THREE.Vector3) => p.clone().sub(HEAD_BASE).multiplyScalar(HEAD_SCALE).add(HEAD_BASE);
  const eyeBones = ([1, -1] as const).map((s) => {
    const b = bone(s === 1 ? "Bip01_LEye" : "Bip01_REye", bigger(v3(s * EYE.x, EYE.y, EYE.z)), head);
    b.scale.setScalar(HEAD_SCALE);
    return b;
  });

  // Arms and hands. The signer's right is -x, seen from the front.
  const armBones = ([-1, 1] as const).map((s) => {
    const p = s === -1 ? "Bip01_R" : "Bip01_L";
    const upper = bone(`${p}_UpperArm`, v3(s * SHOULDER.x, SHOULDER.y, 0), chest);
    const fore = bone(`${p}_Forearm`, v3(s * (SHOULDER.x + UPPER), SHOULDER.y, 0), upper);
    const wristAt = v3(s * (SHOULDER.x + UPPER + FORE), SHOULDER.y, 0);
    const hand = bone(`${p}_Hand`, wristAt, fore);
    const fingers = FINGERS.map((f, n) => {
      const dir = v3(f.dir[0] * -s, f.dir[1], f.dir[2]).normalize();
      let at = wristAt.clone().add(v3(f.base[0] * -s, f.base[1], f.base[2]));
      let parent: THREE.Bone = hand;
      const chain: THREE.Bone[] = [];
      f.len.forEach((len, k) => {
        const b = bone(`${p}_Finger${n}${k === 0 ? "" : k}`, at, parent);
        b.userData.len = len;
        b.userData.dir = dir.clone();
        chain.push(b);
        parent = b;
        at = at.clone().addScaledVector(dir, len);
      });
      return chain;
    });
    return { s, upper, fore, hand, fingers, wristAt };
  });

  root.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(bones);
  const at = (b: THREE.Bone) => bones.indexOf(b);
  /** A skinned part: tied to one bone, or already weighted (null). */
  const add = (g: THREE.BufferGeometry, m: THREE.Material, to: THREE.Bone | null) => {
    if (to === head) g.translate(-HEAD_BASE.x, -HEAD_BASE.y, -HEAD_BASE.z).scale(HEAD_SCALE, HEAD_SCALE, HEAD_SCALE)
      .translate(HEAD_BASE.x, HEAD_BASE.y, HEAD_BASE.z);
    const geo = to ? skin(g, () => [at(to), 1, 0, 0]) : g;
    const mesh = new THREE.SkinnedMesh(geo, m);
    root.add(mesh);
    mesh.bind(skeleton, new THREE.Matrix4());
    return mesh;
  };

  // Body: thin and plain, from the waist up (the frame ends above the hips). The
  // shoulders are part of the torso, rounded over the arm joints, so the sleeves
  // turn inside them instead of sitting on as separate balls.
  const torso = new THREE.LatheGeometry([
    [0.001, 0.62], [0.124, 0.64], [0.122, 0.86], [0.11, 1.02], [0.118, 1.14], [0.142, 1.26],
    [0.168, 1.355], [0.19, 1.395], [0.186, 1.425], [0.15, 1.448], [0.09, 1.462], [0.046, 1.468],
  ].map(([r, y]) => new THREE.Vector2(r, y)), 40);
  torso.scale(1, 1, 0.6);
  add(torso, shirtMat, chest);
  // A ribbed crew neck.
  const collar = new THREE.TorusGeometry(0.047, 0.0065, 10, 36);
  collar.rotateX(Math.PI / 2);
  collar.scale(1, 1, 0.8);
  collar.translate(0, 1.465, 0.002);
  add(collar, mat(look.collar, 0.85), chest);
  add(capsule(v3(0, 1.42, -0.006), v3(0, 1.575, -0.004), 0.039), skinMat, neck);

  for (const arm of armBones) {
    const { s, upper, fore, hand } = arm;
    const [u, f, h] = [at(upper), at(fore), at(hand)];
    // A thin arm that bends smoothly at the elbow and wrist.
    const stations: [number, number][] = [];
    for (let d = 0; d <= UPPER + FORE + 0.004; d += 0.012) {
      const r = d < UPPER ? 0.033 - (0.006 * d) / UPPER : 0.028 - (0.006 * (d - UPPER)) / FORE;
      stations.push([d, r]);
    }
    add(armTube(s, stations, (d) => {
      if (d < UPPER + 0.05) {
        const k = smooth01(UPPER - 0.04, UPPER + 0.04, d);
        return [u, 1 - k, f, k];
      }
      const k = smooth01(UPPER + FORE - 0.02, UPPER + FORE + 0.005, d);
      return [f, 1 - k, h, k];
    }), skinMat, null);
    // A short sleeve that starts inside the shoulder, with a turned-up hem.
    const sleeve = capsule(v3(s * (SHOULDER.x - 0.025), SHOULDER.y, 0), v3(s * (SHOULDER.x + 0.105), SHOULDER.y, 0), 0.04, 16);
    add(sleeve, shirtMat, upper);
    const hem = new THREE.TorusGeometry(0.039, 0.004, 8, 28);
    hem.rotateY(Math.PI / 2);
    hem.translate(s * (SHOULDER.x + 0.112), SHOULDER.y, 0);
    add(hem, mat(look.collar, 0.85), upper);

    // The hand: a soft palm and round-ended fingers.
    const palm = ellipsoid(arm.wristAt.clone().add(v3(s * 0.05, 0, 0)), 0.054, 0.017, 0.045, 24, 14);
    add(palm, skinMat, hand);
    arm.fingers.forEach((chain) => {
      const r = FINGERS[arm.fingers.indexOf(chain)].r;
      chain.forEach((b, k) => {
        const a = b.userData.at as THREE.Vector3;
        const end = a.clone().addScaledVector(b.userData.dir, b.userData.len);
        add(capsule(a, end, r * (1 - k * 0.06), 10), skinMat, b);
        if (k === 2) {
          // A nail on the back of each fingertip (the back of the hand faces up here).
          const nail = ellipsoid(v3(0, 0, 0), b.userData.len * 0.34, r * 0.2, r * 0.6, 12, 8);
          nail.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(v3(1, 0, 0), b.userData.dir));
          const on = a.clone().lerp(end, 0.6).add(v3(0, r * 0.78, 0));
          nail.translate(on.x, on.y, on.z);
          add(nail, nailMat, b);
        }
      });
    });
  }

  // Head.
  const headGeo = ellipsoid(HEAD.at, HEAD.x, HEAD.y, HEAD.z, 40, 28);
  {
    // A narrower jaw and a small chin, for a friendly cartoon face.
    const pos = headGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      const down = Math.max(0, (HEAD.at.y - y) / HEAD.y);
      pos.setX(i, pos.getX(i) * (1 - 0.28 * down * down));
      pos.setZ(i, pos.getZ(i) * (1 - 0.1 * down * down) + 0.012 * down * down * down);
    }
    headGeo.computeVertexNormals();
  }
  add(headGeo, skinMat, head);
  for (const s of [-1, 1]) add(ellipsoid(v3(s * 0.114, 1.664, -0.01), 0.013, 0.027, 0.02), skinMat, head);
  // A slim nose: a bridge and a small rounded tip.
  add(capsule(v3(0, 1.69, headFront(0, 1.69) - 0.004), v3(0, 1.648, headFront(0, 1.648) + 0.006), 0.0085, 10), skinMat, head);
  add(ellipsoid(v3(0, 1.646, headFront(0, 1.646) + 0.004), 0.0125, 0.0105, 0.012), skinMat, head);
  for (const s of [-1, 1]) add(ellipsoid(v3(s * 0.0095, 1.642, headFront(0.01, 1.642) - 0.002), 0.0075, 0.0065, 0.008), skinMat, head);
  addHair(look, (g) => add(g, hairMat, head));

  // Face parts move with the head but aren't part of the body's surface.
  const face = new THREE.Group();
  face.position.copy(HEAD.at).sub(HEAD_BASE).multiplyScalar(HEAD_SCALE);
  face.scale.setScalar(HEAD_SCALE);
  head.add(face);
  const onFace = (o: THREE.Object3D, world: THREE.Vector3) => {
    o.position.copy(world).sub(HEAD.at);
    face.add(o);
    return o;
  };
  /** A face part whose geometry is already placed on the standing character. */
  const inFace = (g: THREE.BufferGeometry, m: THREE.Material) => {
    const mesh = new THREE.Mesh(g, m);
    mesh.position.copy(HEAD.at).negate();
    face.add(mesh);
    return mesh;
  };

  // Eyes: white, a big dark iris and a spark of light, turned by the eye bones.
  eyeBones.forEach((b) => {
    b.add(new THREE.Mesh(new THREE.SphereGeometry(EYE.r, 28, 18), mat("#f7f3ee", 0.25)));
    // Iris and pupil as caps on the eyeball, with a darker ring round the iris.
    const cap = (angle: number, colour: string, lift: number) => {
      const m = new THREE.Mesh(new THREE.SphereGeometry(EYE.r * (1 + lift), 28, 8, 0, Math.PI * 2, 0, angle),
        new THREE.MeshStandardMaterial({ color: colour, roughness: 0.25 }));
      m.rotation.x = Math.PI / 2;
      b.add(m);
    };
    cap(0.66, "#15100d", 0.004);
    cap(0.6, look.iris, 0.008);
    cap(0.27, "#0b0807", 0.012);
    const spark = new THREE.Mesh(new THREE.SphereGeometry(EYE.r * 0.08, 10, 8), new THREE.MeshBasicMaterial({ color: "#ffffff" }));
    spark.position.set(EYE.r * 0.2, EYE.r * 0.24, EYE.r * 0.99);
    b.add(spark);
  });

  // Upper lids: skin-coloured caps that close over the eye.
  const lids = ([1, -1] as const).map((s) => {
    const pivot = onFace(new THREE.Group(), v3(s * EYE.x, EYE.y, EYE.z));
    const lid = new THREE.Mesh(new THREE.SphereGeometry(EYE.r * 1.07, 28, 12, 0, Math.PI * 2, 0, Math.PI / 2), skinMat);
    pivot.add(lid);
    // The lash line along the lid's edge.
    const lash = new THREE.Mesh(new THREE.TorusGeometry(EYE.r * 1.07, 0.0024, 6, 40), mat("#1a1412", 0.5));
    lash.rotation.x = Math.PI / 2;
    pivot.add(lash);
    return pivot;
  });

  if (look.glasses) {
    const frame = mat("#16151a", 0.35);
    const front = EYE.z + EYE.r + 0.011;
    for (const s of [-1, 1]) {
      const rim = new THREE.TorusGeometry(0.036, 0.0028, 8, 48);
      rim.scale(1.08, 0.78, 1);
      rim.translate(s * EYE.x, EYE.y, front);
      inFace(rim, frame);
      inFace(capsule(v3(s * 0.079, EYE.y + 0.006, front - 0.006), v3(s * 0.117, EYE.y, -0.03), 0.0024, 8), frame);
    }
    inFace(capsule(v3(-0.0075, EYE.y + 0.01, front), v3(0.0075, EYE.y + 0.01, front), 0.0026, 8), frame);
  }

  // Brows.
  const browMat = mat(look.hair, 0.8);
  const brows = ([1, -1] as const).map((s) => {
    // Thick at the inner end, tapering to a fine tail, with a gentle arch.
    const curve = new THREE.QuadraticBezierCurve3(v3(-0.026, -0.003, 0.002), v3(-0.002, 0.007, 0.003), v3(0.027, -0.002, -0.006));
    const brow = new THREE.Group();
    for (let i = 0; i <= 14; i++) {
      const t = i / 14;
      const bead = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 6), browMat);
      bead.scale.set(0.0048, 0.0052 - 0.0034 * t * t, 0.0028);
      bead.position.copy(curve.getPoint(t));
      bead.position.x *= s;
      brow.add(bead);
    }
    const x = s * 0.047;
    const y = 1.752;
    onFace(brow, v3(x, y, headFront(x, y) + 0.004));
    brow.userData.home = brow.position.clone();
    return brow;
  });

  // Mouth: a dark shape between an upper and a lower curve, rebuilt as the face moves.
  const mouthAt = v3(0, 1.586, 0);
  const N = 18;
  const mouthGeo = new THREE.BufferGeometry();
  mouthGeo.setAttribute("position", new THREE.Float32BufferAttribute(new Float32Array((N + 1) * 2 * 3), 3));
  const mouthIdx: number[] = [];
  for (let i = 0; i < N; i++) {
    const a = i * 2;
    mouthIdx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
  }
  mouthGeo.setIndex(mouthIdx);
  const mouth = new THREE.Mesh(mouthGeo, new THREE.MeshStandardMaterial({ color: "#5c2a2c", roughness: 0.6, side: THREE.DoubleSide }));
  // A soft lower lip just under the mouth, a little rosier than the skin.
  const lip = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 10),
    new THREE.MeshStandardMaterial({ color: new THREE.Color(look.skin).lerp(new THREE.Color("#c4646a"), 0.32), roughness: 0.45 }));
  face.add(lip);
  mouth.castShadow = false;
  onFace(mouth, HEAD.at.clone());
  const teethGeo = mouthGeo.clone();
  teethGeo.setAttribute("position", new THREE.Float32BufferAttribute(new Float32Array((N + 1) * 2 * 3), 3));
  const teeth = new THREE.Mesh(teethGeo, new THREE.MeshStandardMaterial({ color: "#fbf8f2", roughness: 0.4, side: THREE.DoubleSide }));
  onFace(teeth, HEAD.at.clone());

  const drawMouth = (smile: number, frown: number, open: number, round: number) => {
    const width = 0.04 * (1 + 0.22 * smile - 0.38 * round);
    const corner = 0.013 * smile - 0.011 * frown;
    const mp = mouthGeo.attributes.position as THREE.BufferAttribute;
    const tp = teethGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i <= N; i++) {
      const u = (i / N) * 2 - 1; // -1 left corner, 1 right corner
      const x = u * width;
      const middle = 1 - u * u;
      const bow = corner * u * u - 0.002 * middle * smile; // a smile curves up at the corners
      const gap = 0.0022 + middle * (0.03 * open + 0.016 * round);
      const top = mouthAt.y + bow + middle * 0.004 * open;
      const bottom = top - gap - middle * 0.004 * smile * (1 - open);
      const z = (y: number) => headFront(x, y) + 0.0022 - HEAD.at.z;
      mp.setXYZ(i * 2, x, top - HEAD.at.y, z(top));
      mp.setXYZ(i * 2 + 1, x, bottom - HEAD.at.y, z(bottom));
      // Upper teeth show when the mouth opens.
      const show = Math.min(gap * 0.4, 0.007) * Math.min(1, Math.max(0, (open + smile * 0.5 - 0.15) * 3)) * Math.sqrt(middle);
      const tx = x * 0.8;
      tp.setXYZ(i * 2, tx, top - 0.0008 - HEAD.at.y, z(top) + 0.0004);
      tp.setXYZ(i * 2 + 1, tx, top - 0.0008 - show - HEAD.at.y, z(top) + 0.0004);
    }
    mp.needsUpdate = true;
    tp.needsUpdate = true;
    const lowest = mp.getY(N + 1) + HEAD.at.y; // the middle of the lower edge
    const ly = lowest - 0.0045;
    lip.scale.set(width * 0.55, 0.0042, 0.004);
    lip.position.set(0, ly - HEAD.at.y, headFront(0, ly) - HEAD.at.z - 0.0012);
    mouthGeo.computeVertexNormals();
    mouthGeo.computeBoundingSphere();
    teethGeo.computeBoundingSphere();
  };

  /** Lid angle: open shows the whole iris, closed covers the eye. */
  const OPEN = -0.9;
  const CLOSED = 1.62;
  // The player calls this with the face values (Apple's ARKit names, 0 to 1) and a blink.
  root.userData.kaffFace = (f: Record<string, number>, blink: number) => {
    const g = (name: string) => f[name] ?? 0;
    const pair = (name: string) => (g(`${name}Left`) + g(`${name}Right`)) / 2;
    const smile = Math.min(1, ("mouthSmileLeft" in f ? pair("mouthSmile") : 0.22) * 1.6);
    const frown = Math.min(1, pair("mouthFrown") * 1.8);
    const open = Math.min(1, g("jawOpen") * 2.2);
    const round = Math.min(1, Math.max(g("mouthFunnel"), g("mouthPucker")) * 1.6);
    drawMouth(smile * (1 - frown * 0.7), frown, open, round);

    const close = Math.max(blink, pair("eyeBlink"), pair("eyeSquint") * 0.45);
    for (const lid of lids) lid.rotation.x = OPEN + (CLOSED - OPEN) * Math.min(1, close);

    const inner = g("browInnerUp");
    const down = pair("browDown");
    brows.forEach((brow, i) => {
      const s = i === 0 ? 1 : -1;
      const outer = g(i === 0 ? "browOuterUpLeft" : "browOuterUpRight");
      brow.position.copy(brow.userData.home);
      brow.position.y += 0.014 * inner + 0.012 * outer - 0.009 * down;
      // Raised inner ends look worried or asking; lowered ones look cross or focused.
      brow.rotation.z = -s * (0.42 * inner - 0.5 * down - 0.18 * outer);
    });
  };
  (root.userData.kaffFace as (f: Record<string, number>, b: number) => void)({}, 0);

  // The measurements the player reads (see tools/build_signer.py for the units).
  const player = (p: THREE.Vector3) => p.clone().sub(FACE_CENTRE).divideScalar(FACE_HEIGHT);
  const right = armBones[0];
  const wrist = player(right.wristAt);
  const joints = [right.wristAt.clone()];
  for (const chain of right.fingers) {
    for (const b of chain) joints.push((b.userData.at as THREE.Vector3).clone());
    const last = chain[2];
    joints.push((last.userData.at as THREE.Vector3).clone().addScaledVector(last.userData.dir, last.userData.len));
  }
  root.userData.kaff = JSON.stringify({
    faceCentre: FACE_CENTRE.toArray(),
    faceHeight: FACE_HEIGHT,
    joints: joints.map((j) => player(j).sub(wrist).toArray().map((c) => Math.round(c * 1e4) / 1e4)),
  });
  return root;
}

/** Hair, as caps and shapes over the head. */
function addHair(look: Look, add: (g: THREE.BufferGeometry) => void) {
  /**
   * Hair that hugs the head, swelling by `volume` towards the crown and front
   * (and to one side, `side`), so it grows out of the head instead of sitting on it.
   */
  const cap = (extra: number, reach: number, tilt: number, volume = 0, side = 0) => {
    const g = new THREE.SphereGeometry(1, 48, 24, 0, Math.PI * 2, 0, reach);
    g.rotateX(tilt);
    const pos = g.attributes.position;
    const d = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      d.fromBufferAttribute(pos, i);
      const swell = volume * Math.max(0, d.y) ** 1.5 * (0.7 + 0.3 * d.z) * (1 + side * d.x);
      const k = 1 + swell / HEAD.y;
      pos.setXYZ(i, d.x * (HEAD.x + extra) * k, d.y * (HEAD.y + extra) * k, d.z * (HEAD.z + extra) * k);
    }
    g.translate(HEAD.at.x, HEAD.at.y, HEAD.at.z);
    g.computeVertexNormals();
    return g;
  };
  if (look.hairStyle === "quiff") {
    // Short, swept up at the front and to one side.
    add(cap(0.007, 1.56, -0.76, 0.05, 0.3));
  } else if (look.hairStyle === "bob") {
    add(cap(0.008, 1.55, -0.88, 0.012, -0.3));
    // A rounded bob around the back and sides, down to the jaw, open over the face.
    const open = 0.62;
    const back = new THREE.SphereGeometry(1, 40, 24, Math.PI / 2 + open, Math.PI * 2 - open * 2, 0, 2.05);
    back.scale(HEAD.x + 0.028, HEAD.y + 0.02, HEAD.z + 0.026);
    back.translate(HEAD.at.x, HEAD.at.y - 0.004, HEAD.at.z - 0.012);
    add(back);

  } else {
    add(cap(0.006, 1.45, -0.84));
    // Short curls: small balls over the cap.
    const rand = (n: number) => (Math.sin(n * 12.9898) * 43758.5453) % 1;
    for (let i = 0; i < 70; i++) {
      const a = Math.abs(rand(i + 1)) * Math.PI * 2;
      const b = Math.abs(rand(i + 101)) * 0.95;
      const dir = new THREE.Vector3(Math.sin(b) * Math.cos(a), Math.cos(b), Math.sin(b) * Math.sin(a));
      dir.applyAxisAngle(v3(1, 0, 0), -0.45);
      if (dir.z > 0.45 && dir.y < 0.8) continue; // keep the forehead clear
      const p = v3(dir.x * (HEAD.x + 0.012), dir.y * (HEAD.y + 0.012), dir.z * (HEAD.z + 0.012)).add(HEAD.at);
      add(ellipsoid(p, 0.022, 0.022, 0.022, 10, 8));
    }
  }
}
