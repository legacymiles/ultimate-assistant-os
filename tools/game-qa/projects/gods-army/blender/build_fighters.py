# ---------------------------------------------------------------------------
# God's Army — build the fighters in Blender, headless.
#
#   blender -b --python build_fighters.py -- <mixamo dir> <animals dir> <out dir> [fighter ids...]
#
# Every fighter is the brief's idea made literal: a soldier of God's army —
# a Mixamo-rigged humanoid body carrying a rifle — wearing its animal as a
# faceted metal war-helm, with BOTH sets of wings on its back: feathered for
# the side that sees it as holy, bat-winged for the side that sees it as a
# demon. The game shows one set or the other (Faction Vision).
#
# The helm is cut out of the animal model by bone weight (its Head bone and
# everything under it), so a wolf fighter really wears the wolf's head.
# The body's own head is deleted the same way and the helm skinned to the
# body's Head bone, so it rides every animation.
#
# The rifle is modelled here (no download): placed in the right hand in the
# "idle aiming" pose, lying along the line between both hands, then carried
# back to the rest pose and skinned to the hand bone.
#
# Output per fighter: <id>.gltf + <id>.bin, textures shared in textures/.
# Plus moves.glb — the shared move library every body plays by bone name.
# ---------------------------------------------------------------------------

import bpy, bmesh, sys, os, json, math
from mathutils import Vector, Matrix

ARGS = sys.argv[sys.argv.index("--") + 1:]
MIXAMO, ANIMALS, OUT = ARGS[0], ARGS[1], ARGS[2]
ONLY = set(ARGS[3:])

# fighter -> (body, animal helm file or None, helm scale vs. the body's head)
FIGHTERS = {
    "werewolf": ("drake", "wolf-P1gU3Qkr9r.glb", 1.55),
    "bigfoot": ("paladin", "yeti-ceRHrn8HHE.glb", 1.45),
    "shark": ("drake", "sharky-iPV5YmAoIv.glb", 1.5),
    "bear": ("paladin", "panda-q1uJ28Hs8T.glb", 1.5),
    "mantis": ("nightshade", "velociraptor-cnlGH2UcDd.glb", 1.55),
    "rhino": ("paladin", "bull-a8PIIYwF7r.glb", 1.55),
    "tiger": ("drake", "fox-Bc97C66HKi.glb", 1.55),
    "kangaroo": ("drake", "deer-T6Cs7tmMHJ.glb", 1.5),
    "tarantula": ("nightshade", "spider-yRYJiAJyiM.glb", 1.6),
    "penguin": ("nightshade", "birb-gZ2ExU9OAB.glb", 1.5),
    "demonbat": ("nightshade", "bat-hNO9XvjlKa.glb", 1.6),
    "gnome": ("paladin", "goblin-OdCOFSmEhl.glb", 1.45),
    "jesus": ("knight", None, 0),
}

BODY_FILES = {
    "paladin": "characters/paladin.fbx",
    "drake": "characters/drake.fbx",
    "nightshade": "characters/nightshade.fbx",
    "knight": "characters/knight.fbx",
}

# Clip name in moves.glb -> file under mixamo/. Names are what the game asks for.
CLIPS = {
    "idle": "unpacked/rifle-8way/idle.fbx",
    "idle_aim": "unpacked/rifle-8way/idle aiming.fbx",
    "crouch_idle": "unpacked/rifle-8way/idle crouching.fbx",
    "crouch_aim": "unpacked/rifle-8way/idle crouching aiming.fbx",
    "turn_l": "unpacked/rifle-8way/turn 90 left.fbx",
    "turn_r": "unpacked/rifle-8way/turn 90 right.fbx",
    "jump_up": "unpacked/rifle-8way/jump up.fbx",
    "jump_loop": "unpacked/rifle-8way/jump loop.fbx",
    "jump_down": "unpacked/rifle-8way/jump down.fbx",
    "death_front": "unpacked/rifle-8way/death from the front.fbx",
    "death_back": "unpacked/rifle-8way/death from the back.fbx",
    "death_right": "unpacked/rifle-8way/death from right.fbx",
    "death_crouch": "unpacked/rifle-8way/death crouching headshot front.fbx",
    "fire": "unpacked/basic-shooter/firing rifle.fbx",
    "reload": "unpacked/basic-shooter/reloading.fbx",
    "hit": "unpacked/basic-shooter/hit reaction.fbx",
    "throw": "unpacked/basic-shooter/toss grenade.fbx",
    "land_hard": "unpacked/action-adventure/hard landing.fbx",
    "roll": "unpacked/action-adventure/falling to roll.fbx",
    "climb": "moves/climb-box.fbx",
    "vault": "unpacked/shooter/jump forward.fbx",
}
for gait in ("walk", "run", "sprint"):
    for d, words in (("f", "forward"), ("b", "backward"), ("l", "left"), ("r", "right"),
                     ("fl", "forward left"), ("fr", "forward right"), ("bl", "backward left"), ("br", "backward right")):
        CLIPS[f"{gait}_{d}"] = f"unpacked/rifle-8way/{gait} {words}.fbx"
for d, words in (("f", "forward"), ("b", "backward"), ("l", "left"), ("r", "right"),
                 ("fl", "forward left"), ("fr", "forward right"), ("bl", "backward left"), ("br", "backward right")):
    CLIPS[f"crouch_{d}"] = f"unpacked/rifle-8way/walk crouching {words}.fbx"

HEAD_BONES = ("mixamorig:Head", "mixamorig:HeadTop_End", "mixamorig:LeftEye", "mixamorig:RightEye")


# ---- helpers ---------------------------------------------------------------

def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def import_any(path):
    before = set(bpy.data.objects)
    if path.lower().endswith(".fbx"):
        bpy.ops.wm.fbx_import(filepath=path)
    elif path.lower().endswith(".blend"):
        with bpy.data.libraries.load(path) as (src, dst):
            dst.objects = list(src.objects)
        for o in dst.objects:
            if o is not None:
                bpy.context.scene.collection.objects.link(o)
    else:
        bpy.ops.import_scene.gltf(filepath=path)
    return [o for o in bpy.data.objects if o not in before]


def armature_of(objs):
    return next(o for o in objs if o.type == "ARMATURE")


def descendants(arm, root):
    out = set()
    b = arm.data.bones.get(root)
    if not b:
        return out
    stack = [b]
    while stack:
        x = stack.pop()
        out.add(x.name)
        stack.extend(x.children)
    return out


def weight_in(mesh_obj, groups):
    """Per vertex: summed weight in the named vertex groups."""
    idx = {g.index for g in mesh_obj.vertex_groups if g.name in groups}
    out = []
    for v in mesh_obj.data.vertices:
        out.append(sum(g.weight for g in v.groups if g.group in idx))
    return out


def delete_verts(mesh_obj, mask):
    bm = bmesh.new()
    bm.from_mesh(mesh_obj.data)
    bm.verts.ensure_lookup_table()
    kill = [bm.verts[i] for i, m in enumerate(mask) if m]
    bmesh.ops.delete(bm, geom=kill, context="VERTS")
    bm.to_mesh(mesh_obj.data)
    bm.free()


def world_bbox(objs):
    pts = []
    for o in objs:
        if o.type != "MESH" or not o.data.vertices:
            continue
        mw = o.matrix_world
        pts += [mw @ v.co for v in o.data.vertices]
    if not pts:
        return None
    mn = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
    mx = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
    return mn, mx


def bbox_of_points(pts):
    mn = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
    mx = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
    return mn, mx


def new_mat(name, color, metal=0.0, rough=0.5, emit=None, emit_strength=0.0, alpha=1.0):
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Base Color"].default_value = (*color, 1)
    bsdf.inputs["Metallic"].default_value = metal
    bsdf.inputs["Roughness"].default_value = rough
    if emit:
        bsdf.inputs["Emission Color"].default_value = (*emit, 1)
        bsdf.inputs["Emission Strength"].default_value = emit_strength
    if alpha < 1:
        bsdf.inputs["Alpha"].default_value = alpha
        try:
            m.surface_render_method = "BLENDED"
        except Exception:
            pass
    return m


def skin_to(obj, arm, bone):
    """Rigid-skin a mesh to one bone of the armature."""
    for g in list(obj.vertex_groups):
        obj.vertex_groups.remove(g)
    g = obj.vertex_groups.new(name=bone)
    g.add(list(range(len(obj.data.vertices))), 1.0, "REPLACE")
    mw = obj.matrix_world.copy()
    obj.parent = arm
    obj.matrix_world = mw
    mod = obj.modifiers.new("Armature", "ARMATURE")
    mod.object = arm


def apply_transform(obj):
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)


def shrink_images(limit=1024):
    for im in bpy.data.images:
        if im.size[0] > limit or im.size[1] > limit:
            k = limit / max(im.size[0], im.size[1])
            im.scale(max(1, int(im.size[0] * k)), max(1, int(im.size[1] * k)))


# ---- the helm --------------------------------------------------------------

def make_helm(animal_file):
    """Cut the animal's head out of its model; return one mesh object, rest pose."""
    objs = import_any(os.path.join(ANIMALS, animal_file))
    arm = next((o for o in objs if o.type == "ARMATURE"), None)
    heads = descendants(arm, "Head") if arm else set()
    keep = []
    for o in objs:
        if o.type != "MESH" or o.name.startswith("Icosphere") or "Weapon" in o.name:
            continue
        if not o.vertex_groups:
            # Unskinned extras (eyes on the bat): keep if they sit near the head.
            keep.append(o)
            continue
        w = weight_in(o, heads)
        delete_verts(o, [x < 0.5 for x in w])
        if o.data.vertices:
            keep.append(o)
    for o in objs:
        if o not in keep:
            bpy.data.objects.remove(o, do_unlink=True)
    for o in keep:
        o.parent = None
        for mod in list(o.modifiers):
            o.modifiers.remove(mod)
        apply_transform(o)
    # Unskinned extras far from the head (whole-body eyes) go.
    hb = world_bbox([o for o in keep if o.vertex_groups])
    if hb:
        c = (hb[0] + hb[1]) / 2
        size = (hb[1] - hb[0]).length
        for o in list(keep):
            if o.vertex_groups:
                continue
            ob = world_bbox([o])
            if ob is None or ((ob[0] + ob[1]) / 2 - c).length > size:
                bpy.data.objects.remove(o, do_unlink=True)
                keep.remove(o)
    bpy.ops.object.select_all(action="DESELECT")
    for o in keep:
        o.select_set(True)
    bpy.context.view_layer.objects.active = keep[0]
    if len(keep) > 1:
        bpy.ops.object.join()
    helm = bpy.context.view_layer.objects.active
    helm.name = "Helm"
    for g in list(helm.vertex_groups):
        helm.vertex_groups.remove(g)
    # Faceted war-helm: flat shading, eyes kept as their own material, the rest
    # one metal the game repaints per side.
    for p in helm.data.polygons:
        p.use_smooth = False
    metal = new_mat("HelmMetal", (0.78, 0.7, 0.5), metal=0.9, rough=0.3)
    eyes = new_mat("HelmEyes", (1, 0.85, 0.5), emit=(1, 0.85, 0.5), emit_strength=4)
    old = list(helm.data.materials)
    eye_slots = {i for i, m in enumerate(old) if m and "eye" in m.name.lower()}
    helm.data.materials.clear()
    helm.data.materials.append(metal)
    helm.data.materials.append(eyes)
    for p in helm.data.polygons:
        p.material_index = 1 if p.material_index in eye_slots else 0
    return helm


# ---- the rifle and the wings ----------------------------------------------

def make_rifle(length):
    """A long rifle along +X, grip at the origin. Gold strip glows."""
    bm = bmesh.new()
    def box(cx, cy, cz, sx, sy, sz, mat=0):
        r = bmesh.ops.create_cube(bm, size=1)
        for v in r["verts"]:
            v.co = Vector((cx + v.co.x * sx, cy + v.co.y * sy, cz + v.co.z * sz))
        for f in {f for v in r["verts"] for f in v.link_faces}:
            f.material_index = mat
    L = length
    box(0.18 * L, 0, 0.03 * L, 0.62 * L, 0.07 * L, 0.11 * L)          # receiver
    box(0.62 * L, 0, 0.05 * L, 0.5 * L, 0.035 * L, 0.035 * L)         # barrel
    box(0.86 * L, 0, 0.05 * L, 0.06 * L, 0.05 * L, 0.05 * L)          # muzzle brake
    box(-0.22 * L, 0, 0.0, 0.26 * L, 0.06 * L, 0.12 * L)              # stock
    box(0.0, 0, -0.08 * L, 0.06 * L, 0.05 * L, 0.14 * L)              # grip
    box(0.16 * L, 0, -0.1 * L, 0.07 * L, 0.055 * L, 0.16 * L)         # magazine
    box(0.12 * L, 0, 0.13 * L, 0.2 * L, 0.04 * L, 0.05 * L)           # sight
    box(0.3 * L, 0.037 * L, 0.04 * L, 0.42 * L, 0.006 * L, 0.018 * L, 1)   # glow strip R
    box(0.3 * L, -0.037 * L, 0.04 * L, 0.42 * L, 0.006 * L, 0.018 * L, 1)  # glow strip L
    me = bpy.data.meshes.new("Rifle")
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new("Rifle", me)
    bpy.context.scene.collection.objects.link(ob)
    me.materials.append(new_mat("RifleBody", (0.08, 0.08, 0.09), metal=0.8, rough=0.35))
    me.materials.append(new_mat("RifleGlow", (1, 0.8, 0.4), emit=(1, 0.8, 0.4), emit_strength=6))
    for p in me.polygons:
        p.use_smooth = False
    return ob


def make_wing(kind, side, span):
    """One wing in its own space: root at the origin, reaching out along +X*side.
    Holy: a fan of long feathers. Fallen: a bat membrane between finger bones."""
    bm = bmesh.new()
    s = side
    if kind == "holy":
        # Layered feathers, each a rounded leaf (not a spike): long primaries
        # at the tip, secondaries along the arm, small coverts over the root.
        # The outer rows use the gold-edged material.
        rows = ((12, 1.0, 0.085, 0.0, 1), (10, 0.66, 0.08, 0.014, 0), (8, 0.4, 0.075, 0.028, 0))
        for (n, reach, wfrac, dy, mat) in rows:
            for i in range(n):
                t = i / (n - 1)
                ang = math.radians(58 - 100 * t)            # raised over the shoulder to swept down
                length = span * reach * (0.62 + 0.38 * math.sin(math.pi * (0.2 + 0.65 * t)))
                width = span * wfrac
                along = span * 0.42 * (1 - t) * reach
                base = Vector((s * (span * 0.08 + along * 0.6), dy * span + 0.002 * i, span * 0.1 * (1 - t) * reach))
                dirv = Vector((s * math.cos(ang), 0, math.sin(ang))).normalized()
                perp = Vector((0, 1, 0)).cross(dirv).normalized()
                pts = []
                # Leaf outline: root, swelling to full width two-thirds out, rounded tip.
                prof = ((0.0, 0.15), (0.2, 0.7), (0.45, 1.0), (0.7, 0.95), (0.88, 0.62), (0.97, 0.28), (1.0, 0.0))
                for (u, wv) in prof:
                    pts.append(base + dirv * length * u + perp * width * wv)
                for (u, wv) in reversed(prof[1:-1]):
                    pts.append(base + dirv * length * u - perp * width * wv * 0.55)
                f = bm.faces.new([bm.verts.new(p) for p in pts])
                f.material_index = mat
        mats = [
            new_mat("WingHolyMat", (0.97, 0.95, 0.9), rough=0.55, emit=(1, 0.86, 0.55), emit_strength=0.18),
            new_mat("WingHolyGold", (1.0, 0.8, 0.42), metal=0.6, rough=0.35, emit=(1, 0.75, 0.3), emit_strength=0.35),
        ]
    else:
        fingers = 4
        tips = []
        for i in range(fingers):
            t = i / (fingers - 1)
            ang = math.radians(15 - 75 * t)
            r = span * (1.0 - 0.25 * t)
            tips.append(Vector((s * math.cos(ang) * r, 0, math.sin(ang) * r * 0.8)))
        root = Vector((0, 0, 0))
        elbow = Vector((s * span * 0.35, 0, span * 0.22))
        rv = bm.verts.new(root)
        ev = bm.verts.new(elbow)
        tv = [bm.verts.new(p) for p in tips]
        # Scalloped membrane: elbow -> tip -> sag -> next tip, plus root -> elbow -> first tip
        # and root -> elbow -> last tip so it meets the body.
        bm.faces.new((rv, tv[0], ev))
        for i in range(1, fingers):
            mid = (tips[i - 1] + tips[i]) / 2 * 0.72
            mv = bm.verts.new(mid)
            bm.faces.new((ev, tv[i - 1], mv))
            bm.faces.new((ev, mv, tv[i]))
        low = bm.verts.new((tips[-1] + root) / 2 * 0.8)
        bm.faces.new((ev, tv[-1], low))
        bm.faces.new((ev, low, rv))
        # Finger bones as thin ridges.
        for t in tips:
            d = (t - elbow)
            perp = Vector((0, 1, 0)).cross(d).normalized() * span * 0.012
            vs = [bm.verts.new(p) for p in (elbow + perp, t + perp * 0.3, t - perp * 0.3, elbow - perp)]
            f = bm.faces.new(vs)
            f.material_index = 1
        mats = [
            new_mat("WingFallenMat", (0.09, 0.02, 0.03), rough=0.75, emit=(0.6, 0.05, 0.02), emit_strength=0.25),
            new_mat("WingFallenBone", (0.03, 0.02, 0.02), metal=0.4, rough=0.5),
        ]
    me = bpy.data.meshes.new(f"Wing{kind.title()}{'L' if s > 0 else 'R'}")
    bm.normal_update()
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(me.name, me)
    bpy.context.scene.collection.objects.link(ob)
    for m in mats:
        me.materials.append(m)
    for p in me.polygons:
        p.use_smooth = False
    # Two-sided: solidify a hair so both faces render under any culling.
    sol = ob.modifiers.new("Solidify", "SOLIDIFY")
    sol.thickness = span * 0.008
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.modifier_apply(modifier="Solidify")
    return ob


def add_bone(arm, name, parent, head, tail):
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode="EDIT")
    inv = arm.matrix_world.inverted()
    eb = arm.data.edit_bones.new(name)
    eb.head = inv @ head
    eb.tail = inv @ tail
    eb.parent = arm.data.edit_bones[parent]
    bpy.ops.object.mode_set(mode="OBJECT")


def pose_world(arm, bone):
    pb = arm.pose.bones[bone]
    return arm.matrix_world @ pb.matrix


# ---- one fighter -----------------------------------------------------------

def build_fighter(fid):
    body_id, animal, helm_k = FIGHTERS[fid]
    reset()
    objs = import_any(os.path.join(MIXAMO, BODY_FILES[body_id]))
    arm = armature_of(objs)
    arm.name = "Armature"
    meshes = [o for o in objs if o.type == "MESH"]
    for a in list(bpy.data.actions):
        bpy.data.actions.remove(a)
    if arm.animation_data:
        arm.animation_data.action = None

    # Rest-pose head box, then the head comes off (not for the robed figure).
    head_pts = []
    for o in meshes:
        w = weight_in(o, HEAD_BONES)
        mw = o.matrix_world
        head_pts += [mw @ o.data.vertices[i].co for i, x in enumerate(w) if x >= 0.5]
    # The head box comes from the head BONE, not the head mesh: some bodies
    # (Nightshade) wear horns and hair that would make every helm huge.
    hp = (arm.matrix_world @ arm.data.bones["mixamorig:Head"].head_local)
    ht = (arm.matrix_world @ arm.data.bones["mixamorig:HeadTop_End"].head_local)
    hh = max(0.18, (ht - hp).length)
    hmn = Vector((hp.x - hh * 0.42, hp.y - hh * 0.48, hp.z - hh * 0.05))
    hmx = Vector((hp.x + hh * 0.42, hp.y + hh * 0.48, hp.z + hh * 1.0))
    print("HEADBOX", body_id, round(hh, 3), len(head_pts))
    if animal:
        for o in meshes:
            w = weight_in(o, HEAD_BONES)
            delete_verts(o, [x >= 0.5 for x in w])

    body_box = world_bbox(meshes)
    H = body_box[1].z - body_box[0].z

    # Helm on the Head bone.
    if animal:
        helm = make_helm(animal)
        hb = world_bbox([helm])
        size = hb[1] - hb[0]
        head = hmx - hmn
        # Fit inside a box a little bigger than the body's own head on every
        # axis (a long snout may reach further forward), so narrow heads
        # (raptor, spider) are not blown up by their width.
        k = min(head.x * helm_k / max(1e-4, size.x),
                head.z * 1.45 / max(1e-4, size.z),
                head.y * 2.4 / max(1e-4, size.y))
        helm.scale = (k, k, k)
        apply_transform(helm)
        hb = world_bbox([helm])
        # Centre over the head; sit the helm's base a little below the neck line;
        # line up the backs (the snout reaches forward, -Y).
        dx = (hmn.x + hmx.x) / 2 - (hb[0].x + hb[1].x) / 2
        dz = hmn.z - (hmx.z - hmn.z) * 0.18 - hb[0].z
        dy = hmx.y + (hmx.y - hmn.y) * 0.15 - hb[1].y
        helm.location = (dx, dy, dz)
        apply_transform(helm)
        skin_to(helm, arm, "mixamorig:Head")

    # Wings on two new bones off the upper spine, so the game can flap them.
    spine = pose_world(arm, "mixamorig:Spine2").translation
    back_y = body_box[1].y
    span = H * 0.56
    for side, tag in ((1, "L"), (-1, "R")):
        root = Vector((side * H * 0.06, back_y + H * 0.02, spine.z + H * 0.05))
        add_bone(arm, f"wing.{tag}", "mixamorig:Spine2", root, root + Vector((side * H * 0.2, 0, 0)))
        for kind in ("holy", "fallen"):
            w = make_wing(kind, side, span)
            # Swept back off the shoulder blades, so the over-the-shoulder
            # camera sees past them and the silhouette reads as folded for battle.
            w.rotation_euler = (math.radians(-8), 0, side * math.radians(38))
            w.location = root
            apply_transform(w)
            skin_to(w, arm, f"wing.{tag}")
            w.name = f"Wing{kind.title()}{tag}"

    # The rifle: lay it across both hands in the aiming pose, then carry that
    # hand-relative placement back to the rest pose.
    aim = import_any(os.path.join(MIXAMO, CLIPS["idle_aim"]))
    aim_arm = armature_of(aim)
    act = aim_arm.animation_data.action
    for o in aim:
        bpy.data.objects.remove(o, do_unlink=True)
    arm.animation_data_create()
    arm.animation_data.action = act
    try:
        arm.animation_data.action_slot = act.slots[0]
    except Exception:
        pass
    bpy.context.scene.frame_set(12)
    bpy.context.view_layer.update()
    rh = pose_world(arm, "mixamorig:RightHand")
    lh = pose_world(arm, "mixamorig:LeftHand")
    fwd = (lh.translation - rh.translation)
    fwd.z *= 0.35
    fwd.normalize()
    up = Vector((0, 0, 1))
    side_v = fwd.cross(up).normalized()
    up = side_v.cross(fwd).normalized()
    grip = rh.translation + up * (-H * 0.01)
    R = Matrix((
        (fwd.x, side_v.x, up.x, grip.x),
        (fwd.y, side_v.y, up.y, grip.y),
        (fwd.z, side_v.z, up.z, grip.z),
        (0, 0, 0, 1),
    ))
    rel = rh.inverted() @ R
    arm.animation_data.action = None
    bpy.data.actions.remove(act)
    bpy.context.scene.frame_set(0)
    for pb in arm.pose.bones:
        pb.matrix_basis = Matrix.Identity(4)
    bpy.context.view_layer.update()
    rest_rh = pose_world(arm, "mixamorig:RightHand")
    L = H * 0.5
    rifle = make_rifle(L)
    place = rest_rh @ rel
    rifle.matrix_world = place
    apply_transform(rifle)
    skin_to(rifle, arm, "mixamorig:RightHand")
    # A bone at the muzzle, so the game knows where shots leave the barrel.
    tip = place @ Vector((0.9 * L, 0, 0.05 * L))
    ahead = place.to_3x3() @ Vector((1, 0, 0))
    add_bone(arm, "muzzle", "mixamorig:RightHand", tip, tip + ahead.normalized() * 0.08)

    # Body materials keep their textures; the game repaints per side.
    shrink_images(1024)
    for o in meshes:
        for p in o.data.polygons:
            pass

    for o in list(bpy.data.objects):
        if o.type == "MESH" and o.name.startswith("Icosphere"):
            bpy.data.objects.remove(o, do_unlink=True)
    bpy.ops.outliner.orphans_purge(do_recursive=True)
    os.makedirs(OUT, exist_ok=True)
    path = os.path.join(OUT, f"{fid}.gltf")
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format="GLTF_SEPARATE",
        export_texture_dir="textures",
        export_image_format="JPEG",
        export_jpeg_quality=86,
        export_animations=False,
        export_skins=True,
        export_apply=True,
        export_yup=True,
    )
    info = {
        "fighter": fid,
        "body": body_id,
        "animal": animal,
        "height": round(H, 3),
        "helm": bool(animal),
    }
    print("BUILT", json.dumps(info))
    return info


# ---- the move library ------------------------------------------------------
#
# The clips were downloaded on the Knight. Mixamo bodies do not share a rest
# pose (shoulders differ by ~20 degrees, hips by 30 cm), so a clip's raw bone
# values would twist another body's arms. Each clip is RETARGETED per body:
# every bone gets the same world-space rotation away from its rest pose that
# the Knight's bone had, the hips move by the Knight's motion scaled to this
# body's hip height, and sideways drift is dropped (the game moves the body).

# Clips whose vertical hip motion the game supplies itself (jumps, vaults).
NO_LIFT = {"jump_up", "jump_loop", "jump_down", "vault", "climb"}
SAMPLES = {}  # clip -> {"frames": [...], "rot": {bone: [Quaternion]}, "hips": [Vector], "up": Vector, "src_hips": float}


def sample_clips():
    for name, rel in CLIPS.items():
        p = os.path.join(MIXAMO, rel)
        if not os.path.exists(p):
            print("MISSING", name, rel)
            continue
        reset()
        objs = import_any(p)
        src = armature_of(objs)
        act = src.animation_data.action if src.animation_data else None
        if not act:
            print("NOACTION", name)
            continue
        f0, f1 = int(round(act.frame_range[0])), int(round(act.frame_range[1]))
        rest_rot = {b.name: b.matrix_local.to_quaternion() for b in src.data.bones}
        hips_rest = src.data.bones["mixamorig:Hips"].matrix_local.translation.copy()
        up = (src.matrix_world.to_3x3().inverted() @ Vector((0, 0, 1))).normalized()
        rot = {b.name: [] for b in src.data.bones}
        hips = []
        sc = bpy.context.scene
        for f in range(f0, f1 + 1):
            sc.frame_set(f)
            for pb in src.pose.bones:
                rot[pb.name].append(pb.matrix.to_quaternion() @ rest_rot[pb.name].inverted())
            hips.append(src.pose.bones["mixamorig:Hips"].matrix.translation - hips_rest)
        SAMPLES[name] = {"frames": list(range(f0, f1 + 1)), "rot": rot, "hips": hips, "up": up,
                         "src_hips": (up.dot(hips_rest))}
    print("SAMPLED", len(SAMPLES))


def put_curve(action, arm, path, index, frames, values, group):
    fc = action.fcurve_ensure_for_datablock(arm, path, index=index, group_name=group)
    fc.keyframe_points.add(len(frames))
    flat = []
    for f, v in zip(frames, values):
        flat += [f, v]
    fc.keyframe_points.foreach_set("co", flat)
    for kp in fc.keyframe_points:
        kp.interpolation = "LINEAR"
    fc.update()


def build_moves(body_id):
    reset()
    base = import_any(os.path.join(MIXAMO, BODY_FILES[body_id]))
    arm = armature_of(base)
    arm.name = "Armature"
    for a in list(bpy.data.actions):
        bpy.data.actions.remove(a)
    if arm.animation_data:
        arm.animation_data.action = None
    meshes = [o for o in base if o.type == "MESH"]
    for o in meshes[1:]:
        bpy.data.objects.remove(o, do_unlink=True)
    keep = meshes[0]
    keep.data.materials.clear()
    dec = keep.modifiers.new("Decimate", "DECIMATE")
    dec.ratio = 0.02
    bpy.context.view_layer.objects.active = keep
    bpy.ops.object.modifier_apply(modifier="Decimate")
    for im in list(bpy.data.images):
        bpy.data.images.remove(im)

    bones = list(arm.data.bones)
    order = []
    seen = set()
    def visit(b):
        if b.name in seen:
            return
        if b.parent:
            visit(b.parent)
        seen.add(b.name)
        order.append(b)
    for b in bones:
        visit(b)
    trest = {b.name: b.matrix_local.to_quaternion() for b in bones}
    rel = {b.name: (b.parent.matrix_local.inverted() @ b.matrix_local).to_quaternion() if b.parent else None for b in bones}
    up = (arm.matrix_world.to_3x3().inverted() @ Vector((0, 0, 1))).normalized()
    hips_h = up.dot(arm.data.bones["mixamorig:Hips"].matrix_local.translation)
    hips_rest_rot = trest["mixamorig:Hips"]
    for pb in arm.pose.bones:
        pb.rotation_mode = "QUATERNION"
    arm.animation_data_create()

    made = []
    for name, smp in SAMPLES.items():
        frames = smp["frames"]
        ratio = hips_h / max(1e-6, smp["src_hips"])
        act = bpy.data.actions.new(name)
        act.use_fake_user = True
        # Assign so fcurve_ensure_for_datablock binds a slot for this armature.
        arm.animation_data.action = act
        series = {b.name: [] for b in order}
        hips_loc = []
        for i in range(len(frames)):
            pose = {}
            for b in order:
                src = smp["rot"].get(b.name)
                if src is not None:
                    q = src[i] @ trest[b.name]
                elif b.parent:
                    q = pose[b.parent.name] @ rel[b.name]
                else:
                    q = trest[b.name]
                pose[b.name] = q
                if b.parent:
                    basis = rel[b.name].inverted() @ pose[b.parent.name].inverted() @ q
                else:
                    basis = trest[b.name].inverted() @ q
                prev = series[b.name][-1] if series[b.name] else None
                if prev is not None and prev.dot(basis) < 0:
                    basis = -basis
                series[b.name].append(basis)
            d = smp["hips"][i] * ratio
            lift = up.dot(d)
            d = up * lift if name not in NO_LIFT else Vector((0, 0, 0))
            hips_loc.append(hips_rest_rot.inverted() @ d)
        for b in order:
            if b.name not in smp["rot"]:
                continue
            path = f'pose.bones["{b.name}"].rotation_quaternion'
            qs = series[b.name]
            for c in range(4):
                put_curve(act, arm, path, c, frames, [q[c] for q in qs], b.name)
        hp = 'pose.bones["mixamorig:Hips"].location'
        for c in range(3):
            put_curve(act, arm, hp, c, frames, [v[c] for v in hips_loc], "mixamorig:Hips")
        arm.animation_data.action = None
        track = arm.animation_data.nla_tracks.new()
        track.name = name
        strip = track.strips.new(name, frames[0], act)
        try:
            strip.action_slot = act.slots[0]
        except Exception as e:
            print("slot", e)
        made.append(name)
    path = os.path.join(OUT, f"moves-{body_id}.glb")
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format="GLB",
        export_animations=True,
        export_animation_mode="NLA_TRACKS",
        export_optimize_animation_size=True,
        export_force_sampling=True,
        export_frame_step=1,
        export_skins=True,
        export_yup=True,
    )
    print("MOVES", body_id, len(made))


if __name__ == "__main__":
    want = ONLY or (set(FIGHTERS) | {"moves"})
    if "moves" in want:
        sample_clips()
        for body in BODY_FILES:
            build_moves(body)
    for fid in FIGHTERS:
        if fid in want:
            build_fighter(fid)
