# ---------------------------------------------------------------------------
# Transitions made from BOTH shots. Each takes the last frames of the outgoing
# shot and the first frames of the incoming one, and the join is hidden by the
# move itself: the same whip carries both, the wave that bends one is the wave
# the other surfaces from.
#
# fn(A, B, p, i, ctx) -> frame.  p runs 0..1 across the transition; A and B are
# the two pictures at that moment (float). ctx keeps masks, seed and state.
# ---------------------------------------------------------------------------
import math

import cv2
import numpy as np

from core import (blur, clamp, ease_out, emit, grid, luma, noise, over, radial_blur, screen, shift_channels, smear, smooth, ss, warp, zoom, zoom_mask)
from effects import shards, voronoi_pieces
from graphics import rip

TR = {}


def tr(id, sec):
    def reg(fn):
        TR[id] = dict(id=id, fn=fn, sec=sec)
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
