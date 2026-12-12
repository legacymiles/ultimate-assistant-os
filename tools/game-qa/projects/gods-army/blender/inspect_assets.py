# Lists armatures, bones, meshes, materials, textures and actions in each file given.
import bpy, sys, os
args = sys.argv[sys.argv.index("--") + 1:]
def clear():
    bpy.ops.wm.read_factory_settings(use_empty=True)
def load(p):
    ext = os.path.splitext(p)[1].lower()
    if ext == ".fbx":
        if hasattr(bpy.ops.wm, "fbx_import"):
            try:
                bpy.ops.wm.fbx_import(filepath=p); return "wm.fbx_import"
            except Exception as e:
                print("  wm.fbx_import failed:", e)
        bpy.ops.import_scene.fbx(filepath=p); return "import_scene.fbx"
    bpy.ops.import_scene.gltf(filepath=p); return "gltf"
for p in args:
    clear()
    how = load(p)
    print("=== ", os.path.basename(p), "via", how)
    for o in bpy.data.objects:
        if o.type == "ARMATURE":
            names = [b.name for b in o.data.bones]
            print("  ARM", o.name, len(names), "bones:", names[:8], "...", [n for n in names if any(k in n.lower() for k in ("head","neck","jaw","skull"))][:8])
        elif o.type == "MESH":
            print("  MESH", o.name, "verts", len(o.data.vertices), "polys", len(o.data.polygons), "mats", [m.name for m in o.data.materials if m], "groups", len(o.vertex_groups))
    for a in bpy.data.actions:
        print("  ACTION", a.name, a.frame_range[:])
    for im in bpy.data.images:
        print("  IMG", im.name, im.size[:])
    dims = None
    import mathutils
    pts = [o.matrix_world @ mathutils.Vector(c) for o in bpy.data.objects if o.type=="MESH" for c in o.bound_box]
    if pts:
        mn = [min(p[i] for p in pts) for i in range(3)]; mx=[max(p[i] for p in pts) for i in range(3)]
        print("  BOUNDS", [round(x,2) for x in mn], [round(x,2) for x in mx])
