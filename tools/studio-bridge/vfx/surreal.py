# ---------------------------------------------------------------------------
# Set pieces: the whole world changes, not something drawn over it.
#
# One of these IS the shot. The performer keeps their own face, clothes and
# movement; everything round them becomes another place with its own scale,
# camera, weather and light. Each is built the way a compositor would: a filmed
# plate in layers, a camera that moves through them, the performer graded into
# the plate's light, air between near and far, and something physical at the
# line where they meet (cloud, water, dust), because that line is what gives a
# fake away.
#
# Needs: "whole" = the performer is not cut off by the side of the picture,
# since anything that resizes them would show that cut. compositor.py checks it.
# ---------------------------------------------------------------------------
import math

import cv2
import numpy as np

from core import blur, clamp, ease_out, flt, grid, luma, noise, over, smooth, ss, up
from effects import fx, plate_image


def aff(img, M, w, h, border=cv2.BORDER_REFLECT_101):
    s = math.hypot(M[0][0], M[1][0])
    if s < 0.55 and img.shape[1] > 64:  # far copies are averaged down first, or their edges crawl
        img = cv2.resize(img, None, fx=0.5, fy=0.5, interpolation=cv2.INTER_AREA)
        M = np.float32(M) @ np.float32([[2, 0, 0.5], [0, 2, 0.5], [0, 0, 1]])
    return cv2.warpAffine(img, np.float32(M), (w, h), flags=cv2.INTER_LINEAR, borderMode=border)


def sim(s, ox, oy, tx, ty):
    """Scale by s, carrying the point (ox, oy) to (tx, ty)."""
    return np.float32([[s, 0, tx - ox * s], [0, s, ty - oy * s]])


def cut(S, t, soft=0.0):
    """The performer at frame t on nothing, their edge cleaned of the old room's colour."""
    im, a = flt(S.f[int(t)]), S.mask(t)
    # An edge pixel is half the old wall. It takes the colour of the person just inside it.
    inn = np.clip((a - 0.75) * 4, 0, 1)[..., None]
    k = S.w / 260
    near = blur(im * inn, k) / np.maximum(blur(inn[..., 0], k)[..., None], 0.02)
    e = np.clip((1 - a) * 1.7, 0, 1)[..., None]
    im = im * (1 - e) + np.clip(near, 0, 1) * e
    # The old room's lamp comes off them first, most of the way: a face lit orange in a blue city is a sticker.
    if not hasattr(S, "lamp"):
        # Frame by frame, because a stove flares and a street light passes: the lamp is what it is right now.
        m = np.array([f[::12, ::12].reshape(-1, 3).mean(0) for f in S.f], np.float32) + 6
        m = cv2.GaussianBlur(m, (1, 5), 0, borderType=cv2.BORDER_REPLICATE) if len(m) > 4 else m
        S.lamp = np.clip((m / m.mean(1, keepdims=True)) ** -0.72, 0.5, 1.8)
        # A kitchen bulb leaves skin glowing even with its colour gone. How far past natural they are.
        S.calm = np.ones(len(m), np.float32)
        for k_ in range(len(m)):
            f = S.f[k_][::8, ::8].astype(np.float32) / 255 * S.lamp[k_]
            on = cv2.resize(S.mask(k_), (f.shape[1], f.shape[0])) > 0.6
            if on.sum() > 40:
                S.calm[k_] = np.clip(0.40 / max(float((f.max(2) - f.min(2))[on].mean() / max(f[on].max(1).mean(), 0.05)), 1e-3), 0.45, 1.0)
        S.calm = np.convolve(np.pad(S.calm, 2, mode="edge"), np.ones(5) / 5, "valid").astype(np.float32)
    lit = luma(im)
    im = im * S.lamp[int(t)]
    im = np.clip(im * (lit / np.maximum(luma(im), 1e-3))[..., None], 0, 1)
    im = np.clip(lit[..., None] + (im - lit[..., None]) * float(S.calm[int(t)]), 0, 1)
    return im, np.clip((a - 0.12) / 0.8, 0, 1)


def world(S, st, name, over_=1.18):
    if "w" not in st:
        src = plate_image(name)
        if src is None:
            raise FileNotFoundError(f"the {name} picture is missing")
        W, H = int(S.w * over_), int(S.h * over_)
        s = max(W / src.shape[1], H / src.shape[0])
        r = cv2.resize(src, None, fx=s, fy=s, interpolation=cv2.INTER_AREA if s < 1 else cv2.INTER_CUBIC)
        y, x = (r.shape[0] - H) // 2, (r.shape[1] - W) // 2
        st["w"] = flt(np.ascontiguousarray(r[y:y + H, x:x + W]))
    return st["w"]


def view(S, w, k, fx_, fy_, dx=0.0, dy=0.0):
    """The plate through a camera that has pushed in by k on the point (fx_, fy_) of the frame."""
    s = k * S.w / w.shape[1]
    return aff(w, sim(s, w.shape[1] * fx_, w.shape[0] * fy_, S.w * (fx_ + dx), S.h * (fy_ + dy)), S.w, S.h)


def settle(fg, a, sky, key, shade=0.0, haze=0.1, cast=0.6, keep=0.55):
    """Grade a cut-out into a place: its contrast, its colour, the air in front of it and the sky wrapping its edge."""
    on = a > 0.6
    if on.sum() < 100:
        return fg
    g = luma(fg)
    mu = float(g[on].mean())
    want = keep * mu + (1 - keep) * float(np.clip(luma(key[None, None])[0, 0], 0.05, 0.8))
    hue = key / max(float(key.mean()), 1e-3)
    out = fg * (want / max(mu, 1e-3))
    # The place's colour goes on the way light does: more in the shadows than on the lit skin.
    lit = np.clip(g / 0.75, 0, 1)[..., None]
    out = out * (1 - cast + cast * (hue * (1 - 0.45 * lit) + 0.45 * lit))
    # Nothing in the place is whiter than its own light, so a white shirt may not be either.
    top = 0.42 + 0.5 * float(np.clip(luma(key[None, None])[0, 0], 0, 1))
    out = out - np.clip(out - top, 0, None) * 0.55
    out = out * (1 - shade)
    wrap = np.clip(blur(1 - a, fg.shape[1] / 70) * a * 2.0, 0, 1)[..., None]
    out = out + sky * wrap * 0.6
    return np.clip(out * (1 - haze) + sky * haze, 0, 1)


def stand(S):
    """Where the performer really is over the whole shot: steady numbers, so nothing breathes with the cut-out."""
    b = np.median(np.array([S.box(t) for t in range(0, S.n, max(1, S.n // 12))]), 0)
    return [float(v) for v in b]


def crowd(S, st):
    """Small copies of the performer at spread-out moments, for anything that needs a lot of them."""
    if "cr" not in st:
        x0, y0, x1, y1 = stand(S)
        px, py = (x1 - x0) * 0.12, (y1 - y0) * 0.05
        X0, Y0, X1, Y1 = int(max(0, x0 - px)), int(max(0, y0 - py)), int(min(S.w, x1 + px)), int(min(S.h, y1 + py))
        st["cr"] = (X0, Y0, X1, Y1)
    return st["cr"]


def fog(S, u, seed, scale=2.2, speed=0.05, up_=0.0):
    w, h = S.w // 3, S.h // 3  # cloud has no fine detail to lose
    a = noise(w, h, scale, u * speed + seed, seed * 0.7 + u * up_)
    b = noise(w, h, scale * 2.6, u * speed * 1.7 - seed, seed - u * up_ * 1.5)
    return up(np.clip(a * 0.68 + b * 0.32, 0, 1), S.w, S.h)


# --- 1. the giant ----------------------------------------------------------------
@fx("colossus", "plate", needs="mask whole", fallback="black-water")
def colossus(S, img, c):
    """The performer is a thousand feet tall and stands in a city at night, cloud at their waist, streets at their feet."""
    st, W, H = c.st, S.w, S.h
    w = world(S, st, c.P.get("plate") or "colossus-city", 1.3)
    hor = float(c.P.get("horizon", 0.662))
    go = c.u / max(c.dur, 1e-3)
    push = 1.02 + 0.1 * smooth(go)
    x, y = grid(W, H)
    Y = y / H
    sky = view(S, w, push, 0.5, hor, 0, 0.012 * go)
    city = view(S, w, push * (1 + 0.05 * go), 0.5, hor, 0, 0.012 * go + 0.012)
    bg = over(sky, city, ss(hor + 0.012, hor + 0.07, Y))
    x0, y0, x1, y1 = stand(S)
    # Tall enough that the head is in the clouds; the cut at the bottom of the filmed picture goes under the city.
    foot = 0.86
    s = min((foot - 0.07) * H / max(y1 - y0, 1), 0.98 * W / max(x1 - x0, 1), 1.35)
    s *= 1 + 0.06 * smooth(go)
    rise = (1 - ease_out(c.u / 1.15, 3)) * H * 0.62 if c.P.get("enter", "rise") == "rise" else 0
    fg, a = cut(S, c.t)
    M = sim(s, (x0 + x1) / 2, y1, W * 0.5, foot * H + rise)
    fg = aff(fg, M, W, H)
    a = aff(a, M, W, H, cv2.BORDER_CONSTANT)
    air = blur(bg, W / 26)
    key = sky[: int(hor * H)].reshape(-1, 3).mean(0) * 1.7
    fg = settle(fg, a, air, key, haze=0.13, cast=0.75, keep=0.5)
    # The city lights them from underneath, and the air thickens towards the street.
    low = ss(0.34, 0.86, Y)[..., None]
    fg = fg * (1 - 0.42 * low) + np.float32([0.10, 0.23, 0.42]) * low ** 2 * 0.34 * (0.5 + luma(fg)[..., None])
    fg = fg * (1 - 0.32 * low) + air * 0.42 * low
    # Their shadow falls on the cloud behind and dims the streets they stand in.
    sh = blur(aff(a, sim(1.0, 0, 0, W * 0.02, H * 0.02), W, H, cv2.BORDER_CONSTANT), W / 30)
    bg = bg * (1 - 0.35 * sh[..., None])
    out = over(bg, fg, a)
    # Nearer towers stand in front of the legs.
    ragged = noise(W, H, 26, 3, 9, "fine") * 0.05
    near = ss(0.752, 0.80, Y + ragged - 0.025)
    out = over(out, city * (1 - 0.25 * a[..., None] * (1 - near[..., None])), near)
    # Cloud drifts across the waist, some behind, some in front.
    f = fog(S, c.u, 4.0, 1.5, 0.035)
    band = np.exp(-(((Y - 0.735) / 0.082) ** 2))
    k = np.clip((f - 0.40) * 3.1, 0, 1) * band * 0.93
    warm = air * 1.5 + np.float32([0.045, 0.05, 0.06])
    lamp = np.float32([0.10, 0.2, 0.34]) * np.clip((Y - 0.73) / 0.12, 0, 1)[..., None] * 0.6
    out = over(out, np.clip(warm + lamp, 0, 0.75), k)
    # Thin high cloud passes in front of the head and shoulders, slower, almost not there.
    hi = np.clip((fog(S, c.u, 11.0, 1.1, 0.05) - 0.56) * 2.2, 0, 1) * np.exp(-(((Y - 0.3) / 0.16) ** 2)) * 0.34
    out = over(out, air * 1.5 + 0.02, hi)
    return over(img, out, np.float32(smooth(c.k * 3)))


# --- 2. black water --------------------------------------------------------------
@fx("black-water", "plate", needs="mask whole", fallback="gravity-hall")
def black_water(S, img, c):
    """They stand waist-deep in an endless mirror. What is above the line is answered, broken, below it."""
    st, W, H = c.st, S.w, S.h
    w = world(S, st, c.P.get("plate") or "black-water", 1.22)
    hor = float(c.P.get("horizon", 0.5))
    go = c.u / max(c.dur, 1e-3)
    line = 0.755
    # The eclipse hangs behind their head, the size of a building, and grows.
    sun = float(c.P.get("sun", 0.39))
    bg = view(S, w, (1.95 if sun else 1.02) + 0.16 * smooth(go), 0.5, sun or hor, 0, (0.31 - sun) if sun else 0.03)
    hor = 0.31 + (hor - sun) * 1.95 if sun else hor
    x, y = grid(W, H)
    x0, y0, x1, y1 = stand(S)
    s = min((line - 0.12) * H / max(y1 - y0, 1), 0.92 * W / max(x1 - x0, 1), 1.2) * (1 + 0.07 * smooth(go))
    fg, a = cut(S, c.t)
    M = sim(s, (x0 + x1) / 2, y1, W * 0.5, line * H)
    fg, a = aff(fg, M, W, H), aff(a, M, W, H, cv2.BORDER_CONSTANT)
    air = blur(bg, W / 24)
    hot = bg.reshape(-1, 3)[luma(bg).ravel() > np.quantile(luma(bg), 0.985)].mean(0)
    fg = settle(fg, a, air * 1.3, np.clip(hot * 0.55 + air.mean((0, 1)) * 0.5, 0, 1), haze=0.05, cast=0.55, keep=0.6)
    # The light is behind them, so it catches the outline: only where the sky really is bright.
    rim = np.clip(blur(1 - a, W / 150) * a * 2.4, 0, 1)[..., None]
    fg = np.clip(fg * 0.92 + rim * (air * 1.6 + hot * 0.12), 0, 1)
    above = over(bg, fg, a)
    # Everything over the line, upside down under it, through water that moves more the nearer it is.
    d = np.clip((y / H - line) / (1 - line), 0, 1)
    cx = W * 0.5
    r = np.sqrt((x - cx) ** 2 + ((y - line * H) * 4.6) ** 2) / W
    rings = np.sin(r * 74 - c.u * 7.5) * np.exp(-r * 3.0) * ss(0, 0.06, r)
    sw = (noise(W, H, 7, c.u * 0.10, c.u * 0.42, "ridge") - 0.5) + (noise(W, H, 17, -c.u * 0.13, c.u * 0.5) - 0.5) * 0.7
    amp = (0.25 + 1.5 * d)
    dx = (rings * 0.010 + sw * 0.017 * amp) * W
    dy = (rings * 0.016 + sw * 0.030 * amp) * H
    my = 2 * line * H - y
    ref = cv2.remap(above, (x + dx).astype(np.float32), np.clip(my + dy, 0, H - 1).astype(np.float32), cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT_101)
    ref = ref * (0.74 - 0.34 * d)[..., None] * np.float32([1.04, 0.98, 0.93])
    glint = np.clip(rings * 1.3 + sw * 0.5, 0, 1)[..., None] * air * 0.8
    wet = ss(line - 0.0015, line + 0.0015, y / H)
    out = over(above, np.clip(ref + glint, 0, 1), wet)
    # Mist lies on the far water, and a dark edge where cloth meets it.
    foot = np.exp(-(((y / H - line) / 0.004) ** 2)) * np.clip(blur(a, W / 160) * 1.4, 0, 1)
    out = out * (1 - 0.55 * foot[..., None])
    mist = np.clip((fog(S, c.u, 2.0, 1.4, 0.03) - 0.35) * 1.6, 0, 1) * np.exp(-(((y / H - hor - 0.05) / 0.05) ** 2)) * 0.5
    out = over(out, air * 1.7 + 0.015, mist * (1 - 0.8 * a))
    return over(img, out, np.float32(smooth(c.k * 3)))


# --- 3. the screen inside the screen ----------------------------------------------
_RECT = {}


def screen_rect(name):
    """The blank screen in a plate, as shares of the picture."""
    if name not in _RECT:
        im = plate_image(name)
        if im is None:
            raise FileNotFoundError(f"the {name} picture is missing")
        g = cv2.resize(im, (640, 360), interpolation=cv2.INTER_AREA).max(-1)
        best = None
        for th in (5, 9, 14, 20, 28):
            b = cv2.morphologyEx((g <= th).astype(np.uint8), cv2.MORPH_OPEN, np.ones((9, 9), np.uint8))
            n, _, stt, cen = cv2.connectedComponentsWithStats(b)
            for i in range(1, n):
                x, y, w, h, area = stt[i]
                if area > 640 * 360 * 0.04 and area > 0.93 * w * h and abs(cen[i][0] - 320) < 90 and w < 610:
                    if best is None or area > best[4]:
                        best = (x, y, w, h, area)
        if best is None:
            raise LookupError(f"no blank screen found in {name}")
        x, y, w, h, _ = best
        _RECT[name] = (x / 640, y / 360, w / 640, h / 360)
    return _RECT[name]


@fx("screen-world", "lens")
def screen_world(S, img, c):
    """The camera pulls back and the shot was only a screen, in a hall, which was only a screen, in a city."""
    st, W, H = c.st, S.w, S.h
    if "pl" not in st:
        names = (c.P.get("plates") or "screen-hall,screen-city,screen-desert").split(",")
        st["pl"] = []
        for n in names[: max(1, int(round(c.P.get("levels", 1 + 2 * c.I))))]:
            im = plate_image(n)
            rx, ry, rw, rh = screen_rect(n)
            k = 1.35
            s = max(W * k / im.shape[1], H * k / im.shape[0])
            r = cv2.resize(im, None, fx=s, fy=s, interpolation=cv2.INTER_CUBIC if s > 1 else cv2.INTER_AREA)
            oy, ox = (r.shape[0] - int(H * k)) // 2, (r.shape[1] - int(W * k)) // 2
            fw, fh = r.shape[1], r.shape[0]
            # where the screen is, in frame pixels when the plate fills the frame
            q = ((rx * fw - ox) / k, (ry * fh - oy) / k, rw * fw / k, rh * fh / k)
            st["pl"].append((flt(np.ascontiguousarray(r[oy:oy + int(H * k), ox:ox + int(W * k)])), q, k))
    L = len(st["pl"])
    # The camera leaves on the beat, coasts, and leaves again. It never quite stops.
    z = c.u / max(c.dur, 1e-3) * L
    if c.P.get("into"):
        z = L - z
    lv = min(int(z), L - 1)
    f = clamp(z - lv)
    f = 0.9 * smooth(f) + 0.1 * f
    pl, (qx, qy, qw, qh), k = st["pl"][lv]
    sc = max(qw / W, qh / H)
    # the picture that fills the screen, cropped to its shape, centred
    ox, oy = qx + (qw - W * sc) / 2, qy + (qh - H * sc) / 2
    px, py = ox / (1 - sc), oy / (1 - sc)

    def at(e):
        g = sc ** e
        return np.float32([[g, 0, px * (1 - g)], [0, g, py * (1 - g)], [0, 0, 1]])

    out = aff(pl, (at(f - 1) @ np.float32([[1 / k, 0, 0], [0, 1 / k, 0], [0, 0, 1]]))[:2], W, H)
    inner = img
    if lv > 0:  # what this hall's screen shows is the last hall, with the shot already on its own screen
        p0, (ax, ay, aw, ah), k0 = st["pl"][lv - 1]
        s0 = max(aw / W, ah / H)
        inner = aff(p0, sim(1 / k0, 0, 0, 0, 0), W, H)
        inner = lay_screen(inner, img, ax, ay, aw, ah, s0, W, H)
    A = at(f)
    # On a screen in a room: a touch less contrast, and it throws its light on the floor.
    dim = smooth(f * 1.6)
    shown = aff(inner, A[:2], W, H, cv2.BORDER_REFLECT_101)
    g = sc ** (f - 1)
    rx, ry = qx * g + px * (1 - g), qy * g + py * (1 - g)
    rw, rh = qw * g, qh * g
    x, y = grid(W, H)
    e = max(1.0, W / 900)
    box = ss(rx - e, rx + e, x) * ss(rx + rw + e, rx + rw - e, x) * ss(ry - e, ry + e, y) * ss(ry + rh + e, ry + rh - e, y)
    glow = blur(shown * box[..., None], W / 9 * max(0.2, min(1.0, g))) * 0.85
    floor = np.clip((y - (ry + rh)) / max(rh, 1), 0, 1)
    fl = cv2.remap(shown * box[..., None], (x + (noise(W, H, 24, 0, c.u * 0.2, "fine") - 0.5) * W * 0.012).astype(np.float32), np.clip(2 * (ry + rh) - y, 0, H - 1).astype(np.float32), cv2.INTER_LINEAR)
    wet = blur(fl, W / 170) * (np.exp(-floor * 2.2) * (y > ry + rh))[..., None] * 0.42
    out = np.clip(out * (1 + 0.5 * glow) + glow * 0.16 + wet, 0, 1)
    pic = np.clip((shown - 0.5) * (1 - 0.06 * dim) + 0.5 + 0.012 * dim, 0, 1)
    return over(out, pic, box)


def lay_screen(room_, im, ax, ay, aw, ah, s0, W, H):
    A = np.float32([[s0, 0, ax + (aw - W * s0) / 2], [0, s0, ay + (ah - H * s0) / 2]])
    x, y = grid(W, H)
    b = ss(ax - 1, ax + 1, x) * ss(ax + aw + 1, ax + aw - 1, x) * ss(ay - 1, ay + 1, y) * ss(ay + ah + 1, ay + ah - 1, y)
    sh = aff(im, A, W, H, cv2.BORDER_REFLECT_101)
    gl = blur(sh * b[..., None], W / 12)
    return over(np.clip(room_ * (1 + 0.5 * gl) + gl * 0.14, 0, 1), sh, b)


# --- 4. the room that turns --------------------------------------------------------
@fx("gravity-hall", "plate", needs="mask steady", fallback="wide-lens")
def gravity_hall(S, img, c):
    """An endless concrete hall rolls right over while they stay standing, and its lights go round them."""
    st, W, H = c.st, S.w, S.h
    if "w" not in st:
        src = plate_image(c.P.get("plate") or "rolling-hall")
        if src is None:
            raise FileNotFoundError("the hall picture is missing")
        q = src.shape[0]
        x = (src.shape[1] - q) // 2
        # The square middle: it stays a hall at every angle.
        n = int(W * 0.8)
        st["w"] = flt(cv2.resize(src[:, x:x + q], (n, n), interpolation=cv2.INTER_CUBIC if n > q else cv2.INTER_AREA))
    w = st["w"]
    n = w.shape[0]
    go = c.u / max(c.dur, 1e-3)
    turn = float(c.P.get("turn", 180)) * (0.12 * go + 0.88 * smooth((go - 0.08) / 0.84)) * (1 if S.seed % 2 else -1)
    # One lens, one move: it creeps forward while the room goes over.
    k = math.hypot(W, H) / n * (1.01 + 0.42 * go ** 1.2)
    R = cv2.getRotationMatrix2D((n / 2, n / 2), turn, k)
    R[:, 2] += (W / 2 - n / 2, H * 0.5 - n / 2)
    bg = cv2.warpAffine(w, R, (W, H), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT_101)
    bg = np.clip(bg, 0, 1) ** 1.35  # the hall is night: only its lights are bright
    # Speed smears it round the middle, the way a real roll does.
    v = abs(float(c.P.get("turn", 180))) * 6 * go * (1 - go) / max(c.dur, 0.5) / 24
    if v > 1.2:
        acc = bg
        qs = (-0.45, 0.45) if v < 4 else (-0.5, -0.33, -0.17, 0.17, 0.33, 0.5)
        for q in qs:
            acc = acc + cv2.warpAffine(bg, cv2.getRotationMatrix2D((W / 2, H * 0.5), q * v * 0.6, 1.0), (W, H), borderMode=cv2.BORDER_REFLECT_101)
        bg = acc / (len(qs) + 1)
    x, y = grid(W, H)
    air = blur(bg, W / 22)
    fg, a = cut(S, c.t)
    key = bg.mean((0, 1)) * 2.2
    fg = settle(fg, a, air, key, haze=0.03, cast=0.6, keep=0.6)
    # The lit wall goes round, so the bright side of them goes round with it.
    th = math.radians(turn) + math.pi / 2
    lx, ly = math.cos(th), -math.sin(th)
    sx, sy = S.cen(c.t)
    side = np.clip(((x - sx) * lx + (y - sy) * ly) / (W * 0.24), -1, 1)[..., None]
    fg = np.clip(fg * (0.86 + 0.26 * side), 0, 1)
    rim = np.clip(blur(1 - a, W / 420) * a * 2.2, 0, 1)[..., None] * np.clip(side, 0, 1)
    fg = np.clip(fg + rim * np.clip(key, 0, 1) * 0.6, 0, 1)
    sh = blur(a, W / 34)[..., None]
    out = over(bg * (1 - 0.45 * sh), fg, a)
    return over(img, out, np.float32(smooth(c.k * 3)))


# --- 5. an army of one --------------------------------------------------------------
@fx("endless-army", "plate", needs="mask whole", fallback="phantom-afterimage")
def endless_army(S, img, c):
    """The camera pulls back and they are standing in ranks of themselves, each a beat apart, out to the horizon."""
    st, W, H = c.st, S.w, S.h
    w = world(S, st, c.P.get("plate") or "salt-monolith", 1.25)
    hor = float(c.P.get("horizon", 0.655))
    X0, Y0, X1, Y1 = crowd(S, st)
    bw, bh = X1 - X0, Y1 - Y0
    go = c.u / max(c.dur, 1e-3)
    back = ease_out(c.u / max(1.4, c.dur * 0.75), 2.6)  # 0 = as filmed, 1 = the whole army
    bg = view(S, w, 1.22 - 0.2 * back, 0.5, hor, 0, -0.03 + 0.03 * back)
    x, y = grid(W, H)
    air = blur(bg, W / 20)
    dust = air[int(H * (hor - 0.02))].mean(0)
    # Ground: a row at depth z stands at hor + (near - hor) / z. The lens is long, so ranks stack up.
    lead = (0.80 * H / bh) * (1.12 - 0.42 * back)
    near = 1.10 - 0.06 * back
    out = bg
    gap = max(bw * lead * 0.92, W * 0.2)
    key = np.clip(air[: int(hor * H)].reshape(-1, 3).mean(0) * 1.25, 0, 1)
    rows = 9
    mist = fog(S, c.u, 3.1, 1.8, 0.05)
    out = np.ascontiguousarray(out).copy()
    px = W * 0.5
    for j in range(rows, -1, -1):
        z = 1 + 0.42 * j + 0.05 * j * j
        s = lead / z
        gy = (hor + (near - hor) / z) * H
        n = min(9, int(math.ceil((W / 2) / (gap / z))) + 1)
        off = 0.5 * (j % 2)
        far = 1 - math.exp(-0.30 * j)
        # Only the strip this rank stands in is touched: ten ranks cost about what two whole pictures would.
        top, bot = max(0, int(gy - bh * s) - 6), min(H, int(gy + H * 0.16) + 1)
        if bot - top < 4:
            continue
        h2 = bot - top
        lay = np.zeros((h2, W, 3), np.float32)
        al = np.zeros((h2, W), np.float32)
        for q in range(-n, n + 1):
            cx = px + (q + off) * gap / z
            if cx + bw * s < 0 or cx - bw * s > W:
                continue
            lag = 0 if j == 0 and q == 0 else int((abs(q) * 5 + j * 7 + (q > 0) * 3))
            t2 = (c.t + lag) % (2 * S.n - 2 or 1)
            t2 = t2 if t2 < S.n else 2 * S.n - 2 - t2
            cw, ch = max(2, int(bw * s)), max(2, int(bh * s))
            tx, ty = int(cx - cw / 2), int(gy - ch)
            ax0, ay0, ax1, ay1 = max(0, tx), max(top, ty), min(W, tx + cw), min(bot, ty + ch)
            if ax1 <= ax0 or ay1 <= ay0:
                continue
            key_ = (t2, cw, ch)
            bank = st.setdefault("bk", {})
            if key_ not in bank:
                if len(bank) > 160:
                    bank.clear()
                fg, a = cut(S, t2) if j < 1 else (flt(S.f[t2]), np.clip((S.mask(t2) - 0.3) / 0.6, 0, 1))
                it = cv2.INTER_AREA if s < 1 else cv2.INTER_LINEAR
                bank[key_] = (cv2.resize(fg[Y0:Y1, X0:X1], (cw, ch), interpolation=it), cv2.resize(a[Y0:Y1, X0:X1], (cw, ch), interpolation=it))
            fg, a = bank[key_]
            sl = np.s_[ay0 - ty:ay1 - ty, ax0 - tx:ax1 - tx]
            dst = np.s_[ay0 - top:ay1 - top, ax0:ax1]
            a2 = a[sl][..., None]
            lay[dst] = lay[dst] * (1 - a2) + fg[sl] * a2
            al[dst] = np.maximum(al[dst], a[sl])
        if not al.any():
            continue
        # The ground dust eats the feet of every rank: that is where the filmed picture ended.
        yy = y[top:bot]
        foot = ss(gy - bh * s * 0.02, gy - bh * s * 0.26, yy) if gy < H * 1.02 else 1.0
        al = al * foot
        fg = settle(lay, al, air[top:bot], key, haze=0.05, cast=0.6, keep=0.62)
        fg = fg * (1 - far * 0.86) + dust * far * 0.86
        sh = blur(np.roll(al, int(H * 0.012), 0), W / 90)[..., None]
        part = over(out[top:bot] * (1 - 0.3 * (1 - far) * sh), fg, al)
        # A thin sheet of dust between this rank and the next.
        f = np.clip((mist[(top + j * 37) % max(1, H - h2 + 1):][:h2] - 0.32) * 1.9, 0, 1) * np.exp(-(((yy - gy) / (H * 0.10 / z ** 0.6)) ** 2))
        out[top:bot] = part + (np.clip(dust * 1.02, 0, 1) - part) * (f * 0.62)[..., None]
    # It starts as the shot they filmed, and only then turns out to be the front rank.
    return over(img, out, np.float32(smooth(c.k * 2.4) if c.P.get("enter") != "cut" else 1.0))
