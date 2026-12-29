# ---------------------------------------------------------------------------
# Motion graphics and 3D that live IN the shot: type standing behind the
# performer, chrome in orbit, a hand-drawn line that follows a shoulder, a
# tracking box that really tracks. Everything here reads the cut-out and the
# camera track; nothing is laid flat over the whole frame by default.
# ---------------------------------------------------------------------------
import math

import cv2
import numpy as np
from PIL import Image, ImageDraw

import plates
from core import blur, clamp, ease_out, emit, flt, grid, luma, noise, over, rot, screen, smooth, ss, up, warp, zoom, zoom_mask
from effects import GOLD, HEAVY, MONO, SERIF, colour_of, fill_behind, font, fx, plate_image, rim_of


class _Solid:
    """solid.py brings the graphics library with it, which is slow to load: only when a shot really has 3D in it."""

    def __getattr__(self, k):
        import importlib

        m = importlib.import_module("solid")
        globals()["solid"] = m
        return getattr(m, k)


solid = _Solid()

MARK = "seguisym.ttf"  # stars, crowns, bolts and hearts as solid shapes


def words(c, default):
    t = str(c.P.get("text") or default).upper().strip()
    return t[:18] or default


def warp_layer(a, M, W, H):
    return cv2.warpAffine(a, np.float32(M[:2]), (W, H), flags=cv2.INTER_LINEAR)


def hold_of(S, t):
    return 1 - S.mask(t) if S._m is not None and (S.mask_conf or 0) > 0.3 else np.ones((S.h, S.w), np.float32)


def title_hold(S, t):
    """Where a title may show: behind the performer, and never across a face the cut-out lost (a hand, a mic, a crowd)."""
    f = S.faces(t)
    h = hold_of(S, t)
    return h if f is None else np.minimum(h, 1 - f)


def title_stand(S, c, y, hx, half):
    """Where a title stands and how wide it may be, so every letter stays in frame for the whole shot.

    It is locked to the scene, so the camera carries it: measure that path first, stand it in the middle, size it to fit."""
    a = c.f0
    xs = [float((S.cam(t, a) @ np.array([S.w / 2, y, 1.0]))[0]) / S.w - 0.5 for t in range(a, max(a + 1, min(S.n, a + int(c.dur * S.fps) + 1)))]
    ink = max(0.5, (hx - 0.9) / hx) * 1.12  # the letters without their padding, and the near end of a turned word
    half = max(min(half, 0.35), min(half, (0.485 - min(0.3, (max(xs) - min(xs)) / 2)) / ink))
    return S.w * (0.5 - (max(xs) + min(xs)) / 2), half, max(0.02, 0.49 - half * ink)


# ----- 3D ---------------------------------------------------------------------------

def hung(S, img, c, name, k, tint_=1.0, own=0.5):
    """Two plates of things in the air: `name-0` behind the performer, `name-1` in front of them but never across a face. They take the room's light."""
    room = blur(img, S.w / 24)
    # Bright metal in a dark or coloured place gives it away: the plate is brought to the shot's own exposure and white.
    mean = room.reshape(-1, 3).mean(0)
    cast = np.clip(mean / max(1e-3, float(mean.max())), 0.35, 1) ** 0.8
    expo = clamp(0.42 + float(mean.mean()) * 1.5, 0.5, 1.1)
    gain = (own + (1.35 - own) * np.clip(room * 1.5 + 0.12, 0, 1.2)) * cast * expo
    flip = S.light(c.f0)[2] > 0
    hold = hold_of(S, c.t)
    face = S.faces(c.t)
    clear = 1.0 if face is None else 1 - face
    M = S.cam(c.t, c.f0)
    slide = clamp((float(M[0, 2]) / S.w) * 0.5, -0.08, 0.08), clamp((float(M[1, 2]) / S.h) * 0.5, -0.08, 0.08)
    for i, h in ((0, hold), (1, clear)):
        if not plates.has(f"{name}-{i}"):
            continue
        near = 1.0 + 0.5 * i
        pl = plates.frame(f"{name}-{i}", c.u + 0.4, S.w, S.h, (0.5 + slide[0] * near, 0.5 + slide[1] * near), 1.08 + 0.03 * c.u, flip, loop=True)
        h = h if isinstance(h, np.ndarray) else np.full((S.h, S.w), h, np.float32)
        img = plates.lay(img, pl, gain * np.float32(tint_), k, h, shade=0.22, soft=S.w / 900 * i)
    return img


@fx("chrome-orbit", "front", needs="mask", fallback="floating-solids")
def chrome_orbit(S, img, c):
    """Liquid metal hangs round the performer, some of it behind them, some nearer the lens, stretching and parting."""
    return hung(S, img, c, "chrome", min(1, c.k * 1.4), (0.55, 0.80, 1.05) if c.P.get("material") == "gold" else 1.0, 0.75)


def names(v):
    """A recipe sends "gem,ring,gem"; read as a bare string it floated the letters of those words."""
    return [x.strip() for x in v.split(",") if x.strip()] if isinstance(v, str) else v


@fx("floating-solids", "front")
def floating(S, img, c):
    """Cut stones falling slowly through the light, or drops of metal, each at its own depth and focus."""
    if c.P.get("set") == "stones":
        return hung(S, img, c, "gems", min(1, c.k * 1.4), 1.25, 0.95)
    return hung(S, img, c, "chrome", min(1, c.k * 1.4), 1.0, 0.75)


@fx("gravity-defiance", "front")
def gravity(S, img, c):
    """The ground lets go: broken pieces and grit rise past the performer and hang."""
    st = c.st
    if "g" not in st:
        st["g"], st["flip"] = plates.lit(S, c.f0), S.light(c.f0)[2] > 0
    hold, face = hold_of(S, c.t), S.faces(c.t)
    k = min(1, c.k * 1.5)
    u = min(c.u * 1.15 + 0.35, plates.seconds("rise-0") - 0.05)
    y = grid(S.w, S.h)[1] / S.h
    d = noise(S.w, S.h, 2.2, c.u * 0.03, c.u * 0.06) * ss(0.55, 1.05, y) * k * 0.4
    img = over(img, np.clip(st["g"] * 0.5, 0, 1), d * hold)
    img = plates.lay(img, plates.frame("rise-0", u, S.w, S.h, (0.5, 0.5), 1.04, st["flip"]), st["g"] * 1.3, k, hold, shade=0.2)
    return plates.lay(img, plates.frame("rise-1", u, S.w, S.h, (0.5, 0.5), 1.04, st["flip"]), st["g"] * 1.3, k, None if face is None else 1 - face, shade=0.25)


def board(S, c, text, face, centre, wide, yaw, colour=None, lift=1.0, stood=None):
    """
    Flat lettering standing in the room, the way a title is placed in a finished
    film: no bevel, no shine. It is turned a few degrees in true perspective, takes
    the brightness and colour of the place it stands in, a hair of thickness on the
    side away from the lamp, and the shot's own softness. Returns (picture, alpha).
    `stood` (from `standing`) puts it at a real place in the solved scene instead.
    """
    st = c.st
    if "tex" not in st:
        f = font(face, 420)
        x0, y0, x1, y1 = f.getbbox(text)
        im = Image.new("L", (x1 - x0 + 80, y1 - y0 + 80), 0)
        ImageDraw.Draw(im).text((40 - x0, 40 - y0), text, font=f, fill=255)
        st["tex"] = np.array(im)
    tex = st["tex"]
    th, tw = tex.shape
    f = 1.4 * S.w
    s = wide / (tw - 80)
    q = np.array([(-tw / 2, -th / 2), (tw / 2, -th / 2), (tw / 2, th / 2), (-tw / 2, th / 2)]) * s

    def put(back):
        if stood is not None:
            C, e1, e2, e3, half, project = stood
            u = half / (tw / 2 - 40)
            p, zz = project([C + e1 * x * u + e2 * y * u + e3 * back / S.w for x, y in ((-tw / 2, -th / 2), (tw / 2, -th / 2), (tw / 2, th / 2), (-tw / 2, th / 2))], c.t)
            if zz.min() < 0.12:
                return np.zeros((S.h, S.w), np.float32)
            M = cv2.getPerspectiveTransform(np.float32([(0, 0), (tw, 0), (tw, th), (0, th)]), p.astype(np.float32))
            return flt(cv2.warpPerspective(tex, M, (S.w, S.h), flags=cv2.INTER_AREA))
        X = q[:, 0] * math.cos(yaw) + back * math.sin(yaw)
        Z = f + q[:, 0] * math.sin(yaw) + back
        d = np.stack([X * f / Z + centre[0], q[:, 1] * f / Z + centre[1]], 1).astype(np.float32)
        M = cv2.getPerspectiveTransform(np.float32([(0, 0), (tw, 0), (tw, th), (0, th)]), d)
        return flt(cv2.warpPerspective(tex, M, (S.w, S.h), flags=cv2.INTER_AREA))

    front = put(0.0)
    side = np.maximum(put(S.w * 0.007), put(S.w * 0.014))
    room = blur(flt(S.f[c.t]), S.w / 11)
    lev = room.mean((0, 1))
    lamp = 0.6 * room + 0.4 * lev
    top = float(np.quantile(luma(lamp), 0.9)) + 1e-3
    hue = lamp / (lamp.max(-1, keepdims=True) + 1e-3)
    bright = (0.42 + 0.58 * np.clip(luma(lamp) / top, 0, 1)) * clamp(0.30 + top * 1.9, 0.38, 0.94) * lift
    if "ink" not in st:  # pale letters on a pale wall cannot be read: there they are cut from something dark
        on = front > 0.5
        st["ink"] = colour is None and on.any() and float(luma(blur(flt(S.f[c.t]), S.w / 60))[on].mean()) > 0.5
    if st["ink"]:
        colour, bright = (0.10, 0.10, 0.115), np.maximum(bright, 0.8)
    col = np.array(colour or (0.93, 0.955, 0.965), np.float32) * (0.62 + 0.38 * hue) * bright[..., None]
    a = np.maximum(front, side)
    rgb = over(col * 0.34, col, front)
    soft = S.w / 1500
    return blur(rgb, soft), blur(a, soft)


def standing(S, c, x, y, wide, yaw, z=1.45):
    """
    A place in the solved scene for a title: its middle, its three directions and its half width in the
    world, sized to look `wide` pixels at frame f0. None when the camera of this shot was not solved.
    """
    sp = S.space()
    if not sp.kind or sp.conf < 0.35:
        return None
    C = sp.lift(x, y, z, c.f0)
    R = sp.R[c.f0].T @ rot(0, yaw, 0)
    half = wide / 2 * z / sp.f
    # It has to stay in the picture to the end of the shot, or it was the wrong place to stand.
    for t in (c.f0, min(S.n - 1, c.f0 + int(c.dur * S.fps))):
        p, zz = sp.project([C - R[:, 0] * half * 0.55, C + R[:, 0] * half * 0.55], t)
        if zz.min() < 0.25 or p[:, 0].min() < 0 or p[:, 0].max() > S.w or p[:, 1].min() < S.h * 0.08 or p[:, 1].max() > S.h * 0.92:
            return None
    return C, R[:, 0], R[:, 1], R[:, 2], half, sp.project


def stand(S, img, pl, hold, k, light):
    """The board into the shot: its shadow on what is behind it, then itself, with the footage's grain over it."""
    rgb, a = pl
    m = hold * k
    s = blur(np.roll(np.roll(a, int(S.h * 0.016), 0), int(S.w * 0.012 * (-1 if light > 0 else 1)), 1), S.w / 60)
    g = luma(img)
    fine = np.clip(g - blur(g, S.w / 420), -0.05, 0.05)
    out = img * (1 - 0.34 * (s * m)[..., None])
    return np.clip(over(out, rgb + fine[..., None] * 0.7, a * m), 0, 1)


def type_layer(S, c, text, face, centre, size, z, ang, mat, clip_z=None, depth=0.2, colour=None):
    tex, hx, hy = solid.glyph(text, font, face)
    lx = S.light(c.t)[2]
    return solid.draw(S.w, S.h, "text", centre, z, size, ang, solid.environment(S.f[c.t]), mat, lx, (tex, hx, hy, depth), colour=colour, clip_z=clip_z, steps=40), hx


@fx("scene-type", "behind")
def scene_type(S, img, c):
    """Huge solid lettering standing in the room behind the performer, held still while the camera moves."""
    st = c.st
    text = words(c, "TONIGHT")
    S.need_mask()  # without the cut-out it would have to lie across the performer
    face = {"serif": SERIF, "mono": MONO}.get(c.P.get("face"), HEAVY)
    if "c" not in st:
        x0, y0, x1, y1 = S.box(c.t)
        # Nobody can be put in front of it here, so it keeps off the face: a lower third, smaller.
        st["low"] = S._m is None
        y = S.h * 0.8 if st["low"] else clamp(y0 + (y1 - y0) * 0.2, S.h * 0.26, S.h * 0.44)
        x, st["half"], st["room"] = title_stand(S, c, y, solid.glyph(text, font, face)[1], 0.32 if st["low"] else 0.47)
        st["c"] = (x, y)
        st["z"] = 0.35
    tex, hx, hy = solid.glyph(text, font, face)
    size = min(S.w * st["half"] / hx, S.h * (0.13 if st["low"] else 0.27)) * (1 + st["z"])
    yaw = -0.20 + 0.10 * smooth(c.u / max(1.2, c.dur))
    q = S.cam(c.t, c.f0) @ np.array([*st["c"], 1.0])
    q[0], q[1] = clamp(q[0], S.w * (0.5 - st["room"]), S.w * (0.5 + st["room"])), clamp(q[1], S.h * 0.15, S.h * (0.82 if st["low"] else 0.7))
    wide = min(S.w * 0.84, size * hx * 1.5)
    if "stood" not in st:
        z = 1.45
        if not st["low"] and S.space().kind:
            import nets
            import space
            if nets.have("depth"):  # in front of the wall, behind the performer
                d = space.distance(S, c.f0, False)
                z = clamp(float(np.quantile(d[: int(len(d) * 0.6)], 0.55)) * 0.86, 1.1, 1.7)
        st["stood"] = None if st["low"] else standing(S, c, *st["c"], wide, 0.16 * (-1 if S.light(c.f0)[2] > 0 else 1), z)
    hold = title_hold(S, c.t)
    if st["stood"] is not None:
        # Real things in front of it hide it: a car, a table, a hand the cut-out missed.
        import nets
        import space
        if nets.have("depth"):
            z = float(S.space().cam(st["stood"][0], c.t)[0, 2])
            hold = np.minimum(hold, ss(z * 0.80, z * 0.94, space.distance(S, c.t)))
    pl = board(S, c, text, face, q[:2], wide * (1 + 0.03 * c.n), yaw, colour_of(c.P, None), stood=st["stood"])
    return stand(S, img, pl, hold, min(1, c.k * 7), S.light(c.t)[2])  # solid things do not fade


@fx("wallbreak-type", "behind", needs="mask cam", fallback="scene-type")
def wallbreak(S, img, c):
    """The wall gives way and lettering pushes out of it, towards the lens. Only what has come through is visible."""
    from effects import fracture
    img = fracture(S, img, c)
    st = c.st
    text = words(c, "LOUD")
    tex, hx, hy = solid.glyph(text, font, HEAVY)
    if "tc" not in st:
        x0, y0, x1, y1 = S.box(c.t)
        y = clamp(y0 + (y1 - y0) * 0.22, S.h * 0.28, S.h * 0.46)
        x, st["half"], st["room"] = title_stand(S, c, y, hx, 0.44)
        st["tc"] = (x, y)
    out_ = ease_out(max(0, c.u - 0.1) / 0.55, 4)
    wall = 0.3
    size = min(S.w * st["half"] / hx, S.h * 0.27) * (1 + wall)
    q = S.cam(c.t, c.f0) @ np.array([*st["tc"], 1.0])
    q[0] = clamp(q[0], S.w * (0.5 - st["room"]), S.w * (0.5 + st["room"]))
    pl = board(S, c, text, HEAVY, q[:2], min(S.w * 0.84, size * hx * 1.5) * (0.86 + 0.14 * out_), 0.16 * math.cos(c.u * 0.7), colour_of(c.P, None))
    # It comes through the dust: soft edges first, then all of it.
    n = noise(S.w, S.h, 5, 0.3, 0)
    through = ss(0.0, 0.25, out_ * 1.3 - n)
    return stand(S, img, (pl[0], pl[1] * through), title_hold(S, c.t), min(1, c.k * 7), S.light(c.t)[2])


# ----- paper money (a prop note, drawn here: nobody's real currency) -----------------------

_NOTE = None


def note():
    global _NOTE
    if _NOTE is None:
        w, h = 460, 196
        im = Image.new("RGB", (w, h), (203, 207, 194))
        d = ImageDraw.Draw(im)
        r = np.random.default_rng(4)
        for i in range(0, w, 5):
            y = [h / 2 + math.sin((x + i * 3) * 0.05) * (h * 0.36) for x in range(0, w, 6)]
            d.line([(x * 6, v) for x, v in enumerate(y)], fill=(178, 184, 170), width=1)
        for g, col in ((6, (74, 82, 72)), (13, (118, 126, 112))):
            d.rectangle([g, g, w - g, h - g], outline=col, width=3 if g < 10 else 1)
        d.ellipse([w / 2 - 58, 26, w / 2 + 58, h - 26], fill=(164, 170, 154), outline=(70, 78, 68), width=4)
        d.text((w / 2, h / 2), "MV", font=font(HEAVY, 62), fill=(62, 70, 60), anchor="mm")
        for x, y in ((54, 38), (w - 54, 38), (54, h - 38), (w - 54, h - 38)):
            d.text((x, y), "100", font=font(HEAVY, 36), fill=(62, 72, 60), anchor="mm")
        d.text((w / 2, h - 16), "PROP NOTE · MUSIC VIDEO USE", font=font(MONO, 9), fill=(86, 94, 82), anchor="mm")
        a = np.array(im)[..., ::-1].astype(np.float32) / 255
        _NOTE = np.clip(a * (0.93 + 0.1 * noise(w, h, 3, 0, 0, "fine"))[..., None], 0, 1)
    return _NOTE


@fx("cash-fall", "front")
def cash(S, img, c):
    """Notes tumble through the shot at every depth: tiny behind the performer, huge and soft past the lens."""
    st = c.st
    if "o" not in st:
        r = c.rng
        n = int(26 + 34 * c.I)
        z = np.concatenate([r.uniform(0.1, 1.7, int(n * 0.72)), r.uniform(-0.66, -0.08, n - int(n * 0.72))])
        st["o"] = [dict(x=r.uniform(-0.2, 1.2), y=r.uniform(-1.3, 0.9), z=float(q), v=r.uniform(0.3, 0.55), p=r.uniform(0, 6.28, 3), w=r.uniform(1.2, 3.6, 3) * r.choice([-1, 1], 3)) for q in z]
        st["l"] = S.light(c.t)
    hot, level, lx = st["l"]
    lum = np.float32(hot) * (0.42 + min(0.75, level * 1.8))
    tex = note()
    th, tw = tex.shape[:2]
    hold = hold_of(S, c.t)
    f = 1.15 * S.w
    for o in sorted(st["o"], key=lambda o: -o["z"]):
        y = (o["y"] + c.u * o["v"] + 1.4) % 2.6 - 0.75
        x = o["x"] + 0.05 * math.sin(c.u * 1.3 + o["p"][0])
        R = rot(*(o["p"] + o["w"] * c.u * [1, 0.6, 0.35]))
        L = S.w * 0.052
        # Five strips across, bent, so it flutters like paper and not like a card.
        bend = 0.4 * math.sin(c.u * 5 + o["p"][1])
        us = np.linspace(-1, 1, 6)
        xs = [np.array([u * L, 0, bend * L * u * u]) for u in us]
        depth = f * (1 + o["z"])
        C = np.array([(x - 0.5) * S.w * (1 + max(0, o["z"])), (y - 0.5) * S.h * (1 + max(0, o["z"])), depth])
        P = []
        for v in xs:
            for s in (-1, 1):
                q = R @ (v + np.array([0, s * L * th / tw, 0])) + C
                P.append(q[:2] / max(q[2], f * 0.1) * f + [S.w / 2, S.h / 2])
        P = np.array(P).reshape(6, 2, 2)
        lo, hi = np.floor(P.reshape(-1, 2).min(0)).astype(int) - 1, np.ceil(P.reshape(-1, 2).max(0)).astype(int) + 2
        pad = int(max(0, -o["z"] - 0.2) * S.w * 0.04)
        lo, hi = np.maximum(lo - pad, 0), np.minimum(hi + pad, [S.w, S.h])
        if (hi - lo < 3).any():
            continue
        w, h = hi - lo
        rgb, al = np.zeros((h, w, 3), np.float32), np.zeros((h, w), np.float32)
        for j in range(5):
            src = np.float32([[j / 5 * tw, 0], [(j + 1) / 5 * tw, 0], [(j + 1) / 5 * tw, th], [j / 5 * tw, th]])
            dst = np.float32([P[j, 0], P[j + 1, 0], P[j + 1, 1], P[j, 1]]) - np.float32(lo)
            if abs(cv2.contourArea(dst)) < 1:
                continue
            nrm = R @ np.array([-2 * bend * (us[j] + us[j + 1]) / 2, 0, 1.0])
            nrm /= np.linalg.norm(nrm)
            sh = 0.42 + 0.62 * abs(float(nrm @ np.array([0.45 * np.sign(lx or 1), -0.6, -0.66])))
            piece = cv2.warpPerspective(tex, cv2.getPerspectiveTransform(src, dst), (int(w), int(h)), flags=cv2.INTER_AREA)
            m = np.zeros((h, w), np.uint8)
            cv2.fillConvexPoly(m, (dst * 8).astype(np.int32), 255, cv2.LINE_AA, 3)
            m = flt(m)
            rgb = over(rgb, piece * sh * lum, m)
            al = np.maximum(al, m)
        foc = max(0, -o["z"] - 0.12) * S.w * 0.016 + max(0, o["z"] - 0.9) * S.w * 0.0016
        if foc > 0.6:
            al, rgb = blur(al, foc), blur(rgb, foc)
        a = al * min(1, c.k * 1.5) * smooth(min(1, c.u * 3))
        if o["z"] > 0:
            a = a * hold[lo[1]:hi[1], lo[0]:hi[0]]
        roi = img[lo[1]:hi[1], lo[0]:hi[0]]
        img[lo[1]:hi[1], lo[0]:hi[0]] = over(roi, rgb / np.maximum(al[..., None], 1e-3) if foc > 0.6 else rgb, a)
    return img


# ----- silk and water ------------------------------------------------------------------------

@fx("silk-drift", "front")
def silk(S, img, c):
    """Real satin (plates.py) in slow air: one length high behind the performer, the other only grazing the bottom of the frame, soft and close to the lens."""
    hold, face = hold_of(S, c.t), S.faces(c.t)
    col = np.array(colour_of(c.P, (0.80, 0.86, 0.95)), np.float32)
    y = grid(S.w, S.h)[1] / S.h
    low = ss(0.60, 0.70, y)
    clear = np.ones((S.h, S.w), np.float32) if face is None else 1 - face
    h = hold * (1 - low) * 0.92 + clear * low * ss(0.76, 0.96, y)
    room = blur(img, S.w / 20)
    gain = col * (0.42 + 1.0 * np.clip(room * 1.6 + 0.05, 0, 1.1))
    k = min(1, c.k * 1.2)
    pl = plates.frame("silk-0", c.u, S.w, S.h, (0.5, 0.52), 1.06, S.light(c.f0)[2] > 0, loop=True)
    return plates.lay(img, pl, gain, k * 0.97, h, shade=0.35, soft=S.w / 1400)


@fx("suspended-water", "front")
def water(S, img, c):
    """Drops hang in the air, each one a tiny lens with the whole room upside down inside it."""
    st = c.st
    if "o" not in st:
        r = c.rng
        n = int(60 + 90 * c.I)
        z = r.uniform(-0.6, 1.0, n)
        st["o"] = [dict(x=r.uniform(-0.05, 1.05), y=r.uniform(-0.05, 1.05), z=float(q), s=min(0.011, r.gamma(1.5, 0.0021) + 0.0011), p=r.uniform(0, 6), e=r.uniform(0.86, 1.25)) for q in z]
    hold = hold_of(S, c.t)
    face = S.faces(c.t)
    M = S.cam(c.t, c.f0)
    small = cv2.resize(img, (S.w // 4, S.h // 4), interpolation=cv2.INTER_AREA)
    x0, y0, x1, y1 = S.box(c.t)
    fx0, fr = ((x0 + x1) / 2, y0 + (y1 - y0) * 0.24), max(S.w * 0.06, min(S.w * 0.17, (y1 - y0) * 0.3))
    hot = np.float32(S.light(c.t)[0])
    out = img
    for o in sorted(st["o"], key=lambda o: -o["z"]):
        near = max(0.0, -o["z"])
        x = o["x"] * S.w + math.sin(c.u * 0.5 + o["p"]) * S.w * 0.006
        y = o["y"] * S.h - c.u * S.h * 0.008 + math.cos(c.u * 0.4 + o["p"]) * S.h * 0.006
        q = M @ np.array([x, y, 1.0])
        x, y = x + (q[0] - x) * (1 + near), y + (q[1] - y) * (1 + near)
        R = S.w * o["s"] * (1 + 2.4 * near) / (1 + max(0, o["z"]) * 0.6)
        wob = 1 + 0.05 * math.sin(c.u * 2.2 + o["p"])
        a, b = R * o["e"] * wob, R / o["e"] / wob
        x0, y0, x1, y1 = int(x - a - 2), int(y - b - 2), int(x + a + 3), int(y + b + 3)
        if x1 < 0 or y1 < 0 or x0 >= S.w or y0 >= S.h or R < 1:
            continue
        if o["z"] <= 0 and S._m is not None and math.hypot(x - fx0[0], y - fx0[1]) < fr + R:
            continue  # nothing hangs in front of a face
        if o["z"] <= 0 and face is not None and 0 <= x < S.w and 0 <= y < S.h and face[int(y), int(x)] > 0.04:
            continue
        yy, xx = np.mgrid[max(0, y0):min(S.h, y1), max(0, x0):min(S.w, x1)].astype(np.float32)
        if not xx.size:
            continue
        u, v = (xx - x) / a, (yy - y) / b
        r2 = u * u + v * v
        cov = ss(1.0, 1.0 - 2.2 / max(R, 2.3), np.sqrt(r2))
        nz = np.sqrt(np.clip(1 - r2, 0, 1))
        # Upside down and squeezed: what a sphere of water does to what is behind it.
        sx = (x - u * S.w * 0.3 * (1.1 - nz * 0.6)) / 4
        sy = (y - v * S.h * 0.42 * (1.1 - nz * 0.6)) / 4
        ref = cv2.remap(small, sx.astype(np.float32), sy.astype(np.float32), cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT_101)
        rim = (1 - nz) ** 2.4
        ref = ref * (1.12 - 0.72 * rim)[..., None] + 0.03
        gl = np.exp(-(((u + 0.36) ** 2 + (v + 0.42) ** 2) / 0.028)) * 1.1 + np.exp(-(((u - 0.4) ** 2 + (v - 0.5) ** 2) / 0.05)) * 0.35
        ref = np.clip(ref + gl[..., None] * (hot * 0.5 + 0.5), 0, 1)
        al = cov * min(1, c.k * 1.5) * 0.96
        if o["z"] > 0:
            al = al * hold[int(yy[0, 0]):int(yy[-1, 0]) + 1, int(xx[0, 0]):int(xx[0, -1]) + 1]
        roi = out[int(yy[0, 0]):int(yy[-1, 0]) + 1, int(xx[0, 0]):int(xx[0, -1]) + 1]
        roi[:] = over(roi, ref, al)
    return out


# ----- drawn by hand ----------------------------------------------------------------------------

def brush(lay, pts, w, val, r):
    """A marker stroke: the width breathes and the line is never quite where it was."""
    pts = np.asarray(pts, np.float32)
    if len(pts) < 2:
        return
    pts = pts + r.normal(0, w * 0.35, pts.shape)
    n = len(pts)
    for i in range(n - 1):
        k = 0.55 + 0.6 * math.sin(math.pi * (i + 0.5) / n) + r.normal(0, 0.1)
        cv2.line(lay, tuple(int(v * 8) for v in pts[i]), tuple(int(v * 8) for v in pts[i + 1]), val, max(1, int(w * k)), cv2.LINE_AA, 3)


def arc(cx, cy, rx, ry, a0, a1, n=26):
    a = np.linspace(a0, a1, n)
    return np.stack([cx + np.cos(a) * rx, cy + np.sin(a) * ry], 1)


@fx("kinetic-graffiti", "graphic", needs="mask", fallback="scribble-frame")
def scribble(S, img, c, masked=True):
    """Scratched into the film by hand: scratches in the emulsion and one dry brush of paint behind."""
    r = np.random.default_rng(S.seed * 5 + c.t // 2)
    W, H = S.w, S.h
    c1 = np.array(colour_of(c.P, (0.93, 0.96, 0.97)), np.float32)
    c2 = np.float32(colour_of({"color": c.P.get("accent") or "#c8321f"}, GOLD))
    b = max(1.0, W / 760)
    ink = np.zeros((H, W), np.uint8)
    g = lambda a, b_: clamp((c.u - a) / b_)
    for _ in range(int(1 + 2 * c.I)):  # the needle slipping on the emulsion
        x = r.uniform(0, W)
        brush(ink, [(x, -5), (x + r.normal(0, 9), H * 0.5), (x + r.normal(0, 16), H + 5)], b * 0.7, int(r.uniform(40, 110)), r)
    if c.P.get("text"):
        txt_layer(ink, words(c, ""), "segoescb.ttf", (W * 0.5, H * 0.86), int(H * 0.1), r.normal(0, 0.5))
    k = min(1, c.k * 1.4)
    hold = hold_of(S, c.t)
    if masked:
        x, y = grid(W, H)
        cx, cy = S.cen(c.t)
        q = ease_out(g(0.05, 0.5), 3)
        grain = noise(W, H, 1.0, 0.2, 0, "ridge") * 0  # paint runs along the stroke, so the bristles are stretched sideways
        bristle = cv2.resize(noise(max(8, W // 40), H, 3, c.t // 4 * 0.05, 0, "fine"), (W, H), interpolation=cv2.INTER_LINEAR) + grain
        yy = (y - cy + H * 0.05 - (x - cx) * 0.10) / (H * 0.20)
        body = ss(1.0, 0.72, np.abs(yy) + (bristle - 0.5) * 0.9) * ss(0, W * 0.10, W * (0.08 + 0.92 * q) - x + (bristle - 0.5) * W * 0.25) * ss(0.36, 0.52, bristle + 0.20 * (1 - np.abs(yy)))
        lit_ = 0.55 + 0.6 * blur(luma(img), W / 30)
        img = over(img, c2 * lit_[..., None], body * hold * 0.92 * k)
    dry = 0.45 + 0.55 * ss(0.30, 0.55, noise(W, H, 9, r.random(), r.random(), "fine"))
    return over(img, c1, blur(flt(ink), 0.6) * dry * k)


@fx("scribble-frame", "graphic")
def scribble_frame(S, img, c):
    return scribble(S, img, c, masked=False)


def txt_layer(lay, text, face, at, px, deg=0.0, anchor="mm"):
    """Text into a uint8 layer, turned."""
    im = Image.fromarray(lay)
    f = font(face, px)
    if abs(deg) < 0.2:
        ImageDraw.Draw(im).text(at, text, font=f, fill=255, anchor=anchor)
    else:
        x0, y0, x1, y1 = f.getbbox(text)
        t = Image.new("L", (x1 + 40, y1 + 40), 0)
        ImageDraw.Draw(t).text((20, 20), text, font=f, fill=255)
        t = t.rotate(deg, expand=True, resample=Image.BICUBIC)
        im.paste(255, (int(at[0] - t.width / 2), int(at[1] - t.height / 2)), t)
    lay[:] = np.array(im)


@fx("graphic-collision", "graphic")
def collision(S, img, c):
    """One slab of the shot's own colour drives in behind the performer, with a hairline and a ruled edge. A title card, not a comic."""
    hold = hold_of(S, c.t)
    st = c.st
    if "c" not in st:
        # The strongest colour already in the picture, deepened: it belongs because it was there.
        q = cv2.resize(S.f[c.f0], (64, 36), interpolation=cv2.INTER_AREA).astype(np.float32) / 255
        sat = q.max(-1) - q.min(-1)
        p = q[sat >= np.quantile(sat, 0.9)].mean(0)
        p = p / max(float(p.max()), 1e-3)
        st["c"] = np.array(colour_of(c.P, tuple(np.clip(p ** 1.7 * 0.78, 0.03, 0.82))), np.float32)
    col, pale = st["c"], np.float32([0.90, 0.93, 0.94])
    cut = S._m is not None and (S.mask_conf or 0) > 0.35
    cx, cy = S.cen(c.t)
    x, y = grid(S.w, S.h)
    e = lambda d: ease_out((c.u - d) / 0.34, 4)
    k = min(1, c.k * 1.4)
    an = -0.16
    along = (x - cx) * math.cos(an) + (y - cy) * math.sin(an)
    across = -(x - cx) * math.sin(an) + (y - cy) * math.cos(an)
    wide = S.h * 0.23
    if not cut:  # nobody could be lifted out, so it keeps to the foot of the frame
        wide, across = S.h * 0.07, across - S.h * 0.36
    in_ = ss(0, 3, S.w * (2.0 * e(0) - 1.0) - along)
    slab = ss(wide, wide - 1.5, np.abs(across)) * in_
    # Printed on the room: the light and grain of the shot stay in it.
    ink = col * (0.55 + 0.95 * blur(luma(img), S.w / 300))[..., None]
    img = over(img * (1 - 0.30 * k * hold)[..., None], ink, slab * hold * 0.94 * k)
    line = ss(1.6, 0.6, np.abs(np.abs(across) - wide - S.h * 0.022) * 1280 / S.w) * ss(0, 3, S.w * (2.0 * e(0.1) - 1.0) - along)
    img = over(img, pale, line * hold * 0.9 * k)
    pitch = S.w / 90
    tick = ss(0.16, 0.10, np.abs((along / pitch) % 1 - 0.5) * 0.5) * ss(S.h * 0.012, S.h * 0.010, np.abs(across - wide - S.h * 0.045)) * ss(0, 3, S.w * (2.0 * e(0.18) - 1.0) - along)
    img = over(img, pale, tick * hold * 0.55 * k)
    if c.P.get("text"):
        t = np.zeros((S.h, S.w), np.uint8)
        txt_layer(t, words(c, ""), HEAVY, (S.w * 0.04, S.h * 0.95), int(S.h * 0.15 * max(0.05, e(0.3))), 0, "ls")
        img = over(img, pale, flt(t) * k)
    return img


@fx("streetframe-collage", "graphic", needs="mask", fallback="graphic-collision")
def collage(S, img, c):
    """The performer cut out of three different moments with scissors, stacked on torn paper and halftone."""
    st = c.st
    W, H = S.w, S.h
    cx, cy = S.cen(c.t)
    k = smooth(c.k * 2)
    r0 = np.random.default_rng(S.seed + 2)
    if "paper" not in st:
        fib = noise(W, H, 7, 0, 0, "fine")
        st["fib"] = fib
        st["paper"] = np.float32(colour_of(c.P, (0.80, 0.87, 0.90)))[None, None] * (0.82 + 0.26 * fib)[..., None]
        st["blocks"] = [((0.1, 0.55), (0.10, 0.10, 0.84)), ((0.9, 0.34), (0.16, 0.16, 0.17)), ((0.62, 0.95), (0.12, 0.72, 0.98))]
        st["stills"] = {}
    fib = st["fib"]
    x, y = grid(W, H)
    # The room, photocopied.
    g = luma(fill_behind(S, img, c.t))
    pitch = W / 150
    dx, dy = (x * 0.8 + y * 0.6) % pitch - pitch / 2, (-x * 0.6 + y * 0.8) % pitch - pitch / 2
    ink = ss(1.2, -0.6, np.sqrt(dx * dx + dy * dy) - pitch * 0.72 * (1 - ss(0.0, 0.55, g)))
    bg = st["paper"] * (1 - 0.8 * ink)[..., None]
    for i, ((bx, by), col) in enumerate(st["blocks"]):
        q = ease_out((c.u - 0.04 * i) / 0.25, 4)
        an = r0.uniform(-0.25, 0.25)
        u = (x - bx * W) * math.cos(an) + (y - by * H) * math.sin(an)
        v = -(x - bx * W) * math.sin(an) + (y - by * H) * math.cos(an)
        edge = (fib - 0.5) * W * 0.012
        a = ss(0, 2, W * 0.17 * q + edge - np.abs(u)) * ss(0, 2, H * 0.26 * q + edge - np.abs(v))
        torn = ss(0, 2, W * 0.17 * q + W * 0.008 + edge * 1.7 - np.abs(u)) * ss(0, 2, H * 0.26 * q + W * 0.008 + edge * 1.7 - np.abs(v))
        bg = over(bg, np.float32([0.93, 0.95, 0.96]) * (0.9 + 0.15 * fib)[..., None], torn)
        bg = over(bg, np.float32(col) * (0.8 + 0.3 * fib)[..., None], a)
    beat = int(c.u / float(c.P.get("every", 0.5)))
    def cut(t, sc, tx, ty, deg, mono, white):
        im, a = flt(S.f[t]), S.mask(t)
        ox, oy = S.cen(t)
        im, a = (f(q, sc, ox / W, oy / H, rot=deg, tx=tx, ty=ty) for f, q in ((zoom, im), (zoom_mask, a)))
        inside = zoom_mask(np.ones((H, W), np.float32), sc, ox / W, oy / H, rot=deg, tx=tx, ty=ty)
        if mono is not None:
            gr = ss(0.03, 0.62, luma(im))
            im = gr[..., None] * np.float32(mono)
        d = np.clip(blur(cv2.dilate((a > 0.5).astype(np.float32), cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (int(white) * 2 + 1,) * 2)), 1.2), 0, 1)
        return im, a, d * (inside > 0.5)
    def lay(bg, im, a, d):
        sh = blur(np.roll(np.roll(d, int(W * 0.012), 1), int(W * 0.010), 0), W / 130)
        bg = bg * (1 - 0.5 * sh[..., None])
        bg = over(bg, np.float32([0.95, 0.97, 0.98]) * (0.92 + 0.1 * fib)[..., None], d)
        return over(bg, im, a)
    wid = max(W * 0.24, (S.box(c.t)[2] - S.box(c.t)[0]) * 0.72)
    for i, (side, sc, deg, mono) in enumerate([(-1, 1.06, 5, (0.95, 0.97, 0.98)), (1, 0.9, -7, (0.35, 0.42, 1.0))]):
        t = int((0.17 + 0.37 * (i + beat)) * S.n) % S.n  # a different freeze on every beat
        q = ease_out((c.u - 0.1 - 0.08 * i) / 0.22, 4)
        im, a, d = cut(t, sc, side * wid * q + (cx - S.cen(t)[0]), H * 0.03 * i, deg, mono, W / 150)
        bg = lay(bg, im, a * (q > 0.02), d * (q > 0.02))
    im, a, d = cut(c.t, 1.05, 0, 0, 0, None, W / 120)
    out = lay(bg, im, a, d)
    if c.P.get("text"):
        t = np.zeros((H, W), np.uint8)
        txt_layer(t, words(c, ""), HEAVY, (W * 0.5, H * 0.88), int(H * 0.2), 2)
        t = flt(t) * (0.6 + 0.4 * ss(0.3, 0.5, fib))
        out = over(out, np.float32([0.05, 0.05, 0.06]), t)
    return over(img, np.clip(out, 0, 1), np.full((H, W), k, np.float32))


# ----- screens ------------------------------------------------------------------------------------

def hud_text(lay, items):
    im = Image.fromarray(lay)
    d = ImageDraw.Draw(im)
    for text, at, px, anchor in items:
        d.text(at, text, font=font(MONO, max(8, int(px))), fill=255, anchor=anchor)
    lay[:] = np.array(im)


@fx("telemetry-hud", "graphic")
def hud(S, img, c, col=None):
    """A tracking box that really follows the performer, with their real position and speed read out."""
    W, H = S.w, S.h
    has = S._m is not None and (S.mask_conf or 0) > 0.3
    lay, thin = np.zeros((H, W), np.uint8), np.zeros((H, W), np.uint8)
    x0, y0, x1, y1 = S.box(c.t)
    s = max(1, W // 640)
    lock = ease_out(c.u / 0.4)
    pad = W * (0.012 + 0.2 * (1 - lock))
    bx = [max(6, x0 - pad), max(6, y0 - pad), min(W - 6, x1 + pad), min(H - 6, y1 + pad)]
    L = W * 0.035
    if has:
        for px, py, sx, sy in ((bx[0], bx[1], 1, 1), (bx[2], bx[1], -1, 1), (bx[0], bx[3], 1, -1), (bx[2], bx[3], -1, -1)):
            cv2.line(lay, (int(px), int(py)), (int(px + L * sx), int(py)), 255, s * 2, cv2.LINE_AA)
            cv2.line(lay, (int(px), int(py)), (int(px), int(py + L * sy)), 255, s * 2, cv2.LINE_AA)
        cx, cy = S.cen(c.t)
        hy = y0 + (y1 - y0) * 0.2
        R = W * 0.04
        for i in range(3):
            a = math.degrees(c.u * (1.6 - i * 0.7)) + i * 120
            cv2.ellipse(thin, (int(cx), int(hy)), (int(R + i * W * 0.008),) * 2, a, 0, 250 - i * 60, 220, s, cv2.LINE_AA)
        # Tiny crosses on corners the tracker is really using.
        if c.t % 4 == 0 or "pts" not in c.st:
            g = cv2.cvtColor(cv2.resize(S.f[c.t], (480, int(480 * H / W))), cv2.COLOR_BGR2GRAY)
            p = cv2.goodFeaturesToTrack(g, 26, 0.02, 22)
            c.st["pts"] = [] if p is None else p[:, 0] * W / 480
        for px, py in c.st["pts"]:
            q = W * 0.004
            cv2.line(thin, (int(px - q), int(py)), (int(px + q), int(py)), 170, 1, cv2.LINE_AA)
            cv2.line(thin, (int(px), int(py - q)), (int(px), int(py + q)), 170, 1, cv2.LINE_AA)
        vx, vy = S.vel(c.t)
        rx = bx[2] + W * 0.012 if bx[2] < W * 0.8 else bx[0] - W * 0.012
        an = "ls" if bx[2] < W * 0.8 else "rs"
        fs = H * 0.028
        hud_text(lay, [("SUBJECT 01", (rx, bx[1] + fs), fs, an), (f"X {int(cx):04d}  Y {int(cy):04d}", (rx, bx[1] + fs * 2.4), fs * 0.8, an), (f"SPEED {math.hypot(vx, vy) * S.fps / W * 100:05.1f}", (rx, bx[1] + fs * 3.6), fs * 0.8, an), (f"LOCK {int(100 * lock * (S.mask_conf or 0)):02d}%", (rx, bx[1] + fs * 4.8), fs * 0.8, an)])
    fs = H * 0.03
    f = c.t
    hud_text(lay, [(f"00:00:{f // S.fps:02d}:{f % S.fps:02d}", (W * 0.95, H * 0.075), fs, "rs"), ("CAM 04", (W * 0.05, H * 0.075), fs, "ls")])
    for i in range(24):  # a level meter reading the real brightness across the frame
        col_l = S.f[c.t][int(H * 0.2):int(H * 0.8):24, int(i / 24 * W):int((i + 1) / 24 * W):12].mean() / 255
        xx = int(W * (0.05 + i * 0.008))
        cv2.line(thin, (xx, int(H * 0.94)), (xx, int(H * (0.94 - 0.11 * col_l))), 210, s * 2)
    tint_ = np.float32(col or colour_of(c.P, (0.55, 1.0, 0.72)))
    k = min(1, c.k * 1.4) * (0.86 + 0.14 * ((c.t // 2) % 2))
    a = np.clip(flt(lay) + flt(thin) * 0.62, 0, 1)
    img = img * (1 - 0.4 * (blur(a, 5) * k)[..., None])
    return emit(img, (a * k)[..., None] * tint_, 0.25, 0.6)


@fx("camcorder-hud", "graphic")
def camcorder(S, img, c):
    """A camcorder's own display: thirds, brackets, REC and a running clock."""
    W, H = S.w, S.h
    lay, thin = np.zeros((H, W), np.uint8), np.zeros((H, W), np.uint8)
    s = max(1, W // 700)
    for i in (1, 2):
        cv2.line(thin, (W * i // 3, int(H * 0.08)), (W * i // 3, int(H * 0.92)), 90, s)
        cv2.line(thin, (int(W * 0.05), H * i // 3), (int(W * 0.95), H * i // 3), 90, s)
        for j in (1, 2):
            q = W // 110
            cv2.line(lay, (W * i // 3 - q, H * j // 3), (W * i // 3 + q, H * j // 3), 255, s)
            cv2.line(lay, (W * i // 3, H * j // 3 - q), (W * i // 3, H * j // 3 + q), 255, s)
    L = W // 22
    for px, py, sx, sy in ((0.05, 0.08, 1, 1), (0.95, 0.08, -1, 1), (0.05, 0.92, 1, -1), (0.95, 0.92, -1, -1)):
        a, b = int(px * W), int(py * H)
        cv2.line(lay, (a, b), (a + L * sx, b), 255, s * 2)
        cv2.line(lay, (a, b), (a, b + L * sy), 255, s * 2)
    fs = H * 0.032
    hud_text(lay, [("REC", (W * 0.905, H * 0.15), fs, "rs"), (f"00:00:{c.t // S.fps:02d}:{c.t % S.fps:02d}", (W * 0.5, H * 0.895), fs * 0.9, "ms")] + ([(words(c, ""), (W * 0.075, H * 0.885), fs, "ls")] if c.P.get("text") else []))
    k = min(1, c.k * 1.5)
    img = over(img, np.float32([1, 1, 1]), np.clip(flt(lay) * 0.92 + flt(thin) * 0.5, 0, 1) * k)
    dot = np.zeros((H, W), np.uint8)
    cv2.circle(dot, (int(W * 0.922), int(H * 0.139)), int(H * 0.012), 255, -1, cv2.LINE_AA)
    return over(img, np.float32([0.15, 0.15, 0.95]), flt(dot) * k * (0.35 + 0.65 * (math.sin(c.u * 6.28) > 0)))


def _lut(stops):
    x = np.linspace(0, 1, 256)
    ks = np.array([s[0] for s in stops])
    return np.stack([np.interp(x, ks, [s[1][i] for s in stops]) for i in range(3)], -1).astype(np.float32)


THERMAL = _lut([(0, (0.16, 0.02, 0.03)), (0.22, (0.55, 0.05, 0.25)), (0.42, (0.55, 0.05, 0.75)), (0.6, (0.12, 0.25, 0.98)), (0.8, (0.08, 0.75, 1.0)), (1, (0.85, 1.0, 1.0))])


@fx("nightwatch", "film")
def nightwatch(S, img, c):
    """Night vision, or a heat camera on which the performer is the warm thing in the room."""
    mode = c.P.get("mode", "night")
    r = np.random.default_rng(S.seed + c.t)
    g = luma(img)
    k = min(1, c.k * 1.6)
    has = S._m is not None and (S.mask_conf or 0) > 0.3
    if mode == "thermal":
        heat = blur(g, 1.2) * 0.42
        if has:
            m = S.mask(c.t)
            heat = heat * (1 - m) * 0.8 + (0.40 + 0.62 * np.clip(blur(g, 1.2) / max(0.25, float(np.quantile(g[m > 0.5], 0.95)) if (m > 0.5).any() else 0.6), 0, 1) ** 0.8 + 0.10 * (blur(m, S.w / 40) - 0.6)) * m
        out = THERMAL[(np.clip(heat, 0, 1) * 255).astype(np.uint8)]
        col = (1, 1, 1)
    else:
        a = np.clip(g ** 0.7 * 0.98 + 0.03, 0, 1)
        a = np.clip(a + blur(np.clip(a - 0.78, 0, 1), S.w / 70) * 1.5, 0, 1)
        nz = r.standard_normal((S.h // 2, S.w // 2)).astype(np.float32)
        a = np.clip(a + up(nz, S.w, S.h) * 0.075, 0, 1)
        out = a[..., None] * np.float32([0.42, 1.0, 0.5]) * 0.95 + (a ** 5)[..., None] * 0.35
        col = (0.55, 1.0, 0.65)
    x, y = grid(S.w, S.h)
    out = out * (0.86 + 0.14 * np.cos(y * math.pi * 2 / max(2, S.h / 270)))[..., None]
    out = out * (1 + 0.25 * np.exp(-(((y - (c.u * 0.33 % 1.2) * S.h) / (S.h * 0.02)) ** 2)))[..., None]
    v = 1 - 0.5 * ss(0.42, 0.75, np.sqrt((x / S.w - 0.5) ** 2 + (y / S.h - 0.5) ** 2))
    out = over(img, np.clip(out * v[..., None], 0, 1), np.full((S.h, S.w), k, np.float32))
    return hud(S, out, c, col) if c.P.get("hud", True) else out


@fx("laser-lock", "behind")
def laser(S, img, c):
    """Two rigs behind the performer fan their beams through haze, sweep together, and close on them. Solid only where there is smoke to catch it."""
    W, H = S.w, S.h
    col = np.array(colour_of(c.P, (0.14, 0.12, 1.0)), np.float32)
    has = S._m is not None and (S.mask_conf or 0) > 0.3
    m = S.mask(c.t) if has else np.zeros((H, W), np.float32)
    cx, cy = S.cen(c.t)
    n = int(5 + 5 * c.I)
    close = 0.35 + 0.65 * (0.5 + 0.5 * math.cos(c.u * 1.5))
    k2 = 2
    lay2 = np.zeros((H * k2, W * k2), np.uint8)
    for side in (-1, 1):
        o = np.array([W * (0.5 + side * 0.60), -H * 0.10])
        aim = math.atan2(cy + H * 0.1 - o[1], cx - o[0]) + 0.12 * math.sin(c.u * 0.9 + side)
        for i in range(n):
            a = aim + (i / (n - 1) - 0.5) * 1.05 * close
            e = o + np.array([math.cos(a), math.sin(a)]) * W * 1.7
            cv2.line(lay2, tuple((o * k2 * 8).astype(int).tolist()), tuple((e * k2 * 8).astype(int).tolist()), 255 if i in (0, n - 1) else 200, max(1, W // 700), cv2.LINE_AA, 3)
    beam = flt(cv2.resize(lay2, (W, H), interpolation=cv2.INTER_AREA))
    x, y = grid(W, H)
    haze = np.clip(0.18 + 1.25 * noise(W, H, 2.0, c.u * 0.05, -c.u * 0.02) ** 1.5, 0, 1.3)
    fall = 1 - 0.55 * ss(0.1, 1.1, y / H)
    l = beam * haze * fall * (1 - m)
    # The sheet of light between the beams, which is what makes a fan look solid.
    sheet = blur(l, W / 60) * 1.6
    lay = l[..., None] * (col * 0.65 + 0.35) * 1.15 + blur(l, W / 260)[..., None] * col * 1.8 + sheet[..., None] * col
    k = min(1, c.k * 1.2)
    img = np.clip(img * (1 - 0.32 * k), 0, 1)
    if has:
        img = np.clip(img + (rim_of(m, W) * (0.25 + blur(l, W / 30) * 6) * k)[..., None] * col * 0.8, 0, 1)
    return emit(img, lay * k, 0.6, 0.8)


# ----- openings ---------------------------------------------------------------------------------------

def tear_shape(W, H, open_, cx, seed, slant=0.25):
    """Signed distance (px, < 0 inside) to a jagged vertical rip."""
    y = np.arange(H, dtype=np.float32)
    n1 = noise(H, 8, 2.2, seed * 0.13, 0)[3] - 0.5
    n2 = noise(H, 8, 9, seed * 0.29, 0, "fine")[3] - 0.5
    spine = cx + (y - H / 2) * slant + n1 * W * 0.16
    prof = np.clip(np.sin(np.clip(y / H, 0, 1) * math.pi), 0, 1) ** 0.6
    reach = np.clip(open_ * 2.2 - (1 - prof) * 0.9, 0, 1)
    half_ = W * (0.02 * reach + 0.62 * open_ ** 1.6 * (0.25 + 0.75 * prof)) * (reach > 0) + n2 * W * 0.03 * min(1, open_ * 4) * reach
    x = np.arange(W, dtype=np.float32)
    return np.abs(x[None] - spine[:, None]) - half_[:, None], x[None] - spine[:, None]


def rip(A, B, open_, W, H, cx, seed, hold=None, glow=(1.0, 0.85, 0.6)):
    """
    A comes apart along a seam and B is behind it. No torn paper: the edge is
    where the picture bends, like looking past the rim of a thick lens, with a
    trace of colour split and the light of the other place coming through.
    """
    d, side = tear_shape(W, H, open_, cx, seed)
    d = blur(d, W / 260)
    ins = ss(W * 0.0035, -W * 0.0035, d)
    if hold is not None:
        ins = ins * hold
    on = min(1, open_ * 6)
    # Both pictures are squeezed towards the seam, hardest right at it.
    near_out = np.exp(-np.clip(d, 0, None) / (W * 0.045))
    near_in = np.exp(-np.clip(-d, 0, None) / (W * 0.035))
    sgn = np.sign(side)
    out = np.empty_like(A)
    for ch, s in ((0, 0.88), (1, 1.0), (2, 1.13)):
        a = warp(A[..., ch], -sgn * near_out ** 2 * W * 0.085 * on * s, near_out * 0)
        b = warp(B[..., ch], sgn * near_in ** 2 * W * 0.075 * on * s, near_in * 0)
        if hold is not None:  # the wall opens, never the person standing in front of it
            a = A[..., ch] * (1 - hold) + a * hold
        out[..., ch] = a * (1 - ins) + b * ins
    # The other place lights the edge of this one, in its own colour.
    other = B.mean((0, 1))
    hue = np.float32(glow) * 0.35 + 0.65 * other / max(float(other.max()), 1e-3)
    k = on * (hold if hold is not None else 1.0)
    spill = np.exp(-np.clip(d, 0, None) / (W * 0.09)) * (1 - ins) * k
    out = out * (1 + (spill * 0.75)[..., None] * hue)
    seam = np.exp(-((d / (W * 0.0022)) ** 2)) * (0.35 + 0.65 * noise(W, H, 5, 0, seed * 0.1)) * k
    return emit(np.clip(out, 0, 1), (seam * 0.42)[..., None] * hue, 0.5, 0.9)


@fx("reality-portal", "plate")
def portal(S, img, c):
    """The wall behind the performer rips open on somewhere else, stays open, and closes."""
    st = c.st
    if "b" not in st:
        src = plate_image(c.P["plate"]) if c.P.get("plate") else None
        st["b"] = None if src is None and S.others else (src if src is not None else plate_image("other-world"))
        st["cx"] = clamp(S.cen(c.t)[0] + S.w * float(c.P.get("offset", 0.0)), S.w * 0.2, S.w * 0.8)
    b = st["b"] if st["b"] is not None else S.others[c.t % len(S.others)] if S.others else S.f[(c.t + S.n // 2) % S.n]
    if b.shape[:2] != (S.h, S.w):
        s = max(S.w / b.shape[1], S.h / b.shape[0])
        b = cv2.resize(b, None, fx=s, fy=s)[: S.h, : S.w]
        st["b"] = b
    op = 0.5 * ease_out(c.u / 0.5) * smooth((c.dur - c.u) / 0.35) * (0.6 + 0.5 * c.I) + 0.012 * math.sin(c.u * 7)
    cx = (S.cam(c.t, c.f0) @ np.array([st["cx"], S.h / 2, 1.0]))[0]
    return rip(img, zoom(flt(b), 1.1, tx=(st["cx"] - cx) * 0.3), clamp(op), S.w, S.h, cx, S.seed, hold_of(S, c.t))
