# ---------------------------------------------------------------------------
# The compositor's toolbox: frames in and out, the performer's cut-out, the
# camera track, and the blending a composited element needs to BELONG in a shot.
#
# Nothing here is an effect. effects.py, solid.py and transitions.py are the
# effects; they are all built from these pieces, which is why any technique can
# be used by any style (the owner's rule: techniques are reusable skills, not
# preset cards).
#
# Colour is float32 BGR, 0-1. Light is SCREENED or added, never pasted, and
# every emitter also spills onto the surfaces around it (`emit`), because light
# that does not touch the scene is what makes an overlay look like a sticker.
# ---------------------------------------------------------------------------
import math
import os
import subprocess
import time

import cv2
import numpy as np

cv2.setNumThreads(2)
FF = os.environ.get("FFMPEG_PATH") or "ffmpeg"
U2NET = [
    os.path.join(os.path.expanduser("~"), ".u2net", "u2net.onnx"),
    r"C:\pinokio\api\wan\app\ckpts\rembg\u2net.onnx",
]


# ----- frames ------------------------------------------------------------------

def read_frames(path, w, h):
    """Every frame of a clip as uint8 BGR, at exactly w x h."""
    p = subprocess.run(
        [FF, "-v", "error", "-i", path, "-vf", f"scale={w}:{h}:force_original_aspect_ratio=increase,crop={w}:{h}", "-f", "rawvideo", "-pix_fmt", "bgr24", "-"],
        stdout=subprocess.PIPE, stderr=subprocess.PIPE,
    )
    n = len(p.stdout) // (w * h * 3)
    if not n:
        raise RuntimeError(f"no frames in {os.path.basename(path)}: {p.stderr.decode('utf8', 'ignore')[-200:]}")
    return list(np.frombuffer(p.stdout, np.uint8)[: n * w * h * 3].reshape(n, h, w, 3).copy())


def write_frames(path, frames, fps):
    """Write next to the target and swap in, so a crash never leaves half a clip."""
    h, w = frames[0].shape[:2]
    tmp = f"{path}.{os.getpid()}.vfx.mp4"
    p = subprocess.Popen(
        [FF, "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "bgr24", "-s", f"{w}x{h}", "-r", str(fps), "-i", "-",
         "-c:v", "libx264", "-preset", "veryfast", "-crf", "14", "-pix_fmt", "yuv420p", "-r", str(fps), tmp],
        stdin=subprocess.PIPE, stderr=subprocess.PIPE,
    )
    try:
        for f in frames:
            p.stdin.write(f.tobytes())
        p.stdin.close()
    except (BrokenPipeError, OSError):
        pass
    err = p.stderr.read().decode("utf8", "ignore")
    if p.wait() != 0:
        raise RuntimeError(f"could not write {os.path.basename(path)}: {err[-200:]}")
    # Windows holds a new file for a moment (virus scan, a player): wait it out, do not lose the effect.
    for left in range(20, -1, -1):
        try:
            os.replace(tmp, path)
            return
        except PermissionError:
            if not left:
                raise
            time.sleep(0.25)


def flt(f):
    return f.astype(np.float32) * (1 / 255.0)


def u8(f):
    return (np.clip(f, 0, 1) * 255 + 0.5).astype(np.uint8)


# ----- small maths ---------------------------------------------------------------

def clamp(x, a=0.0, b=1.0):
    return max(a, min(b, x))


def smooth(x):
    x = clamp(x)
    return x * x * (3 - 2 * x)


def ease_out(x, p=3):
    return 1 - (1 - clamp(x)) ** p


def ss(a, b, x):
    """Array smoothstep."""
    t = np.clip((x - a) / (b - a + 1e-9), 0, 1)
    return t * t * (3 - 2 * t)


def blur(a, s):
    """Gaussian blur; a large one is done small, which is both faster and smoother."""
    if s <= 0.3:
        return a
    if s > 6:
        h, w = a.shape[:2]
        k = min(16, max(2, int(s / 3)))
        sm = cv2.resize(a, (max(4, w // k), max(4, h // k)), interpolation=cv2.INTER_AREA)
        return cv2.resize(cv2.GaussianBlur(sm, (0, 0), s / k), (w, h), interpolation=cv2.INTER_LINEAR)
    return cv2.GaussianBlur(a, (0, 0), s)


def up(a, w, h):
    return cv2.resize(a, (w, h), interpolation=cv2.INTER_LINEAR)


# ----- noise ---------------------------------------------------------------------

_NOISE = {}


def _tile(kind, size=512):
    """A tileable noise texture, made once. `fbm` is cloudy, `fine` is gritty, `ridge` is veiny."""
    if kind in _NOISE:
        return _NOISE[kind]
    beta, seed = {"fbm": (1.9, 1), "soft": (2.8, 2), "fine": (1.1, 3), "ridge": (2.0, 4), "b": (2.0, 5)}[kind]
    rng = np.random.default_rng(seed)
    fy = np.fft.fftfreq(size)[:, None]
    fx = np.fft.fftfreq(size)[None, :]
    f = np.sqrt(fx * fx + fy * fy)
    f[0, 0] = 1
    spec = np.fft.fft2(rng.standard_normal((size, size))) / f ** beta
    spec[0, 0] = 0
    n = np.real(np.fft.ifft2(spec)).astype(np.float32)
    n = (n - n.mean()) / (n.std() + 1e-9)
    if kind == "ridge":
        n = np.exp(-(n * 2.6) ** 2)
    else:
        n = np.clip(0.5 + n * 0.22, 0, 1)
    _NOISE[kind] = n.astype(np.float32)
    return _NOISE[kind]


_GRID = {}


def grid(w, h):
    if (w, h) not in _GRID:
        x, y = np.meshgrid(np.arange(w, dtype=np.float32), np.arange(h, dtype=np.float32))
        _GRID[(w, h)] = (x, y)
    return _GRID[(w, h)]


def noise(w, h, scale, ox=0.0, oy=0.0, kind="fbm"):
    """`scale` = how many times the texture repeats across the frame's width."""
    x, y = grid(w, h)
    k = scale * 512 / w
    return cv2.remap(_tile(kind), (x * k + ox * 512) % 512, (y * k + oy * 512) % 512, cv2.INTER_LINEAR, borderMode=cv2.BORDER_WRAP)


def curl(w, h, scale, t):
    """A divergence-free wind: what makes smoke curl instead of slide."""
    n = noise(w, h, scale, t * 0.05, -t * 0.03, "soft") + 0.5 * noise(w, h, scale * 2.3, -t * 0.07, t * 0.05, "soft")
    n = blur(n, 1.2)
    k = w / scale / 2.4
    return cv2.Sobel(n, cv2.CV_32F, 0, 1, ksize=3) * k * 0.25, -cv2.Sobel(n, cv2.CV_32F, 1, 0, ksize=3) * k * 0.25


def warp(img, dx, dy, border=cv2.BORDER_REFLECT_101):
    """Sample img at (x+dx, y+dy)."""
    h, w = img.shape[:2]
    x, y = grid(w, h)
    return cv2.remap(img, x + dx.astype(np.float32), y + dy.astype(np.float32), cv2.INTER_LINEAR, borderMode=border)


def rot(ax, ay, az):
    cx, sx, cy, sy, cz, sz = math.cos(ax), math.sin(ax), math.cos(ay), math.sin(ay), math.cos(az), math.sin(az)
    return np.array([[cz, -sz, 0], [sz, cz, 0], [0, 0, 1.0]]) @ np.array([[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]]) @ np.array([[1, 0, 0], [0, cx, -sx], [0, sx, cx]])


# ----- compositing ----------------------------------------------------------------

def screen(a, b):
    return 1 - (1 - np.clip(a, 0, 1)) * (1 - np.clip(b, 0, 1))


def over(bg, fg, a):
    a = np.asarray(a, np.float32)
    if a.ndim == 3 and a.shape[2] == 1:
        a = a[..., 0]
    if a.ndim == 2 and bg.dtype == np.float32 and getattr(fg, "dtype", None) == np.float32 and bg.shape == fg.shape and bg.ndim == 3 and bg.shape[:2] == a.shape:
        a = np.ascontiguousarray(a)  # OpenCV does this on every core: four times quicker at full size
        return cv2.blendLinear(np.ascontiguousarray(fg), np.ascontiguousarray(bg), a, 1 - a)
    if a.ndim == 2:
        a = a[..., None]
    return bg * (1 - a) + fg * a


def emit(img, light, spill=1.0, bloom=1.0):
    """
    Put a light source INTO the picture. `light` is what the source looks like;
    the picture near it is lit by it (multiplied, so black stays black and skin
    picks up the colour), and a soft bloom sits round it as it would in a lens.
    """
    h, w = img.shape[:2]
    sm = cv2.resize(light, (w // 8, h // 8), interpolation=cv2.INTER_AREA)
    near = up(cv2.GaussianBlur(sm, (0, 0), 3), w, h)
    far = up(cv2.GaussianBlur(sm, (0, 0), 14), w, h)
    lit = img * (1 + spill * (near * 2.2 + far * 2.6))
    return screen(lit, light + near * 0.55 * bloom)


def tint(gray, bgr):
    return gray[..., None] * np.array(bgr, np.float32)


def dodge(img, a, amount):
    return img * (1 + a[..., None] * amount)


def saturate(img, s):
    g = img @ np.array([0.114, 0.587, 0.299], np.float32)
    return np.clip(g[..., None] + (img - g[..., None]) * s, 0, 1)


def luma(img):
    return img @ np.array([0.114, 0.587, 0.299], np.float32)


def shift_channels(img, dx, dy=0):
    """Red one way, blue the other: a lens, not a filter."""
    h, w = img.shape[:2]
    out = img.copy()
    for c, s in ((2, 1), (0, -1)):
        m = np.float32([[1, 0, dx * s], [0, 1, dy * s]])
        out[..., c] = cv2.warpAffine(img[..., c], m, (w, h), borderMode=cv2.BORDER_REFLECT_101)
    return out


def zoom(img, s, cx=0.5, cy=0.5, rot=0.0, tx=0.0, ty=0.0, border=cv2.BORDER_REFLECT_101):
    h, w = img.shape[:2]
    m = cv2.getRotationMatrix2D((w * cx, h * cy), rot, s)
    m[0, 2] += tx
    m[1, 2] += ty
    return cv2.warpAffine(img, m, (w, h), flags=cv2.INTER_LINEAR, borderMode=border)


def zoom_mask(m, *a, **k):
    """A cut-out moved: past its edge there is nobody, not a mirror image."""
    return zoom(m, *a, border=cv2.BORDER_CONSTANT, **k)


def smear(img, dx, dy, n=9):
    """Directional motion blur of (dx, dy) pixels."""
    L = int(max(abs(dx), abs(dy)))
    if L < 2:
        return img
    k = np.zeros((2 * (L // 2) + 1,) * 2, np.float32)
    c = L // 2
    cv2.line(k, (int(c - dx / 2), int(c - dy / 2)), (int(c + dx / 2), int(c + dy / 2)), 1, 1)
    k /= max(k.sum(), 1e-6)
    return cv2.filter2D(img, -1, k, borderType=cv2.BORDER_REFLECT_101)


def radial_blur(img, amount, cx=0.5, cy=0.5, n=8):
    out = np.zeros_like(img)
    for i in range(n):
        out += zoom(img, 1 + amount * i / n, cx, cy)
    return out / n


# ----- the performer, cut out -------------------------------------------------------

_SESSION = None


def card_free(need=1100):
    """
    Is there room on the graphics card? WanGP fills it for minutes at a time while
    it draws, and sharing it then is slower than not using it at all.
    VFX_DEVICE=cpu or =cuda settles it by hand.
    """
    want = os.environ.get("VFX_DEVICE")
    if want:
        return want != "cpu"
    try:
        r = subprocess.run(["nvidia-smi", "--query-gpu=memory.free,utilization.gpu", "--format=csv,noheader,nounits"], capture_output=True, text=True, timeout=6).stdout.split("\n")[0]
        free, busy = (int(x) for x in r.split(","))
        return free > need and busy < 85
    except Exception:
        return False


def u2net():
    global _SESSION
    if _SESSION is None:
        import onnxruntime as ort

        path = next((p for p in U2NET if os.path.exists(p)), None)
        if not path:
            raise FileNotFoundError("the cut-out model (u2net.onnx) is not on this PC")
        ort.set_default_logger_severity(3)
        gpu = card_free()
        if gpu:
            try:
                ort.preload_dlls()
            except Exception:
                pass
        _SESSION = ort.InferenceSession(path, providers=["CUDAExecutionProvider", "CPUExecutionProvider"] if gpu else ["CPUExecutionProvider"])
    return _SESSION


_MEAN = np.array([0.485, 0.456, 0.406], np.float32)
_STD = np.array([0.229, 0.224, 0.225], np.float32)


def raw_mask(frame):
    s = u2net()
    im = cv2.cvtColor(cv2.resize(frame, (320, 320), interpolation=cv2.INTER_AREA), cv2.COLOR_BGR2RGB).astype(np.float32)
    im = (im / max(im.max(), 1e-6) - _MEAN) / _STD
    d = s.run(None, {s.get_inputs()[0].name: im.transpose(2, 0, 1)[None]})[0][0, 0]
    lo, hi = float(d.min()), float(d.max())
    # The network is per-image: on a shot with nobody in it everything is faint,
    # and stretching that to 0-1 would invent a subject. Keep its own confidence.
    return np.clip((d - lo) / max(hi - lo, 1e-6), 0, 1).astype(np.float32) * smooth((hi - 0.35) / 0.4)


def guided(p, g, r, eps=1e-3):
    """Snap a soft mask to the picture's real edges (hair, sleeves, a glove)."""
    k = (r, r)
    mg, mp = cv2.blur(g, k), cv2.blur(p, k)
    a = (cv2.blur(g * p, k) - mg * mp) / (cv2.blur(g * g, k) - mg * mg + eps)
    b = mp - a * mg
    return np.clip(cv2.blur(a, k) * g + cv2.blur(b, k), 0, 1)


def main_parts(m):
    """Drop specks and lamps: anything under an eighth of the biggest piece."""
    n, lab, st, _ = cv2.connectedComponentsWithStats((m > 0.4).astype(np.uint8), connectivity=8)
    if n <= 2:
        return m
    big = st[1:, cv2.CC_STAT_AREA].max()
    keep = np.isin(lab, [i for i in range(1, n) if st[i, cv2.CC_STAT_AREA] >= big / 8]).astype(np.uint8)
    return m * np.clip(blur(cv2.dilate(keep, np.ones((7, 7), np.uint8)).astype(np.float32), 2), 0, 1)


def glare(frame, m):
    """0-1: how much the "subject" is really a lamp, a window or a fire: mostly blown out, in a dark room."""
    g = cv2.resize(frame, (160, 90), interpolation=cv2.INTER_AREA).max(2).astype(np.float32) / 255
    on = cv2.resize(m, (160, 90)) > 0.5
    if on.sum() < 60 or on.all():
        return 0.0
    return smooth((float((g[on] > 0.85).mean()) - 0.22) / 0.2) * smooth((0.45 - float(g[~on].mean())) / 0.15)


MW = 640  # masks live at this width; upsampled with the frame as the guide


def make_masks(frames, step=2):
    """
    One mask per frame, the network on every `step`-th frame and optical flow in
    between, then steadied over time. Returns (masks, confidence 0-1, reason).
    """
    h, w = frames[0].shape[:2]
    mh = int(round(MW * h / w))
    fw, fh = 256, int(round(256 * h / w))
    n = len(frames)
    gray = [cv2.cvtColor(cv2.resize(f, (fw, fh), interpolation=cv2.INTER_AREA), cv2.COLOR_BGR2GRAY) for f in frames]
    keys = {}
    for i in list(range(0, n, step)) + ([n - 1] if (n - 1) % step else []):
        m = cv2.resize(raw_mask(frames[i]), (MW, mh), interpolation=cv2.INTER_LINEAR)
        keys[i] = main_parts(m)
    dis = cv2.DISOpticalFlow_create(cv2.DISOPTICAL_FLOW_PRESET_ULTRAFAST)

    def pull(m, a, b):
        """Mask at frame a carried to frame b."""
        fl = dis.calc(gray[b], gray[a], None)
        k = MW / fw
        return warp(m, cv2.resize(fl[..., 0], (MW, mh)) * k, cv2.resize(fl[..., 1], (MW, mh)) * k)

    out, ious = [], []
    prev = None
    for i in range(n):
        if i in keys:
            m = keys[i]
        else:
            a = i - (i % step)
            b = min(n - 1, a + step)
            m = pull(keys[a], a, i) * 0.5 + pull(keys[b], b, i) * 0.5
        if prev is not None:
            carried = pull(prev, i - 1, i)
            inter = float(np.minimum(m, carried).sum())
            union = float(np.maximum(m, carried).sum())
            iou = inter / union if union > 1 else 0
            ious.append(iou)
            # A cut inside the clip breaks the flow; trust the new frame then.
            if iou > 0.45:
                m = m * 0.65 + carried * 0.35
        prev = m
        out.append(m)
    fine = []
    for i, m in enumerate(out):
        g = cv2.cvtColor(cv2.resize(frames[i], (MW, mh), interpolation=cv2.INTER_AREA), cv2.COLOR_BGR2GRAY).astype(np.float32) / 255
        q = guided(m, g, 9)
        fine.append((ss(0.18, 0.82, q)).astype(np.float32))
    area = np.array([float((m > 0.5).mean()) for m in fine])
    softness = np.array([float(((m > 0.15) & (m < 0.85)).mean()) / max(float((m > 0.5).mean()), 1e-4) for m in fine])
    stable = float(np.median(ious)) if ious else 1.0
    mid = float(np.median(area))
    if mid < 0.012:
        return fine, 0.0, "no clear person or object stands out in this shot"
    conf = clamp((stable - 0.5) / 0.35) * clamp(1.4 - float(np.median(softness)) * 1.6) * clamp(mid / 0.03) * (1.0 if mid < 0.72 else 0.4)
    lamp = float(np.median([glare(frames[i], fine[i]) for i in range(0, n, max(1, n // 6))]))
    if lamp > 0.4:
        return fine, round(conf * (1 - lamp), 3), "what stands out in this shot is a light or a fire, not a person"
    why = "" if conf >= 0.4 else ("the outline changes too much from frame to frame" if stable < 0.68 else "the subject is too small or too blurred to cut out cleanly")
    return fine, round(conf, 3), why


# ----- the camera, tracked --------------------------------------------------------------

def camera_track(frames, masks=None):
    """
    How the CAMERA moved, from the background only: for every frame a 3x3 that
    carries frame-0 positions to that frame. What scene-locked type and world
    replacement ride on. Returns (matrices, confidence).
    """
    h, w = frames[0].shape[:2]
    k = 480 / w
    sm = [cv2.cvtColor(cv2.resize(f, None, fx=k, fy=k, interpolation=cv2.INTER_AREA), cv2.COLOR_BGR2GRAY) for f in frames]
    acc = np.eye(3)
    out, good = [acc.copy()], []
    for i in range(1, len(sm)):
        m = None
        if masks is not None:
            m = (cv2.resize(masks[i - 1], (sm[0].shape[1], sm[0].shape[0])) < 0.25).astype(np.uint8) * 255
            m = cv2.erode(m, np.ones((9, 9), np.uint8))
        p0 = cv2.goodFeaturesToTrack(sm[i - 1], 220, 0.008, 8, mask=m)
        step, q = np.eye(3), 0.0
        if p0 is not None and len(p0) >= 12:
            p1, st, _ = cv2.calcOpticalFlowPyrLK(sm[i - 1], sm[i], p0, None, winSize=(21, 21), maxLevel=3)
            ok = st.ravel() == 1
            if ok.sum() >= 10:
                a, inl = cv2.estimateAffinePartial2D(p0[ok], p1[ok], method=cv2.RANSAC, ransacReprojThreshold=2.0)
                if a is not None:
                    q = float(inl.mean())
                    s = math.hypot(a[0, 0], a[1, 0])
                    if q > 0.3 and 0.8 < s < 1.25:
                        step[:2] = a
                        step[:2, 2] /= k
        good.append(q)
        acc = step @ acc
        out.append(acc.copy())
    return out, round(float(np.mean(good)) if good else 1.0, 3)


# ----- a shot: everything an effect may ask about ------------------------------------------

def quit_with_parent():
    """An edit that was stopped must not leave helpers behind holding gigabytes.
    The engine quits with the PC helper that started it; each helper quits with the engine."""
    import multiprocessing as mp
    import threading
    boss = mp.parent_process()
    if boss is not None:
        wait = boss.join
    elif os.environ.get("VFX_BOSS_PID"):
        try:
            import psutil
            wait = psutil.Process(int(os.environ["VFX_BOSS_PID"])).wait
        except Exception:
            return
    else:
        return

    def watch():
        try:
            wait()
        finally:
            os._exit(3)

    threading.Thread(target=watch, daemon=True).start()


def helpers(most=3, each_gb=1.6):
    """How many shots to work on at once: never more than the free memory carries."""
    n = min(most, max(1, (os.cpu_count() or 4) // 3))
    try:
        import psutil
        n = min(n, max(1, int(psutil.virtual_memory().available / 2**30 / each_gb)))
    except Exception:
        pass
    return n


class Shot:
    def __init__(self, frames, fps, seed=1):
        self.f = frames
        self.fps = fps
        self.n = len(frames)
        self.h, self.w = frames[0].shape[:2]
        self.seed = seed
        self.rng = np.random.default_rng(seed)
        self._m = None
        self._mc = {}
        self.mask_conf = None
        self.mask_why = ""
        self._cam = None
        self.cam_conf = None
        self._stats = None
        self._faces = None
        self._space = None
        self.others = []  # frames of other shots (double exposure, portals, world plates)

    # the cut-out
    def need_mask(self):
        if self._m is None:
            self._m, self.mask_conf, self.mask_why = make_masks(self.f)
        return self.mask_conf

    def mask(self, t):
        t = int(clamp(t, 0, self.n - 1))
        if t not in self._mc:
            if len(self._mc) > 24:
                self._mc.clear()
            self._mc[t] = up(self._m[t], self.w, self.h)
        return self._mc[t]

    def set_time(self, idx):
        """Re-time the shot: every later effect sees the new order (freeze, stutter, reverse)."""
        self.f = [self.f[i] for i in idx]
        if self._m is not None:
            self._m = [self._m[i] for i in idx]
        if self._cam is not None:
            self._cam = [self._cam[i] for i in idx]
        self._faces = None
        self._mc.clear()
        self._stats = None
        self._space = None
        for k in ("_gray", "_nr", "_zs", "_zc", "_body", "_mv"):
            setattr(self, k, None)

    # the faces
    def faces(self, t):
        """1 on every face at frame t, soft at the edge; None when there are none, or no way to look for them."""
        if self._faces is None:
            self._faces = {}
            try:
                import faces as F
                if F.ready():
                    ts = sorted({*range(0, self.n, 5), self.n - 1})
                    self._faces = {i: [b[:4] for b in F.find(self.f[i], 0.7) if b[3] > 0.05][:6] for i in ts}
            except Exception as x:
                sys.stderr.write(f"[vfx] faces: {x}\n")
        near = [i for i in self._faces if abs(i - t) <= 5 and self._faces[i]]
        if not near:
            return None
        # Between two looks a face is somewhere between them, so both places are kept clear.
        out = np.zeros((self.h // 4, self.w // 4), np.float32)
        h, w = out.shape
        for i in near:
            hold = 1 - abs(i - t) / 6
            one = np.zeros_like(out)
            for x, y, bw, bh in self._faces[i]:
                cv2.ellipse(one, (int((x + bw / 2) * w), int((y + bh * 0.46) * h)), (max(1, int(bw * w * 0.66)), max(1, int(bh * h * 0.64))), 0, 0, 360, min(1.0, hold * 1.6), -1, cv2.LINE_AA)
            out = np.maximum(out, one)
        return up(blur(out, max(1.0, w / 90)), self.w, self.h)

    # the camera
    def need_cam(self):
        if self._cam is None:
            self._cam, self.cam_conf = camera_track(self.f, self._m)
        return self.cam_conf

    def cam(self, t, ref=0):
        """Scene lock: carries positions at frame `ref` to frame t."""
        if self._cam is None:
            return np.eye(3)
        t = int(clamp(t, 0, self.n - 1))
        return self._cam[t] @ np.linalg.inv(self._cam[int(clamp(ref, 0, self.n - 1))])

    def space(self):
        """The camera in three dimensions (space.py), worked out once a shot."""
        if self._space is None:
            import space
            self._space = space.solve(self)
        return self._space

    def side_cut(self):
        """How much of the performer an edge of the picture cuts off: a side by its height, a head against the top far sooner."""
        if self._m is None:
            return 1.0
        e = [max(float((m[:, :2].max(1) > 0.5).mean()), float((m[:, -2:].max(1) > 0.5).mean()), 3 * float((m[:2].max(0) > 0.5).mean())) for m in self._m[:: max(1, self.n // 10)]]
        return float(np.median(e))

    def holds(self):
        """1 = the same people are in the cut-out from the first frame to the last; low = one of them drops out on the way."""
        if self._m is None:
            return 0.0
        a = np.array([float((m > 0.5).mean()) for m in self._m[:: max(1, self.n // 14)]])
        return float(np.quantile(a, 0.06) / max(np.quantile(a, 0.8), 1e-4))

    # where the subject is
    def _st(self):
        if self._stats is None:
            rows = []
            last = (self.w * 0.3, self.h * 0.2, self.w * 0.7, self.h * 0.95, self.w * 0.5, self.h * 0.55)
            for m in self._m or [None] * self.n:
                if m is not None:
                    k = self.w / m.shape[1]
                    ys, xs = np.nonzero(m > 0.5)
                    if len(xs) > 60:
                        last = (np.percentile(xs, 1) * k, np.percentile(ys, 1) * k, np.percentile(xs, 99) * k, np.percentile(ys, 99) * k, xs.mean() * k, ys.mean() * k)
                rows.append(last)
            a = np.array(rows, np.float32)
            if self.n > 4:
                a = cv2.GaussianBlur(a, (1, 5), 0, borderType=cv2.BORDER_REPLICATE)
            self._stats = a
        return self._stats

    def box(self, t):
        return tuple(float(v) for v in self._st()[int(clamp(t, 0, self.n - 1))][:4])

    def cen(self, t):
        return tuple(float(v) for v in self._st()[int(clamp(t, 0, self.n - 1))][4:6])

    def vel(self, t):
        a = self._st()
        i, j = max(0, int(t) - 2), min(self.n - 1, int(t) + 2)
        d = (a[j][4:6] - a[i][4:6]) / max(1, j - i)
        return float(d[0]), float(d[1])

    def contour(self, t, pts=160):
        """Points round the subject's outline, evenly spaced, clear of the frame's own edge."""
        m = self._m[int(clamp(t, 0, self.n - 1))]
        cs, _ = cv2.findContours((m > 0.5).astype(np.uint8), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
        if not cs:
            return np.zeros((0, 2), np.float32)
        c = max(cs, key=cv2.contourArea)[:, 0].astype(np.float32)
        hh, ww = m.shape
        ok = (c[:, 0] > 2) & (c[:, 0] < ww - 3) & (c[:, 1] > 2) & (c[:, 1] < hh - 3)
        c = c[ok]
        if len(c) < 8:
            return np.zeros((0, 2), np.float32)
        return c[np.linspace(0, len(c) - 1, min(pts, len(c))).astype(int)] * (self.w / ww)

    def light(self, t):
        """The shot's own light: average colour of its brightest tenth, and how bright it is overall."""
        im = cv2.resize(self.f[int(clamp(t, 0, self.n - 1))], (96, 54), interpolation=cv2.INTER_AREA).astype(np.float32) / 255
        g = luma(im)
        hot = im[g >= np.quantile(g, 0.9)].mean(0)
        x = float((g * np.linspace(-1, 1, 96)[None]).sum() / max(g.sum(), 1e-6))
        return hot / max(hot.max(), 1e-3), float(g.mean()), x


# ----- moving matter ------------------------------------------------------------------------

class Fluid:
    """
    A small feedback buffer blown by a curling wind: fire, smoke, neon and ink
    all come from pouring something into one of these every frame and letting it
    drift, instead of playing a stock overlay over the top.
    """

    def __init__(self, w, h, k=3):
        self.w, self.h = w // k, h // k
        self.k = k
        self.a = np.zeros((self.h, self.w), np.float32)

    def step(self, pour, t, rise=2.0, swirl=1.0, decay=0.93, scale=3.0, side=0.0, soften=0.0):
        cx, cy = curl(self.w, self.h, scale, t)
        self.a = warp(self.a, -cx * swirl - side, -cy * swirl + rise, cv2.BORDER_CONSTANT) * decay
        if soften:
            self.a = cv2.GaussianBlur(self.a, (0, 0), soften)
        if pour is not None:
            self.a = np.maximum(self.a, pour)
        return self.a


class Particles:
    """
    Points with depth. z runs from -1 (far, behind the performer) to +1 (near
    the lens): it sets size, speed, blur, and which side of the cut-out the
    point is drawn on. They ride the camera track, so a pan carries them.
    """

    def __init__(self, rng, w, h):
        self.rng, self.w, self.h = rng, w, h
        self.p = np.zeros((0, 8), np.float32)  # x y vx vy z life max size
        self.phase = np.zeros((0,), np.float32)

    def add(self, x, y, vx, vy, z, life, size):
        n = len(x)
        new = np.stack([x, y, vx, vy, np.broadcast_to(z, n), np.zeros(n), np.broadcast_to(life, n), np.broadcast_to(size, n)], 1).astype(np.float32)
        self.p = np.concatenate([self.p, new])
        self.phase = np.concatenate([self.phase, self.rng.random(n).astype(np.float32) * 6.28])

    def step(self, dt, gravity=0.0, drag=0.0, wind=(0, 0), turb=0.0, t=0.0, cam=None):
        p = self.p
        if not len(p):
            return
        depth = 1 + p[:, 4] * 0.5
        if turb:
            a = np.sin(p[:, 1] * 0.013 + t * 1.7 + self.phase) + np.sin(p[:, 0] * 0.009 - t * 1.1 + self.phase * 2)
            b = np.cos(p[:, 0] * 0.012 + t * 1.3 + self.phase) + np.cos(p[:, 1] * 0.008 + t * 0.9)
            p[:, 2] += a * turb * dt
            p[:, 3] += b * turb * dt * 0.7
        p[:, 2] += (wind[0] - p[:, 2] * drag) * dt
        p[:, 3] += (gravity + wind[1] - p[:, 3] * drag) * dt
        p[:, 0] += p[:, 2] * dt * depth
        p[:, 1] += p[:, 3] * dt * depth
        if cam is not None:
            q = p[:, :2] @ cam[:2, :2].T + cam[:2, 2]
            # Far points move with the wall, near ones even more: parallax.
            p[:, :2] += (q - p[:, :2]) * (0.8 + 0.5 * np.clip(p[:, 4:5], -1, 1))
        p[:, 5] += dt
        keep = p[:, 5] < p[:, 6]
        self.p, self.phase = p[keep], self.phase[keep]

    def light(self, dt=1 / 24, shutter=0.55, width=1.0, start=0.0):
        """
        Burning points as a camera sees them: each is a streak as long as the
        shutter was open, thinner than a pixel unless it is near, white-hot when
        it is new. Drawn at twice the size and brought down, so a thin one is dim
        and not a bright stick. Two light layers: (behind the performer, in front).
        """
        W, H = self.w * 2, self.h * 2
        lay = [np.zeros((H, W, 3), np.uint8) for _ in range(2)]
        soft = np.zeros((self.h // 2, self.w // 2, 3), np.uint8)
        p = self.p
        if not len(p):
            return [np.zeros((self.h, self.w, 3), np.float32) for _ in range(2)]
        age = p[:, 5] / np.maximum(p[:, 6], 1e-3)
        col = hot(age, start) * np.minimum(1, (1 - age) / 0.4)[:, None]
        # Each one flickers by itself as it tumbles and burns.
        col *= (0.55 + 0.45 * np.sin(self.phase * 11 + p[:, 5] * 31))[:, None]
        d = 1 + p[:, 4] * 0.5
        a = p[:, :2] * 2
        b = a - p[:, 2:4] * (dt * shutter * d * 2)[:, None]
        size = p[:, 7] * (1 + 0.7 * p[:, 4]) * width
        for i in range(len(p)):
            x, y = a[i]
            if not (-160 < x < W + 160 and -160 < y < H + 160):
                continue
            c = np.clip(col[i] * 255 * min(1.0, 0.35 + size[i] * 0.4), 0, 255).tolist()
            if p[i, 4] > 0.8:
                cv2.circle(soft, (int(x / 4), int(y / 4)), max(1, int(size[i] * 1.1)), [v * 0.30 for v in c], -1, cv2.LINE_AA)
                continue
            cv2.line(lay[1 if p[i, 4] > 0 else 0], (int(x * 8), int(y * 8)), (int(b[i, 0] * 8), int(b[i, 1] * 8)), c, 1 if size[i] < 1.8 else 2 if size[i] < 3 else 3, cv2.LINE_AA, 3)
        out = [flt(cv2.resize(l, (self.w, self.h), interpolation=cv2.INTER_AREA)) * 1.7 for l in lay]
        if soft.any():
            out[1] = screen(out[1], up(cv2.GaussianBlur(flt(soft), (0, 0), 1.6), self.w, self.h))
        return out

    def draw(self, colour, near=None, dt=1 / 24, streak=1.0, bokeh=1.0, fade=True, flicker=0.0, t=0.0):
        """Two light layers, (behind the subject, in front of it)."""
        k = 1
        layers = [np.zeros((self.h // k, self.w // k, 3), np.uint8) for _ in range(2)]
        soft = np.zeros((self.h // 2, self.w // 2, 3), np.uint8)
        for i, (x, y, vx, vy, z, age, life, size) in enumerate(self.p):
            if not (-80 < x < self.w + 80 and -80 < y < self.h + 80):
                continue
            a = 1.0
            if fade:
                a = min(1.0, age / 0.12) * min(1.0, (life - age) / (life * 0.45 + 1e-6))
            if flicker:
                a *= 1 - flicker * (0.5 + 0.5 * math.sin(t * 23 + self.phase[i] * 7))
            c = colour(z, age / life) if callable(colour) else colour
            c = tuple(float(min(255, v * 255 * a)) for v in c)
            s = size * (1 + 0.7 * z)
            if z > 0.72 and bokeh > 0:
                cv2.circle(soft, (int(x / 2), int(y / 2)), max(1, int(s * 2.4 * bokeh)), tuple(v * 0.42 for v in c), -1, cv2.LINE_AA)
                continue
            dst = layers[1 if z > 0 else 0]
            d = 1 + z * 0.5
            x2, y2 = x - vx * dt * streak * d, y - vy * dt * streak * d
            cv2.line(dst, (int(x * 8), int(y * 8)), (int(x2 * 8), int(y2 * 8)), c, max(1, int(round(s))), cv2.LINE_AA, 3)
        out = [flt(l) for l in layers]
        if soft.any():
            out[1] = screen(out[1], up(cv2.GaussianBlur(flt(soft), (0, 0), 2.2), self.w, self.h))
        return out


def hot(a, start=0.0):
    """What a cooling spark is: white, then yellow, then a dull orange (BGR, may be over 1)."""
    q = 1 - np.clip(start + a * (1 - start), 0, 1)
    return np.stack([0.02 + 1.15 * q ** 5, 0.16 + 1.05 * q ** 1.7, 0.75 + 0.75 * q], -1)


def envelope(kind, u, dur, fps):
    """0-1 strength at `u` seconds into a use that lasts `dur`."""
    if kind == "hit":
        # On the frame, then away: an impact has no fade-in.
        return math.exp(-3.4 * u / max(dur, 1e-3)) * smooth((dur - u) / (dur * 0.25 + 1e-6))
    if kind == "swell":
        return smooth(u / (dur * 0.5 + 1e-6)) * smooth((dur - u) / (dur * 0.5 + 1e-6))
    a = min(0.3, dur * 0.2)
    return smooth((u + 1 / fps) / a) * smooth((dur - u) / a)
