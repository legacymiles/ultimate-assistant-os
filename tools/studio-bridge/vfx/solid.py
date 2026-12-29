# ---------------------------------------------------------------------------
# Real 3D, ray-marched: lettering with depth, orbiting chrome, stones that
# float. Every object is a distance field standing in front of a pinhole camera
# that matches the frame, so it turns in perspective, reflects a blurred copy
# of the very shot it is standing in, and is lit from the side the shot is lit
# from. That is what separates it from a sticker.
#
# Runs on the graphics card when there is one and on the processor when not.
# ---------------------------------------------------------------------------
import math

import cv2
import numpy as np
import torch
import torch.nn.functional as F

from core import blur, card_free, clamp, rot

DEV = "cuda" if card_free(900) and torch.cuda.is_available() else "cpu"
torch.set_grad_enabled(False)
_GLYPH = {}


def glyph(text, font_loader, name, px=200):
    """Text (or a symbol) as a signed distance picture, in units of its own height."""
    key = (text, name)
    if key in _GLYPH:
        return _GLYPH[key]
    from PIL import Image, ImageDraw

    f = font_loader(name, px)
    x0, y0, x1, y1 = f.getbbox(text)
    pad = px // 3
    im = Image.new("L", (x1 - x0 + 2 * pad, y1 - y0 + 2 * pad), 0)
    ImageDraw.Draw(im).text((pad - x0, pad - y0), text, font=f, fill=255)
    a = np.array(im)
    on = (a > 127).astype(np.uint8)
    d = cv2.distanceTransform(1 - on, cv2.DIST_L2, 5) - cv2.distanceTransform(on, cv2.DIST_L2, 5)
    hh = (y1 - y0) / 2
    tex = torch.from_numpy((cv2.GaussianBlur(d, (0, 0), 1.0) / hh).astype(np.float32)).to(DEV)[None, None]
    _GLYPH[key] = (tex, a.shape[1] / 2 / hh, a.shape[0] / 2 / hh)
    return _GLYPH[key]


def sdf(kind, p, extra):
    x, y, z = p[..., 0], p[..., 1], p[..., 2]
    if kind == "sphere":
        return torch.linalg.norm(p, dim=-1) - 0.8
    if kind == "ring":
        q = torch.sqrt(x * x + z * z) - 0.78
        return torch.sqrt(q * q + y * y) - 0.13
    if kind == "cube":
        q = p.abs() - 0.5
        return torch.linalg.norm(q.clamp(min=0), dim=-1) + q.max(-1).values.clamp(max=0) - 0.1
    if kind == "gem":  # a brilliant cut: table, stars, crown mains, girdle, then two tiers of pavilion down to the point
        a, s = torch.atan2(z, x), math.pi / 4
        rr = torch.sqrt(x * x + z * z)
        ra = rr * torch.cos(torch.remainder(a + s / 2, s) - s / 2)
        rb = rr * torch.cos(torch.remainder(a, s) - s / 2)
        d = torch.maximum(-y - 0.34, rr - 0.95)
        for r, nr, ny, k in ((ra, 0.648, -0.762, 0.596), (rb, 0.74, -0.673, 0.672), (rb, 0.45, -0.893, 0.549), (ra, 0.656, 0.755, 0.626), (rb, 0.72, 0.694, 0.683)):
            d = torch.maximum(d, r * nr + y * ny - k)
        return d
    if kind == "rock":
        n = torch.sin(x * 4.1 + extra) * torch.sin(y * 3.7 + extra * 2) * torch.sin(z * 4.6 + extra * 3)
        n2 = torch.sin(x * 9.3 + extra) * torch.sin(y * 8.1) * torch.sin(z * 9.9 + extra)
        q = p * torch.tensor([1.0, 1.25, 1.1], device=p.device)
        c = torch.maximum(torch.linalg.norm(q, dim=-1) - 0.8, (q.abs() * torch.tensor([0.7, 0.5, 0.6], device=p.device)).sum(-1) - 0.72)
        return (c + n * 0.09 + n2 * 0.03) * 0.7
    # extruded lettering
    tex, hx, hy, depth = extra
    g = torch.stack([x / hx, y / hy], -1).clamp(-1, 1)
    d2 = F.grid_sample(tex, g[None, None], mode="bilinear", align_corners=False)[0, 0, 0]
    out = torch.stack([(x.abs() - hx).clamp(min=0), (y.abs() - hy).clamp(min=0)], -1).norm(dim=-1)
    d2 = d2 + out + 0.045
    dz = z.abs() - depth + 0.045
    return torch.sqrt(d2.clamp(min=0) ** 2 + dz.clamp(min=0) ** 2) + torch.maximum(d2, dz).clamp(max=0) - 0.045


def environment(frame):
    """The shot itself, small and soft: what a shiny thing in the room would show."""
    e = cv2.GaussianBlur(cv2.resize(frame, (96, 54), interpolation=cv2.INTER_AREA), (0, 0), 1.6).astype(np.float32) / 255
    return torch.from_numpy(e.transpose(2, 0, 1)).to(DEV)[None]


MATERIAL = {  # tint (BGR), room share, studio share, base colour
    "chrome": ((1.02, 1.0, 0.98), 0.75, 0.95, (0.03, 0.03, 0.03)),
    "gold": ((0.28, 0.68, 1.0), 0.8, 0.95, (0.02, 0.07, 0.12)),
    "glass": ((1.05, 1.0, 0.92), 1.0, 0.8, (0.16, 0.12, 0.09)),
    "black": ((0.9, 0.95, 1.0), 0.35, 0.55, (0.015, 0.015, 0.015)),
}


def brilliance(p, n, d, Rt, env, key):
    """
    Light that went into the stone, bounced off its back facets and came out:
    the hard black and white pattern, and the colours, that say diamond.
    """
    k = torch.tensor([[1.0, -1, -1], [-1, -1, 1], [-1, 1, -1], [1, 1, 1]], device=DEV)
    eta = 1 / 2.42
    ci = -(d * n).sum(-1, keepdim=True)
    v = eta * d + (eta * ci - torch.sqrt((1 - eta * eta * (1 - ci * ci)).clamp(min=0))) * n
    v = v / (v.norm(dim=-1, keepdim=True) + 1e-6)
    q = p - n * 0.03
    for _ in range(3):
        for _ in range(12):
            q = q + v * (-sdf("gem", q, 0.0)).clamp(min=0.004, max=0.6)[:, None]
        m = sum(k[i] * sdf("gem", q + k[i] * 0.012, 0.0)[:, None] for i in range(4))
        m = m / (m.norm(dim=-1, keepdim=True) + 1e-6)
        v = v - 2 * (v * m).sum(-1, keepdim=True) * m
        q = q - m * 0.03
    w = v @ Rt.T
    room = F.grid_sample(env, (w[:, :2] * 0.9).clamp(-1, 1)[None, None], mode="bilinear", padding_mode="border", align_corners=False)[0, :, 0].T
    # Many small lamps overhead: each facet either catches one or stays dark, a hair apart per colour.
    lamps = torch.stack([torch.sin(w[:, 0] * 9 + w[:, 1] * 5 + o) * torch.sin(w[:, 1] * 8 - w[:, 2] * 6 + o * 1.4) for o in (-0.16, 0.0, 0.16)], -1)
    lamps = torch.sigmoid((lamps - 0.18) * 11)
    return 0.05 + 0.95 * lamps * (0.45 + 0.75 * (w @ key).clamp(0, 1))[:, None] + room * 0.55


def draw(W, H, kind, centre, z, size, angles, env, material="chrome", light=0.0, extra=None, colour=None, clip_z=None, steps=34, half=False, pose=None):
    """
    One object. `centre` is in pixels at the performer's distance (z = 0); z < 0
    comes towards the lens, z > 0 goes away, in frame widths. `pose` = (where, turn
    matrix, lens) from a solved camera takes the place of all three. Returns
    (x0, y0, rgb, alpha) or None when it is off screen.
    """
    f = 1.15 * W
    Z = f * (1 + z)
    if Z < f * 0.12:
        return None
    if pose is not None:
        C, R, f = np.asarray(pose[0], float), np.asarray(pose[1], float), float(pose[2])
        Z = C[2]
    else:
        C = np.array([centre[0] - W / 2, centre[1] - H / 2, Z])
        R = rot(*angles)
    ex = extra if isinstance(extra, tuple) else None
    half_ext = np.array([ex[1], ex[2], ex[3]]) if ex else np.array([1.0, 1.0, 1.0])
    cs = np.array([[a, b, c] for a in (-1, 1) for b in (-1, 1) for c in (-1, 1)]) * half_ext * size
    q = cs @ R.T + C
    q[:, 2] = np.maximum(q[:, 2], f * 0.05)
    p2 = q[:, :2] / q[:, 2:] * f + [W / 2, H / 2]
    x0, y0 = np.maximum(np.floor(p2.min(0)).astype(int) - 2, 0)
    x1, y1 = np.minimum(np.ceil(p2.max(0)).astype(int) + 3, [W, H])
    if x1 - x0 < 3 or y1 - y0 < 3:
        return None
    st = 2 if half or DEV == "cpu" or (x1 - x0) * (y1 - y0) > 420000 else 1
    xs = torch.arange(int(x0), int(x1), st, device=DEV, dtype=torch.float32) + 0.5 * st - W / 2
    ys = torch.arange(int(y0), int(y1), st, device=DEV, dtype=torch.float32) + 0.5 * st - H / 2
    gy, gx = torch.meshgrid(ys, xs, indexing="ij")
    hh, ww = gx.shape
    d = torch.stack([gx, gy, torch.full_like(gx, f)], -1).reshape(-1, 3)
    d = d / torch.linalg.norm(d, dim=-1, keepdim=True)
    Rt = torch.tensor(R, device=DEV, dtype=torch.float32)
    o = torch.tensor(R.T @ (-C) / size, device=DEV, dtype=torch.float32)
    dl = d @ Rt
    rad = float(np.linalg.norm(half_ext)) * 1.02
    b = (dl * o).sum(-1)
    disc = b * b - ((o * o).sum() - rad * rad)
    alive = torch.nonzero(disc > 0)[:, 0]
    if not len(alive):
        return None
    dl2 = dl[alive]
    sq = torch.sqrt(disc[alive])
    t, far = (-b[alive] - sq).clamp(min=0), -b[alive] + sq
    par = ex if ex else (float(extra) if extra is not None else 0.0)
    near = torch.full_like(t, 9.0)
    for _ in range(steps):
        dd = sdf(kind, o + dl2 * t[:, None], par)
        near = torch.minimum(near, dd)
        t = t + dd.clamp(min=0.001, max=0.6)
    hit = (near < 0.012) & (t < far + 0.05)
    # Soft edge: how nearly a ray missed, in pixels.
    px = size * f / Z / st
    a = torch.where(hit, torch.ones_like(t), (1 - near * px).clamp(0, 1) * (t >= far - 0.02))
    p = o + dl2 * torch.minimum(t, far)[:, None]
    e = 0.012
    k = torch.tensor([[1.0, -1, -1], [-1, -1, 1], [-1, 1, -1], [1, 1, 1]], device=DEV)
    n = sum(k[i] * sdf(kind, p + k[i] * e, par)[:, None] for i in range(4))
    n = n / (torch.linalg.norm(n, dim=-1, keepdim=True) + 1e-6)
    nc = n @ Rt.T
    dc = d[alive]
    r = dc - 2 * (dc * nc).sum(-1, keepdim=True) * nc
    fres = 0.25 + 0.75 * (1 - (dc * nc).sum(-1).abs()).clamp(0, 1) ** 4
    g = torch.stack([(r[:, 0] * 0.9).clamp(-1, 1), (r[:, 1] * 0.9).clamp(-1, 1)], -1)
    room = F.grid_sample(env, g[None, None], mode="bilinear", padding_mode="border", align_corners=False)[0, :, 0].T
    def box(v, lo, hi, s=0.05):
        return torch.sigmoid((v - lo) / s) * torch.sigmoid((hi - v) / s)
    lx = 0.5 if light >= 0 else -0.5
    strips = box(r[:, 1], -0.92, -0.52) * box(r[:, 0], -0.75, 0.75, 0.1) + 0.9 * box(r[:, 0] * (1 if lx > 0 else -1), 0.56, 0.78) * box(r[:, 1], -0.7, 0.55, 0.1) + 0.3 * box(r[:, 1], 0.28, 0.42)
    strips = strips * (1 - 0.35 * (r[:, 2] > 0.5))
    tint, wr, ws, base = MATERIAL.get(material, MATERIAL["chrome"])
    key = torch.tensor([lx, -0.65, -0.55], device=DEV)
    key = key / key.norm()
    dif = (nc @ key).clamp(0, 1)
    if material == "matte":
        # Painted board standing in the room: no shine at all. It is as bright as the place it
        # stands in, brighter towards the lamp, and only its sides show that it has a thickness.
        col = torch.tensor(colour or (0.90, 0.93, 0.95), device=DEV)
        at = torch.stack([gx.reshape(-1)[alive] / (W / 2), gy.reshape(-1)[alive] / (H / 2)], -1).clamp(-1, 1)
        here = F.grid_sample(env, at[None, None], mode="bilinear", padding_mode="border", align_corners=False)[0, :, 0].T
        lev = env.mean((2, 3))[0]
        lamp = 0.55 * here + 0.45 * lev
        hue = lamp / (lamp.max(-1, keepdim=True).values + 1e-3)
        bright = (lamp.mean(-1, keepdim=True) * 2.3).clamp(0.16, 0.92)
        side = (1 - nc[:, 2].abs()).clamp(0, 1)[:, None]
        c = col * (0.45 + 0.55 * hue) * bright * (0.62 + 0.55 * dif[:, None]) * (1 - 0.45 * side)
    elif material in ("stone", "paint"):
        col = torch.tensor(colour or (0.4, 0.42, 0.45), device=DEV)
        lev = env.mean((2, 3))[0]
        c = col * (0.12 + 0.95 * dif[:, None]) + room * 0.10 + (lev * 0.2)
        if material == "paint":
            c = c + strips[:, None] * 0.28 * fres[:, None] + 0.25 * (nc @ key).clamp(0, 1)[:, None] ** 24
    elif material == "neon":
        col = torch.tensor(colour or (1.0, 0.2, 0.9), device=DEV)
        c = col * (0.65 + 0.7 * (1 - fres)[:, None]) + 0.25 * (1 - fres)[:, None] ** 3
    else:
        tt = torch.tensor(tint, device=DEV)
        c = torch.tensor(base, device=DEV) + tt * (room * wr * (0.55 + 0.6 * fres[:, None]) * 1.35 + strips[:, None] * ws)
        c = c * (0.62 + 0.45 * (1 - (nc[:, 1] * 0.5 + 0.5))[:, None])
        if material == "glass":
            fire = torch.stack([torch.sin(r[:, 0] * 21 + 0), torch.sin(r[:, 0] * 21 + 2.1), torch.sin(r[:, 0] * 21 + 4.2)], -1).clamp(0, 1)
            c = c + fire * 0.22 * strips[:, None]
        if kind == "gem" and material == "glass":
            c = c * (0.16 + 0.6 * fres[:, None]) + brilliance(p, n, dl2, Rt, env, key) * (1 - 0.55 * fres[:, None])
        c = c + (nc @ key).clamp(0, 1)[:, None] ** 60 * 0.8
    if clip_z is not None:
        # Only the part that has come through the wall exists for the viewer.
        zc = (dc * (torch.minimum(t, far) * size)[:, None])[:, 2]
        a = a * torch.sigmoid((f * (1 + clip_z) - zc) / (f * 0.004))
    rgb = torch.zeros((hh * ww, 3), device=DEV)
    al = torch.zeros((hh * ww,), device=DEV)
    rgb[alive], al[alive] = c.clamp(0, 1), a
    rgb, al = rgb.reshape(hh, ww, 3).cpu().numpy(), al.reshape(hh, ww).cpu().numpy()
    if st > 1:
        rgb = cv2.resize(rgb, (int(x1 - x0), int(y1 - y0)), interpolation=cv2.INTER_CUBIC)
        al = np.clip(cv2.resize(al, (int(x1 - x0), int(y1 - y0)), interpolation=cv2.INTER_LINEAR), 0, 1)
    return int(x0), int(y0), rgb, al


def place(img, part, hold=1.0, strength=1.0, shadow=0.35, light=0.0, focus=0.0, neon=None):
    """Composite an object: its shadow first, then itself, hidden where `hold` is 0 (the performer)."""
    if part is None:
        return img
    x0, y0, rgb, al = part
    H, W = img.shape[:2]
    full = np.zeros((H, W), np.float32)
    full[y0:y0 + al.shape[0], x0:x0 + al.shape[1]] = al
    col = np.zeros((H, W, 3), np.float32)
    col[y0:y0 + al.shape[0], x0:x0 + al.shape[1]] = rgb * al[..., None]
    if focus > 0.6:
        full, col = blur(full, focus), blur(col, focus)
    h = hold if isinstance(hold, np.ndarray) else np.float32(hold)
    a = full * h * strength
    if shadow:
        s = blur(np.roll(np.roll(full, int(H * 0.022), 0), int(W * 0.014 * (-1 if light > 0 else 1)), 1), W / 90)
        img = img * (1 - shadow * (s * h * strength)[..., None])
    out = img * (1 - a[..., None]) + col * (h * strength)[..., None] if isinstance(h, np.ndarray) else img * (1 - a[..., None]) + col * float(h) * strength
    return np.clip(out, 0, 1)
