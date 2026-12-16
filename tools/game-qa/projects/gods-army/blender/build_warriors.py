# ---------------------------------------------------------------------------
# God's Army v2 — the Angel and Demon warriors, built headless in Blender.
#
#   blender -b --python build_warriors.py -- <mixamo dir> <unused> <out dir> <work dir> [angel] [demon] [moves]
#
# The owner's brief (2026-12-12): two massive, intimidating futuristic
# warriors, angel and demon, recognisable from across the map — not humans in
# costume. The route, all free and local:
#
#   Flux 2 concept sheet (front + back, A-pose)        work/<side>-front.png, <side>-back.png
#   Hunyuan3D-2 image -> shape on the RTX 3050         work/<side>-mesh.glb
#   wings and gun the same way, as separate parts      work/<side>-wings.*, <side>-gun.*
#
# Here: decimate to a game budget, project-bake the front and back sheets
# into one texture (plus an emission map of the glowing seams), fit the
# Knight's Mixamo skeleton to the mesh, skin it with automatic weights, then
# pose the skeleton into the Knight's own T-pose and bake that as the rest
# pose. Every bone then has EXACTLY the Knight's rest rotation, so every
# Mixamo move retargets with no shoulder error at all.
#
# Output per side: warrior-<side>.gltf/.bin (+ textures/) and
# moves-warrior-<side>.glb, in the same shape the game already loads.
# ---------------------------------------------------------------------------

import bpy, bmesh, sys, os, json, math
import numpy as np
from mathutils import Vector, Matrix

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build_fighters as bf  # noqa: E402  (shares the "--" args: mixamo, animals, out)

WORK = bf.ARGS[3]
WANT = set(bf.ARGS[4:]) or {"angel", "demon", "moves"}
OUT = bf.OUT

SIDES = {
    "angel": {
        "height": 2.6,      # standing height in metres, halo included
        "faces": 60000,
        "metal": 0.45, "rough": 0.34,
        "glow": "blue",
        "wing_kind": "Holy",
        "wing_span": 1.05,  # wingspan as a multiple of height
        "gun_len": 0.5,     # gun length as a multiple of height
    },
    "demon": {
        "height": 2.6,      # horns included
        "faces": 60000,
        "metal": 0.55, "rough": 0.42,
        "glow": "red",
        "wing_kind": "Fallen",
        "wing_span": 1.1,
        "gun_len": 0.5,
    },
}

KNIGHT = os.path.join(bf.MIXAMO, bf.BODY_FILES["knight"])


# ---- helpers ---------------------------------------------------------------

def log(*a):
    print("WARRIOR", *a, flush=True)


def select_only(obj):
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj


def load_part(path, name):
    """Import a generated glb and join it into one mesh object, transforms applied."""
    objs = [o for o in bf.import_any(path) if o.type == "MESH"]
    for o in objs:
        mw = o.matrix_world.copy()
        o.parent = None
        o.matrix_world = mw
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    if len(objs) > 1:
        bpy.ops.object.join()
    ob = bpy.context.view_layer.objects.active
    for o in list(bpy.data.objects):
        if o.type == "EMPTY":
            bpy.data.objects.remove(o, do_unlink=True)
    ob.name = name
    ob.data.name = name
    ob.parent = None
    bf.apply_transform(ob)
    ob.data.materials.clear()
    # Re-weld: a flat-shaded glTF stores every triangle with its own three vertices,
    # which leaves decimation nothing to collapse and Bone Heat nothing to solve.
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    n0 = len(bm.verts)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
    bm.to_mesh(ob.data)
    bm.free()
    log("welded", name, n0, "->", len(ob.data.vertices), "verts")
    return ob


def verts_np(ob):
    n = len(ob.data.vertices)
    a = np.empty(n * 3, dtype=np.float64)
    ob.data.vertices.foreach_get("co", a)
    a = a.reshape(n, 3)
    mw = np.array(ob.matrix_world)
    return a @ mw[:3, :3].T + mw[:3, 3]


def fit_height(ob, height, ground=True):
    p = verts_np(ob)
    mn, mx = p.min(0), p.max(0)
    k = height / (mx[2] - mn[2])
    ob.scale = (k, k, k)
    bf.apply_transform(ob)
    p = verts_np(ob)
    mn, mx = p.min(0), p.max(0)
    ob.location = (-(mn[0] + mx[0]) / 2, -(mn[1] + mx[1]) / 2, -mn[2] if ground else -(mn[2] + mx[2]) / 2)
    bf.apply_transform(ob)


def decimate(ob, faces):
    n = len(ob.data.polygons)
    if n <= faces:
        return
    select_only(ob)
    m = ob.modifiers.new("Decimate", "DECIMATE")
    m.ratio = faces / n
    bpy.ops.object.modifier_apply(modifier="Decimate")
    log("decimated", ob.name, n, "->", len(ob.data.polygons))


def shade_smooth(ob):
    for p in ob.data.polygons:
        p.use_smooth = True
    try:
        select_only(ob)
        bpy.ops.object.shade_auto_smooth(angle=math.radians(40))
    except Exception:
        pass


def image_bbox(path):
    """Bounding box of the subject on a plain studio background, in UV space (0..1, v up)."""
    im = bpy.data.images.load(path, check_existing=True)
    fit = path[:-4] + ".bbox.json"
    if os.path.exists(fit):
        # Found by shape (sheet_bbox.py): the mesh's own silhouette slid over the sheet.
        b = json.load(open(fit))
        return im, (b["u0"], b["u1"], b["v0"], b["v1"])
    w, h = im.size
    px = np.array(im.pixels[:], dtype=np.float32).reshape(h, w, 4)[:, :, :3]  # rows bottom-up
    corners = np.concatenate([px[:8, :8].reshape(-1, 3), px[:8, -8:].reshape(-1, 3), px[-8:, :8].reshape(-1, 3), px[-8:, -8:].reshape(-1, 3)])
    bg = np.median(corners, axis=0)
    diff = np.abs(px - bg).sum(2)
    # The floor shadow is a soft darkening; the subject has edges and colour.
    mask = diff > 0.16
    rows = np.where(mask.mean(1) > 0.004)[0]
    cols = np.where(mask.mean(0) > 0.004)[0]
    u0, u1 = cols[0] / w, (cols[-1] + 1) / w
    v0, v1 = rows[0] / h, (rows[-1] + 1) / h
    return im, (u0, u1, v0, v1)


def smart_uv(ob, margin=0.004):
    select_only(ob)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=margin)
    bpy.ops.object.mode_set(mode="OBJECT")


def bake_projection(ob, front, back, size, axis_u="x", axis_v="z", facing_axis=1):
    """
    Bake an orthographic projection of the front sheet (faces looking -Y) and the
    back sheet (faces looking +Y) into the object's UVs; sides blend the two.

    A texel takes colour only from a sheet that shows the SUBJECT there (the sheet's
    <name>_mask.png from sheet_bbox.py): where the drawn figure and the mesh disagree
    at the edges, the other sheet fills in instead of the studio background, and a
    texel neither sheet covers takes its neighbours' colour. With no back sheet
    (wings, guns) the front projects straight through to the far side.
    Returns the baked base-colour pixels as an (h, w, 4) float array.
    """
    smart_uv(ob)
    p = verts_np(ob)
    mn, mx = p.min(0), p.max(0)
    fim, fb = image_bbox(front)
    two = bool(back)
    bim, bb = image_bbox(back) if two else (fim, fb)

    def mask_of(path):
        mp = path[:-4] + "_mask.png"
        if os.path.exists(mp):
            im = bpy.data.images.load(mp, check_existing=True)
            im.colorspace_settings.name = "Non-Color"
            return im
        return None

    fmask = mask_of(front)
    bmask = mask_of(back) if two else fmask

    mat = bpy.data.materials.new(f"{ob.name}_bake")
    mat.use_nodes = True
    nt = mat.node_tree
    for n in list(nt.nodes):
        nt.nodes.remove(n)
    N = nt.nodes.new
    L = nt.links.new
    out = N("ShaderNodeOutputMaterial")
    emit = N("ShaderNodeEmission")
    L(emit.outputs[0], out.inputs[0])
    tc = N("ShaderNodeTexCoord")
    sep = N("ShaderNodeSeparateXYZ")
    L(tc.outputs["Object"], sep.inputs[0])
    ax = {"x": 0, "y": 1, "z": 2}

    def rng(src, a, b, c, d, clamp=False):
        m = N("ShaderNodeMapRange")
        m.clamp = clamp
        L(src, m.inputs["Value"])
        m.inputs["From Min"].default_value = a
        m.inputs["From Max"].default_value = b
        m.inputs["To Min"].default_value = c
        m.inputs["To Max"].default_value = d
        return m.outputs["Result"]

    def uv(bbox, mirror):
        u0, u1, v0, v1 = bbox
        iu, iv = ax[axis_u], ax[axis_v]
        comb = N("ShaderNodeCombineXYZ")
        L(rng(sep.outputs[iu], mn[iu], mx[iu], u1 if mirror else u0, u0 if mirror else u1), comb.inputs[0])
        L(rng(sep.outputs[iv], mn[iv], mx[iv], v0, v1), comb.inputs[1])
        return comb.outputs[0]

    def tex(img, co, interp="Cubic"):
        t = N("ShaderNodeTexImage")
        t.image = img
        t.extension = "CLIP"
        t.interpolation = interp
        L(co, t.inputs[0])
        return t.outputs["Color"]

    fuv, buv = uv(fb, False), uv(bb, two)
    f_col, b_col = tex(fim, fuv), tex(bim, buv)
    one = N("ShaderNodeValue")
    one.outputs[0].default_value = 1.0
    f_m = tex(fmask, fuv, "Linear") if fmask else one.outputs[0]
    b_m = tex(bmask, buv, "Linear") if bmask else one.outputs[0]
    geo = N("ShaderNodeNewGeometry")
    nsep = N("ShaderNodeSeparateXYZ")
    L(geo.outputs["Normal"], nsep.inputs[0])
    facing = rng(nsep.outputs[facing_axis], -0.2, 0.2, 0, 1, clamp=True)  # 0 = front sheet, 1 = back
    info = N("ShaderNodeCombineXYZ")
    L(facing, info.inputs[0])
    L(f_m, info.inputs[1])
    L(b_m, info.inputs[2])

    ob.data.materials.clear()
    ob.data.materials.append(mat)
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    sc.cycles.samples = 1
    sc.cycles.device = "CPU"
    sc.render.bake.margin = 12

    def bake(src, colour):
        img = bpy.data.images.new(f"{ob.name}_pass", size, size, alpha=False, float_buffer=not colour)
        if not colour:
            img.colorspace_settings.name = "Non-Color"
        t = N("ShaderNodeTexImage")
        t.image = img
        nt.nodes.active = t
        L(src, emit.inputs["Color"])
        select_only(ob)
        bpy.ops.object.bake(type="EMIT")
        a = np.array(img.pixels[:], dtype=np.float32).reshape(size, size, 4)
        bpy.data.images.remove(img)
        nt.nodes.remove(t)
        return a

    A = bake(f_col, True)[:, :, :3]
    B = bake(b_col, True)[:, :, :3]
    I = bake(info.outputs[0], False)[:, :, :3]
    bpy.data.materials.remove(mat)
    wb, mf, mb = I[:, :, 0], np.clip(I[:, :, 1], 0, 1), np.clip(I[:, :, 2], 0, 1)
    wf = 1 - wb
    den = mf * wf + mb * wb
    col = (A * (mf * wf)[..., None] + B * (mb * wb)[..., None]) / np.maximum(den, 1e-4)[..., None]
    either = mf + mb
    alt = (A * mf[..., None] + B * mb[..., None]) / np.maximum(either, 1e-4)[..., None]
    ok = den > 0.15
    use_alt = ~ok & (either > 0.15)
    col[use_alt] = alt[use_alt]
    valid = ok | use_alt
    log("projection", ob.name, "from the facing sheet", round(float(ok.mean()), 3), "other sheet", round(float(use_alt.mean()), 3), "filled", round(float((~valid).mean()), 3))
    # Texels neither sheet covers: spread colour in from valid neighbours.
    for _ in range(48):
        if valid.all():
            break
        acc = np.zeros_like(col)
        cnt = np.zeros(valid.shape, np.float32)
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            v = np.roll(valid, (dy, dx), (0, 1))
            acc += np.roll(col, (dy, dx), (0, 1)) * v[..., None]
            cnt += v
        grow = ~valid & (cnt > 0)
        col[grow] = acc[grow] / cnt[grow][:, None]
        valid = valid | grow
    pxs = np.ones((size, size, 4), np.float32)
    pxs[:, :, :3] = col
    return pxs


def glow_mask(px, kind):
    r, g, b = px[:, :, 0], px[:, :, 1], px[:, :, 2]
    if kind == "blue":
        # The seams and the cross glow cyan-blue: blue well over red, at least level with green.
        m = np.clip((b - r - 0.22) * 5, 0, 1) * np.clip((b - g + 0.06) * 8, 0, 1) * np.clip((b - 0.55) * 4, 0, 1)
    else:
        m = np.clip((r - np.maximum(g, b) - 0.25) * 4, 0, 1) * np.clip((r - 0.45) * 4, 0, 1)
    return m


def finish_material(ob, px, side, name):
    """Principled material with the baked colour and an emission map of the glow."""
    cfg = SIDES[side]
    h, w = px.shape[:2]
    base = bpy.data.images.new(f"{name}_base", w, h, alpha=False)
    base.pixels.foreach_set(px.ravel())
    base.file_format = "JPEG"
    em = glow_mask(px, cfg["glow"])
    epx = px.copy()
    epx[:, :, :3] *= em[:, :, None]
    epx[:, :, 3] = 1
    emi = bpy.data.images.new(f"{name}_glow", w, h, alpha=False)
    emi.pixels.foreach_set(epx.ravel())
    emi.file_format = "JPEG"
    for im in (base, emi):
        im.filepath_raw = os.path.join(WORK, f"{im.name}.jpg")
        im.save()
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    t1 = nt.nodes.new("ShaderNodeTexImage")
    t1.image = base
    nt.links.new(t1.outputs["Color"], bsdf.inputs["Base Color"])
    t2 = nt.nodes.new("ShaderNodeTexImage")
    t2.image = emi
    nt.links.new(t2.outputs["Color"], bsdf.inputs["Emission Color"])
    bsdf.inputs["Emission Strength"].default_value = 4.0
    bsdf.inputs["Metallic"].default_value = cfg["metal"]
    bsdf.inputs["Roughness"].default_value = cfg["rough"]
    ob.data.materials.clear()
    ob.data.materials.append(mat)
    log("material", name, "glow texels", int((em > 0.3).sum()))


# ---- the skeleton ------------------------------------------------------------

def bone_order(arm):
    order, seen = [], set()

    def visit(b):
        if b.name in seen:
            return
        if b.parent:
            visit(b.parent)
        seen.add(b.name)
        order.append(b)

    for b in arm.data.bones:
        visit(b)
    return order


def slice_pts(p, z, dz, xmin=None, xmax=None):
    m = (p[:, 2] > z - dz) & (p[:, 2] < z + dz)
    if xmin is not None:
        m &= p[:, 0] >= xmin
    if xmax is not None:
        m &= p[:, 0] <= xmax
    return p[m]


def landmarks(body):
    """Joint positions in world space, read off the A-pose mesh. Character faces -Y, its left is +X."""
    p = verts_np(body)
    H = p[:, 2].max()
    L = {}
    for s, tag in ((1, "Left"), (-1, "Right")):
        sx = p[:, 0] * s
        reach = sx.max()
        # The hand: the outermost part of an A-pose figure.
        hand = p[sx > reach - 0.09 * H]
        tip = hand[np.argmax(hand[:, 0] * s - hand[:, 2] * 0.35)]  # outermost and lowest
        hc = hand.mean(0)
        # The armpit: the top of the first band (from above) where the arm stands clear
        # of the torso for a good stretch. Gaps between pauldron spikes or horns last a
        # slice or two; the gap under an arm lasts the whole upper arm.
        step = 0.006 * H
        armpit = None
        # A short, stocky fighter (the gnome) has short arms close to the body:
        # no gap lasts 8% of its height, and the inner edge of its arm sits
        # near the hand. Only when the strict search finds nothing, try again
        # with a shorter stretch and a smaller margin.
        for band, margin in ((0.08, 0.1), (0.035, 0.04)):
            found = []
            for z in np.arange(0.9 * H, 0.35 * H, -step):
                sl = slice_pts(p, z, step)
                xs = np.sort(sl[:, 0] * s)
                xs = xs[xs > 0.03 * H]
                hit = None
                if len(xs) >= 4:
                    gaps = np.diff(xs)
                    i = int(np.argmax(gaps))
                    if gaps[i] > 0.018 * H and xs[i + 1] < reach - margin * H:
                        hit = (z, xs[i], xs[i + 1])
                found.append(hit)
            need = int(band * H / step)
            for i in range(len(found) - need):
                if all(found[j] is not None for j in range(i, i + need)):
                    armpit = found[i]
                    break
            if armpit is not None:
                break
        log("armpit", tag, None if armpit is None else round(armpit[0] / H, 3))
        za, torso_x, arm_x = armpit
        shoulder = np.array([s * (torso_x - 0.035 * H), 0.0, za + 0.055 * H])
        sh_sl = slice_pts(p, shoulder[2], 0.02 * H, *((torso_x * 0.5, torso_x + 0.05 * H) if s > 0 else (-torso_x - 0.05 * H, -torso_x * 0.5)))
        shoulder[1] = (sh_sl[:, 1].min() + sh_sl[:, 1].max()) / 2 if len(sh_sl) else 0
        # Knight's arm chain: shoulder->elbow 0.307, elbow->wrist 0.267, wrist->fingertips ~0.2.
        d = tip - shoulder
        elbow = shoulder + d * 0.397
        wrist = shoulder + d * 0.742
        L[f"{tag}Arm"] = shoulder
        L[f"{tag}ForeArm"] = elbow
        L[f"{tag}Hand"] = wrist
        L[f"{tag}HandEnd"] = tip
        # Feet: the lowest band on this side.
        foot = p[(p[:, 2] < 0.05 * H) & (sx > 0.02 * H)]
        ankle_band = p[(p[:, 2] > 0.05 * H) & (p[:, 2] < 0.1 * H) & (sx > 0.02 * H)]
        ax_ = ankle_band[:, 0].mean()
        ay = (ankle_band[:, 1].min() + ankle_band[:, 1].max()) / 2
        L[f"{tag}Foot"] = np.array([ax_, ay, 0.065 * H])
        toe_y = foot[:, 1].min()
        L[f"{tag}ToeBase"] = np.array([ax_, ay + (toe_y - ay) * 0.6, 0.02 * H])
        L[f"{tag}Toe_End"] = np.array([ax_, toe_y + 0.01 * H, 0.02 * H])
        L[f"{tag}ToeTip"] = np.array([ax_, toe_y - 0.02 * H, 0.02 * H])
        L[f"{tag}Shoulder"] = np.array([s * 0.05 * H, shoulder[1] - 0.005 * H, shoulder[2] + 0.025 * H])
    # Head height: the Knight's shoulders sit at 0.766 of the top of its head.
    sz = (L["LeftArm"][2] + L["RightArm"][2]) / 2
    top = sz / 0.766
    k = top / 2.171

    def mid_y(z, half=0.12):
        sl = slice_pts(p, z, 0.01 * H, -half * H, half * H)
        return (sl[:, 1].min() + sl[:, 1].max()) / 2 if len(sl) else 0.0

    def back_y(z, half=0.12):
        sl = slice_pts(p, z, 0.01 * H, -half * H, half * H)
        return sl[:, 1].max() if len(sl) else 0.0

    for name, kz in (("Hips", 1.187), ("Spine", 1.319), ("Spine1", 1.412), ("Spine2", 1.522), ("Neck", 1.759), ("Head", 1.86), ("HeadTop_End", 2.038), ("HeadTop_Tip", 2.171)):
        z = kz * k
        # The spine runs nearer the back than the front (armour and tabards hang in front).
        y = mid_y(z) * 0.5 + (back_y(z) - 0.09 * k) * 0.5 if name not in ("Head", "HeadTop_End", "HeadTop_Tip") else mid_y(z, 0.08)
        L[name] = np.array([0.0, y, z])
    for s, tag in ((1, "Left"), (-1, "Right")):
        hip_z = 1.138 * k
        leg = slice_pts(p, 0.35 * top, 0.02 * H, *((0.02 * H, None) if s > 0 else (None, -0.02 * H)))
        hx = leg[:, 0].mean() if len(leg) else s * 0.094 * k
        hip = np.array([hx * 0.92, L["Hips"][1], hip_z])
        ankle = L[f"{tag}Foot"]
        knee = hip + (ankle - hip) * 0.485
        knee[1] -= 0.02 * k  # bend direction: forward
        L[f"{tag}UpLeg"] = hip
        L[f"{tag}Leg"] = knee
    return L, top


def build_skeleton(body, side):
    """Import the Knight, fit its bones to the warrior, skin, then bake the Knight's T-pose as rest."""
    objs = bf.import_any(KNIGHT)
    arm = bf.armature_of(objs)
    arm.name = "Armature"
    for o in objs:
        if o.type == "MESH":
            bpy.data.objects.remove(o, do_unlink=True)
    for a in list(bpy.data.actions):
        bpy.data.actions.remove(a)
    if arm.animation_data:
        arm.animation_data.action = None
    knight_rot = {b.name: b.matrix_local.to_quaternion() for b in arm.data.bones}

    L, top = landmarks(body)
    inv = arm.matrix_world.inverted()
    W = lambda v: inv @ Vector((float(v[0]), float(v[1]), float(v[2])))
    select_only(arm)
    bpy.ops.object.mode_set(mode="EDIT")
    eb = arm.data.edit_bones
    # No fingers or eyes: a gauntlet is one piece, and nothing looks at them.
    for b in list(eb):
        n = b.name.replace("mixamorig:", "")
        if any(k in n for k in ("Thumb", "Index", "Middle", "Ring", "Pinky")) or n in ("LeftEye", "RightEye"):
            eb.remove(b)
    spans = {
        "Hips": ("Hips", "Spine"), "Spine": ("Spine", "Spine1"), "Spine1": ("Spine1", "Spine2"), "Spine2": ("Spine2", "Neck"),
        "Neck": ("Neck", "Head"), "Head": ("Head", "HeadTop_End"), "HeadTop_End": ("HeadTop_End", "HeadTop_Tip"),
    }
    for s in ("Left", "Right"):
        spans.update({
            f"{s}Shoulder": (f"{s}Shoulder", f"{s}Arm"), f"{s}Arm": (f"{s}Arm", f"{s}ForeArm"), f"{s}ForeArm": (f"{s}ForeArm", f"{s}Hand"),
            f"{s}Hand": (f"{s}Hand", f"{s}HandEnd"), f"{s}UpLeg": (f"{s}UpLeg", f"{s}Leg"), f"{s}Leg": (f"{s}Leg", f"{s}Foot"),
            f"{s}Foot": (f"{s}Foot", f"{s}ToeBase"), f"{s}ToeBase": (f"{s}ToeBase", f"{s}Toe_End"), f"{s}Toe_End": (f"{s}Toe_End", f"{s}ToeTip"),
        })
    for b in eb:
        b.use_connect = False
    for name, (h, t) in spans.items():
        b = eb.get(f"mixamorig:{name}")
        if b is None:
            continue
        b.head = W(L[h])
        b.tail = W(L[t])
    bpy.ops.object.mode_set(mode="OBJECT")

    # Skin.
    bpy.ops.object.select_all(action="DESELECT")
    body.select_set(True)
    arm.select_set(True)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.parent_set(type="ARMATURE_AUTO")
    unweighted = sum(1 for v in body.data.vertices if not any(x.weight > 0.01 for x in v.groups))
    log("skinned", side, "groups", len(body.vertex_groups), "vertices with no weight", unweighted, "of", len(body.data.vertices))

    # Pose every bone to the Knight's rest rotation (arms up into its T-pose), parents first.
    select_only(arm)
    bpy.ops.object.mode_set(mode="POSE")
    posed = {}
    for b in bone_order(arm):
        rest = b.matrix_local
        if b.parent:
            head = posed[b.parent.name] @ (b.parent.matrix_local.inverted() @ rest.translation)
        else:
            head = rest.translation.copy()
        M = Matrix.Translation(head) @ knight_rot[b.name].to_matrix().to_4x4()
        posed[b.name] = M
        arm.pose.bones[b.name].matrix = M
        bpy.context.view_layer.update()
    bpy.ops.object.mode_set(mode="OBJECT")
    # Bake that pose into the mesh, make it the rest pose, re-attach.
    select_only(body)
    mod = next(m for m in body.modifiers if m.type == "ARMATURE")
    bpy.ops.object.modifier_apply(modifier=mod.name)
    select_only(arm)
    bpy.ops.object.mode_set(mode="POSE")
    bpy.ops.pose.armature_apply(selected=False)
    bpy.ops.object.mode_set(mode="OBJECT")
    m = body.modifiers.new("Armature", "ARMATURE")
    m.object = arm
    worst = max((min(d, 2 * math.pi - d) for d in (b.matrix_local.to_quaternion().rotation_difference(knight_rot[b.name]).angle for b in arm.data.bones)), default=0)
    log("rest matches knight, worst bone off by", round(math.degrees(worst), 3), "deg")
    return arm, top


# ---- wings and gun -----------------------------------------------------------

def attach_wings(arm, side, H):
    cfg = SIDES[side]
    path = os.path.join(WORK, f"{side}-wings.glb")
    if not os.path.exists(path):
        log("no wings mesh", path)
        return
    w = load_part(path, f"Wing{cfg['wing_kind']}")
    decimate(w, 14000)
    # Wings were drawn from behind: span on X, height on Z, thin on Y.
    p = verts_np(w)
    span = p[:, 0].max() - p[:, 0].min()
    k = cfg["wing_span"] * H / span
    w.scale = (k, k, k)
    bf.apply_transform(w)
    px = bake_projection(w, os.path.join(WORK, f"{side}-wings.png"), None, 1024, facing_axis=1)
    finish_material(w, px, side, f"Wing{cfg['wing_kind']}Mat")
    shade_smooth(w)
    # The sheet shows the wings from behind; the generator read it as a front view.
    # Turn them so the drawn side faces backwards, where the camera sees it.
    w.rotation_euler = (0, 0, math.pi)
    bf.apply_transform(w)
    # Split at the spine: each half rides its own bone so the game can flap them.
    p = verts_np(w)
    spine = bf.pose_world(arm, "mixamorig:Spine2").translation
    body_back = spine.y + 0.16 * H
    halves = []
    for s, tag in ((1, "L"), (-1, "R")):
        select_only(w)
        bpy.ops.object.duplicate()
        h = bpy.context.view_layer.objects.active
        bf.delete_verts(h, [v.co.x * s < -0.01 * H for v in h.data.vertices])
        h.name = f"Wing{cfg['wing_kind']}{tag}"
        halves.append((s, tag, h))
    bpy.data.objects.remove(w, do_unlink=True)
    for s, tag, h in halves:
        pz = verts_np(h)
        # Mount the wing root (its inner edge, centre height) between the shoulder blades.
        root_local = np.array([0.0, (pz[:, 1].min() + pz[:, 1].max()) / 2, (pz[:, 2].min() + pz[:, 2].max()) / 2])
        h.location = (-root_local[0], body_back - root_local[1], spine.z + 0.04 * H - root_local[2])
        bf.apply_transform(h)
        # Swept back about the wing root, as before: the over-the-shoulder camera sees past them.
        pivot = Vector((s * 0.06 * H, body_back, spine.z + 0.04 * H))
        bpy.context.scene.cursor.location = pivot
        select_only(h)
        bpy.ops.object.origin_set(type="ORIGIN_CURSOR")
        h.rotation_euler = (math.radians(-8), 0, s * math.radians(30))
        bf.apply_transform(h)
        bone = f"wing.{tag}"
        bf.add_bone(arm, bone, "mixamorig:Spine2", pivot, pivot + Vector((s * 0.2 * H, 0, 0)))
        bf.skin_to(h, arm, bone)


def attach_gun(arm, side, H):
    cfg = SIDES[side]
    path = os.path.join(WORK, f"{side}-gun.glb")
    g = load_part(path, "RifleBody")
    decimate(g, 9000)
    # Drawn side-on, barrel to the right: length on X, height on Z.
    p = verts_np(g)
    length = p[:, 0].max() - p[:, 0].min()
    k = cfg["gun_len"] * H / length
    g.scale = (k, k, k)
    bf.apply_transform(g)
    px = bake_projection(g, os.path.join(WORK, f"{side}-gun.png"), None, 1024, facing_axis=1)
    finish_material(g, px, side, f"RifleBody{side.title()}")
    shade_smooth(g)
    p = verts_np(g)
    mn, mx = p.min(0), p.max(0)
    Lg = mx[0] - mn[0]
    # The pistol grip sits ~38% from the back of the stock, under the receiver.
    grip = np.array([mn[0] + 0.38 * Lg, (mn[1] + mx[1]) / 2, mn[2] + 0.42 * (mx[2] - mn[2])])
    g.location = (-grip[0], -grip[1], -grip[2])
    bf.apply_transform(g)

    # Hold it the way the Knight holds a rifle in "idle aiming": raw clip, exact on this rest pose.
    aim = bf.import_any(os.path.join(bf.MIXAMO, bf.CLIPS["idle_aim"]))
    act = bf.armature_of(aim).animation_data.action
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
    rh = bf.pose_world(arm, "mixamorig:RightHand")
    lh = bf.pose_world(arm, "mixamorig:LeftHand")
    # The rest rotations are the Knight's exactly, so this line is the Knight's too:
    # forward, turned ~30 degrees the way Mixamo's aim stance turns the torso.
    fwd = lh.translation - rh.translation
    fwd.z *= 0.35
    fwd.normalize()
    up = Vector((0, 0, 1))
    side_v = fwd.cross(up).normalized()
    up = side_v.cross(fwd).normalized()
    hand_fwd = (rh.to_3x3() @ Vector((0, 1, 0))).normalized()
    grip_w = rh.translation + hand_fwd * 0.05 * H
    R = Matrix(((fwd.x, side_v.x, up.x, grip_w.x), (fwd.y, side_v.y, up.y, grip_w.y), (fwd.z, side_v.z, up.z, grip_w.z), (0, 0, 0, 1)))
    rel = rh.inverted() @ R
    arm.animation_data.action = None
    bpy.data.actions.remove(act)
    bpy.context.scene.frame_set(0)
    for pb in arm.pose.bones:
        pb.matrix_basis = Matrix.Identity(4)
    bpy.context.view_layer.update()
    place = bf.pose_world(arm, "mixamorig:RightHand") @ rel
    g.matrix_world = place
    bf.apply_transform(g)
    bf.skin_to(g, arm, "mixamorig:RightHand")
    tip = place @ Vector((mx[0] - grip[0], 0, (mn[2] + mx[2]) / 2 - grip[2] + 0.02 * H))
    ahead = place.to_3x3() @ Vector((1, 0, 0))
    bf.add_bone(arm, "muzzle", "mixamorig:RightHand", tip, tip + ahead.normalized() * 0.08)


# ---- one warrior -------------------------------------------------------------

def build_warrior(side):
    cfg = SIDES[side]
    bf.reset()
    body = load_part(os.path.join(WORK, f"{side}-mesh.glb"), f"Warrior{side.title()}")
    if cfg.get("turn"):
        body.rotation_euler = (0, 0, math.radians(cfg["turn"]))
        bf.apply_transform(body)
    fit_height(body, cfg["height"])
    decimate(body, cfg["faces"])
    px = bake_projection(body, os.path.join(WORK, f"{side}-front.png"), os.path.join(WORK, f"{side}-back.png"), 2048)
    finish_material(body, px, side, f"Warrior{side.title()}Mat")
    shade_smooth(body)
    arm, top = build_skeleton(body, side)
    attach_wings(arm, side, cfg["height"])
    attach_gun(arm, side, cfg["height"])
    for o in list(bpy.data.objects):
        if o.type not in ("MESH", "ARMATURE"):
            bpy.data.objects.remove(o, do_unlink=True)
    bpy.ops.outliner.orphans_purge(do_recursive=True)
    os.makedirs(OUT, exist_ok=True)
    path = os.path.join(OUT, f"warrior-{side}.gltf")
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
    blend = os.path.join(WORK, f"warrior-{side}.blend")
    bpy.ops.wm.save_as_mainfile(filepath=blend)
    tris = sum(len(o.data.polygons) for o in bpy.data.objects if o.type == "MESH")
    info = {"warrior": side, "height": cfg["height"], "headTop": round(top, 3), "tris": tris,
            "meshes": [o.name for o in bpy.data.objects if o.type == "MESH"], "bones": len(arm.data.bones)}
    print("BUILT", json.dumps(info), flush=True)
    return blend


if __name__ == "__main__":
    blends = {}
    for side in ("angel", "demon"):
        if side in WANT:
            blends[side] = build_warrior(side)
    if "moves" in WANT:
        bf.sample_clips()
        for side in ("angel", "demon"):
            blend = os.path.join(WORK, f"warrior-{side}.blend")
            if os.path.exists(blend):
                bf.BODY_FILES[f"warrior-{side}"] = blend
                bf.build_moves(f"warrior-{side}")
