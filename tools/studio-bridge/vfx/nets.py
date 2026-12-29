# ---------------------------------------------------------------------------
# The three networks that let the editor measure what a camera does not record:
#   depth  how far away every pixel is      Depth Anything V2 Small  (Apache-2.0)
#   pose   where the joints and fingers are DWPose, 133 points       (Apache-2.0)
#   clean  what is behind a thing removed   LaMa                     (Apache-2.0)
# They run on this PC only. A file that is not here means the technique is not
# offered on this PC: `have()` is what the page is told, never a promise.
# ---------------------------------------------------------------------------
import os
import sys

import cv2
import numpy as np

from core import card_free, clamp

ROOT = os.environ.get("VFX_MODELS") or os.path.join(os.path.expanduser("~"), ".cache", "music-video-studio-vfx")
FILES = {"depth": "depth/depth_anything_v2_small.onnx", "pose": "pose/dw-ll_ucoco_384.onnx", "clean": "clean/lama_fp32.onnx"}
_S = {}


def have(kind):
    return os.path.exists(os.path.join(ROOT, FILES[kind]))


def _run(kind, feed):
    if kind not in _S:
        import onnxruntime as ort
        ort.set_default_logger_severity(4)
        gpu = card_free(1300)
        if gpu:
            try:
                ort.preload_dlls()
            except Exception:
                pass
        _S[kind] = ort.InferenceSession(os.path.join(ROOT, FILES[kind]), providers=["CUDAExecutionProvider", "CPUExecutionProvider"] if gpu else ["CPUExecutionProvider"])
    try:
        return _S[kind].run(None, feed)
    except Exception as x:
        if "CUDAExecutionProvider" not in _S[kind].get_providers():
            raise
        # The card filled up half way: the processor finishes the job.
        import onnxruntime as ort
        sys.stderr.write(f"[vfx] {kind} moved to the processor: {str(x)[:120]}\n")
        _S[kind] = ort.InferenceSession(os.path.join(ROOT, FILES[kind]), providers=["CPUExecutionProvider"])
        return _S[kind].run(None, feed)


_M, _D = np.array([0.485, 0.456, 0.406], np.float32), np.array([0.229, 0.224, 0.225], np.float32)


def nearness(frame):
    """Relative inverse distance: bigger is nearer. No unit yet; space.py gives it one."""
    h, w = frame.shape[:2]
    H = 294
    W = int(round(H * w / h / 14)) * 14
    im = cv2.cvtColor(cv2.resize(frame, (W, H), interpolation=cv2.INTER_AREA), cv2.COLOR_BGR2RGB).astype(np.float32) / 255
    return np.maximum(_run("depth", {"pixel_values": ((im - _M) / _D).transpose(2, 0, 1)[None]})[0][0], 0)


def joints(frame, box):
    """133 points of one person in `box` (x0, y0, x1, y1): rows of x, y, how sure. 0-16 body, 17-22 feet, 23-90 face, 91-111 left hand, 112-132 right hand."""
    x0, y0, x1, y1 = box
    cx, cy, bw, bh = (x0 + x1) / 2, (y0 + y1) / 2, max(8, x1 - x0) * 1.25, max(8, y1 - y0) * 1.25
    if bw / bh > 0.75:
        bh = bw / 0.75
    else:
        bw = bh * 0.75
    k = 288 / bw
    A = np.float32([[k, 0, 144 - cx * k], [0, k, 192 - cy * k]])
    im = cv2.warpAffine(frame, A, (288, 384), flags=cv2.INTER_LINEAR).astype(np.float32)
    im = (im - np.float32([123.675, 116.28, 103.53])) / np.float32([58.395, 57.12, 57.375])
    sx, sy = _run("pose", {"input": im.transpose(2, 0, 1)[None]})
    x, y = sx[0].argmax(1) / 2, sy[0].argmax(1) / 2
    s = np.minimum(sx[0].max(1), sy[0].max(1))
    return np.stack([(x - A[0, 2]) / k, (y - A[1, 2]) / k, s], 1).astype(np.float32)


def fill_in(frame, hole):
    """What would be there if the thing under `hole` had never been: works on a square round it, at the picture's own detail."""
    H, W = frame.shape[:2]
    ys, xs = np.nonzero(hole > 0.1)
    if not len(xs):
        return frame.copy()
    side = int(clamp(max(xs.max() - xs.min(), ys.max() - ys.min()) * 2.0 + 48, 192, max(H, W)))
    cx, cy = (xs.min() + xs.max()) // 2, (ys.min() + ys.max()) // 2
    x0, y0 = int(clamp(cx - side // 2, 0, max(0, W - side))), int(clamp(cy - side // 2, 0, max(0, H - side)))
    x1, y1 = min(W, x0 + side), min(H, y0 + side)
    a, m = frame[y0:y1, x0:x1], (hole[y0:y1, x0:x1] > 0.1).astype(np.uint8)
    im = cv2.cvtColor(cv2.resize(a, (512, 512), interpolation=cv2.INTER_AREA if side > 512 else cv2.INTER_CUBIC), cv2.COLOR_BGR2RGB).astype(np.float32) / 255
    mm = (cv2.resize(m.astype(np.float32), (512, 512)) > 0.05).astype(np.float32)
    o = _run("clean", {"image": im.transpose(2, 0, 1)[None], "mask": mm[None, None]})[0][0].transpose(1, 2, 0)
    if o.max() <= 2:
        o = o * 255
    o = cv2.resize(cv2.cvtColor(np.clip(o, 0, 255).astype(np.uint8), cv2.COLOR_RGB2BGR), (x1 - x0, y1 - y0), interpolation=cv2.INTER_AREA if side < 512 else cv2.INTER_CUBIC)
    out = frame.copy()
    keep = np.clip(cv2.GaussianBlur(cv2.dilate(m, np.ones((5, 5), np.uint8)).astype(np.float32), (0, 0), 1.5), 0, 1)[..., None]
    out[y0:y1, x0:x1] = (a * (1 - keep) + o * keep).astype(np.uint8)
    return out
