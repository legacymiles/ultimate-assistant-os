# iPhone Notes

Route: `/apps/iphone-notes` Â· Category: AI Â· Live

Record reviewed: 2026-12-29 — builds stop for you, and Ship it on the note puts them live.

> **This file is the truth about this app.** Read it before changing the app and update it in the
> same commit. Everything above the "From the code" block is written by hand and kept; that block
> is rewritten from the code by `npm run apps:records`, and `npm run check:records` (part of
> `npm run verify`) fails when it is stale. Edit prompt: `npm run change-it -- iphone-notes "what to change"`.

## What it does

Two panes: your notes on the left, Jarvis on the right. An iPhone Shortcut sends the notes you wrote or changed lately, and Jarvis reads each one into what it would do: shopping onto the family **To-Buy** list, a to-do, a calendar event, a birthday, something to remember, a change to one of your existing apps filed under **that app's own task list**, a brand-new app idea for In Queue, a job for the chat agent, or just keep it in Folders. When a note could mean two quite different things, Jarvis **asks you what you meant** instead of guessing. Every proposal shows a confidence score that teaches itself â€” it follows what you actually approve, so a kind of guess you keep declining drops even when the AI is sure. Nothing runs until you tap Approve; edit it first, decline it, or tell Jarvis what the note really is. A note that asks for WORK â€” an app change, a new idea, a job â€” opens a **draft studio** instead of a bare Approve: the request as it will actually be sent, two buttons that improve it (**Reword & clarify** keeps your meaning and adds nothing; **Prompt enhancer** turns it into a full brief), a list of **features Jarvis proposes for that request** which you put in or leave out one by one, and **Build it**, which starts a real Claude Code thread in a git worktree on your PC rather than filing a row nobody works. Your note itself is never changed, moved or deleted. Beside the list sits the real Jarvis agent â€” the same one with the browser, your PC, your files and the app builder â€” so you can tell it exactly what to do with the note you are reading ("only add the tent and the water filter", "file this under the music studio", "build it instead") instead of only taking or leaving its guess. Delete a note on your phone and it stops showing here too, with a line saying which ones went. Sort by most or least sure, drag the Confidence Rail to filter, search everything. Re-sending a note never makes a duplicate. Also a widget on the Jarvis Dashboard.

## Features

- **Your real iPhone notes, not a copy you keep up by hand.** A "Notes to Jarvis" Shortcut posts each recent note to `/api/iphone-notes/push` with a per-account key (session-exempt, shown once). Set up a Time-of-Day automation and it runs itself â€” the setup screen walks through it. There is no Notes API on iOS and no iCloud one, so the phone has to push; that is Apple's rule, not a shortcut taken here.
- **A setup walk-through that matches what the phone actually shows.** Find Notes is set with **Sort by Â· Order Â· Limit** â€” the newest 10 notes â€” and no filter at all, because "Last Modified Date" lives behind the phone's **Sort by** button, not behind Add Filter. The steps are numbered, each screen's settings are a small table, and the automation is split into the two screens iOS really shows.
- **Jarvis beside the notes, not behind them.** The pane on the right is the ONE Jarvis agent, borrowed rather than copied: what you type goes out through the same door Camera Autopilot uses and runs in Do mode with the browser, shell, files and App Builder tools, and its steps, its answer and any "needs your yes" come back in the pane without moving you off the note. Do / Ask / Browse under the box; the note's own words ride along unless you turn that off. On the app's own page, where no agent is mounted, it says so and files what you type in In Queue instead.
- **Notes you delete on your phone stop showing here.** The Shortcut can post the list of notes it still has; anything missing from that list is taken off this page and named in an amber line for a day. Nothing an approved item already did is undone. The guards are the point: an empty or one-name list removes nothing, a list that matches nothing here removes nothing, and only notes newer than the deepest match are judged â€” the phone sends its newest ten, not all of them.
- **A redesign that leaves room to talk.** Glass panels with a hairline top light, scores as rings, pill buttons, and the Confidence Rail folded into the toolbar instead of taking a band of its own. On a phone the Jarvis pane docks to the bottom of the screen and opens over the notes.
- **A half-written note becomes a request worth building.** Anything that sends work somewhere (`edit`, `queue`, `task`) carries a *draft*: the exact text the builder will be given, in a box you can type in. `Reword & clarify` tidies the same meaning into clear sentences and adds nothing; `Prompt enhancer` runs the one enhancer the rest of Jarvis uses (`/api/new-jarvis/enhance`) for a full brief with a goal and how it is judged; `Undo` steps back one version and your note's own words are always the floor. Both passes fall back to an offline version â€” the button is never dead with no key, a failed call or a slow one.
- **Features to accept or deny, for this request.** `Suggest features` proposes 5â€“8 things that belong in THIS change, knowing every other app in the catalog, each with how much it matters and roughly how long. Put one in, leave one out, add your own, ask for more. Accepted ones go into the brief as `<build_these>`; **declined ones go in as `<do_not_build>`**, because a model handed three good ideas will cheerfully add back the two you just turned down.
- **The build runs on the note, all the way to live.** Its panel (`BuiltPanel.tsx`) stays after you press Build it: what it is doing in one line, the last four steps, and a question if it stops to ask. It then waits for you with **Look at it first** (a preview running on your PC), **Ship it** and **Change something**. Ship it is the same step as Website Studio: the PC commits, merges and waits for the site. A build that stopped or was lost has **Build it again**.
- **Build it means build it.** Build it on an app change starts a builder on your PC in its own copy of the site, set to what is live before it is told anything, with the brief, your accepted features, the build checklist and the house look. It ends on a `READY:` line with nothing committed, and the PC checks it (typecheck, tests, the app in a browser) before you are asked. In Queue is the fallback only when the PC genuinely cannot do it, and the card says which of the three reasons it was.
- **One note, several things.** Up to 6 proposals per note across eleven destinations, read on their own merits â€” a note can hold a date *and* a shopping list *and* an idea at once.
- **Shopping goes to To-Buy, as one card.** "Eggs, relish, water, crackers, tuna" â€” one line of commas or a column of lines â€” becomes a single card holding every thing, approved once, written to the family board's To-Buy list. Things already on that list are not added again.
- **A change to an app reaches that app's task list.** "Add dark mode to the music studio" is matched against the hub's own catalog and filed under `app:<slug>` in In Queue. A project it cannot recognise is never guessed at: the card says so and the change waits in the Inbox instead.
- **A new idea stays a new idea.** "Build an AI video prompt analyzer" is a `queue` item, kept separate from a change to something that already exists.
- **Jarvis asks rather than flips a coin.** A genuinely ambiguous note becomes a question with an answer box in place of the Approve button. Answering re-reads the note with your words â€” and counts as *asking well*, so the score does not learn to stop asking. A question can never be approved; there is nothing to run.
- **Nothing happens until you approve it.** The action runs first and only then is the yes recorded, so a to-do that failed to save never shows as done and never teaches Jarvis the guess was right.
- **A score that follows you, not the model.** Confidence is calibrated against what you actually approved for that kind of guess, so a kind you keep declining drops even when the AI is sure.
- **No duplicates.** A re-sent note updates in place (title and date too) rather than arriving twice; a shopping line already on To-Buy is skipped; In Queue refuses the same words in the same folder while the first is still open.
- **Your note arrives whole, and copies whole.** A long note is kept word for word â€” no cap below what a note itself can hold â€” and both the note and the request carry a character count plus a **Copy all** button that puts the entire text on the clipboard, open or collapsed. When a note is one request, the note's own words start the draft rather than the model's echo of them.
- **A failed Shortcut explains itself** â€” what arrived, in what shape, and the one field to fix, both on the phone and on the setup screen. Any field name holding the note is accepted; a reply the Shortcut echoes back is never saved as a note; a push that glues many notes into one is refused with the fix.
- **The same chat bar as every other app.** The composer is the hub's one shared `ChatComposer` (`src/components/chat-shell/ChatComposer.tsx`): the box grows as you type and only then scrolls, Enter sends and Shift+Enter makes a new line, and everything this chat adds — Do / Ask / Browse, "send the note too" and Stop — sits inside that one bar rather than replacing it. What the chat can reach, and the lane it runs in, are unchanged.

## Must keep working

_The flows a user would notice breaking. Sign-in, data rules, routes and keys are listed from the code below by themselves._

- **The Shortcut link must be the address a phone can reach.** It is built from `x-forwarded-host` / `x-forwarded-proto` first (`siteOrigin` in the route), because behind Vercel's proxy `req.url` is an internal address â€” a link to that gets copied onto someone's phone and silently never works. Step 1 shows the same origin as the page to open.
- **The push URL must not change.** `/api/iphone-notes/push` is inside the Shortcut already installed on the owner's phone. It is also the only session-exempt path here â€” exempted by exact match in middleware, never by prefix.
- **Re-sending a note must never duplicate it.** The automation re-sends the last days' notes on every run; `keyOf` (title + created) plus the body `fingerprint` is what keeps that to one note.
- **The owner's note is read-only.** Nothing deletes, rewrites or moves it â€” only proposes what to do with what it says.
- **Nothing runs without an Approve**, and a question is never approvable.
- **`listId: "buy"` is the To-Buy list** in `BUILT_IN_LISTS`. Shopping must not drift back to `"todo"`.
- **The setup steps must stay numbered.** Tailwind's preflight sets `list-style: none` on every `ol`, so `.ipn-steps` asks for `list-style: decimal` by name and must not be a flex column (Chrome drops `::marker` on flex items). The footer says "step 3", which only means something while the numbers show.
- **The link is pasted into a separate `URL` action, placed before `Get Contents of URL`** â€” both inside the Repeat (owner, 2026-12-03, from building it on his phone). Inside a Repeat, Get Contents of URL's own field is a variable slot, so "tap the blue URL and paste your link" leaves nowhere to paste. The `body` field's **Value** box takes the **Repeat Item** bubble, never typed text.
- **Find Notes is set by Sort by, not by a date filter** (owner, 2026-12-03). On the phone "Last Modified Date" is behind **Sort by**; telling someone to find it under Add Filter sends them hunting for something that isn't there.
- **The chat pane must never become a second agent.** It speaks through `askJarvis` and listens through `src/lib/new-jarvis/liveChat.ts`; the agent loop stays in `NewJarvis.tsx` because the tools run on the owner's PC through a bridge only that page holds. A second loop would mean a second set of gates and two agents racing for the same desk.
- **A build must never start from the wrong base.** `startNoteBuild` resets the fresh worktree onto `origin/main` (`standOnMain` in `src/lib/new-jarvis/harness/worktreeBase.ts`, shared with Client Review) BEFORE the agent is told anything. The PC's checkout sits on a long-running branch; a worktree cut from it produces a branch that can never reach main, which is the bug that made client edits run and change nothing.
- **In Queue must never be passed off as a build.** `buildFromNote` falls back to a queue row only on `CannotBuildHere` (PC off, not paired, browser blocking it, no checkout) and the card names which; any other failure is thrown, so a real bug is not hidden behind a tidy message.
- **The owner's own words survive every pass.** `draft.original` is never overwritten, `briefText` always carries it in `<where_this_came_from>`, and Undo falls back to it.
- **Asking for features twice must not undo decisions.** `addFeatures` matches on the normalised title, so what you put in stays in and what you left out is never offered back as new.
- **A pass must stay bounded.** `PASS_TIMEOUT_MS` is 20s â€” measured at 50s on the owner's own machine before it was capped, which is a button that looks broken. The offline list is instant and good.
- **Feature toggles must not lock the list.** Each row is pending on its own (`pending` in `DraftStudio.tsx`); locking all fourteen buttons for every round trip made seven decisions feel like wading.
- **`ipn-rail` belongs to the Confidence Rail.** The draft's button row is `ipn-draft-rail`; reusing the name inherited absolute positioning and stacked the buttons on top of the text below them.
- **A finished build must stop polling, and must write its links once.** `isOver` ends it on `ended`/`lost` in `useBuild.ts`, which posts the links exactly once; saved links mean the PC is never asked again.
- **A build that stopped without `READY:` must not claim it is live.** `readProgress` shows the builder's own reason.
- **The builder never commits.** Its sandbox cannot write `.git`; a brief that asked it to failed at the last step of every build. Only Ship it publishes.
- **A note with a build that is not live stays in Waiting** (`buildOpen`, for three days). Build it records the yes, so without this the note moved to Decided and took Ship it with it.
- **Every busy label must reset.** `alive` is set true in the effect BODY, not only cleared in its cleanup: React's dev double-invoke runs mount â†’ cleanup â†’ mount, and a ref only cleared in cleanup leaves every button stuck on "Changingâ€¦" while the work behind it has already finished.
- **Nothing may cap the owner's words below `MAX_BODY`.** A note reached the owner with everything past character 2,000 gone, mid-word, and three ceilings had stacked up to do it: `parseItems` sliced a proposal's text at 2,000, `userPrompt` showed the model only 6,000 characters of the note, and the read was allowed a flat 900 tokens â€” too few to echo a long request, so the JSON came back unterminated, `JSON.parse` threw, and the note dropped silently to simple mode, which then hit the slice. Any budget that must hold the request back is sized from it (`readBudget` in the engine, `passBudget` in `server/draft.ts`), never flat. `MAX_DRAFT` matches `MAX_BODY` for the same reason.
- **`briefText` carries the note whole, with its line breaks.** It used to flatten the owner's words with `\s+` and cut them at 400 characters â€” in the one block whose whole job is to be the net under a lost line. A note is a list of asks and its tail matters as much as its first line.
- **Copy must never copy the preview.** The note body sits inside the open/close toggle, so dragging to select it fights the button; `Copy all` and `Copy note` write the full string, and fall back to a selectable prompt rather than claiming a copy that did not happen.
- **An empty roster must never reconcile.** A Shortcut action that fails returns one empty value; a roster under `MIN_ROSTER` names, or one that matches no note here, removes nothing (`reconcile` in the engine, with tests). Only notes above the deepest match are judged, because the phone sends its newest ten and everything older is simply out of view.
- **Removing a note never undoes what was approved.** The to-do, the event and the shopping line stay where they were written; only the note leaves this page.
- **The roster steps are optional.** A Shortcut set up before 2026-12-04 has no `names` field and must keep working exactly as it did â€” notes just never disappear on their own.
- **`splitList` must not eat a quantity.** A leading number is only stripped when `.` or `)` follows it, so "2% milk" keeps its 2 while "1. milk" loses its 1.

## Requested, not built yet

- **The live steps are the last four, not a log.** Enough to see it moving; `Watch it work` is still where the full thread lives.
- **The draft studio has no chat of its own.** The pane beside the notes can talk about the note, but telling it "drop the paywall bit from the draft" does not edit the draft â€” you edit the box by hand.
- **One tap to approve a whole note.** Each proposal is approved on its own today; a note holding five things is five taps.
- **A thread per note.** The chat is one running conversation; reopening a note does not pick up what you said about it last time.
- **The chat pane has no picture or file drop.** Camera Autopilot can hand the agent a photo; this pane can only hand it the note's words.
- **Show the target on the card for every action**, not just app changes â€” the Approve button names it, but the card body only does so for `edit` and `buy`.
- **Simple mode never asks.** `ask` is an AI-only read: with no key (or no OpenRouter credit) a note it cannot place becomes "Save to Folders â€” couldn't tell", which is the older, deliberately safe guess. A two-word note with no verb and no list is arguably worth a question even in simple mode.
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

- AI calls through `src/lib/ai/provider.ts` — `src/app/api/iphone-notes/route.ts`, `src/lib/iphone-notes/server/brain.ts`, `src/lib/iphone-notes/server/draft.ts`

### Tests

- `src/lib/iphone-notes/build.test.ts`
- `src/lib/iphone-notes/copy.test.ts`
- `src/lib/iphone-notes/draft.test.ts`
- `src/lib/iphone-notes/engine.test.ts`
- `src/lib/iphone-notes/progress.test.ts`
<!-- code:end -->
