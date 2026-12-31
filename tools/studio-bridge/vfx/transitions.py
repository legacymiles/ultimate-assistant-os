# ---------------------------------------------------------------------------
# Transitions made from BOTH shots. Each takes the last frames of the outgoing
# shot and the first frames of the incoming one, and the join is hidden by the
# move itself: the same whip carries both, the wave that bends one is the wave
# the other surfaces from.
#
# fn(A, B, p, i, ctx) -> frame.  p runs 0..1 across the transition; A and B are
# the two pictures at that moment (float). ctx keeps masks, seed and state.
# ---------------------------------------------------------------------------
import inspect
import math

import cv2
import numpy as np

from core import (blur, clamp, curl, ease_out, emit, grid, luma, noise, over, radial_blur, saturate, screen, shift_channels, smear, smooth, ss, up, warp, zoom, zoom_mask)
from effects import shards, voronoi_pieces
from graphics import rip

TR = {}


def tr(id, sec):
    def reg(fn):
        # The cut-outs cost time, so a transition gets them only when its own code asks for one.
        TR[id] = dict(id=id, fn=fn, sec=sec, masks='"ma"' in inspect.getsource(fn) or '"mb"' in inspect.getsource(fn))
        return fn
    return reg


def room(c, key, i, W):
    """
    Where a melt or a wave may bend the picture: everywhere but the performer.
    The surroundings pour; a person's face and body are never pulled out of shape.
    """
    m = c.get(key)
    if m is None:
        return 1.0
    m = m[min(i, len(m) - 1)]
    k = int(W * 0.02) | 1
    return 1 - np.clip(blur(cv2.dilate(m, np.ones((k, k), np.uint8)), W / 90) * 1.25, 0, 1)


@tr("whip-zoom", 0.42)
def whip_zoom(A, B, p, i, c):
    """One continuous push: out of the first shot, through the smear, into the second, still moving."""
    v = math.sin(math.pi * p) ** 1.4
    if p < 0.5:
        q = p * 2
        im = zoom(A, 1 + 1.9 * q ** 3, *c["ca"], rot=5 * q ** 3)
    else:
        q = 1 - (p - 0.5) * 2
        im = zoom(B, 1 + 0.55 * q ** 2.4, *c["cb"], rot=-5 * q ** 3)
    im = radial_blur(im, 0.34 * v, *(c["ca"] if p < 0.5 else c["cb"]), 11)
    im = shift_channels(im, c["w"] * 0.007 * v)
    mix = ss(0.40, 0.60, np.float32(p))
    if 0.40 < p < 0.60:
        o = radial_blur(zoom(B if p < 0.5 else A, 1.5 if p < 0.5 else 2.7, *c["cb"]), 0.34, *c["cb"], 9)
        im = im * (1 - (mix if p < 0.5 else 1 - mix)) + o * (mix if p < 0.5 else 1 - mix)
    return np.clip(im * (1 + 0.5 * v ** 4), 0, 1)


def way(c):
    """
    The one way both cameras are going, from their own tracks: (x, y, push) as shares of the frame a second,
    as the PICTURE moves. None when they are still or disagree.
    """
    a, b = c.get("ga"), c.get("gb")
    if a is None or b is None:
        return None
    la, lb = float(np.linalg.norm(a)), float(np.linalg.norm(b))
    if min(la, lb) < 0.05 or float(a @ b) / (la * lb) < 0.6:
        return None
    v = a / la + b / lb
    return v / float(np.linalg.norm(v))


@tr("match-move", 0.36)
def match_move(A, B, p, i, c):
    """The outgoing camera speeds up along its own path and the incoming one is already travelling the same way: the cut is inside the movement."""
    if "way" not in c:
        c["way"] = way(c)
    v = c["way"]
    if v is None:  # the shots do not share a move, so it is a plain soft cut and nothing is pretended
        k = float(ss(0.42, 0.58, np.float32(p)))
        return A * (1 - k) + B * k
    H, W = A.shape[:2]
    out = 1.0 * ss(0.0, 1.0, np.float32(p)) ** 2.2     # how far the first shot has run
    into = 1.0 * (1 - ss(0.0, 1.0, np.float32(p))) ** 2.2  # how far the second still has to come

    def at(im, s):
        z = 1 + (0.55 * abs(v[2]) * abs(s))
        M = np.float32([[z, 0, (1 - z) * W / 2 + v[0] * s * W * 0.55], [0, z, (1 - z) * H / 2 + v[1] * s * H * 0.55]])
        return cv2.warpAffine(im, M, (W, H), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT_101)

    k = float(ss(0.45, 0.55, np.float32(p)))
    n, speed = 25, math.sin(math.pi * p) ** 2 * 0.20  # a shutter's worth of travel, longest in the middle
    acc = np.zeros_like(A)
    for j in range(n):
        d = (j / (n - 1) - 0.5) * speed
        acc += (at(A, out + d) * (1 - k) if k < 1 else 0) + (at(B, -into + d) * k if k > 0 else 0)
    return np.clip(acc / n, 0, 1)


@tr("time-rip", 0.5)
def time_rip(A, B, p, i, c):
    """Slices of the two shots trade places in time: strips hold, slip and catch up until the new shot has won."""
    r = np.random.default_rng(c["seed"] + i // 2)
    out = A.copy()
    H, W = A.shape[:2]
    y = 0
    k = 0
    while y < H:
        L = int(r.uniform(0.02, 0.13) * H) + 2
        r2 = np.random.default_rng(c["seed"] * 3 + k)
        win = p > r2.uniform(0.12, 0.88)
        src = c["bs"] if win else c["as"]
        j = int(clamp(i + r.integers(-5, 6), 0, len(src) - 1))
        dx = int(r.normal(0, W * 0.05) * math.sin(math.pi * p))
        out[y:y + L] = np.roll(src[j][y:y + L].astype(np.float32) / 255, dx, 1)
        y, k = y + L, k + 1
    return shift_channels(out, W * 0.008 * math.sin(math.pi * p))


@tr("liquid-bridge", 0.9)
def liquid_bridge(A, B, p, i, c):
    """A slow swell of water crosses the frame: the old shot bends into it and the new one surfaces out of it."""
    H, W = A.shape[:2]
    x, y = grid(W, H)
    n = noise(W, H, 1.6, p * 0.10, p * 0.16, "soft")
    n2 = noise(W, H, 3.6, -p * 0.12, p * 0.1, "soft")
    f = (x / W) * 0.72 + (y / H) * 0.28 + (n - 0.5) * 0.30
    d = f - (-0.35 + 1.7 * smooth(p))
    crest = np.exp(-((d / 0.2) ** 2))
    Hh = blur(n * 0.7 + n2 * 0.5, W / 220) + crest * 0.35
    gx, gy = cv2.Sobel(Hh, cv2.CV_32F, 1, 0, ksize=5), cv2.Sobel(Hh, cv2.CV_32F, 0, 1, ksize=5)
    amp = W * 0.20 * (W / 1280) * (0.14 * math.sin(math.pi * p) + crest)
    ra, rb = room(c, "ma", i, W), room(c, "mb", i, W)
    a, b = warp(A, gx * amp * ra, gy * amp * ra), warp(B, -gx * amp * rb, -gy * amp * rb)
    out = over(a, b, ss(0.09, -0.09, d))
    spec = ss(0.45, 1.0, (gx - gy) * 9 * (W / 1280)) * crest * 0.6
    lit = blur(out, W / 60)
    return np.clip(out * (1 + 0.22 * crest[..., None]) + spec[..., None] * (lit * 0.6 + 0.3), 0, 1)


@tr("warp-tunnel", 0.7)
def warp_tunnel(A, B, p, i, c):
    """The outgoing shot is pulled round into a tunnel, the camera goes down it, and the new shot is the way out."""
    H, W = A.shape[:2]
    x, y = grid(W, H)
    u, v = (x - W / 2) / W, (y - H / 2) / W
    r = np.sqrt(u * u + v * v) + 1e-4
    a = np.arctan2(v, u)
    k = smooth(p * 1.7)
    tw = a + (1.8 * k * (1 - np.clip(r * 1.6, 0, 1)) ** 2) + p * 1.2 * k
    depth = 0.16 / r + p * 1.7
    tx = (np.abs(((tw / math.pi) % 2) - 1)) * W
    ty = (np.abs((depth % 2) - 1)) * H
    q = r * (1 - 0.72 * k)
    fx_, fy_ = (0.5 + np.cos(tw) * q) * W, H / 2 + np.sin(tw) * q * W
    flat = cv2.remap(A, fx_.astype(np.float32), fy_.astype(np.float32), cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT_101)
    tun = cv2.remap(A, tx.astype(np.float32), ty.astype(np.float32), cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT_101)
    tun = tun * np.clip(r * 3.6, 0.0, 1.2)[..., None]
    m = smooth((p - 0.1) / 0.35)
    out = flat * (1 - m) + tun * m
    rad = 0.75 * ease_out((p - 0.38) / 0.62, 1.6) ** 2.4 if p > 0.38 else 0
    if rad > 0:
        n = (noise(W, H, 4, p, 0) - 0.5) * 0.10 * (1 - p)
        s = clamp(rad / 0.62, 0.05, 1)
        bb = zoom(B, max(0.35, 0.35 + 0.65 * s) if s < 1 else 1.0)
        ins = ss(0.012, -0.012, r + n - rad)
        out = over(out, bb, ins)
        rim = np.exp(-(np.abs(r + n - rad) / 0.012))
        out = emit(out, rim[..., None] * np.float32([1.0, 0.8, 0.55]) * 0.8 * (1 - p), 1.0)
    return np.clip(radial_blur(out, 0.10 * math.sin(math.pi * p), 0.5, 0.5, 5), 0, 1)


@tr("shatter-through", 0.75)
def shatter(A, B, p, i, c):
    """The last frame breaks like a window and the next shot was behind the glass all along."""
    H, W = A.shape[:2]
    if "still" not in c:
        c["still"] = A.copy()
        c["hit"] = (c["ca"][0] * W, c["ca"][1] * H)
        c["pc"] = voronoi_pieces(np.random.default_rng(c["seed"]), W, H, 78, *c["hit"])
    u = p * c["sec"]
    if p < 0.12:
        return shards(W, H, c["still"], c["still"], *c["pc"], c["hit"], 0.01 + p * 0.08, 1, 0)
    return shards(W, H, c["still"], zoom(B, 1 + 0.12 * (1 - p) ** 2, *c["cb"]), *c["pc"], c["hit"], 0.03 + (u - 0.12 * c["sec"]) * 0.85, 1.1)


@tr("particle-reveal", 0.8)
def particle(A, B, p, i, c):
    """The outgoing shot comes apart into grains of itself that blow away and uncover the next."""
    H, W = A.shape[:2]
    s = max(4, W // 150)
    gw, gh = W // s + 1, H // s + 1
    if "g" not in c:
        r = np.random.default_rng(c["seed"])
        gx, gy = np.meshgrid(np.arange(gw), np.arange(gh))
        n = noise(gw, gh, 1.4, 0.3, 0.1)
        c["g"] = (gx, gy, (gx / gw) * 0.55 + n * 0.45, r.normal(0, 1, (gh, gw, 2)), r.random((gh, gw)))
    gx, gy, when, rnd, dep = c["g"]
    age = p * 1.5 - when * 1.05
    gone = cv2.resize((age > 0).astype(np.float32), (gw * s, gh * s), interpolation=cv2.INTER_NEAREST)[:H, :W]
    out = over(A, B, gone)
    lit = blur(np.clip(gone - blur(gone, s * 2), 0, 1), s) * 1.2
    out = np.clip(out * (1 + lit[..., None]), 0, 1)
    fly = np.argwhere((age > 0) & (age < 0.62) & (dep > 0.28))
    lay = np.zeros((H, W, 4), np.uint8)
    for j, k in fly:
        a = age[j, k]
        q = ease_out(a / 0.62, 1.4) * 0.62
        X = k * s + (W * (0.55 + 0.6 * dep[j, k])) * q + rnd[j, k, 0] * W * 0.05 * a
        Y = j * s + math.sin(a * 9 + dep[j, k] * 6) * H * 0.05 * a + rnd[j, k, 1] * H * 0.13 * a - H * 0.10 * a
        col = A[min(H - 1, j * s + s // 2), min(W - 1, k * s + s // 2)]
        z = s * (0.62 + dep[j, k] * (0.6 + 2.0 * a)) * (1 - a / 0.66)
        cv2.circle(lay, (int(X * 8), int(Y * 8)), max(4, int(z * 5)), tuple(float(v) for v in np.clip(col * 1.35 + 0.06, 0, 1) * 255) + (255,), -1, cv2.LINE_AA, 3)
    l = lay.astype(np.float32) / 255
    return over(out, l[..., :3] / np.maximum(l[..., 3:], 1e-3), l[..., 3])


@tr("reality-rip", 0.8)
def reality(A, B, p, i, c):
    """The picture is torn down the middle and pulled apart on the next one."""
    H, W = A.shape[:2]
    op = 0.05 * smooth(p / 0.18) + 1.25 * smooth((p - 0.1) / 0.9) ** 1.5
    out = rip(A, zoom(B, 1.14 - 0.14 * smooth(p), *c["cb"]), op, W, H, c["ca"][0] * W * 0.5 + W * 0.25, c["seed"] % 50)
    return over(out, B, np.full((H, W), smooth((p - 0.9) / 0.1), np.float32))


@tr("melt-morph", 1.0)
def melt(A, B, p, i, c):
    """
    Shape to shape: optical flow finds where the parts of one picture could be in
    the other, both are poured along it, and the colours meet half way.
    """
    H, W = A.shape[:2]
    if "fl" not in c:
        k = 256
        h = int(k * H / W)
        g = [cv2.GaussianBlur(cv2.cvtColor(cv2.resize((q * 255).astype(np.uint8), (k, h), interpolation=cv2.INTER_AREA), cv2.COLOR_BGR2GRAY), (0, 0), 3) for q in (c["as"][-1] / 255.0, c["bs"][0] / 255.0)]
        dis = cv2.DISOpticalFlow_create(cv2.DISOPTICAL_FLOW_PRESET_MEDIUM)
        sc = W / k
        def f(a, b):
            q = cv2.GaussianBlur(dis.calc(a, b, None), (0, 0), 5)
            return cv2.resize(q, (W, H)) * sc
        c["fl"] = (f(g[0], g[1]), f(g[1], g[0]))
        c["n"] = noise(W, H, 2.4, 0, 0)
    ab, ba = c["fl"]
    e = smooth(p)
    drip = np.clip(c["n"] * 2 - 0.7, 0, 1) * H * 0.16 * math.sin(math.pi * p)
    wob = (noise(W, H, 1.7, p * 0.2, 0, "soft") - 0.5) * W * 0.16 * math.sin(math.pi * p)
    ra, rb = room(c, "ma", i, W), room(c, "mb", i, W)
    a = warp(A, (-ab[..., 0] * e + wob) * ra, (-ab[..., 1] * e - drip) * ra)
    b = warp(B, (-ba[..., 0] * (1 - e) - wob * 0.8) * rb, (-ba[..., 1] * (1 - e) - drip * 0.5) * rb)
    m = ss(0, 0.34, e * 1.34 - (1 - c["n"] * 0.75 - luma(A) * 0.25) * 1.0)
    return over(a, b, blur(m, W / 90))


@tr("prism-shift", 0.6)
def prism(A, B, p, i, c):
    """The two shots pass through each other as red, green and blue, and lock back into white light."""
    H, W = A.shape[:2]
    s = math.sin(math.pi * p)
    out = np.empty_like(A)
    for ch, lag in ((2, -0.16), (1, 0.0), (0, 0.16)):
        q = smooth((p + lag * s - 0.22) / 0.56)
        d = (ch - 1) * W * 0.07 * s
        a = zoom(A[..., ch], 1 + 0.18 * p, *c["ca"], tx=-d - W * 0.05 * q)
        b = zoom(B[..., ch], 1 + 0.18 * (1 - p), *c["cb"], tx=d + W * 0.05 * (1 - q))
        out[..., ch] = a * (1 - q) + b * q
    x, y = grid(W, H)
    w = (x * 0.9 + y * 0.45) / W
    b = (w - (-0.2 + 1.7 * p)) / 0.13
    band = np.stack([np.exp(-((b - 0.7) ** 2) * 2.2), np.exp(-(b ** 2) * 2.2), np.exp(-((b + 0.7) ** 2) * 2.2)], -1)
    return np.clip(screen(out, band * 0.55 * s * (0.3 + out)), 0, 1)


@tr("light-burn", 0.8)
def burn(A, B, p, i, c):
    """Film burning through at the gate: orange eats across the frame and the next shot is already there under it."""
    H, W = A.shape[:2]
    x, y = grid(W, H)
    n = noise(W, H, 1.5, p * 0.2, p * 0.1, "soft") * 0.6 + noise(W, H, 3.4, 0, p * 0.3) * 0.4
    s = math.sin(math.pi * p) ** 0.8
    a = ss(0.0, 0.8, s * 1.12 - (1 - (0.5 * x / W + 0.5 * n)) * 0.95)
    base = A * (1 - ss(0.42, 0.62, np.float32(p))) + B * ss(0.42, 0.62, np.float32(p))
    lay = np.stack([ss(0.8, 1.1, a) * 0.5, ss(0.35, 1.05, a) * 0.72, ss(0, 0.6, a) * 0.92], -1)
    return emit(base * (1 - 0.35 * a[..., None]), lay, 0.3, 0.3)


@tr("cutout-reveal", 0.7)
def cutout(A, B, p, i, c):
    """The next shot is already playing inside the performer; the silhouette grows until it is the whole frame."""
    H, W = A.shape[:2]
    m = c.get("ma")
    cx, cy = c["ca"]
    e = smooth(p)
    s = 1 + 13 * e ** 3.2
    if m is None:
        x, y = grid(W, H)
        r = np.sqrt((x - cx * W) ** 2 + (y - cy * H) ** 2)
        mm = ss(4, -4, r - W * 1.2 * e ** 1.6)
    else:
        mm = zoom_mask(m[min(i, len(m) - 1)], s, cx, cy)
        mm = mm * ss(0, 0.12, np.float32(p) + 0.12)
        mm = np.maximum(mm, ss(0.86, 1.0, np.float32(p)))
    k = smooth(p / 0.22)
    edge = np.clip(cv2.dilate(mm, np.ones((5, 5), np.uint8)) - mm, 0, 1)
    out = over(zoom(A, 1 + 0.12 * e, cx, cy), zoom(B, 1.25 - 0.25 * e, *c["cb"]), mm * k)
    return emit(out, (edge * (1 - p) * k)[..., None] * np.float32([1, 0.9, 0.8]), 0.7)


def lit_figure(im, m, k, W):
    """A person as a solid white shape with a wide soft glow. Only the body is lit; the rest of the picture is left alone."""
    core = np.clip((m - 0.35) / 0.3, 0, 1)
    big = float(core[::6, ::6].mean())
    if big > 0.24:
        # Two people in close-up are most of the frame: filled white that is a blank screen, not a figure. They get the
        # light behind them instead, a hot edge with the picture still inside it.
        edge = np.clip(blur(core, W / 260) - blur(core, W / 50), 0, 1) * 2.1
        rim = np.clip(edge + blur(edge, W / 40) * 0.9, 0, 1)
        return screen(im * (1 + 0.35 * k * core)[..., None], (rim * k)[..., None] * np.float32([1.0, 0.985, 0.97]))
    halo = np.clip(blur(core, W / 150) * 0.85 + blur(core, W / 45) * 0.55 + blur(core, W / 14) * 0.22, 0, 1)
    out = screen(im, (halo * k)[..., None] * np.float32([1.0, 0.985, 0.97]))
    return over(out, np.ones_like(im), core * k)


def figure(c, key, i):
    m = c.get(key)
    return None if m is None else m[min(max(i, 0), len(m) - 1)]


@tr("flash-silhouette", 0.3)
def silhouette(A, B, p, i, c):
    """The person of the NEXT shot lands on this one as a solid white shape, the world changes behind them, and the light goes out."""
    W = A.shape[1]
    im = A if p < 0.5 else B
    m = figure(c, "mb", i)
    if m is None:
        m = figure(c, "ma", i)
    if m is None:  # nobody to light: a clean cut, never a white frame
        return im
    return lit_figure(im, m, 1.0 if p < 0.72 else 1 - (p - 0.72) / 0.28 * 0.75, W)


def panes(c, W, H):
    """
    The pieces of the collage: a loose grid with uneven columns, some panes joined into wide ones, each with the
    moment it arrives. They work in from the edges, so the middle (where people are) is the last thing to change.
    """
    if "panes" in c:
        return c["panes"]
    r = np.random.default_rng(c["seed"] * 7 + 3)
    ys = [0, int(H * r.uniform(0.30, 0.37)), int(H * r.uniform(0.62, 0.70)), H]
    out = []
    for a, b in zip(ys, ys[1:]):
        n = int(r.integers(3, 5))
        w = r.uniform(0.6, 1.6, n)
        xs = [0, *(np.cumsum(w / w.sum()) * W).astype(int)[:-1].tolist(), W]
        for u, v in zip(xs, xs[1:]):
            mid = math.hypot(((u + v) / 2 / W - 0.5) * 1.3, (a + b) / 2 / H - 0.5)
            out.append([u, a, v, b, -mid + r.uniform(-0.22, 0.22)])
    out.sort(key=lambda q: q[4])
    for k, q in enumerate(out):
        q[4] = 0.14 + 0.72 * (k / (len(out) - 1)) ** 0.9
    c["panes"] = out
    return out


@tr("collage-glitch", 0.75)
def collage_glitch(A, B, p, i, c):
    """
    The next shot arrives in pieces. Small windows of it blink over this one, panes of it lock into place every
    other frame, its person stands in the gap as white light, and the last pieces of the old shot are knocked out.
    Every pane is a hole onto the moving shot behind it, so the pieces line up by themselves when the last one lands.
    """
    H, W = A.shape[:2]
    beat = i // 2  # the pieces change on twos: that is what makes it read as cut by hand, not as a wipe
    q = min(1.0, beat * 2 / max(1, round(c["sec"] * 24) - 1))
    s = c["seed"]
    out = A.copy()
    fresh = np.zeros((H, W), np.float32)
    for k, (x0, y0, x1, y1, at) in enumerate(panes(c, W, H)):
        if q < at:
            continue
        r = np.random.default_rng(s * 13 + k)
        age = q - at
        dx = int(r.choice([-1, 1]) * W * r.uniform(0.02, 0.06)) if age < 0.05 else 0  # knocked sideways for its first two frames
        src = np.roll(B, dx, 1) if dx else B
        out[y0:y1, x0:x1] = src[y0:y1, x0:x1]
        if age < 0.05:
            fresh[y0:y1, x0:x1] = 1
    # Loose windows: a smaller crop of the next shot, on for two or four frames, before the panes take over.
    if 0.02 < q < 0.8:
        r = np.random.default_rng(s * 31 + beat // 2)
        for _ in range(2 if q < 0.55 else 1):
            w = int(W * r.uniform(0.16, 0.30))
            h = int(w * r.uniform(0.42, 0.66))
            x, y = int(r.uniform(0.02, 0.98) * (W - w)), int(r.uniform(0.04, 0.96) * (H - h))
            z = float(r.uniform(1.5, 2.3))
            src = B if q < 0.6 else A
            sw, sh = int(w * z), int(h * z)
            sx, sy = int(r.random() * max(1, W - sw)), int(r.random() * max(1, H - sh))
            crop = src[sy:sy + sh, sx:sx + sw]
            if crop.size:
                out[y:y + h, x:x + w] = cv2.resize(crop, (w, h), interpolation=cv2.INTER_AREA)
    # A pane that has just landed is still out of register: its colours are apart and two or three bands have slipped.
    if fresh.any():
        r = np.random.default_rng(s * 17 + beat)
        torn = shift_channels(out, W * 0.006)
        for _ in range(3):
            y = int(r.random() * H * 0.94)
            h = int(H * r.uniform(0.008, 0.035)) + 1
            torn[y:y + h] = np.roll(torn[y:y + h], int(r.normal(0, W * 0.035)), 1)
        out = over(out, torn, fresh)
    m = figure(c, "mb", i)
    if m is not None and 0.42 <= q < 0.72:
        out = lit_figure(out, m, 1.0 if q < 0.64 else 0.7, W)
    return np.clip(out, 0, 1)


@tr("window-cascade", 0.9)
def window_cascade(A, B, p, i, c):
    """
    Whole small pictures of the next shot slide in one after another, each a moment behind the last; the biggest
    one then opens until it is the frame.
    """
    H, W = A.shape[:2]
    if "wins" not in c:
        r = np.random.default_rng(c["seed"] * 5 + 1)
        side = int(r.integers(0, 2))
        # Clear of the performer: the side of the frame they are not standing on.
        if abs(c["ca"][0] - 0.5) > 0.06:
            side = 1 if c["ca"][0] < 0.5 else 0
        col = 0.745 if side else 0.255
        c["wins"] = [(col, 0.24, 0.27, 0.0, side), (col + (0.03 if side else -0.03), 0.52, 0.33, 0.13, side), (col - (0.05 if side else -0.05), 0.79, 0.24, 0.26, side)]
    out = zoom(A, 1 + 0.05 * smooth(p), *c["ca"])
    grow = smooth((p - 0.52) / 0.48)
    out = out * (1 - 0.30 * smooth(p / 0.3))
    order = [0, 2, 1]
    for k in order:
        cx, cy, w, at, side = c["wins"][k]
        e = ease_out(clamp((p - at) / 0.24), 4)
        if e <= 0:
            continue
        big = k == 1
        g = grow if big else 0.0
        ww = w + (1.0 - w) * g
        x = (cx + (0.5 - cx) * g + (1 - e) * (0.55 if side else -0.55)) * W
        y = (cy + (0.5 - cy) * g) * H
        bw, bh = max(2, int(round(ww * W))), max(2, int(round(ww * H)))
        x0, y0 = int(round(x - bw / 2)), int(round(y - bh / 2))
        # The small ones are closer looks at the same shot, each a few frames behind, so the three never read as one picture copied.
        src = B if big else zoom(c["bs"][max(0, i - 3 - 2 * k)].astype(np.float32) / 255, 1.5 + 0.35 * k, *c["cb"])
        pic = cv2.resize(src, (bw, bh), interpolation=cv2.INTER_AREA if bw < W else cv2.INTER_LINEAR)
        # A soft shadow under each, so they sit above the picture and are not holes in it.
        sh = np.zeros((H, W), np.float32)
        cv2.rectangle(sh, (x0, y0 + int(H * 0.012)), (x0 + bw, y0 + bh + int(H * 0.012)), 1.0, -1)
        out = out * (1 - 0.5 * blur(sh, W / 60) * (1 - g))[..., None]
        a0, b0, a1, b1 = max(0, x0), max(0, y0), min(W, x0 + bw), min(H, y0 + bh)
        if a1 > a0 and b1 > b0:
            out[b0:b1, a0:a1] = pic[b0 - y0:b1 - y0, a0 - x0:a1 - x0]
    return B if p >= 1 else np.clip(out, 0, 1)


@tr("figure-first", 1.5)
def figure_first(A, B, p, i, c):
    """
    For the quiet parts. The person of the next shot is there before their world is: they come up slowly inside this
    one while it softens and darkens, and then their own room opens out from around them.
    """
    H, W = A.shape[:2]
    m = figure(c, "mb", i)
    e = smooth(p)
    a = zoom(A, 1 + 0.05 * e, *c["ca"])
    away = smooth(p / 0.6)
    a = a + (blur(a, 0.5 + W / 90) - a) * away
    a = a * (1 - 0.38 * away)
    b = zoom(B, 1.035 - 0.035 * e, *c["cb"])
    x, y = grid(W, H)
    cx, cy = c["cb"]
    # The edge of the new world is cloud, not a circle.
    d = np.sqrt(((x / W - cx) * 1.25) ** 2 + ((y / H - cy) * 0.9) ** 2) + (noise(W, H, 1.3, p * 0.06, 0, "soft") - 0.5) * 0.5
    r = -0.62 + 2.1 * clamp((p - 0.24) / 0.76) ** 1.7
    world = ss(0.34, -0.34, d - r)
    if m is not None:
        mm = zoom_mask(m, 1.035 - 0.035 * e, *c["cb"])
        world = np.maximum(world, mm * smooth(p / 0.42))
    return over(a, b, np.clip(world, 0, 1))


# ----- moves that carry both shots ---------------------------------------------------
# These are built the way an editor builds them by hand: the same move is on both
# shots, it is fastest exactly on the cut, and it settles before the next beat.

def expo(x, k=3.2):
    """Slow, fast, slow: fastest in the middle. The curve of a hand-keyed move."""
    x = clamp(x)
    return 0.5 * (2 * x) ** k if x < 0.5 else 1 - 0.5 * (2 - 2 * x) ** k


def box(im, dx, dy):
    """Shutter blur along one axis, soft at both ends. Any length costs the same."""
    for _ in range(2):
        kx, ky = int(abs(dx) * 0.6) | 1, int(abs(dy) * 0.6) | 1
        if kx > 1 or ky > 1:
            im = cv2.blur(im, (max(1, kx), max(1, ky)), borderType=cv2.BORDER_REFLECT_101)
    return im


def shadowed(out, m, W, k=0.55, drop=0.012, spread=60):
    """The shadow a layer throws on what is behind it. `m` is the layer's own shape."""
    s = blur(m, W / spread)
    d = int(W * drop)
    s = cv2.warpAffine(s, np.float32([[1, 0, 0], [0, 1, d]]), (m.shape[1], m.shape[0]))
    return out * (1 - k * np.clip(s, 0, 1))[..., None]


def body(m, W):
    """Where the people are: (cx, cy, height) as shares of the frame, or None."""
    if m is None:
        return None
    q = cv2.resize(m, (96, 54), interpolation=cv2.INTER_AREA) > 0.5
    if q.sum() < 60:
        return None
    ys, xs = np.nonzero(q)
    x0, x1, y0 = np.percentile(xs, 4), np.percentile(xs, 96), np.percentile(ys, 2)
    return ((x0 + x1) / 2 / 96, y0 / 54, max(0.12, (x1 - x0) / 96))


@tr("whip-carry", 0.46)
def whip_carry(A, B, p, i, c):
    """One pan across both shots. It leaves this one, crosses the join at full speed and settles on the next, always the same way."""
    H, W = A.shape[:2]
    d = c.get("dir") or ((1, 0), (-1, 0), (0, 1), (0.8, 0.6), (0, -1), (-0.8, 0.6))[c["seed"] % 6]
    L = 1.35
    n = max(2, round(c["sec"] * 24))
    s = expo(p, 3.4)
    v = (expo(p + 0.5 / n, 3.4) - expo(p - 0.5 / n, 3.4)) * L * 0.62
    a = zoom(A, 1 + 0.04 * smooth(p / 0.3), tx=-d[0] * s * L * W, ty=-d[1] * s * L * H) if s < 0.98 else None
    b = zoom(B, 1.0 + 0.04 * (1 - smooth(p)), tx=d[0] * (1 - s) * L * W, ty=d[1] * (1 - s) * L * H) if s > 0.02 else None
    k = float(ss(0.38, 0.62, np.float32(s)))
    out = a if b is None else b if a is None else a * (1 - k) + b * k
    return np.clip(box(out, v * W * d[0], v * H * d[1]), 0, 1)


@tr("iris-portal", 1.0)
def iris_portal(A, B, p, i, c):
    """
    A round lens opens on something in this shot, with the next one deep inside it. It opens a little, waits, then the
    camera goes through. The rim is thick glass: it bends what is behind it and carries one crescent of light.
    """
    H, W = A.shape[:2]
    cx, cy = c.get("at") or c["ca"]
    x, y = grid(W, H)
    far = math.hypot(max(cx, 1 - cx), max(cy, 1 - cy) * H / W) * 1.08
    small = 0.135 * ease_out(p / 0.34, 3.2)
    r = small + (far + 0.12 - 0.135) * smooth((p - 0.40) / 0.60) ** 2.1
    e = smooth(p)
    a = zoom(A, 1 + 0.55 * smooth((p - 0.25) / 0.75) ** 2, cx, cy)
    # A whole small picture sits in the lens, not a hole onto a corner of it; it grows into the frame as the lens does.
    z = clamp(2 * r * W / H * 1.06, 0.5, 1.0)
    g = smooth((z - 0.5) / 0.5)
    b = zoom(B, z, *c["cb"], tx=(cx - c["cb"][0]) * W * (1 - g), ty=(cy - c["cb"][1]) * H * (1 - g))
    u, v = (x / W - cx), (y / H - cy) * H / W
    d = np.sqrt(u * u + v * v) + 1e-6
    rim = 0.018 + 0.05 * clamp(r / 0.5)
    inside = ss(1.6 / W, -1.6 / W, d - r)
    band = np.clip((d - (r - rim)) / rim, 0, 1) * inside
    # The glass: inside the rim the picture is pulled toward the edge, the way a bottle's shoulder bends a room.
    k = band ** 2 * 0.42 * r
    b = cv2.remap(b, (x - u / d * k * W).astype(np.float32), (y - v / d * k * W).astype(np.float32), cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT_101)
    b = b * (1 - 0.38 * band ** 3)[..., None]
    a = shadowed(a, ss(1.2 / W, -1.2 / W, d - r * 1.01), W, 0.6 * (1 - smooth((p - 0.6) / 0.4)), 0.010, 40)
    out = over(a, b, inside)
    ang = np.arctan2(v, u)
    crescent = np.exp(-((d - r + rim * 0.22) / (rim * 0.16)) ** 2) * np.clip(np.cos(ang + 2.25), 0, 1) ** 3
    crescent += 0.35 * np.exp(-((d - r + rim * 0.5) / (rim * 0.2)) ** 2) * np.clip(np.cos(ang - 0.9), 0, 1) ** 6
    return np.clip(screen(out, (crescent * (1 - smooth((p - 0.75) / 0.25)) * 0.75)[..., None] * np.float32([1.0, 0.97, 0.93])), 0, 1)


@tr("light-reveal", 1.6)
def light_reveal(A, B, p, i, c):
    """
    The next shot comes in through this one's own light: lamps, fire and sky first, then skin, shadows last. Slow, and never
    the same twice, because the shape of it is whatever is bright in the picture.
    """
    H, W = A.shape[:2]
    g = blur(luma(A), W / 130) * 0.75 + blur(luma(A), W / 24) * 0.25
    q = np.quantile(g[::9, ::9], np.linspace(0, 1, 33)).astype(np.float32)
    rank = np.interp(g.ravel(), q + np.arange(33) * 1e-6, np.linspace(0, 1, 33)).reshape(g.shape).astype(np.float32)
    rank = rank * 0.82 + noise(W, H, 1.4, 0.3, p * 0.05, "soft") * 0.18
    e = smooth(p)
    m = ss(-0.17, 0.17, rank - (1.18 - 1.36 * e))
    a = zoom(A, 1 + 0.05 * e, *c["ca"])
    b = zoom(B, 1.05 - 0.05 * e, *c["cb"])
    edge = np.clip(m * (1 - m) * 4, 0, 1) * math.sin(math.pi * p)
    out = over(a, b, m)
    return np.clip(out + (blur(a, W / 50) * 0.30 * edge[..., None]), 0, 1)


@tr("body-wipe", 0.72)
def body_wipe(A, B, p, i, c):
    """The people in this shot pass right in front of the lens, too close to be sharp, and the next shot is behind them when they have gone."""
    H, W = A.shape[:2]
    m = figure(c, "ma", i)
    bd = body(m, W)
    if bd is None:
        return whip_carry(A, B, p, i, c)
    d = (c.get("dir") or (1 if bd[0] < 0.5 else -1, 0))[0]
    e = expo(p, 2.2)
    n = max(2, round(c["sec"] * 24))
    v = abs(expo(p + 0.5 / n, 2.2) - expo(p - 0.5 / n, 2.2))
    s = 1 + 2.6 * e ** 0.6
    run = (1.55 + bd[2]) * W
    # At the middle of the move the people are in the middle of the frame, whatever side they began on.
    tx = d * run * e + (0.5 - bd[0]) * W * math.sin(math.pi * clamp(p)) * 0.6
    fm = zoom_mask(m, s, bd[0], bd[1] + 0.3, tx=tx)
    fg = zoom(A * m[..., None], s, bd[0], bd[1] + 0.3, tx=tx, border=cv2.BORDER_CONSTANT)
    soft = W / 90 * smooth(p / 0.35)
    fm, fg = box(blur(fm, soft), v * run * 0.6, 0), box(blur(fg, soft), v * run * 0.6, 0)
    x, _ = grid(W, H)
    front = (bd[0] + (0.5 - bd[0]) * math.sin(math.pi * clamp(p)) * 0.6) * W + d * run * e
    past = ss(-0.16 * W, 0.16 * W, (front - x) * d - W * 0.02)
    past = past * smooth(p / 0.25)
    bg = zoom(A, 1 + 0.10 * e, *c["ca"])
    if p > 0:  # the people have left their place in this shot; soften what was behind them so nobody is there twice
        hole = blur(np.clip(m * 1.4, 0, 1), W / 60) * smooth(p / 0.2)
        bg = over(bg, blur(bg, W / 22), hole)
    out = over(bg, zoom(B, 1.09 - 0.09 * smooth(p), *c["cb"]), np.maximum(past, smooth((p - 0.72) / 0.2)))
    k = 1 - smooth((p - 0.78) / 0.2)
    return np.clip(out * (1 - fm * k)[..., None] + fg * k * (1 - 0.62 * smooth(p / 0.4)), 0, 1)


@tr("fly-through", 0.9)
def fly_through(A, B, p, i, c):
    """
    The camera goes between the people and out the other side. They are their own layer, so they pass the lens faster than
    the room does, and the next shot is what was waiting behind it.
    """
    H, W = A.shape[:2]
    m = figure(c, "ma", i)
    cx, cy = c["ca"]
    e = smooth(p) ** 1.6
    q = smooth((p - 0.22) / 0.62)
    far = zoom(A, 1 + 0.9 * e, cx, cy)
    if m is not None:
        far = over(far, blur(far, W / 26), blur(zoom_mask(np.clip(m * 1.3, 0, 1), 1 + 0.9 * e, cx, cy), W / 70) * smooth(p / 0.25))
    far = radial_blur(far, 0.10 * math.sin(math.pi * p), cx, cy, 6)
    b = zoom(B, 0.72 + 0.28 * ease_out(p, 2.4), *c["cb"])
    x, y = grid(W, H)
    d = np.sqrt((x / W - cx) ** 2 + ((y / H - cy) * H / W) ** 2) + (noise(W, H, 1.6, 0, p * 0.1, "soft") - 0.5) * 0.12
    out = over(far, b, ss(0.20, -0.16, d - q ** 1.5 * 1.15 + 0.05))
    if m is not None:
        s = 1 + 3.4 * smooth(p) ** 1.7
        k = 1 - smooth((p - 0.52) / 0.36)
        if k > 0:
            soft = W / 60 * smooth((p - 0.1) / 0.6)
            fm = blur(zoom_mask(m, s, cx, cy + 0.12), soft)
            fg = blur(zoom(A * m[..., None], s, cx, cy + 0.12, border=cv2.BORDER_CONSTANT), soft)
            out = out * (1 - fm * k)[..., None] + fg * k
    return np.clip(out, 0, 1)


@tr("panel-shift", 0.8)
def panel_shift(A, B, p, i, c):
    """The frame is four uneven panels. Each slides its own way, one just behind the last, and they close into the next shot."""
    H, W = A.shape[:2]
    if "cols" not in c:
        r = np.random.default_rng(c["seed"] * 11 + 5)
        w = r.uniform(0.7, 1.4, 4)
        c["cols"] = [0, *(np.cumsum(w / w.sum()) * W).astype(int)[:-1].tolist(), W]
        c["order"] = r.permutation(4).tolist()
    n = max(2, round(c["sec"] * 24))
    out = np.empty_like(A)
    a, b = zoom(A, 1 + 0.04 * p, *c["ca"]), zoom(B, 1.04 - 0.04 * p, *c["cb"])
    for k in range(4):
        x0, x1 = c["cols"][k], c["cols"][k + 1]
        at = c["order"][k] * 0.10
        e = expo((p - at) / 0.70, 3.0)
        v = (expo((p + 0.5 / n - at) / 0.70, 3.0) - expo((p - 0.5 / n - at) / 0.70, 3.0)) * 0.6
        up_ = 1 if k % 2 else -1
        y = int(round(e * H))
        two = np.concatenate([a[:, x0:x1], b[:, x0:x1]] if up_ > 0 else [b[:, x0:x1], a[:, x0:x1]], 0)
        o = y if up_ > 0 else H - y
        out[:, x0:x1] = box(two, 0, v * H)[o:o + H]
        # A thin dark seam while it moves, gone when it lands: the panels are separate things, then one picture.
        if 0 < e < 1 and k:
            z = max(1, W // 640)
            out[:, x0:x0 + z] *= 1 - 0.7 * math.sin(math.pi * e)
    return out


@tr("frame-through", 1.2)
def frame_through(A, B, p, i, c):
    """
    A fine white frame draws itself round the people. The next shot is already inside it, further away, and the frame
    opens past the edges of the screen.
    """
    H, W = A.shape[:2]
    bd = body(figure(c, "ma", 0), W)
    cx = clamp(bd[0], 0.3, 0.7) if bd else 0.5
    cy = 0.5
    g = smooth((p - 0.48) / 0.52) ** 1.9
    w, h = 0.40 + 0.72 * g, 0.62 + 0.52 * g
    cx, cy = cx + (0.5 - cx) * g, cy
    x0, x1, y0, y1 = ((cx - w / 2) * W, (cx + w / 2) * W, (cy - h / 2) * H, (cy + h / 2) * H)
    a = zoom(A, 1 + 0.10 * smooth(p), *c["ca"])
    dim = smooth((p - 0.2) / 0.3)
    a = a * (1 - 0.42 * dim)
    a = a + (blur(a, W / 160) - a) * dim
    x, y = grid(W, H)
    inside = np.clip(np.minimum(np.minimum(x - x0, x1 - x), np.minimum(y - y0, y1 - y)) + 0.5, 0, 1)
    out = a
    k = smooth((p - 0.26) / 0.13)
    if k > 0:
        out = shadowed(a, inside, W, 0.5 * k * (1 - g), 0.012, 40)
        z = clamp(max(w, h) * 1.02, 0.5, 1.0)
        q = smooth((z - 0.6) / 0.4)
        b = zoom(B, z, *c["cb"], tx=(cx - c["cb"][0]) * W * (1 - q), ty=(cy - c["cb"][1]) * H * (1 - q))
        # It opens from a slit, the way a door does.
        slit = np.clip((k * (x1 - x0) / 2 - np.abs(x - (x0 + x1) / 2)) + 0.5, 0, 1)
        out = over(out, b, inside * slit)
    draw = smooth(p / 0.30)
    if g < 0.98:
        lay = np.zeros((H, W), np.float32)
        t = max(1, round(W / 960 * 1.6))
        path = np.array([[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]])
        seg = np.linalg.norm(np.diff(path, axis=0), axis=1)
        left = seg.sum() * draw
        for j in range(4):
            if left <= 0:
                break
            e = path[j] + (path[j + 1] - path[j]) * min(1, left / seg[j])
            cv2.line(lay, tuple(int(v * 8) for v in path[j]), tuple(int(v * 8) for v in e), 1.0, t, cv2.LINE_AA, 3)
            left -= seg[j]
        out = emit(out, lay[..., None] * np.float32([0.96, 0.98, 1.0]) * 0.92, 0.15, 0.35)
    return np.clip(out, 0, 1)


@tr("light-burst", 0.5)
def light_burst(A, B, p, i, c):
    """Only what is already bright in the shot flares, stretched sideways as it would be in the lens; the join is under it and the light dies on the next shot."""
    H, W = A.shape[:2]
    s = math.sin(math.pi * clamp(p)) ** 1.6
    k = float(ss(0.42, 0.56, np.float32(p)))
    im = A * (1 - k) + B * k
    hot = np.clip(luma(A) - 0.55, 0, 1) * (1 - k) + np.clip(luma(B) - 0.55, 0, 1) * k
    src = im * (hot * 2.2)[..., None]
    sm = cv2.resize(src, (W // 4, H // 4), interpolation=cv2.INTER_AREA)
    line = cv2.blur(cv2.blur(sm, (W // 14 | 1, 1)), (W // 9 | 1, 1))
    glow = cv2.GaussianBlur(sm, (0, 0), W / 110) + cv2.GaussianBlur(sm, (0, 0), W / 34) * 0.9
    lay = up(np.clip(line * 1.5 + glow * 0.9, 0, 1), W, H)
    lit = im * (1 + 0.55 * s)
    return np.clip(screen(lit, lay * s * 1.15), 0, 1)


@tr("split-open", 0.8)
def split_open(A, B, p, i, c):
    """The shot is cut on a slant. The two halves slide apart along the cut like a door, with a shadow under each, and the next shot is already moving behind."""
    H, W = A.shape[:2]
    r = np.random.default_rng(c["seed"] * 3 + 9)
    ang = math.radians(float(r.uniform(12, 24)) * (1 if c["seed"] % 2 else -1))
    nx, ny = math.cos(ang), math.sin(ang)
    x, y = grid(W, H)
    cx = clamp(c["ca"][0], 0.42, 0.58)
    f = (x - cx * W) * nx + (y - H / 2) * ny
    crack = 0.012 * ease_out(p / 0.14, 3)
    o = (crack + 0.86 * smooth((p - 0.16) / 0.84) ** 1.9) * W
    n = max(2, round(c["sec"] * 24))
    v = (smooth((p + 0.5 / n - 0.16) / 0.84) ** 1.9 - smooth((p - 0.5 / n - 0.16) / 0.84) ** 1.9) * 0.86 * W * 0.5
    b = zoom(B, 1.16 - 0.16 * smooth(p), *c["cb"])
    out = b
    for sgn in (-1, 1):
        # Each half is the shot moved along the normal; its edge moves with it.
        dx, dy = sgn * nx * o, sgn * ny * o
        M = np.float32([[1, 0, dx], [0, 1, dy]])
        im = cv2.warpAffine(A, M, (W, H), borderMode=cv2.BORDER_REPLICATE)
        g = ((x - dx - cx * W) * nx + (y - dy - H / 2) * ny) * sgn
        m = ss(-0.8, 0.8, g)
        if abs(v) > 2:
            im, m = box(im, v, 0), box(m, v, 0)
        out = shadowed(out, m, W, 0.55 * (1 - smooth((p - 0.7) / 0.3)), 0.004, 46)
        out = over(out, im, m)
    return np.clip(out, 0, 1)


@tr("figure-match", 0.9)
def figure_match(A, B, p, i, c):
    """
    A match cut on the people. Both cameras move so the people of the two shots stand in the same place at the same size,
    the world changes behind them first, and then they are the next shot's people without having moved.
    """
    H, W = A.shape[:2]
    if "fit" not in c:
        n = len(c["ma"]) if c.get("ma") is not None else 0
        a, b = body(figure(c, "ma", n // 2), W), body(figure(c, "mb", n // 2), W)
        c["fit"] = (a, b)
    a, b = c["fit"]
    if a is None or b is None:
        return light_reveal(A, B, p, i, c)
    e = smooth(p)
    bx, by, bw = (a[k] + (b[k] - a[k]) * e for k in range(3))

    def to(im, f, z=zoom):
        s = clamp(bw / f[2], 0.8, 1.9)
        s = max(s, 1.0)
        return z(im, s, f[0], f[1], tx=(bx - f[0]) * W * 0.9, ty=(by - f[1]) * H * 0.9)

    pa, pb = to(A, a), to(B, b)
    ma, mb = to(figure(c, "ma", i), a, zoom_mask), to(figure(c, "mb", i), b, zoom_mask)
    x, y = grid(W, H)
    d = np.abs(x / W - bx) * 0.9 + (noise(W, H, 1.5, p * 0.05, 0, "soft") - 0.5) * 0.42
    world = ss(0.20, -0.20, d - (-0.30 + 1.45 * smooth(p / 0.72)))          # opens from behind them outwards
    who = float(ss(0.50, 0.74, np.float32(p)))
    bg = over(pa, pb, world)
    fa = np.clip(ma, 0, 1) * (1 - who)
    out = over(bg, pa, fa)
    return np.clip(over(out, pb, np.clip(np.maximum(mb * who, ss(0.74, 1.0, np.float32(p)) * np.ones_like(mb)), 0, 1)), 0, 1)


# ----- the rest of an editor's vocabulary -------------------------------------------------
def flip3d(im, deg, W, H, axis="y"):
    """The picture as a flat card turned in space: real perspective, black behind it. Returns (picture, its shape)."""
    a = math.radians(deg)
    f = 1.5 * W
    pts = []
    for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
        x, y, z = sx * W / 2, sy * H / 2, 0.0
        if axis == "y":
            x, z = x * math.cos(a), x * math.sin(a)
        else:
            y, z = y * math.cos(a), y * math.sin(a)
        k = f / (f + z)
        pts.append([W / 2 + x * k, H / 2 + y * k])
    M = cv2.getPerspectiveTransform(np.float32([[0, 0], [W, 0], [W, H], [0, H]]), np.float32(pts))
    return cv2.warpPerspective(im, M, (W, H)), cv2.warpPerspective(np.ones((H, W), np.float32), M, (W, H))


@tr("roll-over", 0.6)
def roll_over(A, B, p, i, c):
    """One barrel roll shared by both shots: this one winds up into it, the next one unwinds out of it, the same way round."""
    H, W = A.shape[:2]
    d = 1 if c["seed"] % 2 else -1
    n = max(2, round(c["sec"] * 24))
    out = np.zeros_like(A)
    for j in range(7):  # the shutter is open while it turns, so the edges smear in an arc
        e = expo(p + (j / 6 - 0.5) * 0.6 / n, 3.2)
        k = float(ss(0.42, 0.58, np.float32(e)))
        z = 1 + 0.75 * math.sin(math.pi * e)
        if k < 1:
            out += zoom(A, z, 0.5, 0.5, rot=d * 95 * e) * (1 - k)
        if k > 0:
            out += zoom(B, z, 0.5, 0.5, rot=-d * 95 * (1 - e)) * k
    return np.clip(out / 7, 0, 1)


@tr("crash-zoom", 0.4)
def crash_zoom(A, B, p, i, c):
    """A hard punch into the people of this shot that lands, already stopped, on the next. All of the speed is before the cut."""
    if p < 0.62:
        q = p / 0.62
        return np.clip(radial_blur(zoom(A, 1 + 2.4 * q ** 3.2, *c["ca"]), 0.26 * q ** 2.5, *c["ca"], 10), 0, 1)
    q = (p - 0.62) / 0.38
    return np.clip(radial_blur(zoom(B, 1 + 0.16 * (1 - q) ** 3, *c["cb"]), 0.10 * (1 - q) ** 2, *c["cb"], 6), 0, 1)


def defocus(im, r):
    """Out of focus the way glass does it: a disc with bright lights opening into circles, not a soft filter."""
    r = int(r)
    if r < 1:
        return im
    k = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * r + 1, 2 * r + 1)).astype(np.float32)
    k /= k.sum()
    hot = np.clip(im, 0, 1) ** 2.4 * (1 + 3.2 * np.clip(luma(im) - 0.72, 0, 1))[..., None]
    h, w = im.shape[:2]
    if r > 7:
        q = r / 6
        kk = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (13, 13)).astype(np.float32)
        sm = cv2.filter2D(cv2.resize(hot, (int(w / q), int(h / q)), interpolation=cv2.INTER_AREA), -1, kk / kk.sum())
        hot = up(sm, w, h)
    else:
        hot = cv2.filter2D(hot, -1, k)
    return np.clip(hot, 0, 1) ** (1 / 2.4)


@tr("focus-pull", 1.3)
def focus_pull(A, B, p, i, c):
    """The lens goes all the way out, until this shot is only its lights, and comes back sharp on the next one."""
    W = A.shape[1]
    s = math.sin(math.pi * clamp(p)) ** 1.3
    k = float(ss(0.36, 0.64, np.float32(p)))
    r = W / 34 * s
    a = zoom(A, 1 + 0.06 * s, *c["ca"]) if k < 1 else None
    b = zoom(B, 1 + 0.06 * s, *c["cb"]) if k > 0 else None
    mix = a if b is None else b if a is None else a * (1 - k) + b * k
    return defocus(mix, r)


@tr("shutter-blades", 0.6)
def shutter_blades(A, B, p, i, c):
    """Six steel blades close over this shot the way a camera's iris does and open on the next. Dark for two frames, never white."""
    H, W = A.shape[:2]
    x, y = grid(W, H)
    im, o = (A, 1 - smooth(p / 0.48)) if p < 0.5 else (B, smooth((p - 0.52) / 0.48))
    cx, cy = c["ca"] if p < 0.5 else c["cb"]
    u, v = x - cx * W, y - cy * H
    R = o ** 1.25 * W * 0.86
    ap = np.full((H, W), 1e9, np.float32)
    steel = np.zeros((H, W), np.float32)
    turn = 0.9 * o
    for k in range(6):
        a = turn + k * math.pi / 3
        d = R - (u * math.cos(a) + v * math.sin(a))
        near = d < ap
        steel = np.where(near, 0.5 + 0.5 * math.cos(a - 0.8), steel).astype(np.float32)
        ap = np.minimum(ap, d)
    hole = ss(-1.0, 1.0, ap)
    lip = np.exp(-np.clip(-ap, 0, None) / (W / 110)) * (1 - hole)
    blade = (0.018 + 0.028 * steel + 0.16 * lip * steel)[..., None] * np.float32([1.05, 1.0, 0.95])
    lit = im * (1 - 0.35 * np.exp(-np.clip(ap, 0, None) / (W / 40)))[..., None]
    return np.clip(over(blade.astype(np.float32), lit.astype(np.float32), hole), 0, 1)


@tr("film-strip", 0.8)
def film_strip(A, B, p, i, c):
    """The gate slips: the film runs up through the projector, frame line and perforations and all, and catches on the next shot."""
    H, W = A.shape[:2]
    n = max(2, round(c["sec"] * 24))
    gap = int(H * 0.07)
    e = expo(p, 2.8)
    v = (expo(p + 0.5 / n, 2.8) - expo(p - 0.5 / n, 2.8)) * 3 * (H + gap) * 0.5
    y = e * 3 * (H + gap)
    out = np.empty_like(A)
    base = np.full_like(A, 0.022)
    pics = [A, A, B, B]
    for k in range(4):
        top = int(round(k * (H + gap) - y))
        a0, b0 = max(0, top), min(H, top + H)
        if b0 > a0:
            base[a0:b0] = pics[k][a0 - top:b0 - top]
    out = box(base, 0, v)
    s = math.sin(math.pi * clamp(p)) ** 0.7
    z = 1 - 0.14 * s
    x_, y_ = grid(W, H)
    small = zoom(out, z, 0.5, 0.5, border=cv2.BORDER_CONSTANT)
    m = zoom_mask(np.ones((H, W), np.float32), z, 0.5, 0.5)
    pitch = H / 5.0
    q = ((y_ + y) % pitch) / pitch
    edge = (1 - z) * W / 2
    hx = np.minimum(np.abs(x_ - edge * 0.5), np.abs(x_ - (W - edge * 0.5)))
    perf = box((ss(W * 0.010, W * 0.008, hx) * ss(0.30, 0.26, np.abs(q - 0.5))).astype(np.float32), 0, v * 0.5) if edge > W * 0.02 else 0
    strip = np.full_like(A, 0.028) + (perf * 0.75)[..., None] * np.float32([0.80, 0.92, 1.0]) if np.ndim(perf) else np.full_like(A, 0.028)
    return np.clip(over(strip.astype(np.float32), small, m), 0, 1)


@tr("mirror-turn", 0.9)
def mirror_turn(A, B, p, i, c):
    """This shot turns out to be the front of a mirror. It swings round in space, light runs over the glass, and the next shot is on the other side."""
    H, W = A.shape[:2]
    e = expo(p, 2.2)
    d = 1 if c["seed"] % 2 else -1
    deg = 180 * e
    front = deg < 90
    im, m = flip3d(A if front else B, d * (deg if front else deg - 180), W, H)
    s = math.sin(math.pi * e)
    z = 1 - 0.16 * s
    im, m = zoom(im, z, border=cv2.BORDER_CONSTANT), zoom_mask(m, z)
    back = blur(A if front else B, W / 18) * (0.52 - 0.22 * s)
    x, y = grid(W, H)
    f = (x + y * 0.5) / W - (-0.3 + 2.0 * e)
    im = screen(im * (1 - 0.35 * s), (np.exp(-(f / 0.09) ** 2) * 0.42 * s)[..., None] * np.float32([1, 0.98, 0.95]))
    return np.clip(over(shadowed(back, m, W, 0.6 * s, 0.03, 26), im.astype(np.float32), m), 0, 1)


@tr("ink-bloom", 1.5)
def ink_bloom(A, B, p, i, c):
    """Ink dropped in water: it opens from three places in soft fingers, darker at its edge, and the next shot is inside it."""
    H, W = A.shape[:2]
    if "ink" not in c:
        r = np.random.default_rng(c["seed"] + 5)
        far = 0.12 if c["ca"][0] > 0.5 else 0.88  # never a blot on somebody's face: it starts on the side they are not on
        c["ink"] = [(far, float(r.uniform(0.25, 0.6)), 0.0), (1 - far, float(r.uniform(0.05, 0.25)), 0.16), (0.5, 1.05, 0.26)]
    x, y = grid(W, H)
    dx, dy = curl(W, H, 2.2, p * 6)
    n = noise(W, H, 2.0, p * 0.05, 0) - 0.5
    fine = noise(W, H, 6.0, 0, p * 0.05) - 0.5
    f = np.full((H, W), -9.0, np.float32)
    for cx, cy, at in c["ink"]:
        q = clamp((p - at) / (1 - at))
        d = np.sqrt(((x + dx * 0.9) / W - cx) ** 2 + (((y + dy * 0.9) / H - cy) * H / W) ** 2)
        f = np.maximum(f, 1.25 * q ** 1.35 - d + n * 0.55 * (1 - q * 0.6) + fine * 0.12 - 0.06 * (1 - q))
    m = ss(0.0, 0.10, f)
    rim = np.clip(ss(-0.06, 0.02, f) - ss(0.03, 0.20, f), 0, 1) * (1 - smooth((p - 0.8) / 0.2))
    a = zoom(A, 1 + 0.05 * p, *c["ca"])
    out = over(a, zoom(B, 1.06 - 0.06 * smooth(p), *c["cb"]), m)
    return np.clip(out * (1 - 0.45 * rim)[..., None], 0, 1)


@tr("smoke-pass", 1.4)
def smoke_pass(A, B, p, i, c):
    """A bank of smoke rolls through, lit by whichever shot is behind it, thick enough for a moment to hide the join."""
    H, W = A.shape[:2]
    d = 1 if c["seed"] % 2 else -1
    x, y = grid(W, H)
    dx, dy = curl(W, H, 1.8, p * 9)
    n = warp(noise(W, H, 1.3, -d * p * 0.35, p * 0.08) * 0.65 + noise(W, H, 3.1, -d * p * 0.55, p * 0.14) * 0.35, dx * 1.2, dy * 1.2)
    f = (x / W if d > 0 else 1 - x / W) + (n - 0.5) * 0.9
    front = -0.55 + 2.1 * smooth(p)
    dens = ss(front + 0.05, front - 0.30, f) * ss(front - 1.05, front - 0.50, f)
    m = ss(front - 0.36, front - 0.62, f)
    im = over(A, B, np.maximum(m, smooth((p - 0.86) / 0.14)))
    light = blur(im, W / 14)
    s = np.clip(dens * (0.62 + 0.75 * (n - 0.3)), 0, 0.97) * (1 - smooth((p - 0.84) / 0.16))
    shade = 0.10 + 0.55 * n
    col = light * (0.55 + 0.9 * n)[..., None] + (shade * 0.16)[..., None]
    return np.clip(over(im.astype(np.float32), col.astype(np.float32), s.astype(np.float32)), 0, 1)


@tr("light-sweep", 0.8)
def light_sweep(A, B, p, i, c):
    """One bar of light travels across the room, over the people as well as the wall, and what it has passed is the next shot."""
    H, W = A.shape[:2]
    d = 1 if c["seed"] % 2 else -1
    x, y = grid(W, H)
    f = ((x if d > 0 else W - x) + (y - H / 2) * 0.32) / W - (-0.35 + 1.7 * expo(p, 1.7))
    im = over(A, B, ss(0.02, -0.04, f))
    core = np.exp(-(f / 0.018) ** 2)
    wide = np.exp(-(f / 0.13) ** 2)
    lit = im * (1 + 1.9 * wide)[..., None]
    lay = (core * 0.55 + wide * 0.10)[..., None] * np.float32([0.92, 0.97, 1.0])
    return np.clip(screen(np.clip(lit, 0, 1), lay * (0.35 + 0.65 * luma(im))[..., None] + lay * 0.35), 0, 1)


@tr("dark-rise", 1.5)
def dark_rise(A, B, p, i, c):
    """The lights go down on this shot, last on what is brightest, and come up on the next in the same order. For a breath in the song."""
    im, k = (A, 1 - smooth(p / 0.46)) if p < 0.5 else (B, smooth((p - 0.50) / 0.50))
    W = A.shape[1]
    g = blur(luma(im), W / 60)
    g = np.clip(g / (float(np.quantile(g[::8, ::8], 0.97)) + 1e-3), 0, 1)
    e = np.clip(k * 1.45 - (1 - g) * 0.45, 0, 1)
    z = zoom(im, 1 + 0.04 * (p if p < 0.5 else 1 - p), *(c["ca"] if p < 0.5 else c["cb"]))
    return np.clip(z * (e ** 0.8)[..., None], 0, 1)


@tr("datamosh", 0.75)
def datamosh(A, B, p, i, c):
    """
    A lost key frame: the next shot's MOVEMENT drives this shot's colours, block by block, until the real picture catches
    up. The motion is measured from the incoming frames, which is what makes it a mosh and not a wobble.
    """
    H, W = A.shape[:2]
    if "mosh" not in c:
        k = 240
        h = int(k * H / W)
        n = len(c["bs"])
        fr = [cv2.cvtColor(cv2.resize(c["bs"][min(j, n - 1)], (k, h), interpolation=cv2.INTER_AREA), cv2.COLOR_BGR2GRAY) for j in range(0, n, 2)]
        dis = cv2.DISOpticalFlow_create(cv2.DISOPTICAL_FLOW_PRESET_FAST)
        acc = np.zeros((h, k, 2), np.float32)
        fl = [acc.copy()]
        for a, b in zip(fr, fr[1:]):
            acc = acc + dis.calc(a, b, None)
            fl.append(acc.copy())
        r = np.random.default_rng(c["seed"])
        # Still footage has little motion to lend; carry a slow drift under it so the smear has somewhere to go.
        c["mosh"] = (fl, W / k, r.random((H * 28 // W + 1, 56)).astype(np.float32), np.float32([r.uniform(-1, 1) * 9, 12]))
    fl, sc, rnd, drift = c["mosh"]
    f = fl[min(i // 2, len(fl) - 1)] * 15.0 + drift * 7.0 * p * (0.25 + 1.5 * luma(cv2.resize(A, (240, fl[0].shape[0]))))[..., None]
    q = cv2.resize(cv2.resize(f, (40, max(2, 40 * H // W)), interpolation=cv2.INTER_AREA), (W, H), interpolation=cv2.INTER_NEAREST) * sc
    e = smooth(p)
    a = warp(A, -q[..., 0] * e, -q[..., 1] * e)
    # Blocks refresh to the true picture one after another, moving parts first.
    move = np.linalg.norm(cv2.resize(fl[-1], (40, max(2, 40 * H // W)), interpolation=cv2.INTER_AREA), axis=2)
    rk = move / (move.max() + 1e-6) * 0.45 + cv2.resize(rnd, (move.shape[1], move.shape[0]), interpolation=cv2.INTER_NEAREST) * 0.55
    on = cv2.resize((rk > 1.05 - 1.1 * smooth((p - 0.35) / 0.65)).astype(np.float32), (W, H), interpolation=cv2.INTER_NEAREST)
    return np.clip(over(a, B, on), 0, 1)


@tr("pixel-sort", 0.8)
def pixel_sort(A, B, p, i, c):
    """The bright parts of this shot run down the frame like wet paint, each column in order of its own light, and pull the next shot in behind them."""
    H, W = A.shape[:2]
    k = max(2, W // 480)
    s = math.sin(math.pi * clamp(p)) ** 1.2
    e = float(ss(0.40, 0.72, np.float32(p)))
    im = A if p < 0.5 else B
    sm = cv2.resize(im, (W // k, H // k), interpolation=cv2.INTER_AREA)
    l = luma(sm)
    th = 0.92 - 0.72 * s
    idx = np.argsort(l, axis=0)
    srt = np.take_along_axis(sm, idx[..., None], 0)
    lay = up(srt, W, H)
    n = noise(W, H, 5.0, 0.2, 0, "fine")
    col = cv2.resize(np.random.default_rng(c["seed"]).random((1, W // (k * 3))).astype(np.float32), (W, H), interpolation=cv2.INTER_NEAREST)
    m = ss(-0.04, 0.04, luma(im) * 0.55 + col * 0.45 - th + 0.02 * n) * s
    out = over(im, lay, np.clip(m, 0, 1))
    if p < 0.5:
        return np.clip(over(out, B, np.full((H, W), e, np.float32)), 0, 1)
    return np.clip(over(out, A, np.full((H, W), 1 - e, np.float32)), 0, 1)


@tr("scan-lock", 0.55)
def scan_lock(A, B, p, i, c):
    """The picture loses its hold, rolls once with the bar between frames showing, and locks on the next shot."""
    H, W = A.shape[:2]
    e = expo(p, 2.4)
    r = np.random.default_rng(c["seed"] + i)
    bar = int(H * 0.05)
    two = np.concatenate([A, np.full((bar, W, 3), 0.03, np.float32), B], 0)
    y0 = int(round(e * (H + bar)))
    out = two[y0:y0 + H].copy()
    s = math.sin(math.pi * clamp(p))
    x, y = grid(W, H)
    skew = np.sin(y / H * 5 + p * 14) * W * 0.012 * s + np.repeat(cv2.GaussianBlur(r.standard_normal((H, 1)).astype(np.float32), (1, 9), 2), W, 1) * W * 0.010 * s
    out = warp(out, skew.astype(np.float32), np.zeros((H, W), np.float32))
    out = shift_channels(out, W * 0.004 * s)
    return np.clip(out * (1 - 0.13 * s * (np.sin(y * math.pi * 2 / max(3, H / 270)) * 0.5 + 0.5))[..., None], 0, 1)


@tr("freeze-lift", 0.9)
def freeze_lift(A, B, p, i, c):
    """Everything stops. The people are lifted off the still with a clean paper edge, the still slides away under them, and they leave last."""
    H, W = A.shape[:2]
    if c.get("ma") is None:
        return split_open(A, B, p, i, c)
    a, m = c["as"][0].astype(np.float32) / 255, c["ma"][0]
    k = max(3, int(W * 0.005)) | 1
    ring = blur(cv2.dilate(m, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (k * 2 + 1, k * 2 + 1))), W / 1400)
    d = 1 if c["ca"][0] < 0.5 else -1
    lift = ease_out(p / 0.22, 3)
    go, go2 = expo((p - 0.18) / 0.62, 2.6), smooth((p - 0.46) / 0.54) ** 2
    b = zoom(B, 1.10 - 0.10 * smooth(p), *c["cb"])
    M = np.float32([[1, 0, -d * go * W * 1.05], [0, 1, 0]])
    n = max(2, round(c["sec"] * 24))
    v = (expo((p + 0.5 / n - 0.18) / 0.62, 2.6) - expo((p - 0.5 / n - 0.18) / 0.62, 2.6)) * W * 0.6
    still = saturate(a, 1 - 0.75 * lift) * (1 - 0.18 * lift)
    sm = cv2.warpAffine(np.ones((H, W), np.float32), M, (W, H))
    out = over(b, box(cv2.warpAffine(still.astype(np.float32), M, (W, H), borderMode=cv2.BORDER_REPLICATE), v, 0), box(sm, v, 0))
    s, tx = 1 + 0.05 * lift + 0.10 * go2, d * go2 * W * 1.15
    r2, m2 = zoom_mask(ring, s, *c["ca"], tx=tx), zoom_mask(m, s, *c["ca"], tx=tx)
    im = zoom(a, s, *c["ca"], tx=tx, border=cv2.BORDER_CONSTANT)
    out = shadowed(out, r2, W, 0.5 * lift, 0.012, 40)
    out = over(out, np.full_like(out, 0.96), r2 * lift)
    return np.clip(over(out.astype(np.float32), im, m2), 0, 1)


@tr("echo-hand", 0.7)
def echo_hand(A, B, p, i, c):
    """The people leave themselves behind: three of their last positions hang in the air, and the next shot arrives through the echoes, oldest first."""
    H, W = A.shape[:2]
    if c.get("ma") is None:
        return light_reveal(A, B, p, i, c)
    d = 1 if c["ca"][0] < 0.5 else -1
    e = smooth(p)
    out = over(A, B, np.full((H, W), smooth((p - 0.30) / 0.40), np.float32))
    m = figure(c, "ma", i)
    for j in (3, 2, 1, 0):
        q = clamp((p - 0.06 * j) / 0.55)
        tx = d * j * W * 0.085 * ease_out(q, 2.5)
        al = smooth(q / 0.3) * (1 - smooth((p - (0.86 - 0.13 * j)) / 0.16)) * (1.0 if j == 0 else 0.62 - 0.13 * j)
        if al <= 0:
            continue
        im = zoom(A, 1 + 0.035 * j * q, *c["ca"], tx=tx, border=cv2.BORDER_CONSTANT)
        out = over(out, im, zoom_mask(m, 1 + 0.035 * j * q, *c["ca"], tx=tx) * al)
    return np.clip(out, 0, 1)


@tr("facet-wipe", 0.7)
def facet_wipe(A, B, p, i, c):
    """The frame is cut into large flat facets, like a stone. Each turns to its other face in order from one corner, catching the light as it goes."""
    H, W = A.shape[:2]
    if "fac" not in c:
        r = np.random.default_rng(c["seed"] + 2)
        P = np.stack([r.uniform(-0.05, 1.05, 22) * W, r.uniform(-0.05, 1.05, 22) * H], 1).astype(np.float32)
        x, y = grid(W, H)
        idx = np.argmin(np.stack([(x - a) ** 2 + (y - b) ** 2 for a, b in P]), 0)
        side = 1 if c["seed"] % 2 else 0
        when = (np.abs(P[:, 0] / W - (1 - side)) * 0.8 + P[:, 1] / H * 0.35)
        when = (when - when.min()) / (when.max() - when.min() + 1e-6) * 0.62
        c["fac"] = (idx, when.astype(np.float32), P, r.uniform(-1, 1, (22, 2)).astype(np.float32))
    idx, when, P, rnd = c["fac"]
    q = np.clip((p - when) / 0.38, 0, 1)
    q = q * q * (3 - 2 * q)
    turn = np.sin(np.pi * q)
    t, on = turn[idx], (q > 0.5)[idx]
    x, y = grid(W, H)
    ox, oy = rnd[idx, 0] * t * W * 0.05, rnd[idx, 1] * t * W * 0.05
    out = np.where(on[..., None], warp(B, ox, oy), warp(A, ox, oy))
    lit = 1 + t * (0.75 * (rnd[idx, 0] * 0.6 + rnd[idx, 1] * 0.4))
    return np.clip(out * blur(lit.astype(np.float32), 0.8)[..., None], 0, 1)


@tr("particle-build", 0.9)
def particle_build(A, B, p, i, c):
    """The other way about: grains of the next shot gather out of this one and become it."""
    d = dict(c)
    d["ca"], d["cb"] = c["cb"], c["ca"]
    out = particle(B, A, 1 - p, i, d)
    c["g"] = d["g"]
    return out


@tr("reverse-snap", 0.6)
def reverse_snap(A, B, p, i, c):
    """The last half second of this shot is pulled backwards, faster and faster, and lets go into the next one moving forwards."""
    n = len(c["as"])
    if p < 0.6:
        q = p / 0.6
        top = 0.6 * (n - 1) * 0.42  # it plays on for a moment, so the turn is seen, then runs back
        j = q / 0.42 * top if q < 0.42 else (1 - ((q - 0.42) / 0.58) ** 1.8) * top
        k = max(1, int(1 + 4 * q))
        im = sum(c["as"][int(max(0, j - z))].astype(np.float32) / 255 for z in range(k)) / k
        return np.clip(radial_blur(zoom(im, 1 + 0.12 * q ** 2, *c["ca"]), 0.10 * q ** 3, *c["ca"], 6), 0, 1)
    q = (p - 0.6) / 0.4
    return np.clip(zoom(B, 1 + 0.09 * (1 - q) ** 3, *c["cb"]), 0, 1)


@tr("flare-wipe", 0.75)
def flare_wipe(A, B, p, i, c):
    """A light behind the glass swings across: a long streak and a veil that lifts the blacks, brightest at the join, and the next shot is under it."""
    H, W = A.shape[:2]
    d = 1 if c["seed"] % 2 else -1
    x, y = grid(W, H)
    e = expo(p, 1.9)
    lx, ly = (-0.18 + 1.36 * e if d > 0 else 1.18 - 1.36 * e) * W, H * (0.30 + 0.10 * math.sin(p * 3))
    side = (x - lx) / W * d
    im = over(A, B, ss(0.10, -0.16, side))
    k = math.sin(math.pi * clamp(p)) ** 0.8
    r = np.sqrt((x - lx) ** 2 + (y - ly) ** 2) / W
    streak = np.exp(-(np.abs(y - ly) / (W * 0.0035)) ** 1.2) * np.exp(-(np.abs(x - lx) / (W * 0.42)) ** 1.4)
    veil = np.exp(-r / 0.20) * 0.62 + np.exp(-((x - lx) / (W * 0.13)) ** 2) * 0.16
    core = np.exp(-(r / 0.030) ** 2)
    ghosts = np.zeros((H, W), np.float32)
    for q, s, a in ((0.55, 0.030, 0.12), (1.35, 0.055, 0.07), (1.7, 0.020, 0.13)):  # reflections between the lens elements, on the line through the middle
        gx, gy = lx + (W / 2 - lx) * q, ly + (H / 2 - ly) * q
        ghosts += a * ss(s * W, s * W * 0.86, np.sqrt((x - gx) ** 2 + (y - gy) ** 2))
    lay = (streak * 0.85)[..., None] * np.float32([1.0, 0.72, 0.42]) + veil[..., None] * np.float32([0.72, 0.86, 1.0]) + core[..., None] + ghosts[..., None] * np.float32([0.9, 0.7, 0.5])
    return np.clip(screen(np.clip(im, 0, 1), np.clip(lay * k, 0, 1)), 0, 1)


@tr("portal-close", 1.1)
def portal_close(A, B, p, i, c):
    """This shot draws down to a round window on whoever is in it, holds for a breath, and shuts; the next one was behind it all along."""
    H, W = A.shape[:2]
    cx, cy = c.get("at") or c["ca"]
    x, y = grid(W, H)
    far = math.hypot(max(cx, 1 - cx), max(cy, 1 - cy) * H / W) * 1.10
    e = smooth(p / 0.52)
    r = far * (1 - e) + 0.15 * e
    r *= 1 - smooth((p - 0.66) / 0.30) ** 1.6
    z = clamp(2 * r * W / H * 1.06, 0.56, 1.0)  # the whole small picture ends up in the window, never past its own edge
    g = 1 - smooth((z - 0.56) / 0.44)
    a = zoom(A, z, 0.5, 0.5, tx=(cx - 0.5) * W * g, ty=(cy - 0.5) * H * g)
    b = zoom(B, 1.08 - 0.08 * smooth(p), *c["cb"])
    far_k = 1 - smooth((p - 0.45) / 0.50)
    if far_k > 0.02:  # it is behind, so it starts out of focus
        b = blur(b, W / 90 * far_k)
    d = np.sqrt((x / W - cx) ** 2 + ((y / H - cy) * H / W) ** 2)
    m = ss(1.5 / W, -1.5 / W, d - r) if r > 0.004 else np.zeros((H, W), np.float32)
    out = shadowed(b, m, W, 0.6, 0.012, 34)
    ring = np.exp(-((d - r) / 0.0022) ** 2) * (0.55 if r > 0.004 else 0)
    return np.clip(over(out, a, m) + ring[..., None] * 0.5, 0, 1)


@tr("bevel-wipe", 0.6)
def bevel_wipe(A, B, p, i, c):
    """Three slanted bands cross one after another, each with an edge that has thickness and a shadow, and lay the next shot down."""
    H, W = A.shape[:2]
    d = 1 if c["seed"] % 2 else -1
    x, y = grid(W, H)
    f = ((x if d > 0 else W - x) + (H - y) * 0.45) / (W + H * 0.45)
    out = zoom(A, 1 + 0.05 * smooth(p), *c["ca"])
    for k in range(3):
        q = expo(clamp((p - 0.13 * k) / 0.70), 2.6)
        front = -0.06 + 1.12 * q
        lane = (y / H * 3).astype(np.int32) == (k if d > 0 else 2 - k)
        m = (ss(1.5 / W, -1.5 / W, f - front) * lane).astype(np.float32)
        if q <= 0:
            continue
        out = shadowed(out, m, W, 0.5 * (1 - q), 0.006, 55)
        b = zoom(B, 1.10 - 0.10 * smooth(p), *c["cb"], tx=-d * (1 - q) * W * 0.10)
        lip = np.exp(-((f - front + 0.004) / 0.0035) ** 2) * m * (1 - q)
        out = over(out, b, m) + lip[..., None] * 0.35
    return np.clip(out, 0, 1)
