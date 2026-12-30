# Content Creator Studio

Route: `/apps/personas-studio` · Category: AI · Live

Record reviewed: 2026-12-30 — the chat on its own page grew hands, and Connect setup checks the keys.

Renamed from **Personas Studio** on 2026-12-17. The slug, routes, API paths, storage bucket, the
`social-personas:v1` data key and the Recall credential folder path all keep the old name on
purpose — renaming any of them would strand saved personas or orphan saved sign-ins.

> **This file is the truth about this app.** Read it before changing the app and update it in the
> same commit. Everything above the "From the code" block is written by hand and kept; that block
> is rewritten from the code by `npm run apps:records`, and `npm run check:records` (part of
> `npm run verify`) fails when it is stale. Edit prompt: `npm run change-it -- personas-studio "what to change"`.

## What it does

A content studio for people who run several creator personas at once — a rap channel, an explainer page, a baby-growth diary. Each persona holds its profile overview, niche and voice, plus its TikTok, Instagram, YouTube, Facebook and X accounts with their usernames and sign-ins (kept in the encrypted Jarvis vault). Connect an account with the platform's own login and its videos sync in with views, likes and comments, and every sync records each video's progress. Every morning each persona gets fresh, shootable ideas built on what's working; press Plan it and the idea becomes a post in a pipeline (idea → script → film → edit → ready) and a week calendar you drag posts onto. Scheduled posts go out on their own through the official APIs — Instagram reels and Facebook Page videos publish at the time, TikTok videos land in the creator's inbox to post with one tap — and anything a platform can't take by API becomes a reminder that copies the caption and opens the app. Analytics shows views per day, follower growth, every video's growth curve against the persona's own normal (breakouts flagged), the best hours to post, and which formats earn the most. Works offline with template ideas when no AI key is set.

## Features

- **The chat really runs the studio, on its own page too** (2026-12-30) — the harness was
  already mounted (`JarvisChatDock purpose="content"`), but on `/apps/personas-studio` there is
  no Jarvis agent to borrow, so the pane's own system note told the model "you cannot run tools
  this turn": it could discuss a plan and not make one. `agent.ts` (pure, 11 tests) +
  `/api/social-personas/agent` + `runStudioTurn` in `jarvisRun.ts` close that: the MODEL picks
  the tool on the server, the BROWSER runs it through the same `runPersonaTool` the buttons call,
  against the same board. Measured live: "start a channel called Fade Room — a barber shop in
  Cleveland, friendly and local to men 20-45, never political" wrote the whole profile (purpose,
  audience, voice, never, formats, handle) in one turn; "plan next week for Fade Room" put 7
  unapproved posts on the calendar; "add a next-post countdown" filed itself in In Queue.
  Nothing in that tool list can post — Approve is still a button, and `app_change` is the one
  tool that touches no data.
- **The no-key reader** (2026-12-30) — `offlineRead` reads "start a channel called X", "plan
  next week for Y" and "pillars for Y: a, b, c" with no model at all, and `offlineHelp` names
  what it can read rather than shrugging (R4). A model that answers nothing is logged with the
  provider's own reason (`finish_reason`, "reasoned instead of answering"), never swallowed.
- **Connect setup checks the keys before saving them** (2026-12-30) — `verifyKey` asks Meta (and
  TikTok) for an app-level token with the pasted pair: a missed character is now caught in the
  setup sheet, in words ("Meta says that secret doesn't match that App ID — press Show and copy
  it again"), instead of at the login screen. An outage never blocks the save; it is reported
  with it. Setup also opens on **Facebook** when no platform was named, and the Facebook guide's
  first step is now the one whose absence looked like a bug: **you need a Page** — Meta's API
  cannot post to a personal profile at all.

_The rest below is seeded from this app's edit log. Rewrite it into plain features the next time the app is edited, then set Record reviewed._

- **The figures count up** (2026-12-17) — `TickNumber` in `bits.tsx` puts Magic UI’s Number
  Ticker on the headline numbers of both the home KPI row and the persona desk. Not decoration:
  those tiles move while you watch (a post lands, followers change), and a figure that slides is
  one you notice changed. `compact` renders 48,200 as "48.2K", which a raw ticker cannot, so the
  number and its suffix are split — the ticker runs on 48.2 and the K sits beside it. The home
  hero (the light that leans toward the pointer) now carries `data-standout`.

- **Make this channel’s voice** (2026-12-17) — `voiceClone.ts` (pure, 13 tests) +
  `MakeTheVoice` in `VoiceLookSheet.tsx`. The hub cannot clone a voice and does not pretend to:
  it hands the owner’s PC a precise job through In Queue (`app:personas-studio`) naming every
  note’s storage key, telling it to use the local AuK/Phonon route — free, never a paid voice
  service — and where to save the result so it comes back as an asset with `use: "clone"`.
  A per-note **"This voice may be cloned"** tick is what turns a note into clone material
  (`setAssetUse` in `useProfile.ts`), and the button only appears once one exists.

- **One post, every platform** (2026-12-17) — `variants.ts` (pure, 21 tests): a variant is an
  OVERRIDE on the draft, never a copy, so fixing the base still reaches every platform that is not
  holding its own version. Generated versions trim the hashtags to what reads as native there
  (X 2 · YouTube/Facebook 3 · TikTok 5 · Instagram 10). **An edited version is never silently
  overwritten** — "Rewrite the untouched ones" spares anything marked yours, and says so when
  there was nothing to rewrite. `VariantsSection.tsx` shows every account with its own words and
  its own character count on the post itself, not behind a "customise" toggle.
- **Written vs sent, kept apart** (2026-12-17) — `intended()` is the caption as written, uncut;
  `effective()` is what actually goes out, trimmed by the same `cutCaption` rule. Pre-flight and
  the counts read the first (the cut always fits, so reading it would make "too long" impossible
  to detect); the sender reads the second.

- **Make it in Director Chat** (2026-12-17) — a post hands itself to Video Director Chat with
  this channel’s cast, look book, voice and shape already filled in: `handoff.ts` `personaBrief`
  (pure, tested) builds the brief, `toDirector.ts` turns it into a Production carrying
  `sourceDraft`, and the browser goes to it. The aspect comes from the accounts THIS post is going
  to, tie going to the tallest, because a 9:16 clip crops into a 1:1 slot while the reverse loses
  the subject’s head. No role mapping: a persona’s `AssetRole` IS Director’s `RefRole`, asserted
  at compile time.
- **The clip comes back to the slot** (2026-12-17) — Director shows a banner on any production that
  came from a post, with **Send this clip to the post**. `/api/social-personas/attach` copies the
  bytes from the `video-director` bucket into `social-personas-media` server-side, so the post
  ends up with an ordinary media key; the draft is then written through the same `mutatePersona`
  the studio itself uses, so the calendar updates on the existing poll — no second poller, no
  reload, no manual upload.
- **Every slot says where its video is** (2026-12-17) — none · rendering · ready · failed, read off
  the draft’s own `render` field. A post being shot right now no longer reads the same as one
  nobody has started.
- **An approved schedule** (2026-12-17) — `approvalMode` per channel (`none` · `optional` ·
  `required`) and `approvedAt` per post, in `src/lib/social-personas/approval.ts`. **The server
  enforces it**, in both places that matter: `/api/social-personas/schedule` refuses an unapproved
  post with a plain-English 400, and `runDue` — the one publish path, so the tick and "post now"
  both — asks AGAIN at the moment of posting and holds the job 15 minutes with the reason on it.
  Approval can be withdrawn after queueing, which is why it is asked twice. Shown on every
  calendar slot and set in `ApprovalRow.tsx` above the calendar, not in a settings sheet.
- **Pre-flight, one list, same rules everywhere** (2026-12-17) — `preflight.ts`: account gone, not
  connected, needs reconnecting, no video, caption over `CAPTION_LIMIT` (and by how much, naming
  the platform), no caption, a term off the persona's never-list, not approved. `blocker()` in
  `schedule.ts` now delegates to it instead of keeping a second copy of the rules, and the editor
  shows the whole list under the words.

- **Content pillars, with a share each** (2026-12-17) — 3-5 things a channel keeps coming back to
  (`Pillar { id, name, why, share }` in types.ts, rules in `src/lib/social-personas/pillars.ts`).
  The strip above the calendar (`PillarBar.tsx`) reads out what is starved in one line, and each
  pillar shows planned-against-target; clicking one fades the rest on the calendar. Edited in
  `PillarsSheet.tsx`, where shares are the owner's until Save and are scaled to 100% then, never
  while they type. Recurring series (`Series`, weekly / twice-weekly / monthly) live there too.
- **A month view** (2026-12-17) — `MonthGrid.tsx` over `calendar.ts` (six fixed rows, Monday-first,
  so paging never reflows the grid). Same drag, same drop handlers as the week: one scheduling path.
- **Plan the next 7 or 14 posts in one press** (2026-12-17) — `weekPlan.ts` `planBatch` balances the
  batch across pillars (`writingOrder`), slots each one with the existing `nextBestSlot` so the
  persona's proven hours and the two-hour spacing rule are obeyed, and writes the words with the
  same `api.ideas` the Ideas tab uses (heuristic when there is no AI key). **Every post lands as an
  unapproved `idea` and nothing is scheduled.**
- **Per-platform preview** (2026-12-17) — `PostPreview.tsx` over `preview.ts`: the post as TikTok,
  Instagram, YouTube, Facebook or X will show it, with a channel switcher on the post itself, the
  first line before "more", the shape, whether it plays silent, and a plain-English list of what
  that channel will do to it.

- **An agent you can talk to, in the studio** (2026-12-17) — a dock on every screen of the app
  (`JarvisChatDock purpose="content"`). It starts channels, describes them, teaches a voice from
  an example, writes ideas, plans a week and puts posts on the calendar, and takes pictures and
  clips with the message. ONE harness: inside Jarvis it borrows the single agent and really does
  the work; opened as its own page it answers from the cloud and files PC work — and anything
  with a picture attached — in In Queue `app:personas-studio`. It cannot post: a draft reaches
  the calendar and waits for Approve, which is a button and not a tool.

- **The persona is a profile** (2026-12-17) — Overview leads with one card: who it is, then
  Purpose, Audience, Voice and Never, which are the SAME four blocks the AI is handed, so there
  is no second place to keep in step. A completeness ring and a list of what is missing, each
  gap saying why it matters rather than "required". Replaced eight fields in a definition list.
- **Writing samples** (2026-12-17) — paste what a persona has actually written, labelled
  "sounds like it" or "does NOT sound like it". The off-brand ones are kept on purpose: "not
  like this" is as useful to a model as "like this". `pickSamples` takes the newest few plus one
  proven performer, because a voice changes but a post that worked is evidence.
- **Voice notes** (2026-12-17) — record in the browser or upload audio, kept as the source a
  cloned voice can be built from later. Nothing is cloned until asked for.
- **Look book** (2026-12-17) — pictures and clips filed under Video Director Chat's own reference
  roles, so a look book can be handed straight to a production with no mapping.

- **Posts and drafts moved into their own tables** (2026-12-17) — the whole board used to be one
  JSON blob in `app_state`: every persona, every post, every stat snapshot, every draft. Settings-shaped
  data stays there, because the instant localStorage read is why the studio opens with no spinner.
  Row-shaped data that grows without bound now lives in `persona_posts`, `persona_drafts`,
  `persona_draft_variants`, `persona_assets` and `persona_samples` — RLS on, no policy, service role
  only. The dedupe `mergePosts` did in memory is now a unique index. **The blob is still the read
  path**; nothing reads the tables yet, and the blob's copy of posts and drafts has NOT been removed.
- **A one-time import you can run twice** (2026-12-17) — `POST /api/social-personas/import` reads the
  saved board straight from `app_state` and writes its posts and drafts as rows, keeping every id, so a
  second run changes nothing and a run that failed half way is finished by running it again. `GET` on the
  same route says whether it has run and how many rows are actually in each table.

- **Social Personas grows into a full content studio** — Every persona in one place: profile overview, accounts on TikTok, Instagram, YouTube, Facebook and X with their usernames and sign-ins (Recall logins, sealed by the vault — never in the persona blob)…
- **A Daily Dancer, and a deletion that sticks** — The studio opens with Barry and nothing else, which is one persona doing one job. Daily Dancer is the second: a dance a day, taught like a mirror, with the character document and content plan written…
- **A link on every step, so nobody hunts through a console** — Each platform's guide opened with one link and then left you to find the rest by sidebar name inside TikTok's, Meta's and Google's portals — consoles most people see once. YouTube already linked all …
- **A learning loop, and personas filed under the job they do** — Adds three things the Studio did not have, without touching the Draft pipeline, the Message Inbox or publishing.
- **Message inbox tab — every DM and comment in one place** — Each persona gets a Message inbox tab (also in the Jarvis Personas pane): - Live read + reply for Instagram (DMs + comments), Facebook Pages (Messenger + comments) and YouTube (comments), on the pers…
- **Reading layer over the galaxy; one-tap Connect with in-app setup** — Words never sit on the moving background any more (new checklist rule U8): - Every Jarvis tab's content sits on a frosted reading layer (.nj-read); Chat frosts its conversation column and sidebar and…
- **Creator persona grid with TikTok/IG/FB connect, AI daily ideas and brainstorm** — Personas hold their accounts (platform login via official APIs when keys are set, handle + link import otherwise), a synced post table the AI watches/reads, a 'what the AI knows' memory, daily ideas …
- **The same chat bar as every other app.** The composer is the hub's one shared `ChatComposer` (`src/components/chat-shell/ChatComposer.tsx`): the box grows as you type and only then scrolls, Enter sends and Shift+Enter makes a new line, a picture you attach shows as a thumbnail with its own remove cross, and everything this chat adds — the purpose line and the note saying where the work goes — sits inside that one bar rather than replacing it. What the chat can reach, and the lane it runs in, are unchanged.

- **The home holds the Obvious Features Law** — A Feature Rail (`data-rail="studio-home"`)
  names the four jobs — Channels, Ideas, Plan, Results — each an icon, a word and one line,
  and each opens that tab on the first channel. One primary action, "New persona", 56px tall
  and marked `data-primary`. Nothing on the page reads under 15px and no control is under 44px.

## Must keep working

- **Nothing in the studio reads under 15px, and quiet text passes AA.** The floor is in the
  markup, not a CSS override, so a class that says 11px would really render 11px — raising it
  is a real edit. `--color-ink-faint` is lifted to #8b93a5 for `.ps-app`/`.ps-sheet` only
  (5.2-6.4:1 on this app's four surfaces; the global token is still #6b7385 at 3.4-4.1:1 and
  is shared by 52 other apps). Avatar initials hide below a 30px circle rather than shrink.
- **The Feature Rail's buttons open real tabs.** They began as no-op handlers; a rail of
  labels that do nothing is worse than no rail. With no personas yet they call "New persona".
- **The chat dock does not float on a phone.** Pinned at `bottom:0` it covered the rail's
  "Plan" button at 375px — 0.7px apart, and half of Plan untappable. Below 640px it sits at
  the end of the page. Changing that back re-breaks a real thumb trap, not just a gate.
- **Every view keeps one `data-standout` and one real `data-component`.** Measured in the live
  DOM, not assumed: the home has 1 standout + 3 tickers, the persona desk 1 + 2. An unmarked
  standout reads to the design check as none.
- **The studio's chat can never publish.** There is no posting tool in `openAiTools()`, and a
  test asserts it: planning fills the calendar with UNAPPROVED ideas and the owner's Approve is a
  button. A chat that could post would route around `approvalGate.ts`, which is asked twice on
  purpose.
- **A plain instruction to run a channel never opens the casting sheet.** `castingRead` runs on
  every turn here, and one video word inside a channel sentence used to hijack it — measured:
  "start a channel called Clip Test, talks blunt" opened a line-up of actors. `CHANNEL_WORK` in
  `casting.ts` holds that door shut, with the swap's own job ("change the background of this
  clip") still opening it.
- **A voice is never cloned from a note nobody marked.** `reference` means listen to it;
  `clone-source` is the owner saying it may be copied. `cloneReadiness` counts only the second
  kind and names what is missing — a clone built from a reference note would be a copy nobody
  agreed to.
- **The hub never claims it can clone a voice.** The work is the PC’s; the screen says so, and
  the brief says local and free with no paid service named. Showing a button that would fail is
  worse than showing the reason it cannot run yet.
- **A clone-source note whose length was never measured is NOT refused.** Refusing on a missing
  number would block a note that is actually two minutes long.
- **An edited variant is never overwritten by a regeneration.** It is the one rule that makes
  per-platform versions trustworthy; without it the owner stops believing what is on screen.
- **A variant whose account is unticked is KEPT, not deleted.** Losing hand-written words to a
  mis-tap is not recoverable; `strandedVariants` is how a screen says they are not going anywhere.
- **The preview, pre-flight and the sender all read one function.** `intended` / `effective` in
  variants.ts. Three ideas of the caption is three chances to post something nobody saw.
- **`composeCaption` lives in studio.ts beside `captionFor`.** They are the same composition, one
  cut and one not — apart, they drift, and preview.ts importing variants.ts for it was a cycle.
- **A clip is copied into the personas bucket, never pointed at.** Publishing reads
  `social-personas-media` and only that; a post pointing at a `video-director` key looks right on
  every screen and fails at the one moment that matters.
- **Sending the clip back is a press, not automatic.** A production usually renders several shots
  and only the owner knows which one is the post — auto-attaching the newest would quietly put a
  test render on a scheduled post.
- **The hand-off fetches the look book itself.** A brief that arrives with an empty cast is the
  failure this door exists to avoid, so `openInDirector` loads samples and assets when the screen
  did not pass them, and still opens Director Chat if that read fails.
- **A ref’s `thumb` is a signed URL that lasts an hour; its `key` is what survives.** Faces are
  good for the render being started now; a production reopened days later needs re-signing rather
  than silently losing them.
- **The approval gate is server-side and asked twice.** A UI-only gate is not a gate. If
  `runDue` ever stops calling `approvalRefusal`, an unapproved post goes out.
- **When the board blob cannot be read, the gate ALLOWS** (no service key, or a non-uuid uid in
  local dev) and logs it. Refusing everything there would stop posting for anyone whose board the
  server cannot see — a worse failure than falling back to the screens' own gate.
- **A channel with no `approvalMode` reads as `none`** — today's behaviour. Flipping existing
  channels to `required` would silently freeze posts that are already queued and dated.
- **A never-list hit never blocks a post.** `avoid` is prose, not a word list; blocking on it
  would stop posts over the word "no". It is a warning with the term quoted.
- **A batch plan never schedules anything.** Publishing is driven by Job rows (`queue.ts`), which
  only `pushSchedule` creates, so a planned draft carrying `scheduledAt` with no job cannot go out.
  `weekPlan.test.ts` holds the stage and the empty results; the absence of jobs is structural.
- **The preview must agree with what is actually sent.** `PLATFORM_SPECS.captionMax` IS
  `CAPTION_LIMIT`, and `composeCaption` composes exactly what `captionFor` delivers, minus the cut
  (which is how the overflow can be counted at all). A test asserts both for every platform.
- **A persona with no pillars still works** exactly as before — planning, posting and ideas all
  carry on; `pillars` and `series` are optional for every persona that existed before them.
- **The studio chat is the ONE harness, never a second loop** — `npm run check:chats` fails the
  build otherwise. It is `JarvisChatPane`/`JarvisChatDock` with the `content` lane in
  `src/lib/jarvis-chat/purposes.ts`. A lane changes what it reaches for FIRST and never what it
  can do: asking it to push to GitHub still works, after it says once that it is stepping out of
  the studio's lane.
- **Nothing in the chat can publish.** `jarvisTools.test.ts` fails if a tool here ever gains a
  posting verb. Approval is the owner's button.

- **The voice card is the one string every generation reads**
  (`src/lib/social-personas/profile.ts` `voiceCard`): the `NEVER:` line is never dropped and
  never truncated — when the card is over budget the examples go first. It is the guardrail the
  persona posts under unattended. Do not run `clip()` over the finished card either; it
  flattens whitespace and ran every label onto one line.
- **Asset roles ARE Video Director Chat's `RefRole`**, verbatim.
  `src/lib/social-personas/roleVocabulary.ts` has no runtime job: it exists so that adding a
  role to one side and not the other fails `tsc` there instead of silently producing look-book
  assets a production cannot read.
- **Samples and assets are scoped by user AND persona on every query.** These tables have RLS on
  with no policy and are read with the service role, so there is no row-level check behind the
  route — the scope IS the authorization, and an id alone is client-supplied.
- **The board controller is shared with Video Studio** (`src/components/social-personas/useBoard.ts`,
  Nov 30 2026): one board in memory, one account sync, one queue poll. A draft may carry `videoId`,
  `hubIdeaId` and `recipe` from Video Studio; keep them on every save.
- **The folder path `["Personas Studio", <persona name>]`** in `Accounts.tsx` is DATA, not the app's
  name. It is where every account sign-in is filed in Recall. The app was renamed; this string was not,
  and must not be.
- **The `social-personas:v1` key** keeps its old name for the same reason — renaming it strands every
  saved persona. It is exported from `src/lib/social-personas/key.ts` so the server can read it without
  pulling the browser Supabase client into a `server-only` module.
- **The import never approves anything.** `draftToRow` writes `approved_at: null` whatever stage the
  draft is in, so the approval gate starts closed.

_The flows a user would notice breaking. Sign-in, data rules, routes and keys are listed from the code below by themselves._

## Requested, not built yet

_Nothing waiting._

<!-- code:start -->
## From the code

_Rewritten by `npm run apps:records` from the source — do not edit by hand. `npm run check:records` fails when it is out of date._

### Where it lives

- Page `/apps/personas-studio` — owner's sign-in
- Page `/apps/social-personas` — owner's sign-in
- `src/app/api/social-personas/`
- `src/components/social-personas/`
- `src/lib/social-personas/`

### Sign-in & who can use it

- _No sign-in code of its own; the hub middleware decides access (see routes below)._

### Server routes

| Methods | Route | Who can call it |
|---|---|---|
| POST | `/api/social-personas/agent` | owner's sign-in |
| POST | `/api/social-personas/analyze` | owner's sign-in |
| POST | `/api/social-personas/attach` | owner's sign-in |
| POST | `/api/social-personas/brain` | owner's sign-in |
| POST | `/api/social-personas/chat` | owner's sign-in |
| POST | `/api/social-personas/disconnect` | owner's sign-in |
| POST | `/api/social-personas/ideas` | owner's sign-in |
| GET POST | `/api/social-personas/import` | owner's sign-in |
| POST | `/api/social-personas/inbox` | owner's sign-in |
| POST | `/api/social-personas/inbox/reply` | owner's sign-in |
| POST | `/api/social-personas/inbox/suggest` | owner's sign-in |
| POST PUT DELETE | `/api/social-personas/media` | owner's sign-in |
| GET | `/api/social-personas/oauth/[platform]/callback` | owner's sign-in |
| GET | `/api/social-personas/oauth/[platform]/start` | owner's sign-in |
| GET POST DELETE | `/api/social-personas/profile` | owner's sign-in |
| GET POST | `/api/social-personas/publish/tick` | per-account key (no session) |
| GET | `/api/social-personas/queue` | owner's sign-in |
| POST | `/api/social-personas/schedule` | owner's sign-in |
| GET POST DELETE | `/api/social-personas/setup` | owner's sign-in |
| GET | `/api/social-personas/status` | owner's sign-in |
| POST | `/api/social-personas/sync` | owner's sign-in |
| POST | `/api/social-personas/unschedule` | owner's sign-in |

### Data & database rules

- Table `app_state` (public.app_state) · RLS on — used in `src/lib/social-personas/server/tables.ts`
  - policy public.app_state · app_state_all — for all using (user_id = auth.uid()) with check (user_id = auth.uid())
- Table `persona_assets` (public.persona_assets) · RLS on — used in `src/lib/social-personas/server/tables.ts`
- Table `persona_draft_variants` (public.persona_draft_variants) · RLS on — used in `src/lib/social-personas/server/tables.ts`
- Table `persona_drafts` (public.persona_drafts) · RLS on — used in `src/lib/social-personas/server/tables.ts`
- Table `persona_posts` (public.persona_posts) · RLS on — used in `src/lib/social-personas/server/tables.ts`
- Table `persona_samples` (public.persona_samples) · RLS on — used in `src/lib/social-personas/server/tables.ts`
- Saved data `social-personas:v1` — `src/lib/social-personas/key.ts`
- Server docs (server_docs via readDoc/writeDoc) — `src/lib/social-personas/server/connectors.ts`, `src/lib/social-personas/server/importBlob.ts`, `src/lib/social-personas/server/platformKeys.ts` +2 more

### Keys & outside services

- `AI_MODEL` — `src/app/api/social-personas/agent/route.ts`, `src/lib/social-personas/server/ai.ts`
- `FACEBOOK_APP_ID` — `src/lib/social-personas/server/connectors.ts`
- `FACEBOOK_APP_SECRET` — `src/lib/social-personas/server/connectors.ts`
- `INSTAGRAM_APP_ID` — `src/lib/social-personas/server/connectors.ts`
- `INSTAGRAM_APP_SECRET` — `src/lib/social-personas/server/connectors.ts`
- `NEXT_PUBLIC_SUPABASE_URL` — `src/lib/social-personas/server/tables.ts`
- `PERSONAS_TICK_TOKEN` — `src/app/api/social-personas/publish/tick/route.ts`
- `SOCIAL_OAUTH_ORIGIN` — `src/lib/social-personas/server/http.ts`
- `SOCIAL_PERSONAS_DATA_DIR` — `src/lib/social-personas/server/connectors.ts`, `src/lib/social-personas/server/importBlob.ts` +3 more
- `SUPABASE_SERVICE_ROLE_KEY` — `src/lib/social-personas/server/tables.ts`
- `TIKTOK_CLIENT_KEY` — `src/lib/social-personas/server/connectors.ts`
- `TIKTOK_CLIENT_SECRET` — `src/lib/social-personas/server/connectors.ts`
- `VIDEO_DIRECTOR_MEDIA_DIR` — `src/app/api/social-personas/attach/route.ts`
- `YOUTUBE_CLIENT_ID` — `src/lib/social-personas/server/connectors.ts`
- `YOUTUBE_CLIENT_SECRET` — `src/lib/social-personas/server/connectors.ts`
- AI calls through `src/lib/ai/provider.ts` — `src/app/api/social-personas/agent/route.ts`, `src/lib/social-personas/server/ai.ts`

### Called on a schedule

- .github/workflows/personas-tick.yml calls /api/social-personas/publish/tick

### Tests

- `src/lib/social-personas/agent.test.ts`
- `src/lib/social-personas/approval.test.ts`
- `src/lib/social-personas/calendar.test.ts`
- `src/lib/social-personas/handoff.test.ts`
- `src/lib/social-personas/inbox.test.ts`
- `src/lib/social-personas/jarvisTools.test.ts`
- `src/lib/social-personas/learn.test.ts`
- `src/lib/social-personas/logic.test.ts`
- `src/lib/social-personas/pillars.test.ts`
- `src/lib/social-personas/preflight.test.ts`
- `src/lib/social-personas/preview.test.ts`
- `src/lib/social-personas/profile.test.ts`
- `src/lib/social-personas/queue.test.ts`
- `src/lib/social-personas/rows.test.ts`
- `src/lib/social-personas/studio.test.ts`
- `src/lib/social-personas/variants.test.ts`
- `src/lib/social-personas/voiceClone.test.ts`
- `src/lib/social-personas/weekPlan.test.ts`
<!-- code:end -->
