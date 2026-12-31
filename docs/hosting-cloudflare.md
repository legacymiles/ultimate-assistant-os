# Hosting: Cloudflare

The site moved off Vercel on 2026-11-07. It now runs as a **Cloudflare Worker**, built by the
**OpenNext** adapter (`@opennextjs/cloudflare`), which turns a normal `next build` into something
Cloudflare can run. Nothing about how you write code changes: `npm run dev` is still `next dev`.

Older comments in the code still say Vercel. Where they describe the **AI Gateway** they are
still right — that is an API this code calls, not the host. Where they describe **deployment**,
this file wins.

## What was actually verified

Built and run in the real `workerd` runtime on this machine on 2026-11-07, not just configured:

| Checked | Result |
|---|---|
| `opennextjs-cloudflare build` | Worker written to `.open-next/worker.js` |
| Bundle size against the 64 MiB limit | **34.8 MiB** uncompressed, 6.1 MiB gzipped (Cloudflare's own build measured 54.0 MiB on 2026-12-08) |
| Bindings resolve | `ASSETS` and `WORKER_SELF_REFERENCE` both bind |
| Pages render | `/`, `/apps/projects-timeline`, `/apps/cook-connect`, `/legal/privacy` — all `200` |
| A server route accepts a write | `POST /api/site-errors/report` → `202` |
| Method guards still work | `GET` on that same route → `405` |
| Worker log | no errors, no `[unenv] not implemented`, no cross-request I/O complaint |

Not verified here, because it needs the owner's account: the deploy itself, and the environment
variables once they are set.

## The files that make it work

| File | What it does |
|---|---|
| `wrangler.jsonc` | Names the Worker and turns on the Node.js APIs. Every line is commented |
| `open-next.config.ts` | How the adapter packages the build. Deliberately bare |
| `public/_headers` | Caches Next's fingerprinted static files forever |
| `next.config.mjs` | Calls `initOpenNextCloudflareForDev()` so `next dev` sees the same bindings |
| `.dev.vars` | Local-only values for `npm run cf:preview`. Gitignored, never committed |

## Commands

| Doing | Run |
|---|---|
| Normal development (unchanged) | `npm run dev` |
| Run the **real Worker runtime** on this machine | `npm run cf:preview` |
| Build without deploying, to check size and errors | `npm run cf:build` |
| Deploy from this machine | `npm run cf:deploy` |
| Regenerate binding types after editing `wrangler.jsonc` | `npm run cf:typegen` |

**Use `npm run cf:preview` before every deploy.** `npm run dev` is Node, and the deployed site is
`workerd`. They are not the same, and preview is where the difference shows up.

**`cf:build` holds the build lock for BOTH steps** — `next build` and the OpenNext packaging — via
`scripts/build-lock.mjs node scripts/cf-build.mjs`. Until 2026-12-09 it held the lock for
`next build` only and released it before packaging. Several Claude sessions share this checkout and
each one's Stop hook runs `npm run verify`, which ends in `next build` into the same `.next`, so a
deploy could package a `.next` that another session was busy rewriting.

What that ships is a Worker whose bundled copy of Next's `next-server.js` never received OpenNext's
patch — the one that makes `getMiddlewareManifest()` return null instead of `require()`ing a file
workerd cannot load. `getMiddleware()` runs before anything else on every request, so **every
rendered page answers 500** with

```
Dynamic require of "/.next/server/middleware-manifest.json" is not supported
```

in `npx wrangler tail ultimate-assistant-os`. It took the site down on 2026-12-08 (five deploys in a
row) and again overnight on 2026-12-09. **The build is green every time** — nothing fails, the
bundle is simply built from a `.next` that moved underneath it, so only the live site ever shows it.

If the site 500s right after a deploy from this PC: `npx wrangler deployments list --name
ultimate-assistant-os`, then `npx wrangler rollback <last good version id>` to get it back, and
diagnose afterwards. Never package a `.next` another process may be writing.

A deploy from Cloudflare's own builder (a push to `main`) was never affected — it builds in a clean
container with nothing else touching `.next`. And `cf:deploy` uploads `.open-next`, which
`next build` never writes, so the packaging step was the only one that needed the lock.

**The 4.5 MB figure scattered through the code is Vercel's, kept on purpose.** Routes that chunk
their replies — Dashboard's photo inbox, Image Studio, Smart Shot, Studio, Gods Eye, chat media —
were written against Vercel's 4.5 MB request/response cap, and the comments now say "the host's
4.5 MB budget" rather than naming Vercel. Workers does not share that cap; its real ceiling is the
128 MB an isolate gets. The chunking stays because it is built into those routes and is sensible
regardless, not because Cloudflare forces it. Treat 4.5 MB as a budget this code keeps, not a limit
the platform imposes — and if you ever raise it, the isolate's memory is what you are spending.

Two things that were true on Vercel and are NOT true here:

- **No binaries, ever.** `src/lib/social-import/ytdlp.ts` used to download a ~40 MB yt-dlp build
  into `/tmp` and run it, which Vercel allowed. Workers runs no subprocesses and has no writable
  filesystem, so on the deployed site that path is dark and only the PC bridge can download.
- **`maxDuration` is inert.** Routes export `maxDuration = 300`; that is a Vercel knob. On Workers
  the CPU limit in `wrangler.jsonc` governs (30 s default on Paid, raisable to 300 s via
  `limits.cpu_ms`).

## Live since 2026-12-08

`bighomieai.com` and `www.bighomieai.com` both answer **200** from this Worker with a valid
certificate — `Server: cloudflare`, `x-powered-by: Next.js`, no Vercel headers — and `/`
redirects to `/login?next=/`. Cloudflare's own build measured the Worker at **54.0 MiB** of
the 64 MiB allowed. Pushing to `main` builds and deploys by itself.

Two things had to be fixed before the first deploy succeeded; both are in `f3736a07` and both
are written up below, under *If a deploy fails*: source maps have a **separate 60 MiB limit**
that `--dry-run` cannot see, and `cf:build` was bypassing the Google Fonts retry.

Attaching the domain: Cloudflare **refuses a Custom Domain while "externally managed" DNS
records exist**, so the Vercel `A 76.76.21.21` and `www CNAME cname.vercel-dns.com` had to be
deleted first. Leave the three Zoho `MX` and five `TXT` records alone — they are the domain's
email, not its hosting. The Custom Domain dialog asks for the **subdomain only** (`www`); the
zone is chosen in the step before it.

## First-time setup (needs the owner's Cloudflare account)

1. **Workers Paid, $5/month.** Not optional — see *What this costs* below.
2. In the Cloudflare dashboard: **Workers & Pages → Create → Connect to Git →
   `legacymiles/ultimate-assistant-os`**, build command `npm run cf:build`,
   deploy command `npx wrangler deploy`, root directory `/`.

   **A branch push runs a different deploy command: `npx wrangler preview`.**
   Cloudflare keeps a separate non-production deploy command and uses that one
   for every branch that is not the production branch. It refuses to run without
   a `previews` block in `wrangler.jsonc`:

       ✘ [ERROR] Your Wrangler configuration needs a `previews` block to run
         this command. Add the following to your configuration file:
         { "previews": {} }

   The block is there now. Without it **every pull request shows a failing
   "Workers Builds" check whose build step succeeded in full** — the log ends
   `Worker saved in .open-next/worker.js 🚀` and `Success: Build command
   completed`, then `Failed: error occurred while running deploy command`. It
   reads exactly like the branch's own code breaking the build, and it is not
   the branch at all. PR #35 was the first branch pushed after the integration
   was connected on 2026-12-08, so it was the first to show it.

   Two things that also differ from this list, seen in a real build log:

   - The build command Cloudflare actually ran was `npx opennextjs-cloudflare build`,
     not `npm run cf:build`. The Google Fonts retry still happened, because the
     adapter shells out to `npm run build` (which is `build-lock.mjs` →
     `build-retry.mjs`) — but packaging then runs OUTSIDE the lock, which is the
     race described in *A green build that ships a broken Worker* below. The
     race itself is harmless on Cloudflare's builder, where nothing else writes
     `.next`; it would not be harmless locally.

     **What was NOT harmless: the strip step went missing.** `npm run cf:build`
     runs `scripts/cf-strip-manifests.mjs` between the Next build and the
     packaging, and that step is worth 23.2 MiB. Calling the adapter directly
     skipped it, so every branch packaged at ~70 MiB and Cloudflare refused the
     preview deploy with *"Your Worker exceeded the uncompressed size limit of
     63.9 MiB [code: 10027]"* — again under a build log that says
     `Success: Build command completed`. Production kept deploying because its
     deploy command is the one that goes through `npm run cf:build`.

     Fixed on 2026-12-18 in `open-next.config.ts`: `buildCommand` is now
     `npm run build && node scripts/cf-strip-manifests.mjs`. The adapter shells
     that out between the Next build and packaging, so the strip happens no
     matter which command Cloudflare runs. `npm run cf:build` passes
     `--skipNextBuild`, so it never uses `buildCommand` and keeps doing the
     strip as its own step — the same work either way, never twice.
   - Previews warn that **Service Bindings have limitations** there, which covers
     `WORKER_SELF_REFERENCE`. Cached routes may behave differently in a preview
     than in production. Production is unaffected — `wrangler deploy` does not
     read the `previews` block.

   Use `npm run cf:build`, not `npx opennextjs-cloudflare build`: the npm script runs
   `scripts/build-retry.mjs` first and then packages with `--skipNextBuild`, so the Google Fonts
   flake below is retried. Calling the adapter directly skips that retry, which on this build is
   roughly a coin toss.
3. **Add the environment variables.** Workers do not read `.env.local`. Every name in
   `.env.example` that the site actually needs has to be added in
   *Settings → Variables and Secrets*. Anything secret (`SUPABASE_SERVICE_ROLE_KEY`,
   `OPENROUTER_API_KEY`, the VAPID keys) must be a **Secret**, not a plain variable.
   Limits: 128 variables, 5 KB each.
4. **Disconnect the Vercel GitHub integration**, or every pull request keeps showing a failing
   Vercel check that means nothing.

## The shop's own copy (frozen until you say so)

legacymileshop.com is moving to its own Worker, `legacy-miles-shop` (`wrangler.shop.jsonc`), built
only from the `shop` branch. Pushing to `main` then updates bighomieai.com and leaves the shop as it
is. To update the shop, move `shop` up to `main`. Both still share one database.

1. Cloudflare → **Workers & Pages → Create → Connect to Git** → this repository. Name it
   `legacy-miles-shop`, production branch `shop`, build command `npm run cf:build`, deploy command
   `npx wrangler deploy -c wrangler.shop.jsonc`. Turn **off** builds for other branches.
2. Copy the environment variables. Cloudflare will not show existing secret values, so paste them
   from the PC's `.env.local`. `NEXT_PUBLIC_*` go in **both** *Build variables* and *Variables and
   Secrets*; everything else goes in *Variables and Secrets*, as **Secret**.
3. Open the new Worker's `workers.dev` address and check the studio loads and signs in. Add that
   address to Supabase → Authentication → URL Configuration → Redirect URLs.
4. Cut-over (one change, shop offline for a few minutes): remove the two `legacymileshop.com` routes
   from `wrangler.jsonc`, add them to `wrangler.shop.jsonc`, and attach both domains to
   `legacy-miles-shop` under *Settings → Domains & Routes*.

Until step 4 is done, every push to `main` still updates the shop.

## What this costs

**The free plan cannot run this site.** Cloudflare allows **10ms of CPU per request** on Workers
Free, and their own docs say server-rendering typically uses 10–20ms. Workers Paid is **$5/month**
and gives 30 seconds of CPU per request by default, raisable to 5 minutes with
`"limits": { "cpu_ms": … }` in `wrangler.jsonc`.

Worth knowing: **CPU time is not wall-clock time.** Waiting on Supabase or an AI model costs no
CPU, and HTTP requests have no wall-clock limit at all. The `export const maxDuration = …` lines
throughout the API routes are a Vercel setting; they do nothing here and are harmless.

## What does not work here, and why

Cloudflare Workers are not a computer. There is no shell, and the filesystem is a small virtual
one: `/tmp` is writable but wiped after each request, and everything else is read-only.

**Routes that shell out are dead on Cloudflare.** `node:child_process` exists but is a stub that
does nothing. That covers:

| Route or feature | Needs | Where it still works |
|---|---|---|
| MP3 Download, video-from-a-link | `yt-dlp` | The owner's PC, through In Queue |
| Music Creator's MP3 conversion | `ffmpeg` | The owner's PC |
| Video Studio Arena's local engines | `ffmpeg`, Python | The owner's PC |

This is **not a new loss**. These already could not run on Vercel's serverless; the pattern this
repo uses is to hand the job to the PC as an In Queue request (`docs/SYSTEMS.md` › In Queue) and
let Claude Code finish it. Anything new that needs a real machine goes the same way.

**Routes that read committed files at request time come back empty — but they do not crash.**
`next.config.mjs` has an `outputFileTracingIncludes` block that copies `CLAUDE.md`, `aios/**`,
`skills/**` and the Record extension next to certain routes. That is a Vercel mechanism. On
Cloudflare only files that are part of the *module bundle* are readable.

Measured in the local Workers runtime: `/api/skills/scan` answers `200` with
`{"available":false,"skills":[]}` — it reports the capability as missing rather than erroring,
which is the repo's own rule. Expect the same from `/api/jarvis/**`, `/api/new-jarvis/queue`,
`/api/jarvis/record/extension` and `/api/h3-lab/skills`.

So the Skills Library's "scan the folders" view is empty on the live site. **The skill store
behind the `jarvis-memory` connector is unaffected**, and that is the copy every device syncs
from. If one of these should show real content, import it as a module instead of reading it off
disk, the way `src/lib/timeline/app-docs.json` already does.

**Writes to disk still fall back to Postgres**, which was already true: `src/lib/server/docStore.ts`
and `blobStore.ts` use Supabase whenever `SUPABASE_SERVICE_ROLE_KEY` is set, and local files only
when it isn't. Keep that key set in Cloudflare and nothing changes.

## Two mentions of Vercel that were changed, and two that were left

Changed, because the host moved underneath them:

- **The "how to set up a key" walk-through** ended by telling the owner to paste the key into
  Vercel. It now says Cloudflare, and says to add it as a **Secret**
  (`HOST_STEP` in `src/lib/new-jarvis/keySetup.ts`).
- **MP3 Download's "can I run yt-dlp here?" check** only knew about Vercel and AWS. On Cloudflare
  it would have believed it was on a real machine and tried to launch yt-dlp, failing with
  something unreadable instead of the honest "this happens on your PC" message. It now also
  recognises the Workers runtime (`isServerless` in `src/lib/mp3-download/ytdlp.ts`).

Left alone, on purpose:

- **`vercelProject` in Client Review** is where a *client's* site is hosted, not where this one
  is. Clients' sites are their own.
- **`AI_GATEWAY_API_KEY` / `VERCEL_OIDC_TOKEN`** in `src/lib/ai/provider.ts`. The Vercel AI
  Gateway is the fallback *API*, not the host. The OIDC token was issued by Vercel's own build,
  so it no longer appears — set `AI_GATEWAY_API_KEY` if the fallback is wanted. OpenRouter is the
  default and is unaffected.

## If a build runs out of memory

`JavaScript heap out of memory` after "Compiled successfully" is the type check passing Node's own
4 GB limit (first seen 2026-12-31, 4.9 GB needed). `scripts/build-retry.mjs` raises the limit to
6 GB for every build. The whole build peaked at 6.7 GB, and a Workers Builds machine has about 8 GB,
so if it comes back the type check needs splitting up, not a higher number.

## If a deploy fails on fonts

**This one is not about Cloudflare.** It was already happening, and it would have failed on
Vercel in exactly the same way.

`fonts.googleapis.com` normally answers with static file URLs ending in `.woff2`. About one
request in a hundred comes back with its dynamic form instead:

```
https://fonts.gstatic.com/l/font?kit=…&skey=…&v=v22
```

`next/font/google` finishes by reading the file extension off the end of that URL, so the
dynamic form makes it crash with **`TypeError: Cannot read properties of null (reading '1')`**,
naming whichever font happened to lose. This build asks for about twenty font files, so a build
failed roughly half the time.

Nothing here can stop Google choosing that form, and it chooses per request, so
`npm run build` now runs `scripts/build-retry.mjs`: it runs `next build`, and retries **only**
on that exact signature, up to three times. Every other failure exits immediately, so a real
compile error still fails fast.

**The permanent fix is to stop fetching fonts at build time**: download the ten families once and
load them with `next/font/local`. That also makes builds work with no network at all. It touches
every `next/font/google` import, so it has been left as its own piece of work.

## If something breaks after a deploy

- **"Cannot perform I/O on behalf of a different request"** — a Supabase client was made once and
  reused by a later request. Four server files keep one in a module-level variable
  (`src/lib/server/docStore.ts`, `blobStore.ts`, `src/lib/cook-connect/client.ts`,
  `src/lib/friends-night-out/catalog/store.ts`). The fix is to build the client inside the
  request instead of caching it. This did not appear in preview, so it is a watch item, not a
  known bug.
- **"[unenv] … is not implemented yet"** — a Node API that Cloudflare stubs. Find the caller and
  give it a path that does not need it.
- **"total sourcemap size is too large ... must not exceed 60 MiB" (code 10021)** — this is a
  SEPARATE limit from the Worker's own, and it rejected the first two deploys on 2026-12-08 while
  the Worker itself was only 54 of its 64 MiB. Wrangler uploads source maps for any Worker with
  `observability` turned on unless told otherwise, and this build's come to about 73 MiB.
  `wrangler.jsonc` now sets `"upload_source_maps": false`. Source maps only make dashboard stack
  traces readable — nothing runs or is served from them. Note that `wrangler deploy --dry-run`
  cannot catch this, because a dry run never uploads.
- **The Worker is too big** — the limit is **64 MiB uncompressed** (the 3 MiB figure in OpenNext's
  own troubleshooting page is out of date; Cloudflare's limits page is the one to trust).
  `npx wrangler deploy --dry-run` prints the real number without deploying. **Measured on
  2026-11-07: 34.8 MiB uncompressed (6.1 MiB gzipped) — a little over half the limit.** Worth
  re-checking before adding a large dependency.
- **Site errors still report themselves.** The in-app crash log (Jarvis › More › Work ›
  Site errors) works unchanged, and Cloudflare keeps its own logs because `observability` is on.
