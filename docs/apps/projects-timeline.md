# Projects Timeline

Route: **`/apps/projects-timeline`** · Category: AI · one of the 40 apps in this hub.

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

- Opening a project lands in its Build Lab; Overview, Features, Versions, Knowledge, Edit project, Delete project and Super Prompt are buttons in its header.
- A lab turn with the PC's Claude signed out still gets answered by a cloud model, with one line saying which.
- The prototype never reaches the network or the hub's origin (sandbox without `allow-same-origin`, CSP first in `<head>`); full screen is an in-page overlay, never a blob: URL.
- Rejected features are never proposed again; approving one marks it "not yet written into the prompt" until the prompt is rewritten.
- Every prompt-changing step records a version, and old versions can be read and compared.
- Hand off is blocked while the audit has must-fix items, unless "Send it anyway" is ticked.
- Starting from an app never overwrites a section that already has words, and never brings back a rejected feature.
- Reference pictures are only sent to models that can see them; a text-only model gets the notes, never a picture it can't read.

Record reviewed: 2026-12-17 — every chat on the page moved onto the hub's one shared composer.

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
- `src/app/api/timeline-unlock/`
- `src/lib/repo/`
- `src/lib/timeline/`

### Sign-in & who can use it

- Needs a signed-in user (requireUser / auth.getUser) — `src/lib/repo/supabase.ts`, `src/lib/timeline/records.ts`
- Owner-only check (requireOwner / isOwner) — `src/lib/timeline/records.ts`

### Server routes

| Methods | Route | Who can call it |
|---|---|---|
| POST | `/api/regenerate` | owner's sign-in |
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
- Server docs (server_docs via readDoc/writeDoc) — `src/lib/timeline/records.ts`

### Keys & outside services

- `AI_MODEL` — `src/app/api/regenerate/route.ts`
- `TIMELINE_PASSWORD` — `src/app/api/timeline-unlock/route.ts`
- AI calls through `src/lib/ai/provider.ts` — `src/app/api/regenerate/route.ts`

### Tests

- `src/lib/timeline/appEdits.test.ts`
- `src/lib/timeline/lab/engine.test.ts`
- `src/lib/timeline/records.test.ts`
<!-- code:end -->
