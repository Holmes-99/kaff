"""Turn a Microsoft Rocketbox avatar into the signer for the website.

Usage:
  blender --background --factory-startup --python tools/build_signer.py -- \
      <avatar_dir> <out.glb> [preview.png] [hand-rest.json]

Pass "-" for no preview. hand-rest.json is only written when it is given.

<avatar_dir> is one Rocketbox avatar folder holding Export/<name>_facial.fbx or
<name>_facial.fbx, and web/ from tools/shrink_textures.py. Rocketbox is MIT licensed:
https://github.com/microsoft/Microsoft-Rocketbox

The avatar files stay out of this repository. The output keeps only what the
player needs: the skin, the arm, hand and head bones, the face shapes the
recordings use, and textures shrunk for the web.
"""
import json
import math
import pathlib
import sys

import bpy
from mathutils import Euler, Matrix, Vector

args = sys.argv[sys.argv.index("--") + 1:]
AVATAR = pathlib.Path(args[0])
OUT = pathlib.Path(args[1])
PREVIEW = args[2] if len(args) > 2 and args[2] != "-" else None

# The 16 expressions the tracker records (MediaPipe uses Apple's ARKit names).
FACE = [
    "browDownLeft", "browDownRight", "browInnerUp", "browOuterUpLeft", "browOuterUpRight",
    "eyeBlinkLeft", "eyeBlinkRight", "eyeSquintLeft", "eyeSquintRight", "jawOpen",
    "mouthFunnel", "mouthPucker", "mouthSmileLeft", "mouthSmileRight",
    "mouthFrownLeft", "mouthFrownRight",
]

bpy.ops.object.select_all(action="SELECT")
bpy.ops.object.delete()

fbx = next(AVATAR.rglob("*_facial.fbx"))
bpy.ops.import_scene.fbx(filepath=str(fbx))
rig = next(o for o in bpy.data.objects if o.type == "ARMATURE")
body = next(o for o in bpy.data.objects if o.type == "MESH")
body.name = "signer"

# ---------------------------------------------------------------- face shapes
# Rocketbox names them like "AK_09_EyeBlinkLeft". Keep the recorded ones under
# their ARKit names and drop the rest.
keys = body.data.shape_keys.key_blocks
wanted = {name.lower(): name for name in FACE}
for key in list(keys)[1:]:
    parts = key.name.split("_", 2)
    arkit = wanted.get(parts[2].lower()) if parts[0] == "AK" and len(parts) == 3 else None
    if arkit:
        key.name = arkit
    else:
        body.shape_key_remove(key)
missing = set(FACE) - set(keys.keys())
if missing:
    raise SystemExit(f"The avatar has no face shapes for {sorted(missing)}")

# ---------------------------------------------------------------- materials

def texture(name, colour=True):
    # Blender 5.2 can't read Rocketbox's TGA files, so tools/shrink_textures.py
    # first saves 1024 px JPG/PNG copies in <avatar_dir>/web.
    alpha = name == "opacity_color"
    image = bpy.data.images.load(str(AVATAR / "web" / f"{name}.{'png' if alpha else 'jpg'}"))
    image.colorspace_settings.name = "sRGB" if colour else "Non-Color"
    return image


def principled(mat):
    mat.use_nodes = True
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    nodes.clear()
    out = nodes.new("ShaderNodeOutputMaterial")
    bsdf = nodes.new("ShaderNodeBsdfPrincipled")
    links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return nodes, links, bsdf


for mat in body.data.materials:
    nodes, links, bsdf = principled(mat)
    part = mat.name.split("_")[-1]  # body, head or opacity
    colour = nodes.new("ShaderNodeTexImage")
    colour.image = texture(f"{part}_color")
    links.new(colour.outputs["Color"], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = 0.62
    if part == "opacity":
        # Eyelashes and hair edges: cut out, not blended, so sorting never flickers.
        # A Round node is how the glTF exporter recognises an alpha cutout (MASK).
        cut = nodes.new("ShaderNodeMath")
        cut.operation = "ROUND"
        links.new(colour.outputs["Alpha"], cut.inputs[0])
        links.new(cut.outputs[0], bsdf.inputs["Alpha"])
        mat.surface_render_method = "DITHERED"
        continue
    normal = nodes.new("ShaderNodeTexImage")
    normal.image = texture(f"{part}_normal", colour=False)
    map_ = nodes.new("ShaderNodeNormalMap")
    links.new(normal.outputs["Color"], map_.inputs["Color"])
    links.new(map_.outputs["Normal"], bsdf.inputs["Normal"])
    if part == "head":
        bsdf.inputs["Subsurface Weight"].default_value = 0.08

# ---------------------------------------------------------------- measurements
# The player works in face heights around the face centre, the same units the
# tracker records (tools/extract_motion.py). These were measured on
# Female_Adult_01: the chin from the mesh profile, the forehead point (MediaPipe
# landmark 10) a third of a face above the brow bone, and the face's sides at
# cheek height. The Rocketbox women share her skeleton and face size. Others
# are placed from their nose tip the same way, scaled to their head.
FACES = {
    "female": (Vector((0.0, -0.01, 1.597)), 0.177),  # Blender axes, metres
    "Male_Adult_04": (Vector((0.0, -0.0794, 1.6716)), 0.195),
}
FACE_CENTRE, FACE_HEIGHT = FACES.get(AVATAR.name, FACES["female"])
if AVATAR.name.startswith("Male") and AVATAR.name not in FACES:
    raise SystemExit(f"Measure {AVATAR.name}'s face and add it to FACES first")


def player(p):
    """Blender metres -> player units (x right, y up, z towards the viewer)."""
    d = (p - FACE_CENTRE) / FACE_HEIGHT
    return [round(d.x, 4), round(d.z, 4), round(-d.y, 4)]


def bone_head(name):
    return rig.matrix_world @ rig.data.bones[name].head_local


def fingertip(last, before):
    """The end of a finger: its furthest vertex along the last bone."""
    head, back = bone_head(last), bone_head(before)
    direction = (head - back).normalized()
    group = body.vertex_groups[last].index
    reach = 0.0
    for v in body.data.vertices:
        if any(g.group == group and g.weight > 0.5 for g in v.groups):
            reach = max(reach, ((body.matrix_world @ v.co) - head).dot(direction))
    return head + direction * reach


# MediaPipe's 21 hand joints, for the right hand at rest. handPose.ts mirrors
# them for the left hand.
joints = [bone_head("Bip01 R Hand")]
for f in range(5):
    names = [f"Bip01 R Finger{f}", f"Bip01 R Finger{f}1", f"Bip01 R Finger{f}2"]
    joints += [bone_head(n) for n in names] + [fingertip(names[2], names[1])]
wrist = player(joints[0])
rest = {
    "note": "Right hand at rest, from tools/build_signer.py. The left hand uses the same joints with x negated.",
    "faceCentre": [FACE_CENTRE.x, FACE_CENTRE.z, -FACE_CENTRE.y],
    "faceHeight": FACE_HEIGHT,
    "joints": [[round(c - w, 4) for c, w in zip(player(j), wrist)] for j in joints],
}

# ---------------------------------------------------------------- export
# The measurements travel inside the model, so the player can switch signers.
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
if len(args) > 3:
    REST = pathlib.Path(args[3])
    REST.write_text(json.dumps(rest, indent=1))
    print(f"Wrote {REST}")

# ---------------------------------------------------------------- preview
if PREVIEW:
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE"
    scene.render.resolution_x, scene.render.resolution_y = 900, 1100
    scene.render.film_transparent = False
    world = bpy.data.worlds.new("stage")
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs["Color"].default_value = (0.042, 0.38, 0.31, 1)  # site turquoise
    world.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.6
    scene.world = world

    head = rig.matrix_world @ rig.pose.bones["Bip01 Head"].head
    cam_data = bpy.data.cameras.new("cam")
    cam_data.lens = 70
    cam = bpy.data.objects.new("cam", cam_data)
    scene.collection.objects.link(cam)
    cam.location = head + Vector((0, -2.1, -0.22))
    cam.rotation_euler = Euler((math.radians(90), 0, 0))
    scene.camera = cam

    def light(kind, energy, loc, colour):
        data = bpy.data.lights.new(kind, "AREA")
        data.energy, data.size, data.color = energy, 1.2, colour
        obj = bpy.data.objects.new(kind, data)
        obj.location = head + Vector(loc)
        obj.rotation_euler = (head + Vector((0, 0, -0.2)) - obj.location).to_track_quat("-Z", "Y").to_euler()
        scene.collection.objects.link(obj)

    light("key", 260, (-1.2, -1.6, 0.6), (1, 0.95, 0.9))
    light("fill", 90, (1.4, -1.2, 0.1), (0.85, 0.92, 1))
    light("rim", 200, (0.8, 1.4, 0.7), (0.75, 0.95, 1))
    scene.render.filepath = PREVIEW
    bpy.ops.render.render(write_still=True)
    print(f"Preview {PREVIEW}")
