# ---------------------------------------------------------------------------
# Matchmoving: where the camera was, in three dimensions, and where the scene is.
#
#   solve(S)      features followed through the shot on the background only, then
#                 the camera's position and lens worked out from them (essential
#                 matrix, triangulation, a pose for every frame, bundle
#                 adjustment). A camera that only turns gets a rotation solve. The
#                 answer carries its own error in pixels; a poor one says so and
#                 nothing is built on it.
#   distance(S,t) how far every pixel is, tied to that camera when there is one.
#   floor / wall  planes found in the scene, for things to stand on or hang on.
#   planar(S,q)   a flat surface followed with a homography, held to its first
#                 frame so it cannot slide.
#   follow(S,p)   one point followed, checked forwards and backwards.
#
# Units: the performer (or the middle of the picture) stands at distance 1.
# World axes are the first frame's: x right, y down, z away.
# ---------------------------------------------------------------------------
import math

import cv2
import numpy as np

import nets
from core import blur, clamp, guided, luma, flt, up

TW = 800  # tracking width


class Space:
    kind, conf, err, why = None, 0.0, 99.0, ""
    f, W, H = 1.0, 0, 0
    R, T, pts, moved = None, None, None, 0.0

    def cam(self, X, t):
        """World positions in front of the camera of frame t."""
        t = int(clamp(t, 0, len(self.R) - 1))
        return np.asarray(X, np.float64).reshape(-1, 3) @ self.R[t].T + self.T[t]

    def project(self, X, t):
        c = self.cam(X, t)
        z = np.maximum(c[:, 2], 1e-3)
        return np.stack([c[:, 0] / z * self.f + self.W / 2, c[:, 1] / z * self.f + self.H / 2], 1), c[:, 2]

    def lift(self, x, y, z, t):
        """A picture position at a distance, back into the world."""
        c = np.array([(x - self.W / 2) * z / self.f, (y - self.H / 2) * z / self.f, z])
        return self.R[t].T @ (c - self.T[t])


# ----- following features ---------------------------------------------------------------

LK = dict(winSize=(21, 21), maxLevel=3, criteria=(cv2.TERM_CRITERIA_EPS | cv2.TERM_CRITERIA_COUNT, 24, 0.01))


def grays(S, w=TW):
    if getattr(S, "_gray", None) is None or S._gray[0].shape[1] != w:
        S._gray = [cv2.cvtColor(cv2.resize(f, (w, int(round(S.h * w / S.w))), interpolation=cv2.INTER_AREA), cv2.COLOR_BGR2GRAY) for f in S.f]
    return S._gray


def step(a, b, p, tol=0.8):
    """Points from picture a to picture b, kept only when they come back to where they started."""
    q, s1, _ = cv2.calcOpticalFlowPyrLK(a, b, p, None, **LK)
    r, s2, _ = cv2.calcOpticalFlowPyrLK(b, a, q, None, **LK)
    h, w = a.shape
    ok = (s1.ravel() == 1) & (s2.ravel() == 1) & (np.abs(p - r).reshape(-1, 2).max(1) < tol)
    x = q.reshape(-1, 2)
    return q, ok & (x[:, 0] > 3) & (x[:, 1] > 3) & (x[:, 0] < w - 4) & (x[:, 1] < h - 4)


def tracks(S, most=360):
    g = grays(S)
    h, w = g[0].shape
    keep = []
    for t in range(S.n):
        m = np.full((h, w), 255, np.uint8)
        if S._m is not None:
            m[cv2.dilate((cv2.resize(S._m[t], (w, h)) > 0.25).astype(np.uint8), np.ones((13, 13), np.uint8)) > 0] = 0
        m[:6] = m[-6:] = 0
        m[:, :6] = m[:, -6:] = 0
        keep.append(m)
    obs, ids, p, made = [], np.zeros(0, int), np.zeros((0, 1, 2), np.float32), 0
    for t in range(S.n):
        if t and len(p):
            q, ok = step(g[t - 1], g[t], p)
            x = q.reshape(-1, 2)
            ok &= keep[t][np.clip(x[:, 1].astype(int), 0, h - 1), np.clip(x[:, 0].astype(int), 0, w - 1)] > 0
            p, ids = q[ok], ids[ok]
        if len(p) < most * 0.7:
            m = keep[t].copy()
            for x, y in p.reshape(-1, 2):
                cv2.circle(m, (int(x), int(y)), 11, 0, -1)
            new = cv2.goodFeaturesToTrack(g[t], most - len(p), 0.006, 11, mask=m)
            if new is not None:
                p = np.concatenate([p, new.astype(np.float32)])
                ids = np.concatenate([ids, np.arange(made, made + len(new))])
                made += len(new)
        obs.append((ids.copy(), p.reshape(-1, 2).copy()))
    out = np.full((S.n, made, 2), np.nan, np.float64)
    for t, (i, x) in enumerate(obs):
        out[t, i] = x
    return out[:, (~np.isnan(out[..., 0])).sum(0) >= max(5, min(12, S.n // 4))]


# ----- the solve ------------------------------------------------------------------------

def both(O, a, b):
    k = ~np.isnan(O[a, :, 0]) & ~np.isnan(O[b, :, 0])
    return np.nonzero(k)[0]


def triangulate(O, idx, frames, P, X=None, tol=2.5):
    """Least-squares position of each track from the frames that saw it; kept only where every one of them agrees."""
    X = np.full((O.shape[1], 3), np.nan) if X is None else X
    for j in idx:
        fr = [t for t in frames if not np.isnan(O[t, j, 0])]
        if len(fr) < 2:
            continue
        if len(fr) > 9:
            fr = [fr[i] for i in np.linspace(0, len(fr) - 1, 9).astype(int)]
        A = np.concatenate([[O[t, j, 0] * P[t][2] - P[t][0], O[t, j, 1] * P[t][2] - P[t][1]] for t in fr])
        v = np.linalg.svd(A)[2][-1]
        if abs(v[3]) < 1e-9:
            continue
        x = v / v[3]
        bad = False
        for t in fr:
            q = P[t] @ x
            if q[2] <= 1e-3 or np.hypot(q[0] / q[2] - O[t, j, 0], q[1] / q[2] - O[t, j, 1]) > tol:
                bad = True
                break
        X[j] = np.nan if bad else x[:3]
    return X


def place_camera(O, X, K, t, guess):
    """Where the camera of frame t is, from the points already known. (R, T, middle error, share that agree) or None."""
    j = np.nonzero(~np.isnan(X[:, 0]) & ~np.isnan(O[t, :, 0]))[0]
    if len(j) < 10:
        return None
    try:
        if guess is not None:
            rv, tv = cv2.Rodrigues(guess[0])[0], guess[1].reshape(3, 1).copy()
            q = cv2.projectPoints(X[j], rv, tv, K, None)[0].reshape(-1, 2)
            e = np.linalg.norm(q - O[t, j], axis=1)
            k = e < max(6.0, 2.5 * np.median(e))
            if k.sum() < 8:
                return None
            _, rv, tv, inl = cv2.solvePnPRansac(X[j][k], O[t, j][k], K, None, rv, tv, useExtrinsicGuess=True, iterationsCount=160, reprojectionError=2.0, flags=cv2.SOLVEPNP_ITERATIVE)
        else:
            _, rv, tv, inl = cv2.solvePnPRansac(X[j], O[t, j], K, None, iterationsCount=300, reprojectionError=2.0)
        if inl is None or len(inl) < 8:
            return None
        rv, tv = cv2.solvePnPRefineLM(X[j], O[t, j], K, None, rv, tv) if len(inl) == len(j) else cv2.solvePnPRefineLM((X[j][k] if guess is not None else X[j])[inl.ravel()], (O[t, j][k] if guess is not None else O[t, j])[inl.ravel()], K, None, rv, tv)
    except cv2.error:
        return None
    e = np.linalg.norm(cv2.projectPoints(X[j], rv, tv, K, None)[0].reshape(-1, 2) - O[t, j], axis=1)
    return cv2.Rodrigues(rv)[0], tv.ravel(), float(np.median(np.minimum(e, 20))), float((e < 2.5).mean())


LENS = 0.06  # how hard an unclear lens is held near a normal one


def bundle(O, X, R, T, f, c, keys, steps=12):
    """Everything at once: lens, camera and points moved together until the picture agrees with them.

    Gauss-Newton with damping, taken to the bottom. Stopping early leaves the error in pixels looking
    small while the lens and the turn have quietly traded places, and what is stood in the room slides.
    """
    from scipy.sparse import csr_matrix
    seen = ~np.isnan(X[:, 0]) & ((~np.isnan(O[keys][..., 0])).sum(0) >= 3)
    J = np.nonzero(seen)[0]
    # The longest tracks, but never at one frame's expense: every frame keeps at least forty, or its end of the move drifts.
    long = J[np.argsort(-(~np.isnan(O[keys][:, J, 0])).sum(0))]
    pick = set(long[:180].tolist())
    for t in keys:
        pick.update(long[~np.isnan(O[t, long, 0])][:40].tolist())
    J = np.array(sorted(pick))
    if len(J) < 20:
        return X, R, T, f
    ki, pi = np.nonzero(~np.isnan(O[np.ix_(keys, J)][..., 0]))
    uv = O[np.ix_(keys, J)][ki, pi]
    nk, m = len(keys), len(ki)
    Rs, Ts, Ps, L = np.stack([R[t] for t in keys]), np.stack([T[t] for t in keys]).astype(float), X[J].copy(), math.log(f)
    # Some moves look almost the same through a wide or a long lens. Where the picture cannot say, an
    # ordinary lens is the better guess; where it can, this is too light to matter.
    usual, held = math.log(1.15 * 2 * c[0]), LENS ** 2 * m

    def look(Rs, Ts, Ps, L):
        rp = np.einsum("nij,nj->ni", Rs[ki], Ps[pi])
        q = rp + Ts[ki]
        z = np.maximum(q[:, 2], 1e-3)
        e = np.stack([q[:, 0], q[:, 1]], 1) / z[:, None] * math.exp(L) + np.array(c) - uv
        return rp, q, z, e

    def cost(e, s, L):
        return float((s * s * np.log1p((e ** 2).sum(1) / (s * s))).sum() + held * (L - usual) ** 2)

    rp, q, z, e = look(Rs, Ts, Ps, L)
    lam, row = 1e-3, np.arange(m)
    for _ in range(steps):
        s = max(0.12, 2.5 * float(np.median(np.linalg.norm(e, axis=1))))  # a track that slid along an edge has no say
        was = cost(e, s, L)
        w = 1 / (1 + (e ** 2).sum(1) / (s * s))
        F = math.exp(L)
        d = np.zeros((m, 2, 3))
        d[:, 0, 0] = d[:, 1, 1] = F / z
        d[:, 0, 2], d[:, 1, 2] = -F * q[:, 0] / z ** 2, -F * q[:, 1] / z ** 2
        turn = np.zeros((m, 3, 3))  # how q moves when the camera turns a little: -[rp]x
        turn[:, 0, 1], turn[:, 0, 2], turn[:, 1, 2] = rp[:, 2], -rp[:, 1], rp[:, 0]
        turn[:, 1, 0], turn[:, 2, 0], turn[:, 2, 1] = -rp[:, 2], rp[:, 1], -rp[:, 0]
        block = np.concatenate([F * q[:, :2, None] / z[:, None, None], d @ turn, d, d @ Rs[ki]], 2)  # m x 2 x (1+3+3+3)
        cols = np.concatenate([np.zeros((m, 1), int), 1 + 6 * ki[:, None] + np.arange(6), 1 + 6 * nk + 3 * pi[:, None] + np.arange(3)], 1)
        size = 1 + 6 * nk + 3 * len(J)
        A = csr_matrix(((block * np.sqrt(w)[:, None, None]).ravel(), (np.repeat(np.arange(2 * m), 10), np.repeat(cols, 2, 0).ravel())), (2 * m, size))
        N, g = (A.T @ A).toarray(), A.T @ (e * np.sqrt(w)[:, None]).ravel()
        N[0, 0] += held
        g[0] += held * (L - usual)
        done = False
        for _ in range(6):
            try:
                x = -np.linalg.solve(N + np.diag(lam * np.diag(N) + 1e-9), g)
            except np.linalg.LinAlgError:
                lam *= 10
                continue
            cam = x[1:1 + 6 * nk].reshape(nk, 6)
            R2 = np.stack([cv2.Rodrigues(v[:3])[0] @ r for v, r in zip(cam, Rs)])
            new = (R2, Ts + cam[:, 3:], Ps + x[1 + 6 * nk:].reshape(-1, 3), L + float(np.clip(x[0], -0.2, 0.2)))
            seenby = look(*new)
            now = cost(seenby[3], s, new[3])
            if now < was:
                (Rs, Ts, Ps, L), (rp, q, z, e) = new, seenby
                lam = max(lam / 8, 1e-9)
                done = was - now < 1e-5 * was
                break
            lam *= 6
        else:
            break
        if done:
            break
    R, T = list(R), list(T)
    for i, t in enumerate(keys):
        R[t], T[t] = Rs[i], Ts[i]
    return X, R, T, math.exp(L)


def parallax(O, a, b):
    """How far the scene is from being one flat sheet between two frames, in pixels: this is what a 3D solve needs."""
    j = both(O, a, b)
    if len(j) < 40:
        return 0.0
    p, q = O[a, j], O[b, j]
    Hm, inl = cv2.findHomography(p, q, cv2.RANSAC, 1.5)
    if Hm is None:
        return 0.0
    e = np.linalg.norm(cv2.perspectiveTransform(p[None], Hm)[0] - q, axis=1)
    return float(np.quantile(e, 0.7))


def start_pair(O, n):
    """Two frames far enough apart to see depth and close enough to share most of what they see."""
    best = (0, 0, 0, 0)
    for a in range(0, max(1, n - 4), max(1, n // 14)):
        for g in (5, 8, 12, 17, 24, 34):
            b = a + g
            if b >= n:
                break
            m = len(both(O, a, b))
            if m < 50:
                break
            p = parallax(O, a, b)
            v = min(p, 5.0) * min(1.0, m / 110)
            if v > best[0]:
                best = (v, a, b, p)
    return best


def solve_moving(O, w, h, n):
    c = (w / 2, h / 2)
    v, a, b, par = start_pair(O, n)
    if v < 0.9:
        return None, par
    j = both(O, a, b)
    p, q = O[a, j], O[b, j]
    tries = []
    for k in (0.72, 0.86, 1.0, 1.2, 1.45, 1.8, 2.3):
        K = np.array([[k * w, 0, c[0]], [0, k * w, c[1]], [0, 0, 1.0]])
        E, inl = cv2.findEssentialMat(p, q, K, cv2.USAC_MAGSAC, 0.999, 1.0)
        if E is None or E.shape != (3, 3):
            continue
        m, R, t, inl = cv2.recoverPose(E, p, q, K, mask=inl)
        ok = inl.ravel() > 0
        if ok.sum() < max(24, 0.35 * len(j)):
            continue
        P = {a: K @ np.eye(3, 4), b: K @ np.hstack([R, t])}
        X = triangulate(O, j[ok], [a, b], P)
        e, last = [], (np.eye(3), np.zeros(3))
        for u in np.unique(np.linspace(a, b, 5).astype(int))[1:-1]:
            r = place_camera(O, X, K, u, None)
            e.append(6.0 if r is None else r[2] + 2 * (1 - r[3]))
        tries.append((float(np.mean(e)) * (1 + 0.05 * abs(math.log(k / 1.15))) + (1 - ok.mean()), k * w, R, t.ravel(), X))
    if not tries:
        return None, par
    _, f, Rb, Tb, X = min(tries, key=lambda x: x[0])
    R, T = [None] * n, [None] * n
    err, ok = np.full(n, 99.0), np.zeros(n)
    R[a], T[a], R[b], T[b] = np.eye(3), np.zeros(3), Rb, Tb
    err[a] = err[b] = 1.0
    ok[a] = ok[b] = 1.0
    KK = lambda: np.array([[f, 0, c[0]], [0, f, c[1]], [0, 0, 1.0]])
    PP = lambda ts: {t: KK() @ np.hstack([R[t], T[t][:, None]]) for t in ts}

    def tidy(steps=12, tol=2.2):
        nonlocal X, R, T, f
        reg = [t for t in range(n) if R[t] is not None]
        keys = [reg[i] for i in np.unique(np.linspace(0, len(reg) - 1, min(len(reg), 18 if steps > 20 else 12)).astype(int))]
        X, R, T, f = bundle(O, X, R, T, f, c, keys, steps)
        f = clamp(f, 0.55 * w, 3.5 * w)
        X = triangulate(O, np.nonzero((~np.isnan(O[keys][..., 0])).sum(0) >= 2)[0], keys, PP(keys), None, tol)
        for t in reg:
            r = place_camera(O, X, KK(), t, (R[t], T[t]))
            if r:
                R[t], T[t], err[t], ok[t] = r

    order = sorted((t for t in range(n) if t not in (a, b)), key=lambda t: (not a < t < b, min(abs(t - a), abs(t - b))))
    since = 0
    for t in order:
        near = min((u for u in range(n) if R[u] is not None), key=lambda u: abs(u - t))
        r = place_camera(O, X, KK(), t, (R[near], T[near]))
        if r is None or r[2] > 6:
            continue
        R[t], T[t], err[t], ok[t] = r
        since += 1
        if since % 3 == 0:
            reg = [u for u in range(n) if R[u] is not None and abs(u - t) < 30]
            new = np.nonzero(np.isnan(X[:, 0]) & ((~np.isnan(O[reg][..., 0])).sum(0) >= 4))[0]
            X = triangulate(O, new, reg, PP(reg), X, 2.0)
        if since in (n // 4, n // 2, (3 * n) // 4):
            tidy()
    reg = [t for t in range(n) if R[t] is not None]
    if len(reg) < 0.85 * n:
        return None, par
    # Points that sat on the edge between two things slid along it. Each pass keeps only what agrees better than the last.
    tidy(60, 1.2)
    tidy(60, 0.6)
    tidy(60, 0.6)
    # A few frames nothing could be placed for (a flash, a wipe) sit between their neighbours.
    for t in range(n):
        if R[t] is None:
            u = min(reg, key=lambda u: abs(u - t))
            R[t], T[t] = R[u].copy(), T[u].copy()
    return dict(f=f, R=R, T=T, X=X, err=float(np.median(err[reg])), ok=float(np.mean(ok[reg])) * len(reg) / n), par


def solve_turning(O, w, h, n):
    """A camera on the spot: every feature is a direction, and each frame is the turn that best carries the known ones."""
    c = np.array([w / 2, h / 2])

    def run(f):
        D = np.full((O.shape[1], 3), np.nan)
        cnt = np.zeros(O.shape[1])
        Rs, errs = [], []
        for t in range(n):
            s = np.nonzero(~np.isnan(O[t, :, 0]))[0]
            d = np.concatenate([(O[t, s] - c) / f, np.ones((len(s), 1))], 1)
            d /= np.linalg.norm(d, axis=1, keepdims=True)
            k = ~np.isnan(D[s, 0])
            if t == 0:
                R = np.eye(3)
            elif k.sum() < 8:
                R = Rs[-1]
                errs.append(9.0)
            else:
                A, B = D[s][k], d[k]
                wt = np.ones(len(A))
                for _ in range(6):
                    U, _s, Vt = np.linalg.svd((A * wt[:, None]).T @ B)
                    R = Vt.T @ np.diag([1, 1, np.linalg.det(Vt.T @ U.T)]) @ U.T
                    e = np.linalg.norm(A @ R.T - B, axis=1) * f
                    wt = 1 / (1 + (e / 1.2) ** 2)
                errs.append(float(np.median(e)))
            Rs.append(R)
            back = d @ R
            new = np.isnan(D[s, 0])
            D[s[new]] = back[new]
            D[s[~new]] = (D[s[~new]] * cnt[s[~new], None] + back[~new]) / (cnt[s[~new], None] + 1)
            cnt[s] += 1
        return Rs, float(np.mean(errs)) if errs else 0.0

    best = min(((run(k * w), k * w) for k in (0.8, 1.15, 1.7)), key=lambda x: x[0][1])
    return best[0][0], best[1], best[0][1]


def solve(S):
    """Fill in S's Space. Slow part (2-8 s a shot), so only effects that stand in the scene ask for it."""
    sp = Space()
    sp.W, sp.H = S.w, S.h
    n = S.n
    O = tracks(S)
    w, h = TW, grays(S)[0].shape[0]
    k = S.w / w
    many = float(np.median((~np.isnan(O[..., 0])).sum(1))) if O.shape[1] else 0
    if many < 30:
        sp.why = "too little of the room is in focus to work the camera out"
        return sp
    m, par = solve_moving(O, w, h, n) if n >= 10 else (None, 0)
    if m and m["err"] < 1.6 and m["ok"] > 0.5:
        sp.kind, sp.f, sp.R, sp.T, sp.err = "solved", m["f"] * k, [np.array(r) for r in m["R"]], [np.array(t) for t in m["T"]], m["err"] * k
        X = m["X"][~np.isnan(m["X"][:, 0])]
        # The world is told from the first frame, wherever the solve began.
        R0, T0 = sp.R[0].copy(), sp.T[0].copy()
        X = X @ R0.T + T0
        sp.T = [t - r @ R0.T @ T0 for r, t in zip(sp.R, sp.T)]
        sp.R = [r @ R0.T for r in sp.R]
        X = X[X[:, 2] > 0]
        s = 1 / max(1e-6, float(np.quantile(X[:, 2], 0.35)))
        sp.pts, sp.T = X * s, [t * s for t in sp.T]
        sp.moved = float(max(np.linalg.norm(-r.T @ t) for r, t in zip(sp.R, sp.T)))
        sp.conf = round(clamp((1.7 - m["err"]) / 0.9) * clamp((m["ok"] - 0.45) / 0.3) * clamp(par / 1.6), 3)
        jump = [np.linalg.norm(sp.T[t + 1] - 2 * sp.T[t] + sp.T[t - 1]) for t in range(1, n - 1)]
        if jump and np.quantile(jump, 0.97) > 0.09:  # a camera has weight; a bad solve jumps
            sp.conf, sp.why = 0.0, "the camera's path does not hold together in this shot"
        if sp.conf >= 0.35:
            return sp
    R, f, e = solve_turning(O, w, h, n)
    if e < 1.3:
        sp.kind, sp.f, sp.R, sp.T, sp.err, sp.pts, sp.moved = "turning", f * k, R, [np.zeros(3)] * n, e * k, None, 0.0
        sp.conf = round(clamp((1.5 - e) / 0.9), 3)
        sp.why = ""
        return sp
    sp.kind, sp.conf = None, 0.0
    sp.why = sp.why or "the camera moves in a way that could not be worked out from this shot"
    return sp


# ----- distance -------------------------------------------------------------------------

def _near(S):
    """Relative nearness for the whole shot, brought to one scale so it cannot pump."""
    if getattr(S, "_nr", None) is None:
        every = 2 if S.n > 8 else 1
        ks = sorted({*range(0, S.n, every), S.n - 1})
        maps, prev = {}, None
        for t in ks:
            d = nets.nearness(S.f[t]).astype(np.float32)
            if prev is not None:
                a, b = d[::4, ::4].ravel(), prev[::4, ::4].ravel()
                wt = np.ones_like(a)
                for _ in range(4):
                    ma, mb = np.average(a, weights=wt), np.average(b, weights=wt)
                    g = clamp(float((wt * (a - ma) * (b - mb)).sum() / max((wt * (a - ma) ** 2).sum(), 1e-6)), 0.7, 1.4)
                    r = np.abs((a - ma) * g + mb - b)
                    wt = 1 / (1 + (r / max(np.median(r) * 2, 1e-4)) ** 2)
                d = np.maximum((d - ma) * g + mb, 0)
            maps[t] = prev = d
        S._nr = [maps[t] if t in maps else 0.5 * (maps[t - 1] + maps[min(t + 1, ks[-1])]) for t in range(S.n)]
    return S._nr


def _scale(S):
    """Turn nearness into distance: against the solved points when the camera moved, else with the performer at 1."""
    if getattr(S, "_zs", None) is None:
        nr = _near(S)
        sp = S.space()
        h, w = nr[0].shape
        fit = None
        if sp.kind == "solved":
            xs, ys = [], []
            for t in range(0, S.n, max(1, S.n // 8)):
                uv, z = sp.project(sp.pts, t)
                i, j = (uv[:, 0] / S.w * w).astype(int), (uv[:, 1] / S.h * h).astype(int)
                k = (i >= 0) & (j >= 0) & (i < w) & (j < h) & (z > 0.05)
                xs.append(nr[t][j[k], i[k]])
                ys.append(1 / z[k])
            x, y = np.concatenate(xs), np.concatenate(ys)
            wt = np.ones_like(x)
            for _ in range(8):
                mx, my = np.average(x, weights=wt), np.average(y, weights=wt)
                a = (wt * (x - mx) * (y - my)).sum() / max((wt * (x - mx) ** 2).sum(), 1e-9)
                r = np.abs((x - mx) * a + my - y)
                wt = 1 / (1 + (r / max(np.median(r) * 1.5, 1e-4)) ** 2)
            # A fit that makes the whole room one flat card is not a fit.
            lo, hi = np.quantile(np.concatenate([m.ravel()[::7] for m in nr[:: max(1, S.n // 6)]]), [0.05, 0.95])
            if a > 0 and np.corrcoef(x, y)[0, 1] > 0.35 and (a * hi + my - a * mx) > 1.9 * max(a * lo + my - a * mx, 0.02):
                fit = (float(a), float(my - a * mx))
        mid = []
        for t in range(0, S.n, max(1, S.n // 6)):
            if S._m is not None and (S._m[t] > 0.6).mean() > 0.01:
                m = cv2.resize(S._m[t], (w, h)) > 0.6
                if m.any():
                    mid.append(float(np.median(nr[t][m])))
        who = float(np.median(mid)) if mid else float(np.quantile(nr[0], 0.75))
        if fit is None:
            fit = (0.97 / max(who, 1e-4), 0.03)
        # The performer stands at distance 1; the solve is resized to agree.
        s = max(fit[0] * who + fit[1], 0.05)
        if sp.kind == "solved":
            sp.T, sp.pts = [t * s for t in sp.T], sp.pts * s
            sp.moved *= s
        S._zs = (fit[0] / s, fit[1] / s)
    return S._zs


def distance(S, t, full=True):
    """How far away everything is at frame t. 1 = the performer. Edges follow the picture's own."""
    t = int(clamp(t, 0, S.n - 1))
    a, b = _scale(S)
    c = getattr(S, "_zc", None)
    if c is None:
        c = S._zc = {}
    if (t, full) not in c:
        if len(c) > 12:
            c.clear()
        inv = _near(S)[t] * a + b
        lo, hi = 0.02, 8.0
        inv = np.clip(inv, lo, hi)
        if full:
            w2, h2 = S.w // 2, S.h // 2
            g = luma(flt(cv2.resize(S.f[t], (w2, h2), interpolation=cv2.INTER_AREA)))
            top = float(inv.max())
            inv = up(guided(cv2.resize(inv, (w2, h2)) / top, g, 7, 4e-4), S.w, S.h) * top
        c[(t, full)] = 1 / np.clip(inv, lo, hi)
    return c[(t, full)]


def normals(S, t):
    """Which way each surface faces (x right, y down, z away), from the distance map. Smooth: for light, not for edges."""
    sp = S.space()
    z = blur(distance(S, t, False), 1.6)
    h, w = z.shape
    f = (sp.f if sp.kind else 1.2 * S.w) * w / S.w
    X = (np.arange(w)[None] - w / 2) * z / f
    Y = (np.arange(h)[:, None] - h / 2) * z / f
    P = np.stack([X, Y, z], -1).astype(np.float32)
    nrm = np.cross(cv2.Sobel(P, cv2.CV_32F, 1, 0, ksize=5), cv2.Sobel(P, cv2.CV_32F, 0, 1, ksize=5))
    nrm /= np.linalg.norm(nrm, axis=-1, keepdims=True) + 1e-9
    nrm = np.where(nrm[..., 2:] > 0, -nrm, nrm)  # facing the lens
    nrm = cv2.GaussianBlur(nrm, (0, 0), 1.4)
    return nrm / (np.linalg.norm(nrm, axis=-1, keepdims=True) + 1e-9), P


# ----- surfaces -------------------------------------------------------------------------

def surface(S, t, kind="floor"):
    """
    A flat surface in the scene at frame t: (a point on it, its normal, share of its area that agrees), in
    the world's own axes. None when there is no such surface to stand on or hang from.
    """
    sp = S.space()
    if not sp.kind:
        return None
    z = distance(S, t, False)
    h, w = z.shape
    f = sp.f * w / S.w
    yy, xx = np.mgrid[0:h, 0:w]
    ok = z < 12
    if S._m is not None:
        ok &= cv2.dilate((cv2.resize(S._m[t], (w, h)) > 0.2).astype(np.uint8), np.ones((9, 9), np.uint8)) == 0
    ok &= (yy > h * 0.6) if kind == "floor" else (yy < h * 0.75)
    j, i = np.nonzero(ok)
    if len(j) < 400:
        return None
    r = np.random.default_rng(3)
    s = r.choice(len(j), min(2600, len(j)), replace=False)
    Z = z[j[s], i[s]]
    P = np.stack([(i[s] - w / 2) * Z / f, (j[s] - h / 2) * Z / f, Z], 1)
    best = None
    for _ in range(500):
        a, b, c = P[r.choice(len(P), 3, replace=False)]
        nn = np.cross(b - a, c - a)
        L = np.linalg.norm(nn)
        if L < 1e-6:
            continue
        nn = nn / L
        if kind == "floor":
            nn = nn if nn[1] < 0 else -nn
            if nn[1] > -0.78:
                continue
        else:
            nn = nn if nn[2] < 0 else -nn
            if abs(nn[1]) > 0.35 or nn[2] > -0.25:
                continue
        d = np.abs((P - a) @ nn) / np.maximum(P[:, 2], 0.2)
        v = float((d < 0.035).mean())
        if best is None or v > best[2]:
            best = (a, nn, v)
    if best is None or best[2] < 0.22:
        return None
    a, nn, v = best
    near = P[np.abs((P - a) @ nn) / np.maximum(P[:, 2], 0.2) < 0.035]
    c = near.mean(0)
    nn2 = np.linalg.svd(near - c, full_matrices=False)[2][-1]
    nn2 = nn2 if nn2 @ nn > 0 else -nn2
    R, T = sp.R[t], sp.T[t]
    return R.T @ (c - T), R.T @ nn2, v


# ----- a flat surface and a point, followed -----------------------------------------------

def planar(S, quad, t0=0):
    """
    Follow a flat patch: a homography per frame from frame t0 to it, and how far to trust it.
    Features are re-found as they are lost, and the patch is checked against its own first
    picture every few frames, so it holds still instead of creeping.
    """
    g = grays(S)
    k = TW / S.w
    q0 = (np.asarray(quad, np.float32) * k).reshape(-1, 1, 2)
    h, w = g[0].shape
    Hs = {t0: np.eye(3)}
    trust = {t0: 1.0}

    def find(t, H, have):
        area = np.zeros((h, w), np.uint8)
        cv2.fillConvexPoly(area, cv2.perspectiveTransform(q0, H).astype(np.int32), 255)
        if S._m is not None:
            area[cv2.dilate((cv2.resize(S._m[t], (w, h)) > 0.2).astype(np.uint8), np.ones((11, 11), np.uint8)) > 0] = 0
        for x, y in have.reshape(-1, 2):
            cv2.circle(area, (int(x), int(y)), 6, 0, -1)
        p = cv2.goodFeaturesToTrack(g[t], 240, 0.004, 6, mask=area)
        return np.zeros((0, 1, 2), np.float32) if p is None else p.astype(np.float32)

    for way in (1, -1):
        H, p = np.eye(3), find(t0, np.eye(3), np.zeros((0, 1, 2)))
        ref = p.copy()
        t = t0 + way
        while 0 <= t < S.n:
            good = 0.0
            if len(p) >= 8:
                q, ok = step(g[t - way], g[t], p)
                if ok.sum() >= 8:
                    M, inl = cv2.findHomography(ref[ok], q[ok], cv2.RANSAC, 1.6)
                    if M is not None and abs(np.linalg.det(M[:2, :2])) > 1e-3:
                        il = inl.ravel() > 0
                        good = float(il.mean())
                        H, p, ref = M, q[ok][il], ref[ok][il]
            if good and (t - t0) % 6 == 0:  # hold it to the first picture
                back = cv2.warpPerspective(g[t], np.linalg.inv(H), (w, h))
                fp = find(t0, np.eye(3), np.zeros((0, 1, 2)))
                if len(fp) >= 12:
                    q, ok = step(g[t0], back, fp, 1.2)
                    if ok.sum() >= 12:
                        M, inl = cv2.findHomography(fp[ok], q[ok], cv2.RANSAC, 1.5)
                        if M is not None and inl.mean() > 0.6 and np.abs(cv2.perspectiveTransform(q0, M) - q0).max() < 12:
                            H = H @ M
                            ref = cv2.perspectiveTransform(p.astype(np.float32), np.linalg.inv(H)).astype(np.float32)
            if len(p) < 90:
                new = find(t, H, p)
                if len(new):
                    p = np.concatenate([p, new])
                    ref = np.concatenate([ref, cv2.perspectiveTransform(new, np.linalg.inv(H)).astype(np.float32)])
            Hs[t], trust[t] = H / H[2, 2], good
            t += way
    s = np.diag([1 / k, 1 / k, 1.0])
    out = [s @ Hs[t] @ np.linalg.inv(s) for t in range(S.n)]
    # No hand jitter from the solver: corners eased over three frames, then turned back into the move.
    c0 = np.asarray(quad, np.float64).reshape(-1, 1, 2)
    C = np.stack([cv2.perspectiveTransform(c0, H).reshape(-1, 2) for H in out])
    if S.n > 4:
        pad = np.concatenate([C[:1], C, C[-1:]])
        C = pad[:-2] * 0.25 + pad[1:-1] * 0.5 + pad[2:] * 0.25
    out = [cv2.getPerspectiveTransform(c0.reshape(-1, 2).astype(np.float32), c.astype(np.float32)) for c in C] if len(c0) == 4 else out
    v = np.array([trust[t] for t in range(S.n)])
    # A patch that folds, flips or changes size wildly is not that wall any more, whatever the features say.
    a0 = abs(cv2.contourArea(C[t0].astype(np.float32)))
    for t in range(S.n):
        a = abs(cv2.contourArea(C[t].astype(np.float32)))
        if not cv2.isContourConvex(C[t].astype(np.float32)) or not 0.3 < a / max(a0, 1) < 3.4:
            v[t] = 0
    # Once lost it stays lost, going away from the frame it was found in.
    for way in (1, -1):
        gone, t = 0, t0
        while 0 <= t < S.n:
            gone = gone + 1 if v[t] < 0.35 else 0
            if gone >= 3:
                v[t:] = 0 if way > 0 else v[t:]
                if way < 0:
                    v[:t + 1] = 0
                break
            t += way
    v = cv2.GaussianBlur((v > 0.35).astype(np.float32)[None] * np.clip(v[None] / 0.6, 0, 1).astype(np.float32), (0, 0), 1.6)[0] if S.n > 4 else v
    return out, round(float(np.mean(v)), 3), v


def follow(S, x, y, t0=0, r=0.03):
    """One place on something, followed by the features round it. Returns (n,3): x, y, how sure."""
    g = grays(S)
    k = TW / S.w
    h, w = g[0].shape
    out = np.zeros((S.n, 3), np.float32)
    out[t0] = (x, y, 1)
    rad = max(9, r * w)
    for way in (1, -1):
        cx, cy, sure, t = x * k, y * k, 1.0, t0 + way
        while 0 <= t < S.n:
            m = np.zeros((h, w), np.uint8)
            cv2.circle(m, (int(cx), int(cy)), int(rad), 255, -1)
            p = cv2.goodFeaturesToTrack(g[t - way], 40, 0.005, 3, mask=m)
            now = 0.0
            if p is not None and len(p) >= 4:
                q, ok = step(g[t - way], g[t], p.astype(np.float32))
                if ok.sum() >= 4:
                    d = (q - p)[ok].reshape(-1, 2)
                    mv = np.median(d, 0)
                    now = float((np.abs(d - mv).max(1) < 1.5).mean())
                    cx, cy = cx + mv[0], cy + mv[1]
            sure = sure * 0.9 + now * 0.1 if now else sure * 0.7
            out[t] = (cx / k, cy / k, sure)
            t += way
    return out


# ----- the body ---------------------------------------------------------------------------

def people(S, t):
    """A box for each person at frame t: one per piece of the cut-out, split where two faces share a piece."""
    if S._m is None:
        return []
    m = (S._m[t] > 0.5).astype(np.uint8)
    h, w = m.shape
    n, lab, st, _ = cv2.connectedComponentsWithStats(m, connectivity=8)
    heads = []
    try:
        import faces as F
        if F.ready():
            heads = [b for b in F.find(S.f[t], 0.7) if b[3] > 0.05]
    except Exception:
        pass
    out = []
    for i in range(1, n):
        x, y, bw, bh, a = st[i]
        if a < 0.012 * w * h:
            continue
        mine = sorted([b for b in heads if x / w <= b[0] + b[2] / 2 <= (x + bw) / w and y / h - 0.05 <= b[1] + b[3] / 2 <= (y + bh) / h], key=lambda b: b[0])
        if len(mine) < 2:
            out.append((x / w, y / h, (x + bw) / w, (y + bh) / h))
            continue
        cuts = [x / w] + [(p[0] + p[2] + q[0]) / 2 for p, q in zip(mine, mine[1:])] + [(x + bw) / w]
        for b, l, r in zip(mine, cuts, cuts[1:]):
            reach = b[2] * 1.4  # an arm may cross in front of the other one
            out.append((max(x / w, l - reach), max(0, b[1] - b[3] * 0.4), min((x + bw) / w, r + reach), (y + bh) / h))
    return [(a * S.w, b * S.h, c * S.w, d * S.h) for a, b, c, d in sorted(out)][:4]


def body(S):
    """Joints of the main performer through the shot: (n, 133, 3), in picture pixels, steadied. None when nobody's body can be read."""
    if getattr(S, "_body", None) is None:
        S._body = False
        if S._m is None or not nets.have("pose"):
            return None
        ks = sorted({*range(0, S.n, 2), S.n - 1})
        got, last = {}, None
        for t in ks:
            bs = people(S, t) or ([last] if last else [])
            if not bs:
                continue
            ps = [nets.joints(S.f[t], b) for b in bs]
            if last is None:
                j = int(np.argmax([p[:17, 2].clip(0, 1).mean() * math.sqrt((b[2] - b[0]) * (b[3] - b[1])) for p, b in zip(ps, bs)]))
            else:
                j = int(np.argmin([np.hypot((b[0] + b[2]) / 2 - (last[0] + last[2]) / 2, b[1] - last[1]) for b in bs]))
            last = bs[j]
            got[t] = ps[j]
        if len(got) >= max(2, len(ks) * 0.6):
            T = np.array(sorted(got))
            P = np.stack([got[t] for t in T])
            out = np.stack([np.stack([np.interp(np.arange(S.n), T, P[:, j, c]) for c in range(3)], 1) for j in range(133)], 1)
            if S.n > 4:
                for _ in range(2):
                    pad = np.concatenate([out[:1], out, out[-1:]])
                    wt = np.clip(pad[..., 2:], 0.02, 1)
                    s = (pad[..., :2] * wt)
                    out[..., :2] = (s[:-2] * 0.5 + s[1:-1] + s[2:] * 0.5) / (wt[:-2] * 0.5 + wt[1:-1] + wt[2:] * 0.5)
            S._body = out.astype(np.float32)
    return None if S._body is False else S._body


def moves(S):
    """How hard the performer moves at each frame (0-1 of a frame width a second), hands counting most. What a motion-triggered effect listens to."""
    if getattr(S, "_mv", None) is None:
        b = body(S)
        if b is None:
            v = np.array([np.hypot(*S.vel(t)) for t in range(S.n)]) * S.fps / S.w if S._m is not None else np.zeros(S.n)
        else:
            j = b[:, [5, 6, 7, 8, 9, 10, 9, 10]]
            d = np.linalg.norm(np.gradient(j[..., :2], axis=0), axis=-1) * (j[..., 2] > 0.35)
            if S._cam is not None:  # the camera's own move is not the performer's
                d = np.maximum(0, d - np.array([np.hypot(*(S.cam(min(t + 1, S.n - 1), t)[:2, 2])) for t in range(S.n)])[:, None])
            v = np.sort(d, 1)[:, -3:].mean(1) * S.fps / S.w
        S._mv = cv2.GaussianBlur(v.astype(np.float32)[None], (0, 0), 1.2)[0]
    return S._mv


def flat_place(S, t0=0):
    """The best empty stretch of wall for something to be put on: four corners at frame t0, lying in the wall's own perspective, or None."""
    sp = S.space()
    W, H = S.w, S.h
    busy = np.zeros((90, 160), np.float32)
    if S._m is not None:
        for t in range(0, S.n, max(1, S.n // 10)):
            busy = np.maximum(busy, cv2.resize(S._m[t], (160, 90)))
    g = cv2.resize(grays(S)[t0], (160, 90))
    edge = np.abs(cv2.Laplacian(g, cv2.CV_32F))
    wall = surface(S, t0, "wall") if sp.kind and nets.have("depth") else None
    z = cv2.resize(distance(S, t0, False), (160, 90)) if nets.have("depth") else np.full((90, 160), 1.5, np.float32)
    off = np.zeros((90, 160), np.float32)
    if wall:
        c, nn, _ = wall
        yy, xx = np.mgrid[0:90, 0:160]
        P = np.stack([(xx - 80) * z / (sp.f * 160 / W), (yy - 45) * z / (sp.f * 160 / W), z], -1)
        c1, n1 = sp.cam(c, t0)[0], sp.R[t0] @ nn
        off = np.clip(np.abs((P - c1) @ n1) / np.maximum(z, 0.2) / 0.08, 0, 1)
    best = None
    for bw in (100, 80, 64, 48):
        for bh in (44, 34, 26):
            for y in range(4, 62 - bh + 14, 6):
                for x in range(4, 156 - bw, 8):
                    b = busy[y:y + bh, x:x + bw]
                    if b.mean() > 0.5:
                        continue
                    s = (bw * bh) ** 0.5 / 66 - b.mean() * 0.9 - edge[y:y + bh, x:x + bw].mean() / 60 - off[y:y + bh, x:x + bw].mean() * 1.4 - (0.6 if g[y:y + bh, x:x + bw].mean() > 215 else 0.5 if g[y:y + bh, x:x + bw].mean() < 26 else 0) - min(0.8, z[y:y + bh, x:x + bw].std() / z[y:y + bh, x:x + bw].mean() * (0.4 if wall else 1.6)) - abs(y + bh / 2 - 36) / 160
                    if best is None or s > best[0]:
                        best = (s, x, y, bw, bh)
    if best is None:
        return None
    _, x, y, bw, bh = best
    x0, y0, x1, y1 = x / 160 * W, y / 90 * H, (x + bw) / 160 * W, (y + bh) / 90 * H
    if wall:
        # A true rectangle on that wall, not a rectangle on the screen.
        c, nn, _ = wall
        c1, n1 = sp.cam(c, t0)[0], sp.R[t0] @ nn

        def on(px, py):
            d = np.array([(px - W / 2) / sp.f, (py - H / 2) / sp.f, 1.0])
            return d * float(c1 @ n1) / float(d @ n1)
        mid = on((x0 + x1) / 2, (y0 + y1) / 2)
        upv = np.array([0, 1.0, 0]) - n1 * n1[1]
        upv /= np.linalg.norm(upv)
        rt = np.cross(upv, -n1)
        rt = rt if rt[0] > 0 else -rt
        ww = np.linalg.norm(on(x1, (y0 + y1) / 2) - on(x0, (y0 + y1) / 2)) / 2 * 0.94
        hh = np.linalg.norm(on((x0 + x1) / 2, y1) - on((x0 + x1) / 2, y0)) / 2 * 0.94
        q = np.array([mid - rt * ww - upv * hh, mid + rt * ww - upv * hh, mid + rt * ww + upv * hh, mid - rt * ww + upv * hh])
        if (q[:, 2] > 0.1).all():
            p = q[:, :2] / q[:, 2:] * sp.f + [W / 2, H / 2]
            if (p[:, 0] > -W * 0.05).all() and (p[:, 0] < W * 1.05).all() and (p[:, 1] > -H * 0.08).all() and (p[:, 1] < H * 0.95).all():
                return p.astype(np.float32)
    return np.float32([(x0, y0), (x1, y0), (x1, y1), (x0, y1)])
