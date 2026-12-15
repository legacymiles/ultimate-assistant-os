# Poster still for the lobby's loading screen: one angel and one demon soldier,
# posed by a Mixamo clip, rim-lit on a dark stage. Real game assets, nothing painted.
#   blender -b --python poster.py -- <soldiers dir> <clip.fbx> <out.png> <holy id> <fallen id> [frame]
import bpy, sys, math
from mathutils import Vector
A = sys.argv[sys.argv.index("--") + 1:]
D, CLIP, OUT, HOLY, FALLEN = A[:5]
FRAME = int(A[5]) if len(A) > 5 else 14
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene

bpy.ops.wm.fbx_import(filepath=CLIP)
src = next(o for o in bpy.data.objects if o.type == "ARMATURE")
act = src.animation_data.action
for o in list(bpy.data.objects):
    bpy.data.objects.remove(o, do_unlink=True)

def load(fid, x, face, side):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=f"{D}/{fid}.gltf")
    objs = [o for o in bpy.data.objects if o not in before]
    arm = next(o for o in objs if o.type == "ARMATURE")
    root = next(o for o in objs if o.parent is None)
    root.location.x = x
    root.rotation_euler.z = face
    arm.animation_data_create()
    arm.animation_data.action = act
    try:
        arm.animation_data.action_slot = act.slots[0]
    except Exception:
        pass
    for o in objs:
        if o.type != "MESH":
            continue
        if o.name.startswith("WingHoly") and side != "holy": o.hide_render = True
        if o.name.startswith("WingFallen") and side != "fallen": o.hide_render = True
        if side == "fallen":
            for slot in o.material_slots:
                m = slot.material
                if not m or not m.use_nodes:
                    continue
                m = m.copy(); slot.material = m
                bsdf = next((n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
                if not bsdf:
                    continue
                if m.name.startswith("HelmMetal"):
                    bsdf.inputs["Base Color"].default_value = (0.03, 0.03, 0.04, 1)
                if m.name.startswith(("HelmEyes", "RifleGlow")):
                    bsdf.inputs["Emission Color"].default_value = (1, 0.08, 0.05, 1)
                    bsdf.inputs["Emission Strength"].default_value = 6
    return objs

a = load(HOLY, -0.75, math.radians(-25), "holy")
b = load(FALLEN, 0.75, math.radians(25), "fallen")
sc.frame_set(FRAME)
bpy.context.view_layer.update()

w = bpy.data.worlds.new("W"); sc.world = w; w.use_nodes = True
bg = next(n for n in w.node_tree.nodes if n.type == "BACKGROUND")
bg.inputs[0].default_value = (0.012, 0.012, 0.02, 1); bg.inputs[1].default_value = 1
def light(name, kind, loc, energy, color, size=1.0):
    ld = bpy.data.lights.new(name, kind); ld.energy = energy; ld.color = color
    if kind == "AREA": ld.size = size
    lo = bpy.data.objects.new(name, ld); sc.collection.objects.link(lo); lo.location = loc
    lo.rotation_euler = (Vector((0, 0, 1.2)) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
light("Key", "AREA", (0, -4.5, 3.2), 900, (1, 0.95, 0.88), 3)
light("Gold", "AREA", (-3.2, 1.8, 2.6), 1400, (1, 0.72, 0.3), 2)      # gold rim on the angel
light("Red", "AREA", (3.2, 1.8, 2.6), 1600, (1, 0.12, 0.08), 2)       # red rim on the demon
floor = bpy.data.meshes.new("Floor")
import bmesh
bm = bmesh.new(); bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=20); bm.to_mesh(floor); bm.free()
fo = bpy.data.objects.new("Floor", floor); sc.collection.objects.link(fo)
fm = bpy.data.materials.new("FloorMat"); fm.use_nodes = True
fb = next(n for n in fm.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
fb.inputs["Base Color"].default_value = (0.02, 0.02, 0.025, 1); fb.inputs["Roughness"].default_value = 0.25
floor.materials.append(fm)

cd = bpy.data.cameras.new("C"); cam = bpy.data.objects.new("C", cd); sc.collection.objects.link(cam); sc.camera = cam
cd.lens = 42
cam.location = (0, -6.2, 1.45)
cam.rotation_euler = (Vector((0, 0, 1.15)) - cam.location).to_track_quat("-Z", "Y").to_euler()
try:
    sc.render.engine = "BLENDER_EEVEE_NEXT"
except TypeError:
    sc.render.engine = "BLENDER_EEVEE"
try:
    sc.eevee.use_bloom = True
except Exception:
    pass
sc.view_settings.view_transform = "AgX"
sc.render.resolution_x = 1600; sc.render.resolution_y = 900
sc.render.filepath = OUT
bpy.ops.render.render(write_still=True)
print("DONE")
