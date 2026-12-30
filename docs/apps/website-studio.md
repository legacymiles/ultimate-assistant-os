# Website Studio

Route: `/apps/website-studio` · Category: Websites · Live

Record reviewed: 2026-12-30 — full builds and Undo are put live by the PC helper too, never by the builder.

> **This file is the truth about this app.** Read it before changing the app and update it in the
> same commit. Everything above the "From the code" block is written by hand and kept; that block
> is rewritten from the code by `npm run apps:records`, and `npm run check:records` (part of
> `npm run verify`) fails when it is stale. Edit prompt: `npm run change-it -- website-studio "what to change"`.

## What it does

One place for every website: describe what you want and it is built, paste an address and it is redesigned without losing a single thing the site does, or open one you have already shipped and change it with the client who owns it. Underneath it is one super harness — Felix, the prompt enhancer, two stages of mockups (the main design, then the supporting pages as a prototype you can actually walk), the design skills you picked, Impeccable and a security check — and the first working site goes LIVE before Software Factory deepens it, so there is something to open in minutes rather than at the end. Every website you have is in one library with its screenshot, and opening any of them lands in the same workspace: the site full-screen, the assistant folded beside it, and every build, file change and version in one panel. Every client website also has a **folder** — their business, contacts, domain, hosting, repo, brand, money and the access they handed over, built on the Profile tab's own model — and that folder is where the site is delivered from: the repository, their Cloudflare account, the DNS rows that block a domain, the domain itself, and whether it actually answers.

## Features

- **One chat look, First Light (Dec 30 2026)** — the owner: *"lock in First Light and build it in every app"*. The start screen, the draft chat and the site chat all use the shared box: photo slot, Talk, router and Send. Enter sends. Software Factory and Commercial are labelled buttons in it, and Commercial 2x appears once Commercial is on.
**Where you find it.** A panel on Jarvis's **Studio tab**, next to Image, Audio, Music Video,
Personas, Money Agent, Game and Trading Studio — not a card on App plugins. App Builder and Client
Review came off that page in the same edit (owner's call, 14 Nov 2026) and are reached through this
Studio; the panel names them as what moved in. Since 15 Nov 2026 their front doors REDIRECT here
(`src/lib/website-studio/redirects.ts`): `/apps/app-builder` (and `?p=<id>`, which opens that draft
here), `/apps/website-redesigner` (onto the start's "Redesign a website", address carried), and the
owner's bare `/apps/client-review` (and `?app=`). What deliberately does not move: App Builder framed
inside Jarvis chat's sheet (read from `Sec-Fetch-Dest: iframe`), the edit-mockup board, the
bake-off and the Showcase (`?section=redesign&v=edit|2|showcase`), `?classic=1`, every client link
`/apps/client-review?site=`, and Client Review's Ship console (`?tab=admin`).

**Everything the three old apps did, drawn here.** Starts, recordings and pictures, design
skills, Felix and the feature list, depth, Send to board, delete, both mockup stages, the build,
the edit look pass, versions with their pictures and Undo, changes, Mark ready, the client's link,
and the Ship console with Move into hub. App Builder's feature Orbit was left out on purpose (owner,
15 Nov 2026 — the feature table does the same job). One press away: the full build log
(`?p=<id>&classic=1`, linked from a draft's Build tab), the old console for the brief lane and
invites (linked at the foot of Ship), and the edit-mockup board, the bake-off and the Showcase
(**More tools** under the library).

**Versions — a picture of each one, and a real Undo.** Send photographs the page in the frame
before the edit is built (`beforeImage`), and once a version lands and the frame reloads on it, the
page is photographed again (`image`). Each version shows its picture (its own, else the next
version's before picture — `shotFor` in `src/lib/website-studio/undo.ts`). **Undo to vN** goes back
for real: the newer edits at the same address come off main and the site redeploys (about 3
minutes). The website asks GitHub to revert each one's pull request and merge the revert
(`revertPullRequests` in `src/lib/client-review/github.ts`, admin action `revert`), so it works with
the PC off; when GitHub can't (no `JARVIS_GITHUB_TOKEN`, or one without "Pull requests: read and
write"), the PC helper does it with git and no model (`src/lib/client-review/undoOnPc.ts`): a fresh folder
on the live site, each change taken out, a typecheck, then the same publish step as Ship it. The note
under the chat names each stage, and the list only moves back once the site has. Versions that each have
their own address (branch previews) only move the client's link back, and say so. A finished build
now saves the pull request it ended on (`prUrl`, via the publish), which is what makes this
possible.

**Ship — the Ship console, as a tab.** On a live site, owner only: where it lives (live address,
GitHub repo and Vercel project — hidden for hub apps, which always build in the hub's repo), the
client link (copy, new link, release the claiming account), **Move into hub** for a site App Builder
built on its own folder and repo (the same pull-request move as App Builder, retire only after
typing its name), archive / unarchive, and delete (type the name). `ShipPanel.tsx`.

**Draft add-ons.** Under a draft's feature table: **Commercial foundation** (on by default for
anything with a second person or a server; untick for a one-screen tool) with **Charge for it (2x)**
under it — the same `depth` App Builder's brief reads, locked once the build has started. **Send to
board** files one Software Factory card per accepted feature in Backlog, never twice, with links to
the cards. **Delete** sits in the draft's header (asks first). A built standalone draft shows **Move
into hub** on its Build tab.

**Starting a website — one slab, two modes.**
- **Build from a prompt** — describe the site; reference pictures and screen recordings can be
  attached (up to 6, dropped on the slab or picked). It becomes an App Builder project in the same
  synced store, so `?p=<id>` opens it here or in App Builder.
- **Redesign a website** — paste an address and a note about what should change. The live site is
  read (`/api/redesign/scrape`) and everything it does today becomes must-keep features.
- **Web design skills** — a dropdown built from the real design-skill roster, so a skill installed
  tomorrow appears tomorrow. One look at a time (bases replace each other), craft passes and
  centrepieces stack, Impeccable always closes. **Nothing in the roster is labelled "costs money"
  any more** (2026-12-04): every generator was repointed to Flux 2 Klein and MiniMax H3 on WanGP in
  Pinokio, on the owner's own GPU, so the whole roster is free. A skill that **makes pictures or
  footage** is flagged "renders media · free, local" and stays opt-in, because a render is GPU
  minutes and the card does one at a time. The "costs money" flag and its plumbing are kept for a
  future skill that really does bill on its default path. The picks reach the build brief as
  `<design_skills>`, in run order, with the line that tells the PC to generate locally and never
  fall back to a paid source.

**My websites.** One library from three sources, each website shown exactly once: client sites and
hub apps (their Client Review documents, read where they already live) and builds that have not
shipped yet. Thumbnail from the newest screenshot or a mockup lane, search by name / client /
address, filters (All · Client sites · My apps · Needs you · Drafts) with live counts, ordered by
what is waiting on the owner, then what is building, then most recent; apps never opened sink to
the bottom.

**Client sites is read as folders (owner, 8 Dec 2026: "this is where it should be — when users
click on clients").** That one filter draws a wide drawer per client instead of a thumbnail tile:
their name oversized, the site and address under it, and what their folder already carries —
**Repo · Hosting · Domain**, each said in a word. Those three say what is ON RECORD, never that a
step is done; only the delivery ladder may say that, and it asks GitHub and Cloudflare first
(`recordMarks()` in `src/lib/client-folder/folder.ts`). Amber, like the desk it opens, so it does
not read as the app grid beside it; a client that is building or waiting wears a Magic UI
**Border Beam**. Opening a client lands on **their folder**, not the chat (`?tab=client` in the
address, so it survives a reload and a bookmark) — the chat, the look and the versions stay one
click away on the tab bar above it. A hub app has no client and opens as it always did.

**One workspace for every website.** Full-screen canvas with the assistant folded on the LEFT —
`Ctrl+\` or the fold button maximises the page, and the choice is remembered per device. Desktop
/ phone (390px) widths, reload, open in a new tab, and the address always on screen.
- **Which model runs it** — the same `ModelPicker` the Jarvis chat and App Builder use: your Claude
  plan (Opus 5.5 / Opus 5 on the subscription), Claude through the API, the other LLMs, and a search
  of every OpenRouter model. On the home beside the Skills button, and in the side panel's compose
  bar on a draft and on a live site. It writes the one pick (`useChatModel`) that `autoBuild` and
  `useBuild` both read, so what you choose is what actually starts.
- **`/` lists the website design skills, and only those** — the design roster, in the Skills
  dropdown's own order (looks, craft passes, centrepieces, ways to start; `slashEntries` in
  `skills.ts`, menu `DesignSlash.tsx`), in the idea box on the home, in a draft's chat and in a
  live site's edit box. It used to list the first eight skills in the whole store. Picking one
  writes it into the words as a sentence the build agent acts on AND ticks it in the Skills menu.
  Client Review's owner box and the Redesigner bake-off use the same menu.
- **Quick edits** — an edit to a live site takes the quick lane by default
  (`src/lib/website-studio/lane.ts`, brief `quickEditPrompt` + `autoBuild.ts`): find the code,
  change it, typecheck — no skills pipeline, no full test suite or build, no waiting on CI, no PC
  re-check, and no Software Factory afterwards. "Make it blue" took 24 minutes on the full road.
  CI's full gate still runs on main after the merge and Vercel never promotes a failed build.
- **Look before it is committed** (owner, 15 Nov 2026) — a quick edit stops with nothing committed
  and says `READY: <what changed>`. The PC serves that build's own folder (`harness/preview`, from
  port 3290) and the canvas shows the change running there at once, tagged "not live yet", with a
  **Ready for you to look** card in the chat: **Ship it** hands that folder to the PC helper
  (`harness/publish`, the same step as Put it live in Jarvis's chat: commit, pull request, merge, then
  wait until the site has updated, about five minutes; the builder itself cannot commit). The card
  shows each step, says why when it stops, and offers Try again or Ship it anyway. **Throw it away** stops it with nothing committed,
  and anything typed instead is more to change — it adjusts and shows it again. While any build
  runs, the chat box talks to the agent doing it ("stop", "don't commit", "make it darker"). A PC
  restart brings a waiting edit back to the same `READY:` point, never on to shipping
  (`build-jobs.mjs` `awaiting`).
- **A full build stops for you too** — with Software Factory or Commercial on, the builder also ends on
  `READY:` with nothing committed. The PC checks it first (typecheck, tests, the app in a browser) and
  sends back what fails; then the same card appears. If the checks still fail, the card says so and the
  button reads **Ship it anyway**. Client Review's own page has the card as well (`ShipCard` in
  `LiveBuild.tsx`), and its console and the dashboard's Ship list publish through the same step.
  Software Factory after an edit only files cards: that folder cannot commit.
- **Where the time went** — the purple Personas Studio edit made its change in about 2 minutes,
  then sat 17m 43s on an "Allow once" card: the gate read the chained `git commit -F - … && git
  push` as a force push (`-F` matched a case-insensitive `-f`). `pushIsGrave` now judges only the
  push itself, with `-f` case-sensitive.
- **Software Factory switch** — in the side panel of a live site, off by default ("off for
  edits"), remembered per site on this device. On puts the next edit on the full road and sends
  Software Factory after it is live; a new website's first build gets it as before.
- **A checklist of what Claude is doing** — in the chat while an edit builds, above the one live
  line ("Writing the code · …", "Deep diving for 40s …"): Claude's own task list (the PC helper relays TodoWrite / TaskCreate as `plan` events,
  `tools/jarvis-bridge/harness-plan.mjs`), otherwise the lane's own steps ticked off from the tools
  it ran, ending with "Live on the site".
- **Is the PC there** — the helper is probed on open and every 20s, and the answer is on screen
  BEFORE Send is pressed, with the one button that can fix it. A build that cannot start says so
  in the owner's language instead of looking like nothing happened.
- On a live site: **Chat** (the client's requests and notices, and — owner, 15 Nov 2026 — the
  build itself: checklist, live line, review card; there is no separate Build tab), **Changes**
  (`harness/diff` — the files being changed, with the diff), **Versions** (pictures, Undo, Mark
  ready), **Ship**.
- On a draft: **one chat, no tabs** (owner, 22 Nov 2026 — mockup "One chat"). Every step arrives
  in the conversation as a card when it is needed: Felix's questions, the feature table with its
  add-ons (Commercial, 2x, Send to board), the look, the pages (click one to walk it on the canvas),
  the build. The step waiting on the owner wears the accent ring and scrolls into view; finished
  steps fold to one line that reopens on a click. The one thing to press is pinned full width
  above the composer (`ActionBar` in `DraftWorkspace.tsx`): **Design the features** → "pick a look
  on the right" → **Approve N pages & start the build** (the old small button at the foot of the
  canvas is gone — `FlowStudio`'s `onApprove` is optional) → "Building on your PC" → **Open the
  live site**. `WorkShell` draws no tab row when a panel has one tab or none.

**Two stages of mockups.** Stage one is the three-direction bake-off: each direction is a real
page Claude writes in HTML and CSS from the spec (instant layout drawings stand in while it
writes). Stage two is new: the supporting pages as a prototype you can walk —
every screen drawn in the approved look, clickable links between them, loading / empty / success /
error states per screen, and Revise on any one screen without redrawing the others. A plan whose
links point nowhere, or that has a screen nothing can reach, cannot be approved.

**Feature ideas, for new builds and for edits.** A new website gets App Builder's full list —
Felix's questions, then 10-14 features to accept or deny in the draft's chat (the Orbit
is not drawn; the table does the same). An edit to a live site gets the same idea, sized for an
edit: as soon as the owner sends it, 3-5 ideas that belong WITH that change (carry it through to
related elements, phone layout, states, contrast, speed) appear in the side panel, each with **Add**
or **Skip** (`EditIdeas.tsx`; written by `/api/app-builder` action `editIdeas`, offline ideas from
`src/lib/website-studio/ideas.ts` with no AI key). The edit never waits for them — it is already
filed and the look pass is already being mocked up. Added ideas are folded into the same request's wording
(the owner's reword) so they are built in the same pass; once the build has started they go in as
**the next edit** instead. Nothing is added unless Add is pressed.

**Real components, proven (owner, 30 Nov 2026).** Polished and Bold — and both look-mode
directions — show one named Magic UI / Aceternity component, moving in CSS or SVG, marked
`data-component` (`COMPONENT_SHELF` in `src/lib/mockup/coded.ts`). The chat board names it and the
pick's brief tells the build to install the real one. The design check (`--mode build` / `redesign`)
fails an important page with none, or with a name its registry does not know; `review` is exempt.

**Three mockups before an edit is built.** The owner's standing rule (10 Nov 2026) holds here:
Send files the request and opens **Look**, where the edit is mocked up three ways (`LookPass`, the
same one Client Review uses). **Coded mockups (owner's call, 18 Nov 2026 — replaced Flux 2: better
looking, more accurate, faster):** the page is photographed on the PC (headless Chrome — the
screenshot helper in `tools/wangp-image`, started by the page itself through the Jarvis helper when
it is off) and its markup is read (`/api/mockup/page`, or straight from the browser for a hub page);
then Claude recreates the page in HTML and CSS three times with only the change made — As asked,
Polished, Bold — all three at once, each landing in seconds. Claude on the owner's plan writes them
(`brain/claude` through the PC helper); the hub's AI (`/api/mockup/code`) only when the PC can't.
Each mockup names its own idea and reading in its `<head>`, which become the lane's label and what
the pick carries. Code: `src/lib/mockup/coded.ts` (prompts, sanitising — no scripts, handlers or
frames ever reach a screen), `useCodedMockups.ts` (writers, IndexedDB cache), `MockupBakeOff.tsx`.
The pick is saved on the project and is what starts the build — carried into the brief by
`pickedMockupLine`. The three mockups are saved to the link (sanitised again on the server) so the
client sees the same three pages. `Skip the mockups and build it as asked` is one press away, and a
site with no address yet skips straight to the build, because there is nothing to mock up. The rule
lives in `src/lib/website-studio/edits.ts`, not in the screen. Each card says what is happening
while it is written — "Recreating your page in HTML with the change made", a clock, a sweep. **Not
quite?** under the three takes a note ("a deeper purple, keep the white cards"): it is added to the
edit's wording, and Claude applies it to all three as a tweak; the build reads the same words.

**Ship first.** The approved routes go into the build brief as a specification, never as pictures.
The first working site goes live after a fast security check; the Studio then says the after-live
message into the same harness thread, which is what starts Software Factory and the deep security
scan. Sent once — the thread itself is the record, so a second device cannot send it again.

**Commercial and Commercial 2x on an edit.** Two switches sit under Software Factory in the chat
box, remembered per website on this device. Off (the default), an edit changes only what it asks
for. Commercial makes the same build also bring the whole site up to the `commercial` depth —
logins, profiles, admin, onboarding, legal pages, billing wired and off, still free; Commercial 2x
(only with Commercial on) switches the money on: pricing, paywalls, upgrade moments and a critic
panel to 9/10. A commercial edit always takes the full road, so the factory switch reads "on with
Commercial" while it is on. The brief carries a `<depth>` block (`editDepthBlock` in
`src/lib/app-builder/clientEdit.ts`); the quick lane never does.

**Change the mockups by talking to them.** While the three mockups wait for a pick, the chat box
at the bottom (button "Redo mockups") and the "Not quite?" box under the board both take a note on
them — "a darker purple, pink gradient buttons", "the bold one but keep the logo". The note is added
to the edit's wording (so the build reads it too), and Claude edits each of the three pages on
screen with it (a tweak on every lane, `revision` in `MockupBakeOff.tsx`) — on the owner's plan
first, the hub's AI when the PC can't. The whole request reaches the writer (6,000 characters), so
a note at the end of a long edit is never cut.

**Long prompts.** Every Jarvis chat box takes a prompt up to 100,000 characters — this chat box,
the steer box while a build runs, Client Review, App Builder, In Queue, the main chat and Enhance —
one number, `MAX_PROMPT_CHARS` in `src/lib/new-jarvis/promptLimit.ts`, read by the browser boxes
and the server alike. It used to be 2,000 here, and a pasted prompt was cut off without a word.

**No sign-in inside the frame.** A hub app is framed on the Studio's own address
(`frameAddress` in `src/lib/client-review/frame.ts`), whichever hub address the build reported —
`ultimate-assistant-os.vercel.app`, `bighomieai.com` or `www.` — so the owner's session is already
there and the frame never shows the login wall. When a frame does reach a sign-in (a client's
link, a signed-out device), Google opens in a small popup instead of inside the frame, where Google
refuses with a bare "403. That's an error."; the popup closes itself at `/auth/popup-done` and the
frame lands on the page it was on (`signInFromFrame` in `src/lib/auth/google.ts`). The hub login
now returns every visitor to the page the wall stood in front of (`/login?next=`).

**The client's desk — their details, and where the delivery happens (owner, 8 Dec 2026).** A
**Client** tab on every live website, owner only. It is Profile's mechanic pointed at a client
rather than at the owner, and it shares Profile's own code: the same flat `Node` / `Field` shapes
(`src/lib/profile/types`), the same schema packs and the same ONE redactor.

Drawn the way the **Profiles app** (`/apps/profiles`) draws a person, after the owner said the
first version "looks the same as before — it needs to be like a folder system of all the
information, like the profiles app, with an agent that helps with all the info" (8 Dec 2026):

- **A level you walk, not a page.** Breadcrumb, the client's name set oversized against their own
  light, their folders as drawers in a Magic UI **Bento Grid** of unequal tiles. Opening a drawer
  descends into it: its own rows become the wide tile and its children line up beside them, and the
  breadcrumb walks back out. Rows are typed into in place and save as you leave the row.
- **Its own light.** The tab carries the CLIENT's hue (amber, `--cf-hue`) where Chat, Changes,
  Versions and Ship are the studio's indigo — the owner asked for the client tab to read
  differently before a single label is read. Each drawer wears its own small live graphic.
- **The agent is open beside it**, not behind a tab: the ONE harness (`JarvisChatPane`, lane
  `website`) with three starters that write the question into its box for the owner to send —
  never sent for them. That is what `ask` on the shared pane is for, and it is how a screen hands
  work to the chat without becoming a second chat.
- **One loud thing: "Push to GitHub & go live"**, the 1-click deploy the owner asked for, carrying
  the ring of how many of the eight steps are done. It walks the ladder itself and stops at the
  first thing only a person can do, saying which and why — it never reports a success it did not
  get. The other six features are a labelled rail above the drawers, and each panel they open
  (the eight steps, the token, the DNS rows, the clicks, the build log, the drawer menu) closes on
  Escape. Packs: the client, a person there, domain, hosting, code, brand, money, access they gave
me, what was agreed, or just a folder — each arriving with the rows that kind of thing always has,
so the owner answers fields instead of designing a structure. A new folder is **seeded from what
the project already knows** (client name, live address, repo), so the first open is never an empty
screen. `src/lib/client-folder/`, `src/components/website-studio/ClientFolder.tsx`.

- **Where it is kept — nowhere new.** The folder is a field on the Client Review project
  (`ClientProject.folder`), written through that store's own lock, so there is one document per
  website and no second place for a client's details to drift in. It is owner-only for free:
  `portalView` is a whitelist and never copies it into what the client's link can read.
- **"About this client"** — a short briefing derived from the folder on every write, never
  hand-authored, built with no model at all so it is always right and always there. One
  hand-typed line (`headline`) survives every rebuild. It is what the chat reads before it answers
  anything about that client.
- **Secrets are held.** A registrar login, a client's Cloudflare token or a door code is a
  `secret` row: masked on screen (one deliberate reveal, labelled) and dropped by `redactForAi`
  before any folder text reaches a model. Building this found the gap it closes —
  Profile's `isSecret` list had no "login" and no "token", so a value named "API token" typed into
  a plain text row would have reached a chat. Widened at the one choke point, which protects
  Profile too.

**Getting a client's site live, as eight steps that each report their real state.** On the Client
tab: a repository · the code pushed · Cloudflare connected · Cloudflare watching the repo · it
deployed · DNS clear · the domain attached · it answers. Each one is read LIVE against GitHub and
Cloudflare on open and on **Check again** — nothing is marked done because a field was filled in.
`src/lib/client-folder/deliver.ts` (pure, so the same answer is drawn on screen and spoken by the
chat) and `gatherFacts` in `server.ts`.

- **Seven of the eight are a token and an HTTPS call**, made by the website, so they work with the
  laptop shut. **One is not, and it says so:** connecting the repo to Cloudflare Workers Builds is
  an OAuth grant a person has to accept, so the step is marked "needs a browser" and hands over the
  exact clicks — including the two traps that already cost a day (the Custom Domain dialog wants
  the **subdomain alone**, and Cloudflare **refuses a Custom Domain while an "externally managed" A
  or CNAME exists**, naming neither the record nor the host). The chat can drive that screen with
  the PC's browser; with the PC off the owner gets the clicks and nothing pretends otherwise.
- **"The code is pushed" counts files, not commits.** Creating a repository writes a README, so
  judging the step by "is there a commit" went green with no site in it. A checklist that lies is
  worse than no checklist.
- **DNS doctor.** The zone is read and the rows that will make Cloudflare refuse the domain are
  named — A, AAAA and CNAME at the apex or on the hostname being attached, and only those. **MX and
  TXT are never offered for deletion**: they are the client's email and proof of ownership, and the
  `cloudflare` tool's own answer says so to the model every time it reads DNS.
- **The build log, in plain words.** "Read the build log" on the desk and `client_deliver
  action=log` in the chat both run one server call: the last Workers build, then its log lines,
  then `readBuildLog` (pure, tested) turning them into what happened · why · what to do, with the
  lines that matched first and the end of the log under them. It knows the failures that have cost
  real time here — above all **source maps**, which have their own 60 MiB limit separate from the
  Worker's 64 MiB and which a dry run cannot see. It never invents a cause: with nothing
  recognised it says so and shows the end of the log. The token needs **Workers Builds:Read**, and
  a 403 says that permission by name rather than "Cloudflare refused".
- **Push to GitHub** reuses the repository path pressing **Send** already takes (`handover` +
  `createRepo`, inside the same per-project lock, so a double tap cannot make two). It is a second
  door onto one mechanism, not a second mechanism. **Connect Cloudflare** verifies the token with
  Cloudflare and reads the account back BEFORE saving, so a connect either ends with a real account
  id on the record or it fails with Cloudflare's own sentence.

**Cloudflare is a first-class service for the whole hub.** Added to the one devops home
(`src/lib/new-jarvis/devops.ts`, `/api/new-jarvis/devops`) beside GitHub, Vercel and Supabase —
verify, accounts, zones, dns, dns_add, dns_delete, workers, deployments, domains, domain_add,
builds, build_logs. `CLOUDFLARE_API_TOKEN` in the environment, **or a client's own token read
server-side from their folder when a call passes `site`** — so the owner's account is never used by
accident on a client's site, and the token never reaches the browser. Gated in `actions.ts`: reads
free, adding a record or a domain is an act, `dns_delete` is **grave** at every trust level,
because a wrong row takes the client's email off the internet.

**The one harness can run all of it.** Three tools on the one Jarvis chat
(`src/lib/new-jarvis/agentTools.ts`, dispatched in `NewJarvis.tsx`, run by
`src/lib/client-folder/tools.ts`): `cloudflare`, `client_folder` (list · read · write · add · note
— writes by the names a person would say, not by ids, so "put their account id in hosting" works
without the model having memorised eight ids) and `client_deliver` (status · repo · connect · log ·
clicks). All three are in the **website** lane in `purposes.ts`, which also gained `page_fields`
and `system_screenshot` — reading a dashboard is half of delivering a client's site. There is still
ONE harness and ONE loop; `npm run check:chats` is unchanged by this edit.

**A build for a client files itself, from the owner's words** (9 Dec 2026). The owner no longer
selects anything to put a website under a client. Whichever door starts a build — Jarvis chat's
`app_builder`, this Studio's start box, or Claude Code on the PC — reads the words that started it
with ONE recogniser (`src/lib/client-projects/detect.ts`, pure and tested): an explicit
relationship word ("for a client", "for my customer", "for another business", "for someone else",
"…, a client of mine") makes it a client project, the client's name is read out of the same
sentence, and `matchClient` lands it on the client they already have whatever the spelling
("rosas bakery" → the existing "Rosa's Bakery"). It is strict on purpose: a capitalised business
name alone is not enough, software "clients" (`client-side`, `client secret`, `API client`) never
count, and anything that reads as the owner's own is left alone — which is also why **Client
sites** in the library now means a site with a client ON it, not every website that happens to have
a review project.

What gets saved, and nothing more (the owner's list, 9 Dec 2026): the **original prompt** — written
once and only ever appended to, so the brief the site was agreed on survives every later rewording
— a **project overview** that may be improved, **where it lives** (repo, folder on the PC, preview
and live addresses, merged field by field so one door never wipes another's), and the **reference
pictures and clips** the owner handed over. Those are the ORIGINAL files, not the frames a model was
shown: `ChatMedia.file` / `PreparedMedia.file` carry the attachment while the tab holds it, the bytes
go to the private `client-refs` bucket, and the owner reads them back on the client's desk. No asset
manager, no saved conversations.

Nothing new was stored to do it: a client project IS the Client Review document the Clients tab
already drew, with `projectBrief` and `references` added (`src/lib/client-review/types.ts`) and the
client's name written where it always went — so the folder, the card, the delivery ladder and the
chat see it without being told. The facts also land in the folder's own rows (The client › Business
name, Code › Repository, Hosting › Live address) through the same `write` the chat uses. A project
filed this way starts UNSENT, so recognising a client never puts anything on a client's screen.

**The same client projects in Jarvis and in Claude Code.** One recogniser, one store, two thin
adapters: the browser's `/api/client-projects` (owner-only) and the memory connector's
`client_project` tool (`src/lib/client-projects/server/connector.ts`) — `save`, `find`, `list`,
`reference`. Claude Code calls `find` with the repository or folder it is working in and is answered
with which client it belongs to plus the original brief in words, so it builds against what was
asked for instead of asking again. The build itself lands on the client's existing website rather
than a second one beside it: `openReview` reads `BuilderProject.client.reviewId`, and `fromBuilder`
now FILLS a `building` version that has no address instead of adding another behind it.

**On screen.** "The project" on the client's desk (`ProjectBrief.tsx`, mounted by `ClientFolder.tsx`):
the overview to edit, the original brief read-only behind one labelled button with the phrase that
filed it, where it lives, and the references as tiles that open full size. The build panel's
"Who's reviewing it?" box is now PREFILLED with the recognised client and says where it was filed —
it became a confirmation instead of the question nobody answered.
- **The same chat bar as every other app.** The composer is the hub's one shared `ChatComposer` (`src/components/chat-shell/ChatComposer.tsx`): the box grows as you type and only then scrolls, Enter sends and Shift+Enter makes a new line, a picture you attach shows as a thumbnail with its own remove cross, and everything this chat adds — the purpose line and the note saying where the work goes — sits inside that one bar rather than replacing it. What the chat can reach, and the lane it runs in, are unchanged.

## Must keep working

- A website that reads as the owner's OWN is never filed under a client, and never appears under
  Client sites. That is the half of this feature that is easiest to break and hardest to notice.
- The original prompt on a client project is never overwritten — later words are appended under a
  dated rule.
- Recognising a client project never makes it visible to the client: it starts with no `sentAt`, and
  `portalView` is a whitelist that does not copy `projectBrief` or `references`.
- Reference bytes stay owner-only: they are served by `/api/client-projects/reference`, behind the
  owner gate, never as a signed Storage URL.
- A client project that cannot be filed (offline, no service key) must not stop the build.
- Every existing Client Review website opens with its own id and link secret unchanged. Nothing was
  copied or migrated.
- The client's own address `/apps/client-review?site=<token>` still opens their site — it now mounts
  this workspace. Their push notifications, their home-screen app and the service worker are all
  scoped to that address and must stay there. `?classic=1` opens the old screen.
- A hub app opened for the first time still gets its project made (`ensureApp`).
- Send still files the request and still reaches a build on the PC, and a failed start still undoes
  its own approval. What changed (14 Nov 2026) is that the owner's Send stops at the look pass
  first — the pick, or Skip, is what approves and starts. A client's Send is unchanged.
- The model pick is the harness pick, not a second setting: anything that reads `readChatModel()`
  must keep seeing what this menu wrote.
- A finished build still publishes itself onto the version, and the owner still presses Mark ready
  before anything reaches a client. The `Preview:` link is the first word after the label, so a
  build that adds a sentence after it on the same line still publishes (the blue Baby No Scroll
  edit merged and went live but sat on "Building" because of exactly that).
- `/apps/app-builder?p=<id>` opens that draft here; inside Jarvis chat's sheet it stays App
  Builder, and `?classic=1` always does. The edit-mockup board link the `website-edit-mockups` skill
  hands out (`?section=redesign&v=edit…`) never redirects. All three old apps are in `MERGED_INTO`
  (pointing here), which takes their tiles away — it must not take their routes away.
- Nothing from an edit, quick or full, is committed until the owner presses Ship it (or types "ship it"), and the PC helper does it, never the builder.
- A quick edit never stops to ask: a build lane deleting its own scratch files inside its worktree
  and Claude's `Monitor` tool pass the PC helper's gate (`harness-gate.mjs`); a delete that could
  reach outside it — `..`, absolute paths, `node_modules` (a junction into the main checkout),
  `.git`, a `cd` first — still asks.
- Edit ideas never hold an edit up and never add anything on their own: only Add changes the
  request, and only the accepted ones are in its wording.
- Undo never pretends: a newer version at the same address with no pull request on record blocks
  the undo with the reason; it never just flips the link. When the same part of the site was changed
  again since, it stops, names the file and leaves the live site alone. Reverts go newest first. `Undo to vN` is
  off while a build runs.
- Delete asks: a draft by confirm, a live website by typing its name. Deleting a website removes its
  requests, versions and link — never its code or the live site.
- A client's own link never sees their folder. `portalView` is a whitelist; adding anything to
  `ClientProject` must not change that.
- A `secret` row is never shown to a model and never comes back out of the chat's `client_folder`
  tool. `redactForAi` is the only path from a folder to a model, and `isSecret` may only ever be
  widened.
- A delivery step is never green because a field was typed: every one is read live, and "the code
  is pushed" counts files so a README-only repository is not a shipped site.
- Nothing offers to delete an MX or TXT record. Not the screen, not the tool's answer, not the
  clicks.
- `dns_delete` asks at every trust level, Auto included.
- A client's Cloudflare token is read server-side from their folder and is never sent to the
  browser or named in a chat.
- There is one repository-creation path. The Client tab and Send press the same one, under the same
  lock.
- A hub app in the frame never asks to sign in, and Google's sign-in never loads inside a frame:
  it always opens as a popup (or a tab when pop-ups are blocked) and the frame follows on its own.
- With Commercial off, an edit's brief has no `<depth>` block and the quick lane is unchanged.
  Commercial 2x can never be on without Commercial.
- A pasted prompt is never cut short below `MAX_PROMPT_CHARS`.
- A message typed while the mockups wait for a pick changes the mockups; it never files a second
  edit. Switching to the Chat tab is how a separate edit is sent.
- Offline: the whole page works with no keys and no PC. The pages plan is written with no model at
  all, and the look-mode mockups fall back to the instant layout drawings when Claude can't write.
- "As asked" never gains a component; a mockup's component moves without a script and has a still
  version under reduced motion. Small edits are never failed by the component rule.
- A mockup never runs a script: coded mockups are sanitised (`cleanMockupHtml`) before they are
  shown or saved, and the iframes are sandboxed without `allow-scripts`.
- A draft's Approve is never out of sight: while the pages wait, **Approve N pages & start the
  build** is pinned above the composer, and it stays disabled (with the reason under it) while the
  pages check finds a dead link or an unreachable screen.

## Requested, not built yet

- Migration step 7 in `docs/superpowers/specs/website-studio.md` (deleting the old shells). What is
  still only on them: the full build log, Client Review's brief lane / brief model and invite email.
- `harness/preview` refuses a new-app project thread, so a draft has no local preview until it is
  deployed.
- A reference bigger than 8 MB cannot come in through the connector (base64 in an MCP argument);
  Claude Code says so and the owner drops it on the client's folder instead.
- Website Studio's start box still does not hand its attached pictures to the App Builder draft
  itself (it never did) — they are now kept as the client project's references, but a personal
  build still loses them.
- Stage two can be written by a model or by a design engine (`FlowPlan.engine`); today it is the
  offline planner. Google Stitch was researched for this and left out on purpose — it is a
  quota-metered Google cloud service, its build half assumes Vite + React Router, and its output is
  static HTML with `href="#"` stubs.

<!-- code:start -->
## From the code

_Rewritten by `npm run apps:records` from the source — do not edit by hand. `npm run check:records` fails when it is out of date._

### Where it lives

- Page `/apps/website-studio` — owner's sign-in
- `src/components/website-studio/`
- `src/lib/website-studio/`

### Sign-in & who can use it

- _No sign-in code of its own; the hub middleware decides access (see routes below)._

### Server routes

- _None._

### Data & database rules

- _No database, storage or saved data of its own._

### Keys & outside services

- _None._

### Tests

- `src/lib/website-studio/edits.test.ts`
- `src/lib/website-studio/flows.test.ts`
- `src/lib/website-studio/ideas.test.ts`
- `src/lib/website-studio/lane.test.ts`
- `src/lib/website-studio/library.test.ts`
- `src/lib/website-studio/pipeline.test.ts`
- `src/lib/website-studio/redirects.test.ts`
- `src/lib/website-studio/skills.test.ts`
- `src/lib/website-studio/undo.test.ts`
<!-- code:end -->
