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

## 2026-11-18 — Jarvis speaks locally with Phonon 31M; fish.audio becomes the net, not the voice

**Decision:** Jarvis's speaking voice is **Gradium Phonon running on this machine's CPU**, served by
`tools/phonon-tts` and selected with `TTS_BACKEND=phonon`. `/api/tts` was rewritten around
`src/lib/voice-studio/backend.ts` `resolveTtsPlan(env)`, which returns a primary backend **and a
fallback**: with `FISH_API_KEY` still set, fish.audio catches a Phonon server that is not running,
because a laptop asleep is an everyday state rather than an outage and the browser's
`speechSynthesis` voice is worse than a paid round-trip. The deployed site keeps fish.audio
regardless — Vercel cannot reach `127.0.0.1` — so this is a backend selector, not a migration.
The model is **`phonon-31m-en`, not the 40M** the search started from.

**Why:** the hosted call cost a network round-trip on every sentence Jarvis spoke, plus a key and a
free-tier quota, for a voice that stops working on a train. Phonon answers in ~1.0 s for a 5.3 s
sentence (~5.5x realtime) from a 65 MB `q8` checkpoint, with 102 voices, and — the surprise — it is
**CPU-only**: `ptts.available_devices()` returns `['cpu']`, there is no CUDA backend, so this is the
one local model the 6 GB VRAM ceiling in `aios/context/my-computer.md` does not apply to. 31M over
40M on two counts: the 40M weights are **CC BY-NC 4.0**, so they could never ship in a commercial
app, while 31M is **Apache 2.0**; and on Gradium's own English benchmarks 31M scores *higher*
(Elo 2098, hard-set WER 1.5%) — 40M buys fr/de/es/pt, not a better English voice.

**Alternatives considered:** keeping fish.audio alone (the status quo, and the thing that fails
offline); pointing the existing `TTS_BACKEND=self-hosted` branch at Phonon (that branch speaks
fish-shaped msgpack, so Phonon would have had to impersonate another vendor's wire format — a
`phonon` mode sending plain JSON is honest and leaves the fish path untouched); accepting the 40M
terms on HuggingFace and setting `HF_TOKEN` (left documented as opt-in in
`tools/phonon-tts/README.md`, since the licence rules it out of anything shippable); running
Phonon's OpenAI-compatible Docker image instead of a 200-line stdlib server (a Linux container and
a daemon to manage, for one POST endpoint on a Windows laptop); and cloning the owner's own voice
locally — not possible, the open checkpoints report `supports_voice_cloning: false` and Gradium's
cloning is a cloud call, so cloning stays on fish.

## 2026-12-10 — Shipping the hub means pushing to `main`, never `npm run cf:deploy` from the PC

**Decision:** The hub goes live by **pushing to `main`**. Cloudflare **Workers Builds** — configured
on Cloudflare's side, which is why there is no deploy workflow in `.github/workflows/` — builds
main's tip with `npm run cf:build` and runs `npx wrangler deploy` by itself, about **4.5 minutes**
after the push. A manual `npm run cf:deploy` from this laptop is the fallback for when a push cannot
be made, not the normal route. After a push: wait ~5 minutes, then `npx wrangler deployments list`
and check the newest deployment postdates the push.

**Why:** a PC deploy has taken `bighomieai.com` down repeatedly and the build was green every time.
`cf:deploy` packages the Worker out of `.next`, and several Claude sessions share this checkout with
Stop hooks that each end in `next build` into that same `.next` — so OpenNext bundles a directory
that moved underneath it, `getMiddlewareManifest()` never gets patched, and every rendered page
answers 500 with the cause visible only in `wrangler tail`. Cloudflare's builder is a clean container
with nothing else writing `.next`, which is exactly why the site healed by itself on every push and
broke again on the next hand-deploy. The same night, a hand-deploy from a worktree with no
`.env.local` baked empty `NEXT_PUBLIC_SUPABASE_*` into the browser bundle and served `/apps/jarvis`
to anyone at 200 instead of redirecting to sign-in. Pushing has never produced either failure.

**Proving a push actually went live** (the auth wall blocks pages, but `/_next/static/*` is public):
pick a string the change ADDED whose old form it REMOVED, list the chunks `/login` references, fetch
each and grep for both. New present and old absent is proof. A 401 on a new `/api` route proves
nothing — middleware 401s every `/api/*` path, including invented ones.

**Alternatives considered:** keeping the hand-deploy as the default and relying on the build lock
that now wraps packaging (it closed the race between sessions, but a worktree with a junctioned
`node_modules` still shipped an unpatched handler — the lock was not the whole cause, and a
`wrangler deploy --dry-run` cannot see either fault); giving each deploy its own worktree with a real
`npm ci` (correct, and several minutes plus a second node_modules per deploy for something the push
already does in a clean container); and having the Stop hooks stop running `next build`, which would
remove the gate that catches App Router mistakes nothing else sees.
