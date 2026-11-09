# Getting off the Vercel limit — diagnosis, free hosting, and a usage-reduction plan

Status as measured on 2026-11-04: `https://ultimate-assistant-os.vercel.app` returns **HTTP 402 Payment Required**.
The latest deployment is `● Ready` (built 17h ago), so the code is fine — Vercel is refusing to *serve* it.

---

## 1. What actually happened

Vercel Hobby has **no billing cycle**. When an included resource is exhausted, the Hobby docs say you
"will have to wait until 30 days have passed before you can use the feature again." A 402 is how that
pause is served to visitors. Nothing is broken; nothing was deleted.

Included Hobby allowance (per 30 days), from <https://vercel.com/docs/plans/hobby>:

| Meter | Hobby included | What burns it in this repo |
|---|---|---|
| Fast Data Transfer | **100 GB** | proxied TomTom tiles, 10.9 MB of `/public` assets, streamed AI responses |
| Function Invocations | 1,000,000 | 2 s polling loops, middleware on static files |
| Active CPU | 4 CPU-hrs | AI proxy routes (`maxDuration` up to 300 s) |
| Provisioned Memory | 360 GB-hrs | same — long AI streams |
| CDN Requests | 1,000,000 | every page + asset request |
| Image Transformations | 5,000 | **not used** — this app has zero `next/image` usage, so this is not your limit |

### Where to read the real number

1. <https://vercel.com/legacymiles-projects/~/usage> — the six meters above. Whichever shows **100 %** is your limit.
2. Project → **Observability → Requests** — sort by *Data Transfer* for the top routes.
3. Project → **Logs** (only 1 h retained on Hobby, so look now, not later).

### Code-level ranking of what most likely did it

Confirmed by reading the source, in order of suspicion:

1. **`src/app/api/gods-eye/traffic/[z]/[x]/[y]/route.ts`** — proxies TomTom PNG tiles with
   `cache: "no-store"` and responds `Cache-Control: private, max-age=120`. `private` means **Vercel's
   CDN can never cache it**, so every tile on the globe is a fresh function invocation that streams a
   PNG out of `iad1`. 100 GB ÷ ~25 KB ≈ **4 million tiles**. A panned/zoomed globe at 60 fps of tiles
   gets there.
2. **Polling.** The loud-looking 2 000 ms intervals in `GodsEyeView.tsx` are **local only** — `pull`
   reads `engineRef.nearbyContacts()` and `write` calls `history.replaceState`. They cost nothing on
   the server. The actual network polling is `src/lib/gods-eye/globe.ts` (`POLL_MS`: flights 30 s,
   military 20 s, vessels 60 s, quakes 120 s, cctv 30 min), which is ~360 requests/hour per open tab
   with those layers on. `LiveCam.tsx` polls CCTV **directly from the agency hosts**, so those bytes
   never touch Vercel. The cost here is invocations plus a Supabase round trip per poll (see 4), not
   bandwidth — and it kept running with the tab in the background.
3. **`public/models/opponent.glb` (2.79 MB), `public/reveal/demo-base.png` (2.61 MB),
   `public/reveal/demo-reveal.png` (2.51 MB), `public/essentia/essentia-wasm.wasm` (1.9 MB)** —
   10.9 MB total. Vercel serves `/public` with `max-age=0`, so a full demo load re-downloads ~10 MB.
   100 GB ÷ 10 MB ≈ **10 000 loads**.
4. **`src/middleware.ts` matches those assets.** The matcher excludes `_next/static`, `_next/image`,
   and `svg|png|jpg|jpeg|gif|webp` — but **not** `.glb`, `.wasm`, `.js`, or `.json`. So
   `/models/opponent.glb`, `/essentia/essentia-wasm.web.js` and `/gods-eye/*.json` each run middleware,
   which calls `supabase.auth.getUser()` — a network round trip — just to hand back a static file.
   That is invocations *and* Fluid CPU *and* added latency on bytes that should be free.
5. **AI proxy routes** (`maxDuration` 60–300 s). These are the only thing that meaningfully touch the
   4 CPU-hour / 360 GB-hour meters. A 120 s stream holding 1 GB ≈ 0.033 GB-hours, so ~10 800 of them
   would exhaust provisioned memory.
6. **`Cache-Control: private, max-age=10`** on `src/app/api/gods-eye/[feed]/route.ts` — same defect as
   (1): it has a proper server-side TTL already, then throws away CDN caching at the response.

**Not a factor:** `next/image` (none used), so Image Transformations is untouched.

---

## 2. The free way to ship from GitHub without Vercel

### What does *not* work for this app (checked, with reasons)

| Option | Why it fails here |
|---|---|
| **Netlify free** | Since Sep 2025 the free plan is **300 credits/month**; web bandwidth costs 20 credits/GB ≈ **15 GB**, or ~20 production deploys. Strictly worse than Vercel's 100 GB. |
| **Cloudflare Workers / Pages free** | **10 ms CPU per request** on the free plan. This app does SSR, `pdf-parse`, `mammoth`, and 300 s AI streams — it will 1102 (`exceeded CPU`) immediately. Fine for a static site, wrong for this one. |
| **GitHub Pages** | Static files only. No middleware, no 95 API routes, no Supabase session. |
| **Fly.io / Railway** | No meaningful free tier any more. |
| **Render free** | 512 MB RAM and 0.1 CPU, spins down after 15 min (~50 s cold start). May OOM the three.js/SSR pages. Usable as a stopgap, not as production. |

The pattern: every PaaS free tier is metered the same way Vercel is. To stop hitting ceilings, the app
has to run somewhere that isn't metered per request.

### Recommended: your own PC behind a Cloudflare Tunnel (free, unlimited, today)

The site is served by `next start` on this machine; Cloudflare terminates TLS and proxies the domain.
Cloudflare's free tunnel has **no bandwidth or request meter**, GitHub → production is a `git pull` +
rebuild, and everything (`pdf-parse`, 300 s AI routes, all 95 routes) works because it is just Node.

- Cost: $0. Needs: the PC on, and a free Cloudflare account.
- The home IP is never exposed — the tunnel dials out.
- Downtime when the PC sleeps/reboots. Mitigate by disabling sleep and running the service via NSSM.

### The shape we settled on: Cloudflare DNS + Tunnel, app on this PC

Cloudflare is the front door. `bighomieai.com` is proxied by Cloudflare, and the origin is reached only
through the `bighomieai` tunnel — no forwarded ports, no exposed home IP, no Vercel in the path.

1. **The app** runs from `.next/standalone` on `127.0.0.1:3000` (`scripts/run-site.cjs`).
2. **The tunnel** (`%USERPROFILE%\.cloudflared\config.yml`) maps `bighomieai.com` and
   `www.bighomieai.com` to that loopback address and 404s everything else.
3. **Both** are started by `scripts/start-site.ps1`, which runs at logon.

### Keeping it up

Uptime is whatever the PC does, so the rules are simple:

- Keep the machine awake (sleep off) and plugged in — sleep or shutdown takes the site down.
- `scripts\start-site.ps1` is idempotent: run it any time to bring back whichever half is down.
- Apply the fixes in §3 regardless; they cut bytes whether the origin is a PC or anything else.

If this ever has to survive a power cut or run for people beyond you, the answer is an always-on box
(a mini PC left running, or a small VPS) — but nothing in this repo assumes a particular one.

### GitHub → production, without Vercel

```
GitHub push  →  GitHub Actions (optional: build + test)  →  server pulls and restarts
```

On the host: a small `deploy.sh` doing `git pull --ff-only && npm ci && npm run build && systemctl restart app`,
plus a GitHub Actions job that SSHes in and runs it (or a webhook receiver). No vendor in the path.

---

## 3. Usage-reduction plan (host-agnostic — do these regardless)

Ordered by bytes saved per line changed.

### P0 — free wins, ~1 hour total

1. **Let the CDN cache the TomTom proxy.** In `traffic/[z]/[x]/[y]/route.ts`: dropped `cache: "no-store"`,
   now sends `Cache-Control: public, max-age=600, s-maxage=3600, stale-while-revalidate=86400`. Tiles are
   identical for every viewer of the same z/x/y — this alone collapses (1) from millions of invocations
   to a few thousand cache hits. **Biggest single win.** ✅ applied
2. **Make the feed route cacheable.** `[feed]/route.ts`: now `public, max-age=15, s-maxage=20,
   stale-while-revalidate=120` instead of `private, max-age=10`. The per-feed TTL already exists in
   `lib/gods-eye/cache`; the old header was cancelling it at the CDN. ✅ applied
3. **Stop polling when the tab is hidden.** `globe.ts` now skips every `POLL_MS` tick while
   `document.hidden`, and `LiveCam` skips its still fetch. A forgotten background tab was polling
   indefinitely with no viewer. ✅ applied
4. **Leave the 2 s intervals alone.** They are local state updates, not requests — changing them buys
   nothing. The intervals that matter are already 20–120 s. ✅ (verified, no change needed)
5. **Take static assets out of the middleware matcher.** Extend the negative lookahead to
   `glb|gltf|wasm|json|mq4|ex4|zip|txt|md|css|js`. Those requests then cost nothing and skip a Supabase
   round trip. ✅ applied (verified: `.glb`/`.wasm`/`.json`/`.js` skipped; `/login`, `/`,
   `/api/*` still gated)

### P1 — move the heavy bytes off the app host

6. **Relocate the big `/public` files — but not to Supabase.** Upload `models/opponent.glb`,
   `reveal/demo-*.png`, `essentia/*` to **Cloudflare R2** (zero egress fees) and reference the public
   URL. Supabase Storage is the wrong target: its free tier allows only 5 GB of egress, so 10.9 MB of
   assets would exhaust it in ~460 loads. Serving them from the app host is fine too — Cloudflare
   caches them at the edge and the tunnel has no bandwidth meter. Separately, compress: glb through
   Draco/`gltf-transform`, PNG → WebP (2.6 MB → ~300 KB each).
7. **Long-cache whatever stays.** Serve `/public` with `Cache-Control: public, max-age=31536000, immutable`
   for hashed/versioned filenames; `max-age=3600, stale-while-revalidate` for the rest. Default is
   `max-age=0`.

### P2 — keep the AI routes off the metered path

8. The AI proxies are the only real CPU/memory consumers. Run them on the same box (unmetered), or point
   them at the RunPod worker you already build in
   `.github/workflows/build-h3-worker.yml`. Do not leave 300 s streaming routes on any free PaaS.

### Verify

After P0, a normal session should cost: a handful of cached tile requests, one invocation per 20–120 s
of *visible* polling, and zero invocations for static assets. Re-check the host's analytics for a week
before calling it done.

Remaining, not yet applied: **P1 (6–7)** and **P2 (8)** — they matter for bytes, not for correctness,
and P1 is worth doing next.

---

## 4. Two things to get right when self-hosting

- **Supabase redirect URLs.** Keep `https://bighomieai.com` and `https://www.bighomieai.com` in
  *Authentication → URL Configuration → Redirect URLs*, or `/auth/callback` will fail and Google
  sign-in will bounce back to `/login`.
- **This app can read the host's disk.** `/api/skills/scan` reads `~/.claude`, and `.env.local` holds
  every API key. Middleware gates those routes behind a Supabase session — that gate must stay intact,
  the server must bind to `127.0.0.1` only (never `0.0.0.0`), and the tunnel is the only ingress.
  Never expose port 3000 directly.
