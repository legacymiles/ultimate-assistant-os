# ---------------------------------------------------------------------------
# The effect library: rubble, dust, fire, glass and cloth, made in Blender.
#
# Shapes drawn in code read as cartoon however well they move. An editor lays
# real plates into a shot, so these ARE plates: modelled, simulated and
# path-traced once here, with alpha, motion blur and no background. The
# compositor (plates.py) then lights them from the shot they land in.
#
#   blender -b --factory-startup -P build.py -- <element> <variant> <outdir> [--frames a:b] [--scale 0.5]
#
# Frames are PNG with alpha; pack.py turns a folder of them into one small video.
# ---------------------------------------------------------------------------
import math
import os
import random
import sys

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector, noise

argv = sys.argv[sys.argv.index("--") + 1:]
KIND, VAR, OUT = argv[0], int(argv[1]), argv[2]
opt = {argv[i]: argv[i + 1] for i in range(3, len(argv) - 1) if argv[i].startswith("--")}
SCALE = float(opt.get("--scale", 1))
FPS = 24
R = random.Random(VAR * 977 + sum(map(ord, KIND)))

for o in list(bpy.data.objects):
    bpy.data.objects.remove(o, do_unlink=True)
sc = bpy.context.scene


def setup(n, samples=48, w=1280, h=720, blur=0.55):
    sc.render.engine = "CYCLES"
    p = bpy.context.preferences.addons["cycles"].preferences
    for kind in ("OPTIX", "CUDA"):
        try:
            p.compute_device_type = kind
            p.get_devices()
            for d in p.devices:
                d.use = d.type == kind
            if any(d.use for d in p.devices):
                sc.cycles.device = "GPU"
                break
        except TypeError:
            pass
    c = sc.cycles
    c.samples, c.use_adaptive_sampling, c.adaptive_threshold = samples, True, 0.04
    c.use_denoising = True
    c.max_bounces, c.transparent_max_bounces = 5, 16
    sc.render.use_persistent_data = True
    sc.render.film_transparent = True
    sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage = w, h, int(100 * SCALE)
    sc.render.fps = FPS
    sc.render.use_motion_blur, sc.render.motion_blur_shutter = blur > 0, blur
    sc.render.image_settings.file_format = "PNG"
    sc.render.image_settings.color_mode = "RGBA"
    sc.render.image_settings.compression = 20
    sc.view_settings.view_transform = "Standard"
    sc.frame_start, sc.frame_end = 1, n
    cam = bpy.data.cameras.new("cam")
    co = bpy.data.objects.new("cam", cam)
    sc.collection.objects.link(co)
    cam.lens = 35
    co.location = (0, -10, 0)
    co.rotation_euler = (math.pi / 2, 0, 0)
    sc.camera = co
    return co


def world(v=0.25, col=(0.8, 0.88, 1)):
    w = bpy.data.worlds.new("w")
    sc.world = w
    w.use_nodes = True
    b = next(n for n in w.node_tree.nodes if n.type == "BACKGROUND")
    b.inputs[0].default_value, b.inputs[1].default_value = (*col, 1), v


def area(loc, size, power, col=(1, 1, 1), at=(0, 0, 0)):
    l = bpy.data.lights.new("a", "AREA")
    l.energy, l.size, l.color = power, size, col
    o = bpy.data.objects.new("a", l)
    o.location = loc
    o.rotation_euler = (Vector(at) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
    sc.collection.objects.link(o)
    return o


def linear(ob):
    """Constant speed between keys: gravity is already in the keys."""
    a = ob.animation_data and ob.animation_data.action
    if not a:
        return
    curves = getattr(a, "fcurves", None)
    if curves is None or not len(curves):
        curves = [fc for la in a.layers for st in la.strips for cb in st.channelbags for fc in cb.fcurves]
    for fc in curves:
        for k in fc.keyframe_points:
            k.interpolation = "LINEAR"


# ----- rubble ------------------------------------------------------------------

def concrete():
    """Broken concrete: pale dusty skin, darker aggregate showing, no two faces the same."""
    m = bpy.data.materials.new("concrete")
    m.use_nodes = True
    t = m.node_tree
    b = next(n for n in t.nodes if n.type == "BSDF_PRINCIPLED")
    b.inputs["Roughness"].default_value = 0.93
    g = t.nodes.new("ShaderNodeNewGeometry")
    info = t.nodes.new("ShaderNodeObjectInfo")
    co = t.nodes.new("ShaderNodeTexCoord")
    n1 = t.nodes.new("ShaderNodeTexNoise")
    n1.inputs["Scale"].default_value, n1.inputs["Detail"].default_value, n1.inputs["Roughness"].default_value = 3.2, 9, 0.68
    v = t.nodes.new("ShaderNodeTexVoronoi")
    v.inputs["Scale"].default_value = 11
    r1 = t.nodes.new("ShaderNodeValToRGB")
    r1.color_ramp.elements[0].position, r1.color_ramp.elements[1].position = 0.3, 0.72
    r1.color_ramp.elements[0].color, r1.color_ramp.elements[1].color = (0.10, 0.092, 0.085, 1), (0.40, 0.375, 0.345, 1)
    stone = t.nodes.new("ShaderNodeValToRGB")
    stone.color_ramp.elements[0].position, stone.color_ramp.elements[1].position = 0.16, 0.26
    stone.color_ramp.elements[0].color, stone.color_ramp.elements[1].color = (0.42, 0.40, 0.38, 1), (1, 1, 1, 1)
    mul = t.nodes.new("ShaderNodeMix")
    mul.data_type, mul.blend_type = "RGBA", "MULTIPLY"
    rgba = [s for s in mul.inputs if s.type == "RGBA"]
    mul.inputs[0].default_value = 0.55
    hs = t.nodes.new("ShaderNodeHueSaturation")
    mr = t.nodes.new("ShaderNodeMapRange")
    mr.inputs["To Min"].default_value, mr.inputs["To Max"].default_value = 0.6, 1.25
    bump = t.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value, bump.inputs["Distance"].default_value = 0.55, 0.06
    n2 = t.nodes.new("ShaderNodeTexNoise")
    n2.inputs["Scale"].default_value, n2.inputs["Detail"].default_value = 16, 8
    L = t.links.new
    for n in (n1, v, n2):
        L(co.outputs["Object"], n.inputs["Vector"])
    L(n1.outputs[0], r1.inputs[0])
    L(v.outputs["Distance"], stone.inputs[0])
    L(r1.outputs[0], rgba[0])
    L(stone.outputs[0], rgba[1])
    L(next(s for s in mul.outputs if s.type == "RGBA"), hs.inputs["Color"])
    L(info.outputs["Random"], mr.inputs["Value"])
    L(mr.outputs[0], hs.inputs["Value"])
    L(hs.outputs[0], b.inputs["Base Color"])
    L(n2.outputs[0], bump.inputs["Height"])
    L(bump.outputs[0], b.inputs["Normal"])
    return m


def chunk(i, fine):
    """A piece broken off something bigger: a block cut by random planes, its faces rough, its edges chipped."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=2)
    st = Vector((1, R.uniform(0.55, 0.95), R.uniform(0.35, 0.8)))
    for v in bm.verts:
        v.co = Vector((v.co.x * st.x, v.co.y * st.y, v.co.z * st.z))
    for _ in range(R.randint(6, 11)):
        n = Vector((R.gauss(0, 1), R.gauss(0, 1), R.gauss(0, 1))).normalized()
        d = R.uniform(0.42, 0.85)
        res = bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=n * d, plane_no=n, clear_outer=True)
        edges = [e for e in res["geom_cut"] if isinstance(e, bmesh.types.BMEdge)]
        if edges:
            bmesh.ops.holes_fill(bm, edges=edges)
    bmesh.ops.triangulate(bm, faces=bm.faces[:])
    for _ in range(5 if fine else 3):
        long = [e for e in bm.edges if e.calc_length() > (0.09 if fine else 0.25)]
        if not long:
            break
        bmesh.ops.subdivide_edges(bm, edges=long, cuts=1)
        bmesh.ops.triangulate(bm, faces=bm.faces[:])
    bm.normal_update()
    off = Vector((i * 3.7, i * 1.9, 0))
    for v in bm.verts:
        p = v.co + off
        a = noise.fractal(p * 1.7, 0.8, 2.1, 5) * 0.11 + noise.fractal(p * 6, 0.7, 2.2, 4) * 0.035
        chip = max(0, noise.noise(p * 3.1) - 0.25) * 0.22 * min(1, v.co.length)
        v.co += v.normal * (a - chip)
    me = bpy.data.meshes.new(f"chunk{i}")
    bm.to_mesh(me)
    bm.free()
    for p in me.polygons:
        p.use_smooth = True
    try:
        me.set_sharp_from_angle(angle=math.radians(32))
    except AttributeError:
        pass
    return me


def debris():
    n = 40
    setup(n, 40)
    world(0.16)
    area((-7, -3, 7), 3.5, 1500, (1, 0.97, 0.92))
    area((8, 5, 3), 4, 650, (0.86, 0.93, 1))
    mat = concrete()
    big = [chunk(i, True) for i in range(9)]
    small = [chunk(i + 20, False) for i in range(8)]
    for me in big + small:
        me.materials.append(mat)
    # The blast comes out of a wall 2 m behind the subject and towards the lens.
    cone = (0.9, 0.62, 1.15)[VAR % 3]
    lift = (2.6, 3.4, 1.6)[VAR % 3]
    for i in range(760):
        t = R.random()
        s = 0.010 + 0.34 * t ** 26 + 0.05 * R.random() ** 5
        o = bpy.data.objects.new("c", R.choice(big if s > 0.075 else small))
        o.scale = (s, s, s)
        a = R.uniform(0, math.tau)
        rad = abs(R.gauss(0, cone))
        sp = R.gammavariate(3.2, 2.5) * (1.25 - min(0.75, s * 2.6))
        d = Vector((math.cos(a) * rad, -R.uniform(0.1, 1.0), math.sin(a) * rad * 0.8 + 0.15)).normalized()
        v = d * sp + Vector((0, 0, lift * R.uniform(0.3, 1)))
        p0 = Vector((R.gauss(0, 0.35), 1.6 + R.uniform(-0.3, 0.3), R.gauss(0, 0.3)))
        w = Vector((R.gauss(0, 1), R.gauss(0, 1), R.gauss(0, 1))) * (6.5 if s < 0.08 else 3.0)
        r0 = Euler((R.uniform(0, 6), R.uniform(0, 6), R.uniform(0, 6)))
        o.rotation_euler = r0
        delay = R.random() ** 3 * 0.12
        sc.collection.objects.link(o)
        drag = 1.7 if s < 0.05 else 0.8
        for f in range(0, n + 2):
            u = max(0.0, (f - 1) / FPS - delay)
            k = (1 - math.exp(-drag * u)) / drag
            o.location = p0 + v * k + Vector((0, 0, -4.9 * u * u))
            o.rotation_euler = (r0.x + w.x * u, r0.y + w.y * u, r0.z + w.z * u)
            o.keyframe_insert("location", frame=f)
            o.keyframe_insert("rotation_euler", frame=f)
        linear(o)
    return n


# ----- dust and fire (simulated) -------------------------------------------------

def gas(size, loc, res, frames, **kw):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc)
    d = bpy.context.object
    d.scale = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    m = d.modifiers.new("f", "FLUID")
    m.fluid_type = "DOMAIN"
    s = m.domain_settings
    s.domain_type, s.resolution_max = "GAS", int(res)
    s.use_noise = False
    s.use_adaptive_domain = False
    s.cache_type = "ALL"
    s.cache_directory = os.path.join(OUT, "cache")
    s.cache_frame_start, s.cache_frame_end = 1, frames
    s.vorticity = kw.get("vorticity", 0.25)
    s.alpha, s.beta = kw.get("weight", 0.0), kw.get("heat", 0.0)
    s.use_dissolve_smoke, s.dissolve_speed = kw.get("dissolve", 0) > 0, max(1, kw.get("dissolve", 0))
    s.time_scale = kw.get("speed", 1.0)
    for a in ("front", "back", "left", "right", "top", "bottom"):
        setattr(s, f"use_collision_border_{a}", False)
    if "burn" in kw:
        s.burning_rate, s.flame_smoke, s.flame_vorticity = kw["burn"], kw.get("soot", 0.3), 0.6
        s.flame_max_temp, s.flame_ignition = 2.6, 1.3
    return d


def source(ob, kind="SMOKE", until=None, push=(0, 0, 0), normal=0.0, density=1.0, fuel=1.0, rough=None):
    m = ob.modifiers.new("f", "FLUID")
    m.fluid_type = "FLOW"
    s = m.flow_settings
    s.flow_type, s.flow_behavior = kind, "INFLOW"
    s.density, s.temperature, s.fuel_amount = density, 1.0, fuel
    s.use_initial_velocity = True
    s.velocity_coord, s.velocity_normal = push, normal
    s.surface_distance = 0.6
    if rough:
        t = bpy.data.textures.new("n", "CLOUDS")
        t.noise_scale, t.noise_depth, t.contrast = rough, 3, 2.6
        s.use_texture, s.noise_texture, s.texture_size, s.texture_offset = True, t, 1.0, 0.0
        s.keyframe_insert("texture_offset", frame=1)
        s.texture_offset = 6.0
        s.keyframe_insert("texture_offset", frame=80)
    if until:
        s.use_inflow = True
        s.keyframe_insert("use_inflow", frame=1)
        s.use_inflow = False
        s.keyframe_insert("use_inflow", frame=until)
    ob.hide_render = True
    return s


def bake(d):
    bpy.context.view_layer.objects.active = d
    with bpy.context.temp_override(object=d, active_object=d, selected_objects=[d]):
        print("BAKE", bpy.ops.fluid.bake_all(), flush=True)


def volume(d, density, colour=(0.8, 0.76, 0.7), fire=0.0, aniso=0.25):
    m = bpy.data.materials.new("v")
    m.use_nodes = True
    t = m.node_tree
    t.nodes.clear()
    o = t.nodes.new("ShaderNodeOutputMaterial")
    v = t.nodes.new("ShaderNodeVolumePrincipled")
    v.inputs["Color"].default_value = (*colour, 1)
    v.inputs["Anisotropy"].default_value = aniso
    a = t.nodes.new("ShaderNodeAttribute")
    a.attribute_name = "density"
    # Thin edges and solid hearts: dust is clumps, not a grey balloon.
    r = t.nodes.new("ShaderNodeMath")
    r.operation, r.inputs[1].default_value = "POWER", 1.5
    k = t.nodes.new("ShaderNodeMath")
    k.operation, k.inputs[1].default_value = "MULTIPLY", density
    L = t.links.new
    L(a.outputs["Fac"], r.inputs[0])
    L(r.outputs[0], k.inputs[0])
    v.inputs["Density Attribute"].default_value = ""
    L(k.outputs[0], v.inputs["Density"])
    if fire:
        f = t.nodes.new("ShaderNodeAttribute")
        f.attribute_name = "flame"
        ramp = t.nodes.new("ShaderNodeValToRGB")
        e = ramp.color_ramp.elements
        e[0].position, e[0].color = 0.02, (0, 0, 0, 1)
        e[1].position, e[1].color = 1.0, (1.0, 0.72, 0.30, 1)
        for pos, col in ((0.14, (0.10, 0.006, 0.0, 1)), (0.34, (0.75, 0.085, 0.006, 1)), (0.62, (1.0, 0.34, 0.05, 1))):
            q = e.new(pos)
            q.color = col
        g = t.nodes.new("ShaderNodeMath")
        g.operation, g.inputs[1].default_value = "MULTIPLY", fire
        L(f.outputs["Fac"], ramp.inputs[0])
        L(ramp.outputs[0], v.inputs["Emission Color"])
        L(f.outputs["Fac"], g.inputs[0])
        L(g.outputs[0], v.inputs["Emission Strength"])
    L(v.outputs[0], o.inputs["Volume"])
    d.data.materials.append(m)
    sc.cycles.volume_step_rate = 1.0
    sc.cycles.volume_bounces = 2
    sc.cycles.volume_max_steps = 256


def dust():
    """A wall giving way: a fast lumpy burst that stalls, curls and hangs."""
    n = 60
    setup(n, 40, 960, 540, 0.4)
    world(0.35)
    area((-7, -3, 6), 3, 1500, (1, 0.96, 0.9))
    area((7, 3, 2), 4, 500, (0.85, 0.92, 1))
    d = gas((11, 4.6, 6.6), (0, 0.4, 0.3), 116, n, vorticity=0.4, weight=0.05, heat=0.02, dissolve=95)
    for i in range(15):
        a = i * math.tau / 15 + R.uniform(-0.5, 0.5)
        far = R.uniform(0.2, 1.5)
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=3, radius=R.uniform(0.14, 0.5), location=(math.cos(a) * far * 1.3, 0.8 + R.uniform(-0.5, 0.5), math.sin(a) * far * 0.8))
        sp = R.uniform(5, 26)
        source(bpy.context.object, until=R.choice((4, 6, 9, 13)), push=(math.cos(a) * sp, -R.uniform(0, 5), math.sin(a) * sp * 0.62 + 1.2), normal=1.2, rough=0.4)
    bake(d)
    volume(d, 9)
    return n


def fall():
    """Dust let go by the ceiling: thin curtains and trickles, sinking."""
    n = 72
    setup(n, 40, 960, 540, 0.4)
    world(0.35)
    area((-6, -3, 6), 3, 1300, (1, 0.96, 0.9))
    area((7, 3, 2), 4, 500, (0.85, 0.92, 1))
    d = gas((11, 2.4, 6.6), (0, 0.4, 0.2), 116, n, vorticity=0.35, weight=-0.9, dissolve=80)
    for i in range(9):
        bpy.ops.mesh.primitive_cube_add(size=1, location=(R.uniform(-5, 5), 0.4 + R.uniform(-0.4, 0.4), 3.2))
        bpy.context.object.scale = (R.uniform(0.15, 0.9), 0.14, 0.08)
        source(bpy.context.object, until=R.randint(6, 26), push=(R.uniform(-0.3, 0.3), 0, -R.uniform(3.5, 7)), rough=0.14, density=0.8)
    bake(d)
    volume(d, 11)
    return n


def fire():
    """0: a line of flame along the ground. 1: a fuel burst."""
    burst = VAR == 1
    n = 60 if burst else 96
    setup(n, 32, 960, 540, 0.35)
    world(0.0)
    sc.render.film_transparent = False  # fire is light, not a surface: filmed on black and added to the shot
    d = gas((11, 3, 6.4), (0, 0.2, 0.25), int(opt.get("--res", 128)), n, vorticity=0.35, weight=0.2, heat=1.6 if burst else 2.6, dissolve=24 if burst else 0, burn=0.85 if burst else 0.32, soot=0.55 if burst else 0.12)
    if burst:
        for i in range(6):
            a = R.uniform(0, math.tau)
            bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=3, radius=R.uniform(0.25, 0.5), location=(math.cos(a) * 0.5, 0.2, -1.2 + math.sin(a) * 0.3))
            source(bpy.context.object, "BOTH", until=R.choice((4, 6, 7)), push=(math.cos(a) * R.uniform(2, 6), -0.5, R.uniform(2, 6)), normal=1.2, fuel=1.6, rough=0.2)
    else:
        bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0.2, -2.75))
        bpy.context.object.scale = (10.4, 0.34, 0.1)
        source(bpy.context.object, "FIRE", push=(0, 0, 2.6), fuel=1.7, rough=0.55)
    bake(d)
    volume(d, 9 if burst else 2.5, (0.10, 0.09, 0.085), fire=26 if burst else float(opt.get("--glow", 3)), aniso=0)
    return n


# ----- cloth ---------------------------------------------------------------------

def silk():
    """Long satin in slow air: folds that travel, light sliding along them. Loops."""
    n = 120
    setup(n, 48, 1280, 720, 0.4)
    world(0.10, (1, 1, 1))
    area((-6, -4, 6), 2.2, 520)
    area((7, 2, 4), 2.5, 900, (1, 0.97, 0.95))
    area((0, -7, -4), 5, 60)
    m = bpy.data.materials.new("satin")
    m.use_nodes = True
    b = next(x for x in m.node_tree.nodes if x.type == "BSDF_PRINCIPLED")
    b.inputs["Base Color"].default_value = (0.72, 0.70, 0.69, 1)
    b.inputs["Roughness"].default_value = 0.27
    b.inputs["Anisotropic"].default_value = 0.75
    b.inputs["Sheen Weight"].default_value = 0.35
    b.inputs["Transmission Weight"].default_value = 0.0
    NX, NY = 420, 64
    bands = [(1.35, 1.6, 0.62, 0.0), (-1.75, -0.6, 0.85, 2.1)] if VAR == 0 else [(0.4, 1.4, 1.05, 4.0)]
    made = []
    for k, (z0, y0, half, ph) in enumerate(bands):
        me = bpy.data.meshes.new("silk")
        me.from_pydata([(0, 0, 0)] * (NX * NY), [], [(j * NX + i, j * NX + i + 1, (j + 1) * NX + i + 1, (j + 1) * NX + i) for j in range(NY - 1) for i in range(NX - 1)])
        for p in me.polygons:
            p.use_smooth = True
        me.materials.append(m)
        o = bpy.data.objects.new("silk", me)
        sc.collection.objects.link(o)
        made.append((me, z0, y0, half, ph))

    def pose(scene, *_):
        T = (scene.frame_current - 1 + scene.frame_subframe) / n * math.tau
        c, s = math.cos(T), math.sin(T)
        for me, z0, y0, half, ph in made:
            co = []
            for j in range(NY):
                v = j / (NY - 1) * 2 - 1
                for i in range(NX):
                    x = (i / (NX - 1) * 2 - 1) * 9.5
                    a = x * 0.55 + ph
                    z = z0 + 0.62 * math.sin(a - T) + 0.2 * math.sin(a * 2.3 + 2 * T + ph)
                    y = y0 + 0.75 * math.cos(a * 0.8 - T + 1) + 0.22 * math.sin(a * 2.9 - 2 * T)
                    tw = 0.75 * math.sin(a * 0.62 - T + ph) + 0.35
                    # Folds run along the cloth and drift across it; loop-safe because time only enters as a circle.
                    q = Vector((x * 0.36 + c * 0.55, v * 1.5 + ph * 3, s * 0.55))
                    fold = noise.noise(q * 1.5) * 0.34 + noise.noise(q * 3.4) * 0.13 + 0.07 * math.sin(v * 13 + noise.noise(q * 1.1) * 7)
                    w = half * (1 + 0.28 * math.sin(a * 1.1 + T)) * v
                    co += [x + 0.12 * fold, y + w * math.sin(tw) + fold * math.cos(tw), z + w * math.cos(tw) - fold * math.sin(tw)]
            me.vertices.foreach_set("co", co)
            me.update()
    bpy.app.handlers.frame_change_post.append(pose)
    sc.render.use_motion_blur = False
    return n


# ----- glass ---------------------------------------------------------------------

def glass():
    """
    Broken glass as light only: the glints and the thin bright edges of a few
    hundred splinters going past the lens. Screened over the shot, so the glass
    itself stays clear, which is what makes it glass.
    """
    n = 36
    setup(n, 40, 1280, 720, 0.5)
    # A dark studio with narrow bright windows all round: a turning splinter is black, then blinding, then black.
    world(1.0)
    t = sc.world.node_tree
    bg = next(x for x in t.nodes if x.type == "BACKGROUND")
    tc, no, rp = t.nodes.new("ShaderNodeTexCoord"), t.nodes.new("ShaderNodeTexNoise"), t.nodes.new("ShaderNodeValToRGB")
    no.inputs["Scale"].default_value, no.inputs["Detail"].default_value = 2.6, 1
    rp.color_ramp.elements[0].position, rp.color_ramp.elements[1].position = 0.56, 0.62
    rp.color_ramp.elements[0].color, rp.color_ramp.elements[1].color = (0.02, 0.024, 0.03, 1), (3.2, 3.5, 3.8, 1)
    t.links.new(tc.outputs["Generated"], no.inputs["Vector"])
    t.links.new(no.outputs[0], rp.inputs[0])
    t.links.new(rp.outputs[0], bg.inputs[0])
    m = bpy.data.materials.new("glint")
    m.use_nodes = True
    b = next(x for x in m.node_tree.nodes if x.type == "BSDF_PRINCIPLED")
    b.inputs["Base Color"].default_value = (0.55, 0.6, 0.62, 1)
    b.inputs["Metallic"].default_value = 1
    b.inputs["Roughness"].default_value = 0.04
    shapes = []
    for i in range(14):
        bm = bmesh.new()
        k = R.randint(3, 5)
        an = sorted(R.uniform(0, math.tau) for _ in range(k))
        vs = [bm.verts.new((math.cos(a) * R.uniform(0.4, 1), math.sin(a) * R.uniform(0.25, 1), 0)) for a in an]
        try:
            f = bm.faces.new(vs)
        except ValueError:
            continue
        ex = bmesh.ops.extrude_face_region(bm, geom=[f])
        for v in ex["geom"]:
            if isinstance(v, bmesh.types.BMVert):
                v.co.z += 0.06
        bm.normal_update()
        me = bpy.data.meshes.new("s")
        bm.to_mesh(me)
        bm.free()
        me.materials.append(m)
        shapes.append(me)
    for i in range(1500):
        o = bpy.data.objects.new("s", R.choice(shapes))
        s = 0.008 + 0.028 * R.random() ** 2 + 0.16 * R.random() ** 18
        o.scale = (s, s, s)
        a = R.uniform(0, math.tau)
        rad = 5.2 * R.random() ** 0.8
        p0 = Vector((math.cos(a) * rad, R.uniform(-0.2, 0.4), math.sin(a) * rad * 0.56))
        v = Vector((math.cos(a) * R.uniform(0.3, 3), -R.gammavariate(2.2, 1.7), math.sin(a) * R.uniform(0.2, 2) + 0.6))
        w = Vector((R.gauss(0, 7), R.gauss(0, 7), R.gauss(0, 7)))
        lag = rad / 60
        sc.collection.objects.link(o)
        for f in range(0, n + 2):
            u = max(0.0, (f - 1) / FPS - lag)
            o.location = p0 + v * u + Vector((0, 0, -4.9 * u * u))
            o.rotation_euler = (w.x * u + i, w.y * u, w.z * u)
            o.keyframe_insert("location", frame=f)
            o.keyframe_insert("rotation_euler", frame=f)
        linear(o)
    return n


# ----- things in the air: variant 0 hangs behind the performer, variant 1 in front ----------

def place_sky(name, strength=1.0, turn=0.0):
    """One of the captured places that ship with Blender: real windows, streets and skies in the reflections."""
    world(strength)
    t = sc.world.node_tree
    bg = next(x for x in t.nodes if x.type == "BACKGROUND")
    im = t.nodes.new("ShaderNodeTexEnvironment")
    im.image = bpy.data.images.load(os.path.join(bpy.utils.resource_path("LOCAL"), "datafiles", "studiolights", "world", name + ".exr"))
    tc, mp = t.nodes.new("ShaderNodeTexCoord"), t.nodes.new("ShaderNodeMapping")
    mp.inputs["Rotation"].default_value = (0, 0, turn)
    t.links.new(tc.outputs["Generated"], mp.inputs[0])
    t.links.new(mp.outputs[0], im.inputs[0])
    t.links.new(im.outputs[0], bg.inputs[0])


def focus(co, dist, stop):
    co.data.dof.use_dof = True
    co.data.dof.focus_distance, co.data.dof.aperture_fstop = dist, stop


def chrome():
    """Liquid metal, weightless: a few slow drops that stretch, merge and part. Loops."""
    n = 120
    co = setup(n, 64, 1280, 720, 0)
    place_sky("interior", 1.3, 0.6)
    area((-5, -5, 4), 2.2, 260)
    area((5, 4, 2), 1.4, 420, (0.8, 0.9, 1))
    focus(co, 9.4, 0.5)
    m = bpy.data.materials.new("mercury")
    m.use_nodes = True
    b = next(x for x in m.node_tree.nodes if x.type == "BSDF_PRINCIPLED")
    b.inputs["Base Color"].default_value = (0.86, 0.87, 0.89, 1)
    b.inputs["Metallic"].default_value, b.inputs["Roughness"].default_value = 1, 0.035
    front = VAR == 1
    groups = [(-3.5, -1.5, -1.1, 0.40), (3.6, 1.2, -0.5, 0.26)] if front else [(-3.4, 1.5, 1.6, 0.50), (3.1, 1.75, 1.0, 0.36), (3.9, -1.1, 2.2, 0.55)]
    sets = []
    for g, (x, z, y, r) in enumerate(groups):
        mb = bpy.data.metaballs.new(f"m{g}")
        mb.resolution = mb.render_resolution = 0.035
        mb.threshold = 0.5
        mb.materials.append(m)
        o = bpy.data.objects.new(f"m{g}", mb)
        o.location = (x, y, z)
        sc.collection.objects.link(o)
        els = []
        for k in range(5):
            el = mb.elements.new()
            el.radius = r * (1.55, 1.15, 0.95, 0.7, 0.5)[k]
            els.append((el, R.uniform(0, 6.28), R.uniform(0, 6.28), r * (0.0, 0.85, 1.05, 1.45, 1.75)[k]))
        sets.append((o, els, Vector((x, y, z)), R.uniform(0, 6.28)))

    def pose(scene, *_):
        T = (scene.frame_current - 1) / n * math.tau
        for o, els, at, ph in sets:
            o.location = at + Vector((0.16 * math.sin(T + ph), 0, 0.2 * math.cos(T + ph)))
            for el, a, c, d in els:
                el.co = (d * math.cos(T + a) * math.cos(c), d * math.sin(T + a) * 0.6, d * math.sin(T + a + c * 0.5) * 0.8)
    bpy.app.handlers.frame_change_pre.append(pose)
    return n


def brilliant():
    """A round brilliant with the real proportions: table, crown, girdle, pavilion."""
    bm = bmesh.new()
    N = 16
    ring = lambda r, z, off=0.0, k=N: [bm.verts.new((r * math.cos((i + off) * math.tau / k), r * math.sin((i + off) * math.tau / k), z)) for i in range(k)]
    ring(0.53, 0.34, 0, 8); ring(0.79, 0.20, 0.5, 8); ring(1.0, 0.03, 0, N); ring(1.0, -0.03, 0, N); ring(0.24, -0.66, 0.5, 8)
    bm.verts.new((0, 0, -0.87))
    bmesh.ops.convex_hull(bm, input=bm.verts[:])
    bmesh.ops.dissolve_limit(bm, angle_limit=math.radians(1.5), verts=bm.verts[:], edges=bm.edges[:])
    me = bpy.data.meshes.new("stone")
    bm.to_mesh(me)
    bm.free()
    return me


def gems():
    """Cut diamonds falling through the light, very slowly. Small: a stone the size of a fist is a toy."""
    n = 96
    co = setup(n, 160, 1280, 720, 0.3)
    place_sky("studio", 3.0)
    for i in range(26):  # many small lamps are what makes a diamond flash
        a = i * 2.4
        area((math.cos(a) * 6, -4 + 5 * math.sin(i * 1.7), 6 * math.sin(a) + 1), 0.7, 320, (1, 0.97, 0.92) if i % 2 else (0.88, 0.94, 1))
    focus(co, 9.0, 0.4)
    sc.cycles.max_bounces, sc.cycles.transmission_bounces, sc.cycles.glossy_bounces = 14, 12, 8
    m = bpy.data.materials.new("diamond")
    m.use_nodes = True
    t = m.node_tree
    t.nodes.clear()
    out, add, last = t.nodes.new("ShaderNodeOutputMaterial"), None, None
    for col, ior in (((1, 0, 0, 1), 2.38), ((0, 1, 0, 1), 2.42), ((0, 0, 1, 1), 2.47)):
        g = t.nodes.new("ShaderNodeBsdfGlass")
        g.inputs["Color"].default_value, g.inputs["IOR"].default_value, g.inputs["Roughness"].default_value = col, ior, 0
        if last is None:
            last = g
            continue
        add = t.nodes.new("ShaderNodeAddShader")
        t.links.new(last.outputs[0], add.inputs[0])
        t.links.new(g.outputs[0], add.inputs[1])
        last = add
    t.links.new(last.outputs[0], out.inputs["Surface"])
    me = brilliant()
    me.materials.append(m)
    front = VAR == 1
    for i in range(16 if front else 34):
        o = bpy.data.objects.new("g", me)
        y = R.uniform(-4.2, -0.6) if front else R.uniform(0.6, 5)
        k = (10 + y) / 10
        s = R.uniform(0.07, 0.13)
        side = R.choice((-1, 1))
        x = side * R.uniform(1.6 if front else 0.4, 5.2) * k
        z = R.uniform(-3, 3) * k
        v = R.uniform(0.35, 0.7)
        w = [R.uniform(-1.6, 1.6) for _ in range(3)]
        r0 = [R.uniform(0, 6) for _ in range(3)]
        o.scale = (s, s, s)
        sc.collection.objects.link(o)
        for f in (0, n + 1):
            u = f / FPS
            o.location = (x, y, z + 0.6 - v * u)
            o.rotation_euler = [r0[j] + w[j] * u for j in range(3)]
            o.keyframe_insert("location", frame=f)
            o.keyframe_insert("rotation_euler", frame=f)
        linear(o)
    return n


def rise():
    """The ground letting go: broken pieces and grit lifting, slowing, hanging."""
    n = 96
    co = setup(n, 40, 1280, 720, 0.4)
    world(0.16)
    area((-7, -3, 7), 3.5, 1500, (1, 0.97, 0.92))
    area((8, 5, 3), 4, 650, (0.86, 0.93, 1))
    focus(co, 10, 0.7)
    mat = concrete()
    big = [chunk(i + 40, True) for i in range(8)]
    small = [chunk(i + 60, False) for i in range(6)]
    for me in big + small:
        me.materials.append(mat)
    front = VAR == 1
    for i in range(190 if front else 420):
        t = R.random()
        s = 0.007 + 0.03 * R.random() ** 4 + (0.16 if front else 0.26) * t ** 16
        o = bpy.data.objects.new("r", R.choice(big if s > 0.06 else small))
        y = R.uniform(-3.5, -0.8) if front else R.uniform(0.5, 4)
        k = (10 + y) / 10
        x = R.uniform(-5.4, 5.4) * k
        if front and abs(x) < 1.8:
            x += math.copysign(2.2, x)
        z0 = -3.3 * k - R.uniform(0, 0.8)
        top = R.uniform(0.6, 5.2) * k
        d = R.uniform(0, 1.1)
        w = [R.gauss(0, 0.7) * (2 if s < 0.04 else 1) for _ in range(3)]
        r0 = [R.uniform(0, 6) for _ in range(3)]
        o.scale = (s, s, s)
        sc.collection.objects.link(o)
        for f in range(0, n + 2, 3):
            u = max(0, (f - 1) / FPS - d)
            o.location = (x + 0.05 * math.sin(u + i), y, z0 + top * (1 - math.exp(-0.85 * u)))
            o.rotation_euler = [r0[j] + w[j] * u for j in range(3)]
            o.keyframe_insert("location", frame=f)
            o.keyframe_insert("rotation_euler", frame=f)
    return n


KINDS = {"chrome": chrome, "gems": gems, "rise": rise, "debris": debris, "dust": dust, "fall": fall, "fire": fire, "silk": silk, "glass": glass}
if __name__ == "__main__":
    n = KINDS[KIND]()
    a, b = (int(x) for x in opt.get("--frames", f"1:{n}").split(":"))
    step = int(opt.get("--step", 1))
    os.makedirs(OUT, exist_ok=True)
    for f in range(a, b + 1, step):
        sc.render.filepath = os.path.join(OUT, f"{f:04d}.png")
        if os.path.exists(sc.render.filepath) and "--again" not in opt:  # a stopped render carries on where it was
            continue
        sc.frame_set(f)
        bpy.ops.render.render(write_still=True)
        print(f"FRAME {f}/{b}", flush=True)
