"""Front silhouettes of the cleaned meshes, framed exactly on each mesh's X/Z bounds.

blender -b --python render_sil.py -- <warriors dir>  ->  <name>_sil.png (white on black)
Used by align_sheets.py to find where each concept sheet's subject sits.
"""
import bpy, sys, os
import numpy as np

W = sys.argv[sys.argv.index("--") + 1]
for name in ("angel-mesh", "demon-mesh", "angel-wings", "demon-wings", "angel-gun", "demon-gun"):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=os.path.join(W, name + ".glb"))
    o = [o for o in bpy.data.objects if o.type == "MESH"][0]
    a = np.empty(len(o.data.vertices) * 3)
    o.data.vertices.foreach_get("co", a)
    a = a.reshape(-1, 3)
    mn, mx = a.min(0), a.max(0)
    wx, hz = mx[0] - mn[0], mx[2] - mn[2]
    sc = bpy.context.scene
    sc.render.engine = "BLENDER_WORKBENCH"
    sc.display.shading.light = "FLAT"
    sc.display.shading.color_type = "SINGLE"
    sc.display.shading.single_color = (1, 1, 1)
    sc.world = bpy.data.worlds.new("w")
    sc.world.color = (0, 0, 0)
    sc.view_settings.view_transform = "Standard"
    H = 384
    sc.render.resolution_y = H
    sc.render.resolution_x = max(8, int(round(H * wx / hz)))
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    sc.collection.objects.link(cam)
    sc.camera = cam
    cam.data.type = "ORTHO"
    cam.data.sensor_fit = "VERTICAL"
    cam.data.ortho_scale = hz
    cam.location = ((mn[0] + mx[0]) / 2, mn[1] - 5, (mn[2] + mx[2]) / 2)
    cam.rotation_euler = (1.5707963, 0, 0)
    sc.render.filepath = os.path.join(W, name + "_sil.png")
    bpy.ops.render.render(write_still=True)
    print("SIL", name, sc.render.resolution_x, H)
