import * as THREE from "three";

/**
 * Restyle a signer so the hands are the star: a thinner body and arms that
 * never hide them, slightly bigger hands, and one plain outfit that the skin
 * stands out against. Runs once on the loaded model, before it is measured.
 */

/** How thick the arms stay, as a share of their radius. */
const ARM = 0.68;
/** How thick the waist and chest stay. The chest stays fuller so the shoulders still meet the arms. */
const WAIST = 0.82;
const CHEST = 0.92;
/** How much bigger the hands get. */
const HAND = 1.14;
/** The outfit: one deep indigo, darker than the skin and the turquoise stage. */
const OUTFIT = new THREE.Color("#2b3278");

// three.js writes the bones' spaces as underscores (Bip01_L_Hand), so names match either.
export function restyle(model: THREE.Object3D) {
  const meshes: THREE.SkinnedMesh[] = [];
  model.traverse((o) => { if ((o as THREE.SkinnedMesh).isSkinnedMesh) meshes.push(o as THREE.SkinnedMesh); });
  for (const mesh of meshes) slim(mesh);
  model.traverse((o) => { if ((o as THREE.Bone).isBone && /[ _](L|R)[ _]Hand$/.test(o.name)) o.scale.multiplyScalar(HAND); });
  const done = new Set<THREE.Material>();
  for (const mesh of meshes) {
    for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      if (done.has(m)) continue;
      done.add(m);
      plainClothes(m as THREE.MeshStandardMaterial);
    }
  }
}

interface Squeeze {
  /** Bone indices and how much each squeezes (1 - kept share). */
  bones: Map<number, number>;
  a: THREE.Vector3;
  b: THREE.Vector3;
}

/** Pull the skin of the arms and torso in towards their bones, in the pose the model was made in. */
function slim(mesh: THREE.SkinnedMesh) {
  const { bones, boneInverses } = mesh.skeleton;
  // Each joint where the mesh was bound to it.
  const at = boneInverses.map((m) => new THREE.Vector3().setFromMatrixPosition(m.clone().invert()));
  const find = (re: RegExp) => bones.findIndex((b) => re.test(b.name));
  const all = (re: RegExp) => bones.flatMap((b, i) => (re.test(b.name) ? [i] : []));

  const squeezes: Squeeze[] = [];
  for (const s of ["L", "R"]) {
    const upper = find(new RegExp(`[ _]${s}[ _]UpperArm$`));
    const fore = find(new RegExp(`[ _]${s}[ _]Forearm$`));
    const hand = find(new RegExp(`[ _]${s}[ _]Hand$`));
    if (upper < 0 || fore < 0 || hand < 0) continue;
    const twistUp = all(new RegExp(`[ _]${s}[ _]UpArmTwist`));
    const twistFore = all(new RegExp(`[ _]${s}[ _]ForeTwist`));
    squeezes.push({ bones: new Map([upper, ...twistUp].map((i) => [i, 1 - ARM])), a: at[upper], b: at[fore] });
    squeezes.push({ bones: new Map([fore, ...twistFore].map((i) => [i, 1 - ARM])), a: at[fore], b: at[hand] });
  }
  const spine = all(/Spine\d?$/);
  const neck = find(/Neck$/);
  const pelvis = find(/Pelvis$/);
  const bottom = pelvis >= 0 ? pelvis : spine[0];
  if (spine.length > 0 && neck >= 0 && bottom !== undefined) {
    const top = Math.max(...spine.map((i) => at[i].distanceTo(at[bottom])));
    squeezes.push({
      // The highest spine bone is the chest.
      bones: new Map(spine.map((i) => [i, at[i].distanceTo(at[bottom]) >= top - 1e-6 ? 1 - CHEST : 1 - WAIST])),
      a: at[bottom], b: at[neck],
    });
  }
  if (squeezes.length === 0) return;

  const geo = mesh.geometry;
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const skinIndex = geo.attributes.skinIndex as THREE.BufferAttribute;
  const skinWeight = geo.attributes.skinWeight as THREE.BufferAttribute;
  // Not bindMatrixInverse: three.js resets that from the mesh's world matrix, which some rigs scale.
  const unbind = mesh.bindMatrix.clone().invert();
  const p = new THREE.Vector3();
  const c = new THREE.Vector3();
  const seg = new THREE.Line3();
  const index = new THREE.Vector4();
  const weight = new THREE.Vector4();
  for (let v = 0; v < pos.count; v++) {
    index.fromBufferAttribute(skinIndex, v);
    weight.fromBufferAttribute(skinWeight, v);
    p.fromBufferAttribute(pos, v).applyMatrix4(mesh.bindMatrix);
    let moved = false;
    for (const sq of squeezes) {
      let k = 0;
      for (let j = 0; j < 4; j++) {
        const w = weight.getComponent(j);
        const bone = index.getComponent(j);
        if (w > 0 && sq.bones.has(bone)) k += w * sq.bones.get(bone)!;
      }
      if (k <= 0) continue;
      seg.set(sq.a, sq.b).closestPointToPoint(p, true, c);
      p.sub(c).multiplyScalar(1 - Math.min(k, 0.5)).add(c);
      moved = true;
    }
    if (!moved) continue;
    p.applyMatrix4(unbind);
    pos.setXYZ(v, p.x, p.y, p.z);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  geo.computeBoundingBox();
}

/** Skin: warm, fairly light, not too grey and not too vivid. A pink shirt sits outside this hue band. */
function isSkin(r: number, g: number, b: number) {
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  if (max < 90 || max === min) return false;
  const s = (max - min) / max;
  if (s < 0.12 || s > 0.68 || max !== r) return false;
  const h = (60 * (g - b)) / (max - min);
  return h >= 4 && h <= 48;
}

/**
 * Repaint the clothes in one plain colour, keeping their folds as soft shading.
 * Rocketbox bodies hold skin and clothes in one picture, so only non-skin is
 * repainted there; Avaturn clothes and shoes are their own pictures.
 */
function plainClothes(m: THREE.MeshStandardMaterial) {
  const whole = /look|shoes/i.test(m.name);
  const mixed = /_body$/i.test(m.name);
  if (!m.map || (!whole && !mixed)) return;
  const img = m.map.image as CanvasImageSource & { width: number; height: number };
  if (!img?.width) return;
  const canvas = document.createElement("canvas");
  canvas.width = img.width;
  canvas.height = img.height;
  const g = canvas.getContext("2d", { willReadFrequently: true });
  if (!g) return;
  g.drawImage(img, 0, 0);
  const data = g.getImageData(0, 0, canvas.width, canvas.height);
  const px = data.data;
  const [R, G, B] = [OUTFIT.r * 255, OUTFIT.g * 255, OUTFIT.b * 255];
  for (let i = 0; i < px.length; i += 4) {
    const r = px[i], gr = px[i + 1], b = px[i + 2];
    if (mixed && isSkin(r, gr, b)) continue;
    const light = (0.299 * r + 0.587 * gr + 0.114 * b) / 255;
    const shade = 0.88 + 0.28 * (light - 0.5);
    px[i] = R * shade;
    px[i + 1] = G * shade;
    px[i + 2] = B * shade;
  }
  g.putImageData(data, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.flipY = m.map.flipY;
  tex.colorSpace = m.map.colorSpace;
  tex.wrapS = m.map.wrapS;
  tex.wrapT = m.map.wrapT;
  tex.anisotropy = m.map.anisotropy;
  m.map.dispose();
  m.map = tex;
  // Matte cloth, like the plain cartoon look.
  m.roughness = Math.max(m.roughness ?? 1, 0.85);
  m.metalness = 0;
  m.needsUpdate = true;
}
