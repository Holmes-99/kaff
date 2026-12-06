"""Turn an Avaturn avatar (T2, with ARKit face shapes) into a signer for the website.

Usage, in two passes:
  blender --background --factory-startup --python tools/build_avaturn_signer.py -- \
      <avatar.glb> <out.glb> <work dir> [preview.png]

The first pass renders the face from the front into <work dir>/front.png. Then
  python tools/measure_face.py <work dir> <holistic_landmarker.task>
finds the face there the way the tracker does and writes <work dir>/face.json,
and the second pass (the same command again) builds the signer.

The avatar file was made from photos of a real person and stays out of the
repository. The output keeps what the player needs: the skin, the bones renamed
to the 3ds Max Biped names the player uses, the face shapes the recordings use,
and textures shrunk for the web.
"""
import json
import math
import pathlib
import sys

import bpy
from mathutils import Euler, Vector

args = sys.argv[sys.argv.index("--") + 1:]
AVATAR, OUT, WORK = pathlib.Path(args[0]), pathlib.Path(args[1]), pathlib.Path(args[2])
PREVIEW = args[3] if len(args) > 3 else None
WORK.mkdir(parents=True, exist_ok=True)

# The 16 expressions the tracker records (ARKit names, as Avaturn's T2 avatars use).
FACE = [
    "browDownLeft", "browDownRight", "browInnerUp", "browOuterUpLeft", "browOuterUpRight",
    "eyeBlinkLeft", "eyeBlinkRight", "eyeSquintLeft", "eyeSquintRight", "jawOpen",
    "mouthFunnel", "mouthPucker", "mouthSmileLeft", "mouthSmileRight",
    "mouthFrownLeft", "mouthFrownRight",
]

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(AVATAR))
rig = next(o for o in bpy.data.objects if o.type == "ARMATURE")
body = bpy.data.objects.get("Body_Mesh") or next(o for o in bpy.data.objects if o.type == "MESH")

# ---------------------------------------------------------------- bones
# Avaturn uses Mixamo names; the player looks for Biped ones.
NAMES = {"Spine2": "Bip01 Spine2", "Neck": "Bip01 Neck", "Head": "Bip01 Head"}
for side, s in (("Right", "R"), ("Left", "L")):
    NAMES |= {f"{side}Arm": f"Bip01 {s} UpperArm", f"{side}ForeArm": f"Bip01 {s} Forearm", f"{side}Hand": f"Bip01 {s} Hand"}
    for f, finger in enumerate(["Thumb", "Index", "Middle", "Ring", "Pinky"]):
        for k, end in enumerate(["", "1", "2"]):
            NAMES[f"{side}Hand{finger}{k + 1}"] = f"Bip01 {s} Finger{f}{end}"
for bone in rig.data.bones:
    if bone.name in NAMES:
        bone.name = NAMES[bone.name]  # vertex groups follow
missing = set(NAMES.values()) - set(rig.data.bones.keys())
if missing:
    raise SystemExit(f"The avatar has no bones for {sorted(missing)}")


def bone_head(name):
    return rig.matrix_world @ rig.data.bones[name].head_local


# ---------------------------------------------------------------- pass 1: front view
head = bone_head("Bip01 Head")
face_json = WORK / "face.json"
if not face_json.exists():
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE"
    scene.render.resolution_x = scene.render.resolution_y = 1000
    world = bpy.data.worlds.new("plain")
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs["Color"].default_value = (0.8, 0.8, 0.8, 1)
    world.node_tree.nodes["Background"].inputs["Strength"].default_value = 1.2
    scene.world = world
    cam_data = bpy.data.cameras.new("front")
    cam_data.type = "ORTHO"
    cam_data.ortho_scale = 0.4
    cam = bpy.data.objects.new("front", cam_data)
    scene.collection.objects.link(cam)
    cam.location = head + Vector((0, -1.5, 0.08))
    cam.rotation_euler = Euler((math.radians(90), 0, 0))
    scene.camera = cam
    scene.render.filepath = str(WORK / "front.png")
    bpy.ops.render.render(write_still=True)
    # Picture (0..1 from the top left) -> Blender metres on the face's plane.
    (WORK / "camera.json").write_text(json.dumps({"x": cam.location.x, "z": cam.location.z, "size": 0.4}))
    print("Rendered the front view. Run tools/measure_face.py, then this again.")
    sys.exit(0)

# ---------------------------------------------------------------- face shapes
for obj in [o for o in bpy.data.objects if o.type == "MESH" and o.data.shape_keys]:
    for key in list(obj.data.shape_keys.key_blocks)[1:]:
        if key.name not in FACE:
            obj.shape_key_remove(key)
    if len(obj.data.shape_keys.key_blocks) == 1:
        obj.shape_key_clear()
head_mesh = bpy.data.objects.get("Head_Mesh")
if not head_mesh or not head_mesh.data.shape_keys or set(FACE) - set(head_mesh.data.shape_keys.key_blocks.keys()):
    raise SystemExit("The avatar has no ARKit face shapes. Make it as a T2 avatar.")

# ---------------------------------------------------------------- textures
for image in bpy.data.images:
    w, h = image.size
    if max(w, h) > 1024:
        k = 1024 / max(w, h)
        image.scale(round(w * k), round(h * k))
        if image.packed_file:
            image.pack()

# ---------------------------------------------------------------- measurements
# The player works in face heights around the face centre, as the tracker
# records them: the centre is the mean of the forehead (MediaPipe landmark 10),
# chin and both cheeks; the height is forehead to chin.
seen = json.loads(face_json.read_text())
FACE_HEIGHT = math.dist(seen["forehead"], seen["chin"])
cx = sum(p[0] for p in seen.values()) / 4
cz = sum(p[1] for p in seen.values()) / 4
FACE_CENTRE = Vector((cx, head.y, cz))  # depth: the middle of the head


def player(p):
    """Blender metres -> player units (x right, y up, z towards the viewer)."""
    d = (p - FACE_CENTRE) / FACE_HEIGHT
    return [round(d.x, 4), round(d.z, 4), round(-d.y, 4)]


def fingertip(last, before):
    """The end of a finger: its furthest vertex along the last bone."""
    tip, back = bone_head(last), bone_head(before)
    direction = (tip - back).normalized()
    group = body.vertex_groups[last].index
    reach = 0.0
    for v in body.data.vertices:
        if any(g.group == group and g.weight > 0.5 for g in v.groups):
            reach = max(reach, ((body.matrix_world @ v.co) - tip).dot(direction))
    return tip + direction * reach


# MediaPipe's 21 hand joints, for the right hand at rest.
joints = [bone_head("Bip01 R Hand")]
for f in range(5):
    names = [f"Bip01 R Finger{f}", f"Bip01 R Finger{f}1", f"Bip01 R Finger{f}2"]
    joints += [bone_head(n) for n in names] + [fingertip(names[2], names[1])]
wrist = player(joints[0])
rest = {
    "note": "Right hand at rest, from tools/build_avaturn_signer.py. The left hand uses the same joints with x negated.",
    "faceCentre": [FACE_CENTRE.x, FACE_CENTRE.z, -FACE_CENTRE.y],
    "faceHeight": FACE_HEIGHT,
    "joints": [[round(c - w, 4) for c, w in zip(player(j), wrist)] for j in joints],
}
print(f"Face height {FACE_HEIGHT:.4f} m, centre {tuple(round(c, 4) for c in FACE_CENTRE)}")

# ---------------------------------------------------------------- export
rig["kaff"] = json.dumps(rest)
OUT.parent.mkdir(parents=True, exist_ok=True)
bpy.ops.export_scene.gltf(
    filepath=str(OUT),
    export_format="GLB",
    export_image_format="AUTO",
    export_jpeg_quality=82,
    export_morph_normal=False,
    export_animations=False,
    export_apply=False,
    export_yup=True,
    export_extras=True,
)
print(f"Wrote {OUT} ({OUT.stat().st_size / 1e6:.1f} MB)")

# ---------------------------------------------------------------- preview
if PREVIEW:
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE"
    scene.render.resolution_x, scene.render.resolution_y = 900, 1100
    world = bpy.data.worlds.new("stage")
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs["Color"].default_value = (0.042, 0.38, 0.31, 1)
    world.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.6
    scene.world = world
    cam_data = bpy.data.cameras.new("cam")
    cam_data.lens = 70
    cam = bpy.data.objects.new("cam", cam_data)
    scene.collection.objects.link(cam)
    cam.location = head + Vector((0, -2.1, -0.22))
    cam.rotation_euler = Euler((math.radians(90), 0, 0))
    scene.camera = cam
    for name, energy, loc in (("key", 260, (-1.2, -1.6, 0.6)), ("fill", 90, (1.4, -1.2, 0.1)), ("rim", 200, (0.8, 1.4, 0.7))):
        data = bpy.data.lights.new(name, "AREA")
        data.energy, data.size = energy, 1.2
        obj = bpy.data.objects.new(name, data)
        obj.location = head + Vector(loc)
        obj.rotation_euler = (head + Vector((0, 0, -0.2)) - obj.location).to_track_quat("-Z", "Y").to_euler()
        scene.collection.objects.link(obj)
    scene.render.filepath = PREVIEW
    bpy.ops.render.render(write_still=True)
    print(f"Preview {PREVIEW}")
