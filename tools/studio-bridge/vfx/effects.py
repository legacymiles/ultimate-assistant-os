# ---------------------------------------------------------------------------
# The effects themselves. Each one is a reusable technique with a stage in the
# composite, a list of what it needs from the shot, and a strength envelope:
#
#   time     re-orders the shot's own frames (freeze, stutter, reverse)
#   plate    changes what is BEHIND the performer
#   behind   drawn between the background and the performer
#   subject  on the performer
#   front    between the performer and the lens
#   graphic  design layered over the scene
#   lens     bends or splits the finished picture
#   film     the last coat: grain, burns, halation
#
# `needs`: "mask" = a clean cut-out, "cam" = the camera track. compositor.py
# checks them first and, when the shot cannot supply one, uses the technique's
# named fallback and SAYS so. The TypeScript side (src/lib/seedance/vfx) holds
# the same ids with what each is for; a test fails if the two lists drift.
# ---------------------------------------------------------------------------
import math
import os

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont

import plates
from core import (Fluid, Particles, blur, clamp, curl, dodge, ease_out, emit, flt, grid, luma, noise, over, radial_blur,
                  saturate, screen, shift_channels, smear, smooth, ss, tint, u8, up, warp, zoom, zoom_mask)

HERE = os.path.dirname(os.path.abspath(__file__))
FX = {}
STAGES = ["time", "plate", "behind", "subject", "front", "graphic", "lens", "film"]


def fx(id, stage, needs="", env="sustain", fallback=None):
    def reg(fn):
        FX[id] = dict(id=id, fn=fn, stage=stage, needs=needs.split(), env=env, fallback=fallback)
        return fn
    return reg


class Use:
    """One use of an effect at one frame."""
    __slots__ = ("t", "u", "n", "k", "I", "dur", "dt", "P", "st", "rng", "first", "f0")


def font(name, size):
    for d in (os.path.join(HERE, "assets", "fonts"), r"C:\Windows\Fonts", "/usr/share/fonts/truetype/dejavu", "/System/Library/Fonts"):
        p = os.path.join(d, name)
        if os.path.exists(p):
            return ImageFont.truetype(p, size)
    return ImageFont.load_default(size)


HEAVY = "impact.ttf"
MONO = "SpaceMono-Bold.ttf"
SERIF = "BodoniModa.ttf"

GOLD = (0.35, 0.72, 1.0)
ICE = (1.0, 0.86, 0.62)
VOLT = (1.0, 0.72, 0.38)
EMBER = (0.12, 0.42, 1.0)


def colour_of(P, default):
    """Params carry colour as "#rrggbb"."""
    c = P.get("color")
    if isinstance(c, str) and len(c) == 7:
        return tuple(int(c[i:i + 2], 16) / 255 for i in (5, 3, 1))
    return default


def flame(h):
    """Heat to fire: deep red, orange, yellow, white only at the core."""
    h = np.clip(h, 0, 1.3)
    return np.stack([np.clip((h - 0.72) * 1.9, 0, 1), np.clip((h - 0.22) * 1.25, 0, 1), np.clip(h * 1.9, 0, 1)], -1) * np.clip(h * 1.6, 0, 1)[..., None]


# ============================== TIME ============================================

@fx("time-freeze", "time")
def time_freeze(S, use):
    a = use.f0
    b = min(S.n, a + max(2, int(use.dur * S.fps)))
    S.set_time([a if a <= i < b else i for i in range(S.n)])


@fx("ghostframe-stutter", "time")
def stutter(S, use):
    a, b = use.f0, min(S.n, use.f0 + max(4, int(use.dur * S.fps)))
    step = int(use.P.get("hold", 3))
    pat = [0, 0, 2, 0, 1, 1, 3, 1]
    S.set_time([min(S.n - 1, a + ((i - a) // step) * step // 2 + pat[(i - a) % len(pat)] % step) if a <= i < b else i for i in range(S.n)])


@fx("reverse-pull", "time")
def reverse_pull(S, use):
    """Runs back on itself and catches up: a rewind inside one shot."""
    a, b = use.f0, min(S.n, use.f0 + max(6, int(use.dur * S.fps)))
    L = b - a
    idx = list(range(S.n))
    for i in range(a, b):
        n = (i - a) / L
        idx[i] = a + int(round((0.55 - abs(n - 0.55)) / 0.55 * L * 0.6)) if n < 0.8 else a + int(L * (0.33 + (n - 0.8) / 0.2 * 0.67))
    S.set_time([int(clamp(i, 0, S.n - 1)) for i in idx])


@fx("frame-skip", "time")
def frame_skip(S, use):
    a, b = use.f0, min(S.n, use.f0 + int(use.dur * S.fps))
    s = max(2, int(use.P.get("step", 3)))
    S.set_time([a + (i - a) // s * s if a <= i < b else i for i in range(S.n)])


# ============================== COLOUR ===========================================
# These change the shot itself before anything is laid on it, so fire, light and type
# added later keep their own colour. A grade at the end of the film cannot do that.

def _mono(f, amt, contrast):
    g = cv2.cvtColor(f, cv2.COLOR_BGR2GRAY).astype(np.float32) / 255
    s = g * g * (3 - 2 * g)
    g = g + (s - g) * contrast
    return (np.clip(f * (1 - amt) + g[..., None] * 255 * amt, 0, 255)).astype(np.uint8)


@fx("mono-world", "time")
def mono_world(S, use):
    """The whole shot in black and white, with a little more bite than plain grey."""
    a, b = use.f0, use.f0 + int(math.ceil(use.dur * S.fps))
    S.f = [_mono(f, min(1.0, use.I * 1.02), 0.45) if a <= i < b else f for i, f in enumerate(S.f)]


@fx("colour-isolate", "time", needs="mask", fallback="mono-world")
def colour_isolate(S, use):
    """The room loses its colour; the performer keeps theirs."""
    a, b = use.f0, use.f0 + int(math.ceil(use.dur * S.fps))
    out = []
    for i, f in enumerate(S.f):
        if not a <= i < b:
            out.append(f)
            continue
        m = S.mask(i)
        # Only the person: a lamp the cut-out caught for a frame would blink in and out of colour.
        k, lab, st, _ = cv2.connectedComponentsWithStats((m > 0.35).astype(np.uint8), connectivity=8)
        if k > 2:
            main = 1 + int(np.argmax(st[1:, cv2.CC_STAT_AREA]))
            near = cv2.dilate((lab == main).astype(np.uint8), np.ones((5, 5), np.uint8))
            m = m * near
        m = blur(m, max(1.0, S.w / 500))[..., None]
        out.append((f * m + _mono(f, min(1.0, use.I * 1.02), 0.45) * (1 - m)).astype(np.uint8))
    S.f = out


# ============================== IMPACT ===========================================

@fx("shockwave-punch", "lens", env="hit")
def shockwave(S, img, c):
    """Pressure, not a bubble: one soft wave of bent air crosses the place in under half a second and the camera takes the hit."""
    cx, cy = S.cen(c.t)
    q = clamp(c.u / 0.46)
    out = img
    if q < 1:
        x, y = grid(S.w, S.h)
        dx, dy = x - cx, y - cy
        r = np.sqrt(dx * dx + dy * dy) + 1e-3
        d = (r - S.w * (0.05 + 0.95 * ease_out(q, 1.8))) / (S.w * (0.09 + 0.13 * q))
        # Squeezed ahead of the front, stretched behind it, nothing at the front itself: so there is no rim to see.
        push = d * np.exp(-d * d) * (1 - q) ** 1.3 * S.w * 0.05 * c.I
        if S._m is not None:
            push = push * (1 - 0.9 * blur(S.mask(c.t), 9))
        head = S.faces(c.t)
        if head is not None:
            push = push * (1 - head)
        out = warp(img, dx / r * push, dy / r * push)
    e = math.exp(-c.u * 10) * c.I
    if e > 0.04:
        out = radial_blur(out, 0.09 * e, cx / S.w, cy / S.h, 7)
    j = math.exp(-c.u * 6) * c.I * S.w * 0.008
    return np.clip(zoom(out, 1.012 + 0.055 * c.I * math.exp(-c.u * 6), cx / S.w, cy / S.h, rot=math.exp(-c.u * 6) * 0.5 * c.I * math.sin(c.u * 47), tx=j * math.sin(c.u * 61), ty=j * math.cos(c.u * 53)), 0, 1)


@fx("debris-burst", "behind", env="hit")
def debris(S, img, c):
    """Real rubble and dust (plates.py) thrown out from behind the performer, in the shot's own light."""
    st = c.st
    if "n" not in st:
        st["n"] = f"debris-{int(c.rng.integers(0, 2))}"
        st["at"] = S.cen(c.f0)
        st["g"] = plates.lit(S, c.f0)
        st["flip"] = S.light(c.f0)[2] > 0
    hold = 1 - S.mask(c.t) if S._m is not None else None
    at = (st["at"][0] / S.w, clamp(st["at"][1] / S.h, 0.3, 0.6))
    out_ = smooth((c.dur - c.u) / 0.35)
    k = min(1.0, 0.55 + 0.45 * c.I) * out_
    img = plates.lay(img, plates.frame("dust-0", c.u + 0.10, S.w, S.h, at, 1.3, st["flip"]), st["g"] * 1.05, k * 0.85, hold)
    return plates.lay(img, plates.frame(st["n"], c.u + 0.08, S.w, S.h, at, 1.12, st["flip"]), st["g"] * 1.35, k, hold, shade=0.25)


@fx("impact-flash", "lens", env="hit")
def impact_flash(S, img, c):
    """Freeze, blow out from the subject, smear along the hit, settle. One flash, not a strobe."""
    cx, cy = S.cen(c.t)
    e = math.exp(-c.u * 9) * c.I
    if e > 0.03:
        img = radial_blur(img, 0.16 * e, cx / S.w, cy / S.h, 7)
        img = smear(img, S.w * 0.05 * e, S.w * 0.012 * e)
    x, y = grid(S.w, S.h)
    glow = np.exp(-(((x - cx) / (S.w * 0.34)) ** 2 + ((y - cy) / (S.h * 0.5)) ** 2))
    hot = np.array(colour_of(c.P, (0.88, 0.95, 1.0)), np.float32)
    img = np.clip(img * (1 + 1.6 * e), 0, 1.4)
    return np.clip(screen(img, glow[..., None] * hot * 0.95 * e), 0, 1)


@fx("bassquake", "plate", needs="mask", fallback="bassquake-frame")
def bassquake(S, img, c, protect=True):
    """The room ripples with the low end; the performer holds still in front of it."""
    f = c.P.get("hz", 2.0)
    beat = math.exp(-((c.u * f) % 1.0) * 3.2)
    amp = S.w * 0.022 * c.k * beat
    x, y = grid(S.w, S.h)
    cx, cy = S.cen(c.t) if protect else (S.w / 2, S.h / 2)
    r = np.sqrt((x - cx) ** 2 + ((y - cy) * 1.3) ** 2)
    ph = r / S.w * 34 - c.u * 19
    wob = np.sin(ph) * amp * ss(0, S.w * 0.35, r)
    n = noise(S.w, S.h, 2.0, c.u * 0.2, 0, "soft") - 0.5
    bent = warp(img, wob * (x - cx) / (r + 1) + n * amp * 1.5, wob * (y - cy) / (r + 1))
    bent = np.clip(bent * (1 + 0.14 * np.sin(ph)[..., None] * beat * c.k), 0, 1)
    if not protect:
        return bent
    m = S.mask(c.t)
    plate = fill_behind(S, img, c.t)
    bent = over(bent, warp(plate, wob * 0.9 + n * amp, wob * 0.9), ss(0.05, 0.5, blur(m, 6)))
    return over(bent, img, m)


@fx("bassquake-frame", "lens")
def bassquake_frame(S, img, c):
    return bassquake(S, img, c, protect=False)


def voronoi_pieces(rng, w, h, n, cx, cy):
    """Shards: small near the hit, large at the edges, the way glass really breaks."""
    a = rng.uniform(0, 6.283, n)
    r = rng.random(n) ** 1.6 * math.hypot(w, h) * 0.62
    pts = np.clip(np.stack([cx + np.cos(a) * r, cy + np.sin(a) * r], 1), 1, [w - 2, h - 2]).astype(np.float32)
    sub = cv2.Subdiv2D((0, 0, w, h))
    for p in pts:
        sub.insert((float(p[0]), float(p[1])))
    faces, cen = sub.getVoronoiFacetList([])
    return [np.clip(f, [-2, -2], [w + 2, h + 2]) for f in faces], cen


def shards(S_w, S_h, src, under, pieces, cen, hit, u, power=1.0, gravity=1.0, light=(0.5, -0.8)):
    """
    `src` printed on glass and broken: every piece thrown in 3D from `hit` at `u`
    seconds over `under`. Glass has no outline. It shows itself by a sheen that
    crosses each piece as it turns, a hair of brightness on the edges that face
    the light, a darker thickness on the other side, and its own motion blur.
    """
    out = under.copy()
    f = S_w * 1.1
    order = np.argsort([-math.hypot(c[0] - hit[0], c[1] - hit[1]) for c in cen])
    for i in order:
        c = cen[i]
        poly = pieces[i]
        if len(poly) < 3:
            continue
        d = math.hypot(c[0] - hit[0], c[1] - hit[1])
        rs = np.random.default_rng(int(c[0] * 7 + c[1] * 13))
        z0, spin = 0.9 + rs.random() * 1.5, rs.uniform(-1, 1, 3) * np.array([5.0, 5.0, 2.0])
        dirx, diry = (c[0] - hit[0]) / (d + 40), (c[1] - hit[1]) / (d + 40)

        def pose(lag):
            ax, ay, az = (spin * lag * power).tolist()
            cxr, sxr, cyr, syr, czr, szr = math.cos(ax), math.sin(ax), math.cos(ay), math.sin(ay), math.cos(az), math.sin(az)
            R = np.array([[cyr * czr, -cyr * szr, syr], [sxr * syr * czr + cxr * szr, -sxr * syr * szr + cxr * czr, -sxr * cyr], [-cxr * syr * czr + sxr * szr, cxr * syr * szr + sxr * czr, cxr * cyr]])
            at = np.array([c[0] + dirx * lag * S_w * 0.75 * power - S_w / 2, c[1] + diry * lag * S_w * 0.6 * power + gravity * S_h * 1.4 * lag * lag - S_h / 2, -lag * S_w * z0 * power])
            return R, at

        def put(pts, R, at):
            q = np.concatenate([pts - c, np.zeros((len(pts), 1))], 1) @ R.T + at
            w = f / np.maximum(f + q[:, 2], f * 0.12)
            return q[:, :2] * w[:, None] + np.array([S_w / 2, S_h / 2])

        lag = max(0.0, u - d / (S_w * 5.0))
        R, at = pose(lag)
        p2 = put(poly, R, at)
        was = put(poly, *pose(max(0.0, lag - 0.018)))
        move = float(np.hypot(*(p2 - was).mean(0)))
        pad = 3 + int(min(60, move))
        x0, y0 = np.maximum(np.floor(p2.min(0)).astype(int) - pad, 0)
        x1, y1 = np.minimum(np.ceil(p2.max(0)).astype(int) + pad, [S_w, S_h])
        if x1 - x0 < 2 or y1 - y0 < 2:
            continue
        bx0, by0 = poly.min(0)
        bx1, by1 = poly.max(0)
        box = np.float32([[bx0, by0], [bx1, by0], [bx1, by1], [bx0, by1]])
        try:
            M = cv2.getPerspectiveTransform(box, (put(box, R, at) - [x0, y0]).astype(np.float32))
        except cv2.error:
            continue
        tile = cv2.warpPerspective(src, M, (int(x1 - x0), int(y1 - y0)), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
        a = np.zeros((y1 - y0, x1 - x0), np.uint8)
        pi = ((p2 - [x0, y0]) * 8).astype(np.int32)
        cv2.fillPoly(a, [pi], 255, cv2.LINE_AA, 3)
        n = R[:, 2]
        loose = min(1.0, lag * 9)
        # A band of reflected room slides over the face as it turns.
        gx, gy = np.meshgrid(np.linspace(-1, 1, a.shape[1], dtype=np.float32), np.linspace(-1, 1, a.shape[0], dtype=np.float32))
        band = np.exp(-(((gx * light[0] + gy * light[1] + n[0] * 3.2 - n[1] * 2.6) / 0.55) ** 2)) * loose
        tile = tile * (1 - 0.34 * loose * (1 - abs(float(n[2])))) * (1 - 0.10 * loose) + (band * (0.10 + 0.20 * (1 - abs(float(n[2])))))[..., None]
        thick = max(1.0, S_w / 900)
        e = np.zeros_like(a)
        mid = p2.mean(0)
        for p, q in zip(p2, np.roll(p2, -1, 0)):
            o = (p + q) / 2 - mid
            face = float(o @ np.array(light)) / (float(np.hypot(*o)) + 1e-3)
            if face > 0.15:
                cv2.line(e, tuple(((p - [x0, y0]) * 8).astype(int).tolist()), tuple(((q - [x0, y0]) * 8).astype(int).tolist()), int(150 * face * face * loose), max(1, int(thick)), cv2.LINE_AA, 3)
        tile = np.clip(tile + (flt(e) * 0.55)[..., None], 0, 1)
        al = flt(a)
        if move > 2.5:
            m = (p2 - was).mean(0) * 0.8
            tile, al = smear(tile * al[..., None], m[0], m[1], 5), smear(al, m[0], m[1], 5)
            tile = tile / np.maximum(al, 1e-3)[..., None]
        near = max(0.0, -at[2] / f - 0.42)
        if near > 0.02:  # past the point of focus, on its way over the lens
            s = min(14.0, near * S_w / 60)
            tile, al = blur(tile, s), blur(al, s)
        roi = out[y0:y1, x0:x1]
        sh = cv2.GaussianBlur(np.roll(al, int(thick * 3), 0), (0, 0), 7)[..., None] * min(0.4, lag * 2.4)
        roi *= 1 - sh * 0.7
        out[y0:y1, x0:x1] = over(roi, np.clip(tile, 0, 1), al * (1 - 0.12 * loose))
    return out


@fx("shatterframe", "lens", env="sustain")
def shatter_in_shot(S, img, c):
    """The frozen picture gives, hangs for a breath, and blows past the lens to the live shot behind it."""
    st = c.st
    hold = min(0.12, c.dur * 0.25)
    if "src" not in st:
        st["src"] = img.copy()
        st["hit"] = S.cen(c.t)
        st["p"] = voronoi_pieces(c.rng, S.w, S.h, int(60 + 60 * c.I), *st["hit"])
    if c.u < hold:
        return np.clip(shards(S.w, S.h, st["src"], st["src"] * 0.35, *st["p"], st["hit"], 0.006 + c.u * 0.10, 1.0, 0), 0, 1)
    u = c.u - hold
    out = shards(S.w, S.h, st["src"], img, *st["p"], st["hit"], 0.02 + u * 0.75, 0.75 + 0.5 * c.I)
    return plates.glow(out, plates.frame("glass-0", u, S.w, S.h, (st["hit"][0] / S.w, st["hit"][1] / S.h), 1.25), 0.85, 0.15)


# ============================ BEHIND THE PERFORMER ==================================

def fill_behind(S, img, t):
    """What the wall would look like without them: their hole filled from the picture round it."""
    k = 8
    sm = cv2.resize(img, (S.w // k, S.h // k), interpolation=cv2.INTER_AREA)
    m = cv2.resize(S.mask(t), (S.w // k, S.h // k), interpolation=cv2.INTER_AREA)
    m = cv2.dilate(m, np.ones((5, 5), np.uint8))
    hole = (m > 0.12).astype(np.uint8)
    if hole.mean() > 0.96:
        return img
    f = cv2.inpaint(u8(sm), hole, 5, cv2.INPAINT_TELEA)
    f = cv2.GaussianBlur(flt(f), (0, 0), 1.2)
    big = up(f, S.w, S.h)
    return over(img, big, ss(0.05, 0.4, up(cv2.GaussianBlur(m, (0, 0), 1.5), S.w, S.h)))


def clean_plate(S, t, frames=None, masks=None):
    """
    The real background with the performer taken out: other moments of the shot
    are carried here along the camera track and the ones where the wall shows
    are averaged. Returns (plate, share of the hole that is REAL picture).
    """
    ids = np.unique(np.linspace(0, S.n - 1, min(S.n, 14)).astype(int))
    acc = np.zeros((S.h, S.w, 3), np.float32)
    wt = np.zeros((S.h, S.w), np.float32)
    now = flt(S.f[t])
    m = S.mask(t)
    outside = ss(0.12, 0.01, cv2.dilate(m, np.ones((21, 21), np.uint8)))
    for i in ids:
        M = S.cam(t, i)[:2]
        fr = cv2.warpAffine(flt(S.f[i]), M, (S.w, S.h))
        seen = cv2.warpAffine(np.ones((S.h, S.w), np.float32), M, (S.w, S.h))
        # Wide on purpose: the soft dark edge round a person, averaged in, is what draws their ghost.
        hole = cv2.warpAffine(cv2.dilate(S.mask(i), np.ones((31, 31), np.uint8)), M, (S.w, S.h), borderValue=1)
        clear = ((hole < 0.05) & (seen > 0.99)).astype(np.uint8)
        # Fades in over 40 px, so where one moment hands over to another there is no edge.
        w = np.clip(cv2.distanceTransform(clear, cv2.DIST_L2, 3) / 40, 0, 1) ** 1.5
        if w.max() <= 0:
            continue
        # Each moment was lit a little differently: match it to this one first.
        fr = fr + membrane(now - fr, outside * clear)
        w = w / (1 + abs(i - t) * 0.05)
        acc += fr * w[..., None]
        wt += w
    known = ss(0.0, 0.35, wt)
    share = float((known * (m > 0.5)).sum() / max((m > 0.5).sum(), 1))
    plate = acc / np.maximum(wt[..., None], 1e-4)
    fill = fill_behind(S, now, t)
    # What no moment of the shot ever showed takes its light from the wall beside it.
    fill = fill + membrane(plate - fill, known * (wt > 0.2)) * (known.max() > 0.5)
    out = over(fill, plate, known)
    return np.clip(out + membrane(now - out, outside), 0, 1), share


def membrane(d, known):
    """`d` where it is known, eased smoothly across the rest (push-pull over a pyramid)."""
    levels = [(d * known[..., None], known)]
    while min(levels[-1][1].shape) > 4:
        a, k = levels[-1]
        levels.append((cv2.pyrDown(a), cv2.pyrDown(k)))
    a, k = levels[-1]
    out = a / np.maximum(k[..., None], 1e-3)
    for a, k in reversed(levels[:-1]):
        out = cv2.pyrUp(out, dstsize=(k.shape[1], k.shape[0]))
        w = np.clip(k, 0, 1)[..., None]
        out = out * (1 - w) + a / np.maximum(k[..., None], 1e-3) * w
    return blur(out, 5)


@fx("clean-plate", "plate", needs="mask cam")
def remove_subject(S, img, c):
    """Invisible VFX: the subject is gone and the place they stood is rebuilt from the rest of the shot."""
    m = S.mask(c.t)
    plate, share = clean_plate(S, c.t)
    c.st.setdefault("share", []).append(share)
    grow = ss(0.02, 0.35, blur(cv2.dilate(m, np.ones((15, 15), np.uint8)), 3))
    grain = (np.random.default_rng(c.t).standard_normal((S.h, S.w, 1)) * 0.012).astype(np.float32)
    return over(img, np.clip(plate + grain, 0, 1), grow)  # gone is gone: half-removed is a ghost


@fx("concrete-smoke", "behind", needs="mask", fallback="fog-frame")
def smoke(S, img, c, masked=True):
    """Two banks of smoke, one behind the performer and one past the lens, lit by the shot's own light."""
    st = c.st
    if "a" not in st:
        st["a"], st["b"] = Fluid(S.w, S.h, 4), Fluid(S.w, S.h, 5)
        st["l"] = S.light(c.t)
        for i in range(26):
            _pour_smoke(st["a"], i - 40, 0.7)
            _pour_smoke(st["b"], i - 40, 0.45)
    T = c.t + 40
    back = up(_pour_smoke(st["a"], T, 0.75), S.w, S.h)
    near = up(_pour_smoke(st["b"], T * 1.3, 0.5), S.w, S.h)
    hot, level, lx = st["l"]
    x, y = grid(S.w, S.h)
    d = c.P.get("density", 1.0)
    side = 0.75 + 0.45 * (x / S.w * 2 - 1) * np.sign(lx or 1)
    col = np.array(colour_of(c.P, tuple(hot * 0.75 + 0.2)), np.float32) * (0.42 + min(0.42, level * 1.6))
    m = S.mask(c.t) if masked else np.zeros((S.h, S.w), np.float32)
    bk = np.clip(back * c.k * d * 1.45, 0, 0.9)
    layer = over(img, (side * (0.65 + 0.5 * back))[..., None] * col, bk * (1 - m))
    # Smoke in a light catches it: the brightest parts of the shot glow through.
    layer = screen(layer, blur(np.clip(img - 0.62, 0, 1) * 1.6, 34) * c.k * 0.9)
    return over(layer, (side * (0.7 + 0.5 * near))[..., None] * col * 1.1, np.clip(near * c.k * d * 0.95 * ss(0.3, 1, y / S.h), 0, 0.62))


def _pour_smoke(f, t, amt):
    n = noise(f.w, f.h, 1.6, t * 0.004, -t * 0.008) * noise(f.w, f.h, 3.7, -t * 0.006, -t * 0.013)
    _, y = grid(f.w, f.h)
    pour = np.clip(n * 4.2 - 0.62, 0, 1) * (0.42 + 0.7 * y / f.h) * amt
    return f.step(pour, t / 24, rise=0.8, swirl=0.6, decay=0.955, scale=2.2, side=0.35, soften=0.6)


@fx("fog-frame", "front")
def fog(S, img, c):
    return smoke(S, img, c, masked=False)


@fx("light-shafts", "behind", needs="mask", fallback="light-shafts-frame")
def shafts(S, img, c, masked=True):
    """The shot's own lights, streaked outward through dusty air and stopped by whoever stands in front.

    A beam that starts in empty air is a sticker. So the rays are the real bright parts of the picture,
    pulled away from the brightest of them; where nothing in the shot is bright enough to throw a ray,
    daylight falls softly from outside the frame instead, from a different side in every shot.
    """
    st = c.st
    w, h = S.w // 4, S.h // 4
    if "s" not in st:
        n = max(1, int(c.dur * 24))
        g = np.mean([cv2.GaussianBlur(luma(cv2.resize(S.f[min(S.n - 1, c.t + i)], (64, 36), interpolation=cv2.INTER_AREA).astype(np.float32) / 255), (0, 0), 1.2) for i in np.linspace(0, n - 1, 4).astype(int)], 0)
        if masked:
            g = g * (1 - cv2.resize(S.mask(c.t), (64, 36), interpolation=cv2.INTER_AREA))
        g[27:] = 0  # a bright floor is lit, it is not a light
        yy, xx = np.unravel_index(int(np.argmax(g)), g.shape)
        st["real"] = float(ss(0.5, 0.75, float(g.max())) * ss(0.12, 0.3, float(g.max() - np.median(g))))
        st["s"] = ((xx + 0.5) / 64 * w, (yy + 0.5) / 36 * h)
        st["side"], st["at"] = (-1 if c.rng.random() < 0.5 else 1), float(c.rng.random() * 400)
        st["l"] = S.light(c.t)[0]
    m = S.mask(c.t) if masked else np.zeros((S.h, S.w), np.float32)
    ms = cv2.resize(m, (w, h), interpolation=cv2.INTER_AREA)
    lay = np.zeros((h, w, 3), np.float32)
    dust = 0.5 + 0.9 * noise(w, h, 2.2, st["at"] + c.u * 0.02, -c.u * 0.03)
    if st["real"] > 0.05:
        small = cv2.resize(S.f[c.t], (w, h), interpolation=cv2.INTER_AREA).astype(np.float32) / 255
        lit = small * ss(0.6, 0.95, luma(small))[..., None] * (1 - ms)[..., None]
        lit[int(h * 0.75):] = 0
        # Each doubling pulls the light twice as far from its source: six steps make a ray sixty-four samples long.
        far, reach = lit, 1.0
        for i in range(6):
            z = 1 + 0.014 * 2 ** i
            M = np.float32([[z, 0, st["s"][0] * (1 - z)], [0, z, st["s"][1] * (1 - z)]])
            far = 0.5 * far + 0.5 * cv2.warpAffine(far, M, (w, h), flags=cv2.INTER_LINEAR)
        lay += np.clip(far - lit * 0.35, 0, None) * dust[..., None] * st["real"] * 0.8
    if st["real"] < 0.95:
        x, y = grid(w, h)
        sx, sy = w * (0.5 + st["side"] * 0.75), -h * 0.9
        a = np.arctan2(x - sx, y - sy)
        k = cv2.remap(_line(), ((a * 46 + st["at"] + c.u * 3) % 512).astype(np.float32), np.full_like(a, 4), cv2.INTER_LINEAR, borderMode=cv2.BORDER_WRAP)
        soft = ss(0.35, 1.0, k) * ss(1.05, 0.0, y / h) * 0.3 * dust
        lay += soft[..., None] * (np.array(st["l"], np.float32) * 0.6 + 0.4) * (1 - st["real"])
    if c.P.get("color"):
        lay = luma(lay)[..., None] * np.array(colour_of(c.P, tuple(st["l"])), np.float32)
    lay = up(np.minimum(cv2.GaussianBlur(lay, (0, 0), 1.6), 0.42), S.w, S.h)
    return screen(img * (1 - 0.12 * c.k), lay * (1 - 0.75 * m)[..., None] * c.k * 1.6)


_LINE = None


def _line():
    global _LINE
    if _LINE is None:
        r = np.random.default_rng(9)
        v = r.standard_normal(512)
        v = np.real(np.fft.ifft(np.fft.fft(v) * np.exp(-((np.abs(np.fft.fftfreq(512)) * 38) ** 2))))
        v = (v - v.min()) / (v.max() - v.min())
        _LINE = np.repeat(v[None].astype(np.float32), 8, 0)
    return _LINE


@fx("light-shafts-frame", "front")
def shafts_frame(S, img, c):
    return shafts(S, img, c, masked=False)


def _weather(kind, S, img, c, masked):
    st = c.st
    P = c.P
    rate = {"embers": 260, "sparks": 900, "rain": 900, "snow": 170, "dust": 150, "petals": 60, "confetti": 110, "glow": 110}[kind] * (0.35 + c.I) * P.get("amount", 1.0)
    if "p" not in st:
        st["p"] = Particles(c.rng, S.w, S.h)
        st["cam"] = S._cam is not None
        for _ in range(int(20 if kind != "sparks" else 0)):
            _spawn(kind, st["p"], c.rng, S, rate / 24, True)
            st["p"].step(1 / 12, **_phys(kind, S), t=0)
    p = st["p"]
    if c.u < c.dur - 0.4:
        _spawn(kind, p, c.rng, S, rate / 24, False, c)
    p.step(1 / 24, **_phys(kind, S), t=c.u, cam=S.cam(c.t, max(0, c.t - 1)) if st["cam"] else None)
    ramp = {
        "embers": lambda z, a: (0.10 + 0.25 * (1 - a), 0.38 + 0.38 * (1 - a), 1.0),
        "sparks": lambda z, a: (0.35 * (1 - a) ** 2 + 0.05, 0.45 + 0.5 * (1 - a), 1.0),
        "rain": (0.62, 0.56, 0.5), "snow": (0.96, 0.95, 0.93), "dust": (0.66, 0.78, 0.86), "glow": lambda z, a: (1.0, 0.8, 0.62),
    }.get(kind)
    if P.get("color"):
        ramp = colour_of(P, None)
    m = S.mask(c.t) if masked else np.zeros((S.h, S.w), np.float32)
    if kind in ("petals", "confetti"):
        return _flakes(S, img, c, p, kind, m)
    if kind in ("embers", "sparks") and not P.get("color"):
        back, front = p.light(shutter=0.8, start=0.0) if kind == "sparks" else p.light(shutter=0.6, start=0.42, width=0.8)
        k = clamp(c.k * 1.2)
        # The source itself is bright enough to light the ground and the edge of whoever stands by it.
        if kind == "sparks":
            rim = rim_of(m, S.w) * blur(luma(back + front), S.w / 18) * 7
            img = np.clip(img * (1 - 0.12 * k) + (rim * k)[..., None] * np.float32([0.25, 0.6, 1.0]), 0, 1)
        return emit(img, (back * (1 - m)[..., None] + front) * k, 0.7, 0.8)
    back, front = p.draw(ramp, streak={"rain": 1.5, "sparks": 1.7}.get(kind, 1.0), bokeh=0 if kind in ("rain", "sparks") else 1.0, flicker=0.6 if kind in ("embers", "glow") else 0, t=c.u)
    back *= (1 - m)[..., None]
    k = clamp(c.k * 1.2)
    if kind in ("embers", "sparks", "glow"):
        return emit(img, (back + front) * k, 0.9, 1.1)
    return screen(img, (back * 0.8 + front) * k * (0.6 if kind == "rain" else 0.85))


def _phys(kind, S):
    h = S.h
    return {
        "embers": dict(gravity=-h * 0.16, drag=0.6, turb=h * 0.28, wind=(S.w * 0.03, 0)),
        "sparks": dict(gravity=h * 1.6, drag=0.8), "rain": dict(gravity=0, wind=(0, 0)), "snow": dict(gravity=0, turb=h * 0.05),
        "dust": dict(turb=h * 0.02, drag=0.4), "petals": dict(gravity=h * 0.03, turb=h * 0.14, drag=0.5), "confetti": dict(gravity=h * 0.16, turb=h * 0.2, drag=0.9),
        "glow": dict(turb=h * 0.04, drag=0.5, wind=(0, -h * 0.01)),
    }[kind]


def _spawn(kind, p, rng, S, n, seedling, c=None):
    n = int(n) + (rng.random() < n % 1)
    if n <= 0:
        return
    w, h = S.w, S.h
    z = rng.uniform(-1, 1, n)
    s = w / 1280
    if kind == "embers":
        p.add(rng.uniform(-0.1, 1.1, n) * w, rng.uniform(0.55, 1.1, n) * h, rng.normal(0, w * 0.03, n), rng.uniform(-0.45, -0.12, n) * h, z, rng.uniform(1.2, 3, n), rng.gamma(2.2, 1.35, n) * s + 1)
    elif kind == "sparks":
        # Stage pyro. The machines
        # sit out of frame, low on each side, and throw inwards: a camera never sees the machine.
        burst = 5 if c and c.u < 0.12 else 1
        n *= burst
        a = rng.uniform(-3.14, 0, n)
        v = rng.gamma(4.5, h * 0.30, n)
        side = rng.random(n) < 0.5
        cx = np.where(side, -w * 0.02, w * 1.02)
        a = -1.57 + np.where(side, 0.38, -0.38) + (a + 1.57) * 0.30
        p.add(cx + rng.normal(0, w * 0.01, n), np.full(n, h * 1.02) + rng.normal(0, h * 0.02, n), np.cos(a) * v, np.sin(a) * v, rng.uniform(-1, 0.6, n), rng.gamma(4, 0.17, n) + 0.12, rng.gamma(2, 0.42, n) * s + 0.4)
    elif kind == "rain":
        p.add(rng.uniform(-0.1, 1.2, n) * w, rng.uniform(-0.3, 0.9 if seedling else 0.4, n) * h, np.full(n, -w * 0.12), np.full(n, h * 2.6), np.clip(z, -1, 0.7), np.full(n, 0.6), rng.uniform(0.8, 1.5, n) * s)
    elif kind == "snow":
        p.add(rng.uniform(-0.1, 1.1, n) * w, rng.uniform(-0.1, 1 if seedling else 0.1, n) * h, rng.normal(0, w * 0.02, n), rng.uniform(0.12, 0.26, n) * h, z, np.full(n, 7.0), rng.uniform(1.4, 4.2, n) * s)
    elif kind in ("petals", "confetti"):
        p.add(rng.uniform(-0.1, 1.1, n) * w, rng.uniform(-0.2, 0.9 if seedling else 0, n) * h, rng.normal(0, w * 0.05, n), rng.uniform(0.08, 0.25, n) * h, z, np.full(n, 6.0), rng.uniform(10, 24, n) * s)
    else:
        p.add(rng.uniform(0, 1, n) * w, rng.uniform(0, 1, n) * h, rng.normal(0, w * 0.008, n), rng.normal(0, h * 0.01, n), z, rng.uniform(2, 5, n), rng.uniform(1.3, 3.4, n) * s)


def _flakes(S, img, c, p, kind, m):
    """Petals and confetti: little lit planes that tumble."""
    pal = [(0.72, 0.66, 0.98), (0.62, 0.5, 0.95), (0.85, 0.82, 1.0)] if kind == "petals" else [(0.2, 0.75, 1), (0.95, 0.5, 0.2), (0.45, 0.3, 1), (0.6, 0.9, 0.3), (0.95, 0.95, 0.95)]
    hot, level, _ = S.light(c.t)
    lays = [np.zeros((S.h, S.w, 4), np.uint8) for _ in range(2)]
    for i, (x, y, vx, vy, z, age, life, size) in enumerate(p.p):
        ph = p.phase[i]
        a = ph + c.u * 1.6
        fl = math.cos(ph * 3 + c.u * 4.2)
        s = size * (1 + 0.8 * z)
        ca, sa = math.cos(a), math.sin(a)
        q = np.array([[-1, 0], [-0.4, 0.55], [0.6, 0.45], [1, 0], [0.6, -0.45], [-0.4, -0.55]]) if kind == "petals" else np.array([[-0.8, -0.5], [0.8, -0.5], [0.8, 0.5], [-0.8, 0.5]])
        q = q * [s, s * fl]
        q = np.stack([q[:, 0] * ca - q[:, 1] * sa + x, q[:, 0] * sa + q[:, 1] * ca + y], 1)
        shade = (0.35 + 0.65 * abs(fl)) * (0.45 + min(0.55, level * 1.8))
        col = tuple(float(v * (0.6 + 0.4 * hot[j]) * shade * 255) for j, v in enumerate(pal[int(ph * 10) % len(pal)]))
        cv2.fillPoly(lays[1 if z > 0 else 0], [(q * 8).astype(np.int32)], col + (255,), cv2.LINE_AA, 3)
    for lay, hold in zip(lays, (1 - m, 1.0)):
        l = flt(lay)
        img = over(img, l[..., :3] / np.maximum(l[..., 3:], 1e-3), l[..., 3] * hold * clamp(c.k * 1.3))
    return img


for _k in ("embers", "sparks", "rain", "snow", "dust", "petals", "confetti", "glow"):
    _id = {"embers": "ember-storm", "sparks": "spark-burst", "glow": "suspended-motes"}.get(_k, f"weather-{_k}")
    fx(_id, "front", needs="mask", fallback=f"{_id}-frame", env="sustain")(lambda S, img, c, _k=_k: _weather(_k, S, img, c, True))
    fx(f"{_id}-frame", "front")(lambda S, img, c, _k=_k: _weather(_k, S, img, c, False))


# ================================ ON THE PERFORMER ====================================

def bolt(rng, a, b, rough=0.22, depth=5):
    """One arc: a straight line broken in half over and over, each half knocked sideways."""
    pts = [np.array(a, np.float32), np.array(b, np.float32)]
    amp = rough * float(np.hypot(*(pts[1] - pts[0])))
    for _ in range(depth):
        nxt = [pts[0]]
        for p, q in zip(pts, pts[1:]):
            d = q - p
            nrm = np.array([-d[1], d[0]]) / (np.hypot(*d) + 1e-6)
            nxt += [(p + q) / 2 + nrm * rng.normal(0, amp * 0.5), q]
        pts, amp = nxt, amp * 0.55
    return np.array(pts, np.float32)


def rim_of(m, w):
    """The band just inside an outline."""
    s = max(1.5, w / 420)
    return np.clip(m - blur(m, s * 2.4), 0, 1) * 2.6


@fx("voltage-wrap", "subject", needs="mask", fallback="impact-flash")
def voltage(S, img, c):
    """Current runs along the performer's outline, arcs leap off it, and the light lands on their skin."""
    st = c.st
    W = S.w
    col = np.array(colour_of(c.P, VOLT), np.float32)
    m = S.mask(c.t)
    pts = S.contour(c.t, 200)
    if len(pts) < 20:
        return img
    core = np.zeros((S.h, W), np.uint8)
    thin = np.zeros((S.h, W), np.uint8)
    # Redrawn on twos: real arcs hold for a frame or two, then jump.
    r = np.random.default_rng(S.seed * 977 + c.t // 2 * 31)
    cen = np.array(S.cen(c.t), np.float32)
    n = len(pts)
    for _ in range(int(3 + 6 * c.k)):  # crawling along the body
        i = r.integers(0, n)
        L = int(r.integers(8, 34))
        seg = pts[np.arange(i, i + L) % n]
        if np.hypot(*(seg[0] - seg[-1])) > W * 0.5:
            continue
        d = seg - cen
        seg = seg + d / (np.hypot(d[:, 0], d[:, 1])[:, None] + 1) * r.normal(W * 0.004, W * 0.006, (len(seg), 1))
        path = np.concatenate([bolt(r, a, b, 0.3, 2) for a, b in zip(seg[::3], seg[3::3])] or [seg])
        cv2.polylines(core, [(path * 8).astype(np.int32)], False, 255, max(1, W // 640), cv2.LINE_AA, 3)
    for _ in range(int(2 + 5 * c.k)):  # leaping off it
        i = r.integers(0, n)
        a = pts[i]
        d = a - cen
        d = d / (np.hypot(*d) + 1e-6)
        L = W * r.uniform(0.05, 0.2) * (0.6 + 0.7 * c.I)
        ang = r.normal(0, 0.6)
        e = a + np.array([d[0] * math.cos(ang) - d[1] * math.sin(ang), d[0] * math.sin(ang) + d[1] * math.cos(ang)]) * L
        path = bolt(r, a, e)
        cv2.polylines(core, [(path * 8).astype(np.int32)], False, 255, max(1, W // 560), cv2.LINE_AA, 3)
        for j in r.integers(4, len(path) - 4, 3):
            f = path[j] + (path[j] - a) * r.uniform(0.2, 0.5) + r.normal(0, W * 0.02, 2)
            cv2.polylines(thin, [(bolt(r, path[j], f, 0.3, 3) * 8).astype(np.int32)], False, 190, 1, cv2.LINE_AA, 3)
    for _ in range(int(1 + 3 * c.k)):  # across the chest and arms
        i, j = r.integers(0, n, 2)
        if np.hypot(*(pts[i] - pts[j])) < W * 0.3:
            cv2.polylines(thin, [(bolt(r, pts[i], pts[j], 0.2) * 8).astype(np.int32)], False, 210, 1, cv2.LINE_AA, 3)
    l = np.maximum(flt(core), flt(thin) * 0.8)
    if "tr" not in st:
        st["tr"] = np.zeros((S.h // 2, W // 2), np.float32)
    st["tr"] = np.maximum(warp(st["tr"], np.zeros_like(st["tr"]), np.zeros_like(st["tr"]) + 0.6) * 0.72, cv2.resize(l, (W // 2, S.h // 2), interpolation=cv2.INTER_AREA))
    trail = up(st["tr"], W, S.h)
    fl = 0.75 + 0.25 * r.random()
    glow = blur(l, W / 260) * 1.7 + blur(l, W / 90) * 2.2
    # The body is lit from its own edge inwards.
    skin = blur(l, W / 40) * m * 5 + rim_of(m, W) * 0.55
    img = np.clip(img * (1 - 0.18 * c.k), 0, 1)
    img = np.clip(img + img * skin[..., None] * col * 2.4 * c.k * fl + (rim_of(m, W) * blur(l, W / 60) * 5 * c.k)[..., None] * col, 0, 1.2)
    light = (glow[..., None] * col + l[..., None] * np.float32([1, 0.98, 0.95]) + trail[..., None] * col * 0.6) * min(1, c.k * 1.25) * fl
    return emit(img, light, 1.0)


@fx("fireline-orbit", "behind", needs="mask", fallback="ember-storm-frame")
def fireline(S, img, c):
    """A wall of real flame comes up behind the performer; its light lands on them and the air above it bends."""
    m = S.mask(c.t)
    x0, y0, x1, y1 = S.box(c.t)
    # It stands on the ground only where feet show; otherwise its foot is out of the picture, never a straight edge in it.
    feet = y1 < S.h * 0.94 and (y1 - y0) > 1.5 * (x1 - x0)
    base = clamp(y1 / S.h, 0.72, 1.02) if feet else 1.08
    size = clamp((y1 - y0) / S.h * 1.5, 1.28, 1.8)  # wider than the picture: a fire with a side edge is a sticker
    k = min(1.0, c.k * 1.25)
    # The plate's flames stand on its lower edge.
    far = plates.frame("fire-0", c.u, S.w, S.h, (0.5, base - 0.5 * size + 0.02), size, loop=True)
    near = plates.frame("fire-0", c.u * 1.07 + 1.7, S.w, S.h, (0.46, base - 0.32 * size + 0.13), size * 0.72, True, loop=True)
    level = blur(luma(far[0]), S.w / 14)
    fl = 0.85 + 0.3 * float(level.mean()) * 4
    hz = noise(S.w, S.h, 11, 0, c.u * 1.8, "soft") - 0.5
    hot = blur(luma(far[0]), S.w / 40) * k
    img = warp(img, hz * hot * S.w * 0.012 * (1 - m), hz * hot * S.w * 0.008 * (1 - m))
    warm = np.float32([0.20, 0.50, 1.0])
    img = np.clip(img * (1 - 0.22 * k), 0, 1)
    img = np.clip(img + img * ((level * 1.6 + 0.10) * k * fl)[..., None] * warm + (rim_of(m, S.w) * level * 1.5 * k)[..., None] * warm * 0.7, 0, 1)
    img = plates.glow(img, far, k, 0.5, 1 - m)
    img = plates.glow(img, tuple(blur(v, S.w / 200) for v in near), k * 0.8, 0.2, 1 - 0.85 * m)
    st = c.st
    if "p" not in st:
        st["p"] = Particles(c.rng, S.w, S.h)
    _spawn("embers", st["p"], c.rng, S, 6 * c.I, False)
    st["p"].step(1 / 24, **_phys("embers", S), t=c.u)
    b, f = st["p"].light(start=0.42, width=0.8)
    return emit(img, (b * (1 - m)[..., None] + f) * k, 0.4, 0.8)


@fx("cryo-break", "subject", needs="mask", fallback="shatterframe")
def cryo(S, img, c):
    """Frost creeps in from the performer's edges, holds, and is knocked off in one hit of real glass (plates.py)."""
    st = c.st
    W, H = S.w, S.h
    hit = 0.62
    m, face = S.mask(c.t), S.faces(c.t)
    M = np.float32(S.cam(c.t, c.f0)[:2])
    if "n" not in st:
        # Frost: long needles over fine grain, pinned to where the performer stood.
        a = noise(W, H, 9, 0, 0, "ridge") ** 2.2
        b = noise(W, H, 26, 0.4, 0, "ridge") ** 1.6
        st["n"] = np.clip(a * 0.65 + b * 0.55, 0, 1)
        st["w"] = noise(W, H, 3.2, 0.7, 0.2, "soft") * 0.7 + noise(W, H, 13, 0.1, 0.3, "fine") * 0.3
    ride = lambda q: cv2.warpAffine(q, M, (W, H), borderMode=cv2.BORDER_REFLECT)
    n, w = ride(st["n"]), ride(st["w"])
    grow = smooth(min(1.0, c.n / hit))
    depth = blur(m, W / 18)
    reach = ss(0.0, 0.22, 0.38 + grow * 0.62 - depth + (w - 0.5) * 0.7) * m
    if face is not None:
        reach = reach * (1 - 0.72 * face)
    after = max(0.0, c.n - hit) / (1 - hit)
    if after > 0:
        reach = reach * ss(0.0, 0.18, w + 0.25 - after * 1.6)
    a = np.clip(reach * c.k * 1.2, 0, 1)
    g = luma(img)
    cold = np.float32([1.16, 1.03, 0.86])
    ice = (img * 0.42 + g[..., None] * 0.58) * cold * 1.06 + (n * (0.10 + 0.42 * g))[..., None] * np.float32([1.0, 0.97, 0.92])
    gx = cv2.Sobel(n, cv2.CV_32F, 1, 0, ksize=3)
    ice = ice + (np.clip(gx * np.sign(S.light(c.f0)[2] or 1), 0, 1) * (0.15 + g))[..., None] * 0.35
    out = over(img, np.clip(ice, 0, 1), a * 0.88)
    # The room breathes cold: the exposure drops a little and comes back with the hit.
    out = out * (1 - 0.14 * grow * (1 - after) * (1 - m))[..., None]
    if after > 0:
        u = (c.n - hit) * c.dur
        pl = plates.frame("glass-0", u + 0.06, W, H, (S.cen(c.t)[0] / W, clamp(S.cen(c.t)[1] / H, 0.35, 0.6)), 1.05)
        clear = np.ones((H, W), np.float32) if face is None else 1 - 0.9 * face
        out = plates.lay(out, pl, plates.lit(S, c.t) * cold * 1.5, min(1.0, c.k * 1.2) * smooth((1 - after) / 0.3), clear, shade=0.2)
        e = math.exp(-u * 11)
        out = np.clip(out * (1 + 0.55 * e), 0, 1)
    return out


@fx("phantom-afterimage", "behind", needs="mask", fallback="motion-echo")
def phantom(S, img, c):
    """Where they were a moment ago is still there, thinner each time, pushed out to the sides."""
    out = img.copy()
    n = int(c.P.get("copies", 4))
    gap = int(c.P.get("gap", 4))
    spread = c.P.get("spread", 0.06) * S.w
    col = colour_of(c.P, None)
    cx, cy = S.cen(c.t)
    for i in range(n, 0, -1):
        t = c.t - i * gap
        if t < 0:
            t = 0
        g, gm = flt(S.f[t]), S.mask(t)
        for side in (-1, 1):
            off = side * spread * i * (0.6 + 0.4 * math.sin(c.u * 2.2 + i))
            sc = 1 + 0.03 * i
            a = zoom_mask(gm, sc, cx / S.w, cy / S.h, tx=off)
            im = zoom(g, sc, cx / S.w, cy / S.h, tx=off)
            if col:
                im = tint(luma(im) * 1.5, col)
            im = smear(im, off * 0.35, 0) if i > 1 else im
            out = over(out, screen(out * 0.2, im * 1.15), a * min(0.8, 1.05 / (i ** 0.62)) * c.k)
    return over(out, img, S.mask(c.t))


@fx("motion-echo", "lens")
def motion_echo(S, img, c):
    st = c.st
    if "b" not in st:
        st["b"] = img.copy()
    st["b"] = np.maximum(zoom(st["b"], 1.012) * 0.88, img)
    return img * (1 - 0.6 * c.k) + st["b"] * 0.6 * c.k


@fx("neon-trails", "behind", needs="mask", fallback="motion-echo")
def neon(S, img, c):
    """A coloured light stands behind the performer, and a long exposure of them drags through it. No drawn outline."""
    c1 = np.array(colour_of(c.P, (1.0, 0.30, 0.78)), np.float32)
    m = S.mask(c.t)
    kk = min(1, c.k * 1.1)
    away = 1 - m
    # Long exposure: where they have been, brighter where they moved fast, smeared along the way they went.
    tail = np.zeros((S.h, S.w), np.float32)
    x1, y1 = S.cen(c.t)
    for i in range(1, 9):
        t = c.t - i * 2
        if t < 0:
            break
        q = S.mask(t)
        tail = np.maximum(tail, np.clip(q - m, 0, 1) * 0.86 ** i)
    x0, y0 = S.cen(max(0, c.t - 8))
    go = np.hypot(x1 - x0, y1 - y0)
    if go > S.w * 0.004:
        tail = smear(tail[..., None].repeat(3, 2), (x1 - x0) * 0.8, (y1 - y0) * 0.8)[..., 0]
    tail = blur(tail, S.w / 160)
    # The light itself: a soft source behind the shoulders, stronger near them, never a line.
    near = np.clip(blur(m, S.w / 14) * 1.25, 0, 1) * away
    near = near * (0.75 + 0.25 * noise(S.w, S.h, 2.2, c.u * 0.12, 0, "soft"))
    img = np.clip(img * (1 - 0.34 * kk * away[..., None]), 0, 1)
    light = (near * 0.42 + tail * 0.75)[..., None] * c1
    lit_ = np.clip(img * (1 + (near * 1.5)[..., None] * c1 * kk), 0, 1)
    out = screen(lit_, light * kk)
    # It wraps round the edge of the body the way a real backlight does.
    wrap = np.clip(blur(away, S.w / 48) * m * 1.7, 0, 1) * (0.35 + luma(img))
    return np.clip(out + wrap[..., None] * c1 * 0.75 * kk, 0, 1)


@fx("clone-theory", "behind", needs="mask cam", fallback="phantom-afterimage")
def clones(S, img, c):
    """The same performer, more than once, in the same room: each copy at another moment, with its own shadow."""
    cx, cy = S.cen(c.t)
    x0, y0, x1, y1 = S.box(c.t)
    if y0 < S.h * 0.02 and y1 > S.h * 0.98:
        return phantom(S, img, c)  # cropped at the head and the foot: a smaller copy would show both cuts
    bw = x1 - x0
    out = img.copy()
    hot, level, lx = S.light(c.t)
    items = []
    room = max(S.w * 0.2, min(S.w * 0.34, bw * 0.8))
    for j, (side, back) in enumerate([(-1, 1), (1, 1), (-1.75, 2), (1.75, 2)][: int(c.P.get("copies", 2))]):
        items.append((side * room, 0.86 if back == 1 else 0.72, int(S.n * (0.31 * (j + 1))), side < 0, back))
    for off, sc, lag, flip, back in sorted(items, key=lambda i: -i[4]):
        t2 = (c.t + lag) % (2 * S.n)
        t2 = t2 if t2 < S.n else 2 * S.n - 1 - t2
        im, a = flt(S.f[t2]), S.mask(t2)
        ox, _ = S.cen(t2)
        if flip:
            im, a, ox = im[:, ::-1], a[:, ::-1], S.w - ox
        come = ease_out(c.u / 0.45)
        tx = cx + off * come - ox
        base = min(y1, S.h) / S.h
        im = zoom(np.ascontiguousarray(im), sc, ox / S.w, base, tx=tx)
        a = zoom_mask(np.ascontiguousarray(a), sc, ox / S.w, base, tx=tx)
        a = a * smooth(c.k * 2)
        # Further back: a little softer and a little into the room's own light.
        im = blur(im, 0.7 * back) * (1 - 0.1 * back) + np.float32(hot) * level * 0.08 * back
        sh = blur(np.roll(a, int(S.w * 0.018 * (-1 if lx > 0 else 1)), 1), S.w / 70)
        out = out * (1 - 0.4 * sh[..., None] * (1 - a[..., None]))
        out = over(out, im, a)
    m = S.mask(c.t)
    sh = blur(m, S.w / 80)
    out = out * (1 - 0.35 * np.clip(sh - m, 0, 1)[..., None])
    return over(out, img, m)


@fx("out-of-frame", "plate", needs="mask", fallback="wide-lens")
def out_of_frame(S, img, c):
    """The world shrinks into a panel; the performer does not, and leans out over its edge."""
    m = S.mask(c.t)
    p = smooth(c.k * 1.6)
    plate = fill_behind(S, img, c.t)
    inset = 0.13 * p
    k = 1 - 2 * inset
    x0, y0, x1, y1 = S.box(c.t)
    if x0 < S.w * 0.05 and x1 > S.w * 0.95:
        return wide_lens(S, img, c)  # they fill the frame edge to edge: there is nothing to step out of
    x, y = grid(S.w, S.h)
    # The background squeezed inwards through a very wide lens.
    u, v = (x / S.w - 0.5) / k, (y / S.h - 0.5) / k
    r2 = u * u + v * v
    bend = 1 + 0.75 * p * r2
    bg = cv2.remap(plate, ((u * bend * 0.9 + 0.5) * S.w).astype(np.float32), ((v * bend * 0.9 + 0.5) * S.h).astype(np.float32), cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT_101)
    inside = (ss(inset * S.w, inset * S.w + 2, x) * ss(S.w - inset * S.w, S.w - inset * S.w - 2, x) * ss(inset * S.h, inset * S.h + 2, y) * ss(S.h - inset * S.h, S.h - inset * S.h - 2, y))
    # Outside the picture is the same place, dark and far out of focus: a projection in a black room, not a page.
    paper = blur(plate, S.w / 14) * 0.22 * (np.array(colour_of(c.P, (1.0, 1.0, 1.0)), np.float32) * 0.5 + 0.5)
    if p < 0.02:
        return img
    canvas = over(paper, bg, inside)
    canvas = screen(canvas, blur(bg * inside[..., None], S.w / 24) * (0.55 * p * (1 - inside))[..., None])
    cx, cy = S.cen(c.t)
    s = 1 + 0.2 * p
    base = min(S.box(c.t)[3], S.h) / S.h
    big, bm = zoom(img, s, cx / S.w, base), zoom_mask(m, s, cx / S.w, base)
    sh = blur(np.roll(np.roll(bm, int(S.w * 0.02 * p), 1), int(S.w * 0.012 * p), 0), S.w / 60)
    canvas = canvas * (1 - 0.55 * sh[..., None] * p)
    return over(canvas, big, bm)


@fx("wide-lens", "lens")
def wide_lens(S, img, c):
    x, y = grid(S.w, S.h)
    u, v = x / S.w - 0.5, y / S.h - 0.5
    b = 1 - 0.55 * c.k * (0.5 - (u * u + v * v)) * 1.2
    return cv2.remap(img, ((u * b + 0.5) * S.w).astype(np.float32), ((v * b + 0.5) * S.h).astype(np.float32), cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT_101)


@fx("ice-sparkle", "subject")
def sparkle(S, img, c):
    """
    Finds what is already glinting (chains, watches, teeth, chrome) and makes it
    throw light: a star that turns, a small rainbow, a drift of glitter. Nothing
    sparkles where the footage has no shine.
    """
    st = c.st
    g = luma(img)
    # Only what is small AND hard counts (a top-hat): the edge of a white shirt and the broad shine on a
    # bald head are neither. Then it needs company: metal and stones glint in clusters, skin does not.
    n = max(3, int(S.w / 110)) | 1
    hat = np.clip(g - cv2.morphologyEx(g, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (n, n))), 0, 1)
    hue = np.abs(img[..., 0] - img[..., 2]) + np.abs(img[..., 1] - img[..., 2])
    score = hat * ss(0.4, 0.75, g) * (1.15 - 0.5 * np.clip(hue * 2, 0, 1)) * ss(0.015, 0.06, blur(ss(0.16, 0.4, hat), S.w / 60))
    if S._m is not None and (S.mask_conf or 0) > 0.35:
        m = S.mask(c.t)
        score *= 0.06 + 0.94 * ss(0.6, 0.95, blur(m, 3))
        # A lit face is bright too, and nobody wants stars on it: the head is
        # found at the top of the cut-out and left alone.
        x0, y0, x1, y1 = S.box(c.t)
        row = m[int(clamp(y0 + (y1 - y0) * 0.1, 0, S.h - 1))]
        hx = float((row * np.arange(S.w)).sum() / max(row.sum(), 1e-3)) if row.sum() > 3 else (x0 + x1) / 2
        hr = max(S.w * 0.05, min(S.w * 0.13, (y1 - y0) * 0.24))
        X, Y = grid(S.w, S.h)
        score *= ss(0.8, 1.15, np.sqrt(((X - hx) / (hr * 0.85)) ** 2 + ((Y - y0 - hr * 0.95) / (hr * 1.15)) ** 2))
    head = S.faces(c.t)
    if head is not None:
        score *= 1 - head
    # A glint is small, hard and surrounded by darker things.
    score *= 1 - ss(0.32, 0.6, blur(g, S.w / 50))
    tr = st.setdefault("tr", [])
    M = S.cam(c.t, max(0, c.t - 1))
    vx, vy = S.vel(c.t)
    for p in tr:
        p[0], p[1], p[2] = p[0] + vx, p[1] + vy, p[2] - 1 / 24
        x, y = int(p[0]), int(p[1])
        r = max(4, S.w // 90)
        win = score[max(0, y - r):y + r, max(0, x - r):x + r]
        if win.size and win.max() > 0.08:  # hold on to the same stone
            j = np.unravel_index(int(win.argmax()), win.shape)
            p[0], p[1] = max(0, x - r) + j[1], max(0, y - r) + j[0]
        else:
            p[2] -= 0.12
    st["tr"] = tr = [p for p in tr if p[2] > 0]
    want = int(2 + 3 * c.I)  # a few real ones; a dozen reads as glitter thrown at the lens
    sc = score.copy()
    for p in tr:
        cv2.circle(sc, (int(p[0]), int(p[1])), S.w // 22, 0, -1)
    for _ in range(4):
        if len(tr) >= want:
            break
        _, v, _, loc = cv2.minMaxLoc(cv2.GaussianBlur(sc, (0, 0), 1.2))
        if v < 0.12:
            break
        life = float(c.rng.uniform(0.35, 0.85))
        tr.append([loc[0], loc[1], life, life, float(c.rng.uniform(0.5, 1.25) * (0.7 + min(v, 0.5) * 1.5)), float(c.rng.uniform(0, 0.7))])
        cv2.circle(sc, loc, S.w // 22, 0, -1)
    lay = np.zeros((S.h, S.w, 3), np.uint8)
    for x, y, left, life, size, rot in tr:
        a = math.sin(math.pi * (1 - left / life)) ** 1.5
        L = S.w * 0.021 * size * (0.35 + 0.75 * a) * (0.7 + 0.6 * c.I)
        # What a lens really does to a stone: a hot core, two thin crossed streaks that die off fast, one longer than the other.
        for q in range(4):
            an = 0.32 + rot * 0.12 + q * math.pi / 2
            l = L * (1.5 if q % 2 == 0 else 0.7)
            for s, w in ((1.0, 1), (0.6, 1), (0.3, 1)):
                cv2.line(lay, (int(x * 8), int(y * 8)), (int((x + math.cos(an) * l * s) * 8), int((y + math.sin(an) * l * s) * 8)), tuple(255 * a * f for f in ((1, 0.98, 0.94) if s < 1 else (0.95, 0.8, 0.72))), w, cv2.LINE_AA, 3)
        cv2.circle(lay, (int(x), int(y)), max(1, int(S.w / 420 * (1 + a))), (255 * a,) * 3, -1, cv2.LINE_AA)
    st["found"] = max(st.get("found", 0), len(tr))
    l = shift_channels(flt(lay), S.w / 900)
    out = emit(img, l * min(1, c.k * 1.3), 0.5, 1.2)
    # The metal itself: more snap in the shiny parts only.
    metal = np.clip(score * 2.5, 0, 1)
    return np.clip(out + (metal * 0.5 * c.k)[..., None] * np.float32([1, 0.98, 0.95]), 0, 1)


@fx("chrome-skin", "subject", needs="mask", fallback="chrome-frame")
def chrome_skin(S, img, c, whole=False):
    """The surface turns to liquid metal: the picture's own shading becomes the metal's shape."""
    target = c.P.get("target", "background")
    g = blur(luma(img), 1.6)
    n = noise(S.w, S.h, 2.2, c.u * 0.03, -c.u * 0.05, "soft")
    body = target == "performer" and not whole
    H = blur(g, S.w / 110) * 0.9 + n * 0.3 if body else blur(blur(g, S.w / 30) * 0.8 + noise(S.w, S.h, 1.6, c.u * 0.02, c.u * 0.04, "soft") * 0.9, S.w / 55)
    gx, gy = cv2.Sobel(H, cv2.CV_32F, 1, 0, ksize=5), cv2.Sobel(H, cv2.CV_32F, 0, 1, ksize=5)
    s = S.w / 1280 * (0.95 if body else 6.5)
    nx, ny = np.clip(gx * s, -1.6, 1.6), np.clip(gy * s, -1.6, 1.6)
    # What the metal reflects: hard studio strips, plus the room itself upside down.
    e = ny * 1.1 + nx * 0.7 + (n - 0.5) * (1.0 if body else 0.6)
    w = 0.0 if body else 0.16  # a whole wall of metal is a slow surface: its highlights roll, they do not snap
    env = 0.08 + 0.95 * ss(0.05 - w, 0.2 + w, e) * ss(0.75 + w, 0.45 - w, e) + 0.65 * ss(-0.75 - w, -0.6 + w, e) * ss(-0.35 + w, -0.5 - w, e) + 0.12 * (e + 0.5)
    if not body:
        env = env * (0.45 + 0.75 * ss(0.02, 0.5, blur(g, S.w / 40)))
    room = warp(blur(img, S.w / 130), -nx * S.w * 0.16, -ny * S.h * 0.22)
    tone = np.array(colour_of(c.P, (1.06, 1.0, 0.95)), np.float32)
    metal = np.clip(env[..., None] * tone * 0.72 + room * 0.62 * (0.35 + env[..., None]), 0, 1)
    metal = np.clip(metal + ss(0.9, 1.0, env)[..., None] * 0.35, 0, 1)
    if whole:
        a = np.full((S.h, S.w), 1.0, np.float32)
    else:
        m = S.mask(c.t)
        a = m if target == "performer" else 1 - m
    melt = ss(0, 0.25, noise(S.w, S.h, 2.4, 0.4, 0) * 0.7 + 0.32 - (1 - min(1, c.k * 1.25)))
    a = a * melt
    rim = np.clip(a - blur(a, 3), 0, 1)
    return np.clip(over(img, metal, a * 0.94) + rim[..., None] * 0.6, 0, 1)


@fx("chrome-frame", "lens")
def chrome_frame(S, img, c):
    return chrome_skin(S, img, c, whole=True) * 0.55 + img * 0.45


@fx("double-exposure", "subject", needs="mask", fallback="exposure-frame")
def double_exposure(S, img, c, masked=True):
    """Two frames on one piece of film: a place shows through the performer's shadows, and their face stays theirs."""
    o = S.others[int(c.t * 0.7) % len(S.others)] if S.others else None
    if o is None:
        # A place, never a second face: two faces laid over each other look like a mistake.
        if "sky" not in c.st:
            # Detail from top to bottom: one with a horizon draws a straight line across whoever it is laid in.
            p = plate_image((c.P.get("place") or ("neon-megacity", "sky-city", "colossus-city")[int(c.rng.integers(0, 3))]))
            p = cv2.resize(p, (S.w, S.h), interpolation=cv2.INTER_AREA) if p is not None else S.f[0]
            c.st["sky"] = cv2.addWeighted(p, 0.6, cv2.cvtColor(cv2.cvtColor(p, cv2.COLOR_BGR2GRAY), cv2.COLOR_GRAY2BGR), 0.4, 0)
        o = c.st["sky"]
    b = zoom(flt(o), 1.14 + 0.06 * c.u, tx=S.w * 0.012 * c.u)
    if not masked:
        # With no second shot to show, a whole place over the whole picture is a muddle: only its light comes through.
        return screen(img * (1 - 0.35 * c.k), b * 0.62 * c.k) if S.others else screen(img, blur(b, S.w / 16) * (0.34 * c.k))
    m, face = S.mask(c.t), S.faces(c.t)
    keep = m if face is None else m * (1 - np.clip(blur(face, S.w / 60) * 1.5, 0, 1))
    # Film only takes the second picture where the first left it dark.
    dark = 1 - ss(0.18, 0.85, blur(luma(img), S.w / 500))
    lum = np.clip(b * 1.25 - 0.06, 0, 1)
    inside = np.clip(img * 0.82 + lum * (0.18 + 0.82 * dark)[..., None], 0, 1)
    out = over(img, inside, keep * 0.92 * c.k)
    # Round them the same place is only a breath of light, so the two pictures belong together.
    return screen(out, blur(b, S.w / 24) * (0.22 * c.k * (1 - m))[..., None])


@fx("exposure-frame", "lens")
def exposure_frame(S, img, c):
    return double_exposure(S, img, c, masked=False)


# ================================== THE ENVIRONMENT ====================================

def plate_image(name):
    # The person's own picture of a place: the helper saves it beside the job and hands over the full path.
    if os.path.isabs(name):
        return cv2.imdecode(np.fromfile(name, np.uint8), cv2.IMREAD_COLOR) if os.path.exists(name) else None
    for ext in (".webp", ".jpg", ".png"):
        p = os.path.join(HERE, "assets", "plates", name + ext)
        if os.path.exists(p):
            return cv2.imdecode(np.fromfile(p, np.uint8), cv2.IMREAD_COLOR)
    return None


def match_light(fg, bg, m, amount=0.55):
    """Give a cut-out the new room's light: contrast, colour cast, and a wrap round its edge."""
    fm = m > 0.6
    if fm.sum() < 100:
        return fg
    a, b = fg[fm], bg.reshape(-1, 3)
    mu, sd, mu2, sd2 = a.mean(0), a.std(0) + 1e-3, b.mean(0), b.std(0) + 1e-3
    tgt = mu * 0.45 + mu2 * 0.55
    out = (fg - mu) * np.clip(sd2 / sd, 0.75, 1.25) + tgt
    out = fg * (1 - amount) + out * amount
    wrap = np.clip(blur(1 - m, fg.shape[1] / 110) * m * 2.2, 0, 1)
    return np.clip(out * (1 - 0.5 * wrap[..., None]) + blur(bg, fg.shape[1] / 60) * wrap[..., None] * 0.75, 0, 1)


@fx("world-replace", "plate", needs="mask cam", fallback="fog-frame")
def world_replace(S, img, c):
    """A new place behind the performer that moves when the camera does, and lights them."""
    st = c.st
    if "p" not in st:
        src = None
        if c.P.get("plate"):
            src = plate_image(c.P["plate"])
        if src is None and S.others:
            src = S.others[0]
        if src is None:
            src = plate_image("neon-megacity")
        if src is None:
            raise LookupError("no background picture to put behind them")
        W, H = int(S.w * 1.35), int(S.h * 1.35)
        s = max(W / src.shape[1], H / src.shape[0])
        r = cv2.resize(src, None, fx=s, fy=s, interpolation=cv2.INTER_AREA if s < 1 else cv2.INTER_CUBIC)
        y, x = (r.shape[0] - H) // 2, (r.shape[1] - W) // 2
        st["p"] = blur(flt(r[y:y + H, x:x + W]), S.w / 900)
        st["o"] = ((W - S.w) / 2, (H - S.h) / 2)
    M = S.cam(c.t, c.f0).copy()
    # The city is far away: it follows a turn of the camera, but less than the wall did.
    M = np.eye(3) + (M - np.eye(3)) * 0.55
    lim = S.w * 0.13
    M[0, 2], M[1, 2] = clamp(M[0, 2], -lim, lim), clamp(M[1, 2], -lim, lim)
    T = np.array([[1, 0, -st["o"][0]], [0, 1, -st["o"][1]], [0, 0, 1.0]])
    bg = cv2.warpAffine(st["p"], (M @ T)[:2], (S.w, S.h), borderMode=cv2.BORDER_REFLECT_101)
    m = S.mask(c.t)
    haze = noise(S.w, S.h, 1.4, c.u * 0.012, 0) * 0.16
    bg = np.clip(bg + haze[..., None] * bg.mean((0, 1)) * 1.6, 0, 1)
    fg = match_light(img, bg, m)
    wipe = 1.0
    if c.P.get("reveal", True):
        x, _ = grid(S.w, S.h)
        d = np.abs(x - S.cen(c.t)[0]) / S.w
        wipe = ss(0, 0.16, c.u * 1.8 - d + (noise(S.w, S.h, 3, 0, 0) - 0.5) * 0.3) * smooth(min(1, c.k * 3))
    return over(img, over(bg, fg, m), wipe)


@fx("set-extension", "plate", needs="cam")
def set_extension(S, img, c):
    """Pull back past the edge of the real frame: the set continues, sky and street painted on in perspective."""
    st = c.st
    k = 1 - 0.3 * smooth(c.u / max(0.5, c.dur * 0.7)) * c.I
    small = zoom(img, k)
    x, y = grid(S.w, S.h)
    ex, ey = (1 - k) / 2 * S.w, (1 - k) / 2 * S.h
    edge = np.minimum(np.minimum(x - ex, S.w - ex - x) / (S.w * 0.05), np.minimum(y - ey, S.h - ey - y) / (S.w * 0.05))
    a = ss(-0.1, 1, edge)
    # Outside the frame: the picture's own edge, continued and pushed out of focus, then darkened by distance.
    outer = blur(small, S.w / 100)
    r = np.sqrt((x / S.w - 0.5) ** 2 + (y / S.h - 0.5) ** 2)
    grain = 0.9 + 0.2 * noise(S.w, S.h, 3, 0, 0)
    outer = outer * (grain * (1.05 - 0.55 * ss(0.35, 0.75, r)))[..., None]
    return over(outer, small, a)


@fx("fracture", "behind", needs="mask cam", fallback="fracture-frame")
def fracture(S, img, c, masked=True):
    """The place takes the hit: the camera jolts, the lights dip, rubble bursts from behind them and dust keeps coming down."""
    st = c.st
    if "g" not in st:
        st["g"], st["flip"], st["at"] = plates.lit(S, c.f0), S.light(c.f0)[2] > 0, S.cen(c.f0)
    hold = 1 - S.mask(c.t) if masked and S._m is not None else None
    k = min(1.0, c.k * 1.4)
    dip = 1 - 0.30 * k * math.exp(-c.u * 4) * (0.6 + 0.4 * math.sin(c.u * 70))
    img = np.clip(img * dip, 0, 1)
    at = (st["at"][0] / S.w, clamp(st["at"][1] / S.h - 0.06, 0.28, 0.55))
    img = plates.lay(img, plates.frame("dust-0", c.u * 0.9 + 0.08, S.w, S.h, at, 1.45, st["flip"]), st["g"], k * 0.9, hold)
    img = plates.lay(img, plates.frame("debris-1", c.u + 0.08, S.w, S.h, at, 1.2, st["flip"]), st["g"] * 1.35, k, hold, shade=0.25)
    img = plates.lay(img, plates.frame("fall-0", c.u * 0.95, S.w, S.h, (0.5, 0.47), 1.1, not st["flip"]), st["g"], k * 0.8, hold)
    e = math.exp(-c.u * 4.5) * c.I
    j = S.w * 0.009 * e
    return np.clip(zoom(img, 1.012 + 0.02 * e, rot=0.5 * e * math.sin(c.u * 41), tx=j * math.sin(c.u * 57), ty=j * math.cos(c.u * 49)), 0, 1)


@fx("fracture-frame", "lens")
def fracture_frame(S, img, c):
    S._cam = S._cam or None
    return fracture(S, img, c, masked=False)


# ================================== LENS AND LIQUID =====================================

@fx("liquid-refraction", "lens")
def liquid(S, img, c):
    """The picture seen through slow water: it bends, catches light on the crests, and keeps the face readable."""
    sp = c.P.get("speed", 0.35)
    a = noise(S.w, S.h, 1.3, c.u * 0.05 * sp, c.u * 0.11 * sp, "soft")
    b = noise(S.w, S.h, 2.4, -c.u * 0.08 * sp, c.u * 0.06 * sp, "soft")
    H = blur(a * 0.7 + b * 0.45, S.w / 200)
    gx, gy = cv2.Sobel(H, cv2.CV_32F, 1, 0, ksize=5), cv2.Sobel(H, cv2.CV_32F, 0, 1, ksize=5)
    amp = S.w * 0.3 * c.k * (S.w / 1280)
    keep = np.ones((S.h, S.w), np.float32)
    if S._m is not None and (S.mask_conf or 0) > 0.35:
        # The room turns to water. The performer never bends: a warped face is a mistake, not a dream.
        # A cut-out can miss a raised hand, so the water only starts a good way clear of them.
        far = cv2.distanceTransform((S.mask(c.t) < 0.3).astype(np.uint8), cv2.DIST_L2, 5)
        keep = blur(ss(S.w * 0.075, S.w * 0.2, far), S.w / 90)
    out = np.empty_like(img)
    for ch, s in ((0, 0.92), (1, 1.0), (2, 1.09)):  # each colour bends by its own amount
        out[..., ch] = warp(img[..., ch], gx * amp * s * keep, gy * amp * s * keep)
    slope = np.sqrt(gx * gx + gy * gy)
    crest = ss(0.3, 0.75, (gx * 0.7 - gy * 0.7) * 9 * (S.w / 1280)) * keep
    caustic = noise(S.w, S.h, 3.2, c.u * 0.06 * sp, -c.u * 0.09 * sp, "ridge") * noise(S.w, S.h, 2.1, -c.u * 0.05 * sp, c.u * 0.04, "ridge")
    tone = np.array(colour_of(c.P, tuple(S.light(c.t)[0] * 0.6 + 0.4)), np.float32)
    lit = blur(img, S.w / 60) * 0.9 + 0.12
    return np.clip(out + (crest * 0.4 * c.k)[..., None] * lit * tone + (blur(caustic, 1.2) * 0.8 * c.k * keep)[..., None] * lit * tone, 0, 1)


@fx("glass-ripple", "lens")
def glass(S, img, c):
    """Fluted glass sliding across the shot, with the performer clear through the middle of it."""
    x, y = grid(S.w, S.h)
    pitch = S.w / float(c.P.get("flutes", 22))
    ph = ((x + c.u * S.w * 0.03) / pitch) % 1.0 - 0.5
    cx = S.cen(c.t)[0]
    away = ss(0.1, 0.42, np.abs(x - cx) / S.w)
    a = away * min(1, c.k * 1.2)
    out = warp(img, -ph * pitch * 2.6 * a, np.zeros_like(x))
    edge = np.exp(-((np.abs(ph) - 0.5) / 0.05) ** 2)
    out = out * (1 - 0.3 * edge * a)[..., None] + (np.exp(-((ph + 0.28) / 0.07) ** 2) * a * 0.12)[..., None]
    return np.clip(out, 0, 1)


@fx("prism-split", "lens")
def prism(S, img, c):
    """Copies of the picture thrown out by a prism, each in its own band of the spectrum."""
    cx, cy = S.cen(c.t)
    an = c.u * 0.7 + 0.5
    x, y = grid(S.w, S.h)
    r = ss(0.05, 0.4, np.sqrt(((x - cx) / S.w) ** 2 + ((y - cy) / S.w) ** 2))
    if S._m is not None:
        r = r * (1 - 0.9 * blur(S.mask(c.t), S.w / 140))
    # Five wavelengths, each bent a little further than the last; together they
    # add back up to the shot, apart they are a spectrum on every edge.
    spec = np.float32([(0, 0, 1.0), (0, 0.45, 0.6), (0.1, 1.0, 0.1), (0.6, 0.45, 0), (1.0, 0, 0.12)])
    tot = spec.sum(0)
    acc = np.zeros_like(img)
    for i in range(5):
        d = (i - 2) * S.w * 0.021 * c.k
        acc += zoom(img, 1 + 0.028 * (i - 2) * c.k, cx / S.w, cy / S.h, tx=math.cos(an) * d, ty=math.sin(an) * d) * spec[i]
    out = over(img, acc / tot, r)
    # And one bright ghost of the shot, thrown across it by the glass.
    gh = zoom(img, 1.12, cx / S.w, cy / S.h, rot=4 * math.sin(c.u), tx=-math.cos(an) * S.w * 0.17, ty=-math.sin(an) * S.w * 0.05)
    out = screen(out, np.clip(gh - 0.25, 0, 1) * np.float32([1.0, 0.55, 0.9]) * (r * 0.75 * c.k)[..., None])
    # The rainbow the edge of the glass leaves on the shot.
    w = (x * math.cos(an) + y * math.sin(an)) / S.w
    pos = -0.2 + 1.7 * c.n
    b = (w - pos) / 0.075
    band = np.stack([np.exp(-((b - 0.7) ** 2) * 2.4), np.exp(-(b ** 2) * 2.4), np.exp(-((b + 0.7) ** 2) * 2.4)], -1)
    return np.clip(screen(out, band * 0.62 * c.k * (0.3 + img * 0.8) * (0.35 + 0.65 * r)[..., None]), 0, 1)


@fx("lens-sweep", "lens")
def lens_sweep(S, img, c):
    """An anamorphic streak that starts at a real light in the shot and slides through the glass."""
    st = c.st
    g = blur(luma(img), S.w / 160)
    if S._m is not None:
        g = g * (1 - 0.7 * S.mask(c.t))
    _, v, _, (hx, hy) = cv2.minMaxLoc(g)
    if "h" not in st:
        st["h"] = [float(hx), float(hy)]
    st["h"][0] += (hx - st["h"][0]) * 0.12
    st["h"][1] += (hy - st["h"][1]) * 0.12
    hx, hy = st["h"]
    sw = S.w * (-0.15 + 1.3 * smooth(c.n))
    x, y = grid(S.w, S.h)
    col = np.array(colour_of(c.P, (1.0, 0.68, 0.32)), np.float32)
    dy = np.abs(y - hy)
    streak = np.exp(-(dy / (S.h * 0.006))) * 0.95 + np.exp(-(dy / (S.h * 0.03))) * 0.22
    streak *= np.exp(-(((x - (hx * 0.5 + sw * 0.5)) / (S.w * 0.42)) ** 2))
    core = np.exp(-(((x - hx) ** 2 + (y - hy) ** 2) / (S.w * 0.05) ** 2)) * 0.7
    lay = streak[..., None] * col + core[..., None] * (col * 0.5 + 0.5)
    for i, (p, s, a) in enumerate([(-0.35, 0.03, 0.2), (0.45, 0.055, 0.13), (0.8, 0.022, 0.24), (1.35, 0.09, 0.1), (1.7, 0.035, 0.16)]):
        gx, gy = hx + (S.w / 2 - hx) * (p + 0.4 * c.n) * 1.3, hy + (S.h / 2 - hy) * (p + 0.4 * c.n) * 1.3
        r = np.sqrt((x - gx) ** 2 + (y - gy) ** 2) / (S.w * s)
        disc = ss(1.05, 0.9, r) * (0.35 + 0.75 * ss(0.6, 1, r))
        lay += disc[..., None] * np.float32([(1, 0.6, 0.3), (0.5, 1, 0.6), (0.5, 0.6, 1), (1, 0.5, 0.75), (0.6, 0.9, 1)][i]) * a
    return emit(img, lay * c.k * (0.55 + 0.6 * min(1, v)), 0.7, 0.8)


@fx("halo-bloom", "lens")
def halo(S, img, c):
    """A diffusion filter on the lens: highlights open and breathe, and light from behind wraps round the performer."""
    br = 0.85 + 0.15 * math.sin(c.u * 1.5)
    hot = np.clip(img - 0.62, 0, 1) * 2.2
    col = np.array(colour_of(c.P, tuple(S.light(c.t)[0] * 0.5 + 0.5)), np.float32)
    b = blur(hot, S.w / 70) * 0.55 + blur(hot, S.w / 20) * 0.6 * col
    out = screen(img, b * 0.6 * c.k * br)
    if S._m is not None and (S.mask_conf or 0) > 0.35:
        m = S.mask(c.t)
        wrap = np.clip(blur(1 - m, S.w / 55) * m * 1.6, 0, 1) * blur(luma(img) * (1 - m), S.w / 16) * 2.2
        out = np.clip(out + (wrap * 0.7 * c.k * br)[..., None] * col, 0, 1)
    return out


@fx("meltdown", "lens", needs="mask", fallback="liquid-refraction")
def meltdown(S, img, c):
    """The place behind them runs like wax. The performer stays whole; the world does not."""
    st = c.st
    if "y" not in st:
        st["y"] = np.zeros((S.h // 2, S.w // 2), np.float32)
        st["x"] = np.zeros_like(st["y"])
    w, h = S.w // 2, S.h // 2
    n = noise(w, h, 3, 0.2, 0) * 1.3 + 0.35 * noise(w, h, 9, 0, 0)
    x, y = grid(w, h)
    m = cv2.resize(S.mask(c.t), (w, h), interpolation=cv2.INTER_AREA)
    flow = np.clip(n * 1.8 - 0.55, 0, 1.4) * h * 0.017 * c.k * (1 - 0.85 * blur(m, 5))
    st["y"] = warp(st["y"], np.zeros_like(flow), -flow) + flow
    st["x"] += (noise(w, h, 2, c.u * 0.04, 0, "soft") - 0.5) * 2.2 * c.k
    dy, dx = up(st["y"], S.w, S.h) * 2, up(st["x"], S.w, S.h) * 2
    plate = fill_behind(S, img, c.t)
    out = warp(plate, dx, -dy)
    g = cv2.Sobel(blur(dy, 3), cv2.CV_32F, 1, 0) * 0.02
    out = np.clip(out * (1 + np.clip(g, -0.35, 0.5)[..., None]) + (ss(0.35, 0.9, g))[..., None] * 0.25, 0, 1)
    m = S.mask(c.t)
    return over(out, img, m)


@fx("rgb-displace", "lens")
def rgb_displace(S, img, c):
    d = S.w * 0.016 * c.k
    return shift_channels(img, d * math.sin(c.u * 9), d * 0.35 * math.cos(c.u * 7))


@fx("image-punch", "lens", env="hit")
def punch(S, img, c):
    """A fist of a cut: in, overshoot, back, with the smear a real operator would leave."""
    cx, cy = S.cen(c.t)
    e = math.exp(-c.u * 8) * math.cos(c.u * 26)
    s = 1 + 0.22 * c.I * abs(e)
    d = e * S.w * 0.035 * c.I
    return zoom(smear(img, d * 1.4, d * 0.5), s, cx / S.w, cy / S.h, rot=e * 2.2 * c.I, tx=d, ty=-d * 0.4)


# ================================== DAMAGE AND FILM ======================================

@fx("signal-damage", "film")
def signal(S, img, c):
    """A tape on its way out: lines slip sideways, colour drags behind the picture, blocks drop out."""
    r = np.random.default_rng(S.seed * 13 + c.t // 2)
    x, y = grid(S.w, S.h)
    row = np.arange(S.h, dtype=np.float32)
    wob = (np.sin(row * 0.021 + c.u * 9) + np.sin(row * 0.11 - c.u * 23) * 0.4) * S.w * 0.0022
    slip = np.zeros(S.h, np.float32)
    burst = 1.0 if r.random() < 0.3 + 0.35 * c.k else 0.25
    for _ in range(int(2 + 7 * c.k)):
        a = r.integers(0, S.h)
        L = int(r.uniform(0.01, 0.12) * S.h)
        slip[a:a + L] += r.normal(0, S.w * 0.055) * burst
    head = (c.u * 0.55) % 1.3 * S.h  # the tracking bar rolling up the screen
    bar = np.exp(-(((row - head) / (S.h * 0.05)) ** 2))
    dx = ((wob + slip * c.k + bar * r.normal(0, 1, S.h) * S.w * 0.02) * c.k)[:, None] * np.ones((1, S.w), np.float32)
    out = np.empty_like(img)
    lag = S.w * 0.009 * c.k
    z = np.zeros_like(dx)
    out[..., 1] = warp(img[..., 1], dx, z)
    out[..., 2] = warp(img[..., 2], dx - lag, z)
    out[..., 0] = warp(img[..., 0], dx + lag * 0.8, z)
    # Chroma lives at a quarter of the sharpness on tape.
    Y = luma(out)
    out = over(out, Y[..., None] + smear(out - Y[..., None], S.w * 0.022, 0), np.full((S.h, S.w), 0.75 * c.k, np.float32))
    scan = 0.86 + 0.14 * np.cos(y * math.pi * 2 / max(2, S.h / 240))
    out = out * (1 - c.k + c.k * scan)[..., None]
    snow = noise(S.w, S.h, 6, r.random(), r.random(), "fine")
    out = out + ((ss(0.68, 0.9, snow) * (0.08 + 0.8 * bar[:, None])) * c.k)[..., None]
    if burst > 0.9:
        for _ in range(int(3 * c.k + 1)):
            bw, bh = int(r.uniform(0.06, 0.28) * S.w), int(r.uniform(0.015, 0.07) * S.h)
            bx, by = r.integers(0, S.w - bw), r.integers(0, S.h - bh)
            sx = int(clamp(bx + r.normal(0, S.w * 0.14), 0, S.w - bw))
            out[by:by + bh, bx:bx + bw] = img[by:by + bh, sx:sx + bw][..., [1, 2, 0]] * 1.15
    return np.clip(out, 0, 1)


@fx("frame-tear", "film")
def frame_tear(S, img, c):
    """The print is ripped across and the halves do not line up: torn paper edge, red under it."""
    st = c.st
    step = c.t // int(c.P.get("hold", 3))
    r = np.random.default_rng(S.seed * 7 + step)
    out = img
    x = np.arange(S.w, dtype=np.float32)
    tears = []
    head = None
    if S._m is not None and (S.mask_conf or 0) > 0.3:
        bx0, by0, bx1, by1 = S.box(c.t)
        head = ((bx0 + bx1) / 2, by0 - S.h * 0.05, by0 + min((by1 - by0) * 0.42, S.h * 0.5) + S.h * 0.05)
    for _ in range(2 if c.k > 0.55 else 1):
        # Rip anywhere but across the face: the line has to pass over the head or under the chin.
        for _try in range(12):
            y0 = r.uniform(0.1, 0.92) * S.h
            sl = r.choice([-1, 1]) * r.uniform(0.05, 0.36)
            if head is None or not head[1] < y0 + (head[0] - S.w / 2) * sl < head[2]:
                break
        jag = (noise(S.w, 8, 7, r.random(), r.random(), "fine")[3] - 0.5) * S.h * 0.05 + (noise(S.w, 8, 2, r.random(), 0)[3] - 0.5) * S.h * 0.1
        tears.append((y0 + (x - S.w / 2) * sl + jag, r.choice([-1, 1]) * r.uniform(0.05, 0.13) * S.w, r.uniform(0.7, 1.2)))
    _, y = grid(S.w, S.h)
    red = np.array(colour_of(c.P, (0.12, 0.05, 0.86)), np.float32)
    for line, off, w in tears:
        d = y - line[None]
        low = (d > 0).astype(np.float32)
        moved = cv2.warpAffine(out, np.float32([[1, 0, off * c.k], [0, 1, abs(off) * 0.18 * c.k]]), (S.w, S.h), borderMode=cv2.BORDER_REFLECT_101)
        out = over(out, moved, low)
        gap = S.h * 0.010 * w * (0.4 + c.k)
        fib = noise(S.w, S.h, 13, step * 0.37, 0, "fine")
        paper = ss(gap * 2.1, gap * 1.2, np.abs(d - gap * 0.6) + (fib - 0.5) * gap * 1.6)
        out = over(out, (0.86 + 0.14 * fib)[..., None] * np.float32([0.93, 0.95, 0.97]), paper * min(1, c.k * 1.3))
        out = over(out, red * (0.7 + 0.5 * fib)[..., None], ss(gap * 0.45, gap * 0.2, np.abs(d + gap * 0.4)) * min(1, c.k * 1.3) * 0.8)
        out = out * (1 - 0.4 * np.exp(-((d - gap * 3) / (gap * 2)) ** 2) * (d > gap) * c.k)[..., None]
    return np.clip(out, 0, 1)


@fx("distressed-print", "film")
def distressed(S, img, c):
    """High-contrast photocopy: crushed blacks, toner speckle, one hard colour on the flashes."""
    r = np.random.default_rng(S.seed + c.t // 3)
    g = luma(img)
    k = min(1, c.k)
    hard = ss(0.12, 0.72, g + (noise(S.w, S.h, 7, r.random(), r.random(), "fine") - 0.5) * 0.35)
    red = np.array(colour_of(c.P, (0.10, 0.06, 0.85)), np.float32)
    beat = max(0.0, 1 - ((c.u * c.P.get("hz", 1.6)) % 1.0) * 3.2)
    print_ = hard[..., None] * (np.float32([0.92, 0.95, 0.97]) * (1 - beat) + (red * 0.9 + 0.1) * beat)
    out = img * (1 - 0.8 * k) + print_ * 0.8 * k
    spots = ss(0.74, 0.8, noise(S.w, S.h, 5, r.random(), r.random(), "fine"))
    lines = np.zeros((S.h, S.w), np.uint8)
    for _ in range(3):
        a = r.integers(0, S.w)
        cv2.line(lines, (int(a), 0), (int(a + r.normal(0, 14)), S.h), 200, 1, cv2.LINE_AA)
    return np.clip(out * (1 - 0.5 * spots * k)[..., None] + flt(lines)[..., None] * 0.35 * k, 0, 1)


@fx("film-burn", "film")
def film_burn(S, img, c):
    """Light leaks in at the gate: it blooms from an edge, eats to white, and drains away."""
    w, h = S.w // 4, S.h // 4
    x, y = grid(w, h)
    nx = x / w
    side = c.P.get("side", 1)
    edge = nx if side > 0 else 1 - nx
    n = noise(w, h, 1.1, c.u * 0.16, c.u * 0.07, "soft") * 0.75 + noise(w, h, 2.6, -c.u * 0.22, 0.4) * 0.35
    reach = 0.02 + 0.36 * c.k + 0.09 * math.sin(c.u * 5.1)
    a = ss(0.0, 0.75, reach - (1 - edge) * 0.95 + (n - 0.55) * 0.95)
    b = ss(0.1, 0.6, 0.55 * c.k - np.abs(y / h - 0.5 - 0.35 * math.sin(c.u * 0.8)) + (n - 0.6) * 0.7) * 0.4
    a = np.clip(a + b, 0, 1)
    lay = np.stack([ss(0.62, 1.05, a) * 0.8, ss(0.28, 0.95, a) * 0.85, ss(0.0, 0.6, a)], -1)
    lay = up(cv2.GaussianBlur(lay.astype(np.float32), (0, 0), 3), S.w, S.h)
    # Light on film burns the highlights first; the blacks of the picture hold on longest.
    lay = lay * (0.45 + 0.75 * np.clip(blur(luma(img), S.w / 60) * 1.6, 0, 1))[..., None]
    return emit(img, lay * min(1, c.k), 0.25, 0.3)


@fx("afterglow-film", "film")
def afterglow(S, img, c):
    """The finish of a projected print: halation round the lights, warm lifted blacks, gate weave, dust, grain."""
    r = np.random.default_rng(S.seed * 3 + c.t)
    k = min(1, c.k)
    out = zoom(img, 1.008, tx=math.sin(c.u * 3.1) * S.w * 0.0009 * k, ty=math.sin(c.u * 4.7) * S.w * 0.0011 * k)
    hot = np.clip(luma(out) - 0.55, 0, 1) * 2.2
    out = screen(out, blur(hot, S.w / 95)[..., None] * np.float32([0.10, 0.32, 1.0]) * 0.75 * k)
    out = out * (1 - 0.07 * k) + np.float32([0.045, 0.05, 0.07]) * k
    out = out * (1 - k) + np.clip(out, 0, 1) ** np.float32([1.12, 1.0, 0.9]) * k
    out = out * np.float32([1 - 0.1 * k, 1, 1 + 0.05 * k])
    gr = cv2.resize(r.standard_normal((S.h // 2, S.w // 2)).astype(np.float32), (S.w, S.h), interpolation=cv2.INTER_LINEAR)
    out = out + (gr * 0.042 * k * (1 - 0.5 * luma(out)))[..., None]
    marks = np.zeros((S.h, S.w), np.uint8)
    if r.random() < 0.4:
        for _ in range(r.integers(1, 4)):
            p = np.array([r.integers(0, S.w), r.integers(0, S.h)], np.float32)
            pts = [p]
            for _ in range(5):
                pts.append(pts[-1] + r.normal(0, S.w * 0.006, 2))
            cv2.polylines(marks, [np.array(pts, np.int32)], False, 190, 1, cv2.LINE_AA)
    return np.clip(out + flt(marks)[..., None] * 0.6 * k, 0, 1)
