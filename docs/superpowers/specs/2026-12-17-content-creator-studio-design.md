# Content Creator Studio — build spec

Upgrade of **Personas Studio** (`/apps/personas-studio`, code under `social-personas`).
Written 2026-12-17. Stage 1 of `app-pipeline`. **Depth: `commercial`** — there is a server, data
leaves the browser and it is deployed. The app stays completely **free**: no prices, no paywall, no
upgrade moment anywhere. (`commercial 2x` would switch that on; nobody asked.)

---

## 1. The end goal beyond the goal

Not "a scheduler". The owner wants to **run several creator identities at once without being the
bottleneck in any of them** — so that on any given morning the studio already knows who each
persona is, what it sounds like, what it should be talking about this week, which videos are being
made for it and which are approved to go out; and the owner's only job is to say yes.

Two consequences that drive every decision below:

- **The persona file is the product.** Everything else — ideas, scripts, videos, captions, voices —
  is generated from it. If a model has to be told who the persona is a second time, the file failed.
- **Nothing posts unasked.** The owner's approval is the only gate between a draft and the world,
  and it is enforced on the server, not in the UI.

## 2. Named quality bar

Stage 4 scores against these by name. Not adjectives.

| Surface | Must stand next to |
|---|---|
| **Headline bar** — planning and calendar | **Planable's content calendar with per-channel preview**: every post rendered as it will actually appear, channel switcher on the post itself, approval states visible on the calendar |
| The persona profile card | **Spotify's artist page** — identity legible in two seconds, no form |
| The draft board and approvals | **Linear's issue view** — dense, keyboard-first, state changes without a dialog |

## 3. What is in

The eleven features the owner picked, plus the backend work they require. Each has a definition of
done; none of these may ship as a stub, a disabled button or a "coming soon".

### F1 · Persona profile card
One screen replacing the eight scattered fields (`overview`, `niche`, `contentTypes`, `audience`,
`tone`, `goals`, `avoid`, `aboutMe`). The fields stay in the data — the screen is the change.

Layout: picture + `@handle` + one-line purpose at the top; then four blocks — **Audience**,
**Pillars**, **Voice** (written sample + a play button for the cloned voice), **Never say**. Every
block edits in place; no modal, no save button.

Done when: a persona reads at a glance on a 390 px screen, and `aboutMe` versioning
(`saveAboutMe`) still records every edit as a new version with history (it is the proof behind
"what did it sound like when that post worked").

### F2 · Voice notes and a cloned voice
Upload voice notes as the reference for how the persona talks; clone it; narrate videos with it.

- Storage: Supabase bucket `persona-voice`, rows in `persona_assets` (§5) with `role: 'music'`
  → no. Voice notes get their own kind: `kind: 'voice'`, `use: 'reference' | 'clone-source'`.
- **Cloning runs free and local on the PC**, never a paid cloud voice. Reuse the AuK cloning
  already in `tools/music-creator` through the jarvis-bridge; the hub never calls a paid TTS.
  House rule: no paid or cloud generation unless the owner names the service.
- Transcript of each note is pulled once and stored — it doubles as a writing sample in the
  persona's actual spoken register, which is the single best input to F3.
- **R4 degrade:** PC off → the note is still reference text for the written voice, and narration
  falls back to Phonon's fixed voice (`tools/phonon-tts`), with one line on screen saying so.

Done when: a note is uploaded, transcribed, and a cloned narration of one draft script plays back
in the app.

### F3 · Writing samples library
10–20 real posts per persona marked **on-brand**, plus a few marked **off-brand**. Sources: paste,
or pick from `posts` already synced, or a voice-note transcript.

Injection order into every generation, and this order is the rule:
`aboutMe` (verbatim) → on-brand samples → off-brand samples labelled as such → lessons → engagement
data. The numbers may change *what* it talks about, never *how* it sounds — the existing contract
on `aboutMe` extends to samples.

Selection when there are more than fit the context: most recent 6 + top 4 by composite score, so it
tracks a voice as it changes.

Done when: generated captions for two personas with different samples are recognisably different,
and the prompt builder has a unit test asserting the injection order.

### F4 · Look book
The pictures, clips, fonts, colours and music the persona always uses.

**It uses Video Director Chat's own vocabulary, unchanged** — `RefRole` from
`src/lib/video-director/types.ts`: `character | location | object | style | inspiration | music |
footage | ask`. Same strings, so the hand-off in F7 needs no translation layer and nothing can drift
out of step.

Done when: a persona's look book items appear in a Director Chat brief as references with their
roles already set, with no mapping code between them.

### F5 · Content pillars and series
3–5 pillars per persona (`{ id, name, why, share }`) and named recurring series
(`{ id, name, pillarId, cadence }`). Every idea and draft carries `pillarId`.

- The calendar shows pillar balance against `share` and says which pillar is starved.
- Ideas generation is constrained by pillar, which stacks with — never replaces — the existing
  enforced exploit / explore / wildcard split.

Done when: asking for ideas with a starved pillar returns ideas for that pillar, and the balance
read-out moves.

### F6 · Content calendar
Month, week and grid views. Drag to reschedule. Every slot shows persona, platform, approval state
and **media state** (F8).

- **Per-platform preview** is the headline bar: a draft renders as a TikTok post, an IG reel, a
  YouTube Short, an X post, with a channel switcher on the post itself.
- Drag writes optimistically and reconciles against the server; a rejected move snaps back with a
  plain-English reason (R3).

Done when: a drag on a phone reschedules and survives a refresh on the laptop (D3).

### F7 · Plan a whole week in one pass
"Plan my next 14 posts" → written, slotted into empty calendar slots, balanced across pillars,
spread over the persona's own best hours (already computed in `AnalyticsTab`).

Every post lands as a **draft in `idea` stage, unapproved**. A batch plan never schedules anything.

Done when: one press fills a visibly balanced week, and nothing in it is scheduled.

### F8 · Make it in Director Chat
A planned post hands its brief, cast, look book and voice to Video Director Chat or Video Studio
Arena; the finished clip comes back attached to the draft.

The contract is one pure, tested module — `src/lib/social-personas/handoff.ts`:

```
personaBrief(persona, draft) -> {
  story, vibe, refs: RefItem[], castTokens, voiceId, aspect, lengthSec, workflow?
}
```

- Out: open `/apps/video-director` seeded from that brief. `Draft.recipe` already exists for
  workflow/style/skills — keep it.
- Back: Director Chat writes `videoId` and the rendered media key onto the draft. `Draft.videoId`
  and `hubIdeaId` already exist and `useBoard.ts` is already the shared controller for both studios
  — this is the missing *door*, not new plumbing.

Done when: a draft opened in Director Chat arrives with cast and look book populated, and its
finished render appears on the calendar slot without a manual upload.

### F9 · Render queue on the calendar
Each slot's media state: **none · rendering (with progress) · ready · failed**. Progress comes from
the existing queue poll in `useBoard.ts` / `applyJobsToBoard`; no second poller (A1 — the calendar
updates itself, the owner never presses refresh).

Done when: starting a render in Director Chat moves the calendar slot to "rendering" within one
poll, with no reload.

### F10 · Approved schedule
Per-persona approval mode: `none | optional | required` (Planable's model, minus multi-level —
there is one approver).

The rule, and it is enforced **server-side**:

- A draft cannot enter `scheduled` while mode is `required` and `approvedAt` is unset.
- `/api/social-personas/schedule` rejects it with a plain-English 400 (S4, R3).
- `/api/social-personas/publish/tick` **re-checks approval at publish time** and skips anything
  unapproved. A UI-only gate is not a gate.
- Approving a draft that already has a date schedules it on the spot — that is the whole point of
  calling it an approved schedule.
- Approval is confirmed once before it can auto-publish (S7): "This goes out on its own at 18:30.
  Approve?"

Done when: the tick route refuses an unapproved draft when called directly with its key, and the
calendar shows the approval state on every slot.

### F11 · One draft, every platform
One draft, a variant per account: caption, hashtags, aspect, first comment, and the trim.

- Variants are generated from the base draft, then editable per platform; an edited variant is
  never silently overwritten by a regeneration.
- **Pre-flight check** — pure function `preflight(draft, variant, account) -> Problem[]`: caption
  over `CAPTION_LIMIT`, wrong aspect, video too short/long for the platform, a word from the
  persona's `avoid` list, missing media. Blocks queueing, names the fix.

Done when: a draft with a 3,000-character caption cannot be queued to X, and the message says
which platform and by how much.

## 4. The hard feature, written down so it cannot become a TODO

**F8 + F9 — the video round trip.** Every one of the other nine is a screen over data this app
already holds. F8/F9 is the only one that crosses an app boundary, and it is the whole reason for
the upgrade: autoposting is pointless if the thing being posted still has to be fetched by hand.

It is explicitly in scope, both directions, in the first delivery. If anything gets cut, it is not
this.

## 5. The backend upgrade

Today **the entire board is one JSON blob** in `app_state` under `social-personas:v1` — every
persona, every post, every stat snapshot, every draft. Adding voice notes, samples, a look book and
a month calendar to that blob makes it the app's ceiling.

**Split by shape, not by table count:**

| Stays in the blob (`social-personas:v1`) | Moves to Postgres |
|---|---|
| Persona identity, `aboutMe` + history, `learn` settings, pillars, series, approval mode, inbox prefs, nickname order | `posts`, `drafts` (+ variants), `lessonLog`, assets |

Settings-shaped data is small, read on every screen and benefits from the instant localStorage
read. Row-shaped data that grows without bound does not.

New migration, **additive only** (D1 — nothing dropped, renamed or truncated):

```
persona_posts          (id, uid, persona_id, platform, external_id, url, caption, thumbnail,
                        posted_at, stats jsonb, history jsonb, draft_id, source, title, format,
                        topic, hook, summary, watched, analyzed_at, from_idea_id, lever_keys[],
                        about_me_version, based_on_lesson_version)
persona_drafts         (id, uid, persona_id, title, hook, caption, hashtags[], outline[], notes,
                        stage, scheduled_at, approved_at, media jsonb, video_id, hub_idea_id,
                        recipe jsonb, results jsonb)
persona_draft_variants (id, uid, draft_id, account_id, caption, hashtags[], aspect, first_comment,
                        trim jsonb, edited_by_hand bool)
persona_assets         (id, uid, persona_id, kind: 'voice'|'image'|'video'|'audio'|'font'|'colour',
                        role,            -- RefRole, verbatim from video-director
                        use, storage_key, name, mime, bytes, transcript, meta jsonb)
persona_samples        (id, uid, persona_id, text, label: 'on'|'off', source, post_id, score)
```

- **RLS on, NO policy, every table** — the hub's posture for server-owned data, from
  `supabase/migrations/20261125000000_queue_247.sql` and `public.server_docs`. This is stricter than
  S2's wording asks for, not looser: with no policy the publishable key cannot read a row at all,
  only the service role can, and the owner-only check in middleware cannot be routed around. A
  policy would be right if a browser were ever meant to read these directly. It is not.
- **Unique index** `(uid, persona_id, external_id)` on `persona_posts` — the dedupe that
  `mergePosts` does in memory becomes a database guarantee (D5).
- **One-time import** from the blob on first load, idempotent, keyed by existing ids. The blob's
  copy is left in place untouched until the import has been verified live, then trimmed in a
  second, separate change. Never both in one deploy.
- Buckets: `persona-voice`, and the existing `social-personas-media` keeps draft media.

Also fixed here, since it is the same layer:

- `canAutoPost` covers TikTok / Instagram / Facebook only. **Add YouTube Shorts** (the OAuth
  connection already exists and already carries upload scope potential) **and X**. Anything still
  not postable by API stays the one-tap manual flow — that behaviour is correct, not a gap.
- Rate-limit every AI route in this app (S5) — ideas, week plan, variants, voice. Fire 50, get a
  polite refusal.

## 6. Checklist rules this build must clear

Cited by code, per the house rule.

- **Phones** — U1 (390 px, calendar drag must not trap the swipe), U9 (every card opens on a tap; 16 px inputs), P5 (look book bulk upload)
- **Users & data** — L1/S3 (owner-only stays enforced in middleware, not by hiding buttons), S2 (RLS + policy on all five tables), D1 (additive migration), D5 (unique index + idempotent import), D3 (phone → laptop sync), D6 (undo on deleting a persona, asset or draft), R6 (a typed caption survives a failed save)
- **What shows** — U6 (drafts and posts newest first), U4 (empty states that say what to do next — a new persona has no samples yet, and the screen says how to add them), U7 (search across drafts and posts), U2 (Lighthouse a11y 95+), **U8** (frosted reading layer — this app sits on Jarvis's moving background), U5
- **Automatic** — A1 (calendar and render state update themselves)
- **Words & errors** — R1, R2 (every crash into Site errors), R3 (pre-flight and schedule refusals in plain English), **R4** (no keys → demo mode: no voice clone, no AI ideas, templates and manual posting all still work and say what each key unlocks)
- **Speed** — R5, P1 (2.5 s on a phone), P2 (look book thumbnails compressed), P3
- **Safety** — **S7** (confirm before approving anything that then auto-publishes, and before a delete), S1, S4 (server-side validation on every new route), S5 (rate limits)
- **Shipping** — O1 (`npm run verify`, which is the CI workflow), O2, O6 (setup done for the owner, not listed at them), O7 (deploy and test live), **O8** (any chat here goes through the one harness — `askJarvis`/`askBrain` with a registered lane; `npm run check:chats` passes)

## 7. Look (Stage 2 direction)

`house-standard` is the locked floor — large, minimal, glass, futuristic, and the **Obvious
Features Law**: nothing small, nothing hidden, no unlabelled icons, a visible Feature Rail on every
screen, two clicks maximum. `design-intelligence` runs the process (mode `redesign`).
**`interactive-web-studio` leads**; `animate` for the calendar and state transitions; `dataviz` for
the pillar balance, growth curves and stat tiles; **`impeccable` closes**.

- One `data-standout` and one real sourced `data-component` on **every** screen — profile,
  calendar, board, analytics, inbox. Not just the home screen.
- Search the Magic UI and shadcn MCPs before writing layout code. (Both MCP servers timed out at
  the start of this session — retry them, or source components by URL, rather than hand-rolling.)
- Banned, because they are what reads as basic: centred card grid on a grey page, Inter at one
  weight, `shadow-sm` boxes as the only depth, emoji as icons, primary-blue button on white, no
  motion or motion on everything.

## 8. Rename

Title only. **The slug, routes, API paths, bucket and the `social-personas:v1` key do not change** —
renaming the key would strand every saved persona, and deleting the catalog entry is what silently
killed the old Cookbook Genie card.

Change: `title` in `src/lib/catalog.ts` → "Content Creator Studio"; `tag` to match; the heading in
`SocialPersonas.tsx` / `StudioHome.tsx`; the Personas pane label in Jarvis's dashboard;
`docs/apps/personas-studio.md`; then `npm run apps:index` and `npm run apps:records`.

## 9. Build order — ship-first

Each phase deploys and is usable on its own. The owner sees progress on a page refresh; there is no
apply button and no second manual pass.

0. ✅ **Rename + migration + import.** No visible change but the title. Verified live before anything
   reads from the new tables.
1. ✅ **The persona profile card** — F1, F3, F4 (voice notes stored and transcribed; cloning not yet).
2. ✅ **Planning** — F5, F6, F7. This is the headline bar; it is where Stage 4 scores.
   Shipped 2026-12-17: pillars with shares + a starved read-out, a month view on the same drag
   handlers as the week, per-platform preview on the post itself, and "plan the next 7/14" using
   the existing writer and slotter. Also, unasked but inside the same screen: an agent you can
   talk to in the studio (one harness, `content` lane), which can start a channel — nothing could
   before, since every video_* tool begins by FINDING one.
3. ✅ **Posting** — F10 and F11 done. Shipped 2026-12-17: `approvalMode` per channel and
   `approvedAt` per post, enforced by the SERVER in both places — the schedule route refuses an
   unapproved post, and `runDue` (the one publish path, so the tick and "post now" both) asks again
   at the moment of posting and holds the job 15 minutes with the reason on it, because approval
   can be withdrawn after queueing. Approval state on every slot. `preflight.ts` is now the one
   place that knows what is wrong with a post, and `blocker()` delegates to it instead of keeping
   a second copy. F11’s variants followed: one post, a per-account override (never a copy), with
   an edited version never overwritten by a regeneration. They live on the draft in the board,
   not in `persona_draft_variants` — the draft’s own caption is in the blob, and splitting one
   post’s words across a blob and a table would be two homes for one thing. The table stays for
   the day the server needs to read them; publishing reads the caption off the job, which is
   built in the browser.
4. ✅ **The video round trip** — F8, F9. Shipped 2026-12-17: `handoff.ts` `personaBrief` (pure,
   tested) hands a post to Director Chat with cast, look book, voice and aspect filled in;
   `toDirector.ts` creates the Production with `sourceDraft` and marks the draft rendering before
   navigating; Director shows a banner on any production that came from a post, and
   `/api/social-personas/attach` copies the clip into the personas bucket so the post gets an
   ordinary media key. The slot is written through the studio’s own `mutatePersona`, so it updates
   on the existing poll — no second poller, no reload, no manual upload. Sending the clip is a
   press, deliberately: a production renders several shots and only the owner knows which is the
   post.
5. ✅ **Voice cloning on the PC** — F2's clone half. Not "through the bridge" in the end: the
   job goes through **In Queue** (`app:personas-studio`), the same door every other heavy job
   here uses, because the bridge only exists while a tab is open and a voice takes minutes. The
   hub’s half is the readiness check, the per-note permission tick and the brief; the cloning
   itself is the PC’s, locally and free (AuK / Phonon), and the result returns as an asset with
   `use: "clone"`.

Remaining depth (weekly report, hook lab, swipe file, repurposing) goes to Backlog cards and the
24/7 agents after phase 4 ships, never before.

## 10. Must keep working

Regression list. Each of these has burned a session before or is load-bearing:

- **The shared board controller** (`useBoard.ts`) stays one board, one save, one account sync, one
  queue poll, for both Personas Studio and Video Studio. `videoId`, `hubIdeaId` and `recipe` survive
  every save.
- `aboutMe` is injected **verbatim and first**, ahead of engagement data.
- The enforced exploit / explore / wildcard idea split, and `exploreFloor` never 0.
- The lesson log is append-only; the diff between two versions is the visible self-improvement.
- A deleted shipped persona stays deleted (`dismissed` in the blob — `loadBoard` seeds by absence).
- Auto-publish for Instagram reels and Facebook Page video; TikTok landing in the creator inbox.
- The Message Inbox: messages stay on the platform and on the device, never in the synced blob.
- YouTube never auto-posts today — if F5's YouTube Shorts posting lands, it is opt-in per account
  and off by default.

## 11. Stage 4 gate

Scored against Planable's calendar + per-channel preview, at 390 px and desktop, with the design
check (`--mode redesign`), `web-design-guidelines`, and `jury` last.

Pass needs **all** of: named bar ≥ 8.5 · design check 0 fails · Feature Legibility 0 fails · every
`commercial` axis ≥ 8.0 · **Foundation binary-pass** — RLS on all five new tables with the service
role as the only reader,
server-enforced approval, demo mode with no keys, legal/account surfaces inherited from the hub,
billing wired but off. Two rounds, then escalate to `gauntlet-loop`.

Foundation here is **not** N/A: it is inherited from the hub's login and middleware, and the new
tables' RLS and the server-side approval gate are this build's share of it.
