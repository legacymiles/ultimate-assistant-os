# Custom Video Swap

Route: `/apps/custom-video-swap` · Category: Video · Live

Record reviewed: 2026-12-30

> **This file is the truth about this app.** Read it before changing the app and update it in the
> same commit. Everything above the "From the code" block is written by hand and kept; that block
> is rewritten from the code by `npm run apps:records`, and `npm run check:records` (part of
> `npm run verify`) fails when it is stale. Edit prompt: `npm run change-it -- custom-video-swap "what to change"`.

## What it does

Recast any clip. Drop the driving video, a photo of each new character and the new background: each person in the clip sits next to who they become with an arrow between, you tap them on the frame where their faces are clearest, and the new world sits beside them. Make it sends the job — clip included — to your PC, where Viggle swaps the characters (one frame edited, carried through every frame), MiniMax H3 turns the background picture into a living plate, and Robust Video Matting lays the people onto it, graded to its light. It comes back as a before | after you drag across. Free, on your own GPU. Also a card in Jarvis › Studio.

## Features

- **One chat look, First Light (Dec 30 2026)** — the owner: *"lock in First Light and build it in every app"*. The casting chat wears the shared look.
- **The casting sheet, opened by a sentence in any chat.** Say "use Brandy my persona and this
  video and make a video of her as the lady dancing" in the main chat, the Video Studio chat,
  Content Creator Studio or this app, and the casting sheet comes up over it with Brandy already in
  a chair. The reading is pure and local (`src/lib/studio/video-swap/casting.ts` →
  `intent.ts`), so a typed sentence raises the sheet with no model and no wait; a turn carrying the
  clip goes to the agent instead and the `video_swap` hub tool opens the same sheet with the clip
  in it. One rule, four doors.
- **The line-up** (the owner's pick of 2026-12-29, after three earlier directions were rejected with
  *"i want to see people who will be swapping side by side"*). Everyone in the clip stands in one
  row in the order they appear left to right; directly underneath each one stands who they become,
  column for column, joined by a dashed line that turns solid green when the pair is complete. Both
  halves are REAL faces at the same size: the top is `person.crop`, the face the engine cut out of
  the clip's own frame, and the bottom is the picture going in. A role nobody is in yet is a drawn
  empty chair in terracotta, never a grey box.
- **Called by name, or worked out.** "custom video swap", "video swap", "the swap app" open it
  outright; a sentence that merely describes the job ("change the background of this clip to a
  rooftop") opens it on intent and says so. A weak name on its own ("the swap") asks instead of
  taking over the screen, and naming a DIFFERENT workflow — gflow, Music Video Studio — never
  opens this one. The sheet's own switcher offers those other doors.
- **Four pairs, names you can change.** Up to four people (`MAX_CAST`), each with an editable name
  on both halves — the sheet says "names we made up — change any of them" when it invented them.
  Past three cast the sheet says plainly that one frame edit masks three cleanly and the fourth may
  come back soft; nothing is silently dropped.
- **The first frame as the preview, and a filmstrip to change it.** Eight frames drawn in the
  browser from the clip already in the tab; tapping one re-marks the frame the whole swap reads
  from.
- **Personas dragged in, or tapped in.** The persona strip is the Personas Studio board itself
  (`social-personas:v1`), never a second copy. Tap or drag a face onto a chair and their avatar
  becomes the picture going in.
- **The background slot.** Drop a picture, or describe the world in words, or keep the original.
- **It says what the run will actually do.** A chair can hold a name without the face having been
  cut out of the clip yet, and the job would then change the world and leave the people as they
  are. Rather than let Make it quietly do the wrong thing, the footer says so in those words and
  offers "Mark them on the frame", which turns marking on right there — the frame is in the sheet
  too, so nobody leaves the screen to finish a cast.
- **Say the change instead of dragging it.** The sheet carries the ONE Jarvis harness
  (`JarvisChatPane`, lane `swap`) — so "Brandy is the one on the left" and "put them on a rooftop"
  are sentences, and the model dropdown is there with it. The app's own page carries the same chat
  as a dock. Never a second chat loop: `npm run check:chats`.
- **One screen, two shells** (2026-12-29, the owner: *"i just wanted the pop up from the chat and
  the app to look the same … if u want to redesign just make sure both are the same"*). The app's
  own page and the sheet over a chat are the SAME component under the same stylesheet —
  `Casting.tsx` and `casting.css`. `CastingSheet.tsx` is a 21-line pass-through and `VideoSwap.tsx`
  holds no state at all. The three dark numbered panels the app used to wear (Driving video / Cast
  / New world), its pipeline dock and `video-swap.css` are gone from it, so there is no second
  design to keep in step. A `page` flag only ever ADDS what a full screen has room for: marking,
  the five render stages written out, earlier swaps, and the render view.
- **Marking, in both shells.** Tap "Mark people on the frame" and the frame takes the width, shows
  ALL of itself and takes a tap per person; a numbered pin stands where each one does, and turns
  green when that pair is complete. The plate wears the clip's own aspect ratio, so there is no
  letterbox and a pin's "30% across" means 30% across the picture — the same number the PC is sent.
- **A real way in.** The frame takes a dropped clip or a tap to choose one. It used to say "drop one
  in the chat below", which hid the job's first step behind an attach button.
- **A photo names itself.** A picture dropped onto an empty chair takes its name from the file name
  ("brandy-reeves.png" → "Brandy Reeves"), unless the chair is already named or the file is just a
  camera's own IMG_4821. A chair that has a face but no name says "name them and they're cast" —
  it used to say "waiting for a face", which was the wrong half.
- **The app itself** — pick the card in Jarvis › Studio, drop a clip + new faces + a background, tap
  each person on the frame where their faces are clearest, and Make it files the job with the clip
  to In Queue `flow:custom-video-swap`. Viggle swaps the characters, MiniMax H3 turns the
  background into a living plate, Robust Video Matting lays the people onto it graded to its light,
  and it comes back as a before | after you drag across. Free, on the owner's own GPU.

## Must keep working

_The flows a user would notice breaking. Sign-in, data rules, routes and keys are listed from the code below by themselves._

- A sentence in any of the four chats opens the casting sheet, and a persona it names is already in
  a chair. If the reading breaks, the turn must go to the brain as usual — never swallowed.
- Both halves of every pair are real faces at the same size. A name-only side is the failure that
  got the first three designs rejected.
- Naming another workflow (gflow, Music Video Studio) never opens this sheet.
- Make it stays off until there is a clip AND either one complete pair or a new world, and says
  which of the two is missing.
- Esc and the backdrop close the sheet; the chat behind it is still there.
- The app's own screen keeps working on its own, with no sheet and no chat: clip → mark → cast →
  world → Make it.
- A clip that lands in the sheet really opens: its length and size show, the filmstrip draws, and
  the chosen frame is the preview. A clip the browser cannot read says so in plain words with Try
  again and Open the full app, and is logged.
- One sheet, never two. The Video Studio chat lives inside the Jarvis page, so two hosts are
  mounted at once; the first one mounted answers and the rest stand down.
- A pronoun belongs to the person already named: "use Brandy … make a video of HER as the lady
  dancing" is one pair, not two, and "use Brandy" is Brandy, not "use Brandy".

- **One component, not two screens.** `Casting.tsx` is the whole screen and both shells render it.
  Splitting it again, or giving `VideoSwap.tsx` its own `useVideoSwap()`, brings back the bug that
  made Make it look dead: the hook that filed the job was not the hook drawing the page.
- **Opening the app does not wipe the draft.** The app page's seed is blank; `seedIsEmpty()` stops
  it loading over what is saved. Without it, marking people and refreshing loses them.
- **The frame is never cropped.** `.cs-plate` keeps `object-fit: contain`, `position: relative` and
  the clip's own aspect ratio. Crop it and every pin and every tap is out by whatever was cut off,
  and anyone standing at the edge of the shot cannot be marked at all.
- **The draft is not read during the first render.** `useVideoSwap` starts blank and loads from
  this device a tick later; reading storage in the initializer made the server and the browser
  disagree and React threw the whole page away.

## Requested, not built yet

- The design gates (`npm run design:check`, jury) have not been run against this screen: the
  bridge's Playwright will not install on this machine (koffi wants CMake).

<!-- code:start -->
## From the code

_Rewritten by `npm run apps:records` from the source — do not edit by hand. `npm run check:records` fails when it is out of date._

### Where it lives

- Page `/apps/custom-video-swap` — owner's sign-in

### Sign-in & who can use it

- _No sign-in code of its own; the hub middleware decides access (see routes below)._

### Server routes

- _None._

### Data & database rules

- _No database, storage or saved data of its own._

### Keys & outside services

- _None._

### Tests

- _None yet._
<!-- code:end -->
