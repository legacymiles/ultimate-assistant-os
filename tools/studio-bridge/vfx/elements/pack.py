"""Turn a folder of element frames into the one small video plates.py reads: picture over alpha.  pack.py <frames dir> <out.mp4> [--loop N] [--fill] [--wrap]
--fill: only every other frame was rendered (slow plates); the ones between are made by following the motion.
--wrap: the plate loops, so the last gap is filled towards the first frame."""
import glob
import os
import subprocess
import sys

import cv2
import numpy as np

src, out = sys.argv[1], sys.argv[2]
fs = sorted(glob.glob(os.path.join(src, "[0-9]*.png")))
loop = int(sys.argv[sys.argv.index("--loop") + 1]) if "--loop" in sys.argv else 0
im = [cv2.imread(f, cv2.IMREAD_UNCHANGED).astype(np.float32) / 255 for f in fs]
im = [np.dstack([i[..., :3] * i[..., 3:], i[..., 3]]) for i in im]  # PNG is straight alpha; plates are multiplied
if "--fill" in sys.argv:
    def along(a, b):
        """Halfway from a to b, each carried half the way along the flow between them."""
        g = [cv2.cvtColor((np.clip(v[..., :3] + 0.35 * (1 - v[..., 3:]), 0, 1) * 255).astype(np.uint8), cv2.COLOR_BGR2GRAY) for v in (a, b)]
        dis = cv2.DISOpticalFlow_create(cv2.DISOPTICAL_FLOW_PRESET_MEDIUM)
        hh, ww = g[0].shape
        gx, gy = np.meshgrid(np.arange(ww, dtype=np.float32), np.arange(hh, dtype=np.float32))
        half = []
        for v, f in ((a, dis.calc(g[0], g[1], None)), (b, dis.calc(g[1], g[0], None))):
            half.append(cv2.remap(v, gx - f[..., 0] * 0.5, gy - f[..., 1] * 0.5, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE))
        return (half[0] + half[1]) / 2

    full = []
    for k, v in enumerate(im):
        full.append(v)
        if k + 1 < len(im):
            full.append(along(v, im[k + 1]))
        elif "--wrap" in sys.argv:
            full.append(along(v, im[0]))
    im = full
if loop:  # the last `loop` frames melt into the first ones
    head, body = im[:loop], im[loop:]
    for k in range(loop):
        q = (k + 1) / (loop + 1)
        body[len(body) - loop + k] = body[len(body) - loop + k] * (1 - q) + head[k] * q
    im = body
h, w = im[0].shape[:2]
os.makedirs(os.path.dirname(os.path.abspath(out)), exist_ok=True)
p = subprocess.Popen(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "bgr24", "-s", f"{w}x{h * 2}", "-r", "24", "-i", "-", "-c:v", "libx264", "-preset", "slow", "-crf", "19", "-pix_fmt", "yuv420p", "-movflags", "+faststart", out], stdin=subprocess.PIPE)
for i in im:
    a = np.repeat(i[..., 3:], 3, 2)
    p.stdin.write((np.clip(np.vstack([i[..., :3], a]), 0, 1) * 255 + 0.5).astype(np.uint8).tobytes())
p.stdin.close()
sys.exit(p.wait())
