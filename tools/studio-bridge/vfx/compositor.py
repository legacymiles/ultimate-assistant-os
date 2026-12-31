# ---------------------------------------------------------------------------
# The compositor: takes the cut's event clips and lays the style's recipe into
# them. Runs between "every event to its own clip" and "join them" in edit.mjs.
#
#   python compositor.py job.json
#
# job = { dir, w, h, fps, seed,
#         events: [{ i, file, frames, handle, uses: [{ id, intensity, fromSec, toSec, params }] }],
#         transitions: [{ i, id, frames, intensity }] }     # into event i, from event i-1
#
# Prints one JSON object a line: {"p": 0-1, "say": "..."} while it works and
# {"done": true, "report": [...]} at the end. `report` is what was REALLY done,
# per event: what was applied, what had to fall back and why. The page shows it
# as is, so the studio can never claim an effect that is not in the picture.
# ---------------------------------------------------------------------------
import math
import json
import os
import sys
import time
import traceback

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import numpy as np

import core
from core import Shot, clamp, envelope, flt, helpers, quit_with_parent, read_frames, u8, write_frames
from effects import FX, STAGES, Use
import graphics  # noqa: F401  (registers its effects)
import surreal  # noqa: F401  (registers its effects)
import nets
import space
import tracked  # noqa: F401  (registers its effects)
from transitions import TR

MASK_OK, CAM_OK = 0.4, 0.45


def say(**k):
    print(json.dumps(k), flush=True)


def seconds(v, d):
    try:
        return float(v)
    except (TypeError, ValueError):
        return d


def a_of(S, raw):
    return int(clamp(seconds(raw.get("fromSec"), 0.0) * S.fps, 0, S.n - 1))


def lacks(S, e, t0):
    """What this shot does not give an effect that stands on a measurement; "" when it is all there. Measured, not guessed."""
    need = set(e["needs"])
    for kind, what in (("depth", "how far things are"), ("pose", "where the hands are"), ("clean", "what is behind an object")):
        if kind in need and not nets.have(kind):
            return f"the model that works out {what} isn't on this PC"
    if need & {"solve", "floor", "flat", "pose", "depth"}:
        S.need_mask()  # the camera is read from the background, so the performer has to be known first
    if "pose" in need:
        b = space.body(S)
        if b is None or max(float(np.median(b[:, 9, 2])), float(np.median(b[:, 10, 2]))) < 0.3:
            return "neither hand can be seen clearly enough to follow"
    if "solve" in need:
        sp = S.space()
        if not sp.kind or sp.conf < 0.35:
            return sp.why or "the camera's place in the room could not be worked out"
    if "floor" in need:
        S._floor = space.surface(S, t0, "floor")
        if S._floor is None or S._floor[2] < 0.4:
            return "no floor can be seen for anything to stand on"
        S._spot = tracked.stand_spot(S, t0)
        if S._spot is None:
            return "there is no clear stretch of floor for anything to stand on"
    if "flat" in need:
        q = space.flat_place(S, t0)
        if q is None:
            return "no wall is clear enough to put anything on"
        Hs, conf, hold = space.planar(S, q, t0)
        if conf < 0.55:
            return "the wall could not be followed without slipping"
        S._flat = (q, Hs, hold)
    return ""


def plan_uses(S, uses, note):
    """Check every use against the shot, swap in the named fallback where it cannot work, and time it."""
    ready = []
    for raw in uses:
        id_ = raw.get("id")
        want = id_
        why = ""
        for _ in range(5):
            e = FX.get(id_)
            if e is None:
                note(want, None, "this PC's editor does not have that effect yet")
                break
            if "mask" in e["needs"] and S.need_mask() < MASK_OK:
                why, id_ = S.mask_why, e["fallback"]
            elif "mask" in e["needs"] and S.holds() < 0.5:
                why, id_ = "one of them drops out of the cut-out part way", e["fallback"]
            elif ("whole" in e["needs"] or "steady" in e["needs"]) and S.holds() < 0.66:
                why, id_ = "one of them drops out of the cut-out part way", "screen-world"
            elif "whole" in e["needs"] and S.side_cut() > 0.1:
                why, id_ = "they are cut off by the side of the picture, and this would show the cut", e["fallback"]
            elif "cam" in e["needs"] and S.need_cam() < CAM_OK and e["fallback"]:
                why, id_ = "the camera moves too fast here to pin anything to the room", e["fallback"]
            elif lacks(S, e, a_of(S, raw)):
                why, id_ = lacks(S, e, a_of(S, raw)), e["fallback"]
            else:
                u = Use()
                u.P = dict(raw.get("params") or {})
                if id_ != want:  # a stand-in has its own place, not the first one's
                    for k in ("plate", "horizon", "turn", "enter", "levels"):
                        u.P.pop(k, None)
                u.I = clamp(seconds(raw.get("intensity"), 0.7))
                a = clamp(seconds(raw.get("fromSec"), 0.0), 0, max(0, S.n / S.fps - 0.05))
                b = clamp(seconds(raw.get("toSec"), S.n / S.fps), a + 0.05, S.n / S.fps + 0.001)
                if u.P.pop("on", None) == "move":
                    a = on_the_move(S, a, b)
                u.f0, u.dur, u.dt = int(round(a * S.fps)), b - a, 1 / S.fps
                u.st, u.rng = {}, np.random.default_rng(S.seed * 101 + len(ready))
                ready.append((STAGES.index(e["stage"]), len(ready), e, u, b, want))
                note(want, id_, why)
                break
            if id_ is None:
                note(want, None, why)
                break
    return sorted(ready, key=lambda r: (r[0], r[1]))


def on_the_move(S, a, b):
    """The music says when, the performer says exactly when: the start slides to their own hardest move within a third of a second of the beat."""
    if S.need_mask() < MASK_OK:
        return a
    v = space.moves(S)
    f = int(round(a * S.fps))
    r = int(0.34 * S.fps)
    lo, hi = max(0, f - r), min(S.n - 1, f + r, int(b * S.fps) - 6)
    if hi - lo < 3:
        return a
    w = v[lo:hi + 1] * (1 - 0.35 * np.abs(np.arange(lo, hi + 1) - f) / r)
    j = lo + int(np.argmax(w))
    return j / S.fps if v[j] > max(0.12, 1.35 * float(np.median(v))) else a


# Fire, sparks and weather may light a face; they may not cover it.
OFF_FACES = {"debris-burst", "spark-burst", "ember-storm", "suspended-motes", "fireline-orbit", "weather-rain", "weather-snow", "weather-dust", "weather-petals", "weather-confetti"}


def run_event(S, uses, note, fail):
    ready = plan_uses(S, uses, note)
    # Effects that aim at the performer do better when they know where that is.
    if ready and S._m is None:
        S.need_mask()
        if S.mask_conf < MASK_OK:
            S._m_weak, S._m = S._m, None
            S._mc.clear()
    if any(e["id"] in ("scene-type", "floating-solids", "gravity-defiance", "suspended-water", "reality-portal", "ice-sparkle", "cryo-break") or "weather" in e["id"] or "ember" in e["id"] for _, _, e, *_ in ready):
        if S.need_cam() < 0.3:
            S._cam = None
    for _, _, e, u, _, want in ready:
        if e["stage"] == "time":
            try:
                e["fn"](S, u)
            except Exception as x:
                fail(want, e["id"], x)
    draw = [r for r in ready if STAGES[r[0]] != "time"]
    dead = set()
    out = []
    for t in range(S.n):
        live = [r for r in draw if r[3].f0 <= t < r[4] * S.fps - 0.01 and id(r[3]) not in dead]
        if not live:
            out.append(S.f[t])
            continue
        img = flt(S.f[t])
        for _, _, e, u, _, want in live:
            u.t, u.u = t, (t - u.f0) / S.fps
            u.n = clamp(u.u / max(u.dur, 1e-3))
            u.k = u.I * envelope(e["env"], u.u, u.dur, S.fps)
            if u.k < 0.004 and e["env"] != "hit":
                continue
            try:
                was = img
                img = np.clip(e["fn"](S, img, u), 0, 1).astype(np.float32)
                keep = S.faces(t) if e["id"].removesuffix("-frame") in OFF_FACES else None
                if keep is not None:
                    img = img + (was - img) * (keep * 0.82)[..., None]
            except Exception as x:  # one broken effect must not cost the film
                dead.add(id(u))
                fail(want, e["id"], x)
        out.append(u8(img))
    return out, ready


class Full(Exception):
    """The PC ran out of memory with several shots open at once. Nothing was written; the shot can be done again alone."""


def is_full(x):
    return isinstance(x, MemoryError) or any(w in str(x).lower() for w in ("out of memory", "insufficient memory", "unable to allocate", "failed to allocate"))


def one_event(job, ev, alone=False):
    t0 = time.time()
    path = os.path.join(job["dir"], ev["file"])
    rep = dict(i=ev["i"], applied=[], notes=[], failed=[])
    S = Shot(read_frames(path, job["w"], job["h"]), job["fps"], seed=(int(job.get("seed") or 1) * 31 + ev["i"] * 7) % 100000 + 1)
    for f in ev.get("others") or []:
        try:
            S.others = read_frames(os.path.join(job["dir"], f), job["w"], job["h"])
        except Exception:
            pass

    def note(want, got, why):
        if got:
            rep["applied"].append(got)
        if why or not got:
            rep["notes"].append(dict(asked=want, used=got, why=why))

    def fail(want, got, x):
        if is_full(x) and not alone:
            raise Full(str(x)) from x
        rep["failed"].append(dict(asked=want, why=f"{type(x).__name__}: {x}"))
        if got in rep["applied"]:
            rep["applied"].remove(got)
        sys.stderr.write(f"[vfx] event {ev['i']} {want}: {traceback.format_exc()}\n")

    frames, ready = run_event(S, ev["uses"], note, fail)
    for _, _, e, u, _, want in ready:
        if e["id"] == "ice-sparkle" and not u.st.get("found") and e["id"] in rep["applied"]:
            rep["applied"].remove("ice-sparkle")
            rep["notes"].append(dict(asked=want, used=None, why="nothing in this shot shines, so nothing was made to sparkle"))
        if e["id"] in ("clean-plate", "object-removal") and u.st.get("share"):
            rep["real"] = round(float(np.mean(u.st["share"])), 2)
    changed = float(np.mean([np.abs(a[::8, ::8].astype(np.int16) - b[::8, ::8]).mean() for a, b in zip(frames[:: max(1, len(frames) // 8)], S.f[:: max(1, len(S.f) // 8)])]))
    write_frames(path, frames, job["fps"])
    rep.update(mask=S.mask_conf, cam=S.cam_conf, changed=round(changed, 2), sec=round(time.time() - t0, 1), frames=len(frames))
    return rep


def one_transition(job, tr, evs):
    a, b = evs[tr["i"] - 1], evs[tr["i"]]
    D = int(tr["frames"])
    pa, pb = os.path.join(job["dir"], a["file"]), os.path.join(job["dir"], b["file"])
    A, B = read_frames(pa, job["w"], job["h"]), read_frames(pb, job["w"], job["h"])
    D = min(D, len(B), len(A))
    if D < 3:
        return dict(i=tr["i"], transition=tr["id"], applied=[], notes=[dict(asked=tr["id"], used=None, why="the shots are too short to join with an effect")], failed=[])
    ta, hb = A[-D:], B[:D]
    ctx = dict(w=job["w"], h=job["h"], seed=int(job.get("seed") or 1) + tr["i"] * 17, sec=D / job["fps"], ca=(0.5, 0.5), cb=(0.5, 0.5))
    ctx["as"], ctx["bs"] = ta, hb
    for key, ck, fr in (("ma", "ca", ta), ("mb", "cb", hb)):
        S = Shot(fr, job["fps"])
        if tr["id"] == "match-move":  # which way each camera is going, a second, as the picture moves
            S.need_mask()
            if S.need_cam() >= CAM_OK:
                M = S.cam(D - 1, 0)
                mid = M @ np.array([S.w / 2, S.h / 2, 1.0])
                ctx["ga" if key == "ma" else "gb"] = np.array([mid[0] / S.w - 0.5, mid[1] / S.h - 0.5, math.hypot(M[0, 0], M[1, 0]) - 1]) * job["fps"] / D
        if S.need_mask() >= MASK_OK:
            ctx[ck] = (S.cen(D // 2)[0] / S.w, S.cen(D // 2)[1] / S.h)
            if tr["id"] in ("cutout-reveal", "flash-silhouette", "liquid-bridge", "melt-morph", "collage-glitch", "figure-first"):
                ctx[key] = [S.mask(t).copy() for t in range(D)]
    fn = TR[tr["id"]]["fn"]
    res = [u8(np.clip(fn(flt(ta[i]), flt(hb[i]), i / (D - 1), i, ctx), 0, 1)) for i in range(D)]
    # Both clips carry the SAME frames through the overlap, so whatever the
    # joiner does there is invisible and the cut keeps its exact timing.
    write_frames(pa, A[:-D] + res, job["fps"])
    write_frames(pb, res + B[D:], job["fps"])
    return dict(i=tr["i"], transition=tr["id"], applied=[tr["id"]], notes=[], failed=[])


def _safe(fn, *a):
    try:
        return fn(*a)
    except Full:
        return dict(i=a[1]["i"], again=True)
    except Exception as x:
        if is_full(x) and fn is one_event and len(a) < 3:
            return dict(i=a[1]["i"], again=True)
        sys.stderr.write(traceback.format_exc() + "\n")
        it = a[1]
        names = [it["id"]] if "id" in it else [u["id"] for u in it["uses"]]
        kind = dict(transition=it["id"]) if "id" in it else {}
        return dict(i=it["i"], **kind, applied=[], notes=[], failed=[dict(asked=n, why=f"{type(x).__name__}: {x}") for n in names])


def solid_mod():
    import solid
    return solid


def main():
    quit_with_parent()
    job = json.load(open(sys.argv[1], encoding="utf8"))
    evs = {e["i"]: e for e in job["events"]}
    todo = [e for e in job["events"] if e.get("uses")]
    trs = [t for t in job.get("transitions") or [] if t["id"] in TR and t["i"] - 1 in evs and t["i"] in evs]
    total = sum(e["frames"] + e.get("handle", 0) for e in todo) + sum(t["frames"] * 3 for t in trs) or 1
    done = 0
    report = []
    say(p=0.0, say="cutting the performer out")
    workers = int(job.get("workers") or helpers())
    # Biggest first, so one long shot does not finish alone at the end.
    todo.sort(key=lambda e: -(e["frames"] * len(e["uses"])))
    again = []
    if workers > 1 and len(todo) > 1:
        from concurrent.futures import ProcessPoolExecutor, as_completed

        with ProcessPoolExecutor(min(workers, len(todo)), initializer=quit_with_parent) as ex:
            fut = {ex.submit(_safe, one_event, job, e): e for e in todo}
            for f in as_completed(fut):
                e = fut[f]
                try:
                    r = f.result()
                except Exception:  # a worker that died (out of memory) takes nobody else with it
                    r = dict(i=e["i"], again=True)
                if r.get("again"):
                    again.append(e)
                    continue
                report.append(r)
                done += e["frames"] + e.get("handle", 0)
                say(p=round(done / total, 3), say=f"effects on shot {e['i'] + 1}")
    else:
        again = todo
    for e in again:  # one at a time, with the whole PC to itself
        report.append(_safe(one_event, job, e, True))
        done += e["frames"] + e.get("handle", 0)
        say(p=round(done / total, 3), say=f"effects on shot {e['i'] + 1}")
    for t in sorted(trs, key=lambda t: t["i"]):
        report.append(_safe(one_transition, job, t, evs))
        done += t["frames"] * 3
        say(p=round(min(1, done / total), 3), say=f"transition into shot {t['i'] + 1}")
    say(done=True, report=sorted(report, key=lambda r: r["i"]))


if __name__ == "__main__":
    if len(sys.argv) > 1 and sys.argv[1] == "--list":
        import effects
        import proof
        import surreal as _s
        import transitions as _t

        mods = [effects, graphics, _s, _t, tracked, solid_mod()]
        say(effects=[dict(id=e["id"], stage=e["stage"], needs=e["needs"], fallback=e["fallback"], uses=proof.of(e["fn"], mods)) for e in FX.values()], transitions=[dict(id=t["id"], sec=t["sec"], uses=proof.of(t["fn"], mods)) for t in TR.values()])
    else:
        main()
