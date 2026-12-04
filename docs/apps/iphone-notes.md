# iPhone Notes

Route: `/apps/iphone-notes` · Category: AI · Live

Record reviewed: 2026-12-04

> **This file is the truth about this app.** Read it before changing the app and update it in the
> same commit. Everything above the "From the code" block is written by hand and kept; that block
> is rewritten from the code by `npm run apps:records`, and `npm run check:records` (part of
> `npm run verify`) fails when it is stale. Edit prompt: `npm run change-it -- iphone-notes "what to change"`.

## What it does

Two panes: your notes on the left, Jarvis on the right. An iPhone Shortcut sends the notes you wrote or changed lately, and Jarvis reads each one into what it would do: shopping onto the family **To-Buy** list, a to-do, a calendar event, a birthday, something to remember, a change to one of your existing apps filed under **that app's own task list**, a brand-new app idea for In Queue, a job for the chat agent, or just keep it in Folders. When a note could mean two quite different things, Jarvis **asks you what you meant** instead of guessing. Every proposal shows a confidence score that teaches itself — it follows what you actually approve, so a kind of guess you keep declining drops even when the AI is sure. Nothing runs until you tap Approve; edit it first, decline it, or tell Jarvis what the note really is. Your note itself is never changed, moved or deleted. Beside the list sits the real Jarvis agent — the same one with the browser, your PC, your files and the app builder — so you can tell it exactly what to do with the note you are reading ("only add the tent and the water filter", "file this under the music studio", "build it instead") instead of only taking or leaving its guess. Delete a note on your phone and it stops showing here too, with a line saying which ones went. Sort by most or least sure, drag the Confidence Rail to filter, search everything. Re-sending a note never makes a duplicate. Also a widget on the Jarvis Dashboard.

## Features

- **Your real iPhone notes, not a copy you keep up by hand.** A "Notes to Jarvis" Shortcut posts each recent note to `/api/iphone-notes/push` with a per-account key (session-exempt, shown once). Set up a Time-of-Day automation and it runs itself — the setup screen walks through it. There is no Notes API on iOS and no iCloud one, so the phone has to push; that is Apple's rule, not a shortcut taken here.
- **A setup walk-through that matches what the phone actually shows.** Find Notes is set with **Sort by · Order · Limit** — the newest 10 notes — and no filter at all, because "Last Modified Date" lives behind the phone's **Sort by** button, not behind Add Filter. The steps are numbered, each screen's settings are a small table, and the automation is split into the two screens iOS really shows.
- **Jarvis beside the notes, not behind them.** The pane on the right is the ONE Jarvis agent, borrowed rather than copied: what you type goes out through the same door Camera Autopilot uses and runs in Do mode with the browser, shell, files and App Builder tools, and its steps, its answer and any "needs your yes" come back in the pane without moving you off the note. Do / Ask / Browse under the box; the note's own words ride along unless you turn that off. On the app's own page, where no agent is mounted, it says so and files what you type in In Queue instead.
- **Notes you delete on your phone stop showing here.** The Shortcut can post the list of notes it still has; anything missing from that list is taken off this page and named in an amber line for a day. Nothing an approved item already did is undone. The guards are the point: an empty or one-name list removes nothing, a list that matches nothing here removes nothing, and only notes newer than the deepest match are judged — the phone sends its newest ten, not all of them.
- **A redesign that leaves room to talk.** Glass panels with a hairline top light, scores as rings, pill buttons, and the Confidence Rail folded into the toolbar instead of taking a band of its own. On a phone the Jarvis pane docks to the bottom of the screen and opens over the notes.
- **One note, several things.** Up to 6 proposals per note across eleven destinations, read on their own merits — a note can hold a date *and* a shopping list *and* an idea at once.
- **Shopping goes to To-Buy, as one card.** "Eggs, relish, water, crackers, tuna" — one line of commas or a column of lines — becomes a single card holding every thing, approved once, written to the family board's To-Buy list. Things already on that list are not added again.
- **A change to an app reaches that app's task list.** "Add dark mode to the music studio" is matched against the hub's own catalog and filed under `app:<slug>` in In Queue. A project it cannot recognise is never guessed at: the card says so and the change waits in the Inbox instead.
- **A new idea stays a new idea.** "Build an AI video prompt analyzer" is a `queue` item, kept separate from a change to something that already exists.
- **Jarvis asks rather than flips a coin.** A genuinely ambiguous note becomes a question with an answer box in place of the Approve button. Answering re-reads the note with your words — and counts as *asking well*, so the score does not learn to stop asking. A question can never be approved; there is nothing to run.
- **Nothing happens until you approve it.** The action runs first and only then is the yes recorded, so a to-do that failed to save never shows as done and never teaches Jarvis the guess was right.
- **A score that follows you, not the model.** Confidence is calibrated against what you actually approved for that kind of guess, so a kind you keep declining drops even when the AI is sure.
- **No duplicates.** A re-sent note updates in place (title and date too) rather than arriving twice; a shopping line already on To-Buy is skipped; In Queue refuses the same words in the same folder while the first is still open.
- **A failed Shortcut explains itself** — what arrived, in what shape, and the one field to fix, both on the phone and on the setup screen. Any field name holding the note is accepted; a reply the Shortcut echoes back is never saved as a note; a push that glues many notes into one is refused with the fix.

## Must keep working

_The flows a user would notice breaking. Sign-in, data rules, routes and keys are listed from the code below by themselves._

- **The Shortcut link must be the address a phone can reach.** It is built from `x-forwarded-host` / `x-forwarded-proto` first (`siteOrigin` in the route), because behind Vercel's proxy `req.url` is an internal address — a link to that gets copied onto someone's phone and silently never works. Step 1 shows the same origin as the page to open.
- **The push URL must not change.** `/api/iphone-notes/push` is inside the Shortcut already installed on the owner's phone. It is also the only session-exempt path here — exempted by exact match in middleware, never by prefix.
- **Re-sending a note must never duplicate it.** The automation re-sends the last days' notes on every run; `keyOf` (title + created) plus the body `fingerprint` is what keeps that to one note.
- **The owner's note is read-only.** Nothing deletes, rewrites or moves it — only proposes what to do with what it says.
- **Nothing runs without an Approve**, and a question is never approvable.
- **`listId: "buy"` is the To-Buy list** in `BUILT_IN_LISTS`. Shopping must not drift back to `"todo"`.
- **The setup steps must stay numbered.** Tailwind's preflight sets `list-style: none` on every `ol`, so `.ipn-steps` asks for `list-style: decimal` by name and must not be a flex column (Chrome drops `::marker` on flex items). The footer says "step 3", which only means something while the numbers show.
- **The link is pasted into a separate `URL` action, placed before `Get Contents of URL`** — both inside the Repeat (owner, 2026-12-03, from building it on his phone). Inside a Repeat, Get Contents of URL's own field is a variable slot, so "tap the blue URL and paste your link" leaves nowhere to paste. The `body` field's **Value** box takes the **Repeat Item** bubble, never typed text.
- **Find Notes is set by Sort by, not by a date filter** (owner, 2026-12-03). On the phone "Last Modified Date" is behind **Sort by**; telling someone to find it under Add Filter sends them hunting for something that isn't there.
- **The chat pane must never become a second agent.** It speaks through `askJarvis` and listens through `src/lib/new-jarvis/liveChat.ts`; the agent loop stays in `NewJarvis.tsx` because the tools run on the owner's PC through a bridge only that page holds. A second loop would mean a second set of gates and two agents racing for the same desk.
- **An empty roster must never reconcile.** A Shortcut action that fails returns one empty value; a roster under `MIN_ROSTER` names, or one that matches no note here, removes nothing (`reconcile` in the engine, with tests). Only notes above the deepest match are judged, because the phone sends its newest ten and everything older is simply out of view.
- **Removing a note never undoes what was approved.** The to-do, the event and the shopping line stay where they were written; only the note leaves this page.
- **The roster steps are optional.** A Shortcut set up before 2026-12-04 has no `names` field and must keep working exactly as it did — notes just never disappear on their own.
- **`splitList` must not eat a quantity.** A leading number is only stripped when `.` or `)` follows it, so "2% milk" keeps its 2 while "1. milk" loses its 1.

## Requested, not built yet

- **One tap to approve a whole note.** Each proposal is approved on its own today; a note holding five things is five taps.
- **A thread per note.** The chat is one running conversation; reopening a note does not pick up what you said about it last time.
- **The chat pane has no picture or file drop.** Camera Autopilot can hand the agent a photo; this pane can only hand it the note's words.
- **Show the target on the card for every action**, not just app changes — the Approve button names it, but the card body only does so for `edit` and `buy`.
- **Simple mode never asks.** `ask` is an AI-only read: with no key (or no OpenRouter credit) a note it cannot place becomes "Save to Folders — couldn't tell", which is the older, deliberately safe guess. A two-word note with no verb and no list is arguably worth a question even in simple mode.
- **A 200 with empty content reports itself badly.** When the provider answers OK but sends no content, the log says "Unexpected end of JSON input" rather than naming the real cause (seen on 2026-12-02 with the OpenRouter balance at zero, which returns 402 directly but 200-empty through a fallback). The owner's plain-English-errors rule would want the credit problem named.

<!-- code:start -->
## From the code

_Rewritten by `npm run apps:records` from the source — do not edit by hand. `npm run check:records` fails when it is out of date._

### Where it lives

- Page `/apps/iphone-notes` — owner's sign-in
- `src/app/api/iphone-notes/`
- `src/components/iphone-notes/`
- `src/lib/iphone-notes/`

### Sign-in & who can use it

- _No sign-in code of its own; the hub middleware decides access (see routes below)._

### Server routes

| Methods | Route | Who can call it |
|---|---|---|
| GET POST | `/api/iphone-notes` | owner's sign-in |
| GET POST | `/api/iphone-notes/push` | per-account key (no session) |

### Data & database rules

- Server docs (server_docs via readDoc/writeDoc) — `src/lib/iphone-notes/server/store.ts`

### Keys & outside services

- AI calls through `src/lib/ai/provider.ts` — `src/app/api/iphone-notes/route.ts`, `src/lib/iphone-notes/server/brain.ts`

### Tests

- `src/lib/iphone-notes/engine.test.ts`
<!-- code:end -->
