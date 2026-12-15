# Moving off Vercel onto Coolify

> **DECIDED 2026-12-08: Cloudflare Workers, not Coolify.** The owner chose the
> prebuilt Cloudflare route. It is rebased onto main and live in the repo as commit
> `23d31374`, verified in the real `workerd` runtime. Jump to *The other $5 route* at the
> bottom for what it is, and read `docs/hosting-cloudflare.md` on main for the setup steps.
> Everything about Coolify below is kept as the live alternative — the `Dockerfile` and
> `output: "standalone"` are on main too (`65a000aa`, `c7d3643d`), so a box or the laptop
> stays available without any new work.
>
> **Remaining, and only the owner can do it:** Workers Paid ($5/mo — needed for CPU time,
> not size), the 19 variables as Secrets, and the custom domain.

Written 2026-12-07, after Vercel paused the whole team.

## Why

Vercel soft-blocked team `legacymiles-projects` on 2026-12-07 22:39 UTC:
`reason: FAIR_USE_LIMITS_EXCEEDED`, `blockedDueToOverageType: fluidCpuDuration`.
All 8 live sites answer **HTTP 402 `DEPLOYMENT_DISABLED`**, bighomieai.com included.

Measured usage, Dec 1-8 (**7 days**) against what Hobby includes **per month**:

| Meter | 7 days | Hobby/month | Over |
|---|---|---|---|
| Fluid Active CPU | 6.1 h | 4 h | ~6.5x |
| Function invocations | 2.03M | 1M | ~8x |
| Build CPU minutes | 1,020 | - | - |
| Observability events | 1.94M | - | - |

2.03M invocations a week is ~3.3 requests per second, continuously. That is the hub
polling itself, not visitors: `new-jarvis/Deck.tsx` every 2.5s, `gods-eye` every 2s
(x2), `game-creator` 3-5s, `useUpdates` 60s, plus the memory MCP being hit from
claude.ai, the VPS and the laptop. One Jarvis tab open all day is ~35,000 invocations.

Two facts that close off the free plan:

- **A paused Hobby team does not resume by itself.** Vercel's docs: *"To unpause your
  account, you have two main options: Contact Support ... Transfer to a Pro team."*
  The `unpauseAt: 2027-01-06` in the API is not an auto-resume.
- **Hobby is personal / non-commercial only** (ToS section 4). traes-property-management,
  chef-whisperer-hub and buildflip-2 are client sites. ToS 19.1 also lets Vercel
  terminate an account that exceeds limits.

Per-invocation billing is simply the wrong model for an always-on polling agent
platform. On hardware we own, those 2M requests cost nothing.

## Step 0 - tonight, before anything else

The account is paused and the ToS allows termination. Get the 19 production secrets
off it while the API still answers:

    vercel env pull .env.production.local --environment=production

Keep that file out of git (it is already ignored) and copy it somewhere safe. The
names on Production today:

    TAVILY_API_KEY  SEARXNG_TOKEN  SEARXNG_URL  JARVIS_GITHUB_TOKEN
    OPENROUTER_SITE_URL  JARVIS_MCP_TOKEN  JARVIS_MCP_USER_ID  MUSIC_POD_ID
    HUB_OWNER_EMAILS  MUSIC_MIN_VRAM  MUSIC_TOKEN  RUNPOD_API_KEY
    WINDY_WEBCAMS_API_KEY  NEXT_PUBLIC_GOOGLE_CLIENT_ID  OPENROUTER_API_KEY
    SUPABASE_SERVICE_ROLE_KEY  NEXT_PUBLIC_SUPABASE_ANON_KEY
    NEXT_PUBLIC_SUPABASE_URL  TIMELINE_PASSWORD

## Step 1 - the box

Coolify's stated minimum is 2 CPU cores, 2 GB RAM, 10 GB disk. That is for Coolify
itself, not for building this repo. `next build` over 48 apps with 43 dependencies
needs more:

- **2+ vCPU, 8 GB RAM, 40 GB+ disk, Ubuntu 24.04 LTS** - builds on the box, no fuss.
- **4 GB RAM** works only with **4 GB of swap added before the first build**, or it
  will OOM mid-build.
- Providers in the ~$5-7/month range: Hetzner (CX22 / CX32), Contabo, Netcup,
  DigitalOcean, Vultr. Hetzner is cheapest and may ask for ID verification.

The old VPS at 199.47.240.209 is **gone** (owner, 2026-12-08) — `~/.claude/aios/connections.md`
still lists it and needs fixing. It would have been the wrong host anyway: Windows Server
with Docker inside WSL2, and Coolify does not support WSL.

## Step 2 - install Coolify

As root (`sudo -i` first if logged in as a sudo user):

    curl -fsSL https://cdn.coollabs.io/coolify/install.sh | bash

It installs Docker Engine, sets up `/data/coolify`, and prints the dashboard URL.

- **Register the admin account immediately.** Whoever reaches the registration page
  first becomes instance admin with root access.
- Back up `/data/coolify/source/.env` - it holds `APP_KEY`.

## Step 3 - firewall

Open publicly: **22** (SSH), **80** (HTTP + certificate issuance), **443** (HTTPS).
Open **8000** (dashboard), **6001** (live updates), **6002** (web terminal) only until
the domain works through the proxy, then close them.

Use the provider's firewall. Coolify's docs warn that Docker-published ports bypass
UFW: *"Do not use UFW by itself."*

## Step 4 - connect the repo

Source: **GitHub App**, not a deploy key - it gives scoped access to the private repo
plus webhooks, so a push to `main` auto-deploys. A deploy key covers one repo and
cannot authenticate to a container registry later.

Build pack: **Dockerfile**. Nixpacks will not survive this repo's `prebuild`
(`scripts/timeline-log.mjs`), its `build-lock.mjs` wrapper, or the files
`outputFileTracingIncludes` pulls in at request time (`CLAUDE.md`, `aios/**`,
`src/lib/studio/skills/*.md`, the Record extension, `ffmpeg-static`, `lzma`).

**These changes are on `origin/main`** as of 2026-12-08, commit `65a000aa`
("Self-hosting: a Dockerfile, so the hub can run off Vercel"), so Coolify can clone and
build straight away:

1. `output: "standalone"` in `next.config.mjs`
2. `Dockerfile` — Debian slim, **not** alpine: `ffmpeg-static` ships a glibc binary and
   `lzma` is a native module, so musl breaks Music Creator's MP3 conversion and EA World's
   tick unpacking. Copies the standalone server, plus `.next/static` and `public/` (54 MB)
   which Next does not trace, plus `CLAUDE.md`, `aios/` and `src/lib/studio/skills/` by hand.
3. `.dockerignore` — mirrors `.vercelignore`, and keeps `.env*` out of the image.
4. **`sharp` pinned at `^0.34.5`** in dependencies. It was not a *direct* dependency, but it
   was never actually missing: Next 15.5.19 ships `sharp@^0.34.3` as an optional dependency
   and npm hoists it to the top level, so `next/image` already worked. Declaring it just ends
   the reliance on hoisting.
   **Do not bump it to 0.35.** `src/lib/image-studio/inspire/server/images.ts:79` uses
   `sharp.Metadata` as a type namespace, and 0.35 dropped that export — the build fails with
   "Cannot find namespace 'sharp'". Measured 2026-12-08: installing 0.35.6 took the hoisted
   slot from Next's 0.34.5 and broke a build that had been passing.

## Step 5 - environment

Paste the 19 Production variables from Step 0 into the app's Environment Variables in
Coolify.

`NEXT_PUBLIC_*` is inlined into the browser bundle **at build time** — the same rule as
Vercel and the same way to get it wrong, because the build still passes and it is the
signed-in pages that break later, in the browser. The Dockerfile takes these three as
`--build-arg`, so set them as build-time variables in Coolify too:
`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `NEXT_PUBLIC_GOOGLE_CLIENT_ID`.

**A volume at `/app/.data` is optional, not required.** Corrected 2026-12-08: those stores
(ai-rankings, Client Review, DTF, Inspire, Recall, Tap Safe) write to **Postgres** whenever
`SUPABASE_SERVICE_ROLE_KEY` is set, and only fall back to files under `.data/` when it is
not — `src/lib/ai-rankings/boardServer.ts:4` says it plainly, "public.server_docs on deploy,
a file under .data locally", and `client-review/store.ts:56` returns a 503 telling you to set
the key. So keep that key set and nothing is at risk. Mount the volume as a belt-and-braces
measure if you like; `65a000aa`'s commit message overstates this.

## Step 6 - the domain

bighomieai.com is already on Cloudflare DNS, so this is one record change:

1. Point the apex **A record** at the new box IP (currently 76.76.21.21, Vercel).
2. **Grey cloud / DNS only** until the certificate is issued — an orange-clouded record
   breaks the Let's Encrypt HTTP challenge, the same trap as search.bighomieai.com.
3. Add the domain in Coolify; the proxy issues the certificate over ports 80/443.

**The proxy must forward `Host` and `X-Forwarded-Proto`.** Measured 2026-12-08: the hub
builds its login redirect from the request's host, so a request arriving as `127.0.0.1:3999`
bounced to `http://localhost:3999/login` — the same bug the cloudflared config's
`httpHostHeader` note already records. With `Host: bighomieai.com` and
`X-Forwarded-Proto: https` it correctly returned `https://bighomieai.com/login?next=/`.
Coolify's Traefik sets both by default, so this is a thing to check if signed-out visitors
end up at localhost, not a thing to configure up front.

That grey-cloud rule is for a box with its own certificate. **It is the opposite for the
laptop route below**: a Cloudflare Tunnel is a CNAME to `<tunnel-id>.cfargotunnel.com` and
*must* be proxied/orange, because the traffic arrives through Cloudflare's own network.
`cloudflared tunnel route dns` writes that record correctly.

When DNS moves, the `jarvis-memory` MCP comes back on its own - it is an endpoint on
bighomieai.com (`/api/jarvis/memory/mcp`), which is why it is throwing 402 right now
on the laptop, the VPS and claude.ai.

## Step 7 - the other seven projects

Same Coolify instance, no extra cost:

| Project | Type | Coolify build pack |
|---|---|---|
| gym-buddy-connect-main | Vite SPA | Static |
| chef-whisperer-hub-main | Vite SPA | Static |
| vite-reactlivemans | Vite SPA | Static |
| traes-property-management | static | Static |
| dtf-studio | Next.js | Dockerfile |
| buildflip-2 | Next.js | Dockerfile |
| live-avatar-real | unknown framework | check before moving |

Moving the three client sites also ends the Hobby non-commercial breach.

## What does not change

Every `127.0.0.1` bridge call in the hub is made **from the browser tab** by design -
`new-jarvis/bridge.ts` (42020), `studio/render.ts` (42010), `ea-lab/client.ts` (42030).
The code says so explicitly: Vercel has no route to the owner's desk, only the tab
does. Self-hosting on a remote box changes none of that. The two server-side probes
that do dial localhost (`lib/ai/images.ts` via `STUDIO_BRIDGE_URL`,
`video-studio/server/detect.ts`) are already dead on Vercel and stay dead - but
`STUDIO_BRIDGE_URL` could point at the laptop over Tailscale (100.102.55.36).

Supabase (`kiiwaiwrfslqankcsnkf`) is external and unaffected.

## If builds are too heavy for the box

Coolify supports a **build server** (role "Builds only") that pushes to a registry
while the small box only pulls, and a **Docker Image** app type that deploys a prebuilt
image (e.g. `ghcr.io/legacymiles/ultimate-assistant-os:<sha>`) with no clone and no
build. Building in GitHub Actions and having Coolify pull from GHCR keeps the $5 box
small and is free for this repo.

---

## The free fallback: run it on the laptop

Asked for on 2026-12-08, and it works — accepting that **the site is up only while the
laptop is on**. Most of this already exists, built on 2026-11-05/07 and then abandoned
because Vercel held the apex.

`~/.cloudflared/config.yml` is already written for exactly this, and its own header says
so: *"This is the 'run it from the laptop' arrangement: the tunnel is the only path in, so
the app stays bound to loopback and no ports are forwarded."*

    tunnel: b90c0405-6d77-4778-8e72-7d268efcae43
    ingress:
      - hostname: bighomieai.com      -> http://127.0.0.1:3000
      - hostname: www.bighomieai.com  -> http://127.0.0.1:3000
      - service: http_status:404      # not an open proxy

The credentials file and `cert.pem` are both present. `cloudflared.exe` is installed at
`C:\Program Files (x86)\cloudflared`. Run it with:

    cloudflared tunnel run bighomieai

The config also records a trap already paid for: without `originRequest.httpHostHeader`,
cloudflared sends the origin's own host and Next's middleware builds redirects against it,
so a signed-out visit to /apps/jarvis bounced to `https://localhost:3000/login`. It is set.

**This reverses the 2026-12-04 "Tailscale only, never run the bighomieai tunnel" decision.**
That rule existed for one reason — the apex was live on Vercel, so pointing it at the
laptop would have fought with a working site. Vercel is now returning 402 on that apex, so
the conflict is gone. The rule should be rewritten, not quietly broken.

What to serve: the laptop has 32 GB RAM and 95 GB free on C:, so building is no problem.
Serve the **standalone** build (`node .next/standalone/server.js`), not `next dev`, and
build into its own folder — `NEXT_DIST_DIR` exists precisely because a second process
sharing `.next` corrupts it (EINVAL readlink, then blanket 500s).

Autostart: use the pattern that already works rather than adding a service. `%APPDATA%\
Microsoft\Windows\Start Menu\Programs\Startup` holds hidden-VBS shortcuts that start as
`honey` at logon, which is why DPAPI and the Claude OAuth refresh work there. A service as
LocalSystem cannot refresh that token, and `.\honey` cannot log on as a service at all
because it is a Microsoft Account (event 7038). Note there is already a stale
`BighomieAI Site.lnk` pointing at `start-site.ps1` inside a **September backup folder** —
replace it, do not add a second one.

Power settings are already right for this: on AC, sleep and disk timeouts never, lid-close
does nothing, hibernate off.

### What the laptop route gains

Every `127.0.0.1` bridge becomes reachable **from the server**, not just the tab. Today
`lib/ai/images.ts` (`STUDIO_BRIDGE_URL`, 42010) and `video-studio/server/detect.ts` are
dead code in production because Vercel has no route to the desk. Hosted on the laptop they
work, and so does `lib/jarvis/server/masterFolder.ts` reading the real `~/.claude` memory
and skills — which returns empty on any remote host.

### What it costs

- The site is down whenever the laptop is off, asleep, or off the network.
- Cloudflare's free plan is not meant for serving large amounts of non-HTML media through
  the CDN. The hub serves MP3s and rendered video, so keep an eye on that if it gets heavy.
- Client sites on a laptop is a bad promise to make. Put the four static ones
  (gym-buddy-connect, chef-whisperer-hub, vite-reactlivemans, traes-property-management) on
  **Cloudflare Pages** instead: free, always up, and commercial use is allowed there.

---

## Proven on the laptop, 2026-12-08

Docker Desktop is **not installed here**, so the image itself has not been built. What was
verified is everything the image depends on — the standalone build and the server it runs:

- `npm run build` with `output: "standalone"`: **passes**, compile 48s.
- `.next/standalone/server.js` boots in **253ms** and serves.
- The tracing actually works. Inside `standalone/` after a build: `CLAUDE.md`, `aios/`,
  `src/lib/studio/skills/`, `extension/jarvis-record/`, `node_modules/ffmpeg-static`,
  `node_modules/lzma`, `node_modules/sharp` — all present. The Dockerfile copies the first
  three again by hand; that is belt and braces, not a requirement.
- `/login` renders: **200**, 11.9 KB of HTML.
- A real `public/` asset serves: **200**, 148 KB.
- **`next/image` works through sharp**: `/_next/image?url=/ai-live-studio/alex.jpg&w=64&q=75`
  returned **200 image/jpeg, 1,875 bytes** from a 148 KB source. Image optimization is fine
  self-hosted.
- Signed-out `/` and `/api/skills/studio` return 307 and 401 — the app login wall working,
  not a self-hosting failure.

Still unproven, and honestly so: the Docker layering itself (no Docker Desktop on this
machine), and `npm ci` inside the image.

## Two loose ends before this is really done

1. **`AI_GATEWAY_API_KEY` must be set on the new host.** `src/lib/ai/provider.ts:99` reads
   `AI_GATEWAY_API_KEY || VERCEL_OIDC_TOKEN`, and the OIDC token only exists on Vercel.
   OpenRouter stays the default, so nothing breaks — the gateway just loses its fallback.
2. **`yt-dlp` is not in the image.** `src/lib/mp3-download/ytdlp.ts:34` treats Vercel as
   serverless and skips spawning yt-dlp there; off Vercel that guard goes false, so MP3
   Download will try. `ffmpeg-static` comes from npm, but the yt-dlp binary does not. Either
   add it to the Dockerfile or point `YTDLP_PATH` at something real — deliberately left out
   rather than baking a GitHub binary download into the image unasked.

Good news in the same area: there are **no `@vercel/*` packages** in the repo at all, and no
`waitUntil`/`after()`. The two `process.env.VERCEL` guards *unlock* behaviour off-platform —
`api/h3-lab/clip` can serve PC-stored clips again.

---

## The other $5 route, already built: Cloudflare Workers

Found 2026-12-08, after the Dockerfile was done. The branch **`chore/host-on-cloudflare`**
(commit `522cea8e`, "Hosting: run the site on Cloudflare instead of Vercel") is a complete
OpenNext migration from **2026-11-07 — the same day the Vercel plan was downgraded to Hobby**.
It was never deployed. It is 1 commit ahead of an old main and **400 behind** today's.

It was genuinely verified, not just configured — in the real `workerd` runtime on this machine:
worker written to `.open-next/worker.js`, bundle **34.8 MiB** against the 64 MiB limit (6.1 MiB
gzipped), `/`, `/apps/projects-timeline`, `/apps/cook-connect` and `/legal/privacy` all 200,
`POST /api/site-errors/report` → 202, the 405 method guard intact, no `[unenv] not implemented`.
It ships `wrangler.jsonc`, `open-next.config.ts`, `public/_headers`, `cf:preview`/`cf:build`/
`cf:deploy` scripts and `docs/hosting-cloudflare.md`.

**Same price: Workers Paid, $5/month.** The free plan cannot run this site — 10 ms CPU per
request on Workers Free, against 10–20 ms for typical server rendering. Paid gives 30 s per
request, raisable to 5 minutes. CPU time is not wall-clock, so waiting on Supabase or a model
costs nothing.

### Choosing between them

| | Coolify on a Linux box | Cloudflare Workers |
|---|---|---|
| Price | ~$5–7/mo | $5/mo |
| Ready? | **On `origin/main` now**, verified | Branch is **400 commits behind**, needs a rebase |
| Shelling out — yt-dlp, ffmpeg, Video Studio local engines | **Works** (add the binaries to the image) | Dead; `node:child_process` is a stub |
| Request-time file reads — Skills scan, `/api/jarvis/**` | **Works**, traced into standalone | Return empty, honestly (`{"available":false}`) |
| Server upkeep | Yours: updates, firewall, backups | None |
| Reach | One region | Global edge |

Neither loss on the Cloudflare side is *new* — both were already dead on Vercel, and the repo's
pattern is to hand those jobs to the PC through In Queue. The real difference is that a box
**gains** capability the site has never had, at the cost of being a machine you own and patch.
