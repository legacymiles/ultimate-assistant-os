# Decisions Log

Append-only. Capture the *why*, not just the *what*.

**Format:** `## YYYY-MM-DD — Title` then **Decision:** / **Why:** / **Alternatives considered:**

---

## 2026-09-18 — Organise the master folder as an AI OS (AIS-OS structure)

**Decision:** Add a root `CLAUDE.md` routing manual, an `aios/` context folder, and the New Dashboard
app as the editor for personal context. Save the AIS-OS repo at `C:\Users\honey\AIS-OS` and wrap it as
the `ai-os-dashboard` skill so other people can be onboarded the same way.

**Why:** Sessions were spending time re-finding which app lives where and what was decided. A routing
manual lets Claude go straight to the right folder; one editor + export avoids parallel sources of truth.

**Alternatives considered:** Cloning the whole kit into the repo root (would add `context/`, `.agents/`
etc. next to Next.js files and duplicate the memory system).

## 2026-09-18 — Music Classified Style Prompt: production only, ≤1,000 characters, 12-point gate

**Decision:** The Style Prompt mode (Music Classified's third tab) writes only how the song should sound
and be produced — no lyrics. The prompt has a hard 1,000-character ceiling, and every draft is checked
on 12 points (length, uses the space, sonic identity, drums + bass, melody, human vocal behaviour, vocal
production, arrangement movement, no filler, no artist/song names, instructions not a review, no lyrics).
Failing drafts go back to the AI for up to two rewrites; cutting text is only a last resort and is flagged.

**Why:** Generic AI prompts ("catchy, professional, modern") produce looping, robotic songs. Forcing
concrete production decisions — arrangement movement, human vocals, a sonic identity — into a fixed
budget makes every character count, and the open-source generator gets instructions it can act on.
Names are stripped because generators reject them and the goal is the idea, not a copy.

**Alternatives considered:** Generating lyrics in the same pass (kept out to keep the feature focused);
letting the model write long and truncating (loses the most important decisions at random).

## 2026-09-19 — Style prompts belong to every song, not a separate tab (supersedes the entry above)

**Decision:** Removed the Style Prompt tab. Every song filed in Music Classified now gets its own
style prompt automatically: at most 1,000 characters describing *that exact recording* as accurately
as possible (measured tempo and key used exactly), in words a song generator can follow. Same quality
gate (now 13 checks, incl. tempo & key; vocal checks skipped for instrumentals), no names, no lyrics.
Songs filed earlier get one the first time they're opened.

**Why:** People use the site to look up real songs they love. The job is to describe the song they
searched so a generator can reproduce its sound — not to invent a new song from a brief.

**Alternatives considered:** Keeping the brief-based tab alongside (rejected by the owner: wrong job).

## 2026-09-18 — AI switchboard with automatic fallback; per-game model choice in Game Creator

**Decision:** The hub's AI provider is chosen on the front page (AI pill next to V1/V2): Auto,
OpenRouter or Vercel AI Gateway. Every AI call goes through `aiFetch`, which retries on the other
provider when the chosen one is out of credit, rate-limited, down or rejects the key. The panel shows
credit left, last errors, builder health and missing keys, and a red strip appears when something is
broken. Game Creator gets a per-game Model dropdown: Claude models run on the Claude plan; GPT,
Gemini, Grok, Kimi, GLM and DeepSeek run Claude Code through OpenRouter. If the Claude plan fails on
the PC (limit, credit, logged out), the build retries once through OpenRouter with the same Claude model.

**Why:** One empty balance or expired key used to break apps silently, each in its own words. One
switch, one fallback path and one status panel make problems visible and keep the site working. The
model choice lets the owner try other LLMs on the builder without changing code.

**Alternatives considered:** A separate agent harness for non-Claude models (more work; Claude Code
through OpenRouter was verified to work); fallback per app (26 places to keep in sync). Caveat: the
gateway's free credit serves no Claude model, so falling back to it only helps non-Claude models until
it is topped up.

## 2026-09-18 — Smart Shot flow: brief → storyboard with AI director chat → play + download

**Decision:** Smart Shot Videos has three pages. Page 1 takes the prompt and images. Page 2 is the
editable shot-plan storyboard with a docked AI Director chat: the user says what to change, the
model returns the whole revised plan keeping the ids of what it left alone, and only panels whose
content changed are redrawn. The storyboard ends with "Edit with AI" and "Create video" (which
opens page 3 and starts the render). Page 3 is just the player, Download MP4 and Recreate; the
compiled H3 prompt and per-cut retakes are folded under "Advanced". A one-line prompt is expanded
into production detail by the planner LLM and compiled into the MiniMax H3 brief format by code.

**Why:** The owner wants users to review and re-edit the plan by talking to it, not by hand-editing
every field, and wants the video page to be simple. Redrawing only changed panels keeps a chat edit
at ~$0.04 per panel instead of ~$0.60 for a whole sheet.

**Alternatives considered:** A diff/patch format from the model (fragile); redrawing the whole
sheet after every chat turn (slow and costly).

## 2026-09-18 — One LLM picker for the whole site, with fallback models

**Decision:** The front-page AI panel's "Website AI" section now has a searchable Model dropdown
(OpenRouter's catalogue with prices and image support) and two fallback models. Every app call that
asks for the hub's general model (DEFAULT_MODEL, AI_MODEL, or any hard-coded Claude model) is sent
to the picked model, then to the fallbacks if it fails; requests with photos skip models that can't
see images. Specialist models (image painting, audio listening, web search, video) are not changed.
The default fallbacks are Gemini 3.8 Flash and GPT-5.6 Sol, so no app depends on Claude. The Game
Creator builder section is labelled as Game Creator only.

**Why:** The owner doesn't want any app to depend on one vendor, and wants to switch the whole site
to any LLM from one place.

**Alternatives considered:** A model setting per app (26 places to keep in sync); using OpenRouter's
native `models` array (does not work on the Vercel gateway).

## 2026-09-19 — Higgsfield models go through muapi.ai, not a Higgsfield account

**Decision:** Whenever a repo, prompt, skill or video calls for Higgsfield, use the `higgsfield-models`
skill instead. It runs the same models (Kling 3, Veo 3.1/4, Sora 2, Seedance 2, Hailuo/H3, Wan, Nano
Banana, Seedream, GPT Image, Flux Kontext) through muapi.ai, the backend of
github.com/Anil-matcha/Open-Generative-AI, paid per generation with `MUAPI_API_KEY`. No Higgsfield
account, SDK or MCP. Higgsfield-only models (Soul, DoP presets) get the closest muapi substitute, and
the owner is told. Batches over about 5 paid videos need confirmation first.

**Why:** One pay-per-use key reaches the same models without a Higgsfield subscription. A single global
rule (`~/.claude/CLAUDE.md`) keeps every project on the same route.

**Alternatives considered:** The official Higgsfield MCP/account (subscription, and the owner doesn't
want it required); running the Open-Generative-AI app itself (a full UI when only the API is needed).

## 2026-10-02 — "Turn this into a LoRA" means an agent now, a dataset for later

**Decision:** Image Studio's new Vibe Lab will never train a LoRA. When the AI judges an image
distinctive, two things happen instead: the vibe immediately becomes a live agent in the Generate
tab (the model writes it a brief, a style block and an aspect, and the image stays on as its style
reference), and the vibe starts counting a dataset — every image filed under it adds a sample, with
the verdict stating plainly how far off a trainable set is ("usable as an agent now · 11/20 toward a
trainable set") and a captioned-ZIP export once it crosses 20. The app says which half is which out
loud and never implies a weight file exists.

**Why:** A real LoRA is a trained weight file needing 16–24GB of VRAM; the owner's RTX 3050 has 6GB,
so local training is not on the table and rented training costs money per attempt with nothing to
show until it finishes. The agent promotion delivers what the owner actually wanted — a look the AI
named becomes something you can generate with — on the first pass and for free, while the dataset
counter keeps the door to real training open without pretending it is already through it.

**Alternatives considered:** A Train tab queueing real training on RunPod (real cost per run, long
feedback loop, and the agent promotion makes it unnecessary for most vibes); a training manifest
only, with nothing generatable in the app (faithful to the word "LoRA", useless on the day you name
a vibe).

## 2026-10-02 — A stem the server cannot make is refused, so stems needed Demucs

**Decision:** Playing one part of a record on its own — the Mashup tool's new stem rack, where A's
vocal, B's drums or either record's bass is one click — is served by **Demucs** (`htdemucs`), added
to `tools/music-creator` as a fourth engine beside YuE2, AuK and SheetSage2 and reported in
`/health`. `POST /jobs/separate` now takes `vocals | music | drums | bass | other`, and
`engines.separation_route(mode)` decides at submit time: Demucs when it is installed, AuK for the
two stems it can really make, otherwise a 501 naming what to install. An AuK-only server is never
allowed to answer a request for drums with the backing track — the row goes dead in the rack with
the reason written in it. Installing Demucs stays optional (`pip install demucs`, or its own venv
via `--demucs-python`); until it is there the rack shows two live rows instead of five.

**Why:** AuK answers one question — where is the voice? — and on this pod it exposes no separation
entry point at all. Four-stem separation is the only honest way to let someone compare two records
part by part before spending GPU time on a mashup, and Demucs is an ordinary pip install with no
version fight in it. The alternative the app refuses is the one that would have cost nothing: label
the backing track "drums" and let the listener work it out. A control that looks live and plays
something else is worse than a control that says it cannot.

**Alternatives considered:** Mapping every element onto AuK's vocal/backing pair and calling the
backing "drums" (dishonest, and the reason this decision exists); band-splitting the backing with
filters in the browser to fake a kit (plausible-sounding, musically wrong, and invisible once it
is); making Demucs a hard requirement of the tool (would have taken the generated route, which
touches no stem at all, down with it on every server that lacks it).

## 2026-10-04 — One tray, not two tabs: Cook Connect reads whatever you hand it

**Decision:** Cook Connect's **Add a recipe** is a single composer instead of a choice between
"From a video link" and "Describe it". It takes a link, up to six photos, one video and the cook's
own words **in any combination**, and reads them as one dish. Two things carry it. First, **every
photo wears its reading** on its chip — `Auto` / `The dish` / `The writing` — because a recipe card
must be TRANSCRIBED (its amounts are the truth) while a plate of food must be INVENTED FROM (there
are no amounts to read), and that is a control the cook flips before a cent is spent rather than a
guess the model makes afterwards. Second, **the note is an instruction, not evidence**: it is kept
out of `caption`, labelled in the prompt as overriding every source, and applied to the amounts
rather than mentioned. Routing is invisible and decided by `needsReading` in
`src/lib/cook-connect/compose.ts` (20 tests): anything with a link, a photo or a video goes to
`/api/cookbook/import-from-link`, which is now Cook Connect's general reader and takes `images[]`,
`readings[]` and `note`; **words alone go to `/api/cook-connect/recipe`**, because that is the only
one of the two with a heuristic template behind it, so a keyless hub still hands back something
editable. Photos downscale at 1600px rather than Recall's 1280.

**Why:** the two lanes could not see each other, so a photo of a dish with "make it for six, no
dairy" had nowhere to go — whichever tab you picked, the other one's box was gone. The split was
never about what the app could read; it was about which form you had open. Verified end to end: a
drawn card reading *Serves 2 · 500 g gnocchi · 90 g butter · 12 sage leaves*, marked as writing,
plus "scale it to serve six", came back with the card's own title and wording and every amount
tripled.

**Alternatives considered:** keeping the tabs and adding a third "From a photo" one (a fourth lane
that still cannot see the other three, and the question "which tab does a photo *and* a link go
in?" has no answer); letting the model decide for itself whether a picture is a dish or a page
(it is right most of the time, and the times it is wrong are silent, paid for, and produce a
plausible recipe for a dish nobody photographed); sending photos through a new
`/api/cook-connect/photo` route (would have duplicated the link resolver, the video downloader and
the recipe normaliser to avoid renaming one route).

---

## 2026-12-07 — The house standard: the look is locked, and features must be obvious

**Decision:** there is now one bar, `house-standard`, and it runs on every UI job whether or not
a design skill is named. Two things are locked:

1. **The look** — large, minimal, glass, futuristic, with numbers not adjectives: nothing under
   15 px, primary buttons ≥ 56 px, tap targets ≥ 44 px, one accent hue under 8 % of the pixels,
   a dark field with glass tokens and grain, and springs rather than eases for motion.
2. **The Obvious Features Law** — a feature reachable only by hovering, by an unlabelled icon,
   inside a three-dot menu or by a keyboard shortcut is *not shipped*. Every page opens with a
   visible Feature Rail (`data-rail`) naming what it can do, there is exactly one `data-primary`
   per screen, and everything is ≤ 2 clicks from the landing page.

The default stack with no skill named is fixed — `house-standard` (floor) + `design-intelligence`
(process) + `interactive-web-studio` (lead) + `animate` + `impeccable` last. A named skill
replaces the **lead only**; it can swap the palette and even the glass, but never the scale floor
or the Features Law. The bar printed in every report is: design check 0 fails · Feature Legibility
0 fails · `jury` ≥ 8.5.

**Why:** the last builds were not random by accident — `design-intelligence` explicitly refuses to
pick a look ("the base skill owns every aesthetic decision") and the lead rotated between five
skills depending on page type, so the aesthetic was a dice roll per build. Nothing anywhere
checked whether a feature was *findable*: the design check only ever *warned* on small tap
targets and said nothing at all about unlabelled icons or hidden menus. And this repo had no
`components.json`, so the Magic UI / Aceternity / React Bits registries could not be installed
from here at all — the "real components on every page" rule was impossible to satisfy locally.

**Alternatives considered:** keeping the rotating lead and only adding a feature-visibility
checker (leaves the look a dice roll, which is half the complaint); folding the rules into
`design-intelligence` (it is deliberately look-agnostic and used verbatim by the Jarvis app
briefs, so adding an aesthetic to it would change every client build's brief); a DESIGN.md per
project via `design-md-library` (per-project means per-project drift — the point is one bar across
everything).

**Note on a conflict resolved:** `design-intelligence` bans "glass or blur as a substitute for a
direction". That ban stands. Glass is now the house *material*; the lead still owes a direction in
4–6 lines, and glass with no direction fails both gates.

## 2026-12-07 — The hub leaves Vercel for Coolify on a box we own

Vercel paused the whole team (`FAIR_USE_LIMITS_EXCEEDED`, overage type
`fluidCpuDuration`) and all 8 live sites answer HTTP 402 `DEPLOYMENT_DISABLED`.
The decision is **Coolify on a rented ~$5-7/month Linux box** — 2+ vCPU, 8 GB RAM,
Ubuntu 24.04 — hosting all 8 sites. Runbook: `docs/coolify-migration.md`.

**Why:** measured, not guessed. `vercel usage` for Dec 1-8 (seven days) against
Hobby's monthly allowance: Fluid Active CPU **6.1 h vs 4 h**, function invocations
**2.03M vs 1M**. Being 6-8x over on two separate meters is not something a config
change fixes. 2.03M invocations a week is ~3.3 requests per second continuously —
the hub's own polling (`Deck.tsx` 2.5s, `gods-eye` 2s, `game-creator` 3-5s,
`useUpdates` 60s, the memory MCP from three machines). Per-invocation billing is
the wrong model for an always-on polling agent platform; the identical polling
costs nothing on hardware we own.

**Why not the free plan:** a paused Hobby team does not resume by itself — Vercel's
docs offer only "Contact Support" or "Transfer to a Pro team", and the API's
`unpauseAt: 2027-01-06` is not an auto-resume. Support goodwill would be spent in
about four days at 6.1 CPU-hours a week. Hobby is also personal/non-commercial only
(ToS 4) and three of the sites are clients'.

**Why not the existing VPS (199.47.240.209):** it is Windows Server running Docker
inside WSL2. Coolify does not support WSL, and WSL there is session-bound with a new
NAT address every start — the reason `searxng-boot.ps1` exists. Fine for SearXNG,
wrong for the sites.

**Alternatives considered:** Vercel Pro (~$20 plus roughly $39/month of metered
infrastructure at the current rate — the bill that caused this); asking support to
unpause and cutting the polling (a stopgap that re-trips, and leaves the ToS breach);
Cloudflare Workers free (the hub's AI routes blow past the free 10 ms CPU per
invocation); the static client sites to Cloudflare Pages (genuinely free and still
worth doing, but it does not house the hub).

## 2026-12-08 — Cloudflare Workers, not a $5 box

The hub now hosts on **Cloudflare Workers** via the OpenNext adapter. Commit `23d31374`
on main is the 2026-11-07 `chore/host-on-cloudflare` work rebased 400 commits forward and
re-verified in the real `workerd` runtime. Coolify on a rented Linux box — decided the day
before — is kept as a live alternative, since the `Dockerfile` and `output: "standalone"`
also landed on main (`65a000aa`, `c7d3643d`).

**Why:** a complete, workerd-verified migration already existed and had never been
deployed, at the same price as the box, with no server to patch, firewall or back up.
Re-measured on current main: **Total Upload 58.0 MiB against Cloudflare's 64 MiB Worker
size limit**, pages 200, a POST route 202 and its GET 405, assets served through the
ASSETS binding, and a clean worker log.

**What it costs in capability:** anything that shells out — yt-dlp, ffmpeg, Video Studio's
local engines — cannot run on a Worker, and routes that read committed files at request
time return empty. Neither is a new loss; both were already dead on Vercel, and the repo's
pattern is to hand those jobs to the PC through In Queue. A box would have *gained* those,
which is the trade that was made.

**Two numbers to keep an eye on:** the bundle was 34.8 MiB on 2026-11-07 and 58.0 MiB now,
leaving ~6 MiB of headroom — the fix when it runs out is to move static and binary data
out of the bundle into R2 or Workers Static Assets. And Workers Paid is required for **CPU
time, not size**: the 64 MiB limit is the same on Free, but Free allows 10 ms of CPU per
request against Paid's 30 s default.

**Alternatives considered:** Coolify on a rented box (more capability, but a machine to
own and patch); Vercel Pro (~$20 plus ~$39/month of metered infrastructure at the measured
rate); asking Vercel support to unpause Hobby (re-trips in about four days at 6.1 CPU-hours
a week, and leaves the non-commercial breach); the laptop with the existing cloudflared
tunnel (free, but only up while the laptop is).

## 2026-12-08 — bighomieai.com is live on Cloudflare, and Vercel is out of the path

The move decided earlier today is finished and verified from outside: `bighomieai.com`
resolves to Cloudflare, serves a valid certificate, and answers from the Worker
(`Server: cloudflare`, `x-powered-by: Next.js`, no Vercel headers). `/` redirects to
`/login?next=/`, `/login` and `/legal/privacy` return 200, and `/legal/privacy` came back
in 0.14 s. The 402 `DEPLOYMENT_DISABLED` the domain had been serving is gone.

**What it took beyond the migration commit**, both found by reading the actual build log
rather than guessing:

- **The deploy was rejected twice for source-map size**, not Worker size:
  `total sourcemap size is too large, encoded sourcemaps must not exceed 60 MiB
  (received 74873 KiB)` — while the Worker itself was 54.0 of its 64 MiB. Wrangler's
  config schema says it uploads source maps for any Worker with `observability` enabled
  unless `upload_source_maps` says otherwise, and this Worker enables it. `wrangler.jsonc`
  now sets `"upload_source_maps": false`. **A `wrangler deploy --dry-run` cannot catch
  this**, because a dry run never uploads — which is why the earlier verification, which
  was correct about the 64 MiB limit, never saw the second limit sitting behind it.
- **`cf:build` bypassed the Google Fonts retry.** It called `next build` directly, so the
  flake that `scripts/build-retry.mjs` exists to absorb would have failed roughly every
  other build. `cf:build` now runs `npm run build` and packages with `--skipNextBuild`.

Both are in commit `f3736a07` on main.

**Deploys are automatic.** The GitHub connection is live: a push to `main` builds and
deploys with no further action. Build command `npm run cf:build`, deploy command
`npx wrangler deploy`, root `/`.

**Secrets:** 13 runtime secrets uploaded with `wrangler secret bulk`, all `secret_text`
(write-only, not readable back), `SUPABASE_SERVICE_ROLE_KEY` among them. The three
`NEXT_PUBLIC_*` values are build variables, not secrets — they are inlined into the
browser bundle, so a secret would arrive too late to help. **`SUPABASE_ACCESS_TOKEN` was
deliberately NOT sent**: it carries schema-modification rights and stays on the laptop.

**DNS:** the Vercel `A` record (`76.76.21.21`) and `www` CNAME (`cname.vercel-dns.com`)
were deleted so Cloudflare would accept the Custom Domain — it refuses to overwrite
externally managed records. The three Zoho MX records and five TXT records (SPF, DKIM,
DMARC, Zoho and OrcaRouter verification) were left alone; they carry the domain's email
and have nothing to do with hosting. `search.bighomieai.com` was also deleted: it pointed
at `199.47.240.209`, the VPS that is no longer ours, so it was a subdomain aimed at a
machine a stranger now controls.

**Still open:** `www.bighomieai.com` does not resolve — the old CNAME is gone and the
Custom Domain for `www` was not added. Nothing behind the login has been exercised yet.
The Vercel GitHub integration is still connected and will keep posting failing checks.
`TIMELINE_PASSWORD` and `JARVIS_MCP_USER_ID` are unset, and twelve local-only variables
(Plaid, `FINANCE_ENC_KEY`, `RECALL_PASSWORD`) were deliberately left off the live site.
