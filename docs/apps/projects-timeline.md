# Self-Improving Apps

Route: **`/apps/projects-timeline`** · Category: AI · one of the 54 apps in this hub.

Was **Projects Timeline**. Renamed and rebuilt 23 Dec 2026 on the owner's ask — *"i want it to be
self improving apps… it will always be looking for new improvements… a way for users to accept or
deny it… a chat feature for users to add improvement ideas… move the 24/7 in queue app inside of
this project timeline app… all merged and redesigned into 1 better app"*. The slug, the route and
every saved project are unchanged; the old timeline is now its History section.

> This page used to be the repository's root `README.md`, which made every tool that
> cloned the repo believe the whole project was this one app. The root README now
> describes the hub; the app-level detail lives here.

A **project intelligence system** — the first module of the *Ultimate Assistant OS*. It
helps you organize, store, understand, and continuously refine projects over time,
becoming the single source of truth for each one (websites, mobile apps, MT4 Expert
Advisors, trading systems, AI agents, businesses, automations, software tools, and future
ideas).

No configuration is required — the app boots in **local demo mode** (data persists in
your browser via `localStorage`) and ships with seed projects, including the
`GoldEA Basket Trader` MT4 example.

---

## Features

- **One chat look, First Light (Dec 30 2026)** — the owner: *"lock in First Light and build it in every app"*. The Build Lab chat uses the shared box with the router in it.
### The gap auditor — what every app promised and never built (26 Dec 2026)

`npm run gaps` reads every `docs/apps/<slug>.md` and ranks all 54 apps by what they promised in
writing under "Requested, not built yet" and never delivered, how many logged edits the record is
behind the code, and whether the app has no tests at all. `npm run gaps -- --app <slug>` names that
app's promises one by one. First measurement, the day it was written: **79 promises in writing
across 54 apps**, 11 records behind, 12 apps untested.

Built because the owner said the sites were *"missing a lot"* and wanted it found without
prompting every fix. It counts nothing it has to guess at and needs no browser or model, so 24/7
agent `a-r67pum` runs it unattended and builds one no-design-needed promise per pass, filing
anything with a look to it into In Queue `app:<slug>`. Script `scripts/app-gaps.mjs` (pure half
exported), tests `src/lib/timeline/appGaps.test.ts`.

### The design brief the mockup gate checks (26 Dec 2026)

The other half of the same ask: sites came out as *"the same boring look with big blocks and tiles"*.
The mockup gate (`claude-home/tools/mockup-gate/`) now refuses any page, component or stylesheet
write until a design lead skill was really invoked and a brief passed `brief.mjs`: a personality from
the request, a layout archetype that is not a card/tile grid, three directions on three different
layouts, four+ registry components including a control, and eight axes that differ from the last
three builds in the design bank. Pure half tested in `src/lib/timeline/designGate.test.ts`.

### Self-Improving Apps (23 Dec 2026) — the shell

Five sections behind one always-visible Feature Rail (`SelfImprovingApp.tsx`, `?section=`, last
section remembered per device). Dark glass, house standard; `AnimatedGridPattern`, `NumberTicker`
and `BorderBeam` are the real components on the page.

- **Apps** — every app with a record as a tile: how many improvements wait on it (ticking), how it
  is doing and why (*Needs you* when it is crashing or a 24/7 task of its failed, *Drifting* when
  the record is 5+ edits behind or routes have no test, else *Nothing broken*), changes shipped,
  when it last shipped, crashes, queued rows. Needs-attention first, ringed with a border beam.
  "Want something" / "Every app", a find box, and three buttons per tile: see its ideas, look
  deeper, open it.
- **Improvements** — the accept/deny board. One card, one decision, everything needed on the card:
  what would change, why, **what was actually noticed**, how sure the scanner is (drawn, not
  claimed), and the first step. **Accept** files the whole brief into that app's In Queue folder
  (`app:<slug>`) for Claude Code; **Deny** asks why in one optional line and is permanent. Views:
  To decide · Accepted · Shipped · Denied, plus a chip per kind.
- **Add an idea** — the owner types an improvement in their own words and it becomes a real,
  acceptable card **before any model runs** (`draftFromChat`, pure). Naming an app files it there;
  the app open on the Apps board is the fallback. A model is then asked only what the idea *needs
  alongside it*, and anything it proposes lands in To decide like any other suggestion.
- **24/7 Queue** — the whole command center (`CommandCenter embedded`), moved in from
  `/apps/queue-247`, which now redirects to `?section=queue`.
- **History** — the original Projects Timeline (`AppShell chromeless`): sidebar, folders, projects,
  Build Lab, records, app edits — untouched.

### Always looking

The scan is pure and local (`src/lib/self-improving/scan.ts`), so it costs nothing and reruns
every 60 s while the tab is visible rather than needing a job somebody keeps alive. It reads only
things already in the repo or the account — each app's record, the shipped-edit log, the crash log,
In Queue, the 24/7 tasks — and an improvement disappears by itself once the code it complained
about changes. Seven rules, each with measured evidence and an honest confidence:

| Rule | What it reads | Sure |
|---|---|---|
| You asked for it | the record's Requested list, one card per line | 95% |
| Crashing | unresolved site-error entries on the app's pages, **weighed** | 90% / 97% new |
| Controls that do nothing | "dead control" entries — pressed, no response | 85% |
| Not locked down | tables with no RLS policy / data routes with no sign-in check | 80% / 65% |
| Untested | server routes with no test file | 85% |
| Record behind | 5+ changes shipped since `Record reviewed:` | 90% |
| Gone quiet | 90+ days with nothing shipped **and** work still open | 70% |
| Stuck in the queue | 24/7 tasks failed or waiting on the owner | 95% |

Only decisions, the owner's own ideas and the chat are stored (one server document per account,
`.self-improving.<uid>.json`, no migration). Scanned cards are never stored — which is why a
denial has to be remembered, and is.

The scan line under the title names what it read **and what it could not reach**, so a 24/7 queue
with no database shows as "couldn't reach … so there may be more" instead of quietly scanning less.

### Errors: nothing fails silently (24 Dec 2026)

The owner's ask — *"there should be way better error handling … any website that doesnt work any
button that gets pushed and gets a error, or doesnt work and gets no action … things need to be
identified and fixed quickly."* Measured that day: **347 files called `fetch(` and 26 reported a
failure.** Eight changes, most of them site-wide, all feeding this app's Crashing rule:

- **Every request reports itself** — `window.fetch` is wrapped once
  (`src/lib/site-errors/fetchGuard.ts`): a 4xx/5xx or a request that never answers goes to the log
  as kind `http`, and the response is handed back untouched, so no caller can tell. 347 call sites
  covered without editing one of them.
- **Dead controls** — a button, link or tab that is pressed and produces no navigation, no screen
  change, no request, no scroll and no new focus within 1.2 s is logged as kind `dead`, with the
  words that were on it and the page (`deadClick.ts`, rules in `watch.ts`). Built to under-report:
  checkboxes, selects and file pickers are left out because their answer is invisible to a DOM
  watcher, and `style` changes do not count as a response (the motion library writes them every frame).
- **Which errors actually matter** — `weigh()` in `site-errors/log.ts` scores each entry by what
  broke, how many browsers hit it, how often, how recently, and whether it is **new since the
  deploy that is live** (`NEXT_PUBLIC_RELEASE`, the commit, set in `next.config.mjs`). Urgency
  `now` / `soon` / `watch` with the reasons in plain words.
- **A live incident feed, "Broken right now"** — at the top of this app's Apps tab, the worst four
  slide in as they land (Magic UI `AnimatedList`, `src/components/ui/animated-list.tsx`), each with
  an urgency pill, the reasons in plain words and "New since this deploy". It shows nothing at all
  when nothing needs fixing. It is here, not in the Jarvis rail: the owner took Site errors off the
  rail on 2026-12-23 and asked on 2026-12-24 for the error features in this app instead. The shared
  component is `src/components/site-errors/LiveFeed.tsx` (`BrokenNow` fetches its own data); the
  Jarvis Site errors screen uses the same feed over the dense log it already had.
- **Crashes that file themselves** — nightly, the worst ones land in that app's In Queue with the
  stack and the commit to start at (`site-errors/autofile.ts`, `/api/site-errors/autofile`,
  `.github/workflows/errors-nightly.yml`). The propose-only contract holds: filing a fix task
  changes no app.
- **The nightly live crawl** — `scripts/live-crawl.mjs` walks the live site at 390 and 1440 px,
  presses the controls, and files 5xx, crash pages, empty renders, sideways scroll and console
  errors into the same log.
- **No dead ends** — `showFailure()` (`site-errors/failure.ts`) does all three things a failure
  owes in one call: the log, plain words, and a real button. `FailureToasts` renders it.
- **The ratchet** — `npm run check:errors` counts failures thrown away with no reason written
  (398 at the baseline, in `scripts/silent-failures.json`) and fails the build when the number goes
  up. A comment saying why stops a line counting.

### The look, after the jury pass (23 Dec 2026)

- Apps are grouped into three bands — **Needs you · Drifting · Nothing broken** — each with its
  count and one line on what the band means, instead of 4,000 px of identical cards.
- A **skip link** is the first keyboard stop, so the board is one Tab away rather than thirteen.
- The page closes on a footer saying when it last looked, with **Look now**.
- The 24/7 Queue and History sections are fetched only when opened (`next/dynamic`), which is what
  keeps the first load small — they are two whole apps.
- Counters write their real figure immediately under `prefers-reduced-motion` (fixed in the shared
  `NumberTicker`, so every app that uses it benefits), and the accent buttons and the selected tab
  keep their colour under the pointer.
- The four headline counts are plain figures, not odometers: the primary button quotes one of them,
  and a tile still climbing to 128 beside a button that says 128 is the page arguing with itself.
  (It was also the layout shift — desktop CLS 0.13 → 0.)
- **Drift is drawn, not just counted.** Every tile carries a bar under its name scaled to
  `severityOf()` (a crash is 25, a stuck queue row 12, one point per shipped change nobody wrote
  down, capped at 120) against the worst app **in its own band** — so two apps 13 and 127 behind
  no longer look identical, and the band reads as a shape. The worst app in a band takes the width
  of two, so a wall of equal cards has a place for the eye to land. **The figure itself is on the
  card**, beside its bar, with what made it on hover and for a screen reader — without it a tile
  reading "13 behind" sits above one reading "18 behind" and looks like a bug, when the real reason
  is that the first one also has no tests.
- **A share card.** `public/og/self-improving-apps.png` (1200x630, the app's own grid, glass and
  drift bars, drawn free on this PC with headless Chrome — no image model), plus openGraph,
  twitter:card and a canonical. The page stays `noindex`; this is for links people are sent.
- **Pinch-zoom works again, everywhere.** `maximumScale: 1` came off the root layout: it was an
  axe violation on all 54 apps and these pages are full of small mono numbers on a phone. Every
  input here is 16px, so nothing auto-zooms on focus.
- The **feature rail follows you down the page** (sticky, outside the header so it is not bounded
  by it) — five sections over four thousand pixels of cards meant "go to Improvements" used to
  mean "scroll all the way back".
- The **Apps board is drawn on the first frame**: every record ships with the page, so nothing waits
  on the server; the live counts (crashes, queued work) fill in behind it. Only the sections that
  depend on stored decisions wait, because a denied idea must never flash back onto the board.


- **Left sidebar** — searchable, scrolling list of every project (name · one-line summary · last-updated), with a Create Project button. Built to handle hundreds of projects.
- **Project view** — title, one-line summary, plain-English overview, and metadata.
- **Features** — **Core** features as green cards (what the project fundamentally is) and **Supporting** features as blue cards (enhancements, refinements, visual upgrades, bug fixes, quality-of-life).
- **Version timeline** — versions in chronological order; click to expand summary, date, and files.
- **Per-version file storage** — files belong to a *version*, not the project. Supports PDF, images, video, documents, ZIP, source code, `.mq4`, `.ex4`, and more, with typed badges.
- **Project Knowledge Inbox** — the project's permanent **memory**. Save notes, ideas, feature requests, Claude/ChatGPT/AI conversations, dev updates, documentation, bug reports, and brain dumps. Entries stay attached forever and are shown chronologically.
  - **Upload & auto-summarise files** — drop in a **PDF, Word doc, text file, or image**; the AI reads it (PDF/DOCX text extraction, OCR + vision for images) and writes an editable summary that becomes the entry. The source file is kept as an attachment. Falls back to a built-in extractive summariser when no AI key is set (text/PDF/DOCX still read locally; images need a key for vision).
- **AI Project Analyst** — *not a chatbot*. One **Regenerate Project** button analyzes the Knowledge Inbox, versions, files, and existing features, then proposes an updated one-liner, overview, core/supporting features, and version summaries — plus a **Change Detection** breakdown (new features, feature changes, improvements, bug fixes, missing documentation). You review the diff and **Apply**.
- **Build Lab** (the default view of every project, 14 Dec 2026) — the App Design & Build Lab: design a product with Jarvis *before* any code is written, then hand a coding agent one complete prompt.
  - **Feature Rail**: Chat · Start from an app · References · Prototype · Master prompt · Inventory · Audit · Hand off, each one click away; a count chip for each of the 9 feature statuses (Proposed, Approved, Designed, Prompted, Implemented, Verified, Needs correction, Deferred, Removed) opens the inventory filtered to it.
  - **Jarvis chat** on the `build-lab` lane through the one harness (`askBrain`): suggests features (approve / reject — a rejected one is never suggested again), builds a clickable HTML prototype, and rewrites the Master Remake Prompt after every confirmed change. Its own model pick, **GLM 5.3 free** by default; the owner's Claude plan and every OpenRouter model are in the same menu.
  - **Prototype**: the model's HTML runs in a sandboxed frame with no network (scripts on, opaque origin, CSP `connect-src 'none'`); Desktop / Phone, in-page full screen, download, earlier versions to bring back.
  - **Master Remake Prompt**: an opening sentence ("Create an app that…") plus 12 sections, written as normal sentences; every prompt-changing step records a version; read any version, see what changed between two (line diff), edit any section by hand, copy, or "Rewrite it all with Jarvis".
  - **Inventory**: every feature with purpose, what it does, where it appears, interactions, backend, dependencies, integrations, tests, status and priority.
  - **Audit**: must-fix and warning items (thin sections, approved features with no detail or tests, pending proposals, features that vanished since the last version, no prototype…), each with "Go to it" and "Ask Jarvis to fix all".
  - **Hand off**: Send to In Queue (`app:<slug>`, or `app:app-builder` for a new product), Build it with Jarvis now (when the Jarvis agent is in the tab), Copy or Download the prompt with the approved prototype attached; marks approved features Prompted. Blocked while the audit has must-fix items unless "Send it anyway" is ticked.
  - **Inspect a build**: paste the agent's report; Jarvis compares it with the prototype, prompt and inventory and moves features to Verified or Needs correction only on evidence.
  - **Start from an app** (15 Dec 2026): a searchable list of every hub app with a record; picking one brings its features in as Approved (Implemented when the lab is that app), and fills only empty sections with what it does, what must keep working and its routes and tables — nothing written is overwritten, rejected features never come back, and it is saved as a prompt version (none when nothing changed). The prompt's "Reference material" names the apps it started from.
  - **References** (15 Dec 2026): a drop zone for screenshots and designs (drop, choose or paste; shrunk to a 1,024 px JPEG), plus links and notes, each with "what to take from it" — up to 12, 6 of them pictures. They are listed in the prompt's "Reference material", described to the model in every turn, attached as pictures to models that can see (`seesPictures` in `chatModels.ts`; GLM 5.3 reads text only and works from the notes), and the first 4 pictures go with the hand-off to In Queue or the Jarvis agent.
  - A catalog app's lab is seeded from its record (`docs/apps/<slug>.md`): its features arrive as Implemented, Must keep working fills "Existing functionality", routes and tables fill "System architecture". Saved per project under `timeline-lab:v1:<projectId>` (syncs across devices).
- **The same chat bar as every other app.** The composer is the hub's one shared `ChatComposer` (`src/components/chat-shell/ChatComposer.tsx`): the box grows as you type and only then scrolls, Enter sends and Shift+Enter makes a new line, and everything this chat adds — the model picker, Stop while it is thinking, and "Send to Jarvis" — sits inside that one bar rather than replacing it. What the chat can reach, and the lane it runs in, are unchanged.

## Must keep working

- `/apps/projects-timeline` opens Self-Improving Apps; `/apps/queue-247` redirects to
  `?section=queue`; the History section still holds the whole original timeline, Build Lab
  included, with every saved project.
- Typing an idea makes a card with **no model involved** — the owner's words verbatim — and a
  dead or missing AI key costs only the extras, never the feature.
- Accept files the brief into the app's In Queue folder **before** the decision is recorded; a
  card never says "accepted" when nothing was queued.
- Deny is permanent: the scanner reruns every minute, so a forgotten "no" is the same card back.
- Every card names what was noticed; an improvement with no evidence is dropped, not padded.
- A signal that refuses (crash log 401, 24/7 queue with no database) means fewer sources and a
  scan line that leaves it out, says so, and never a broken page or an invented reading.
- Every count on screen is the real count: under `prefers-reduced-motion` the figures are written
  out, never counted up to and never left on a number the data never had.
- Accept and Deny keep their colour under the pointer — the one rule that made the most important
  button on the page go nearly invisible when it was broken.
- The skip link is the first keyboard stop, and the page has exactly one `data-primary`.
- Opening a project lands in its Build Lab; Overview, Features, Versions, Knowledge, Edit project, Delete project and Super Prompt are buttons in its header.
- A lab turn with the PC's Claude signed out still gets answered by a cloud model, with one line saying which.
- The prototype never reaches the network or the hub's origin (sandbox without `allow-same-origin`, CSP first in `<head>`); full screen is an in-page overlay, never a blob: URL.
- Rejected features are never proposed again; approving one marks it "not yet written into the prompt" until the prompt is rewritten.
- Every prompt-changing step records a version, and old versions can be read and compared.
- Hand off is blocked while the audit has must-fix items, unless "Send it anyway" is ticked.
- Starting from an app never overwrites a section that already has words, and never brings back a rejected feature.
- Reference pictures are only sent to models that can see them; a text-only model gets the notes, never a picture it can't read.

Record reviewed: 2026-12-30 — the design brief gate and the gap auditor (`npm run gaps`), which measures what every app
promised and never built; before that, error handling across every app: failed requests and dead controls
report themselves, errors are weighed and ranked, the worst file themselves as fix tasks, the live
site is crawled nightly, and every failure now owes a trace, plain words and a button.

---

## How it works: two backends, one UI

A backend-agnostic `Repo` interface (`src/lib/repo/`) has two implementations selected at
runtime:

| Mode | When | Storage | Auth | Files |
|------|------|---------|------|-------|
| **Local demo** | no env vars | `localStorage` | none | inlined (< 1.5 MB) |
| **Supabase** | env vars set | Postgres | email/password | Storage bucket |

The UI never knows which backend is active. Enabling Supabase is a repository-wide step,
not an app-level one — see [Supabase](../../README.md#supabase-optional) in the root README.

## The AI analyst

Without a key the analyst uses a built-in **heuristic** engine, so the feature works
offline. With `AI_GATEWAY_API_KEY` set it calls a real LLM through the Vercel AI Gateway.

The endpoint is `src/app/api/regenerate/route.ts`. It sends structured-JSON instructions
and falls back to the heuristic on any error, so the button never fails.

---

## Where this app's code lives

```
src/app/apps/projects-timeline/page.tsx   the page
src/components/                           AppShell, Sidebar, ProjectView,
                                          FeaturesSection, VersionTimeline,
                                          KnowledgeInbox, AIPanel, modals…
src/lib/types.ts                          domain model
src/lib/store.ts                          Zustand store + selectors
src/lib/analyst.ts                        offline heuristic analyzer
src/lib/repo/                             Repo interface + local + supabase impls
src/app/api/regenerate/route.ts           AI Project Analyst endpoint
src/components/timeline-lab/              Build Lab UI (BuildLab, LabChat, LabViews, build-lab.css)
src/lib/timeline/lab/                     Build Lab engine + tests, operating prompt, turn prompt, useLab
src/app/api/timeline-lab/turn/route.ts    one Build Lab turn on the cloud (long answers, GLM 5.3 free default)
```

Auth and session gating are shared with the rest of the hub (`src/middleware.ts`,
`src/app/login/`, `src/app/auth/callback/route.ts`), not owned by this app.

---

## Design intent

Projects Timeline is intentionally self-contained: it owns its data and shares only the
auth + design layer, so it slots into the larger modular OS alongside every other app in
[`docs/apps/README.md`](README.md).

<!-- code:start -->
## From the code

_Rewritten by `npm run apps:records` from the source — do not edit by hand. `npm run check:records` fails when it is out of date._

### Where it lives

- Page `/apps/projects-timeline` — owner's sign-in
- `src/app/api/regenerate/`
- `src/app/api/self-improving/`
- `src/app/api/timeline-unlock/`
- `src/components/self-improving/`
- `src/lib/repo/`
- `src/lib/self-improving/`
- `src/lib/timeline/`

### Sign-in & who can use it

- Needs a signed-in user (requireUser / auth.getUser) — `src/lib/repo/supabase.ts`, `src/lib/timeline/records.ts`
- Owner-only check (requireOwner / isOwner) — `src/lib/timeline/records.ts`

### Server routes

| Methods | Route | Who can call it |
|---|---|---|
| POST | `/api/regenerate` | owner's sign-in |
| GET POST | `/api/self-improving` | owner's sign-in |
| POST | `/api/self-improving/chat` | owner's sign-in |
| POST DELETE | `/api/timeline-unlock` | owner's sign-in |

### Data & database rules

- Table `features` (public.features) · RLS on — used in `src/lib/repo/supabase.ts`
  - policy public.features · features_owner — for all using (public.owns_project(project_id)) with check (public.owns_project(project_id))
- Table `files` (public.files) · RLS on — used in `src/lib/repo/supabase.ts`
  - policy public.files · files_owner — for all using (public.owns_version(version_id)) with check (public.owns_version(version_id))
- Table `knowledge_entries` (public.knowledge_entries) · RLS on — used in `src/lib/repo/supabase.ts`
  - policy public.knowledge_entries · knowledge_owner — for all using (public.owns_project(project_id)) with check (public.owns_project(project_id))
- Table `name` (not created in supabase/migrations) · RLS unknown — used in `src/lib/timeline/records.ts`
- Table `projects` (public.projects) · RLS on — used in `src/lib/repo/supabase.ts`
  - policy public.projects · projects_owner — for all using (user_id = auth.uid()) with check (user_id = auth.uid())
- Table `versions` (public.versions) · RLS on — used in `src/lib/repo/supabase.ts`
  - policy public.versions · versions_owner — for all using (public.owns_project(project_id)) with check (public.owns_project(project_id))
- Saved data `projects-timeline:v1` — `src/lib/repo/local.ts`
- Saved data `timeline-lab:model:v1` — `src/lib/timeline/lab/useLab.ts`
- Server docs (server_docs via readDoc/writeDoc) — `src/lib/self-improving/server/store.ts`, `src/lib/timeline/records.ts`

### Keys & outside services

- `AI_MODEL` — `src/app/api/regenerate/route.ts`
- `NEXT_PUBLIC_RELEASE` — `src/lib/self-improving/useSelfImproving.ts`
- `TIMELINE_PASSWORD` — `src/app/api/timeline-unlock/route.ts`
- AI calls through `src/lib/ai/provider.ts` — `src/app/api/regenerate/route.ts`, `src/app/api/self-improving/chat/route.ts`

### Tests

- `src/lib/self-improving/selfImproving.test.ts`
- `src/lib/timeline/appEdits.test.ts`
- `src/lib/timeline/appGaps.test.ts`
- `src/lib/timeline/designGate.test.ts`
- `src/lib/timeline/lab/engine.test.ts`
- `src/lib/timeline/records.test.ts`
<!-- code:end -->
