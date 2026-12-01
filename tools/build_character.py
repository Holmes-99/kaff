"""Build the signing character in Blender and export it for the website.

Usage:
  blender --background --factory-startup --python tools/build_character.py -- <project_dir> [preview.png]

Writes:
  public/character.glb            hands (rigged), head, hair and torso
  src/player/hand-rest.json       resting joint positions, used to pose the hands
  art/character.blend             editable source

Everything is written in the player's axes (x = viewer's right, y = up,
z = towards the viewer) and converted to Blender's axes by `B`.
One unit is the face height, forehead to chin. The face centre is the origin.
"""
import json
import math
import pathlib
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector

args = sys.argv[sys.argv.index("--") + 1:]
PROJECT = pathlib.Path(args[0])
PREVIEW = args[1] if len(args) > 1 else None


def B(p):
    return Vector((p[0], -p[2], p[1]))


bpy.ops.object.select_all(action="SELECT")
bpy.ops.object.delete()


# ---------------------------------------------------------------- materials

def material(name, hex_colour, roughness=0.7):
    def linear(c):
        c /= 255
        return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
    rgb = [linear(int(hex_colour[i:i + 2], 16)) for i in (1, 3, 5)]
    m = bpy.data.materials.new(name)
    if not m.node_tree:
        m.use_nodes = True
    node = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    node.inputs["Base Color"].default_value = (*rgb, 1)
    node.inputs["Roughness"].default_value = roughness
    return m


SKIN = material("skin", "#B97850", 0.62)
PALM = material("palm", "#DDA27C", 0.66)
NAIL = material("nail", "#F2C6AC", 0.35)
HAIR = material("hair", "#1E1A2B", 0.5)
TOP = material("top", "#25306B", 0.9)


# ---------------------------------------------------------------- shape tools

def ellipsoid(bm, centre, radii, rot=None, segments=32):
    m = Matrix.Translation(B(centre))
    if rot:
        m = m @ rot
    # radii are (x, y, z) in player axes -> (x, z, y) in Blender axes
    m = m @ Matrix.Diagonal((radii[0], radii[2], radii[1], 1))
    bmesh.ops.create_uvsphere(bm, u_segments=segments, v_segments=segments // 2,
                              radius=1, matrix=m)


def limb(bm, a, b, ra, rb, flat=1.0, steps=14):
    """A rounded, tapered limb. `flat` squashes its depth (z)."""
    for i in range(steps + 1):
        t = i / steps
        c = [a[k] + (b[k] - a[k]) * t for k in range(3)]
        r = ra + (rb - ra) * t
        ellipsoid(bm, c, (r, r, r * flat), segments=20)


def merged(name, build, voxel, smooth, mat, faces=None):
    """Join overlapping shapes into one smooth, watertight mesh."""
    bm = bmesh.new()
    build(bm)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    mod = obj.modifiers.new("Remesh", "REMESH")
    mod.mode, mod.voxel_size, mod.adaptivity = "VOXEL", voxel, 0
    mod.use_smooth_shade = True
    sm = obj.modifiers.new("Smooth", "SMOOTH")
    sm.factor, sm.iterations = 0.5, smooth
    if faces:
        dec = obj.modifiers.new("Decimate", "DECIMATE")
        dec.ratio = faces
    for m in list(obj.modifiers):
        bpy.ops.object.modifier_apply(modifier=m.name)
    obj.data.materials.clear()
    obj.data.materials.append(mat)
    for p in obj.data.polygons:
        p.use_smooth = True
    return obj


# ---------------------------------------------------------------- hands
# The character's right hand, palm towards the viewer, fingers up. Its thumb
# is on the viewer's right (+x). Indices follow MediaPipe's 21 hand joints.

def chain(start, angle_deg, lengths, z=0.0, dz=0.0):
    a = math.radians(angle_deg)
    pts, p = [list(start)], list(start)
    for length in lengths:
        p = [p[0] + math.sin(a) * length, p[1] + math.cos(a) * length, p[2] + dz]
        pts.append(p)
    return pts


REST = [[0.0, 0.0, 0.0]]
REST += [[0.105, 0.115, 0.03], [0.205, 0.235, 0.055], [0.315, 0.365, 0.07], [0.395, 0.475, 0.075]]
REST += chain((0.145, 0.500, 0.0), 8, (0.205, 0.130, 0.110))
REST += chain((0.042, 0.515, 0.0), 1, (0.230, 0.148, 0.118))
REST += chain((-0.062, 0.490, 0.0), -6, (0.212, 0.138, 0.116))
REST += chain((-0.155, 0.435, 0.0), -15, (0.158, 0.100, 0.100))

FINGERS = {"thumb": (1, 2, 3, 4), "index": (5, 6, 7, 8), "middle": (9, 10, 11, 12),
           "ring": (13, 14, 15, 16), "pinky": (17, 18, 19, 20)}
RADII = {"thumb": (0.078, 0.064, 0.058, 0.044), "index": (0.058, 0.052, 0.046, 0.037),
         "middle": (0.059, 0.053, 0.047, 0.038), "ring": (0.056, 0.050, 0.044, 0.036),
         "pinky": (0.050, 0.043, 0.038, 0.031)}


def make_hand(prefix, sx):
    J = [(p[0] * sx, p[1], p[2]) for p in REST]

    def build(bm):
        for finger, ids in FINGERS.items():
            for k in range(3):
                limb(bm, J[ids[k]], J[ids[k + 1]], RADII[finger][k], RADII[finger][k + 1], 0.94)
        # Palm: wide and flat, with soft pads below the thumb and little finger.
        for k, r in ((5, 0.066), (9, 0.068), (13, 0.066), (17, 0.060)):
            base = (J[k][0] * 0.42, 0.06, 0)
            limb(bm, base, J[k], 0.080, r, 0.86)
        limb(bm, J[5], J[17], 0.056, 0.050, 0.86)
        limb(bm, (0.02 * sx, 0.05, 0.01), J[2], 0.085, 0.068, 0.9)
        ellipsoid(bm, (0.085 * sx, 0.19, 0.035), (0.085, 0.14, 0.062))
        ellipsoid(bm, (-0.085 * sx, 0.20, 0.022), (0.062, 0.16, 0.056))
        # Wrist, which disappears into the sleeve.
        limb(bm, (0, -0.20, 0), (0, 0.06, 0), 0.094, 0.094, 0.80)

    hand = merged(f"{prefix}_hand", build, voxel=0.0085, smooth=5, mat=SKIN, faces=0.42)
    hand.data.materials.append(PALM)
    for p in hand.data.polygons:
        n = p.normal  # Blender -y is the player's +z, the palm side
        if -n.y > 0.35 and p.center.z > 0.0:
            p.material_index = 1

    arm_data = bpy.data.armatures.new(f"{prefix}_rig")
    rig = bpy.data.objects.new(f"{prefix}_rig", arm_data)
    bpy.context.collection.objects.link(rig)
    bpy.ops.object.select_all(action="DESELECT")
    rig.select_set(True)
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.mode_set(mode="EDIT")
    palm_dir = B((0, 0, 1))
    root = arm_data.edit_bones.new(f"{prefix}_wrist")
    root.head, root.tail = B((0, -0.02, 0)), B((0, 0.36, 0))
    root.align_roll(palm_dir)
    for finger, ids in FINGERS.items():
        parent = root
        for k in range(3):
            bone = arm_data.edit_bones.new(f"{prefix}_{finger}_{k}")
            bone.head, bone.tail = B(J[ids[k]]), B(J[ids[k + 1]])
            bone.align_roll(palm_dir)
            bone.parent = parent
            parent = bone
    bpy.ops.object.mode_set(mode="OBJECT")

    bpy.ops.object.select_all(action="DESELECT")
    hand.select_set(True)
    rig.select_set(True)
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.parent_set(type="ARMATURE_AUTO")
    loose = [v.index for v in hand.data.vertices if sum(g.weight for g in v.groups) < 0.01]
    print(f"CHECK {prefix} hand: {len(hand.data.polygons)} faces, unweighted vertices: {len(loose)}")

    # Fingernails sit on the back of each fingertip and move with its last bone.
    for finger, ids in FINGERS.items():
        a, b = Vector(J[ids[2]]), Vector(J[ids[3]])
        c = a.lerp(b, 0.80)
        r = RADII[finger][3]
        d = (b - a).normalized()
        bm = bmesh.new()
        tilt = Matrix.Rotation(math.atan2(d.x, d.y), 4, "Y")
        ellipsoid(bm, (c.x, c.y, c.z - r * 0.80), (r * 0.66, r * 0.92, r * 0.30), tilt, 16)
        mesh = bpy.data.meshes.new(f"{prefix}_nail_{finger}")
        bm.to_mesh(mesh)
        bm.free()
        for p in mesh.polygons:
            p.use_smooth = True
        mesh.materials.append(NAIL)
        nail = bpy.data.objects.new(mesh.name, mesh)
        bpy.context.collection.objects.link(nail)
        group = nail.vertex_groups.new(name=f"{prefix}_{finger}_2")
        group.add(range(len(mesh.vertices)), 1.0, "REPLACE")
        nail.parent = rig
        nail.modifiers.new("Armature", "ARMATURE").object = rig
    return rig


rigs = {"R": make_hand("R", 1), "L": make_hand("L", -1)}


# ---------------------------------------------------------------- head, hair, body
# Eyes, brows and mouth are added by the player so recorded expressions can move them.

def build_head(bm):
    ellipsoid(bm, (0, 0.13, -0.10), (0.435, 0.56, 0.50), segments=48)   # skull
    ellipsoid(bm, (0, -0.15, 0.015), (0.350, 0.365, 0.345), segments=48)  # jaw
    for s in (-1, 1):
        ellipsoid(bm, (0.185 * s, -0.13, 0.17), (0.155, 0.16, 0.14))     # cheeks
        ellipsoid(bm, (0.432 * s, 0.01, -0.06), (0.055, 0.115, 0.075))   # ears
    limb(bm, (0, 0.07, 0.385), (0, -0.075, 0.425), 0.034, 0.056, 1.0, 8)  # nose


def build_neck(bm):
    limb(bm, (0, -0.28, -0.12), (0, -0.92, -0.14), 0.205, 0.235)


def build_hair(bm):
    # A soft bob with an off-centre parting. It stays clear of the cheeks and
    # forehead, where hands often touch during signs.
    ellipsoid(bm, (0, 0.215, -0.190), (0.505, 0.575, 0.510), segments=48)
    ellipsoid(bm, (0, -0.16, -0.370), (0.500, 0.500, 0.300), segments=48)
    for s in (-1, 1):
        ellipsoid(bm, (0.415 * s, -0.10, -0.235), (0.125, 0.440, 0.215))
    # Two swept sections meet at the parting.
    ellipsoid(bm, (-0.170, 0.520, 0.035), (0.330, 0.200, 0.270),
              Matrix.Rotation(math.radians(-24), 4, "Y"))
    ellipsoid(bm, (0.270, 0.500, 0.020), (0.225, 0.195, 0.255),
              Matrix.Rotation(math.radians(38), 4, "Y"))


def build_torso(bm):
    for s in (-1, 1):
        limb(bm, (0.08 * s, -0.83, -0.15), (0.60 * s, -1.02, -0.15), 0.175, 0.185)
        limb(bm, (0.36 * s, -1.10, -0.15), (0.30 * s, -2.45, -0.14), 0.315, 0.335, 0.92)
    ellipsoid(bm, (0, -1.45, -0.14), (0.610, 0.640, 0.330), segments=48)
    ellipsoid(bm, (0, -0.96, -0.13), (0.380, 0.260, 0.290), segments=48)  # base of the neck
    limb(bm, (0, -1.30, -0.14), (0, -2.45, -0.14), 0.400, 0.430, 0.78)


def build_collar(bm):
    for i in range(40):
        a = 2 * math.pi * i / 40
        ellipsoid(bm, (0.255 * math.cos(a), -0.735 - 0.035 * math.sin(a),
                       -0.14 + 0.245 * math.sin(a)), (0.062, 0.075, 0.062), segments=14)


head = merged("head", build_head, 0.018, 8, SKIN, 0.6)
merged("neck", build_neck, 0.022, 6, SKIN, 0.5)
hair = merged("hair", build_hair, 0.018, 10, HAIR, 0.6)
merged("torso", build_torso, 0.026, 22, TOP, 0.6)
merged("collar", build_collar, 0.016, 4, TOP, 0.6)

# ---------------------------------------------------------------- save and export

for folder in ("public", "src/player", "art"):
    (PROJECT / folder).mkdir(parents=True, exist_ok=True)
(PROJECT / "src/player/hand-rest.json").write_text(json.dumps({
    "note": "Right hand at rest. The left hand uses the same joints with x negated.",
    "joints": [[round(v, 5) for v in p] for p in REST],
}, indent=1), encoding="utf-8")

bpy.ops.object.select_all(action="SELECT")
bpy.ops.export_scene.gltf(
    filepath=str(PROJECT / "public/character.glb"), export_format="GLB",
    export_yup=True, export_animations=False, export_skins=True,
    export_apply=False)
print("CHECK glb bytes:", (PROJECT / "public/character.glb").stat().st_size)

if PREVIEW:
    # Move the hands beside the head for the picture. The exported file keeps
    # them at the origin, ready for the player to place.
    rigs["R"].location = B((-1.02, -0.35, 0.45))
    rigs["L"].location = B((1.02, -0.35, 0.45))
    rigs["L"].rotation_euler = (0, 0, math.pi)  # show the back of one hand
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 24
    scene.render.resolution_x, scene.render.resolution_y = 900, 900
    scene.view_settings.view_transform = "Standard"
    world = bpy.data.worlds.new("w")
    scene.world = world
    if not world.node_tree:
        world.use_nodes = True
    bg = next(n for n in world.node_tree.nodes if n.type == "BACKGROUND")
    bg.inputs[0].default_value = (0.55, 0.75, 0.68, 1)
    bg.inputs[1].default_value = 0.6
    for loc, power, size in (((-2.5, 2.5, 4), 170, 2.0), ((3, 1, 3), 60, 3.0), ((0, 3, -3), 130, 2.0)):
        light = bpy.data.lights.new("l", "AREA")
        light.energy, light.size = power, size
        o = bpy.data.objects.new("l", light)
        o.location = B(loc)
        o.rotation_euler = (B((0, -0.2, 0)) - o.location).to_track_quat("-Z", "Y").to_euler()
        bpy.context.collection.objects.link(o)
    cam = bpy.data.cameras.new("c")
    cam.lens = 60
    co = bpy.data.objects.new("c", cam)
    co.location = B((0.0, -0.1, 5.4))
    co.rotation_euler = (B((0, -0.25, 0)) - co.location).to_track_quat("-Z", "Y").to_euler()
    bpy.context.collection.objects.link(co)
    scene.camera = co
    scene.render.filepath = PREVIEW
    bpy.ops.render.render(write_still=True)
    print("CHECK preview saved")
    rigs["R"].location = rigs["L"].location = (0, 0, 0)
    rigs["L"].rotation_euler = (0, 0, 0)

bpy.ops.wm.save_as_mainfile(filepath=str(PROJECT / "art/character.blend"))
