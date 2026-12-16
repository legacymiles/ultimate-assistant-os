import bpy, sys, numpy as np
from mathutils import Vector
bpy.ops.wm.open_mainfile(filepath=sys.argv[sys.argv.index("--") + 1])
body = next(o for o in bpy.data.objects if o.type == "MESH" and o.name.startswith("Warrior"))
arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
names = {g.index: g.name.replace("mixamorig:", "") for g in body.vertex_groups}
H = max((body.matrix_world @ v.co).z for v in body.data.vertices)
ARMS = ("Shoulder", "Arm", "ForeArm", "Hand")
bad = 0; by = {}
for v in body.data.vertices:
    co = body.matrix_world @ v.co
    if co.z < 0.5 * H:
        for g in v.groups:
            n = names[g.group]
            if g.weight > 0.1 and any(n.endswith(a) and ("Left" in n or "Right" in n) for a in ARMS) and "Leg" not in n:
                bad += 1; by[n] = by.get(n, 0) + 1; break
print("H", round(H, 3), "verts below half height pulled by an arm bone:", bad, "of", len(body.data.vertices), by)
for b in ("LeftHand", "LeftUpLeg", "Hips", "LeftArm"):
    bb = arm.data.bones["mixamorig:" + b]
    print(b, "head z", round((arm.matrix_world @ bb.head_local).z, 3))
