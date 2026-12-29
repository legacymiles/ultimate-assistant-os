# ---------------------------------------------------------------------------
# Real plates: rubble, dust, fire, glass, silk, metal and stones, path-traced in
# Blender (elements/build.py) and laid into the shot the way an editor lays in
# stock footage. Each file is one small video: the picture on top, its alpha
# underneath, already multiplied by it.
#
# A plate is only as good as its lighting, so nothing goes over a shot in its
# own colours: `lit` gives it the shot's key colour, its exposure and its haze,
# and turns it round when the shot is lit from the other side.
# ---------------------------------------------------------------------------
import os
import subprocess

import cv2
import numpy as np

from core import blur, clamp

HERE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "assets", "elements")
_OPEN = {}


def has(name):
    return os.path.exists(os.path.join(HERE, name + ".mp4"))


def _load(name):
    if name not in _OPEN:
        p = os.path.join(HERE, name + ".mp4")
        cap = cv2.VideoCapture(p)
        fr = []
        while True:
            ok, f = cap.read()
            if not ok:
                break
            fr.append(f)
        cap.release()
        if not fr:
            raise FileNotFoundError(f"the {name} plate is missing")
        # Two plates at most stay open: they are the biggest thing in memory.
        while len(_OPEN) > 2:
            _OPEN.pop(next(iter(_OPEN)))
        _OPEN[name] = fr
    return _OPEN[name]


def seconds(name, fps=24):
    return len(_load(name)) / fps


def frame(name, u, w, h, at=(0.5, 0.5), scale=1.0, flip=False, turn=0.0, loop=False, fps=24):
    """The plate at `u` seconds as (premultiplied picture, alpha), its centre at `at` (shares of the frame). None once it is over."""
    fr = _load(name)
    q = u * fps
    if loop:
        q %= len(fr)
    elif q > len(fr) - 1 or q < 0:
        return None
    i = int(q)
    f = fr[i]
    H, W = f.shape[0] // 2, f.shape[1]
    s = scale * max(w / W, h / H)
    M = cv2.getRotationMatrix2D((W / 2, H / 2), turn, s)
    if flip:
        M = np.float32(np.vstack([M, [0, 0, 1]]) @ np.array([[-1, 0, W - 1], [0, 1, 0], [0, 0, 1.0]]))[:2]
    M[:, 2] += np.array([at[0] * w - W / 2, at[1] * h - H / 2])
    kw = dict(flags=cv2.INTER_AREA if s < 0.7 else cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT)
    rgb = cv2.warpAffine(f[:H], M, (w, h), **kw).astype(np.float32) / 255
    a = cv2.warpAffine(f[H:, :, 1], M, (w, h), **kw).astype(np.float32) / 255
    a = np.clip((a - 0.012) / 0.976, 0, 1)
    return np.minimum(rgb, a[..., None] * 1.6), a


def lit(S, t, warmth=0.55, floor=0.16):
    """What the shot's own light does to a neutral grey thing standing in it (BGR gains)."""
    im = cv2.resize(S.f[int(clamp(t, 0, S.n - 1))], (48, 27), interpolation=cv2.INTER_AREA).astype(np.float32) / 255
    g = im.mean(-1)
    key = im[g >= np.quantile(g, 0.85)].mean(0)
    room = im.mean((0, 1))
    hue = key / max(float(key.max()), 1e-3)
    room = room / max(float(room.max()), 1e-3)
    level = floor + 1.15 * float(np.quantile(g, 0.8)) ** 0.8
    return (1 - warmth + warmth * (0.7 * hue + 0.3 * room)) * min(1.25, level)


def lay(img, pl, gain=1.0, k=1.0, hold=None, shade=0.0, soft=0.0):
    """Put a lit plate into the shot. `hold` is 0 where something nearer stands in front of it."""
    if pl is None or k <= 0.003:
        return img
    rgb, a = pl
    if soft > 0.4:
        rgb, a = blur(rgb, soft), blur(a, soft)
    m = np.float32(k) if hold is None else hold * k
    if shade:
        s = blur(np.roll(a, int(img.shape[0] * 0.018), 0), img.shape[1] / 110)
        img = img * (1 - shade * (s * m)[..., None])
    a = a * m
    return np.clip(img * (1 - a[..., None]) + rgb * gain * (m[..., None] if isinstance(m, np.ndarray) else m), 0, 1)


def glow(img, pl, k=1.0, spill=0.5, hold=None):
    """Light, not matter: fire and glints are added, and what is near them catches some."""
    if pl is None or k <= 0.003:
        return img
    l = pl[0] * k * (1.0 if hold is None else hold[..., None])
    out = 1 - (1 - np.clip(img, 0, 1)) * (1 - np.clip(l, 0, 1))
    if spill:
        near = blur(l, img.shape[1] / 26)
        out = out + near * spill * (0.18 + img)
    return np.clip(out, 0, 1)
