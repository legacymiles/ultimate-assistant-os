"""Where the subject sits on each concept sheet, for the texture projection in build_warriors.py.

<hunyuan venv python> sheet_bbox.py <warriors dir>   ->  <sheet>.bbox.json + <sheet>_mask.png per sheet
(needs numpy, scipy and Pillow; the Hunyuan3D venv has all three)
Run render_sil.py first: it writes <mesh>_sil.png, each mesh's front silhouette framed
on its own X/Z bounds.

A colour key is not enough on these sheets: the studio vignette, soft floor shadows and
parts the generator left out of the mesh (a halo above the head) all move a bounding
box. So the box is found by SHAPE: slide and scale the mesh's own silhouette over the
sheet and keep the placement that overlaps the subject best (IoU). The back sheet is
matched with the mirrored silhouette.
"""
import json, os, sys
import numpy as np
from PIL import Image
from scipy import ndimage

W = sys.argv[1]
SHEETS = {  # sheet -> (silhouette, mirrored)
    "angel-front": ("angel-mesh", False), "angel-back": ("angel-mesh", True),
    "demon-front": ("demon-mesh", False), "demon-back": ("demon-mesh", True),
    "angel-wings": ("angel-wings", False), "demon-wings": ("demon-wings", False),
    "angel-gun": ("angel-gun", False), "demon-gun": ("demon-gun", False),
}


def basis(x, y):
    return np.stack([np.ones_like(x), x, y, x * x, y * y, x * y], 1)


def subject_mask(a):
    """What differs from a smooth background fitted to the border (vignette-proof)."""
    h, w = a.shape[:2]
    yy, xx = np.mgrid[0:h, 0:w]
    xs, ys = xx / w, yy / h
    border = np.zeros((h, w), bool)
    b = max(6, h // 60)
    border[:b] = border[-b:] = True
    border[:, :b] = border[:, -b:] = True
    X = basis(xs[border], ys[border])
    F = basis(xs.ravel(), ys.ravel())
    bg = np.stack([(F @ np.linalg.lstsq(X, a[:, :, c][border], rcond=None)[0]).reshape(h, w) for c in range(3)], 2)
    m = np.abs(a - bg).sum(2) > 0.14
    return ndimage.binary_opening(m, iterations=1)


def best_box(M, S, coarse):
    """(x0, y0, bw, bh) on M where the silhouette S, resized to bw x bh, has the best IoU."""
    H, Wd = M.shape
    r = S.shape[1] / S.shape[0]
    total = M.sum()
    best = (-1, None)
    cache = {}

    def score(x0, y0, bh):
        bw = int(round(bh * r))
        if bw < 4 or bh < 4 or x0 < 0 or y0 < 0 or x0 + bw > Wd or y0 + bh > H:
            return -1
        key = (bw, bh)
        if key not in cache:
            cache[key] = np.asarray(Image.fromarray(S.astype(np.uint8) * 255).resize((bw, bh), Image.BILINEAR)) > 127
        s = cache[key]
        inter = np.logical_and(M[y0:y0 + bh, x0:x0 + bw], s).sum()
        return inter / (total + s.sum() - inter)

    if coarse is None:
        for bh in range(int(H * 0.25), H + 1, 2):
            bw = bh * r
            if bw > Wd:
                break
            for y0 in range(0, H - bh + 1, 2):
                for x0 in range(0, int(Wd - bw) + 1, 2):
                    v = score(x0, y0, bh)
                    if v > best[0]:
                        best = (v, (x0, y0, bh))
    else:
        cx, cy, ch = coarse
        for bh in range(ch - 6, ch + 7):
            for y0 in range(cy - 6, cy + 7):
                for x0 in range(cx - 6, cx + 7):
                    v = score(x0, y0, bh)
                    if v > best[0]:
                        best = (v, (x0, y0, bh))
    return best


for sheet, (sil, mirror) in SHEETS.items():
    sp, mp = os.path.join(W, sheet + ".png"), os.path.join(W, sil + "_sil.png")
    if not (os.path.exists(sp) and os.path.exists(mp)):
        print("SKIP", sheet)
        continue
    img = Image.open(sp).convert("RGB")
    w, h = img.size
    # The subject mask at full size, pulled in from the edge so no background-blended
    # pixel is sampled: build_warriors.py only takes colour from a sheet where this is on.
    full = subject_mask(np.asarray(img).astype(np.float64) / 255)
    full = ndimage.binary_closing(full, iterations=2)
    lab, n = ndimage.label(full)
    if n:
        sizes = ndimage.sum(full, lab, range(1, n + 1))
        full = np.isin(lab, [i + 1 for i, z in enumerate(sizes) if z > 0.01 * sizes.max()])
    # Fill small holes (a glint that matched the background), never the gap between the legs.
    holes, nh = ndimage.label(ndimage.binary_fill_holes(full) & ~full)
    if nh:
        hs = ndimage.sum(holes > 0, holes, range(1, nh + 1))
        full |= np.isin(holes, [i + 1 for i, z in enumerate(hs) if z < 0.003 * w * h])
    full = ndimage.binary_erosion(full, iterations=max(2, w // 300))
    Image.fromarray((full * 255).astype(np.uint8)).save(os.path.join(W, sheet + "_mask.png"))
    S = np.asarray(Image.open(mp).convert("L")) > 127
    if mirror:
        S = S[:, ::-1]
    # Coarse search at 96 px wide, then refine at 4x.
    f1 = 96 / w
    M1 = subject_mask(np.asarray(img.resize((96, int(round(h * f1))), Image.BILINEAR)).astype(np.float64) / 255)
    iou1, (x0, y0, bh) = best_box(M1, S, None)
    f2 = 384 / w
    M2 = subject_mask(np.asarray(img.resize((384, int(round(h * f2))), Image.BILINEAR)).astype(np.float64) / 255)
    k = f2 / f1
    iou2, (x0, y0, bh) = best_box(M2, S, (int(x0 * k), int(y0 * k), int(bh * k)))
    bw = bh * S.shape[1] / S.shape[0]
    X0, Y0, BW, BH = x0 / f2, y0 / f2, bw / f2, bh / f2
    box = {"u0": X0 / w, "u1": (X0 + BW) / w, "v0": 1 - (Y0 + BH) / h, "v1": 1 - Y0 / h,
           "px": [round(X0), round(Y0), round(X0 + BW), round(Y0 + BH)], "iou": round(float(iou2), 3)}
    json.dump(box, open(os.path.join(W, sheet + ".bbox.json"), "w"))
    # A check picture: the silhouette's outline drawn on the sheet where it was placed.
    s = np.asarray(Image.fromarray(S.astype(np.uint8) * 255).resize((max(1, round(BW)), max(1, round(BH))), Image.BILINEAR)) > 127
    edge = s ^ ndimage.binary_erosion(s, iterations=2)
    chk = np.asarray(img).copy()
    ys, xs = np.nonzero(edge)
    ys, xs = ys + round(Y0), xs + round(X0)
    ok = (ys < h) & (xs < w)
    chk[ys[ok], xs[ok]] = (0, 255, 0)
    Image.fromarray(chk).save(os.path.join(W, sheet + "_fit.jpg"))
    print(sheet, box["px"], "iou", box["iou"])
