# Client Review

Route: `/apps/client-review` · Category: AI · Live

Record reviewed: 2026-12-30 — seeded from the edit log on 2026-11-13

> **This file is the truth about this app.** Read it before changing the app and update it in the
> same commit. Everything above the "From the code" block is written by hand and kept; that block
> is rewritten from the code by `npm run apps:records`, and `npm run check:records` (part of
> `npm run verify`) fails when it is stale. Edit prompt: `npm run change-it -- client-review "what to change"`.

## What it does

Send each website client a private link: their site fills the screen with a draggable Chat Intake on top, where they type as many edit requests as they like, point at the exact spot they mean, and press Send to Jarvis. The batch lands with you to approve, reword or reject; Improve with AI turns it into a build brief (Claude first, an uncensored model when a site's content is off-limits for Claude). Approving opens the next version in the Projects Timeline, and posting its URL notifies the client by push.

## Features

- **One chat look, First Light (Dec 30 2026)** — the owner: *"lock in First Light and build it in every app"*. The box for talking to a running build is the shared one.
_Seeded from this app's edit log. Rewrite it into plain features the next time the app is edited, then set Record reviewed._

- **A client project knows what it was asked for (Dec 9 2026)** — a project now carries
  `projectBrief` (the ORIGINAL prompt, written once and only appended to; what the site is for;
  where its code and addresses are) and `references` (the pictures and clips the owner handed over,
  bytes in the private `client-refs` bucket). Both are OWNER-ONLY — `portalView` is a whitelist and
  copies neither. They are written by whichever door started the build (Jarvis chat, Website
  Studio, or Claude Code through the connector's `client_project` tool) and read on the client's
  folder in Website Studio. See `docs/apps/website-studio.md` and `src/lib/client-projects/`.
- **`fromBuilder` fills an unshipped version instead of adding one behind it (Dec 9 2026)** — a
  client project is now opened when a build STARTS, so its v1 is already `building` with no
  address. A build that lands on it fills that version; only a version that actually shipped causes
  the next one to be added.

- **The brief menu carries every Claude on both routes (Nov 25 2026)** — Haiku 5.5 and Fable 5.2
  joined Opus 5.5 / Opus 5 / Sonnet 5.5 / Sonnet 5 in both groups of the brief's model menu
  (`src/lib/client-review/models.ts`): "Your Claude plan · on this PC" and "OpenRouter · your key".
  The cloud→plan translation used by builds knows the two new ids as well, so picking Haiku 5.5 on
  the API still builds on Claude Code with `claude-haiku-5-5` instead of falling back to the default.
- **Send clients their site, collect edit requests, ship v2** — /review/<code>: private client link (no account). Site fills the screen (desktop/phone preview), with a draggable, resizable Chat Intake that shrinks to an orb (bottom sheet on phones). Clients add m…
- **Plans now say how you'll know each feature works** — Planning was the weak link: a feature was a title, what it does and why, and nothing in it said how anyone would know it works. So every board card got the same generic acceptance criteria, the build…
- **"Take it live anyway" works when nothing checked it** — Marking the verify report accepted was the whole of that button, and it does nothing in the state it is most likely to be pressed in: when the gate never ran there is no report to accept, so the pres…
- **Ship takes a move live on one press, if the checks pass** — One press now means the press and nothing else. The panel records the pull request the moment Claude says `PR:`, and then, if the PC's own gate passed, lands it with `shipThread` — main merged in, br…
- **One press moves an app in, and the press is followed** — Moving BuildFlip 2 into the hub took a press and then an hour by hand. Four separate things made that happen, and each is fixed here rather than worked around:
- **A move needs a site in the repo, and lands on App plugins**
- **A build stops for you, then Ship it puts it live** — Send & build ends with nothing committed and a card in the chat: Look at it first (a preview running on your PC) and Ship it. The PC helper commits, merges and waits for the site; the builder cannot. The console's Ship it and the dashboard's Ship list use the same step.
- **Connect to this PC connects, and Move it into the hub starts**
- **Built only after your PC has checked it, with the failing checks on screen**
- **Ship hands a site over in two presses, and the picker is one A-Z list** — Ship was a screen of controls that shipped nothing. Everything that only configures a project - the repo and Vercel fields, the brief model, the timeline link, New link, Release, Archive, Delete - is…
- **The live line shows the newest thing, once**
- **One live line while the coding harness works**
- **Keep going when the tab closes, the bridge restarts, or a limit hits** — A build was a harness thread in the bridge and a row on the server, but nothing on the PC remembered it. Closing the tab left the thread running invisibly; a bridge restart (an update, a wake, a rein…
- **The building stage tells the truth when a build stops**
- **Watch it build opens the app's own building stage**
- **Capture only the version on screen**

## Must keep working

_The flows a user would notice breaking. Sign-in, data rules, routes and keys are listed from the code below by themselves._

- A build that says it is ready always shows Ship it to the owner, and never to a client. Nothing is committed before that press.
- A client never sees `projectBrief` or `references`. `portalView` stays a whitelist.
- A project with no `sentAt` is still owner-only, including every project opened automatically when
  a build is recognised as a client's.

## Requested, not built yet

_Nothing waiting._

<!-- code:start -->
## From the code

_Rewritten by `npm run apps:records` from the source — do not edit by hand. `npm run check:records` fails when it is out of date._

### Where it lives

- Page `/apps/client-review` — public
- `src/app/api/client-review/`
- `src/components/client-review/`
- `src/lib/client-review/`

### Sign-in & who can use it

- Google sign-in — one tap + button (src/lib/auth/google.ts) — `src/components/client-review/SignInGate.tsx`
- Needs a signed-in user (requireUser / auth.getUser) — `src/lib/client-review/viewer.ts`
- Owner-only check (requireOwner / isOwner) — `src/lib/client-review/viewer.ts`

### Server routes

| Methods | Route | Who can call it |
|---|---|---|
| GET POST | `/api/client-review/admin` | owner's sign-in |
| GET POST | `/api/client-review/portal/[token]` | public |
| GET | `/api/client-review/portal/building` | public |
| GET | `/api/client-review/portal/me` | public |
| GET | `/api/client-review/portal/mine` | public |

### Data & database rules

- Server docs (server_docs via readDoc/writeDoc) — `src/lib/client-review/push.ts`, `src/lib/client-review/store.ts`

### Keys & outside services

- `CLIENT_REVIEW_STANDARD_MODELS` — `src/app/api/client-review/admin/route.ts`, `src/lib/client-review/brief.ts`
- `CLIENT_REVIEW_UNCENSORED_MODELS` — `src/app/api/client-review/admin/route.ts`, `src/lib/client-review/brief.ts`
- `CLIENT_REVIEW_VAPID_PRIVATE_KEY` — `src/lib/client-review/push.ts`
- `CLIENT_REVIEW_VAPID_PUBLIC_KEY` — `src/lib/client-review/push.ts`
- `CLIENT_REVIEW_VAPID_SUBJECT` — `src/lib/client-review/push.ts`
- `GITHUB_TOKEN` — `src/lib/client-review/github.ts`
- `HUB_OWNER_EMAILS` — `src/lib/client-review/viewer.ts`
- `JARVIS_GITHUB_TOKEN` — `src/lib/client-review/github.ts`
- AI calls through `src/lib/ai/provider.ts` — `src/app/api/client-review/admin/route.ts`, `src/lib/client-review/brief.ts`

### Tests

- `src/lib/client-review/apps.test.ts`
- `src/lib/client-review/autoBuild.test.ts`
- `src/lib/client-review/build.test.ts`
- `src/lib/client-review/building.test.ts`
- `src/lib/client-review/contentCheck.test.ts`
- `src/lib/client-review/fromBuilder.test.ts`
- `src/lib/client-review/handover.test.ts`
- `src/lib/client-review/handoverPc.test.ts`
- `src/lib/client-review/list.test.ts`
- `src/lib/client-review/liveBuild.test.ts`
- `src/lib/client-review/logic.test.ts`
- `src/lib/client-review/look.test.ts`
- `src/lib/client-review/mockups.test.ts`
- `src/lib/client-review/models.test.ts`
- `src/lib/client-review/pushMain.test.ts`
- `src/lib/client-review/ship.test.ts`
- `src/lib/client-review/undoOnPc.test.ts`
<!-- code:end -->
