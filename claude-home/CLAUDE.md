# Where things live — read this before you search

| Need | Go to |
|---|---|
| **The map of this machine** — every repo, which branch is live, which paths are dead | `~/.claude/MAP.md` |
| Who the owner is · their business · 90-day priorities · their computer | `~/.claude/aios/context/` |
| Locked decisions and why | `~/.claude/aios/decisions/log.md` |
| **What you already have access to** — CLI logins (gh, vercel), MCP servers and which are down, the VPS and how to reach it, domains and DNS, which keys exist, what is NOT installed | `~/.claude/aios/connections.md`. **Read it before testing access or installing anything** |
| **The apps repo = the owner's plugins app.** One GitHub repo, **ONE local folder** (owner, 2026-12-15: *"there should only be 1 folder"*) | **`C:\Users\honey\Projects\ultimate-assistant-os`** — work there, then read its `AGENTS.md`. **This folder also serves `bighomieai.com`**, as the Cloudflare Worker `ultimate-assistant-os` built from `main`; there is no separate bighomieai repo or folder. **Truth is GitHub `main`**: if the checkout is behind `origin/main`, say so before building. The old clones `C:\dev\jarvis-plugins-studios` and `C:\dev\claude-code-files` were **deleted 2026-12-15** — never recreate them, and never make a second clone: that split is what cost a whole session. Work that was only on this machine is on GitHub under `save/*`. **Do not call it "the hub"** (owner, 2026-12-04: *"there is no hub anymore only my app plugins"*) — it is the plugins app, and every app, website and studio of theirs lives inside it |
| **Where the owner's websites are** — all of them, one tab | **Website Studio › "My websites"** (`/apps/website-studio`, `src/components/website-studio/Library.tsx`). It is a **view, not a folder**: it reads three sources in place — **Client Review** projects (client sites, and apps already opened), **App Builder** drafts that have not produced a site yet, and catalog apps nobody has opened yet (those get a project on first open). Nothing is copied; ids and link secrets stay where they are. So *"where does a new website go?"* → it is made through App Builder / Client Review and **appears** in My websites. Never invent a `sites/` or `client-sites/` folder — there isn't one |
| **Every app the plugins app ships** | `src/lib/catalog.ts` `PROJECTS` — **48** as of 2026-12-04, in 7 categories: AI 15 · Video 11 · Apps 10 · Utilities 6 · Websites 3 · Image 2 · Music 1. The `Websites` **category** holds only the three website *tools* (Website Studio, Website Redesigner, APEX/01 Kart Teardown) — **not** the owner's actual websites, which are in My websites above |
| **Slug ≠ title — check both before you say an app is missing** | Several apps are renamed in the catalog without changing the slug. The one that has burned a session: **"Music Video Studio" is slug `seedance-studio`** (`/apps/seedance-studio`, `src/components/seedance/`). Search `catalog.ts` by `title:` as well as `slug:` |
| **What an app or website does — every feature, how it looks, every edit** | **`docs/apps/<slug>.md` in the plugins-app repo — one record per app, the truth.** Hand-written half: what it does, Features, Must keep working, Requested, `Record reviewed:` date. Generated half ("From the code"): pages, routes + who can call them, sign-in, tables + RLS policies, saved keys, env keys, tests — `npm run check:records` (in verify) fails when it is stale. **Every edit starts from Change it:** `npm run change-it -- <slug> "what to change"` in the repo, or Projects Timeline (`/apps/projects-timeline`) › the app › **Super Prompt › Change it** (same prompt; **Rebuild** is the from-scratch one). Update the record in the same commit. Index: `docs/apps/README.md`. For a repo outside the plugins app, use **Repo brief**, which exports an `AGENTS.md` |
| Local music-video renders (no git) | `C:\dev\music-video-studio` — **song workspaces only** (`demo/`, `story/`: `song/ plan/ scene/ clips/ review/ final/`). Its `studio/` subfolder (a standalone duplicate app, Node, port 4870) was **removed 2026-12-04** at the owner's request — Recycle Bin, 1.02 GB, recoverable until emptied. **The Music Video Studio app is now only `/apps/seedance-studio`** in the plugins app. Never recreate `studio/` |
| **Making any image or video** (free, local GPU) | **WanGP in Pinokio** — `C:\pinokio\api\wan` (app code `app\`, weights `app\ckpts\`, Python `app\venv\Scripts\python.exe`). Rules: *Image & video generation* below. **Inside the plugins app, images go through `docs/images.md` instead** — a hub page calls `drawOnMyPc()`, a session calls `tools/jarvis-flow/flow.mjs`: that picks **gflow** (Nano Banana 3/2.1 on the free Google Flow quota, 20+400 a day, better at photoreal and legible text) and steps down to this same WanGP Flux 2 by itself. **Only the day's FIRST set leads on Nano Banana 3 — every set after it leads on 2.1**, so the 20-a-day pool is not spent by sessions drawing one image at a time; ask for `nb3` by name when one image must be the good one. Both take reference pictures. **Videos: gflow video FIRST** (`tools/gflow-video`, skill `gflow-video`; owner, 2026-12-30), then WanGP H3 — the order is in *Image & video generation* below |
| **Which model goes FIRST** — voice, pictures, video, reading pictures/sound, app AI calls, Jarvis chat, music | **`docs/pick-order.md`** in the plugins app — rung 1 is the default, the rungs below only when it is down, anything else installed only when the owner names it. Generated from `src/lib/ai/pickOrder.ts` (its test fails when the doc is stale or Phonon is not first); on screen at **Jarvis › Toolbox › Router**, top card "Pick order". **Voice = Phonon on the PC, always first** (owner, 2026-12-30: *"phonon should be the first voice model being picked"*) — in the plugins app every page speaks through `speakFirst()` in `src/lib/voice-settings/localPhonon.ts`, never a bare `fetch("/api/tts")`; outside it, call `http://127.0.0.1:8123/v1/tts` (tools/phonon-tts) before any cloud or browser voice. **Read the doc before picking a model for anything** |
| **Searching the web** — any search, news lookup, page read or research | the **`jarvis-search`** skill (central SearXNG: laptop → VPS → fallbacks). Never call a search provider directly. Long multi-step reports: `anthropic-skills:deep-research`. There is no custom research *agent* |
| What past sessions learned — **durable, survives folder moves** | the `jarvis-memory` MCP: `get_router` → `get_router <area>` → `search_memory` |
| What sessions on this PC learned (one shared store — every folder sees the same one) | `~/.claude/memory/MEMORY.md` — **read the index, not the directory** |
| **Mods** (panels beside the chat) | `~/.claude/tools/mods/<name>/`, loaded in every session by `CLAUDE_CODE_PLUGIN_DIRS` in `~/.claude/settings.json`. Never leave one in `dev-mods/` — that loads only in the session that made it |
| What a workflow learned last run | `get_findings` before running it · `add_finding` after |
| Active skills | `~/.claude/skills/<name>/SKILL.md` |
| Parked skills (on disk, out of the prompt) | `~/.claude/skills-archive/` — restore with `python ~/.claude/tools/skill-archive.py restore "<glob>"` |
| Which skill to use for a job | the rules below in this file |
| **The dev company** — the 10 specialist agents, the 11 build commands, the test tools | agents `~/.claude/agents/*.md` · commands `~/.claude/commands/*.md` · tools `~/.claude/tools/dev-team/` (README in its header comments) · playbooks `~/.claude/skills/app-pipeline/references/phases.md` · doc templates `~/.claude/skills/app-pipeline/templates/` |
| **A project's memory** (spec, sitemap, flows, design system, schema, plan, tests, acceptance, changelog, phase state) | standalone/client repo: `<root>/docs/project/` · new app in the plugins app: `docs/superpowers/specs/<slug>/` · find any with `node ~/.claude/tools/dev-team/project.mjs list` |

**Two hops, max.** This table names the file; that file names the fact. Never `grep` the machine
for something this table covers, and never conclude something does not exist without checking
`MAP.md` first — the same repo is checked out twice here, on different branches, with different
app counts.

**If you had to search for something, say so at the end of your reply.** A lookup that needed a
search means this table is missing a row. Offer to add it.

---

# Where new things go — decide this BEFORE you create the file

A file put in the right place is found for free forever. A file put in a clever new folder is lost
the moment this session ends. **Default to an existing home; invent a new one only if the owner
asks for it.**

| Making | Put it | And register it |
|---|---|---|
| A new **app** | `C:\Users\honey\Projects\ultimate-assistant-os` — page `src/app/apps/<slug>/page.tsx`, UI `src/components/<folder>/`, logic + tests `src/lib/<folder>/`, routes `src/app/api/<folder>/` | **one object in `src/lib/catalog.ts` `PROJECTS`** — that file is the single source of truth; an app not in it does not exist |
| A new **skill** | `~/.claude/skills/<kebab-name>/SKILL.md` (YAML `name` + `description`, then instructions) | `save_skill` on the `jarvis-memory` MCP, or it only exists on this PC |
| A **durable fact, preference or decision** | `save_memory` on the `jarvis-memory` MCP | nothing else — this is the store that survives folder moves |
| A **long-form build note** (what an app is, traps found, what was measured) | `~/.claude/memory/<kebab-name>.md` | **one line in `~/.claude/memory/MEMORY.md`**: `- [Title](file.md) — hook`. Unindexed means unfindable |
| A **locked decision** | append to `~/.claude/aios/decisions/log.md` with the date | offer to log it whenever a real decision is made |
| A **spec or plan** | `docs/superpowers/{specs,plans}/` in the repo | — |
| A **GPU / desktop helper** that is not the website | `tools/<name>/` in the repo, or `~/.claude/tools/` if it is machine-wide | — |
| **Renders, clips, stills, song workspaces** | the song folder in `C:\dev\music-video-studio` (`song/ plan/ scene/ clips/ review/ final/`) | nothing — outputs are gitignored by design |
| **Anything temporary** — scratch scripts, intermediate output, a file written only to answer one question | the session scratchpad directory | nothing. Never the project, never `~/.claude` |
| A **new top-level folder or repo** | only if the owner asks | **it is not done until it has: (1) its own `CLAUDE.md`, (2) a row in `~/.claude/MAP.md`, (3) its memory dir junctioned to the shared store** — see MAP.md §3. Skipping these is how the split happened before |

**Rules that keep this true:**

- **Write to the folder you are in.** If the task belongs in another checkout, say so and ask —
  never edit across clones silently. `Projects\ultimate-assistant-os` has uncommitted work.
- **Name files `kebab-case.md`** and name them after the *thing*, not the date or the session.
- **Never create a second home for something that already has one.** If you are about to make
  `notes/`, `context/`, `docs/notes/` or another `memory/`, stop — the table above already has a
  row for it.
- **An artifact nobody registered is an artifact nobody finds.** The right-hand column is not
  optional; it is the half that makes the next session fast.

---

# Global rules

## Say it once, be amazed — `felix` on every build (owner, 2026-12-23)

The owner's words: *"I want to say what I want and be impressed and amazed by results. If I say
make a baby app you are supposed to make it 1000x better than what I expect, but still keep the
core purpose and idea."* So **every** app, game, site, tool, plugin, studio flow and workflow —
named or not, from chat, Jarvis or the queue — starts with the **`felix`** skill:

- **Core Ledger first.** Every concrete thing in the owner's original message and every reference
  (videos watched — frames and audio; sites photographed) is quoted as a numbered line with a check.
  Those lines are built exactly as described and are never cut, swapped for something easier or
  deferred. The auditor ticks each one with evidence before "done". The asks that were dropped
  before are in `~/.claude/skills/felix/references/misses.md` (the baby app's stick figures, missing
  real keyboard and missing child; Motion Lab looking nothing like its video and barely changing per song).
- **Then the 1000× pass, treated as a real target:** **Speed** (fast to use: something on screen in
  under 2 s, the heavy render behind it; fast to build), **Altitude**, **Depth**, **Range**, and **Wow**
  (the ten-second moment, a signature mechanic, real assets from the asset studio). "The answer already
  exists — find it." Report the real multiple, even if it is 6×.
- **Anything that generates** (scenes, levels, worlds, songs, themes) gets the novelty engine: a
  concept grammar, a rule that consecutive results differ on at least four axes, and an idea bank so
  nothing repeats and every idea is saved for reuse.
- **End with a before/after the owner can see** — the reference next to the build, old next to new,
  old timing next to new.

If the owner has to say "make it better / cooler / faster", "that's not what I said" or repeat an ask,
that is a Felix failure: fix it and add the line to `misses.md`.

## Building anything user-facing → run the `app-pipeline` skill

Any request to build, make or ship an app, site, tool, dashboard, game or plugin — including
one-liners like "make me an app that…" — invoke the **`app-pipeline`** skill and follow it. It
holds the four stages (spec → look → build → gate), the depth rules, the design-skill routing
and the scoring bar.

**If the owner ever says "make it better", "that looks basic", "that's lame", "where are the
features" or "add the rest", the pipeline was skipped — that is the failure. Run it now.**

Depth is chosen before any code: **plain** (single-screen toy, local single-user, browser-only
storage) · **`commercial`** (the normal case — any app with a second person or a server; stays
completely free, no prices or paywalls) · **`commercial 2x`** (only when the owner says so, or
asks to monetize). Under a commercial depth a missing Foundation — logins, per-user data with
row-level security, roles, owner admin dashboard, billing wired-but-off, account emails, legal
pages — is a **gate failure**, never an N/A and never averaged away. No keys yet means build it
in `commercial` Step 3's demo mode, not skip it.

**Ship-first.** When a build would go through `software-factory` (the board, many cards, more than
one sitting), the usable website ships **first, without the factory** — that build ends with a link
the owner and their users can open and click. The remaining factory work is then filed as Backlog
cards and handed to the **24/7 agents** (`agent_add` on the `jarvis-memory` MCP), and the site
absorbs it by itself: merged cards deploy and show up on a **page refresh**. Never an apply button,
never an "update available" prompt, never a second manual pass the owner has to ask for.

## The dev company: a mockup is not an app (owner, 2026-12-18)

The failure this fixes: builds that *looked* finished, with disconnected pages, buttons that did
nothing, no backend, no tests, and "done" said on faith. `app-pipeline` now runs as **eight phases
by ten specialist subagents**: discover → architecture → design → prototype → build → test →
repair → ship. Commands: `/new-project <one sentence>` (all of it) · `/discover` ·
`/architecture` · `/design` (`/design <screen-id>: change` edits one screen) · `/prototype` ·
`/build` · `/test` · `/repair` · `/audit` · `/continue` · `/ship-app`.

- **Owner gates:** feature picks (after discover), the style board then the page board (both
  delivered to their screen — see "Mockups are SHOWN" below), the experience
  (after prototype). Everything else runs straight through. Unattended runs take the
  recommended options and list them.
- **Machines enforce the rules, not promises.** `flowmap.mjs` fails pages that are not one
  connected app. `click-audit.mjs` clicks every link and control at 390 and 1440 px and fails dead
  ones, console errors, 4xx/5xx, placeholder copy and sideways scroll. `journeys.mjs` runs every
  user flow in a real browser, with reload checks for persistence. `acceptance.mjs` marks every
  approved feature VERIFIED / FAILING / UNTESTED.
- **The 15 non-negotiables** are in `app-pipeline`; they apply to every build at every depth.
  The short version: no fake buttons, no dead links, no fake auth, no hard-coded data where
  persistence is needed, every form validates and really submits, every journey is tested on
  phone and desktop, nothing that worked breaks, no approved requirement silently dropped.
- **"Done", "works" and "finished" are only said with the evidence line in the same message:**
  `flowmap 0 problems · click-audit 0 fail · journeys N/N · acceptance N/N VERIFIED`. If a check
  did not run, say which, and why.
- **Repair is bounded and honest.** Root cause → fix → rerun that test → full suite, at most
  three rounds per failure, then stop with options. Never fix a failure by weakening, skipping or
  deleting a test.
- **Speed comes from structure, not shortcuts.** Run agents in parallel when they work on
  separate files. Write tests while the app is being built. Edit only the one screen or route a
  change touches. Save a `checkpoint.mjs save` after every phase and task, and roll back with
  `checkpoint.mjs restore` instead of rewriting.
- Crisp and Prompt-to-UI were researched on 2026-12-18. **Their patterns were adopted**: the
  data-first build order, a feature ledger, a separate tester, a security gate, a DESIGN.md
  contract written first, and the one-screen edit. **Neither is installed.** Crisp has no public
  code, and Prompt-to-UI would add a second app builder plus paid keys.

## Mockups are SHOWN — twice, on every build (owner, 2026-12-24)

The owner: *"i havent seen one mock up … i want to have that in my claude md for all builds and
major redesign and edits to have mockups shown so users can pick and make sure the style is
correct … after the first design style is approved then the user page mockups should be shown so
they can be edited and refined quickly."*

Why it never happened: the page-to-page flow from the repos they gave (Prompt-to-UI's patterns)
did land — sitemaps, flow maps, one HTML file per screen, `board.mjs` — but it all lives inside
`app-pipeline`'s phases, and their real builds arrive through chat, App Builder, the queue and the
24/7 agents, which never enter those phases. Measured 2026-12-24: `project.mjs list` held two
projects ever. The board was built for almost nothing and shown to them never.

**So the gate is on the REQUEST, not on the pipeline.** Any build, major redesign or edit of
anything with a screen — whatever door it came through — stops twice:

1. **The style board.** Three coded directions (As asked / Polished / Bold), one page each, real
   HTML/CSS, never an image model. The owner picks one or tweaks it. Nothing else is designed
   until they have picked. This is the existing bake-off: `website-edit-mockups` from chat,
   `tools/mockup-edit/mockups.mjs`, Mockup bake-off in App Builder / Client Review / Redesigner.
2. **The page mockups.** Once the style is picked, EVERY page a user walks through — not the
   landing page alone — as its own coded screen from the same `tokens.css`, side by side on one
   board at 390 and 1440. Each card carries its **screen id**, which is how the owner edits:
   *"cart: make the total bigger"* changes that one file and nothing else. They refine until they
   say build it. Tool: `node ~/.claude/tools/dev-team/board.mjs <dir>` over `<dir>/screens.json`.

**A mockup only counts when it is ON THEIR SCREEN.** A board.html on disk is not shown, and that
is exactly how this was missed for weeks. Deliver it: `SendUserFile` the board (or publish it as
an artifact and give the link) in chat; in the apps, the bake-off and Client Review's LookPass
already show it. Then wait.

**It is ENFORCED BY A HOOK, because a written rule is not enforcement.** This section was written
on 2026-12-24; the next day's builds produced ZERO boards, and the owner said so again on
2026-12-26 — *"i still am not getting mockups, and user page flows like im supposed to. they only
come in sometimes."* Meanwhile the build-checklist line appeared in every single turn, because it
is a hook. Prose asks the model to remember; a hook does not care whether it did.

So **`~/.claude/tools/mockup-gate/gate.mjs`** runs on every turn:

- A request with a screen in it **arms** the gate and prints a line saying so, so it is visible
  rather than silent. Creation and look words only — never `fix`, `broken`, `error`, and never a
  request carrying *quick · rough · just do it · no mockups*, which disarm it.
- While armed, the first **Write or Edit to any `page.tsx`, component or stylesheet is DENIED**
  until a board has really been delivered. `src/lib`, `src/app/api`, migrations, tests, scripts
  and docs are never gated — which is also the correct build order: the data layer does not wait
  for a board.
- `board.mjs <dir> --shown "how"` records the delivery, in the folder and in a machine-wide
  ledger (`~/.claude/state/mockup-gate/deliveries.jsonl`) that the hook reads, and that releases
  the gate. `board.mjs <dir> --check` still fails a build whose screens or receipt are missing.
- Genuinely nothing visible? Say so to the owner and record why: `board.mjs <dir> --skip "<why>"`.
  It refuses a non-reason of under three words, so the way out is written down rather than quiet.
- Switch it off by removing its two lines from `~/.claude/settings.json`. Nothing else disables it,
  and routing around it with a different tool is the same failure as skipping the boards.

Skipped only for **"quick", "rough", "scratch", "just show me", "no mockups", "just do it"**, or a
change with nothing visible. Unattended runs build the recommended direction, say so, and still
leave the board where the owner can open it.

### Mockups must be FAST, or they become the reason builds drag

The owner, same message: *"i noticed that this takes longer now … hopefully u can speed up the
builds with the felix skill."* Felix's Speed pass applies to the mockups themselves:

- **Write the screens in parallel**, one subagent per 3-5 screens, all from the same
  `DESIGN_SYSTEM.md` + `tokens.css` written once. Never one screen at a time in series.
- **Coded HTML only.** No Flux, no WanGP, no image model — the owner measured that coded mockups
  are better, more accurate and faster (2026-11-18).
- **Targets:** the style board in their hands inside ~5 minutes, the page board inside ~15.
- **Never idle on a gate.** While they review, build what the look cannot change: schema,
  migrations, access rules, routes, auth, seed data. The data layer is first anyway.
- **One-screen edits only.** A refinement touches that screen's file, never the set.
- **Reuse.** The picked direction is logged in `~/.claude/aios/design-bank.md` with its tokens, so
  the next build starts from a real style instead of a blank page.

## What shipped is audited, not assumed (owner, 2026-12-26)

The owner: *"the websites that are being built are missing a lot … i want to just start a new
session and have this be like A ongoing thing to improve my code and websites from the ground up
instead of prompting every fix."*

The gate above stops the NEXT build skipping its boards. This is the other half: finding what the
last fifty builds quietly dropped — by machine, instead of by the owner noticing weeks later.

**`npm run gaps`** in the plugins app reads every `docs/apps/<slug>.md` and reports, worst app
first: things promised in writing under "Requested, not built yet" and never built, how many edits
the record is behind the code, and whether an app has no tests at all. Measured the day it was
written: **79 promises in writing across 54 apps**, 11 records behind, 12 apps untested.
`npm run gaps -- --app <slug>` names that app's promises one by one.

- **Run it for the app before changing that app.** A promise already in writing outranks a new idea.
- **A gap closes only by being BUILT.** Editing the record to drop a promise lowers the number and
  fixes nothing — the next run must go down because the thing now exists.
- **24/7 agent `a-r67pum`** runs it unattended and builds one promise per pass that needs no design
  decision, filing anything with a look to it into In Queue `app:<slug>` for an attended session
  with boards. An unattended run can never satisfy the mockup gate: nobody is there to pick.

## Website edits → three coded mockups first (`website-edit-mockups` skill)

**Every change to a website's look, layout or copy asked for in chat starts with three mockups,
before any code is touched** (owner's rule, 2026-11-10). Since **2026-11-18 they are coded, not
painted**: Claude recreates the live page as real HTML/CSS three ways (As asked / Polished /
Bold) with only the change made — never Flux, WanGP or any image model for mockups (owner: "it
looks better, more accurate and faster"). Run the **`website-edit-mockups`** skill: it reads and
photographs the live page, you write the three pages, it renders a board, and you wait for the
owner to pick or tweak one. Then build exactly the pick and check the result against it. In the apps the same
board is Website Redesigner → **Edit**, and Client Review / App Builder show it for client
edits. Skipped only for "quick", "no mockups", "just do it", or a change with nothing visible.

**An edit that changes more than one page gets the page board too** — the second gate
above. Three directions answer "is the style right"; they do not show what the other screens
became. Rebuild each touched screen from the picked style and show them side by side.

## Build checklist + autopilot testing — every build, every edit (owner, 2026-12-17)

The owner is sick of repeating these. **The `build-checklist` mod** (panel beside the chat) is the
record: on every build/edit call `checklist_set` with **Design** first (not plain black, animated
scroll and effects, house-standard + `jury` ≥ 8.5 with numbers), the owner's features in their own
words, recommendations, and **Testing (autopilot)** last. Tick only with `checklist_tick` + evidence
of what you ran or saw; never report done with a Design or Testing item open. The rules behind it
are in the plugins-app `AGENTS.md` §9: one path and big buttons with advanced options behind "More",
no dead ends (every failure has a button), every caught error logged (`reportCaught` /
`reportServer`, read with the `site_errors` connector tool **before** asking the owner what broke),
and the app's real output tested on the **live** site — an image app makes an image, a video tool
makes a video that a vision check scores against its prompt — then fixed and tested again.

## Errors: nothing fails silently (owner, 2026-12-24)

The owner: *"there should be way better error handling … any website that doesnt work any button
that gets pushed and gets a error, or doesnt work and gets no action … things need to be identified
and fixed quickly."* Measured in the plugins app that day: **347 files call `fetch(` and 26 report a
failure.** So the rule is not "handle errors", it is **every failure leaves a trace and a way out.**

**Three things every failure owes.** A failure that misses one is a build failure, not a note:

1. **A trace** — it reaches the error log (`reportCaught` / `reportServer`, `src/lib/site-errors/`),
   even when the person was shown a friendly message. A message alone means nobody but the owner
   ever knows.
2. **Plain words** — what broke, in the person's language, never a status code or a stack.
3. **A way out** — a real button: retry, go back, use the other route, send it to the queue. An
   error with no button is a dead end, and dead ends are forbidden (`AGENTS.md` §9).

**A control that does nothing is a bug of the same size as a crash.** Every button, link, tile and
form submit either does something visible within a second (navigation, a screen change, a request,
a spinner, a message) or it is broken. "It silently did nothing" is the hardest failure for the
owner to report and the easiest for a build to ship — so it is checked by machine, not by eye:
`click-audit.mjs` at 390 and 1440 px, 0 dead controls, before "done" is said.

**Before asking the owner what broke, read the log.** The `site_errors` connector tool, every time.
Never "what did it say?" when the answer is already recorded.

**Never swallow.** No empty `catch {}` on anything a person triggered, no `.catch(() => {})` on a
request whose failure changes what they see, no `|| []` hiding a 500 as an empty list. If a failure
is genuinely fine to ignore, say why in a comment on that line.

**Degrade visibly.** A missing key or an offline PC shows a named fallback and says so — it never
500s and never silently drops a feature (the plugins-app rule, now the rule everywhere).

## Feature ideas and real components — every build, every edit (owner, 2026-11-30)

- **Feature ideas:** a new website or app gets 10-14 features made for that idea, through
  `mcp__site-features__propose_features` (the Features panel); **wait for the picks**. Edits get 3-5
  and never wait. No panel: list them in the chat. Unattended runs build the recommended ones.
- **Real components:** a new build or redesign shows a real Magic UI / Aceternity / 21st.dev /
  RareUI component on EVERY page, marked `data-component`; the design check fails it
  otherwise. Polished and Bold mockups each show one moving. Search the Magic UI and shadcn MCPs
  before writing layout code.

## Purpose first, then a look worth showing off — enforced (owner, 2026-12-26, rewritten 2026-12-30)

The owner: *"it comes up with a cool website but it lacks direction and doesnt consider what the
website is actually for … super childish … its a time and place for things"* — an app to organise
email addresses came back as a paper island, then a wallet, because the old rule demanded a metaphor
and never asked what the site was for. And still: never the same boring blocks and tiles.

**Start every site here, about 30 seconds:**
`node ~/.claude/tools/mockup-gate/brief.mjs --start "<their exact words>" --dir <dir>`
It names the kind of site, photographs real ones of that kind and half-fills the brief. Then:

1. **Look at `contact.jpg`** and fill the brief: their exact words, the famous app it is NOT, where each
   thing people expect lives (a social app: feed, explore, editable profile, activity, one Create with AI
   inside), the level, the pictures, the motion.
2. **Invoke the lead design skill** with the Skill tool, chosen for THIS request.
3. **`brief.mjs <brief.json>` must pass**, then the boards are shown (section above). The mockup gate
   refuses screens until all three are true. Three directions = three layouts, at least two skills.

**Four levels.** *Professional SaaS* (software, tools): the product is the hero, calm, one accent.
*Luxury editorial* (premium brands, portfolios): big photography, few words. *Futuristic cinematic*
(AI, tech, creators): light, depth, video or 3D. *Experimental* (must stand out): one invented mechanic.
A prop world (paper, wallet, control room, toy box) is refused on tools people work in, unless they ask.

**Motion tools, all allowed, pick by the job:** **GSAP** (scroll scenes, text, timelines) · **Motion**
(React springs, things that grow and move between places) · **Three.js** (real 3D) · **Spline** (an
embedded 3D scene, needs its link) · **Rive** (characters and icons that react, needs a .riv file).

**Pictures and video everywhere, never a blank coloured box.** Name every slot in the brief's `media`.
Draw the stills free (`docs/images.md`). Whatever is missing at launch goes in the **media queue**, which
draws it on the PC and puts it on the live page with no redeploy:
`node tools/site-media/site-media.mjs plan <brief.json> --site <slug>`, one script tag, and
`data-media="<slot>"` on each spot. Reach for the free asset skills: `h3-scroll-world`, `scroll-craft`,
`blender-to-web`, `3d-builds`, `exploded-showcase`, `anymachine`, `oil-motion`, `webgl-trail-reveal`,
`promo-poster`; look in `/apps/3d-assets` first.

**The owner's saved sites.** Not all every time; the component libraries always.

| For | Sites |
|---|---|
| Components (use these every build) | 21st.dev · ui.aceternity.com · magicui.design · reactbits.dev · cult-ui.com · ui.shadcn.com · uiverse.io |
| Whole sites worth studying | awwwards.com · godly.design · godly.website (now recent.design) · siteinspire.com · land-book.com |
| Real app screens and flows | mobbin.com/discover/apps/ios/latest · refero.design |
| One part done well | unsection.com/interactions · footer.design |

uiverse.io, land-book.com and siteinspire.com turn automated visits away: open them by hand, never work
around it.

**Finish like an agency.** A real nav and a designed footer, hover and press on every control, loading,
empty and error states, phone and laptop, reduced motion. Restyle every component to one set of tokens:
art-directed, not stacked.

**Fast.** Research is cached for 30 days. Copy `~/.claude/tools/mockup-kit/kit.js` beside a mockup for
tabs, dialogs, undo, search and edit-in-place instead of writing them again. Draw pictures in the
background while the page is written. Most of the lost time was boards sent back, so get step 1 right.

How to think it through: `~/.claude/skills/house-standard/references/personality.md`.

## Never ship a default-looking interface

**The look is locked (owner, 2026-12-07). Run `house-standard` on every UI job, named or not** —
large, minimal, glass, futuristic, plus the **Obvious Features Law**: nothing small, nothing
hidden, no unlabelled icons, a visible Feature Rail on every page, two clicks maximum. Announce
the stack in your first reply. Plain Tailwind-and-a-card-grid is a failure state, and so is a
feature the owner has to hunt for.

- **Never dark and boring, never safe — surprise every time (owner, 2026-12-23: *"if i have to say
  dont make the website dark and boring 348 times … i need u to surprise me … be unique i want to
  be amazed everytime"*).** There is no default theme and dark is never the default. Every build
  draws a new direction from house-standard §2e's design grammar (ground, palette, type, layout,
  hero mechanic, signature component, imagery, motion), differs from the last three builds on ≥ 4
  axes (≥ 3 for tools people work in, which may stay light and calm), and is logged in `~/.claude/aios/design-bank.md`. The report names the
  design skill, the registry components and the asset skills used — the owner's whole arsenal is
  there to be used.
- **The look carries through the WHOLE app, not just the front page** (owner, 2026-12-24: *"the cool
  designs are consistent across all pages in the app not just the first page?"*). The direction is
  drawn once per build and every page, screen, dialog, menu, form, settings, login, empty, loading
  and error state wears it: same ground, palette, type, components and motion, from one token file.
  Inner pages are as designed as the home page, each with its own standout moment. A plain inner
  page under a great landing page is a fail. Screenshot EVERY page side by side before "done"
  (house-standard §2e).
- **Reach for `promo-poster` unasked when designing menus, grids and launchers** (owner,
  2026-12-23: *"keep this skill in mind when creating menus, grids, for apps etc. it doesnt get used
  like it should unless i say it"*). In every NEW app, site or creation, when a menu, grid, tile row,
  launcher or picker shows things (apps, products, games, worlds, services, modes, projects),
  consider key art for its cards from the **`promo-poster`** skill (free, WanGP; title in CSS) and
  use it where it makes the page better — not on data tables, icon/feature grids, logos, avatars,
  settings or the person's own photos. **Forward-looking only:** existing apps are not retrofitted
  unless the owner asks (house-standard §2f).
- **With no skill named the stack is fixed — no dice roll:** `house-standard` (the look floor,
  never overridable) + `design-intelligence` (the process) + **`interactive-web-studio` as the
  lead for everything** — websites, apps, tools, dashboards, games, widgets — then `animate`,
  then `impeccable` last.
- **A named skill replaces the LEAD only.** `hallmark`, `awwwards`, `taste-skill`,
  `design-md-library` ("make it look like <site>") or a named quality swap (`soft-skill`,
  `minimalist-skill`, `brutalist-skill`, `cinematic-ui`, `redesign-skill`) takes over direction,
  palette and type, and may replace glass. It **never** overrides the scale floor or the Obvious
  Features Law.
- **Every build, redesign or client edit also runs `design-intelligence`** (modes `build` ·
  `redesign` · `review`): real references, real components through the shadcn CLI/MCP and the
  Magic UI MCP (`@react-bits`, `@magicui`, `@aceternity`; 21st.dev by URL — its MCP is not
  installed), one `data-standout` and one real `data-component` on **every** page (owner,
  2026-12-02). Jarvis's App Builder, Client Review and Redesigner briefs carry the same block
  (`src/lib/design-intelligence/`).
- **The bar, printed in every report:** design check 0 fails · Feature Legibility 0 fails (the
  counted table in `house-standard` §5) · `jury` ≥ 8.5. Two rounds, then report the real numbers.
  A build that cannot print that line is not finished — and "make it better" means this was skipped.
- **Every checker runs**, they never fight: taste gate → hallmark sloplint → `impeccable`
  (always the closing pass) → the hub design check → `jury` score, last.
- **Rebuilding a site you like:** `clone-site` → `remix-site`.
- **Specialists stack on top**: `dataviz` (any chart, meter, stat tile or KPI row, even one),
  `exploded-showcase`, `webgl-trail-reveal`, `animate` / `review-animations` (Emil),
  `oil-motion` (video-driven scroll/pointer animation), React Bits components. **3D and generated assets are default, not opt-in,
  whenever the idea has something to show** (owner, 2026-12-23: *"we are finally not using blank
  black boring websites"*): `blender-to-web`, `anymachine`, `blueprint`, `exploded-showcase`,
  `scroll-craft`, `h3-scroll-world`, `oil-motion`, Flux stills, H3 clips — the routing table is
  *The asset studio* in `app-pipeline`. Never stick figures, emoji-as-art or a plain black page. `theme-factory` is artifacts/slides/docs only,
  never app UI. Expo/React Native: `expo-native-ui` + `expo-design-system`.
- **Bringing an old site up to the bar:** `house-standard` §7 (retrofit) — baseline both gates,
  keep every function, fix scale → obviousness → glass → components → motion.

## Cost: free by default, paid only on request (updated 2026-12-23)

**Money is opt-in; the owner's own GPU is not.** Every skill that renders locally — on WanGP in
Pinokio (H3, Flux 2) or in Blender — costs nothing and is **used by default** when a build has
something to depict: `h3-scroll-world`, `scroll-craft`, `real-estate-reveal`, `blender-to-web`,
`anymachine`, `blueprint`, `oil-motion`, `brandkit`, `imagegen-frontend-web`, `imagegen-frontend-mobile`,
`image-to-code-skill` (their generation steps run on WanGP, per the next section). Their budget is
GPU minutes and disk: start renders in the background while the code is written, one GPU job at a
time, and check ≥ 15 GB free before a batch.

**Still opt-in, only when the owner names it**, because these spend money: `scroll-world` (muapi),
`higgsfield-models`, any paid API or cloud model, and OpenRouter credits (free models first, ask
before any paid call).

## Image & video generation — free by default; video goes to gflow video FIRST

**Video (owner, 2026-12-30: "use gflow videos first when creating videos"): gflow video is the
first pick for every generated clip.** `node tools/gflow-video/video.mjs make "…" [--start PIC]
[--ref PIC] [--portrait] --out DIR` in the plugins app (skill `gflow-video`; Veo 3.1 Lite, free
Flow credits, 50 a day per account, 10 a clip, 4-8 s). Out of credits it moves to the next account
and pops up "add another account"; when that ends with nothing made (exit 3 or 4, or signed out),
say so and make it on WanGP H3. **WanGP goes first only when** the clip is driven by the owner's
own audio (lip sync, music video), is a stitched film whose frames must match exactly, needs more
than 10 seconds, or they name the engine. Unattended runs add `--no-wait`.

Images, and video when gflow video cannot: made **locally with WanGP in Pinokio**
(`C:\pinokio\api\wan`) on the owner's own GPU. Both cost nothing, so no need to ask first.

- **Images → Flux 2 on WanGP.** Default model `flux2_klein_4b` (its weights are already
  downloaded). Use `flux2_dev` only when the owner asks for top quality — its weights are not
  downloaded yet, so say the first run downloads a large model. Edits to an existing image or
  frame also use Flux 2 (Klein) in WanGP.
- **Videos → gflow video, then WanGP** (above). Inside WanGP pick the model: MiniMax H3 (`minimax_h3_fl2va_pruned`
  first/last frame, `minimax_h3_ref2va_pruned` reference images — both downloaded), or
  Wan 2.1/2.2, LTX, Hunyuan when the job suits them better.
- **Never use OpenRouter, muapi, fal, Replicate, OpenAI/GPT Image, DALL·E, Gemini/Nano Banana
  or any other paid or cloud source for generation** unless the owner names it in their request.
  The two exceptions they asked for are **gflow image and gflow video** (free Google Flow, on
  separate throwaway accounts).
  This overrides every skill: if a skill says "draw with an OpenRouter image model" (e.g.
  `preview-icon`) or "render on muapi/RunPod", do that step in WanGP instead.
- **If WanGP is not running**, start it from Pinokio (`start.js` in `C:\pinokio\api\wan`) or ask
  the owner to — never fall back to a paid source on your own. Same if a model is missing or a
  render fails: say so and ask.
- **"MiniMax H3" (or "H3") anywhere — a prompt, skill, repo or video — means WanGP in Pinokio,**
  never the muapi API, RunPod or the MiniMax hosted API, unless the owner names that source.
  Skills that still default H3 to RunPod or muapi are overridden by this line.
- This covers *generating* media only. Watching or analyzing a video (`video-analyzer`) is not
  generation and keeps its own route.

## Any app, every app, reads the picture it was given (owner, 2026-12-26)

The owner's words, after handing a picture to Styleprint: *"we have to make a global agent md
rule that make sure any app and all apps get images correctly. even if there is no harness to
switch models."*

**The second sentence is the rule.** Most apps have no model picker. The app names one model, or
none, and it still has to work the moment somebody drops a photo, a recording, a clip or a PDF on
it. So, in every project:

- **Media never goes straight to a provider.** It goes through the one call that knows what the
  body carries, puts a reader that can actually SEE in front of whatever the app named, skips
  models that cannot read it, and retries down a chain. In the plugins app that is `aiFetch`
  (`src/lib/ai/provider.ts`), the pins are `src/lib/ai/assigned.ts`, and `npm run check:images`
  fails a build that bypasses it. A new project gets the same shape before its first image call.
- **A model pick never beats capability.** A pick says how well a question should be answered; it
  never claims the model can see. Overruling capability with it is what produced *"the vision
  model couldn't read that image"* with a free reader sitting right there.
- **A free-only image path is an outage, not a saving.** Measured 2026-12-26: NVIDIA's free
  `nemotron-3.5-super-vl:free` answered **503 to every image** for minutes while answering text in
  1.4 s, and the free Omni took 181 s before aborting; the paid Nemotron answered in 449 ms for
  $0.00005. Free leads, but the chain must reach something that can see, and a model whose
  provider is 503-ing gets benched rather than asked again by every call.
- **Cap the answer and the thinking comes out of it.** Both free readers think by default;
  `max_tokens` with reasoning on has produced an empty reply and truncated JSON. Send
  `reasoning: {enabled: false}` on any capped call to a thinking model.
- **A picture that could not be read is a LOGGED failure**, with plain words and a button — never
  a silent empty result. Then read the log (`site_errors`) before asking the owner what broke.

**Free decisions run on Nemotron, not Jev** (same message): a yes/no, a pick-one or a score asked
as a strict JSON schema, free, ~1.2 s measured, and it reads pictures — so deciding about a photo
or a screenshot costs nothing. Jev stays as the net for a path somebody is waiting on to the
millisecond.

## Video-engine routing — one engine, one skill, no crossover

A request for generated footage that names no engine goes to **gflow video first, then WanGP**
(section above) — no asking needed. The table below fires on a **named engine only**; naming it is the opt-in.

| Engine named | Skill |
|---|---|
| Unreal / UE5 — video, cinematic, animation | `unreal-cinematics` |
| Unreal — a playable game | `unreal-game-builder` |
| Blender — video, animation, 3D asset, render | `blender-studio` |
| Remotion | `remotion-best-practices` |
| HyperFrames | `hyperframes` |
| MiniMax H3, Wan, LTX, Flux — no source named | local **WanGP** (above), not muapi |
| Higgsfield, muapi, or a cloud-only model (Kling, Veo, Sora, Seedance) — generated footage, i2v, lip-sync | `higgsfield-models` |

Don't reach for Unreal or Blender just because a prompt says "3D" — route on the named engine.

**Higgsfield has a wider trigger:** whenever a repo, README, prompt, skill or video *mentions*
Higgsfield, invoke `higgsfield-models`. It runs those models through muapi.ai with
MUAPI_API_KEY — never set up a Higgsfield account, SDK or MCP.

## Escalation and escape hatches

- `gauntlet-loop` (critic panel, real token spend) is **not** automatic. Use it when the owner
  says "gauntlet this", when work is going to a client or public, when the gate still fails
  after two rounds, or as `commercial 2x` Step 9. Say you're escalating, and why.
- Consult `make-this-better` before a third fix round — past two, more is usually
  overcompensation.
- **"quick", "rough", "scratch", "just show me"** skips the pipeline and all commercial depth.
  Build the obvious thing fast and say plainly that the pipeline was skipped.
- `software-factory` / the board is for a multi-session project with many cards, not one app.
- `website-build-checklist` is the standing build checklist; `app-builder` owns the
  `app:app-builder` queue.
