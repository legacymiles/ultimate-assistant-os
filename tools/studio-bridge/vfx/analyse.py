# ---------------------------------------------------------------------------
# Watch the user's clips: python analyse.py job.json
#   job = { clips: [{ id, file }], faces?: true }
# One JSON object a line: {"id", "look"} per clip (ClipLook in
# src/lib/seedance/vfx/look.ts), then {"done": true}. Everything is measured
# with the same cut-out and camera tracker the compositor uses, so what this
# says a shot can carry is what the compositor will find.
# ---------------------------------------------------------------------------
import json
import os
import subprocess
import sys
import traceback

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import cv2
import numpy as np

import core

W, FPS, STEP, MAX_SEC = 480, 8, 0.5, 180
# People and faces are the slow part. A long clip is looked at about this many
# times, and again after every cut, so a three-minute upload does not take ten.
MAX_LOOKS = 60


def probe(path):
    r = subprocess.run([os.environ.get("FFPROBE_PATH", "ffprobe"), "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height:stream_side_data=rotation:format=duration", "-of", "json", path], capture_output=True, text=True)
    j = json.loads(r.stdout)
    s = j["streams"][0]
    w, h = s["width"], s["height"]
    if any(abs(int(d.get("rotation", 0))) % 180 == 90 for d in s.get("side_data_list", [])):
        w, h = h, w
    return w, h, float(j["format"]["duration"])


def look(cid, path, faces):
    w, h, dur = probe(path)
    # The long side is 480, so a phone's portrait clip is watched as carefully as a landscape one.
    k = W / max(w, h)
    vw, vh = int(round(w * k / 2)) * 2, int(round(h * k / 2)) * 2
    raw = subprocess.run([os.environ.get("FFMPEG_PATH", "ffmpeg"), "-v", "error", "-t", str(MAX_SEC), "-i", path, "-vf", f"fps={FPS},scale={vw}:{vh}", "-f", "rawvideo", "-pix_fmt", "bgr24", "-"], capture_output=True).stdout
    n = len(raw) // (vw * vh * 3)
    if n < 2:
        raise ValueError("this file has no picture that can be read")
    fr = np.frombuffer(raw, np.uint8)[: n * vw * vh * 3].reshape(n, vh, vw, 3)
    per = int(FPS * STEP)
    rows = {k: [] for k in ("person", "height", "side", "area", "face", "faces", "camera", "track", "move", "light", "shine", "focus", "warm", "panX", "panY", "push")}
    gray = [cv2.cvtColor(f, cv2.COLOR_BGR2GRAY) for f in fr]
    hist = [cv2.normalize(cv2.calcHist([f], [0, 1, 2], None, [6, 6, 6], [0, 256] * 3), None, 1, 0, cv2.NORM_L1).ravel() for f in fr]
    cuts = [round(i / FPS, 2) for i in range(1, n) if 0.5 * np.abs(hist[i] - hist[i - 1]).sum() > 0.45 and np.abs(gray[i].astype(np.int16) - gray[i - 1]).mean() > 18]
    every = max(1, int(np.ceil(n / per / MAX_LOOKS)))
    m, box, seen = None, [], 0
    for a in range(0, n, per):
        seg = range(a, min(n, a + per))
        at = min(n - 1, a + per // 2)
        f = fr[at]
        fresh = m is None or at - seen >= every * per or any(seen < c * FPS <= at for c in cuts)
        if fresh:
            m, seen = core.main_parts(cv2.resize(core.raw_mask(f), (vw, vh))), at
        on = m > 0.5
        area = float(on.mean())
        # A person-shaped answer: sure where it says yes, and neither a speck nor the whole frame.
        sure = float(m[on].mean()) if on.any() else 0.0
        ok = sure * core.smooth((area - 0.012) / 0.03) * core.smooth((0.93 - area) / 0.1)
        ys = np.where(on.any(1))[0]
        if fresh:
            box = faces(f) if faces else []
        g = cv2.cvtColor(f, cv2.COLOR_BGR2GRAY)
        # The cut-out finds what stands out, which may be a car. A face settles it;
        # with no face, a tall narrow shape still counts, at a discount.
        if faces and not box:
            xs = np.where(on.any(0))[0]
            tall = (len(ys) / max(1, len(xs))) * 1.0 if len(xs) else 0
            ok *= (0.55 + 0.45 * core.smooth((tall - 0.6) / 0.8)) * (1 - core.glare(f, m))
        rows["person"].append(round(float(ok), 3))
        rows["height"].append(round(len(ys) / vh, 3) if ok > 0.2 else 0)
        rows["side"].append(round(max(float(on[:, :3].any(1).mean()), float(on[:, -3:].any(1).mean()), 3 * float(on[:3].any(0).mean())), 3) if ok > 0.2 else 0)
        rows["area"].append(round(area, 3))
        rows["face"].append(round(box[0][3], 3) if box else 0)
        rows["faces"].append(len(box))
        go, tr, mv, way = [], [], [], []
        for i in seg:
            if i == 0 or (i / FPS) in cuts:
                continue
            c, q = core.camera_track([fr[i - 1], fr[i]], [m, m] if ok > 0.3 else None)
            d = c[1]
            go.append((abs(d[0, 2]) / vw + abs(d[1, 2]) / vh + abs(np.hypot(d[0, 0], d[1, 0]) - 1)) * FPS)
            tr.append(q)
            x, y, _ = d @ np.array([vw / 2, vh / 2, 1.0])
            way.append(((x / vw - 0.5) * FPS, (y / vh - 0.5) * FPS, (np.hypot(d[0, 0], d[1, 0]) - 1) * FPS))
            back = cv2.warpAffine(gray[i - 1], d[:2].astype(np.float32), (vw, vh), borderMode=cv2.BORDER_REPLICATE)
            mv.append(np.abs(back.astype(np.int16) - gray[i])[8:-8, 8:-8].mean() / 14)
        rows["camera"].append(round(float(np.mean(go)), 3) if go else 0)
        # The way the picture travels, signed: what two shots have to share for the cut between them to vanish.
        for k, v in zip(("panX", "panY", "push"), np.mean(way, 0) if way else (0, 0, 0)):
            rows[k].append(round(float(v), 3))
        rows["track"].append(round(float(np.mean(tr)), 3) if tr else 1)
        rows["move"].append(round(min(1, float(np.mean(mv))), 3) if mv else 0)
        rows["light"].append(round(float(g.mean() / 255), 3))
        hat = cv2.morphologyEx(g, cv2.MORPH_TOPHAT, np.ones((9, 9), np.uint8))
        rows["shine"].append(round(float(((hat > 95) & (g > 205)).mean()), 5))
        lap = np.abs(cv2.Laplacian(g, cv2.CV_32F))
        cy, cx = vh // 4, vw // 4
        mid = lap[cy:-cy, cx:-cx].mean()
        rim = (lap.sum() - lap[cy:-cy, cx:-cx].sum()) / max(1, lap.size - lap[cy:-cy, cx:-cx].size)
        rows["focus"].append(round(float(min(6, mid / max(rim, 0.4))), 2))
        b, _, r = f.reshape(-1, 3).mean(0)
        rows["warm"].append(round(float(core.clamp((r - b) / 60, -1, 1)), 2))
    return dict(id=cid, durationSec=round(dur, 2), step=STEP, cuts=cuts, **rows)


def main():
    core.quit_with_parent()
    job = json.load(open(sys.argv[1], encoding="utf8"))
    find = None
    if job.get("faces", True):
        import faces as F

        if F.ready():
            find = F.find
    for c in job["clips"]:
        try:
            print(json.dumps(dict(id=c["id"], look=look(c["id"], c["file"], find))), flush=True)
        except Exception as x:
            sys.stderr.write(traceback.format_exc() + "\n")
            print(json.dumps(dict(id=c["id"], error=f"{x}")), flush=True)
    print(json.dumps(dict(done=True)), flush=True)


if __name__ == "__main__":
    main()
