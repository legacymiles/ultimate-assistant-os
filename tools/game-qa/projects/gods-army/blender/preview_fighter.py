# Render a fighter .gltf posed by one Mixamo clip: front 3/4 and back, holy and fallen wings.
#   blender -b --python preview_fighter.py -- <fighter.gltf> <clip.fbx> <out prefix> [frame]
import bpy, sys, os, math
from mathutils import Vector
A = sys.argv[sys.argv.index("--") + 1:]
G, CLIP, OUTP = A[0], A[1], A[2]
FRAME = int(A[3]) if len(A) > 3 else 12
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=G)
arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
print("BONES", [b.name for b in arm.data.bones][:4], len(arm.data.bones))
before = set(bpy.data.objects)
bpy.ops.wm.fbx_import(filepath=CLIP)
new = [o for o in bpy.data.objects if o not in before]
src = next(o for o in new if o.type == "ARMATURE")
act = src.animation_data.action
for o in new:
    bpy.data.objects.remove(o, do_unlink=True)
# glTF armature is Y-up converted; fbx action keys are in bone-local space, so it transfers by name.
arm.animation_data_create()
arm.animation_data.action = act
try:
    arm.animation_data.action_slot = act.slots[0]
except Exception as e:
    print("slot", e)
sc = bpy.context.scene
sc.frame_set(FRAME)
bpy.context.view_layer.update()
meshes = [o for o in bpy.data.objects if o.type == "MESH" and not o.name.startswith("Icosphere")]
dg = bpy.context.evaluated_depsgraph_get()
pts = []
for o in meshes:
    e = o.evaluated_get(dg)
    m = e.to_mesh()
    pts += [o.matrix_world @ v.co for v in m.vertices]
    e.to_mesh_clear()
mn = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
mx = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
c = (mn + mx) / 2
h = mx.z - mn.z
print("POSED BOUNDS", [round(x, 2) for x in mn], [round(x, 2) for x in mx])
for name in ("Sun",):
    ld = bpy.data.lights.new(name, "SUN"); ld.energy = 5
    lo = bpy.data.objects.new(name, ld); sc.collection.objects.link(lo); lo.rotation_euler = (0.8, 0.2, 0.6)
w = bpy.data.worlds.new("W"); sc.world = w; w.use_nodes = True
bg = next(n for n in w.node_tree.nodes if n.type == "BACKGROUND"); bg.inputs[0].default_value = (0.25, 0.27, 0.32, 1); bg.inputs[1].default_value = 1.6
cd = bpy.data.cameras.new("C"); cam = bpy.data.objects.new("C", cd); sc.collection.objects.link(cam); sc.camera = cam
cd.lens = 50
try:
    sc.render.engine = "BLENDER_EEVEE_NEXT"
except TypeError:
    sc.render.engine = "BLENDER_EEVEE"
sc.render.resolution_x = 640; sc.render.resolution_y = 800
def shot(tag, ang, show):
    for o in meshes:
        o.hide_render = False
        if o.name.startswith("WingHoly") and show != "holy": o.hide_render = True
        if o.name.startswith("WingFallen") and show != "fallen": o.hide_render = True
    d = h * 2.1
    # Blender glTF import: model faces -Y (glTF +Z forward -> Blender -Y)
    cam.location = c + Vector((math.sin(ang) * d, -math.cos(ang) * d, h * 0.15))
    dirv = c - cam.location
    cam.rotation_euler = dirv.to_track_quat("-Z", "Y").to_euler()
    sc.render.filepath = f"{OUTP}-{tag}.png"
    bpy.ops.render.render(write_still=True)
shot("front-holy", math.radians(-35), "holy")
shot("back-holy", math.radians(160), "holy")
shot("front-fallen", math.radians(20), "fallen")
print("DONE")
