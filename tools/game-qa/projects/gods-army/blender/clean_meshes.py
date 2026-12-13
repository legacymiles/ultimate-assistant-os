"""Clean Hunyuan3D-2 meshes before rigging: drop floaters and the slabs a studio
shadow or ground line turns into. Raw meshes are kept as <name>-raw.glb.

blender -b --python clean_meshes.py -- <warriors dir>
"""
import bpy, bmesh, sys, os, shutil

W = sys.argv[sys.argv.index("--") + 1]

# Per mesh: a rule for vertices that are junk (in the generator's [-1,1] space,
# Z up, -Y towards the viewer), and the smallest loose part worth keeping.
RULES = {
    "angel-mesh": (None, 0.2),
    "demon-mesh": (None, 0.2),
    # The ground shadow under the wing tips came back as two flat slabs.
    "angel-wings": (lambda v: abs(v.x) > 0.73 and v.z < 0.0, 0.02),
    # A whole floor plate under the claws (57% of the vertices): below z -0.62,
    # and anything well off the wing's own depth band (y -0.46..-0.17).
    "demon-wings": (lambda v: v.z < -0.625 or v.y > -0.1 or v.y < -0.55, 0.02),
    "angel-gun": (None, 0.05),
    "demon-gun": (None, 0.05),
}

for name, (junk, keep_frac) in RULES.items():
    path = os.path.join(W, name + ".glb")
    raw = os.path.join(W, name + "-raw.glb")
    if not os.path.exists(raw):
        shutil.copyfile(path, raw)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=raw)
    o = [o for o in bpy.data.objects if o.type == "MESH"][0]
    bm = bmesh.new()
    bm.from_mesh(o.data)
    before = len(bm.verts)
    if junk:
        bmesh.ops.delete(bm, geom=[v for v in bm.verts if junk(v.co)], context="VERTS")
    bm.verts.ensure_lookup_table()
    seen, parts = set(), []
    for v in bm.verts:
        if v.index in seen:
            continue
        stack, comp = [v], []
        seen.add(v.index)
        while stack:
            x = stack.pop()
            comp.append(x)
            for e in x.link_edges:
                y = e.other_vert(x)
                if y.index not in seen:
                    seen.add(y.index)
                    stack.append(y)
        parts.append(comp)
    parts.sort(key=len, reverse=True)
    biggest = len(parts[0])
    drop = [v for c in parts[1:] if len(c) < keep_frac * biggest for v in c]
    bmesh.ops.delete(bm, geom=drop, context="VERTS")
    if "-mesh" not in name:
        # Wings and guns: centre the depth on zero so mounting can rely on it.
        ys = [v.co.y for v in bm.verts]
        mid = (min(ys) + max(ys)) / 2
        for v in bm.verts:
            v.co.y -= mid
    bm.to_mesh(o.data)
    print(f"CLEAN {name}: {before} -> {len(o.data.vertices)} verts, kept {sum(1 for c in parts if c is parts[0] or len(c) >= keep_frac * biggest)} of {len(parts)} parts")
    bpy.ops.object.select_all(action="DESELECT")
    o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", use_selection=True, export_materials="NONE")
