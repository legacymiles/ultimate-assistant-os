# ---------------------------------------------------------------------------
# Effects that stand on a measurement: the solved camera, the distance of every
# pixel, a wall that is followed, the performer's own hands. Each names what it
# needs, and the compositor checks it on the shot before it is used; none of
# them is faked when the measurement is not there.
# ---------------------------------------------------------------------------
import math

import cv2
import numpy as np

import nets
import solid
import space
from core import blur, clamp, ease_out, flt, luma, noise, over, rot, screen, smooth, ss, u8, up
from effects import HEAVY, MONO, SERIF, clean_plate, colour_of, font, fx, membrane
from graphics import hold_of, title_hold

INK = {"serif": SERIF, "mono": MONO}


def behind(S, t, z, soft=0.06):
    """1 where something at distance z can be seen: hidden by whatever really stands nearer than it."""
    d = space.distance(S, t)
    h = ss(z * (1 - soft), z * (1 + soft * 0.4), d)
    if z > 1.02:  # the cut-out has the cleaner edge round the performer
        h = np.minimum(h, hold_of(S, t))
    return h


# ----- light --------------------------------------------------------------------------------

def lit_from(S, t, at, colour, power=1.0, shadows=True):
    """
    A lamp at a real place in the scene: how much light each pixel would take from it, by the way its
    surface faces, how far it is, and whether something stands between. Low resolution; light is soft.
    """
    N, P = space.normals(S, t)
    v = np.asarray(at, np.float32) - P
    d = np.linalg.norm(v, axis=-1) + 1e-6
    lam = np.clip((N * (v / d[..., None])).sum(-1), 0, 1) * 0.85 + 0.15
    e = lam / (0.35 + d ** 2) * power
    if shadows:
        h, w = d.shape
        f = (S.space().f if S.space().kind else 1.2 * S.w) * w / S.w
        z = P[..., 2]
        open_ = np.ones((h, w), np.float32)
        for i in range(1, 11):
            q = P + v * (i / 11.0)
            u, vv = q[..., 0] / np.maximum(q[..., 2], 0.05) * f + w / 2, q[..., 1] / np.maximum(q[..., 2], 0.05) * f + h / 2
            s = cv2.remap(z, u.astype(np.float32), vv.astype(np.float32), cv2.INTER_LINEAR, borderValue=99)
            gap = q[..., 2] - s
            open_ = np.minimum(open_, 1 - ss(0.05, 0.16, gap) * ss(0.9, 0.5, gap))  # a thin thing throws a thin shadow
        e = e * (0.25 + 0.75 * blur(open_, 1.6))
    return up(blur(e.astype(np.float32), 1.0), S.w, S.h)[..., None] * np.float32(colour)


@fx("relight-sweep", "lens", needs="depth")
def relight(S, img, c):
    """A lamp passes through the scene. Faces, clothes and walls take it by the way they face, and throw shadows."""
    col = colour_of(c.P, (0.72, 0.86, 1.0))
    way = -1 if S.light(c.f0)[2] > 0 else 1  # it enters from the darker side
    if c.P.get("from") in ("left", "right"):
        way = 1 if c.P["from"] == "left" else -1
    p = smooth(c.n) if c.P.get("pass") != "hold" else 0.32 + 0.1 * math.sin(c.u * 1.2)
    at = (way * (-1.15 + 2.3 * p), -0.42 + 0.12 * math.sin(p * math.pi), 0.72 - 0.25 * math.sin(p * math.pi))
    e = lit_from(S, c.t, at, col, 1.15)
    # The room goes down a stop so the lamp has somewhere to land; an open sky is not in the room.
    room = np.clip(1.25 / np.maximum(space.distance(S, c.t), 0.3), 0, 1) ** 1.5
    own = ss(0.72, 0.96, img.max(-1)) * ss(0.35, 0.75, luma(img))  # a flame or a lamp makes its own light
    base = img * (1 - 0.40 * c.k * (room * (1 - own))[..., None])
    lamp = np.minimum(e, 0.95) * room[..., None]
    lift = 1 + lamp * 2.1 * c.k * ((1 - 0.72 * ss(0.45, 0.95, luma(img))) * (1 - own))[..., None]  # white cloth is already near the top
    out = base * lift + lamp * 0.03 * c.k
    return np.where(out > 0.8, 0.8 + 0.2 * (1 - np.exp(-(out - 0.8) / 0.2)), np.clip(out, 0, 1))


# ----- distance -----------------------------------------------------------------------------

_DISC = {}


def lens_blur(a, r):
    """The round, even blur of a lens, not the soft fall-off of a filter."""
    if r < 0.7:
        return a
    n = int(round(r))
    if n not in _DISC:
        y, x = np.mgrid[-n:n + 1, -n:n + 1]
        d = np.clip(n + 0.5 - np.hypot(x, y), 0, 1).astype(np.float32)
        _DISC[n] = d / d.sum()
    return cv2.filter2D(a, -1, _DISC[n], borderType=cv2.BORDER_REFLECT_101)


def defocus(S, img, t, zf, amount):
    """The picture as a fast lens focused at distance zf would have taken it. Near things blur over far ones, never the reverse."""
    z = space.distance(S, t)
    w2, h2 = S.w // 2, S.h // 2
    lin = np.clip(cv2.resize(img, (w2, h2), interpolation=cv2.INTER_AREA), 0, 1) ** 2.2
    lin = lin * (1 + 5.0 * np.clip(luma(lin) - 0.6, 0, 1)[..., None])  # lamps keep their energy when they spread
    zz = cv2.resize(z, (w2, h2), interpolation=cv2.INTER_AREA)
    m = cv2.resize(hold_of(S, t), (w2, h2), interpolation=cv2.INTER_AREA)
    near = 1 - m if S._m is not None and (S.mask_conf or 0) > 0.3 else (zz < 1.2).astype(np.float32)
    coc = lambda q: np.abs(1 / np.maximum(q, 0.15) - 1 / zf) * amount * w2
    # Far layer, in five depths of blur, with nothing of the performer leaking into it.
    w = (1 - near) + 1e-3
    c = np.clip(coc(zz), 0, w2 * 0.03)
    steps = [0, w2 * 0.004, w2 * 0.009, w2 * 0.017, w2 * 0.03]
    lv = []
    for r in steps:
        d = lens_blur(w, r)
        lv.append(lens_blur(lin * w[..., None], r) / d[..., None])
    far = lv[0]
    for a, b, x, y in zip(steps, steps[1:], lv, lv[1:]):
        k = np.clip((c - a) / (b - a), 0, 1)[..., None]
        far = far * (1 - k) + y * k if a else x * (1 - k) + y * k
    r = float(np.clip(coc(1.0), 0, w2 * 0.022))
    na = lens_blur(near, r)
    nc = lens_blur(lin * near[..., None], r)
    out = far * (1 - na[..., None]) + nc
    out = np.clip(out, 0, 1) ** (1 / 2.2)
    out = cv2.resize(out, (S.w, S.h), interpolation=cv2.INTER_CUBIC)
    # Whatever is in focus keeps the camera's own detail.
    sharp = np.clip(1 - np.where(up(near, S.w, S.h) > 0.5, r, up(c, S.w, S.h)) / 1.4, 0, 1)
    return over(np.clip(out, 0, 1), img, cv2.GaussianBlur(sharp.astype(np.float32), (0, 0), 1.2))


@fx("rack-focus", "lens", needs="depth")
def rack(S, img, c):
    """Focus moves through the real distances of the scene: from the place to the performer, or away from them."""
    if "far" not in c.st:
        d = space.distance(S, c.f0, False)
        c.st["far"] = float(clamp(np.quantile(d, 0.8), 1.7, 6))
    far, turn = c.st["far"], float(c.P.get("at") or 0.45)
    p = smooth((c.u - turn * c.dur + 0.3) / 0.6)
    if c.P.get("to") == "place":
        p = 1 - p
    zf = 1 / (1 / far * (1 - p) + 1.0 * p)
    # A pull settles: it runs a hair past and comes back.
    zf *= 1 + 0.05 * math.sin(clamp((c.u - turn * c.dur - 0.25) / 0.35) * math.pi)
    return defocus(S, img, c.t, zf, 0.030 * c.I * min(1, c.k * 3 / max(c.I, 0.05)))


@fx("depth-haze", "front", needs="depth")
def haze(S, img, c):
    """Air with weight: what is far fades into it, what is near stays clear, and it drifts at its own depth."""
    z = space.distance(S, c.t)
    if "tone" not in c.st:
        # Haze takes the colour of the distance it hides, not of the brightest lamp in the shot.
        f, d = flt(S.f[c.f0])[::8, ::8].reshape(-1, 3), space.distance(S, c.f0)[::8, ::8].ravel()
        g = luma(f[None])[0]
        far = f[(d > 1.4) & (g < np.quantile(g, 0.93))]
        m = np.median(far if len(far) > 60 else f, 0)
        lev = float(m.mean())
        c.st["tone"] = np.float32(colour_of(c.P, tuple(0.30 + 0.70 * m / max(1e-3, float(m.max()))))) * clamp(0.13 + lev * 1.15, 0.12, 0.66)
    tone = c.st["tone"]
    M = S.cam(c.t, c.f0)
    ox, oy = -float(M[0, 2]) / S.w * 2.0, -float(M[1, 2]) / S.h
    n = 0.62 * noise(S.w, S.h, 1.8, ox * 0.6 + c.u * 0.045, oy * 0.6 - c.u * 0.01, "soft") + 0.38 * noise(S.w, S.h, 4.2, ox + c.u * 0.09, oy + 0.4 - c.u * 0.02)
    y = np.linspace(0, 1, S.h, dtype=np.float32)[:, None]
    dens = (0.35 + 1.0 * n) * (0.62 + 0.6 * y)
    a = 1 - np.exp(-np.clip(np.minimum(z, 5) - 0.86, 0, None) * dens * 0.62 * c.k * 1.5)
    # Light spreads in it: lamps inside the haze grow a halo.
    glow = blur(np.clip(img - 0.55, 0, 1), S.w / 26) * 1.5
    return np.clip(over(img, np.clip(tone + glow, 0, 1), a.astype(np.float32)), 0, 1)


@fx("dolly-zoom", "lens", needs="depth mask cam", fallback="image-punch")
def dolly_zoom(S, img, c):
    """The camera backs away while the lens closes in: the performer stays the same size and the place behind them swells towards the lens."""
    p = smooth(c.u / max(0.5, c.dur * 0.92)) * c.I
    push = -0.62 * p
    if push > -0.004:
        return img
    if "plate" not in c.st or c.t % 3 == 0:
        c.st["plate"], _ = clean_plate(S, c.t)
    z = np.clip(cv2.resize(space.distance(S, c.t, False), (S.w // 4, S.h // 4)), 1.0, 9)
    m = cv2.resize(S.mask(c.t), (S.w // 4, S.h // 4))
    hole = cv2.dilate((m > 0.1).astype(np.uint8), np.ones((7, 7), np.uint8))
    z = blur(cv2.inpaint(u8(np.clip(z / 9, 0, 1)), hole, 5, cv2.INPAINT_TELEA).astype(np.float32) / 255 * 9, 3)
    # Size of a thing at distance z after the move, against now; the performer (z = 1) keeps theirs.
    s = up((1 - push) * z / (z - push), S.w, S.h)
    cx, cy = S.cen(c.t)
    cy = cy * 0.6 + S.h * 0.2
    y, x = np.mgrid[0:S.h, 0:S.w].astype(np.float32)
    inv = 1 / np.maximum(s, 0.3)
    bg = cv2.remap(c.st["plate"].astype(np.float32), cx + (x - cx) * inv, cy + (y - cy) * inv, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT_101)
    a = S.mask(c.t)
    return np.clip(over(bg, img, ss(0.12, 0.8, a)), 0, 1)


# ----- things on surfaces ---------------------------------------------------------------------

def lettering(text, face, w, h):
    """Letters filling a w x h sheet, as big as they fit."""
    size = h
    f = font(face, size)
    from PIL import Image, ImageDraw
    x0, y0, x1, y1 = f.getbbox(text)
    k = min(w * 0.94 / (x1 - x0), h * 0.86 / (y1 - y0))
    f = font(face, max(8, int(size * k)))
    x0, y0, x1, y1 = f.getbbox(text)
    im = Image.new("L", (w, h), 0)
    ImageDraw.Draw(im).text(((w - x1 + x0) / 2 - x0, (h - y1 + y0) / 2 - y0), text, font=f, fill=255)
    return np.array(im)


@fx("wall-projection", "plate", needs="flat")
def wall_projection(S, img, c):
    """
    A flat surface in the shot is followed with its own perspective, and a second shot is projected on it, or
    lettering painted on it. The wall's grain and shadows stay on top; the performer passes in front.
    """
    q0, Hs, sure = S._flat
    text = str(c.P.get("text") or "").upper().strip()
    ref = np.float32([(0, 0), (1024, 0), (1024, 576), (0, 576)])
    M = Hs[c.t] @ Hs_inv(S, c.f0) @ cv2.getPerspectiveTransform(ref, c.st.setdefault("q", cv2.perspectiveTransform(q0.reshape(-1, 1, 2).astype(np.float64), Hs[c.f0]).reshape(-1, 2).astype(np.float32)))
    hold = hold_of(S, c.t)
    wall = luma(img)
    grain = np.clip(wall / np.maximum(blur(wall, S.w / 40), 0.04), 0.55, 1.5)[..., None]
    k = min(1, c.k * 1.5) * float(sure[c.t])  # it leaves when the wall can no longer be followed; it never slides
    if k <= 0.01:
        return img
    if text:
        if "ink" not in c.st:
            c.st["ink"] = lettering(text, INK.get(c.P.get("face"), HEAVY), 1024, 576)
        a = flt(cv2.warpPerspective(c.st["ink"], M, (S.w, S.h), flags=cv2.INTER_AREA))
        a = a * (0.82 + 0.18 * np.clip(grain[..., 0], 0, 1)) * (0.9 + 0.2 * (noise(S.w, S.h, 9, 0.2, 0.1, "fine") - 0.5))
        a = np.clip(blur(a, S.w / 2200), 0, 1) * hold * k * smooth(c.u / 0.25)
        paint = np.float32(colour_of(c.P, (0.93, 0.95, 0.97)))
        room = blur(img, S.w / 30)
        lit = np.clip(luma(room) * 1.6 + 0.20, 0.2, 0.94)[..., None] * (0.55 + 0.45 * room / np.maximum(room.max(-1, keepdims=True), 1e-3))
        return np.clip(over(img, np.clip(paint * lit * grain, 0, 1), a), 0, 1)
    src = S.others[min(c.t, len(S.others) - 1)] if S.others else S.f[max(0, S.n - 1 - c.t)]
    pic = cv2.resize(src, (1024, 576), interpolation=cv2.INTER_AREA)
    edge = np.zeros((576, 1024), np.uint8)
    cv2.rectangle(edge, (10, 10), (1013, 565), 255, -1)
    edge = cv2.GaussianBlur(edge, (0, 0), 5)
    im = flt(cv2.warpPerspective(pic, M, (S.w, S.h), flags=cv2.INTER_AREA))
    a = flt(cv2.warpPerspective(edge, M, (S.w, S.h), flags=cv2.INTER_AREA))
    flick = 0.95 + 0.05 * math.sin(c.t * 2.1) * math.sin(c.t * 0.7)
    beam = im * a[..., None] * (hold * k * flick * smooth(c.u / 0.2))[..., None]
    lin = beam * grain * (0.62 + 0.6 * np.clip(blur(img, S.w / 60) * 1.6, 0.1, 1))
    dark = img * (1 - 0.30 * (a * hold * k)[..., None])
    out = screen(dark, np.clip(lin * 1.25, 0, 1))
    # What the wall gives back lights the edge of the person in front of it.
    spill = blur(beam, S.w / 14) * (1 - hold)[..., None] * np.clip(blur(hold, S.w / 40) * 2.4, 0, 1)[..., None]
    return np.clip(out + spill * 0.55 * (0.3 + img), 0, 1)


def Hs_inv(S, t):
    return np.linalg.inv(S._flat[1][t])


def stand_spot(S, t0):
    """Where on the solved floor something can stand and be seen: (place, radius, share in view), or None."""
    sp = S.space()
    a, nn, _ = S._floor
    best = None
    ends = sorted({t0, (t0 + S.n - 1) // 2, S.n - 1})
    for z in (1.5, 1.9, 2.5, 3.2):
        for fx_ in (0.16, 0.28, 0.4, 0.5, 0.6, 0.72, 0.84):
            X = sp.lift(fx_ * S.w, S.h * 0.5, z, t0)
            X = X - nn * float((X - a) @ nn)
            r = 0.27 * z ** 0.55
            see = []
            for t in ends:
                p, zz = sp.project([X, X + nn * 2 * r], t)
                if zz.min() < 0.2:
                    see.append(0.0)
                    continue
                h = abs(p[0, 1] - p[1, 1])
                x0, x1, y0, y1 = p[0, 0] - h / 2, p[0, 0] + h / 2, p[1, 1], p[0, 1]
                X0, X1, Y0, Y1 = (int(clamp(v, 0, m)) for v, m in ((x0, S.w), (x1, S.w), (y0, S.h), (y1, S.h)))
                if X1 - X0 < 8 or Y1 - Y0 < 8:
                    see.append(0.0)
                    continue
                d = behind(S, t, float(zz[0]))[Y0:Y1, X0:X1]
                foot = d[int(d.shape[0] * 0.8):].mean()  # its feet have to show, or it floats
                see.append(float(d.sum() / max(1.0, (x1 - x0) * (y1 - y0))) * (0.45 + 0.55 * float(foot)))
            v = min(see)
            if best is None or v * (1.15 - 0.08 * z) > best[2] * (1.15 - 0.08 * best[3]):
                best = (X, r, v, z)
    return best[:3] if best and best[2] > 0.42 else None


@fx("grounded-object", "behind", needs="solve floor depth")
def grounded(S, img, c):
    """
    A solid thing stands on the real floor of the shot. The camera was solved, so it turns and grows as the
    camera moves; whatever is nearer hides it; it throws a shadow on the floor and shows in it.
    """
    sp, st = S.space(), c.st
    X, r, _ = S._spot
    kind = c.P.get("object") if c.P.get("object") in ("ring", "cube", "sphere", "gem") else "ring"
    if "C" not in st:
        nn, size = S._floor[1], r * (0.9 if kind == "cube" else 1.0)
        st["X"], st["n"], st["r"] = X, nn, size
        st["C"] = X + nn * size * (0.90 if kind == "ring" else 0.61 if kind == "cube" else 0.8)
        f = np.cross(nn, [0, 0, 1.0])
        f /= np.linalg.norm(f)
        st["B"] = np.stack([f, -nn, np.cross(f, -nn)], 1)
    turn = 0.35 + 0.22 * c.u
    stand = rot(math.pi / 2, 0, 0) if kind == "ring" else np.eye(3)
    Ro = st["B"] @ rot(0, turn, 0) @ stand
    R = sp.R[c.t]
    P = sp.cam(st["C"], c.t)[0]
    if P[2] < 0.15:
        return img
    env, lx = solid.environment(S.f[c.t]), S.light(c.t)[2]
    mat = c.P.get("material") if c.P.get("material") in solid.MATERIAL else "chrome"
    z = float(P[2])
    hold = behind(S, c.t, z)
    k = min(1, c.k * 7)  # it is there on the cut; nothing solid fades in
    # The floor first: a wide soft shadow away from the lamp, a tight dark one where it touches.
    ang = np.linspace(0, 2 * math.pi, 40, endpoint=False)
    b = st["B"]
    flat = 0.30 if kind == "ring" else 1.0
    for wide, dark, soft, off in ((1.3, 0.42, 36, 0.4), (0.7, 0.72, 120, 0.05)):
        dx = b[:, 0] * math.cos(turn) - b[:, 2] * math.sin(turn)
        dz = b[:, 0] * math.sin(turn) + b[:, 2] * math.cos(turn)
        ring = [st["X"] + (dx * math.cos(q) + dz * math.sin(q) * flat) * st["r"] * wide - b[:, 0] * lx * off * st["r"] for q in ang]
        p, zz = sp.project(ring, c.t)
        if (zz > 0.05).all():
            s = np.zeros((S.h, S.w), np.float32)
            cv2.fillPoly(s, [p.astype(np.int32)], 1.0, cv2.LINE_AA)
            s = blur(s, S.w / soft) * hold * k * dark
            img = img * (1 - s[..., None])
    fpx = sp.f
    # Its image in the floor: the same thing upside down under it, dim and soft.
    a = st["X"]
    mir = lambda v: v - 2 * float((v - a) @ st["n"]) * st["n"]
    Pm = sp.cam(mir(st["C"]), c.t)[0]
    if Pm[2] > 0.15:
        part = solid.draw(S.w, S.h, kind, None, 0, st["r"] * fpx, None, env, mat, lx, half=True, pose=(Pm * fpx, R @ Ro, fpx))
        dimmer = np.clip(luma(blur(img, S.w / 90)) * 1.4 + 0.25, 0, 1)
        img = solid.place(img, part, hold * dimmer, 0.20 * k, shadow=0, focus=S.w / 160)
    part = solid.draw(S.w, S.h, kind, None, 0, st["r"] * fpx, None, env, mat, lx, pose=(P * fpx, R @ Ro, fpx), colour=colour_of(c.P, None))
    return solid.place(img, part, hold, k, shadow=0, light=lx, focus=S.w / 1300)


# ----- the performer's own hands ----------------------------------------------------------------

@fx("hand-light", "front", needs="pose depth", fallback="neon-trails")
def hand_light(S, img, c):
    """Light held in the performer's hands: it follows the real finger joints, leaves a long-exposure line where they moved, and lights them."""
    B = space.body(S)
    core = np.float32(colour_of(c.P, (0.55, 0.80, 1.0)))
    st = c.st
    if "which" not in st:
        span = range(c.f0, min(S.n, c.f0 + int(c.dur * S.fps) + 1))
        way = {}
        for j, tip in ((9, 99), (10, 120)):
            sure = float(np.mean([B[t, j, 2] for t in span]))
            go = float(sum(np.hypot(*(B[t, j, :2] - B[t - 1, j, :2])) for t in span if t))
            way[(j, tip)] = sure * (0.3 + go / S.w) if sure > 0.3 else 0
        best = sorted(way, key=lambda q: -way[q])
        st["which"] = [q for q in best if way[q] > 0][: 2 if c.P.get("hands") == "both" else 1]
    lay = np.zeros((S.h, S.w), np.float32)
    lights = []
    for j, tip in st["which"]:
        def at(t):
            p = B[t, tip] if B[t, tip, 2] > 0.35 else B[t, j]
            q = p if p[2] > 0.3 else None
            return None if q is None or not (-30 < q[0] < S.w + 30 and -30 < q[1] < S.h + 30) else q[:2]
        here = at(c.t)
        pts = []
        for i in range(0, 15):
            t = c.t - i
            if t < c.f0 - 1 or t < 0:
                break
            p = at(t)
            if p is None:
                break
            q = S.cam(c.t, t) @ np.array([p[0], p[1], 1.0])
            pts.append(q[:2])
        if len(pts) > 3:
            # A long exposure: one smooth sweep, wide and bright where the hand is, thinning to nothing.
            p = np.array(pts)
            for _ in range(2):
                p[1:-1] = p[:-2] * 0.25 + p[1:-1] * 0.5 + p[2:] * 0.25
            u = np.linspace(0, len(p) - 1, len(p) * 6)
            q = np.stack([np.interp(u, np.arange(len(p)), p[:, a]) for a in (0, 1)], 1)
            speed = np.clip(np.hypot(*(np.gradient(q, axis=0).T)) * 6 / (S.w * 0.012), 0, 1)
            for i in range(len(q) - 1, 0, -1):
                a = (1 - i / len(q)) ** 1.6
                v = float(a * speed[i] * 0.8)
                if v > 0.02:
                    cv2.line(lay, tuple(int(x * 8) for x in q[i]), tuple(int(x * 8) for x in q[i - 1]), v, max(1, int(S.w / 150 * a)), cv2.LINE_AA, 3)
        if here is not None:
            lights.append(here)
    if not lights and lay.max() <= 0:
        return img
    lay = np.clip(blur(lay, S.w / 420), 0, 1)
    for x, y in lights:  # what is held: a small hot point, never a drawn ball
        d2 = (np.arange(S.w)[None] - x) ** 2 + (np.arange(S.h)[:, None] - y) ** 2
        lay = np.maximum(lay, np.exp(-d2 / (2 * (S.w / 170) ** 2)).astype(np.float32))
    k = min(1, c.k * 1.4)
    out = img * (1 - 0.30 * k)
    f = S.space().f if S.space().kind else 1.2 * S.w
    for x, y in lights:
        X, Y = int(clamp(x, 0, S.w - 1)), int(clamp(y, 0, S.h - 1))
        z = float(np.median(space.distance(S, c.t)[max(0, Y - 6):Y + 7, max(0, X - 6):X + 7])) - 0.10
        e = lit_from(S, c.t, ((x - S.w / 2) * z / f, (y - S.h / 2) * z / f, z), core, 0.24)
        out = out * (1 + np.minimum(e * 3.0, 2.2) * k) + np.minimum(e, 1) * 0.05 * k
    glow = blur(lay, S.w / 220) * 0.75 + blur(lay, S.w / 60) * 0.55 + blur(lay, S.w / 18) * 0.30
    light = lay[..., None] * (0.35 * core + 0.65) + glow[..., None] * core
    return np.clip(screen(np.clip(out, 0, 1), np.clip(light * k, 0, 1)), 0, 1)


# ----- taking things out ----------------------------------------------------------------------

@fx("object-removal", "plate", needs="clean")
def remove_object(S, img, c):
    """
    Something is gone. The place marked is followed through the shot; what other moments show behind it is
    used first, and only what the camera never saw is drawn in, once, and carried with the shot.
    """
    st = c.st
    if "at" not in st:
        x, y, w, h = (clamp(float(c.P.get(k, d))) for k, d in (("x", 0.45), ("y", 0.45), ("w", 0.1), ("h", 0.1)))
        w, h = clamp(w, 0.01, 0.6), clamp(h, 0.01, 0.6)
        t0 = int(clamp(float(c.P.get("t") or 0) * S.fps, 0, S.n - 1))
        # Fixed to the frame (a logo, dirt on the lens) or fixed to the scene?
        fixed = c.P.get("fixed") in (True, "true")
        st["at"] = [(x, y, 1)] * S.n if fixed else space.follow(S, (x + w / 2) * S.w, (y + h / 2) * S.h, t0, max(w, h) / 2)
        st["wh"], st["fixed"], st["t0"], st["xy"] = (w * S.w, h * S.h), fixed, t0, (x * S.w, y * S.h)
    w, h = st["wh"]

    def hole(t, grow=1.0):
        m = np.zeros((S.h, S.w), np.uint8)
        x, y = st["xy"] if st["fixed"] else (st["at"][t][0] - w / 2, st["at"][t][1] - h / 2)
        r = 0.08 * min(w, h) * grow
        cv2.rectangle(m, (int(x - r), int(y - r)), (int(x + w + r), int(y + h + r)), 255, -1)
        return m
    if "ref" not in st:
        mid = int(clamp(c.f0 + c.dur * S.fps / 2, 0, S.n - 1))
        st["tr"], st["ref"] = mid, nets.fill_in(S.f[mid], flt(hole(mid)))
    now = hole(c.t)
    acc, wt = np.zeros((S.h, S.w, 3), np.float32), np.zeros((S.h, S.w), np.float32)
    for i in np.unique(np.linspace(0, S.n - 1, 9).astype(int)):
        if i == c.t:
            continue
        M = S.cam(c.t, i)[:2]
        fr = cv2.warpAffine(flt(S.f[i]), M, (S.w, S.h))
        bad = cv2.warpAffine(hole(i, 2.2), M, (S.w, S.h), borderValue=255)
        if S._m is not None:
            bad = np.maximum(bad, cv2.warpAffine(u8(np.clip(S.mask(i) * 3, 0, 1)), M, (S.w, S.h), borderValue=255))
        ok = np.clip(cv2.distanceTransform((bad < 8).astype(np.uint8), cv2.DIST_L2, 3) / 36, 0, 1) ** 1.5  # no seam where one moment hands over
        acc += fr * ok[..., None]
        wt += ok
    ref = cv2.warpAffine(flt(st["ref"]), S.cam(c.t, st["tr"])[:2], (S.w, S.h), borderMode=cv2.BORDER_REFLECT_101)
    real = ss(0.1, 1.2, wt)
    c.st.setdefault("share", []).append(float(real[now > 0].mean()) if (now > 0).any() else 0)
    fill = over(ref, acc / np.maximum(wt, 1e-3)[..., None], blur(real, 3))
    a = ss(0.02, 0.5, blur(flt(cv2.dilate(now, np.ones((7, 7), np.uint8))), S.w / 200))
    # Brought to this frame's own light, carried in from all round the rim, so a gradient behind it stays one.
    sure = flt(255 - cv2.dilate(now, np.ones((25, 25), np.uint8)))
    fill = fill + membrane(img - fill, sure)
    g = (np.random.default_rng(c.t).standard_normal((S.h, S.w, 1)) * 0.010).astype(np.float32)
    return np.clip(over(img, np.clip(fill + g, 0, 1), a), 0, 1)
