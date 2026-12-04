# Jarvis Tutorials

Route: `/apps/tutorial-studio` · Category: Apps · Live

Record reviewed: 2026-12-04

> **This file is the truth about this app.** Read it before changing the app and update it in the
> same commit. Everything above the "From the code" block is written by hand and kept; that block
> is rewritten from the code by `npm run apps:records`, and `npm run check:records` (part of
> `npm run verify`) fails when it is stale. Edit prompt: `npm run change-it -- tutorial-studio "what to change"`.

## What it does

Interactive, step-by-step tutorials for every app in the hub, made in one place instead of forty-eight help pages. Pick an app and its live screen is read first: every button a step may point at comes from the page as it really is, which is what stops the thing that makes a walk-through worse than none at all — confidently naming a button that was moved or renamed, so the reader decides the app is broken. Jarvis then writes the first draft and is handed that same closed list, allowed to choose from it and nothing else; a target it invents anyway is dropped and counted on the screen. With no AI key the draft comes from the app's own record instead and says so, and everything after that works identically. You preview it on the real app while it is still a draft, in a new tab, and fix the words. Nothing reaches anyone until you press Approve — only then does a "Show me how" pill appear on that app, and only then will Jarvis launch it when someone asks how something works. A step can belong to the phone, the laptop or both. If a button has gone by the time someone runs the tour, the step is left out and named in plain English at the end rather than highlighting empty space, and the health check opens each tutorial's own page to tell you which steps would do that before a reader finds out. It remembers where you got to, on every device.

## Features

- **A Jarvis App plugin, called Jarvis Tutorials** (owner, 2026-12-04). It is in `PLUGIN_SLUGS` in `src/lib/studio/plugins.ts`, so it is a card on Jarvis > App plugins rather than a tile on the hub grid. Only the name on screen changed: the slug, the route `/apps/tutorial-studio`, the per-account document `.tutorial-studio.<uid>.json` and every tutorial already saved keep the old one, the same way Tap Safe and Music Video Studio do.

- **One engine, every app.** A tutorial names an app slug from `src/lib/catalog.ts`, and the tour itself runs from a single mount in the root layout (`TutorialRunner`). Adding a walk-through to any of the 49 apps is writing one here — not editing that app. There is no second help page anywhere.
- **Every step points at something that is really there.** Before a draft is written, the app's own page is opened out of sight in a same-origin iframe and its buttons are read straight out of its DOM (`usePageReader` → `scanHooks`). Hidden elements do not count: a button inside a closed menu matches its selector perfectly and highlights a rectangle nobody can see, which is the same failure as pointing at nothing, only harder to find.
- **The model may not invent a selector.** Jarvis is handed that closed list, each entry with the words printed on it, and told to copy a target exactly or leave it empty. `parseDraft` keeps a target only if it is in the list; anything else is dropped, the step is kept as a note about the screen, and the count is said on the page ("1 step asked for a button that is not on the page"). Asked for CSS, a model writes `.settings-button` — it looks right, passes a read-through, and highlights nothing.
- **It works with no AI key.** With no key, a 402, or an answer that will not parse, the draft comes from the app's own record (`src/lib/timeline/app-records.json`) and the same list of real buttons, matched to the feature bullet that explains each one. It is not a placeholder: its targets are real, so previewing works and the owner is editing words rather than hunting selectors. The screen says which it got and why, in the reason `describeFailure` gives.
- **Most apps have nothing to point at, so a step can point at the words on a button.** Measured across this hub: nearly every app writes `<button>Send</button>` with no id, no aria-label and no test handle, so a picker offering only CSS selectors would be empty on 47 of the 49. `text=Send` is a target of this app's own, resolved in `client.ts` rather than by `querySelector`, with a counter (`text=Copy#2`) when several controls say the same thing. It degrades the right way: if the words change, the step is skipped with its note, which is correct — a step that says "press Send" is stale anyway once the button says Share. A `data-tutorial` hook is still sturdier, and the picker offers hooks first.
- **The target picker speaks English.** A step points at "Approve", not `[data-tutorial="approve"]`. The dropdown is the buttons read off the live screen, grouped by how sturdy they are. Typing a selector by hand is still allowed under "Something else", and it is marked against the last read, so a typo shows up in the studio instead of in front of a reader.
- **Nothing publishes without Approve.** `publishedFor` returns approved tutorials only, and only `approve` sets that — on the server, so no screen can route around it. A document claiming to be approved with no approval time is read back as a draft. Editing an approved tutorial puts it back to a draft, because otherwise "approve" would mean nothing after the first press.
- **Preview it on the real app while it is still a draft.** The one way a draft reaches a real page is `?tutorial=<id>&tutorialPreview=1`, from this screen's own Preview button, carrying that single tutorial by id. The pill never lists a draft and Jarvis never launches one.
- **A missing button is said in plain English, not highlighted anyway.** A step whose targets are not on the screen is left out of the tour, recorded as skipped, and named at the end: "Skipped 'Press Add Filter' — it is not on this screen right now, so it may have been moved or renamed. Nothing is wrong with the rest of the tutorial." A step belonging to another page says which page.
- **A health check that finds dead steps before a reader does.** It opens the tutorial's own app page, probes every target, and reports each step as real, shaky, a picture, about the screen, or missing — with the count kept on the tutorial. "Shaky" is a target that works today and will not survive a restyle: a generated class name, an `nth-child` chain, a bare tag, a long chain of parents. A hand-written `.my_button` is not nagged about; a studio that cries wolf gets ignored.
- **Phone and laptop steps can differ.** A step is marked for both, the phone or the laptop, and `stepsFor` gives each device its own tour. A tutorial with nothing for this device is not offered at all rather than opening empty, and the studio warns when every step is marked for one screen.
- **It picks up where you left off.** Progress is per account, so a tour started on the phone carries on at the laptop. The furthest step reached never walks backwards — re-reading step 2 of something you finished must not look like you got stuck on step 2 — and a finished tutorial starts from the beginning again.
- **Ask Jarvis and the tutorial starts.** The `tutorial_show` chat tool scores the question against approved tutorials by keyword (`src/lib/tutorial-studio/launch.ts`, no model needed, so it works with no key). Over the floor it runs: on this screen if the app is already open, in a new tab if not. Under it, nothing happens and Jarvis answers in words instead.
- **A pill, and only where there is something to show.** "Show me how" appears on an app only once a tutorial for it is approved. The fetch behind it waits 1.2 s for the app's own first paint and is cached for the tab, and driver.js is downloaded only when a tour actually starts.
- **Pictures on the steps that need one.** Some steps are about something a website cannot highlight — a setting on an iPhone. Those carry a picture, built into the popover by hand rather than interpolated: only a path on this site or an `https` URL becomes an image.
- **A tutorial that ships with the app.** iPhone Notes has one in `src/lib/tutorial-studio/starters.ts` — eleven steps, two of them device-specific, every target a `data-tutorial` hook written into that app in the same commit. It is the proof the engine works end to end, and the worked example of what a good step reads like. It arrives as a draft like everything else.

## Must keep working

_The flows a user would notice breaking. Sign-in, data rules, routes and keys are listed from the code below by themselves._

- **The slug stays `tutorial-studio`.** The rename on 2026-12-04 was the display name only. The slug names the route people have links to, the server document each account's tutorials live in, and the `app:` folder in In Queue. Changing it would orphan every saved tutorial.
- **Only `approve` publishes, and it is checked on the server.** `publishedFor` (approved only), `normalizeDoc` (approved needs an `approvedAt`), and `updateTutorial` (an edit un-approves) are the gate. The `?for=` and `?ask=` routes must never return a draft; `?preview=<id>` is the single exception and returns one tutorial, by id, that is not approved.
- **A step must never highlight nothing.** `resolveStep` tries each target in order and returns `missing` with a sentence when none of them are on the page; the runner leaves those steps out. Visibility is part of it (`probeIn`, `scanHooks`) — matching a selector is not enough.
- **The model's targets stay bounded by the live page.** If `parseDraft` ever stops filtering against `facts.hooks`, drafts go back to pointing at invented selectors, which is the failure this whole app exists to stop.
- **It must work with no AI key.** `draftTutorial` never throws and never returns nothing: no key, a failed call and unreadable JSON all end in the offline draft with the reason shown. Nothing here may 500 because a key is missing.
- **The runner must stay invisible on an app with no approved tutorial.** It is mounted in the root layout for all 49 apps; anything it renders unasked is clutter on every one of them.
- **Reading an app's page needs the same origin and the owner's own session.** The iframe reads another app's DOM directly, which only works because it is the hub reading itself in the signed-in tab. An app behind the password gate shows the gate, and the studio says so rather than reporting zero buttons as fact.
- **A text target is matched in DOM order.** `text=Copy#2` is the second control on the page saying Copy, so if the two swap places in the markup the step follows the markup, not the screen. That is the trade for working on an app with no hooks; a hook is the fix where it matters.
- **`data-tutorial` hooks in other apps are load-bearing.** The seven in `src/components/iphone-notes/IphoneNotesApp.tsx` (`summary`, `setup`, `refresh`, `rail`, `tabs`, `search`, `paste`) are the starter tutorial's targets. Renaming one breaks that tutorial; the health check is how that gets noticed.
- **Lists that show numbers or bullets must ask for them by name.** Tailwind's preflight sets `list-style: none` on every list in this app, and `display: flex` on a list drops `::marker` in Chrome. `.ts-how` and the popover's `.ts-skips` both set their own `list-style`. This bit the iPhone Notes walk-through the day before this app was written.
- **Progress is a convenience and must never interrupt a tour.** Every progress POST from the runner swallows its own failure.

## Requested, not built yet

- **A checklist of what is left to learn** — a small list of an app's tutorials, ticking off as each is finished. driver.js ships a `checklist` module (`driver.js/dist/checklist`) that would do it. Held back by the owner on 2026-12-03.
- **See who finished what** — which tutorials get completed and which are abandoned halfway, as a signal for which screen is confusing. Held back on 2026-12-03. This is the one feature that would want a real SQL table rather than a document per account, since it asks a question across people.

<!-- code:start -->
## From the code

_Rewritten by `npm run apps:records` from the source — do not edit by hand. `npm run check:records` fails when it is out of date._

### Where it lives

- Page `/apps/tutorial-studio` — owner's sign-in
- `src/app/api/tutorial-studio/`
- `src/components/tutorial-studio/`
- `src/lib/tutorial-studio/`

### Sign-in & who can use it

- _No sign-in code of its own; the hub middleware decides access (see routes below)._

### Server routes

| Methods | Route | Who can call it |
|---|---|---|
| GET POST | `/api/tutorial-studio` | owner's sign-in |

### Data & database rules

- Server docs (server_docs via readDoc/writeDoc) — `src/lib/tutorial-studio/server/store.ts`

### Keys & outside services

- AI calls through `src/lib/ai/provider.ts` — `src/app/api/tutorial-studio/route.ts`, `src/lib/tutorial-studio/server/brain.ts`

### Tests

- `src/lib/tutorial-studio/client.test.ts`
- `src/lib/tutorial-studio/draft.test.ts`
- `src/lib/tutorial-studio/engine.test.ts`
- `src/lib/tutorial-studio/server/store.test.ts`
<!-- code:end -->
