# Onboarding

Route: `/apps/onboarding` · Category: Apps · Live

Record reviewed: 2026-12-11

> **This file is the truth about this app.** Read it before changing the app and update it in the
> same commit. Everything above the "From the code" block is written by hand and kept; that block
> is rewritten from the code by `npm run apps:records`, and `npm run check:records` (part of
> `npm run verify`) fails when it is stale. Edit prompt: `npm run change-it -- onboarding "what to change"`.

## What it does

The chat whose whole job is getting the owner's record right, and keeping it right. Not a one-time
setup form — a page to come back to whenever something changes. Say anything about yourself in your
own words and it asks the follow-up question instead of moving on. Every piece of information it
picks up appears beside the conversation on its own card, naming the exact profile **and** the exact
folder it would be written to, with a beam drawn from the words that produced it. One answer can
land in several places at once, and the owner ticks which. Nothing is written until Save; then an
Undo bar puts those exact entries back.

Why it exists: the owner's record had been wrong for weeks — it called them "Osh", which was a typo
an early session wrote down as fact and every later session repeated. Nothing recorded where that
value came from, so nothing could tell it was a guess. This app's answer is that every field it
writes carries the date and the conversation as its source, and that the owner sees the destination
before the write rather than after.

## Features

- **Picks up where you left off.** The transcript, which of the 13 areas are covered and which were
  declined all live in the interview store (`src/lib/interview/store.ts`), so it opens on the next
  useful question rather than question one.
- **Shows every destination before saving.** Each fact sits on a card listing every home it could go
  to, each one naming the app it lives in — "Your record › Me › Basics", "Profiles › Honey Suite
  Studios", "Folders › Business". This is the feature the app was asked for.
- **One fact, several homes.** A business address belongs to the business profile *and* the Business
  folder. The card offers both; a card with three homes ticked expands into three ordinary
  CapturedFacts at save time and goes through the one shared write path.
- **Asks the second question.** The topic table carries probes per area, so "I run a studio" is
  followed by what it is called and where it is registered, not by the next topic.
- **Nothing saves without your tick.** The model proposes; `writeFacts` runs only from the Save
  button.
- **Source and date on every field.** Written as `source: "you"` with `via: "Onboarding, <date>"`.
- **Correct something already wrong.** `isCorrection` reads "that's wrong", "actually it's Joshua",
  "my name is not Osh" and tells the model to propose a replacement for the existing field rather
  than a new fact beside it.
- **Credentials refused out loud.** `checkSecret` drops the secret, keeps the useful half, and says
  which happened. A password is never sent to a model and never written to the record.
- **Undo the last save.** Replays that save's write marks, and names anything with no inverse.
- **Never asks twice.** A skipped or not-applicable area is settled locally, before a model sees it.
- **A beam from the words to the destination** (`@magicui/animated-beam`) and **destination cards
  that stack in as they are found** (`@magicui/animated-list`).
- **Talk instead of type.** Reuses `useDictation`, the same mic as Studio and Camera Autopilot.

## Must keep working

- **It is the ONE harness, not a second chat.** Words go out through the single door
  (`src/lib/jarvis-brain` → `askBrain`) with the `onboarding` lane registered in
  `src/lib/jarvis-chat/purposes.ts`. `npm run check:chats` fails the build if a second chat loop
  appears here. The plan rung is Claude on the owner's PC and the cloud rung is
  `/api/jarvis/interview`, so the app works with the PC off — checklist rule A.
- **Both rungs come back the same way.** `parseReply` reads the interview shape out of JSON, out of
  a ```json fence, or treats plain words as the question. A model that ignores the format and asks a
  good question must still put that question on screen; facts are dropped rather than guessed at,
  because a fact invented by a parser is exactly what must never be written.
- **The two rungs hand back facts in DIFFERENT shapes, and `adoptFacts` is what knows that.**
  `/api/jarvis/interview` has already run `coerceFacts`, so its facts arrive coerced, with a
  `target`. The PC rung answers in raw JSON, with `surface`/`path`/`valueKind` and no `target` at
  all. Running the raw coercer on an already-coerced fact silently DROPS it, because it reads
  `o.surface`, which by then lives at `o.target.surface`. That bug shipped in the first build of
  this app: the conversation looked perfect, nothing threw, nothing logged, and the destination
  panel simply never filled. If this layer is ever collapsed back into one call, test it against
  BOTH shapes — `src/lib/onboarding/adopt.test.ts` does.
- **`adoptFacts` stays the trust boundary, on both paths.** Whatever a model returns, only a
  well-formed fact with a real target and no credential in it survives into a card. The secret
  check runs on the already-coerced path too: the route guards its own output, but a boundary that
  only guards one of two doors is not one.
- **The pure half of capture stays free of the AI provider.** `src/lib/capture/facts.ts` holds
  `coerceFacts` and its helpers and imports no `server-only` module, which is what lets a client
  component use it. `detect.ts` re-exports them, so older callers are unaffected. Moving them back
  beside `aiFetch` breaks the page with a `server-only` build error.
- **A fact whose subject has no name writes nothing.** `primaryHome` returns that home switched off
  with an explanation. Removing that guard creates profiles with blank titles that the owner then has
  to find and fix.
- **A suggested home is never ticked by default.** Only the home the capture pipeline itself chose
  starts on. If suggestions ever default to on, the app starts writing to folders nobody asked for.
- **The spoken-secret matcher keeps its stop-word guard.** `SPOKEN_SECRET` in `capture/scrub.ts`
  catches "my password is hunter2"; the `NOT_A_VALUE` list is what stops it mangling "my password is
  in 1Password", which contains no secret. Both directions are tested — a guard that cannot fire is
  worse than no guard.
- **Undo replays write marks, never a snapshot.** A snapshot restore would also discard anything
  written between the save and the undo, which turns an undo button into a data-loss button.
- **Exactly one `data-primary` on screen.** Send is primary until there is something to save, then
  Save is. Two primaries means neither is.

## Requested, not built yet

- **Coverage ring** — offered and deliberately skipped by the owner on 2026-12-11: a progress ring
  on a page you dip into whenever reads as homework. The coverage *line* is in the subheading.

<!-- code:start -->
## From the code

_Rewritten by `npm run apps:records` from the source — do not edit by hand. `npm run check:records` fails when it is out of date._

### Where it lives

- Page `/apps/onboarding` — owner's sign-in
- `src/components/onboarding/`
- `src/lib/onboarding/`

### Sign-in & who can use it

- _No sign-in code of its own; the hub middleware decides access (see routes below)._

### Server routes

- _None._

### Data & database rules

- _No database, storage or saved data of its own._

### Keys & outside services

- _None._

### Tests

- `src/lib/onboarding/adopt.test.ts`
- `src/lib/onboarding/chat.test.ts`
- `src/lib/onboarding/destinations.test.ts`
<!-- code:end -->
