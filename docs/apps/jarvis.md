# Jarvis

Route: `/apps/jarvis` · Category: AI · Live

Record reviewed: 2027-01-01 — **A bank can be disconnected, and Plaid is asked for Transactions only.**
See the Features entry of the same date.
Before that, 2026-12-30 — **gflow video is the first pick for making video.**
Same day — **Every chat in every app wears one look, First Light, and answers
on any page.** See the Features entry of the same date.
Same day — **The Router shows every job's pick order, and every voice is Phonon first.**
See the Features entry of the same date.
Also 2026-12-30 — **The Router shows every job's pick order, and every voice is Phonon first.**
Before that, 2026-12-29 — **The free text model answers short calls again, and Claude Code
can read the error log.** See the Features entry of the same date.
Before that, 2026-12-29 — **The Forms chat answers you in the side column, and a
card can be corrected in words.** See the Features entry of the same date.
Before that, 2026-12-28 — **Jarvis builds by himself now, knows every app, and has no face.**
His own builder replaces Claude Code as the default; the chat carries the app map and the owner's
rules, opens the three mockups over the conversation and builds the pick; the profile panel and
every face in the chats are gone.
Before that, 2026-12-27 — **Forms chat reads the basic asks itself, and "my" and the
owner's own first name are the same profile.** See the Features entry of the same date.
Before that, 2026-12-26 — **INTELLECT-4 (free) leads every plain text call now, and three
things that assumed it would not.** The rung itself (`free-text`) landed earlier the same day.
What it changed underneath: a capped turn on a model the ROUTER chose never got the
`reasoning: {enabled: false}` guard — only a hand-picked model or a pinned reader did — and the
model now leading every plain text call is a reasoning model, so the guard follows the chosen
chain. Four free rungs at $0 also sort ahead of everything paid, which left a plain text chain of
four free models with no paid net behind it; the chain is five. Measured the same day: the shared
free pool behind INTELLECT-4 answered 429 to five calls in a row, so every free rung refusing at
once is a real afternoon.

Before that, the same day: **The chat panel is one box again.** The owner: *"I SAID MAKE
THE CHAT DIFFERENT ITS UGLY SHOW ME MOCKUPS"*, then *"these are complete new web designs when i
said to change the chat on the right"*. Four mockups of the right-hand column were shown beside
a rebuild of what was live, he picked **Clean**, and that is what shipped: one border round the
whole pane instead of a card inside a card inside the host's own panel, the name, the brain and
the model dropdown on a single header row, the lane's jobs as real 44px chips that write
themselves into the box, and Picture · Talk · Send on ONE row at the same height.

Before that — **The Router says what every model TAKES and MAKES, names the
models that are set, and free decisions moved off Jev onto a free Nemotron.** Every model row —
in Set models, in Brains and on the ladder — now carries icons with their words for text, images,
audio, video and files, in and out. A **Set models** strip sits above the Feature Rail naming the
nine standing assignments nobody picks per call (the pinned picture reader, the listener, what
answers when nothing is picked, the retry, both deciders, what draws, what makes a clip, and the
owner's own pick), each with its cost, its modalities and the file the assignment lives in.
Free decisions run on Nemotron 3.5 Super VL (free) asked as a strict JSON schema — measured
1.1-1.7 s at $0, all three question types, and it reads pictures, so deciding about a photo is
free; Jev stays as the net for a path somebody is waiting on. Found while proving it:
**NVIDIA's free vision endpoint was answering 503 to every image** while answering text in 1.4 s,
so a 503 now benches a model for five minutes and AGENTS.md §10 is the standing rule that every
app's media goes through `aiFetch`, enforced by `npm run check:images`.

Before that again — **Every chat got a mic, a removal finds the thing you
named by name, and the chat grew a Desk.** Dictation sits in the one composer, so every chat
pane has a labelled Talk button that is never disabled — it listens in the browser, so the
model being text-only changes nothing. a removal now finds the row
by the words the owner said, with "my profile" meaning theirs, a miss answers with what
is actually on the profile instead of asking for a label, and — found by testing it live — the
detail is taken out of the Life record too, so it does not come back on the next page load. At desktop width the approvals
stand in a **Desk** column beside the chat instead of a popup over it. The same day: **Borrowed sign-ins stopped being dead ends, and the Router found
the models it could not see.** gflow (Google Flow) and Claude on the PC are both sessions Jarvis
borrows from another site, and both expired without a way back: a gflow workflow stopped a whole
set at the first step and handed the page a shell command, and Claude's own desktop app keeps its
sign-in in memory, so every headless run — the chat's brain, harness threads, 24/7 agents — had
nothing to use. Now one registry describes every borrowed session, a sign-in asks for itself as a
**popup with the real login window mirrored inside it**, and gflow finishes the set on the owner's
own card while it waits. Alongside it the Router found the voice models it was missing (live
talking, text to speech, speech to speech) and gained **Where it all goes**: an interactive donut
of every model, render and song on the machine, built from the scan so a deletion leaves it by
itself. Asking for several pictures also started asking the drawer once. Before that, 2026-12-23: The dashboard got a **Personas Swap** widget: paste a video link, it
is saved, fetched by the PC and kept on a shelf to make persona videos from. Same day, Queue grew a
**Downloads** tab: a video the phone cannot fetch is
parked and finishes by itself the next time the PC is awake. Also that day: Forms became a page you
can aim: the one Jarvis chat lives in it, the
details it is told wait there to be kept or dropped, the owner's personal and business profiles are
on it as the picker for whose form this is, and "Read the form and fill it" now asks which of the
open pages to read instead of guessing. Matching leftover boxes tries a free decision model first
and only pays for the genuinely ambiguous ones. Before that, same day: The Router became the
inventory of the owner's own machine, the
Toolbox got a front door, two rail entries left, and the page now says what each model costs and
how it runs on this PC. Before that, 2026-12-17: every chat on the page moved onto the hub's one
shared composer, and starred apps lead Home as promo posters. The
one you starred first
is a billboard across the page with its name set huge and a light running round its paste box;
the rest are tall poster cards under it, each with its own box. The first two carry real key art
— Cook Connect is two pairs of hands over a cast-iron skillet with a playing card going down,
Viral Studio Content a dancer mid-spin in magenta and cyan — both drawn free on the owner's own
graphics card, with the title set over them in CSS, never in the picture. Every other app's art
is drawn from its own two colours, so an app starred tomorrow has a finished poster the moment
you star it. And a link box is now in exactly one place: on the poster while the app has one,
back in its own widget when it does not — the owner's "i dont want to see it on the page 2 times".
Also 2026-12-17: The memory connector stopped taking the whole site down. To an MCP
client a GET on `/api/jarvis/memory/mcp` is the request to open the server-to-client stream; it
answered with a JSON status blob instead, which reads as a stream that opened and died, so every
Claude Desktop reconnected about twice a second for ever. That was 86,601 requests in 24 hours,
96% of all traffic to this site, each one waking a Worker that had to load the whole route module
to reply — and it put the isolate over its 128 MB often enough to answer 503 on every page,
`/apps/jarvis` included, in bursts from 2026-12-15 19:00 UTC. The endpoint now answers GET with
405 as the MCP spec says, and the Memory tab's probe moved to `/api/jarvis/memory/status`.
Before that, 2026-12-16: The homepage. `/` lands on it (it went to App plugins, a shelf of
every app, which is not where a day starts), and it leads the Dashboard instead of hiding under
"More dashboard views"; it is called Home, not the Deck. Starred apps are real tiles carrying each
app's own animated icon, when it was last opened, and a line when it takes pasted links. Every
widget can be dragged by a handle into the order you want, kept across your devices. And the
paste box the YouTube widget had is now on every app that takes a link — Cook Connect, Viral
Studio Content — with the part that was missing from it: nothing saves silently. A pasted link is
read by the destination app's own reader and a popup shows what it found and where it is going,
to keep, skip, or open in the app.
Also 2026-12-16: a bill due on the calendar shows the link to the site you
pay it on, when you have saved one on the bill, so paying it is one tap from the day you are
looking at. Before that, 2026-12-15: Forms is a tab (More › Toolbox › Forms): the browser extension can
be installed again, the answers it saves out of the applications you fill in have somewhere to be
kept, and a site you press "Watch this site" on saves what you type without you pressing anything.
Also: the 3D agent and its world are gone (slow, and never convincing),
and anything waiting for a yes — a harness gate, a proposed
memory — now comes to you as a popup over the conversation instead of a button to go and find,
with the ones behind it stacked above, a pulse, a chime and thumb-height answers on a phone.
Before that (Dec 9): Jarvis fills in forms on a page from the Profile and the Life Record, shows
where every answer came from, leaves what it does not know blank, and submits nothing; and it
reads a conversation for durable facts, asking once, in one popup, before anything is written to
the Profile tree, the Profiles board or a folder. A Claude Code session can queue facts the same
way, but can never write.
Features list below is still the seeded one and wants rewriting into plain features next time this
app is edited.

> **This file is the truth about this app.** Read it before changing the app and update it in the
> same commit. Everything above the "From the code" block is written by hand and kept; that block
> is rewritten from the code by `npm run apps:records`, and `npm run check:records` (part of
> `npm run verify`) fails when it is stale. Edit prompt: `npm run change-it -- jarvis "what to change"`.

## What it does

Your memory, folders, photos, lists, calendar and Record in one place. Every request, typed or spoken, becomes a block: exactly what you said, a numbered ledger of every step it took, and what each step actually returned, rendered as the thing it is — a table, a page, a screenshot, a command's real output. Nothing is flattened into "Done" and nothing scrolls away; a block from an hour ago is still there and still re-runnable. Voice is always on rather than a button you press: it waits for its name, hears the sentence after it, and can be talked over mid-answer — with an echo test so it never replies to itself. The part no web assistant has: a local agent on the PC, so it drives a real Chromium that keeps your logins, runs shell commands, reads and writes files, lists and focuses windows, and sees the screen. It reads freely and stops for a yes on the one class of step that cannot be undone. With the agent off it still thinks, remembers and answers, and says plainly which capability is missing.

## Features

- **gflow video is the first pick for making video** (owner, 2026-12-30: *"make sure that my
  router, u and other models know to use gflow videos first when creating videos"*). The Router's
  Making video ladder is gflow video (Veo 3.1 Lite on free Google Flow credits), then MiniMax H3,
  then Wan. The website media queue follows the same order.
- **One chat, one look, in every app (Dec 29 2026)** — the owner: *"everytime i say create this
  universal chat harness it looks different. .it needs to have 1 look"*, then *"lock in First Light
  and build it in every app"* (picked from three looks, `docs/mockups/universal-chat`). The look is
  `src/components/chat-shell/first-light.css` and nothing else may style it: the photo slot, Talk,
  the Jarvis router and Send sit in the same places everywhere. Hand-drawn message boxes across the
  apps were replaced by the shared `ChatComposer`.
  - **It answers on any page.** *"the chat harness in every app should work. it shouldnt be a error
    to sign in, or anything."* With no agent mounted, `src/lib/jarvis-chat/alone.ts` runs the turn on
    the page: the same brain ladder, web search, page reading, and a hand-off to the PC when a job
    needs it. A page can lend it tools (`hands`), which is how Vendor Sourcing fills its database.
  - **It shows its work.** Each step ticks in as it happens and folds away after; saved rows come
    back as a card with one Undo; every failure has Try again.
  - **It says only what it did.** A model that asks for two actions at once now gets both done; the
    second used to be dropped while the chat said it had happened. Any "saved" or "added" is checked
    against what was really written before it is shown.
  - **It stays that way.** `npm run check:chats` fails a page that draws its own message box or
    restyles the shared one. Every exception is listed there with its reason.
- **The Router shows the pick order for every job, and Phonon is the first voice everywhere**
  (owner, 2026-12-30: *"it needs to show free image model being used first, then the backup / fall
  back if its down … and then all the other image models installed … phonon should be the first
  voice model being picked"*). Toolbox › Router opens on a **Pick order** card
  (`router/PickOrder.tsx`): a row of seven jobs — Speaking, Drawing pictures, Making video, Reading
  pictures and sound, App AI calls, Jarvis chat, Music — each showing its 1st pick, and below it the
  chosen job's ladder: **Picked first** (lit green), **Backup**, **Then 3rd…**, each with free/paid,
  when it answers and where the order is written; then **Also on your PC** (installed models of that
  kind from the disk scan, used only when named) and **Never** (the paid sources that are off unless
  asked for). The ladders live in `src/lib/ai/pickOrder.ts`, read from the routers' own constants
  where they exist (picture readers, app tiers, chat ladder, drawing engines), and are printed to
  `docs/pick-order.md` for every session. **The voice fix:** the Voice preview, AI Live Studio, its
  talkback and the voice-only agent went straight to `/api/tts`, which on the live site cannot reach
  Phonon — so they spoke in fish.audio or the robot voice. Every page now speaks through
  `speakFirst()` (`voice-settings/localPhonon.ts`): Phonon on this PC, then `/api/tts`. The music
  ladder shows its backup as **down** (the cloud pod was deleted), which is true today.

- **It watches your screen until you turn it off, and you always know it is on** (owner,
  2026-12-29: *"there should be like a flashing pulsing button so i know and remember its watching
  me. and so i can turn it off"*; look 2, Polished, `docs/mockups/jarvis-watch`). **Screen** in Chat,
  or typing "watch my entire screen", opens the browser's picker. While it is shared: a red pulse
  that turns it off, a big Talk circle, and a pop-up chat with the live picture, Stop, Pause, "Last
  looked 4 seconds ago", talk and type. The pop-up is the SAME conversation and agent as the Chat
  tab, never a second loop. Each question carries one fresh picture; nothing is looked at between
  questions and the picture is never put on the saved chat. **Keep on top** floats it over other
  windows (Chrome and Edge). Talking goes back and forth: it listens again after each answer, and
  keeps the microphone while the tab is behind another window. A phone browser can't share its
  screen, so it offers Add a photo. The old "Read my screen", which saves facts to your profile, is
  now **More › Save facts from my screen**. `screenWatch.ts` (the stream, tested), `WatchDock.tsx`,
  `floatWindow.ts`, `VoiceProvider` `converse` / `setBackground`.

- **The free text model answers capped calls, and every connector tool answers (Dec 29 2026)**:
  short text calls stay on the free model instead of being refused and moved on, and Claude Code
  can read the site's error log and download failures through the connector.
  - INTELLECT-4 (free) refuses any call that switches its thinking off (a 400, "Reasoning is
    mandatory"). Every call with a token cap carried that switch, so the free text rung was
    skipped each time. The provider now decides per model
    (`provider.ts` `mustThink`, list in `models.ts` `REASONING_REQUIRED`): such a model gets its
    lightest effort and 4,000 extra tokens to think in, the rest of the chain still gets thinking
    off and the caller's own cap. It covers routes that write the switch themselves too.
  - A model nobody listed is learned from its first refusal and asked again, once.
    `npm run check:router` fails when OpenRouter's own "must think" flag and the list disagree.
  - `site_errors` and `download_failures` were listed by the connector and answered "No tool named
    site_errors." Their code sat behind the `queue_` names. Both answer now, and
    `api/jarvis/memory/mcp/route.test.ts` calls every listed tool and fails if one has no handler.
- **Jarvis knows what each app is, and a follow-up keeps the app (Dec 28 2026)**: the first live
  answer called Baby No Scroll "a baby-safe video player". `app-map.json` now carries `about`, a
  sentence or two from each record, and `appsMeant` finds the app in earlier messages when the
  newest one names none. The brain menu opens in the chat's own light look with the router first,
  and the 24/7 runner allows 10 minutes for a build to start instead of 2.
- **Jarvis builds on the DeepSeek harness and the owner's router (Dec 28 2026)** — owner: "it needs
  to have its own brain and make builds that dont depend on claude code", then "this is supposeed to
  be the master universal jarvis chat" of deepseek-ai/deepseek-harness, "powered by the router".
  `tools/jarvis-bridge/harness-master.mjs` starts dsh with its own home folder and hands it the
  owner's CLAUDE.md, the build contract and the skills. Its model calls go to a door on this PC
  (`router-door.mjs`) that asks the hub's real router (`src/lib/ai/router.ts`) which model answers.
  Free models only, unless a model is named by hand. If dsh cannot start, Jarvis's built-in builder
  (`harness-jarvis.mjs`) takes the same job and says so. Same permission cards, resume after a
  restart and finished-build check as the others. Keys stay in the helper and are blanked from
  anything sent; the brief and the code it reads do go to the free model's provider. It is the
  default everywhere a build starts (`harness/choice.ts`), 24/7 agents included; a Claude model
  picked by hand is still used when Claude is signed in. The Profiles chat never uses it, because
  that chat is people's private details.
- **The Polished chat (Dec 28 2026)** — picked by the owner from three looks. A light room of its own
  (`new-jarvis-chat.css`) with the conversation on the left and the bench on the right
  (`ChatBench.tsx`): the mockup board first, then the build's steps, its questions, the preview, and
  Put it live / Change something. On a phone the bench sits above the chat. "Pick an app"
  (`AppPicker.tsx`) names the app to change. Boards: `docs/mockups/jarvis-chat-pages/`.
- **Chat builds are checked by the PC helper (Dec 28 2026)** — a build started from the chat is `durable`:
  when the builder says it is done, the helper runs the typecheck, the related tests and the app's own
  page outside the builder's sandbox, sends failures back for up to three repairs, and the bench says
  "Checking it" until then. The builder cannot run vitest itself: DeepSeek's sandbox stops it with
  `spawn EPERM`, and that sandbox stays on because the free models are strangers.
- **Mockups are written by the router (Dec 28 2026)** — `useCodedMockups.ts` asks the router first;
  Claude on the plan goes first only when it is the picked brain.
- **The chat knows every app (Dec 28 2026)** — `src/lib/new-jarvis/brain/`: a generated map of all
  the apps with their addresses, code and records, the owner's build rules, and a `playbook` tool for
  the long form. "Edit my baby no scroll app" names the app before anything starts.
- **Mockups open over the chat (Dec 28 2026)** — `show_mockups` opens the three coded looks for an
  edit; "Build this one" sends the pick back to the conversation, which starts the build.
  A plain "make the X in <app> bigger" opens them by rule, no model asked (`brain/frontDoor.ts`): on
  the live chat a free model skipped the board and searched the whole C: drive for the app instead.
  A signed-in page is photographed as this tab sees it, not as the login page.
- **A build no longer stops at its own edits (Dec 28 2026)** — the builder's patch tool is judged on
  every file it names: inside the build's own copy it goes ahead, anywhere else (or unreadable) it
  asks, and an unattended 24/7 run refuses it. Neither gate knew the tool before, so a live build and
  a 22-minute unattended run both ended with nothing changed.
- **"Ready for you" means checked (Dec 29 2026)** — a chat build that stops on READY is checked first
  (`checkReady`): typecheck, related tests, the app's page and the design check, with failures sent
  back for repair, and only then is the owner asked to look. The checks put `tsconfig.json` back.
- **Put it live is done by the PC helper (Dec 29 2026)** — `tools/jarvis-bridge/harness-publish.mjs`,
  route `/harness/publish`. On the owner's second press it saves the change, merges in the newest
  site, remakes the records, opens and merges the pull request, then waits until the site is really
  updated. The builder never touches git. Only work that passed its checks (or was accepted) goes. It
  never publishes key files, and asks once more when the change reaches past the page (packages,
  workflows, the helper itself) or would carry other work that never went live. "Live" is only said
  when the site's own build succeeded.
- **Stop stops the PC too (Dec 28 2026)** — Stop ends the turn at once and ends the command it was
  running on the PC (`/shell/stop`), including whatever that command had started.
- **No faces, no side profile (Dec 28 2026)** — owner: "remove the profile from the side i never
  added that. u can remove all the faces and face panels in the chats in all apps". Each chat keeps
  one voice button with Talk / Stop and a Voice menu (`components/voice/ChatVoiceButton.tsx`). It
  appears wherever a Jarvis chat is on the page and nowhere else. Speech uses the browser's
  recogniser. The apps that ARE a face (Realtime Agent, AI Live Studio) are unchanged.
- **A lapsed Claude sign-in says so (Dec 28 2026)** — with "my subscription" picked, the chat used to
  skip to the cloud and ask for the pick that was already made. It now gives the PC's reason and a
  **Sign Claude in** button that opens the sign-in card.
- **Forms chat: the approved Polished slip, in the side column (Dec 29 2026)**. He pointed at
  his own board, `docs/project/design/profiles-chat/board-one.html`, and picked direction B with
  two changes in his words: *"make sure the dropdown llm router is on there also"* and *"no slider
  to confirm . . just the keep it button or send a message in the chat to say what to change"*.
  Then, after a first pass built it as a popup over the page, he was plain about where it goes:
  *"again just change the chat on the side users should still see profiles etc the rest of the
  page should be the same just add this chat dude lol"*. **So the page is untouched** — Waiting
  for you, Fill a form and the profile cards all stand where they stood — and only the chat in
  the existing side column changed. Under the thread it reads "What I'll write", then the slip:
  the same `ApprovalPopup` with `slip`, paper-coloured, an "Amendment / unsigned" head, the detail
  set in serif, where it is going and why, one full-width **Keep it**, then Not that and See the
  profile first. **The drag-to-stamp track of the mockup was deliberately not built** — he said no
  slider. The model router he asked for was already on the pane's header line and stays there.
  The popup, its launcher card and the Escape handler were all reverted; `JarvisChatPane` keeps
  only the invisible fixes that came out of it — a sticky message box and page padding clear of
  the bottom dock, measured on a 375px phone.
- **Forms chat: the third answer — talk back to the card (Dec 29 2026)**. He looked at the built
  card and said *"i dont see the chat at the bottom of the keep it? how will users respond and
  say what they want to change i keep saying that"*. Two things were wrong, and both were real.
  **The message box was off the bottom of the screen.** The pane had no height of its own, so
  the thread grew with every turn and pushed the composer down; measured on a 375px phone, 11px
  of the box was left on screen, and the Forms page's own bottom padding was shorter than the
  fixed dock, so the page could not even scroll far enough to clear it. The pane now has a
  bounded height and scrolls INSIDE itself, the page clears the dock, and a card arriving brings
  the whole chat into view — so the question and every way of answering it are in one glance.
  **The card only offered two of the three answers.** Keep it and Not that are yes and no;
  telling it what is wrong is the third, and it was never on the card. It now reads
  *"Not right? Tell it what to change"*, and that link puts the cursor in the chat's own box
  (`composerRef` on `JarvisChatPane`, so a card drawn in `below` can reach the same textarea).
  **And the correction works without a model.** `src/lib/new-jarvis/forms/redirect.ts` (pure, 23
  tests) reads "no that's for the shop", "put it on Harbor Prints", "move it to my son",
  "the shop instead" and re-aims the waiting card through the existing `insteadOf` path, so it
  MOVES rather than standing a second card beside it. It refuses a name that is on no profile
  rather than inventing one, and refuses a bare "no", which is Not that. Before this the
  invitation on the card reached only the model: measured in the chat, "no thats for Harbor
  Prints" sat on "thinking…" and the card never moved.

- **Forms chat: the "Dealt" look, receipts that stay, and saying it twice works (Dec 28 2026)**.
  He picked direction A off the board — *"do a . . . and do it so the jarvis chat repsonses are
  those big grid cards that says keep it are in the chat. it should be a chat connected to ai
  jarvis that responds back to me"*. Three things landed:
  **The card is lit.** In the thread it wears a cyan `Dealt` eyebrow and an amber
  `waiting on you` pill, and the value being saved is set in Instrument Serif at display size —
  the biggest thing in the column, because you check a date by reading it, not by hunting for it
  inside a sentence. Cyan means understood, amber means still yours to answer, and a settled
  green appears nowhere but a receipt. All of it is scoped to `.njap--inline`: the popup over the
  page is untouched.
  **An answered card folds into a receipt and STAYS.** `src/lib/new-jarvis/forms/receipts.ts`
  (pure, 22 tests) turns the settled facts the intake store already keeps into one line each —
  `Date of birth — March 14, 1990 · My Profile · kept 19:41` — newest last, above the live card,
  with a `N kept today` count over them. A refusal keeps its line too, reading `not saved`, so a
  no is never mistaken for a yes. The whole row is the button on a kept one and opens that
  profile; a refused one wrote nothing, so it stays plain text rather than a button that lies.
  This is the answer to *"i already added my birthday before and its gone"*: a card that simply
  vanishes when you press Keep it leaves you exactly as unsure as a card that never appeared.
  **Saying it again after a no now re-asks.** Measured in the chat the same day: he typed his
  birthday a second time and was told *"You said no to that one before... Say it again in
  different words if you've changed your mind"*, and nothing was saved. Jarvis re-asking by
  itself would be nagging; HIM raising it again is him changing his mind, and making him find
  different words for a date is the repeating-himself he keeps objecting to. `addFacts` now
  revives the settled card as a fresh question instead of refusing it.

- **Forms chat: the card is dealt into the conversation (Dec 28 2026)**. The owner, looking at
  the Forms page: *"just change how the chat looks, i should text and i should get respones
  back"*. The answers were already coming back — what was wrong was where the question went. A
  detail he dictated in the side-panel chat raised the approval card as a popup fixed over the
  middle of the page, so the chat had to say "answer it on the card at the bottom of your
  screen", and the waiting list under it said the same. That is the going and looking he had
  already banned.
  Now the same card — one accept-or-deny, his rule, `ApprovalPopup` — takes an `inline` prop:
  no portal, no fixed position, drawn in the flow where it is mounted. `JarvisChatPane` takes a
  `below` slot that renders at the end of the thread, and the Forms tab fills it, so the card
  lands directly under the reply that proposed it, names the profile, and carries Keep it / Not
  that and "See everything on <profile> first" without leaving the column. Answering it says
  "Saved to ..." or "Dropped, and not saved." in the same place. Inline it keeps its hands off
  the keyboard: Y/N and the focus steal belong to the popup, not to a card sitting beside a
  message box he is typing in. The page-centred popup still answers harness gates and memories
  from anywhere, and on the Forms tab it simply stops carrying profile cards, so the same card
  is never on screen twice. Three directions were drawn and shown first
  (`docs/project/design/forms-chat/`).
- **Forms chat: a birthday gets a card, a rename gets a card, and "my" = his own name (Dec 27
  2026)**. Measured on the owner's real log: on Dec 24 he typed his birthday in the Forms chat
  and got no card, no error and no question, while the lines either side of it each got cards.
  Two causes: `profile_propose` said "only what the Life Record has no field for" and
  `record_set` said "not on the Forms lane", so a date of birth had no tool; and the account's
  cloud brain was answering 400 that week. Fixed at both ends:
  - **A reader before any brain**: `JarvisChatPane` takes `read`, run before even the borrowed
    agent (inside Jarvis every turn used to go straight to it). Forms passes `formsQuick`
    (`src/lib/new-jarvis/forms/quick.ts`): a rename first (`rename.ts`, over Profiles'
    `readRename`), then a plain statement of one detail (`said.ts` `readStatement`:
    birthday/DOB/born, phone, email, names, website, EIN, any "X number"). Each becomes the same
    Keep it / Not that card, and the chat says back the label, the value, the profile, and how a
    numeric date was read (month first; it says so when it could be read either way).
    Questions, addresses (the model splits those into parts), long sentences and secrets are
    left to the model.
  - **One "whose profile" resolver**: `who.ts` `whoIs`. "me/my/I", "My Profile" and the name rows
    on a person (Full name, Legal first name) all find the same card, so his first name is his
    profile; his son is found by the name on his rows; "my shop" is the card he calls shop, not
    the printer; a surname alone never matches. A name nobody has yet is a PERSON unless the
    words say business (the old default made his own name a business). The model's
    `profile_propose` handler in `NewJarvis.tsx` uses the same resolver.
  - **A rename is a real card**: `intake.ts` `op: "rename"` + `was`, kept by `rename_node`,
    stored and reloaded with its op (it used to come back as a plain row).
  - **The words**: `profile_propose` now says every detail on the Forms lane goes through it, a
    date of birth included; the lane says his first name means his profile, numeric dates are
    month first, and a detail never goes without a card or a sentence.

- **INTELLECT-4 (free) leads every plain text call, and the three things that assumed it would
  not (Dec 26 2026)** — the owner: *"add this to my universal chat jarvis router as a free llm …
  openrouter.ai/prime-intellect/intellect-4:free"*. The rung itself (`free-text` in
  `src/lib/ai/router.ts`: 1,048,576 tokens, structured outputs, parallel tool calls, reasoning
  effort, $0, text only) landed earlier the same day. These are what it broke on the way in:
  - **A capped turn could come back empty.** Reasoning tokens come out of `max_tokens`, and the
    guard that stops that (`provider.ts quietThinking`) only ran for a model named by hand or a
    pinned reader — never for one the ROUTER chose. Plain text carries no picture, so there is no
    pinned reader, so the guard never ran on the rung that now takes every plain text call in the
    hub. It follows the chosen chain now, and INTELLECT-4 is in `THINKS_BY_DEFAULT`
    (`src/lib/ai/models.ts`) as a precaution — the 429s below meant nobody could watch it think.
  - **A plain text request had no paid net.** Four free rungs at $0 all sort ahead of everything
    paid, so a four-slot chain filled up with free models and dropped DeepSeek off the end — and
    `lastResort` is empty when the retries already sit at or above a rank-1 pick. The chain is
    five.
  - **Measured, not assumed** (26 Dec 2026): the facts came off OpenRouter's model list and
    `npm run check:router` re-reads them (8 of 8 match). Five live calls came back 429
    "temporarily rate-limited upstream" from PrimeIntellect's shared pool in under 400 ms — which
    is what `cooldown.ts` is for, and why the paid net at the end of the chain matters.
  - **In the chat's own menu** (`new-jarvis/chatModels.ts`) as "INTELLECT-4 · free", text only, so
    a long conversation can be put on it by hand. Picking a free model by hand still gets the
    other free models as its rescue.
  - `cheaper()` in `src/lib/skills/spend.ts` now reads every rung whose name starts "free" as the
    free tier. It compared against a three-rung ladder, so `free-text`, `free-any` and
    `free-audio` fell through its off-ladder branch and counted "free → free" as a saving.

- **The Router says what every model takes and makes, and what is already set (Dec 26 2026)** —
  the owner: *"on my router i need to see which llms input and output of images, audio, files,
  videos etc. u can show icons with the name image, video etc. i also need this to show what set
  models i am using at the top."*
  - **Chips, with the word beside the icon** (`router/Modalities.tsx`, `rt-mod` in `router.css`):
    every model row in **Brains**, every rung of the ladder and every Set models card shows
    *Takes* and *Makes* as coloured chips — text, image, audio, video, file — each tinted by
    modality so "has a video chip" is findable down a list of twenty without reading a word. It
    replaced a sentence ("Can also take pictures and video") that was easy to write and impossible
    to scan. The words and the icons come from `src/lib/ai/assigned.ts`, the same table the
    provider routes on.
  - **Set models**, above the Feature Rail (`router/SetModels.tsx`, `assignedModels()`): nine
    standing jobs — anything with a picture in it, anything with sound, when nobody picked, when
    that one fails, free decisions, paid decisions, drawing a picture, making a clip, the owner's
    own hand pick — each with the model, free-or-paid, its modalities, why it holds the job, and
    **the file the assignment is written in**. These are the picks that take the most calls and
    had no screen at all: an app sends a photo, `provider.ts` puts Nemotron in front of whatever
    the app named, and nothing anywhere said so. Collapsed to the two pinned readers by default so
    the rail stays above the fold on a phone.
  - `ChatModel` gained `makes`, and `reads` gained `file` — re-read off OpenRouter's own
    `input_modalities` on 2026-12-26, so Claude and Gemini 3.8 Flash now say they take files, and
    the two free Nemotron readers are offered in the chat's menu by name for the first time. They
    were already taking every image call in the hub; the menu that never listed them was hiding
    its busiest two models. **Brains** also counts them: 23 of 25 brains can be sent a picture,
    10 of those free.

- **Free decisions run on Nemotron, not Jev (Dec 26 2026)** — the owner: *"u can add and use
  nemotron 3.5 deecsions for my free descions models instead of jev etc."* There is no Nemotron on
  OpenRouter's Decisions API, so `decisions.ts` grew a second road: `schemaDecisionBody()` turns a
  `DecisionRequest` into an ordinary chat completion with a strict JSON schema — `enum` on every
  choice, a probability for every yes/no, a clamped scale for every score — and
  `readSchemaDecision()` reads it back into the result every caller already handles, dropping any
  answer to a question nobody asked or an option nobody offered. `decide()` now tries the free
  rung first and keeps the model the caller named as the net behind it.
  - **Measured, not assumed** (2026-12-26): 1.42 s, `cost: 0`, correct on a choice, a yes/no and a
    score in one call. Span-01 Lite held the job before and answers only yes/no, so every caller
    that needed "which of these twelve?" fell straight through to Jev and paid. Nemotron answers
    all three AND reads pictures, so a decision about a photo or a screenshot is free too.
  - **One trap paid for once:** with thinking on, the same call took 9.6 s and spent 462 tokens
    reasoning its way to the same answer. The body sends `reasoning: {enabled: false}`; without it
    this rung is not a shortcut.
  - The front door (`jarvis-triage`) and the browser agent's clicks pass `urgent: true` and keep
    Jev first — 70-500 ms against ~1.2 s is the difference between a shortcut and a wait.

- **Every app's pictures reach a model that can see them (Dec 26 2026)** — the owner, after
  handing a picture to Styleprint: *"we have to make a global agent md rule that make sure any app
  and all apps get images correctly. even if there is no harness to switch models."* AGENTS.md §10
  is the rule and `npm run check:images` is the gate: a file that builds an `image_url` /
  `input_audio` / `video_url` / `file` part may not call a provider URL itself, the pinned readers
  must stay in `PINNED` and really list the modality they are pinned for, and no file may keep its
  own one-value constant for a pin. Eight exceptions are named with their reasons.
  - **Why it needed a gate:** measured the same day, `nemotron-3.5-super-vl:free` — the reader
    pinned in front of every picture in this hub — answered **503 "content safety screening is
    temporarily unavailable" to every image** across eight calls over an hour, while answering
    text in 0.7-1.4 s; `nemotron-3-nano-omni…:free` took 181 s before aborting. The paid Nemotron
    answered in 449 ms for $0.00005. So `cooldown.ts` now treats a 503 as a fact about the model
    and benches it for five minutes, instead of every image call in every app paying half a second
    to learn the same thing.

- **The Desk: a column that always says what is about to change (Dec 25 2026)** — he picked this
  direction out of three coded mockups, then: *"the desk make sure it matches my website color"*.
  So it is drawn entirely in the hub's own tokens (`canvas`, `panel`, `line`, `ink`, brand
  indigo), never a palette of its own. On a screen 1280px or wider the chat keeps a right-hand
  column holding every card waiting on him, plus what the profile in play already carries and how
  many rows are held back from the AI. It is the SAME queue as the popup — `pendingApprovals`,
  `approvalHeading`/`approvalAnswers`/`approvalTone`, the same callbacks — so the two can never say
  different things about one card, and the popup is suppressed while the column is on screen.
  Narrower than that there is no column and the popup does exactly what it did before. This is the
  third answer to one complaint: *"i had to go search to find it before, users shouldnt have to
  search"*.

- **The chat panel is one box, not three (Dec 26 2026)** — *"I SAID MAKE THE CHAT DIFFERENT ITS
  UGLY SHOW ME MOCKUPS"*. The first set of mockups was four whole pages, which earned the right
  correction: *"none these are ugly complete new web designs when i said to change the chat on
  the right"*. The second set was the 22rem column alone — what is live today rebuilt beside
  three redraws, same width, same tokens (`docs/mockups/jarvis-chat-2/right-column.html`). He
  picked **Clean**, built in `JarvisChatPane`:
  - **One border.** The pane draws the panel now (`shell`, default true): header strip, body,
    footer. It used to be a bordered MagicCard holding the title, a second bordered row holding
    "Thinking with", and a third border on the model button — all inside the host's own bordered
    box. FormsTab dropped its wrapper; the dock and the client folder pass `shell={false}`
    because they already draw one.
  - **One header row** — a status orb, the title, which brain is answering underneath it, and
    the model dropdown on the same line, still 44px. The picker is `shrink-0` with a ceiling:
    sharing the row with a `flex-1` title squeezed it to "Cl…" first time out.
  - **The lane's jobs are buttons.** Five bare words on three ragged lines became 44px chips
    that write themselves into the box and leave the cursor there. They never send for you.
  - **One row of controls.** `ChatComposer` gained `compact` for a narrow column: every word
    stays on every button, but Picture · Talk · Send sit on one line at 44px each, where they
    used to wrap onto two rows at three different heights.
  - **A middle, not a hole.** With nothing said yet the body carries the lane's one-line job
    instead of empty space.

- **Every chat has a mic, and a removal finds the thing you NAMED (Dec 25 2026)** — three reports
  in one message: *"i thought i had 1 universal smart power jarvis this is acting like it cant do
  much"*, *"i asked for it to delete a address that was on my profile it didnt understand and
  didnt delete it even though i spelled the address by name i just didnt say joshua profile i
  just my profile"*, and *"all chats should have a mic so i can just talk to it … it is disabled
  and i cant click the mic when i am on a llm model that doesnt accept audio"*. His chat log is
  the evidence: *"remove 418 alder and that apt numbers from my profile"* → *"I couldn't find any
  rows labelled like 'address,' 'street address,' 'mailing address'"* — on a board holding that
  address the whole time.
  - **It matches the VALUE, not only the label** (`forms/remove.ts` `gradeValue`). People say the
    thing, not the field name. Strict on purpose: every content word must be in the value and one
    of them must carry a digit or be four letters, so "my old address" can never match a value by
    itself. A held-back row is matched here too — on the device, against words he just typed —
    and its value still never leaves.
  - **"my profile" means his.** `named()` dropped anything under three letters, so the model's
    `profile: "me"` matched nothing. A `SELF` set now routes me/my/mine/myself/my profile to the
    owner's own node through the same `isOwner` test Forms uses.
  - **A miss is no longer a dead end.** When nothing matches, the tool hands back `holds` — every
    row those profiles DO carry — and the model is told to name them back and ask which, instead
    of asking him how a row is labelled on a board it can read.
  - **The one composer grew a mic** (`chat-shell/ChatComposer`, `mic` prop, on by default), so
    every pane that mounts it has one. It is the browser's own speech, so it works on every
    model — including one that takes no audio — and it never sends: the words land in the box.
    It is never disabled either: with no speech engine it says so when pressed, rather than
    greying out with no reason.

- **Several pictures are one matched set (Dec 24 2026)** — asking the chat for four pictures used
  to call the drawer four times, so each was its own set and the four matched nothing. One request
  now asks for the whole set, which is what lets the engine attach its lead image as a reference to
  the rest. A set that fails part-way drops to Flux instead of asking Flow again, because Flow may
  already have charged for part of it.
- **Chat draws pictures (Dec 23 2026)** — until today Jarvis had forty-odd tools and not one that
  made an image, so "draw me X" ended in an apology with two free engines idle on the owner's own
  machine. The **`draw_image`** tool fixes that: Nano Banana 3 through the Flow quota, stepping
  down to Flux 2 on the owner's own card, both free. It is a **hub** tool, which means the owner's
  own tab does the drawing — the chat's server half is a Cloudflare Worker and cannot reach
  127.0.0.1, the same reason App Builder runs in the page. **A photo attached to the message is
  used as a reference without anyone saying so**, which is how a person or a product stays the
  same from one picture to the next; up to three, images only, and the original rather than the
  composer's thumbnail. Asks for 1-4 at a time, in four shapes, and each picture appears in the
  answer the moment it lands rather than the set being held back a minute a piece. Nothing to
  approve — it costs nothing and nothing leaves the machine. With the PC off it says so and names
  the command, because both engines live there and that is the one thing the chat cannot route
  around. Full contract: `docs/images.md`.

- **Forms: "nothing happens" was two different buttons, and the second one was the real
  one (Dec 24 2026, later still)** — the owner pressed *Show my open pages* on the live
  site twice more and said nothing happened both times. The first fix had gone to the
  wrong branch. Measured on bighomieai.com with a real click: before the press the step
  read "Nothing is open in the browser Jarvis drives yet", during it "Looking…", and
  after it THE SAME SENTENCE. His helper was reachable all along, so he was never in the
  unpaired case — he was in the empty-list one, which said the same thing before and
  after. **A press whose answer is already on screen is a press that did nothing.** Now
  the answer is withheld until it is one: a line telling you to press, then a panel with
  the clock time it looked (seconds, because two presses inside a minute read the same),
  why that window is not the one you are reading this in, and the cursor in the address
  box. Pasting an address opens it in Jarvis's browser and it appears as a pickable page
  — both halves of what he asked for. Two more things came out of the same session: the
  model picker WAS on the pane and he still asked where it was, because ModelPicker's own
  trigger is 10.5px with a sparkle on it, which beside 15px text reads as decoration — it
  now sits on its own row as "Thinking with <model>", 44px tall; and the chat answered
  "Saved your mailing address to your Life Record" to a detail told in Forms. Taking
  `record_set` off the lane was not enough, because a lane only makes an off-lane ACT ask
  first and the owner's full-access switch means nothing asks. On that lane `record_set`
  is now re-pointed to `profile_propose`'s door, so whatever the model reaches for, the
  detail lands as a card naming a profile. Verified live end to end: a told detail drew
  "Offer Mailing address for my shop to keep or drop", "no, that's for Northside Prints"
  re-aimed that same card ("Moved here from my shop, because you said so in the chat"),
  and Keep it took the profile from "1 saved detail" to "See all 2 details" with no
  reload. The test row was removed afterwards.

- **Forms: a disabled button, and a detail with nowhere to land (Dec 24 2026, later)** — the
  owner listed it again, and the "show open pages" line was the third time: *"i noticed that u
  keep opening it but it does not work for me … if i click it it should be working."* Measured on
  the live site before touching anything: the button's `disabled` was **true**, the address box
  was **not in the DOM**, and there was no model dropdown. All three are the same mistake — a
  surface that assumes the PC helper is reachable.
  - **The button was `disabled` whenever the helper was not paired, and the paste-an-address box
    was hidden behind the same condition.** On the live https site, reaching `127.0.0.1` needs
    Chrome's local-network permission, so `paired` is false far more often than on a dev preview —
    and in that state the step had NOTHING: a dead button and no second route. A disabled button
    cannot be told from a broken one. `PagePicker` now never disables it (except while busy) and
    pressing it always lands somewhere: with the helper up, the real list; without it, the two ways
    forward the owner himself named — **Start Jarvis on this PC** (`connectPc`, one press, then the
    list fills and `onConnected` re-reads health) and the address box, which is now ALWAYS
    rendered. An address given while the helper is off is **held** and opened the moment it
    connects, so the panel keeps the promise it made. The panel also says plainly that no website
    can list the tabs of the browser it is read in — because Chrome does not expose them, and
    implying the list is coming is the lie that made this look broken.
  - **A detail the chat was told went silently into the Life Record.** The owner: *"it should have
    a way of showing me which profile the info is going to and if i accept or reject the info
    entry."* The card that does exactly that was already built — `IntakeQueue` shows
    `profile › section` with Keep it / Not that — but the Forms lane also carried `record_set`,
    which writes with no card, no profile and no yes, and that is the tool the model reached for.
    `record_set` is **out of the Forms lane** (`purposes.ts`, asserted in `purposes.test.ts`): a
    told detail goes through `profile_propose` or it does not go.
  - **"I can say what it is supposed to be instead."** `profile_propose` takes `instead_of` now,
    and only for a correction. The waiting card is **re-aimed in place** — same id, same position,
    `movedFrom` shown on it ("Moved here from My Profile, because you said so in the chat") —
    instead of a second card appearing beside the wrong one. Deliberately explicit rather than
    inferred from a matching label and value: a mailing address really can be both the owner's and
    their shop's, so without `instead_of` that stays two cards. `addFacts` returns `moved`
    separately; five tests in `intake.test.ts` hold it, including "never re-aims a card the owner
    already answered".
  - **The model dropdown reached every surface except the universal pane.** `JarvisChatPane` now
    carries `<ModelPicker>` on the same `useChatModel` key (`nj.chat-model:v1`) the Chat tab and
    every harness surface uses, and passes the pick to the alone-path brain call. One list, one
    pick, every lane — which is what "one harness" was supposed to mean.

- **Forms: the count lied, and the chat had no memory (Dec 24 2026)** — the owner opened the
  live tab after the Dec 23 work and said nothing had been fixed. He was right about both
  things he named, and the causes were not the ones written below.
  - **"I should be able to click and open my profile."** The panel added on Dec 23 was fine;
    the NUMBER was wrong. `ProfilePicker` drew the fact count with Magic UI's `NumberTicker`,
    which renders its `startValue` (0) until an IntersectionObserver says it is on screen and a
    spring runs — and in this wall it never fired. So every card read **0 saved details**,
    including his own holding twelve, and the open button was gated on `facts > 0`, which made
    the cards he most wanted inert. Two fixes: the count is plain text now (a figure you are
    asked to trust must be right in the first frame, with no observer in the way), and **every**
    card opens, empty ones included — `cardDetail` lists every live profile and reports
    `photos` and `inside`, so an empty one says "nothing a form can use, 4 pictures, 1 inside"
    instead of nothing. Lesson: `a-pick-must-change-the-thing` again — the state was right and
    the renderer threw it away.
  - **"It should be a chat harness that I can respond to."** `JarvisChatPane` rendered the
    LATEST answer and nothing else — not the question that caused it, and nothing said before.
    Sending worked; the pane just never looked like a conversation, and you cannot reply to
    something you cannot see. It now renders the whole thing: `src/lib/jarvis-chat/transcript.ts`
    (pure, tested) folds agent turns (`liveChat` blocks, which carry the owner's words as
    `command`) and direct cloud answers into one list, oldest first, and the pane shows his words
    over each answer with "thinking…" under a turn still running. This fixes every lane, not just
    Forms. The `alone` state became a LIST for the same reason.

- **Forms: four things that did not work (Dec 23 2026)** — the owner opened the live tab and
  found the half that only ever worked on a laptop. Each root cause, and what it is now.
  - **A profile card could not be opened.** It counted its facts and showed three of them, which
    is a number you are asked to trust. Every card now has **See all N details** and opens a panel
    listing every row, grouped by section, with a profile nested inside it kept under its own name
    — "8KTR 214" means one thing under Car and nothing in a flat list. Rows marked secret or
    keep-from-AI are COUNTED and said ("2 kept back"), never silently dropped.
    `cardDetail` in `src/lib/new-jarvis/forms/scope.ts`, pure and tested.
  - **"Show my open pages" looked dead.** It was honest and useless: the browser Jarvis drives is
    its own window, and with nothing in it the button answered "nothing is open" with no way
    forward. Step 1 now carries an address box — paste the form's address, Jarvis opens it in that
    browser and picks it in one move (`openPage` in `useFormAssistant.ts`, `normalUrl` in
    `scope.ts`, which refuses a typed sentence and any scheme that is not http/https, because this
    value is handed to a browser the agent drives).
  - **"Set up in one click" had nothing behind it on the real site.** The download route read the
    extension off disk with `readdir`; this hub is a Cloudflare Worker, which has no filesystem and
    no repo, so it answered "This host does not have the extension's source files" — a 500 on the
    only site the owner uses. The files are now carried inside the build
    (`scripts/extension-bundle.mjs` → `src/lib/jarvis/record/extensionBundle.generated.ts`, run by
    `prebuild`, kept honest by `npm run check:extension` and a test that compares bundle bytes to
    the folder's). Disk still wins when there is one, so editing the extension and pressing
    download hands you what you just edited.
  - **The chat did not answer.** Not a bug in Forms, and not the missing key I first wrote here:
    the PC's Claude sign-in has expired and cannot renew (its own check says so), which takes out
    the top rung of `src/lib/jarvis-brain/ladder.ts`. I inferred from a worktree with no
    `.env.local` that the cloud rung was out too — it was not. `wrangler secret list` shows
    `OPENROUTER_API_KEY` among 21 secrets, and that key answers a real completion. So the cloud
    rung's KEY was there; only its value was unproven, and it was reset from the PC's `.env.local`
    on Dec 23 (Worker version deployed 01:24Z). What a keyless checkout says about the live site
    is worth nothing: read `wrangler secret list` before concluding a key is missing.
    `/api/jarvis-brain` is behind the session wall, so the last word on whether the chat answers
    belongs to a signed-in browser, not to a probe from here.

- **Personas Swap: paste a clip on the dashboard (Dec 23 2026)** — a widget for collecting the
  videos a persona will later be swapped into, asked for as "i can add links and i click it it
  shows all the links ive saved and i can delete them here ... it will show video in a placeholder".
  The paste box is the first and biggest thing in the card; one paste can hold a batch of links and
  the same post twice is said out loud ("1 saved, 1 already here") rather than silently dropped.
  Tapping the card opens the whole shelf, where a clip plays in place once the PC has fetched it.
  A fetched clip shows its OWN first frame as the still, not a glyph: the tile loads the video at
  `#t=0.1`, because a video parked at 0 paints grey on an iPhone and the owner reads grey as broken.
  The still sharpens out of a blur as it decodes, carries how long the clip runs (`0:44`, read off
  the file's own metadata), and is only fetched once its row comes within a screen — 60 clips are
  60 range requests over the owner's phone data otherwise. Rows fade in with Magic UI's Blur Fade.
  On the shelf a pointer can hover a thumbnail to zoom into it (Magic UI's Lens, 2x), which is how
  two clips of the same scene are told apart; the zoomed copy only exists while the pointer is over
  it. A touch screen cannot hover, so there the whole thumbnail stays the play button.
  Delete has Undo, which puts the clip back where it was rather than at the top. Each clip is filed
  under the persona it is FOR, picked from the Personas Studio board itself (never a second copy of
  it), with "Open in Personas Studio" going straight to that persona; a persona deleted in the
  studio still reads as the name it was filed under rather than quietly vanishing, and with no
  personas yet the row says "Make a persona first" instead of showing an empty menu. The swap step
  itself is not built yet and the sheet says so in words instead of showing a button that does
  nothing. A pasted link is parked in the social-import
  download queue, which is why it works with the laptop shut. Rules and tests in
  `src/lib/personas-swap/clips.ts`, device state in `useSwapClips.ts` (synced key
  `personas-swap:v1`), screen in `src/components/new-jarvis/PersonasSwapWidget.tsx`, widget id
  `personasswap`.
- **Downloads wait for the PC instead of being lost (Dec 23 2026)** — the owner pastes video links
  from their phone, and the PC route is a `fetch` to `127.0.0.1`, which on a phone IS the phone: an
  open laptop never helped, and the failure was shown once and thrown away. Now the one server door
  (`src/lib/social-import/getVideo.ts`) parks a link it cannot serve, the PC helper drains the queue
  whenever it is awake (`tools/jarvis-bridge/download-queue.mjs`, started by the bridge, which
  re-points its own Startup shortcut), and the finished video lands in Storage. Queue › **Downloads**
  (`src/components/new-jarvis/DownloadsWaiting.tsx`) shows what is waiting, whether the PC is on,
  Try again, Forget and Save it. Every app that already prints the download error now prints
  "it downloads by itself the next time your PC is on" with it, without being changed. Rules and
  retries are pure in `src/lib/social-import/downloadQueue.ts`; a job the lid closed on is handed
  back out after 15 minutes, and a job is dropped after 3 real attempts or 7 days.
- **Forms is a page you can aim (Dec 23 2026)** — every complaint about this tab came from one
  root: the fill button could not be pointed at anything. With two tabs open it read the wrong one
  and answered "there is no form on this page", which reads as a broken button. The tab is now the
  owner's own order of work, with a Feature Rail naming each part.
  - **The one Jarvis chat lives in it.** `<JarvisChatPane purpose="forms">` — the shared harness,
    lane `forms` in `src/lib/jarvis-chat/purposes.ts`, never a second chat loop
    (`npm run check:chats` enforces that). Its lane is the fill itself plus the details that would
    have answered the boxes that came back blank; off-lane work (building a site) still runs, it
    just says it is stepping outside the lane.
  - **Tell it a detail and it waits for your yes.** The chat's `profile_propose` tool offers facts
    for the owner's own profile or one of their businesses — a company number, a trading name, a
    mailing address — and each one becomes a card under **Waiting for you** with Keep it / Not that
    (`src/lib/new-jarvis/forms/intake.ts`, `useIntake.ts`, `components/new-jarvis/forms/IntakeQueue.tsx`).
    The chat never writes a profile; the owner's yes does. A second identical offer is dropped, a
    no is remembered so it is never offered again, and a different value for the same label is
    treated as a correction rather than a duplicate. Keeping one writes it through Profiles'
    `applyChanges` with a log entry, so it is undoable in Profiles, and a profile the board does
    not have yet is created on the first yes.
  - **Nothing is filed hidden.** Profiles' `secret` means "hidden until tapped", and a secret row
    is skipped when a form is answered — so a detail filed hidden could never fill the form it was
    given for. Kept details land as plain rows; anything that must never be typed goes through
    `record_capture`, which never sees the value.
  - **Your personal and business profiles are on the page, and they ARE the picker.** One card per
    profile with what it can actually answer — how many usable details, which sections, a few rows
    — and picking one is the confirmation of whose form this is
    (`src/lib/new-jarvis/forms/scope.ts`, `components/new-jarvis/forms/ProfilePicker.tsx`). A card
    reading "0 saved details" says so where the owner is about to press fill, not afterwards. The
    choice becomes `reach` on `resolve`, which DROPS a board row belonging to any other profile:
    pick a business and no other business's details can reach a box on that form.
  - **"Read the form and fill it" asks which page.** Three numbered steps — which page (the real
    list from `browser/tabs`, each row the page's title and host), whose form it is, then fill —
    and the button only turns on once a page is picked, with a line saying which page and which
    profile it is about to use.
  - **Free decisions first.** A leftover box with exactly one plausible saved detail is a yes/no
    question, not a multiple choice, and the free decision model (`respan/span-01-lite:free`)
    answers those at no cost; only a box with rival candidates goes to Jev, which is paid. Both
    rounds start together so free costs no latency, a no or an unsure falls through to Jev so
    quality cannot regress, and `/api/jarvis/forms/match` answers with `passes: {free, paid}`.
    `SHORTLIST_FLOOR` is measured, not chosen: a real leftover's top overlap score is around 0.25.
  - **A named box reaches the board too.** Found while filling a real form: `resolve` consulted the
    Profiles board only when the catalogue had placed NOTHING, so "Home address", "Email" and
    "City" — boxes the catalogue does name — came back "nothing on file" while the answer sat on
    the profile card just picked. The board is now the last pass in both branches, scope filter and
    all (`resolve.ts`, two tests). On the test form that took "not known" from 4 to 3 and filled
    the address.
  - **Every failure here is logged and said in plain words.** Each catch in `useFormAssistant`
    calls `reportCaught(e, "forms/<step>")`, so a fill that goes wrong is in Site errors rather
    than only on screen; and the bridge's "No open tab tab_2" — true, and useless to the owner —
    is translated to "That page is not open any more. Press Check again and pick it from the list."
  - **A section anchor no longer loses the tab.** The rail writes `#forms-fill`, which is not a tab
    name, so a reload used to land on the Dashboard with the owner's page gone. The hash router in
    `NewJarvis.tsx` now falls back to the part before the first dash when the whole hash is not a
    tab, which fixes every future rail as well.

- **The Router finds the voice models, and says where the disk went (Dec 24 2026)** — the owner
  opened it and half the machine was missing: *"so my router is missing things still like the live
  talking and tts and sts models i have downloaded etc … i want to see all my media storage
  downloads … i want to see where my storage is going u can make the website cooler by adding a
  super cool interactive pie chart with all of storage u are showing inside of the pie chart on
  auto sync so it removes automatically when removed"*. Four folders were invisible and each held
  something in use: `app/postprocessing` (Seed-VC's speaker encoder — a `.bin`, and the whole
  speech-to-speech lane), `C:\dev\livetalking` (Wav2Lip, the talking face — not a Pinokio app, so
  nothing was going to find it), the Hugging Face cache (Phonon, Jarvis's own speaking voice) and
  the PyTorch cache (the face finder the lip sync needs). `tools/jarvis-bridge/inventory.mjs` now
  reads `.bin` — the 8 MB floor was always what filtered tokenizer data, never the extension list
  — gives each root its own `depth` because a cache is four folders deep before a weight, and
  counts a blob that several folders point at once. `src/lib/new-jarvis/inventory.ts` gained the
  kind **voice**, with the three jobs named apart (text to speech · speech to speech · live
  talking) plus rules for Whisper, face finders, MMAudio, RIFE and upscalers, so the next download
  of those kinds is recognised rather than listed as unknown. **Where it all goes** is a new Router
  face (`src/components/jarvis/router/Storage.tsx`, pure engine + tests
  `src/lib/new-jarvis/storage.ts`): one donut with the total inside it, built from the scan and
  nothing else, so a model deleted off the disk leaves the ring, the bars and the total together on
  the next pass. It counts **both** halves of the disk — the models and the things they have made
  — the second measured by a new bridge route `POST /models/media` (counted, never listed: 629
  renders is a number, not 629 rows; cached a minute because it costs seconds where the scan costs
  milliseconds) and remembered beside the scan in `.pc-models.<uid>.json` so a phone sees it too. A
  slice lifts when read and opens when pressed, ranked bars underneath carry the comparison a pie
  cannot make, the same figures are a table for anyone the colours do not reach, and it names the
  same download kept twice — Phonon is on this disk three times because the cache saved revisions
  instead of linking them. Palette: the chart skill's eight categorical hues, validated against
  this page's own surface (lightness, chroma, CVD separation on deutan and tritan, the
  normal-vision floor and contrast all pass).
- **The Router is now the inventory of this machine (Dec 23 2026)** — it used to be one page
  about money. The owner's question was "what have I actually got", so it is four faces behind a
  Feature Rail: **On this PC** (every model weight downloaded, grouped into the models themselves
  rather than the files they are made of), **Brains** (the same list the chat's model menu offers,
  read from `groupedChatModels` so the two can never drift, plus the ladder), **Tools in use**
  (command-line tools with their real versions, MCP servers that are answering, Pinokio
  generators, and what the PC lets Jarvis do) and **Spend** (the old ledger). Code:
  `src/components/jarvis/router/` (`RouterTab`, `Models`, `Brains`, `ToolsNow`, `Spend`,
  `router.css`).
- **Nothing on it is a list anybody typed** — the PC half reads the disk every 20 seconds while
  the page is open (`tools/jarvis-bridge/inventory.mjs` → `POST /models/inventory`), the meaning
  is worked out purely in `src/lib/new-jarvis/inventory.ts`, and the page says out loud what came
  and went between two reads. The owner's test was one sentence — *"i just deleted qwen 2511 from
  my laptop so it would be auto removed from this router app without me saying it"* — and it is
  met by a directory read, which a catalog could never do.
- **The scan is remembered so a phone can see it** — `PUT /api/new-jarvis/inventory` keeps the
  last scan per account in `server_docs`, and the page stamps it "as of 2 hours ago, on LOQ"
  rather than showing it as current. On a phone that stamp is a **band you cannot scroll past**,
  amber while the reading is remembered and green while the disk is being read, with the words
  saying which on their own — "As of 1 min ago on HONEYSUITES · not reading it now".
- **Free versus paid, at a glance (Dec 23 2026)** — the counts, not just a pill per row.
  On this PC says what the lot costs: *nothing, every one runs on your own card*. Brains counts
  the chat's own list into "cost you nothing" (the owner's card, and the plan they already pay
  for) against "billed per token" — 9 and 14 at the time of writing. The Toolbox front door
  carries the same split.
- **How a model runs HERE, never "fits / does not fit"** — `runsHere` in
  `src/lib/new-jarvis/inventory.ts`, against memory the bridge reads off the machine
  (`nvidia-smi` for the card, `os.totalmem()` for the RAM) rather than a number anybody typed.
  Three answers: *fits on your card — quick*, *streams from memory — minutes, not seconds*,
  *bigger than this PC's memory — it will crawl, and may not finish*. It is asked about **one
  checkpoint, never a family's total**: MiniMax H3 is 57 GB on disk but that is eight files of
  which two are alternative 21 GB checkpoints, and summing the folder would have told the owner
  their main video engine cannot run on a machine it runs on every day. WanGP streams layers,
  so a flat VRAM verdict would be a lie — this says what they actually feel, which is speed.
- **"Which model does what" moved into the Router (Dec 23 2026)** — it was Connections › Models,
  and the owner asked why: *"whats all these routers in the models tab in the connections app in
  my jarvis, can u intergrate this into my router app instead"*. Right question — a page about
  what is CONNECTED is not a page about which model runs where. The table itself is unchanged
  (`src/components/jarvis/ToolsTab.tsx`, 29 scanned rows: OpenRouter, Supabase, the Vercel AI
  Gateway, RunPod, Google APIs and the rest, with their call sites), just mounted as the Router's
  third face. `ArmoryTab.tsx` is now a thin wrapper around `Armory` with no face switcher, so
  Connections opens straight onto "What it can do".
- **gflow is on the Router, live (Dec 23 2026)** — the owner's words: *"i dont see my gflow skill,
  its my main image generation tool right now so it should be saved here also"*. It was missing
  because every other list here is built from FILES — weights on disk, binaries on PATH — and
  gflow is a program listening on a port. So the bridge asks it: `tools/jarvis-bridge/services.mjs`
  → `POST /services/list` GETs each known local service's own `/health` with a 2.5 s timeout, and
  Router › Tools in use leads with **Running on this PC**. Read live on 2026-12-23: *"gflow — 611
  of 620 free images left today · falls back to flux2_klein_4b"*. Down is an answer too, and says
  what to run rather than hiding the row — that is how it went missing in the first place. Pure
  reading of the health in `src/lib/new-jarvis/services.ts` (+ 7 tests).
- **A Toolbox front door (Dec 23 2026)** — `src/components/new-jarvis/ToolboxHome.tsx`, the rail
  entry Toolbox › Everything. Four live counts (models downloaded and their disk, brains you can
  pick, connections working, whether this PC is connected) over a rail of all nine Toolbox
  sections, each with its name, what it does and what is in it. Nine tabs and no page saying what
  was in them was why the owner could not see what they owned.
- **Armory is Connections, and two rail entries left** — at the owner's ask: Toolbox › Armory is
  now Toolbox › **Connections** (the tab id stays `tools`, because `#connections` already belongs
  to Profile › Connections and taking it would have broken every link to that one), and **Site
  errors** and **Architect** are off the side panel. The crash log itself is untouched — every
  page still reports to it and Claude Code still reads it with the `site_errors` connector tool;
  what went is the rail entry. `#armory`, `#architect` and `#site-errors` all still land
  somewhere real.

- **Starred apps as promo posters (Dec 17 2026)** — `src/components/new-jarvis/Posters.tsx` +
  `posters.css`, with the pure half in `src/lib/new-jarvis/poster.ts` (tested). The first starred
  app is a 16:7 **billboard** — title at up to 64px, the app's category and when it was last
  opened, and its paste box laid over the art with the real `@magicui/border-beam`
  (`src/components/magicui/border-beam.tsx`, cyan `#3be3ff`) running round it. The rest are 2:3
  **spines** in a four-across grid, each with a compact box.
  - **The art is drawn, not painted**, and this is the point rather than a shortcut: no app in the
    catalog has a picture, every one has two hues and an `iconStyle`, so a poster can exist the
    instant an app is starred — which is what "for every starred widget added from now on" needs.
    Each `iconStyle` has its own figure in CSS (`.pm--orbit`, `--rings`, `--pulse`, `--waves`,
    `--mesh`, `--aurora`), over layered hue gradients with a grid and grain.
  - **Painted key art beats drawn art where it exists** (`PAINTED` in `poster.ts`). Cook Connect
    and Viral Studio Content are painted; every other app keeps the drawn art, so the set can be
    painted one at a time and a newly starred app is never a blank card.
    - **Two cuts, not one cropped.** `posterArt(project, "wide" | "tall")`. A 16:7 billboard
      cropped to a 2:3 spine keeps a seventh of the picture, so each shape is composed and drawn
      separately: `public/posters/<slug>-{wide,tall}.webp`.
    - **Made free, locally**, with the `promo-poster` skill — Flux 2 Klein on WanGP through
      `tools/wangp-image/server.mjs` (~18s a picture once warm), three seeds drawn and one kept,
      about 70 kB each as webp. No paid image model is used for these.
    - **The title is never in the picture.** Diffusion models mangle letters; every prompt ends
      `no text, no letters, no logo` and leaves a named empty corner that the CSS title lands in.
    - **The billboard's picture loads eagerly** (`fetchPriority="high"`) because it is the page's
      largest element; the spines stay lazy.
  - **An app that takes no links** still gets a poster; it says "Opens the app — takes no links"
    where the box would be, so a poster never looks half-built.
  - **The box lives in exactly one place.** `dropLivesOnPoster` is the rule: starred → on the
    poster; not starred → back in its own widget (`Deck.tsx` gates the Cook Connect and Viral
    Studio slots, and passes `showDrop` to the YouTube widget, which keeps its newest-four strip
    either way). Starring an app therefore moves the box, and never takes it away.
  - **One box, three sizes** — `LinkDrop`'s `size` prop (`widget` · `board` · `spine`). The
    reading, the ceiling and the confirm popup are identical in all three; a spine hides the
    "where it goes" line to stay compact but never hides an error note.
  - **On a phone** the billboard's art goes 5:4 and its words move below it, and the spines become
    one 16:9 card per row.
- **The homepage (Dec 16 2026)** — `/` redirects to it (`src/app/page.tsx`, `JARVIS_HOME` in
  `src/lib/nav.ts`) and it is the Dashboard's first pane (`DashboardPanel.tsx`, pane id `deck`,
  labelled **Home**). App plugins is still a tap away in the rail and is still where an app's back
  button goes — "back" out of an app means the shelf it came from.
  - **Link drops.** `src/lib/new-jarvis/linkdrop/destinations.ts` is the registry of apps that take
    a pasted link, and `src/components/new-jarvis/LinkDrop.tsx` is the box and the popup. Three
    beats every time: the link is pulled out of whatever was pasted (share sheets paste a sentence
    around it), the DESTINATION APP'S OWN reader is called, and a popup shows what came back with
    the one choice that app needs — Viral Studio's four categories, Cook Connect's screen.
  - **Where "Keep it" writes** is `saves` in the registry, and the popup says which in words.
    Viral Studio and YouTube videos save in the popup through the app's own functions
    (`addClip`/`saveBoard`, `useLibrary().save`). Cook Connect opens its real Add a recipe with the
    link in it, because its save needs its cookbook, its Supabase session and its "Recipes found"
    tray — a second way to write a recipe is the one that would drift.
  - **Every reader has a ceiling** (`READ_MS`): a route that hangs leaves the popup opening on what
    the address itself says, rather than a box stuck on "Reading…".
  - **Drag to rearrange.** `src/lib/new-jarvis/widgetOrder.ts` (pure, tested) with the order saved
    in `jarvis-widgets:v1` and synced. The widgets are placed with CSS `order` rather than
    re-rendered in sequence, so a drag never unmounts one — a half-typed link survives it.
  - **Starred apps** were tiles carrying the catalog's own `AnimatedIcon`; since Dec 17 2026 they
    are the promo posters above, and the tile row is gone.
- **A model on your own graphics card (Dec 16 2026)** — the chat model menu gained a fourth
  group, "On your own GPU · free". It asks through the PC bridge (`brain/local`,
  `brain/local/list`), NOT Bionic directly: Bionic sends no CORS header at all, so a tab cannot
  reach 127.0.0.1:1235 however right the address is. The group holds whatever GGUF models are
  installed in
  Bionic (LM Studio, renamed in Dec 2026) — the two curated entries lead with their own reasons
  to pick them, and anything else Bionic reports is listed after them (`localModelsToShow`), so
  installing a third model needs no code change. Whether a discovered one can be shown a picture
  comes from Bionic calling it a "vlm", never from a guess. They cost nothing, refuse nothing and send nothing off the
  machine. Wired like the Claude-plan pick because it has the same shape: this server cannot
  reach `127.0.0.1`, so the browser does the asking (`src/lib/new-jarvis/localLlm.ts`) and
  `provider.ts` refuses to bill OpenRouter for a `local:` id. The brain ladder gained a `local`
  rung that disappears whenever Bionic is not answering, so a shut PC steps down to the cloud
  instead of ending the turn, and the group hides itself entirely wherever the server runs the
  call. A pill on the group header says whether Bionic is reachable and what is loaded, read
  from its native `/api/v0/models` — the OpenAI-compatible `/v1/models` carries no load state,
  so reading that one reports every model as cold while one is answering. The models cannot be
  deployed: they are 2.7 GB and 18.3 GB of GGUF on one laptop's GPU, and a Cloudflare Worker has
  neither a GPU nor a route to that machine.
- **Undo after a save (Dec 9 2026)** — the interview and the capture sheet both leave a bar
  saying what was kept, with an Undo beside it. It is built on the profile tree's own write
  marks (`undoWrite`), so it puts those fields back and leaves anything written since alone; a
  snapshot would have thrown that away. Anything that landed somewhere with no inverse (a
  person, a folder) is named on the bar as staying. A bar, not a toast: realising you ticked the
  wrong card takes longer than a toast lasts.
- **How sure Jarvis is, on every AutoFill row (Dec 9 2026)** — the confidence was computed on
  every row from the start and shown on none of them, so deciding whether to approve meant
  opening "Why this answer" first. Each row now carries a word ("Certain", "Fairly sure", "A
  guess", "Needs a look"), a bar and the number (`sureness` in `src/lib/new-jarvis/forms/
  resolve.ts`, pure and tested). The bands match `statusFrom`, so the badge and the status pill
  can never disagree.
- **Who the conversation is about (Dec 9 2026)** — an "About" picker in the chat composer
  (`src/lib/capture/focus.ts`, pure and tested). It is a DEFAULT, never an override: a fact the
  detector attached to a named person still goes to that person, and the focus only fills in the
  blank — a fact aimed at nobody. It also moves that profile to the top of the capture sheet's
  destination list. Per device, because the phone in your pocket is having a different
  conversation.

- **Forms has a tab, and the extension can watch a site (Dec 15 2026)** — the capability was
  finished and reachable from nowhere: the only screen that ever carried the extension's install
  button was the old Record tab, which was removed when the Life Record became the Profile, so the
  extension could not be put into a browser and the facts it captured had nowhere to be confirmed.
  Now: **More › Toolbox › Forms** (`src/components/new-jarvis/FormsTab.tsx`, tab `forms` in
  `NewJarvis.tsx`), with a count on it in the More sheet when captures are waiting.
  - **It is not the Record tab coming back.** The Life Record is still the Profile. What lives on
    this tab is the ACT of filling something in: the extension and whether this browser has it
    (`RecordSetupPanel`, "Set up in one click"), what it has captured waiting to be kept or dropped
    (`RecordCaptures`), and a button that runs the Form Assistant over the page on the PC.
  - **It publishes the fill snapshot on open.** The extension types from a server-side snapshot of
    the non-sensitive half of the record, and the only code that ever published it went with the
    Record tab — so the extension was filling forms from whatever was true the last time that tab
    was used.
  - **"Watch this site" (extension 1.3.0)** — an application is rarely one page and nobody
    remembers to press Save on each of them. Pressing it once on a site asks Chrome for that one
    origin and registers `watch.js` for `https://<that host>/*` and nothing else
    (`extension/jarvis-record/background.js`); every answer typed there is then saved as you go,
    on the pages that follow too, until it is switched off. There is no wildcard in it: the
    watched list lives in that browser, and a message claiming to come from a watched page is
    checked against the list before anything is sent.
  - **Watching changes who presses Save, not what is allowed.** `watch.js` reads fields through
    `content.js`'s own readers, so passwords, hidden inputs, file pickers and CAPTCHAs stay
    invisible to it; the matcher still runs first, so a value with no Record field — a card
    number in an unlabelled box — is dropped in the service worker rather than posted; nothing
    enters the record without the owner keeping it, and watched captures say `watched` on the row
    so a fact that arrived unasked cannot look like one they sent; and it submits nothing, because
    there is no code in it that presses anything.
  - **A watched site's repeat saves replace each other.** `receive()` in `inbox.ts` already
    replaced a site's waiting capture rather than stacking, which is what makes typing, tabbing
    back and correcting an answer end as one capture holding the finished form.

- **Jarvis fills in forms (Dec 9 2026)** — a "Fill a form" chip in the chat composer, a
  `form_fill` tool the chat can call itself, and a review panel down the right of the surface
  (`src/components/new-jarvis/FormAssistant.tsx`, logic and tests in
  `src/lib/new-jarvis/forms/`). It uses what is already here: the browser is the existing
  jarvis-bridge tab, the element picking is the existing JEV fast lane, and the answers come from
  the Profile tree and the Life Record — no second store of personal information was created.
  - **It reads the page, it does not guess at it.** `browser/fields` (new in
    `tools/jarvis-bridge/browser.mjs`) returns every box with its label, its `autocomplete` token,
    its fieldset legend, its options, its `maxlength` and whether the page says "Step 2 of 4".
    A radio group arrives as one question with its members as the options.
  - **Four passes, cheapest first** (`forms/match.ts`): boxes that must never be filled are
    dropped; then a mapping this site has confirmed before; then the page itself — the HTML
    `autocomplete` token, the exact label, a long alias list, then word-overlap scoring; and only
    what is still unplaced goes to JEV, in one batched decision call, with "none of these" always
    on offer and the answer discarded below a confidence floor.
  - **Six statuses, in words, not colours**: confirmed · likely · needs you · not known ·
    two answers on file · never typed. Every row expands to say which field it came from, who
    put it there and when.
  - **Three modes, three labelled buttons**: Safe auto-fill (fills what it is sure of, then shows
    you), Review first (nothing typed until approved — the default), Manual assistance (only
    what you have already confirmed; you finish the rest).
  - **It checks the page took the answer.** After filling, `browser/verify` reads the boxes back;
    a value the page silently threw away is reported as a failure and handed to the owner, so the
    count of what was filled is the count of what is actually in the form.
  - **It remembers the site, not the answers** (`forms/memory.ts`). A verified mapping of
    "this box on this page" to "this field of mine" is kept, and a rejected one is remembered as
    "nothing goes here". The form is read again on every visit regardless.
  - **A disagreement shows both answers.** Where the Record and the Profile hold different
    values for the same fact, the row puts them side by side — each with its value, its source
    and a "Use this one" button — and fills nothing until the owner picks. Showing only where
    the rival came from, which is what it did first, names the disagreement without showing it.
  - **It is listed where capabilities are listed.** A "Filling in forms" tile in Toolbox ›
    Armory says what it lets you do and what is lost without the PC (since Dec 15: that the
    extension still does it in your own browser), and the Jev decision point
    is registered as wired in `src/lib/new-jarvis/decisionPoints.ts`, so the self-audit stops
    proposing it as missing.
  - **It offers to keep what you type.** An answer the owner supplies in the panel becomes an
    offer to save it to the right place — a Record field, a new work-history entry, a Profile
    fact — and nothing is written until they accept. Where the new answer disagrees with
    something already on file, both are shown side by side and the owner chooses.

- **It notices facts in a conversation and asks once (Dec 8 2026)** — anything durable the owner says
  in Jarvis's chat, or in a Claude Code session, is proposed to their record in ONE popup
  (`src/components/capture/`, logic and tests in `src/lib/capture/`).
  - **The gate runs first, free.** `gate.ts` scores a turn before any model is called: an assertion
    about their life passes, build talk and acknowledgements do not. This is why the feature can be
    left on during a coding session without costing anything or proposing "wants a popup" as a
    preference. 24 cases are pinned in `gate.test.ts`.
  - **Four verdicts, borrowed not reinvented** — `new`, `adds`, `conflict`, `same`, with the
    normalisation from `lib/jarvis/record/diff.ts`, so `$15/yr` and `15 USD per year` are one price
    and a repeated mention is collapsed behind "already knew N things". New and adds are pre-ticked;
    a conflict never is, and shows what it would replace. An ambiguous date (03/04 vs 04/03) is
    deliberately called a conflict rather than a match.
  - **Three destinations, named in the owner's words** — a Profile-tree folder (shaped by a pack), a
    person or business on the Profiles board (a subscription lands as an *account*, which is the only
    shape that can carry a renewal date), or a folder note. Every row has a destination picker.
  - **Cancellations end a fact instead of adding a second one.** `close_profile_account` and
    `closedDate` were added to Recall for this: a cancelled subscription is greyed, not deleted, so
    what it cost is still on file.
  - **Credentials cannot be captured, by construction.** `scrub.ts` strips them before anything is
    sent, and `detect.ts` drops any proposal whose label *or* value looks like one — there is no
    secret field for one to land in. `capture.test.ts` plants one and fails if it survives.
  - **Claude Code sessions ask through a queue, never a write.** `scripts/capture-hook.mjs` (a
    `Stop` hook) posts the owner's own typed turns — not the assistant's, not tool output — to
    `/api/jarvis/capture/inbox` with the memory connector's existing token. The hub queues them;
    only the owner's browser writes. `hookParity.test.ts` fails if the hook's scrubber ever drifts
    from the app's.
  - **Judging happens in the browser, on purpose.** The detect route is told only the NAMES of what
    exists so it can aim a fact at the right folder; the values never leave the device to be compared.

- **Video Studio is one production hub (Nov 30 2026, picked from three mockups: 2, "Command deck")** —
  Studio › Video Studio has six sections in one shell (`src/components/video-hub/`, rules and tests in
  `src/lib/video-hub/`), each with its own hash (`#studio/workflows` is Home).
  - **Home / Create**: the Studio composer as the command deck, with a picture-backed Workflow dropdown
    (what), Style dropdown (look, the camera deck's own style rail) and a `/` picker for multi-select
    video skills (camera and action workflows, `#` moves, `/` effects in `src/lib/studio/effects.ts`).
    Clash warnings and "goes well with it" come from the same registry rules. Everything the composer
    did before is still there; the camera deck is behind its own button. Home adds the idea reel and
    the week ribbon; the workflow cards stay underneath with their registry status.
  - **Channels are Personas Studio's personas**, so there is one set of profile data. Each channel has
    an idea timer (2 h to weekly), batch size, pause-when-full, recurring characters and posting style.
    Ideas are written by `/api/video-hub/generate` and, with every browser closed, by
    `/api/video-hub/tick` (GitHub Actions, beside the posting tick). Approve plans it, save keeps it,
    reject teaches the next batch, create opens it in the deck.
  - **Planner**: the same drafts and posting queue as Personas Studio, across all channels. Idea,
    Planned, In Production, Ready, Scheduled, Published; month, week and board; drag or tap; suggested
    times; the same video can't be scheduled twice to one channel.
  - **Library**: every finished Studio video files itself (record first, then its bytes into the posting
    queue's bucket so it can be scheduled without a second copy).
  - **Analytics**: real posts only, the sample persona's invented posts are left out; what it finds is
    in every idea run.
  - **Registry**: Experimental, Testing, Verified, Approved, Disabled, worked out from evidence every
    time. Verified = checks pass, a real clip was rendered on this PC, AND a vision model
    saw the skill in its frames (`judgeClip`; or the owner chose a video as its proof). Only the owner approves, and
    only approved entries are in the dropdowns, the `/` picker and Jarvis's recommendations.
  - **Jarvis**: the Studio chat is the harness (`get_video_studio`, `get_video_skill`, `video_*` in
    `src/lib/video-hub/tools.ts`); main Jarvis has the same tools. Nothing it does approves, renders
    or posts.
  - New workflows: Faceless short, Action sequence. New styles: Realistic, Stick figure.
- **App plugins is a front door, not a list (Dec 7 2026, picked from three coded mockups: 3,
  "Front door")** — this page is what `/` lands on, and it opened on a 14px heading over a wall of
  11px cards whose only pin control was a 36px star carrying its word in an `aria-label`. That is
  22 controls a visitor cannot read on the page the whole site opens with, which is precisely the
  owner's "features are small and hidden and I have to find them". `src/components/jarvis/
  PluginsTab.tsx` + `plugins-tab.css` now open with a hero (eyebrow "Your front door", a 64px
  weight-300 `App plugins` h1, the count in plain words) carrying the screen's one primary action,
  **Open your Dashboard** — filled amber `#f0873c`, 56px, `data-primary`, wired to `go("dashboard")`
  through the new `onDashboard` prop. Beside it the **Feature Rail** (`data-rail="app-plugins"`)
  says what the page can do in four large tiles: open an app, pin one, search them all, read what
  each does. Every card ends in labelled 44px **Open** and **Pin** / **Pinned** pills —
  `toggleFavorite`, `aria-pressed` and the aria-label are all unchanged, what the pin gained is a
  word and 8px of thumb. A **search box** sits in the grid head, because the rail promises one and
  a rail that names a feature the page does not have is the same lie in a nicer font; it filters on
  an app's name, tag and description and its empty state teaches and clears itself. The page's
  standout and its real component are the same thing: `@aceternity/spotlight`, ported from its
  registry JSON into `src/components/aceternity/spotlight.tsx` (the `animate-spotlight` utility it
  expects lives in `globals.css` and stops under `prefers-reduced-motion`, where the cone stays
  lit). The 22 card thumbnails hold their pose and only orbit on the card under the pointer.
- **The Jarvis chrome came up to the floor with it (Dec 7 2026)** — the shared shell is measured as
  part of whatever page it frames, so the page could not pass while the chrome failed: the rail's
  labels were 9.5px and its buttons 3px apart, "Standing by" was 9.5px, the back link was 31×23,
  Setup was 86×27, the dock's readouts were 11px and the voice orb was a 26px button whose only
  name was an aria-label. Now: `--nj-rail` 68 → 88px with 15px labels and 8px between buttons; the
  orb carries the visible word **Jarvis**; the back link, Setup and every dock item are 44px with
  15px type; and `ChatVoiceButton`'s two controls are 44px pills reading **Talk** / **Stop** and
  **Voice** (the orb is now a mark inside the button, `jav-chat__orb`, so the hit area grew without
  the orb growing). At phone width the live-state pill is hidden — the dock at the bottom says the
  same word and the Setup button must not be pushed off the edge.
- **The hub's front page is gone; App plugins is the home (Nov 25 2026)** — `/` was "Explore the
  workshop", a gallery nobody started a day in, and it was where every app's back button threw you.
  It is now a redirect to `/apps/jarvis?tab=plugins`, and the nine apps it still held (Profiles,
  Smart Shot Videos, Video Studio Arena, 3D Studio, Realtime Lucy, Realtime Agent, 24/7 Queue,
  Friends Night Out, Tap Safe) moved into `PLUGIN_SLUGS` so each kept a front door.
  `src/app/favorites`, the hub grid (`HubHome`, `HubShell`, the v2 carousel) and the bottom nav went
  with it; `/settings` stayed, because Stripe's return URL and the billing emails point at it.
- **Back means back (Nov 25 2026)** — every app's back button was a hard `href="/"`. They now carry
  `data-back`, and one interceptor in the root layout (`src/components/BackNav.tsx`) steps the
  browser back a page instead — but only when this tab has actually been somewhere, so a link
  opened fresh still lands on App plugins rather than on nothing. Jarvis's own top-left reads
  "Apps".
- **Photos and Folders stop filling the browser up (Nov 25 2026)** — the Drive link was a pure
  backup: it copied every photo up and left every photo here, so storage only ever went one way,
  and it ran out. After each backup, `src/lib/dashboard/driveBackup/offload.ts` now frees the
  originals Drive is *verified* to hold — it re-reads each file from Drive (real size, not in the
  trash) and only then deletes this device's copy, biggest first, starting at 60% of the browser's
  quota and stopping at 40%. The thumbnail, the album and the link stay, and opening one fetches it
  back (`fullFile` in `src/lib/recall/files.ts`). Every freed, skipped, failed and restored file is
  written to a ledger (`offloadLog.ts`) with the reason and the Drive file id. The Backups card
  grew a storage meter, a "Free up space now" button and a running total. `offload.test.ts` holds
  the delete rules: nothing unconfirmed, nothing without a recorded size, nothing twice.
- **The Folders / Photos assistant wears the Jarvis harness (Nov 25 2026)** — it was a generic
  support-widget chat: two-sided bubbles, brand-blue, nothing of the console about it. It now reads
  as one column of turns like Jarvis's own chat (`src/components/recall/agent-chat.css`) — your
  words in a cyan/violet bubble to the right, his answer behind a round avatar with his name over
  it in the display face, pulsing HUD dots while he thinks, suggestion chips that lift, and a glass
  chat bar. Its own sheet rather than reused `.njc-*` classes, because that one styles a
  full-screen view with a conversation rail and this is a floating panel.
- **Every Claude twice, on the plan and on the API (Nov 25 2026)** — the model menu every Jarvis
  chat shares (`src/lib/new-jarvis/chatModels.ts`, the picker in Chat, Folders, App Builder, the
  Website Studio, the Redesigner, Client Review and In Queue) now carries the WHOLE Claude lineup on
  both routes, not just Opus: Opus 5.5, Opus 5, Sonnet 5.5, Sonnet 5, Haiku 5.5 and Fable 5.2 on
  *your subscription* (Claude Code on the PC, nothing to pay), and the same six on the *Claude API*
  through OpenRouter (works with the PC asleep, keeps going when the plan is rate-limited). The menu
  is grouped by who pays — "Your Claude plan · on your PC", "Claude API · OpenRouter", "Other
  models" — with the two Claude groups in the same order, so the row above and the row below are one
  model on two bills. Surfaces the server runs alone (In Queue's planner) still hide the plan group
  rather than offer a brain the server cannot reach. `src/lib/new-jarvis/chatModels.test.ts` fails if
  a model is added to one route and forgotten on the other.
- **Photos look: "Cards, people first" (Nov 25 2026, picked from three coded mockups)** — the
  Photos tab uses the Folders card look: an "All › Photos" header with "N photos · N people · N
  to review"; the agent instruction is one line (its example chips show while you type in it);
  the iPhone import panel and the "teach who's who" card became quiet chips ("Get photos from
  your iPhone" opens the full Import now / Autopilot panel; "N of N people recognisable", or an
  amber "Teach who's who" chip with no people yet, or one naming people without reference
  photos). The review queue sits under a **Needs you** heading. A **People** row shows each
  person's face (Profiles faces via `cachedFaces`, else their refs) and how many filed photos
  they are in (by `identityIds`, else name). Album cards show the newest three pictures as a
  cover, who is in them and when they last changed; the hover Edit button is unchanged. (The cards
  became the bento album wall on Dec 4 2026 — see below.)
- **Folders look: "Richer cards" (Nov 25 2026, picked from three coded mockups)** — the folder home
  says what is inside each folder: counts by kind for everything nested under it (notes, files,
  logins, links, to-dos, websites), up to four sub-folder chips you can jump into, and "Updated …
  · <newest item>" (or "N items not backed up" in amber when a Google account is connected and
  some aren't on Drive). A summary line reads "N items · N folders · N levels deep". On screens
  1024 px+ the folder tree is a docked left panel with indent guides (toggle remembered as
  `recall:tree-docked`); on a phone it stays the drawer. The Drive backup card became a quiet
  status chip in the toolbar (dot + "backed up 2 h ago") that opens the full card. An **Ask
  Jarvis** bar under the toolbar (⌘J) sends what is typed straight to the Folders agent and
  replaces the floating launcher while folders are on screen. Pure numbers in
  `src/lib/recall/folderStats.ts` (+ tests).
- **Folders is a RAG agent on the shared Jarvis harness (Nov 2026)** — Ask Jarvis in Folders uses
  the same model pick as every Jarvis chat (`nj.chat-model:v1`, live across chats on the page via
  `jarvis:chat-model`), with a model menu in its header. *Claude · my subscription* goes to the PC
  agent's `/brain/claude` (raw mode, its own JSON); any other pick goes to `/api/recall` with that
  model. Retrieval (`src/lib/recall/rag.ts`): stemmed keyword hits, every item inside a folder the
  question names (any nesting depth), and an OUTLINE of every saved item (title, full path, gist,
  people in a photo) so the model finds things by meaning and asks to `read` up to 6 more items in a
  second pass. Answers name the folder path and list clickable Sources. "Organise this", "put this
  in Trading > Gold Strategies" and "find where this belongs" produce a **Save to Folders** card:
  exact destination step by step (missing folders marked NEW), why, the full text, a picker to send
  it elsewhere — nothing is written until **Save here**. A failed model call now says why (out of
  credit, timeout, bad model) instead of "AI is off"; that notice is only for a server with no key.
  The main chat has `folders_ask` (read-only Folders RAG) and `dashboard_add_note` takes nested
  paths, keeps the note's text (it used to save empty: it read `content`, the tool sends `body`),
  and always asks first on Ask/Trusted/Auto. Profiles' cloud brain follows the same model pick.
- **Folders are in Jarvis's memory (Nov 30 2026)** — every Folders save mirrors its items into
  `jarvis_memories` (source `note`, `external_id` `recall:<id>`) through the
  `app_state_folders_mirror` trigger, so Claude Code, claude.ai, the VPS and `search_memory` find
  them. Logins, passwords, login fields, attachments and profile notes are never mirrored. Memory's
  word search takes a whole question (rare words count most) instead of needing every word.
  `embedMissing` adds meaning vectors after a search. Never refill memory with code chunks: the old
  nightly "Jarvis folder index" job is off, after 30,766 chunks made every search time out.
- **Backups: several Google accounts, real storage (Nov 2026)** — the Drive backup card opens
  **Accounts & storage**: every connected Google account with its email, storage from Drive's own
  `about.storageQuota` (used / total / free, Drive vs Gmail & Photos vs Trash), the backup target,
  last successful backup, last run counts, and tabs for every backed-up file (its real Drive path,
  account, updated), Folders items not on any account, and failed/skipped items. Tokens stay in
  memory per account; the registry (`drive-backup-accounts:v1`) syncs without them. A backup made
  with the old single sign-in is adopted as an account automatically. When the PC agent is up, the
  panel also lists **rclone** remotes with their real storage (`POST /rclone/remotes`, read-only).

- **Camera Autopilot recognises people from Profiles (Nov 2026)** — the people Autopilot can name
  are now the Profiles identities whose face recognition is switched on, matched ONLY against the
  reference photos authorized in each profile (sealed with `IDENTITY_ENC_KEY`, or kept in memory
  only). Pictures in the Images library — a person's folder, an album's reference pictures, photos
  already filed under them — no longer feed recognition or the description that steers it. A
  match at or above the file-by threshold is filed by; one between the thresholds shows **Is this
  Brandy? Yes / No** on the review card (and a flag on the Deck) and is not used until answered;
  below, the face stays unidentified. Filed photos carry `identityIds`, so the picture is tied to
  the person's profile without becoming part of it. The Photos tab's People list shows Profiles
  people as *From Profiles* (edit there); adding someone goes to Profiles. Every chat, the agent
  and the Autopilot chat get the same PEOPLE block (`src/lib/identity`), and each person is an
  `identity` memory for search, the MCP and the harness.
- **Photos › Face recognition (Dec 2026)** — a section above the review queue showing the profile
  photos still waiting on a yes and everyone Autopilot is currently looking for, with the faces it
  compares against. Confirming here writes to Profiles — the one people store — and pushes the new
  templates straight back out, so a photo confirmed in either place disappears from the other. It
  is the answer to "why wasn't that filed under my son?", on the screen where the question gets
  asked (`src/components/recall/photos/FaceRecognitionSection.tsx`, rules in
  `src/lib/identity/enroll.ts`).
- **Names stay current without a reload (Dec 2026)** — rename someone in Profiles on any device
  and an open Jarvis tab follows: the Photos people list, Face recognition, the word tagged on
  their photos and the PEOPLE block every chat is handed. Another tab on the same device lands
  instantly; another device lands when you come back to the tab, or on a slow tick while it is
  visible (`src/lib/identity/live.ts`, `refreshProfiles` in `src/lib/identity/sync.ts`).
- **Ask your photos (Dec 2026)** — a box at the top of the Photos tab that answers "thanksgiving
  with my son" out of the tags, and SHOWS ITS WORKING: every result carries the terms that put it
  there, hovering a result lights the reason that matched it, and hovering a reason lifts the
  photos it brought in. Terms are AND, because that is what the sentence means; when nothing
  satisfies all of them the near misses are shown, labelled as near misses. A word it does not
  know is named back ("I don't know `skiing` yet") instead of being quietly dropped. No model is
  called — the words that matter are a closed set, so it is instant, free and identical on a
  device with no keys (`src/lib/recall/photos/ask.ts`, `AskPhotos.tsx`). It reads the words people
  actually use: "my son" finds whoever is filed as a child, and means ANY of them, not all of
  them in one photo.
- **Occasion tags (Dec 2026)** — the other half of that question. A camera roll records nowhere
  what a photo was taken FOR: the file is IMG_4821.HEIC and the folder is Unsorted. So the Photos
  tab reads it off the picture — against a closed vocabulary of about 27 everyday occasions
  (Thanksgiving, birthday, funeral, basketball, the beach…) plus any word the owner adds, because
  a model asked openly for "tags" returns `family`, `familial` and `family-gathering` across one
  dinner and nothing ever matches again. `none` is a first-class answer and most photos get it.
  Sure reads arrive ticked, unsure ones do not, and nothing is written without a yes — these
  words end up in what Jarvis says out loud, so a wrong one is Jarvis calling a funeral a
  birthday. The live feed IS the progress bar: each row lands when that photo's answer landed
  (Magic UI's Animated List), so a stall looks like a stall. Photos already read are remembered,
  so a second look only costs the new ones (`src/lib/recall/photos/occasions.ts`,
  `occasionRun.ts`, `OccasionTray.tsx`, `POST /api/photos/occasions`).
- **Jarvis knows what the library HAS (Dec 2026)** — the pictures never leave the browser, so
  "do I have any Thanksgiving photos?" would otherwise be answered by a model that has never seen
  them. What travels is the INDEX, not the library: one `occasion` memory per tag — how many, the
  span of dates, who is in them, and where to look — hash-gated, and deleted when its last photo
  is untagged (`src/lib/recall/photos/occasionMemory.ts`, `POST /api/photos/memory`). No pixels.
- **One bar, on every tab (Dec 6 2026, picked from three coded mockups — "Jarvis bar";
  extended to every tab the same day on "yes, all tabs")** — the owner counted four places to
  type on the Photos screen: the shell's "search everything" field, TELL THE AGENT, "Ask your
  photos" and the floating Ask Jarvis button. There is now one, and it is the same one on every
  board: a 46px glass command bar under the heading (`src/components/recall/JarvisBar.tsx`), with
  a Magic UI Border Beam running round it while that board is working — an import, or the agent
  reading an instruction — and not while you type. ⌘K and ⌘J from anywhere land in it, the bar
  owning that shortcut itself so it means one thing everywhere; the floating launcher stays down
  wherever the bar is up, and the shell's search field folds into a small **Search** button that
  still reaches notes, logins and websites the photo bar does not.
  What you type is read by a word list, not a model (`src/lib/recall/bar.ts`, 14 tests), and sent
  to whichever engine can carry it out: a line made of names and occasion words runs that board's
  own free search (instant, no key, offline); a line about "these" is staged for the next import
  and shows as an amber chip beside **Add photos** until it is used or removed; anything that
  changes things, and any question the words cannot answer, goes to the Jarvis agent, which shows
  the change and waits for a yes. The unknown word is the one thing that differs by board, and
  deliberately: Photos has a closed vocabulary, so a word nobody tagged is named back and handed
  to the agent, while every other board takes free text and searches for it.
  **The lanes** (`id`, placeholder, three examples each): `photos` — one card under the bar
  saying what happened and why, the words that found the photos as chips (hovering one lifts the
  photos it brought in) and the album as **Open <album> →**. `folders`, `profiles`, `memory` and
  `folder` narrow the Dashboard in place. `lists` and `calendar` are Jarvis's own panels, so the
  bar sits above them in `NewJarvis.tsx` and narrows the board through a `query` prop
  (`ListsBoard` matches an entry's words, its note and its link; `CalendarTab` matches an event's
  title, place and notes **and the bills on the month grid** — a tab where the events hid but the
  money stayed answers half the question). Reminders and the .ics export deliberately keep the
  full list, so a filter on screen never becomes a filter on what gets exported or reminded.
  No second chat loop anywhere: each bar borrows the one agent the page already has — the
  Dashboard's through `agentSay`, Jarvis's own through `askJarvis` (`npm run check:chats`
  passes).
- **Photos › the album wall: "Glass bento" (Dec 4 2026, picked from three coded mockups)** — the
  even three-across folder grid is now a Magic UI Bento Grid (`src/components/magicui/bento-grid.tsx`,
  ported from the registry; `twMerge` so a caller's span replaces the card's own `col-span-3`).
  The fullest album leads, two columns wide and two rows tall, wearing its newest three pictures
  under a scrim with the occasions on them (birthday, beach, basketball) and the people in them,
  and an **Open album** row that rises on hover; two tiles stand beside it, and the last row
  stretches so the wall never ends on a gap. Its pictures drift, a hairline runs along its top
  edge and an empty album's wash breathes — all `motion-safe:`, so reduced motion gets the same
  wall holding still. Above it: "Albums · N albums · N photos · N tagged occasions" and
  **+ New album**. One column on a phone, hero included.
- **An occasion is a word the owner used as one (Dec 4 2026)** — a photo's `tags` are one flat
  array shared with everything else that tags a photo, a person's name included, so reading the
  occasion vocabulary off "every tag in the library" filed **Isaiah** as an occasion: amber on the
  album wall beside Thanksgiving, and an `occasion` memory of his own in Jarvis Memory. The words
  the owner types in the tray are now written down (`photo-occasion-words:v1`), and the wall, the
  tray and the memory index all read the built-in list plus that one
  (`ownVocabulary` / `rememberWord` in `src/lib/recall/photos/occasions.ts`).
- **Photos › the back catalogue (Dec 2026)** — under that section, one row per enrolled person:
  "Look through the photos already here for <name> — N photos in Unsorted have never been checked
  for them, one AI look each." It never starts by itself, runs six photos per call with a Stop
  that keeps what it found, and reads each picture at full size from this device rather than the
  card thumbnail. Matches are shown with the confidence and the reason; ticking them **tags** the
  photo with the person (it turns up under their name everywhere) and moves nothing. Checked
  photos are remembered, so a second look only costs the new ones
  (`src/components/recall/photos/FaceSweep.tsx`, `src/lib/identity/sweep.ts`,
  `POST /api/identity/face-sweep`).

- **One brain, no dead ends (Dec 2026)** — which brain thinks is now decided in one place,
  `src/lib/jarvis-brain`: the owner's Claude plan on their PC, and a cloud model through
  OpenRouter, as two rungs of a ladder. A rung that fails is a step DOWN with one sentence
  attached, not the end of the turn, and the sentence shows under the block (`Block.note`) while
  the turn is still running. Both rungs get the same instructions and the same tool list — the
  chat's route hands them over on `prepare: true`, which needs no key — so a step down changes who
  answers and nothing else about the job. The chat used to try the plan only when the PC was OFF;
  a PC that was ON but whose Claude was not signed in threw *"Claude isn't signed in on this PC"*
  at the owner and ended the turn with a working cloud brain one call away. `/api/jarvis-brain` is
  the cloud twin of the agent's `/brain/claude` — same inputs, same outputs — so any page can ask
  Jarvis for words with `askJarvisText` and get the whole ladder for free.

- **A free rung at the bottom (7 Dec 2026)** — the ladder's last rung is now a FREE model
  (`FREE_BRAIN_MODEL`, `nvidia/nemotron-3.5-super-vl:free`), run through the same route with the
  same system prompt and the same tools, so a turn cannot run out of brains. Two rungs were not
  enough because both cost something: the owner's PC sign-in had expired with no refresh token AND
  their OpenRouter balance had gone negative, within the same minute, and the chat answered
  *"Neither brain could answer"* while eleven free models were answering fine. The site router
  gained the matching rule: when every planned model refuses over MONEY (401/402) it drops below
  its own rank to a free one, and never when the request itself was refused, because a weak answer
  to a hard question reads as a success and a 400 must fail where the caller can see it. A missing
  key is deliberately not money — that keeps naming the key.

- **Picking your own plan never bills OpenRouter (7 Dec 2026)** — *Claude · my subscription* is
  pinned above all 361 models in the hub's own model menu, from the same list the chat's picker
  uses. The plan itself is browser-only (the agent's token lives in a tab, so the server cannot
  reach 127.0.0.1), so what the server owes the pick is the other half of the promise: the id is
  never sent to a provider, the paid fallbacks behind it are never reached, and the free chain
  takes those calls instead. `modelId()` had to learn the value as well — the menu offered the plan
  and the settings route answered 400, so the one pick that costs nothing was the one that would
  not stick.

- **The agent stops claiming a brain it hasn't got (7 Dec 2026)** — `/health` used to answer
  `brain: true` whenever the Agent SDK was installed, and said so in its own comment. It now
  reports what the last real attempt proved, with `brainWhy` in the agent's own words, and
  `planBrainReady()` is the single rule four call sites were each getting wrong by asking only
  whether the agent was up and paired. An expired sign-in is told apart from never having signed
  in, because they have different fixes: the Claude desktop app refreshes auth through its own
  host process and never writes `~/.claude/.credentials.json`, and a terminal the Claude app
  opened inherits `ANTHROPIC_*` variables the agent strips on purpose — so it has to be a NEW
  terminal, then `/login`.

- **The uncensored pair answers instead of answering with nothing (7 Dec 2026)** — the two
  OrcaCyber models the owner pays OrcaRouter for (DeepSeek V4.1 Flash Abliterated, Kimi K3.1 Pro
  Abliterated) were listed in all four model menus and would have replied to every one of them
  with an empty bubble. They think by default and pay for it out of `max_tokens`, and this chat
  caps a turn at 1,600 — measured raw on OrcaRouter, a capped call came back with `content: ""`
  and the whole budget in `reasoning_content`. Reasoning-off-when-capped was already the rule for
  the pinned vision and audio readers; a model named BY HAND, which is what every menu does, never
  reached it (`thinksByDefault` in `ai/models.ts`). Both now answer through `/api/jarvis-brain` at
  the real cap, tool calls included. `ai/menus.test.ts` is the standing guard: it holds all four
  menus — this chat, the hub picker, Client Review's brief writer, the Studio's film chain — to
  offering the pair and to naming them something the owner can find by searching *abliterated*. A
  new menu is added to that list, which is what makes the owner's rule outlive this commit.

- **One chat, a purpose per page (Dec 2026)** — the owner's rule: *"there should be 1 unified chat
  harness that does everything, but all pages can have a different purpose … the video studio's
  chat is versatile with video requests because that's what it specializes in … but the chat should
  be powerful enough to create websites and push to GitHub. It won't on video studio, because
  that's not its purpose — but it HAS the capabilities."* So a **purpose**
  (`src/lib/jarvis-chat/purposes.ts`, pure) is a lane, never a smaller agent: `main`, `video`,
  `website`, `library`, `bills` and `notes` each carry a title, a placeholder, the jobs they reach for first, and the
  tools that count as in-lane. The tool list, the brain ladder and the gates are IDENTICAL on every
  page. What a purpose changes is the opening instruction — which the route folds into the system
  prompt, and `prepare: true` carries to the PC's Claude too — and that an off-lane **act** stops
  and asks (`RunInput.offLane` in the runner; off-lane reads are not gated, and full access is still
  the owner's own switch). The instruction says both halves out loud, because a model told only the
  first half starts refusing: *"off-lane here, not forbidden"*, and *never tell them something is
  not what this chat is for*. A pane borrows the ONE agent through `askJarvis` (`AskRequest.purpose`)
  and `liveChat` rather than growing a second loop.

- **The website library asks through the harness (Dec 8 2026)** — the Websites tab's "Ask Jarvis"
  used to post to `/api/websites`, which called the AI provider itself. That was a second harness,
  and it failed the way every second harness here has: one rung, no step-down, so a provider having
  a bad minute ended the turn with the owner's own Claude plan sitting idle. It also meant a chat
  called *Ask Jarvis* could only ever read the library — ask it whether a saved shop still ships to
  Ohio and it had nothing to look with. Now the pane **borrows the one agent** through `askJarvis`
  + `liveChat` on its own new `library` lane (find a saved site, why it matches, what I've saved
  for X, **check it's still live**, open it), so it has the web and the browser tools and shows the
  agent's step ledger and gates in place; where no agent is mounted it asks through the one door
  (`askJarvisText`), which gets it the ladder and the step-down note. The words are pure and shared
  (`src/lib/websites/ask.ts` + tests): the system prompt is the lane's own `purposeNote`, the
  shortlist is still built on device by the search box's own ranking rule, and a borrowed answer's
  site cards are matched off its prose by domain then by whole-word title — deterministic, no second
  model, and a key the model invented is dropped rather than drawn as a card that opens nothing.
  `/api/websites` stage `"ask"` is now retrieval only: it runs the pgvector pass and returns KEYS,
  because the embeddings live there and retrieval is not a brain. `library` and `website` are one
  letter apart and do different jobs, so a test asserts the difference: the library finds and looks,
  the website lane builds and ships.

- **Jarvis wakes up when you open the site (Dec 2026)** — `src/lib/jarvis-chat/wake.ts` plus
  `JarvisWake` in the root layout ask, once a tab and 300 ms after paint, whether there is a brain
  at all: the PC's agent (`probe`, which pairs itself) and whether a cloud key exists
  (`GET /api/jarvis-brain`). The answer is cached for a minute and shared by every pane, so five
  chats are not five probes of the same PC. It stays SILENT whenever a turn would work — one brain
  asleep is not news, the ladder says so on the turn it steps down — and speaks only when nothing
  would answer, before anything is typed. A cloud check that comes back anything other than 200 or
  503 is treated as "can't tell" rather than "no", so a page that is not the owner's never shows a
  wrong warning.

- **The shared chat pane (Dec 2026)** — `src/components/jarvis-chat/JarvisChatPane.tsx` is the one
  pane any page mounts: header saying which brain answers, the lane as chips before anyone types,
  the step ledger dealt in as each step lands (`@magicui animated-list`), gates answered where the
  owner is standing, and a composer whose border lights (`@magicui border-beam`) ONLY while a step
  is really running — a beam that is always on says nothing. With no agent to borrow it files the
  job in In Queue and says which folder, rather than pretending someone is listening. `JarvisChatDock`
  is the collapsed form, mounted only on sections with no chat of their own: Video Studio's Planner,
  Library, Analytics and Registry get it; Home and Create already have the deck's chat and do not
  double up.

- **The harness is enforced, not requested (Dec 2026)** — the owner's rule: *"make sure that this
  harness is used for all future chat bots in my jarvis apps."* A line in a document does not do
  that, so `npm run check:chats` (`scripts/check-chats.mjs`) sits inside `npm run verify` and fails
  the build on the three signatures of a second harness: a file calling the PC agent's
  `brain/claude` route by hand, a chat mounted with a lane nobody registered, and a chat component
  that posts to an API without going through a door. Every failure prints the fix — which door to
  use, where the lane goes — because a check that only names the failure gets worked around. Both
  exception lists live in the script WITH A REASON each (`MAY_CALL_BRAIN`, `NOT_A_JARVIS_CHAT`), so
  the list is something that can shrink rather than something that quietly grows. `O8` in the
  Backend checklist carries the same rule into every build brief, and the `jarvis-chat-harness`
  skill carries it to the owner's phone and VPS, which a file in this repo cannot reach.

- **The lanes the older chats joined (Dec 2026)** — the Studio chat (`jarvis/ChatTab.tsx` →
  `/api/jarvis/chat`) now sends `purpose: "video"`, and that route folds `purposeNote` in at the
  HEAD of its context, before the 18,000-character block that would otherwise truncate it away.
  Website Studio's site workspace mounts the dock in the `website` lane, owner-only — its Chat tab
  is a list of edit REQUESTS rather than a chat with a brain, so the dock adds a door instead of a
  second chat, and GitHub, Vercel and the database are in-lane there rather than a question.

- **What the pane shows of itself (Dec 2026)** — the header is a `@magicui magic-card` whose
  spotlight follows the pointer in the lane's own accent, so which chat you are in is felt rather
  than read; and while the wake is still asking, the brain label is `@magicui animated-shiny-text`,
  settling to plain words the moment one answers. That shine is plain CSS in
  `animated-shiny-text.css` rather than the registry's Tailwind utilities, because the hub's theme
  lives in one `globals.css` that several sessions edit at once.

- **The Bills tab shows YOUR bills, never the examples (9 Dec 2026)** — the owner opened their
  calendar and found a bill called "Holiday Market booth" they had never heard of, their car
  payment sitting in next month, and most of their real bills missing. One line did the first two
  thirds of that: `loadProfiles` in `useBills.ts` fell back to `seedProfiles()` whenever the real
  blob was absent or had not arrived, and the fallback REPLACED the profiles tree rather than
  adding to it — so the demo rows showed and the owner's own profile bills did not. The same
  fallback sat in `chat.ts`, which is worse, because that one SPEAKS: asking Jarvis what was due
  could have it read a stranger's market stall back as the owner's. Both now return
  `emptyProfiles()`. A tab that says nothing is due can be believed; one showing somebody else's
  stall cannot. The examples still exist behind Profiles' own "restore examples" button, which is
  a choice the owner makes. This was the rule they set when the feature started — *"Do not create
  mock functionality or disconnected demo screens"* — broken by the code that implemented it.
  - **Bills already saved into next month are pulled back** (`repairBills`, which runs on every
    read and writes the clean copy back, so the fix reaches the phone). Correcting `firstDueFrom`
    only helped bills added after the fix; the owner's car payment was already stored as due in
    January. Deliberately narrow, because a wrong repair is worse than none: monthly only,
    exactly one month ahead (the old bug's whole fingerprint), day kept and month-end safe. A
    bill deliberately set five months out, and every quarterly or annual bill, is left alone.
  - **A bill with no due day is named, not hidden.** Refusing it a calendar square is only half
    an answer: a bill that is silently absent is the thing the owner minded most — *"i shouldnt
    be telling u whats missing"*. The calendar now carries a row saying how many bills have no
    due day, naming them, and opening the tab where the day is set.

- **Every bill due on a day is drawn on that day, each one named (9 Dec 2026)** — the month grid
  never listed bills at all. It collapsed them into one summed chip per state, so three bills due
  on the 3rd rendered as a single "$1,735" with the names reachable only through a hover title —
  nothing on a phone. The owner, after several rounds: *"it should show multiple bills on one day
  if there are multiple bills due that day .. like if there multiple bills for the 3rd then all of
  them should be seen on that date."* The calendar events sitting beside them had a row each the
  whole time. Now every bill gets its own row — name, amount, and a colour for paid / late / still
  to pay — biggest first, with no cap: five bills on a day means five rows and a taller cell. The
  summed chips remain in the compact strip, where a row per bill does not fit. `billsByDay` was
  already returning every bill per day and sorting them; only the drawing threw them away.

- **A bill shows on the day it is due, and nowhere else (9 Dec 2026)** — the owner asked three
  times for a $629 "DTF printer payment" to come off the 1st of the month, where it sat in red,
  twice over, for a bill due on the 13th. Three separate faults made it, and the third is why the
  first two kept coming back:
  1. **An invented date was drawn as a real one.** A bill filed in a profile with no due day is
     anchored to the 1st so the list does not lose it. That anchor is a placeholder, not a date,
     and the month grid drew it anyway — then coloured it overdue once it had passed.
     `billsByDay` (`src/lib/bills/view.ts`) now gives no square to a bill carrying `dayGuessed`.
     It is the one place bills become calendar days, so every calendar surface inherits the rule.
     `notices.ts` already held it — *"a date nobody wrote down is not evidence of anything"* — it
     had just never been applied to the grid.
  2. **The chat road never said the day was a guess.** "Add a $629 DTF printer payment" names no
     day, so it got day 1 like a profile bill but WITHOUT the flag, which is how an identical
     bill was held back from one road and drawn from the other. `BillInput` carries `dayGuessed`
     now and `chat.ts` sets it, so both roads say the same thing.
  3. **The day was there and the parser could not read it.** `dayOfMonthOf` required the ordinal
     suffix, so "due on the 13" yielded no day at all. The suffix is optional after a preposition
     now, with a lookahead that keeps "due 12/13/2026" from reading as day 12. A wrong day is
     worse than no day: no day is held off the calendar, a wrong one is drawn confidently.
  Dedupe was the previous answer and it was aimed at the wrong thing — it kept trying to merge
  two copies when the error was inventing the date at all. Both copies now have no day to be
  drawn on, so neither needs merging to disappear.

- **AI Rankings and the rest of Jarvis in Websites (17 Dec 2026)** — the owner: *"ai rankings app
  also?"* Added: AI Rankings (the board and your own tools), Profiles pages (never secret or
  never-for-AI rows), App Builder (live, code, redesign source), Financial Bible suppliers, the
  Toolkit, the Life Record (never sensitive fields) and the 24/7 Queue's connected apps
  (`src/lib/websites/saved.ts`). Sites a source already describes are not sent to AI to be read.
  `check:websites` now also requires every saved key, table and server document in the app records
  to be named in `scripts/websites-stores.mjs`, read or not, with the reason.
- **New sites announce themselves (16 Dec 2026)** — a site that arrives in Websites after the
  first look on this device is marked **New**, animates in (Magic UI Animated List) and wears a
  shine border (Magic UI Shine Border) until it is opened, starred or edited
  (`src/lib/websites/arrivals.ts`). What was already there is treated as known.
- **Money Agent Studio and Trading Studio in Websites (16 Dec 2026)** — the owner: *"add money
  agent studio and trading studio also. . i dont use them much but come on dude."* A money
  agent's campaign page, campaign content and clip sources, and Trading Studio's three terminal
  project pages (never their localhost addresses). Trading was missed because `check:websites`
  only reads `types.ts` files and `TERMINALS` is declared in `terminals.ts` — **the check is not
  proof that every app is covered.**
- **Client sites, personas, and a check that catches the next missing store (16 Dec 2026)** —
  the owner's follow-up to the bills gap: *"yes add client review sites and personas accounts too
  anything else ? this should be looking for new apps etc to see if they should be synced."*
  Two more sources: **client-site** (a client project's `liveUrl`, `previewUrl`, and its repo as a
  github.com address, read server-side in `/api/websites` beside Lists and Memory — a VERSION's
  own `siteUrl` is deliberately left out, being build output superseded within the hour) and
  **persona** (each persona's account per platform, read from the `social-personas:v1` blob;
  posts are left out — a persona has thousands and the library would answer "where is that site"
  with a wall of TikToks). A row now LINKS back to what it came from (`src/lib/websites/origin.ts`,
  pure + tested: a route only where one certainly exists, never a guess), with its own icon rather
  than a folder. **The durable half is `npm run check:websites`** (in verify): it scans every
  `src/lib/**/types.ts` for a field holding a web address and fails the build unless each is
  classified in the script's REGISTRY as `source` or `not-a-website` **with the reason written
  down** — 39 stores, 68 fields, all classified. A new app with an address field now stops the
  build with the question instead of being discovered months later by the owner looking for a site
  that is not there. Judged NOT websites and open to being overruled: AI Rankings (a directory the
  owner reads), App Builder drafts (scaffolding until opened in Client Review), Financial Bible
  citations, Game Studio play routes.

- **A bill's website lands in Websites by itself (16 Dec 2026)** — the owner saved the SimpleFIN
  address on a bill, opened Jarvis › Websites and did not find it: *"it should be set up so any
  new website or app or existing when websites i enter are saved they are automatically saved
  there ... then the auto update is not set up good enough."* The library reads folders, lists,
  memory, the profile and the inbox — **Bills was never one of them**, so an address saved there
  was invisible to it. `bill` is now a source kind and a **SAVED** one (the owner typed that
  address so they could go back to it every month, which is as deliberate as a saved login).
  `src/lib/websites/bills.ts` reads BOTH halves of the bills list through `allBills` — typed bills
  carry `payeeUrl` themselves, profile bills keep it in overrides — so a bill cannot be counted
  twice and a dropped bill cannot come back as a website. The row says where it came from
  ("Bills") and which bill ("Duke Energy · Monthly"). It arrives without a reload: the library
  listens for `BILLS_CHANGED` and re-derives, and `useRemotePull(BILLS_KEY)` brings one saved on
  the phone. Nothing is copied — the library is still a projection, recomputed on every open.

- **Add the website from the calendar — and it saves on a profile bill too (16 Dec 2026)** — the
  link above shipped and the owner saw nothing: *"i just opened my calander and i dont see the
  website to pay my bills ... there should be a place where users can add the website quickly."*
  Two faults, and the second is why the first could not be worked around:
  - **There was no way in.** A bill with no address drew no control at all, so there was nothing to
    press and no sign the feature existed; the only place to set one was the Bills tab's small
    unlabelled wallet icon. Every bill in the calendar's **Bills due** list now carries a
    full-width row of its own — the link when there is one, and otherwise
    **"+ Add the website you pay <bill> on"**, which opens a box right there (Enter or Save to
    keep, Esc to drop it). A bill that has one gets **Change** beside the link. Never nothing.
  - **Saving it on a profile bill did nothing, silently.** `updateBill` maps over `data.bills`,
    which holds TYPED bills only. A bill from Profiles has the id `profiles:<item id>` and is
    DERIVED on every read, so it is never in that list — the write found no bill, changed nothing
    and reported success. Most of the owner's bills come from profiles, so for most bills the
    address could not be saved at all, including through the Bills tab sheet. `payeeUrl` is now a
    field on `BillOverride`, applied by `applyOverride`, and one `setPayeeUrl(id, source, raw)`
    routes by source — typed onto the bill, profile into the owner's overrides. Eight tests pin
    both halves.

- **The calendar's bills carry the link to the site you pay them on (16 Dec 2026)** — the Bills
  tab had the "Pay" link from the start, but the calendar did not: a bill you could see on the
  17th gave you the amount and nothing to do about it, so paying it meant leaving the calendar,
  opening the ledger and finding the row again. The day panel's **Bills due** list now draws the
  saved address as its own full-width row under the bill — *"↗ Pay Electric at duke-energy.com"*,
  naming the site it opens, big enough to hit with a thumb. In the month grid a bill with an
  address gets a **↗** beside its amount, so you can see at a glance which ones are one tap away;
  the square itself is a `<button>`, so the real link cannot live inside it and the arrow sends
  you to the day panel instead. Three rules hold it together:
  - **Only an address the owner saved.** Nothing is guessed from the payee's name — a link
    invented from "Duke Energy" is a link that can send someone to the wrong site to pay their
    rent. A bill with no address shows no link and no arrow.
  - **http(s) only, in one place.** `payeeHost` moved out of `BillsPanel.tsx` into
    `src/lib/bills/view.ts`, because two surfaces now draw that link and the guard has to be the
    same one on both: a `javascript:` or `data:` address saved on a bill is the one thing that
    must never render as something the owner taps without thinking. Four tests pin it.
  - **It says where it is sending you.** The host is in the link text, not just the tooltip, so
    nobody has to trust a bare "Pay" button with their rent.
  Set the address where it was always set: the Bills tab's wallet button on the row.

- **A new bill starts in the month you added it (9 Dec 2026)** — `firstDueFrom` rolled a bill
  whose day had already passed into NEXT month, so adding one on the 8th for the 5th put it
  somewhere you could not see it in the month you were looking at. The owner's rule: *"when a
  bill is added it is updated for the month we are in not the next month ... it can do all month
  after but it starts the month the users asks."* No roll-forward: it lands in the current month,
  past day or not, and repeats from there. Being shown as already due this month is correct,
  because it was. A *named* annual month (`every June 3rd`) still means next June — that is a real
  instruction rather than a default. Two tests asserted the old behaviour and now assert this one.

- **Disconnect a bank, and ask Plaid for Transactions only (1 Jan 2027)** — three gaps found while
  getting the new Plaid Production request ready. *Disconnect.* The consent panel had always said
  "you can disconnect it here at any time" and nothing did. Each bank under **Your bank** now has a
  **Disconnect** button that asks once, ends the link at Plaid (`/item/remove`, which also stops the
  billing), and deletes the saved token, accounts, transactions and the alerts about them
  (`src/lib/finance/providers/disconnect.ts`, `DELETE /api/finance/link?id=`). A bill the bank marked
  paid stays paid but stops quoting the charge. SimpleFIN has no way to be told, so the message says
  to remove it there too. *Bank link.* Plaid asked on 8 Dec 2026 for a Transactions-only request, and
  it refuses a whole Link request that names any product or country the account lacks, so the link now
  asks for Transactions in the US and nothing else. Card due dates stay typed. *Privacy policy.* It and
  the Delete your data page now say what is read from a bank, why, who handles it and how to remove it.

- **A bank Jarvis can actually read: SimpleFIN (8 Dec 2026)** — Bills could match charges to bills
  since November, but only against Plaid's *test* bank: the Plaid Production request has sat
  unanswered since 11 Oct 2025, so the Keys page still shows a Sandbox secret only. **SimpleFIN
  Bridge** is now wired up beside it (`src/lib/finance/providers/simplefin/`), needs no application,
  and covers the owner's three banks — PNC, Navy Federal and U.S. Bank, each confirmed on
  SimpleFIN's own supported list rather than a third-party roundup. Read-only by construction:
  there is no payment endpoint to misuse. Linking is a one-time **setup token** pasted into the
  panel, claimed server-side (`action: "simplefin"` on `/api/finance/link`) and stored encrypted
  like any other access token — the claim is single-use, so it is saved the moment it succeeds. The
  ask names the $15/year SimpleFIN charges **before** anyone connects, because a subscription found
  afterwards is one nobody agreed to, and the Plaid button now says out loud that it is a test bank.
  Three things about this provider were measured rather than read off its docs, and each is a bug
  if assumed: SimpleFIN sends money OUT as a **negative** amount where this app (and Plaid) use
  positive, so every amount is inverted in the mapper; the live error key is **`errlist`**, not the
  documented `errors`, so reading the documented name swallows "one of your banks failed to
  refresh"; and a 90-day request — the documented limit — answers *"exceeds recommended range of 45
  days, in the future this may be capped"*, so history is fetched in **45-day pages** instead. The
  access token is a URL with credentials in it, and `fetch()` refuses those outright, so they are
  lifted into an `Authorization` header (`splitAccessUrl`) — curl accepts such a URL, which is
  exactly why a shell probe passed and the app would have failed every time. A **provider registry**
  (`src/lib/finance/providers/registry.ts`) now decides which provider drives a connection; the sync
  loop used to test `provider !== "plaid"` and walk silently past anything else.

- **Two places to paste a bank token, one set of words (8 Dec 2026)** — the setup token had exactly
  one home, Bills › Your bank, which is the wrong place to look when SimpleFIN has just handed you a
  credential: the owner's answer to "where do I put a key" is **Profile › Connections**, and it was
  the one screen that could not take this one. Connections now carries a **Bank** section
  (`SimpleFinConnect`) with the same consent panel, the same price and the same four steps. It sits
  outside the key list on purpose — every other row there is an env key that lands in `.env.local`,
  whereas this token is spent at SimpleFIN and only the encrypted result is kept, so the footer
  promising "pasted keys go to your .env.local" would have been a lie about this row. The panel's
  markup lives once, in `src/components/jarvis/SimpleFinConnect.tsx`, and Bills mounts the same
  component: two copies of a consent list is two prices and two descriptions of what gets read, and
  the one that drifts is the one somebody acts on. Shipping it also needed **`FINANCE_ENC_KEY` as a
  Cloudflare secret** — it existed only in the PC's `.env.local`, so on the live site `configured()`
  was false and the panel would have refused a token after the owner had already paid for the
  subscription. The deployment's key is the **same value** as the PC's, deliberately: both read one
  Supabase, and two different keys would mean a connection written on one side can never be
  decrypted on the other.

- **Bills as the month list: one line per bill, tick it green (7 Dec 2026)** — the Bills tab was a
  database view of occurrences — sort, show-filter, a "next up" tile, a confirm card on every tick.
  The owner's instruction was the opposite: *"only list them for users once a month when it is due
  and users can make it green when they have paid it."* So the page is now one list of this month,
  and almost everything else came out.

  *The month is the filter.* Sort and the Show chips are gone; ◀ November / January ▶ sit in the
  feature rail with Add a bill and Talk to Jarvis about bills, so the four things this page does
  are four labelled buttons and nothing is behind a menu. The two headings under them are **Still
  to pay · December** and **Paid in December** — a ticked bill moves down rather than changing
  colour in place, which is what makes "what is left" readable at a glance.

  *The tick IS the confirmation.* `BillRow`'s circle writes straight through to `confirmPaid`; the
  confirm card it used to open is gone. That card was the owner's rule — nothing marks itself paid
  — answered twice, and it made correcting a mis-tap a three-press job. The way back is written on
  the row instead: a paid row reads **paid Dec 7 · tap to undo**, and its `aria-label` is "Rent is
  paid — tap to undo". The rule itself is untouched: a date going by still marks nothing, and
  `hub/bill_mark_paid` is still in `alwaysAsk`.

  *A progress ring, and the one piece of good news this screen has.* The hero shows what is LEFT,
  not the total, with `ProgressRing` beside it (2/9 PAID, cyan that turns green at full). When the
  last bill is ticked the list is replaced by **December is all paid. 9 bills, $2,104.28, nothing
  left owing.** — the only thing on this page that is ever celebratory.

  *A Pay link, only when the owner typed one.* `payeeUrl` is saved by hand in the payee sheet or
  through `bill_set_payee`, never derived from a company name: a link guessed from "Spectrum" is a
  page someone could type a card number into. `safeUrl` takes http(s) only and adds a scheme to a
  bare host, so `javascript:` can never reach an `href`; `payeeHost` renders it as "northside.example ↗".

  *A passed day states its date and stops.* `whenLabel` used to count up — "6 days late", "7 days
  late". That is chasing a missed payment, which the owner asked for as its own system and asked
  NOT to be built yet, so a past day now reads **was due Dec 1**, the same tomorrow as today, and
  nothing on the row turns red.

  *Phone first.* At 390px the row drops the amount to its own line and the name WRAPS rather than
  truncating — "Holiday Market booth" had been rendering as "Holiday Market bo…", and the name is
  the one thing on a row nobody can infer from the rest of it.

- **Bills that say something before they are late (Dec 2026, late half switched off 7 Dec)** — bill
  nudges join the Dashboard's Updates feed as their own source, with their own Show / Pop up
  switches, so they also arrive as a system notification. `src/lib/bills/notices.ts` is the whole
  rule, and it is four decisions about not becoming noise:

  *One late row per bill, not per occurrence.* A weekly bill nobody ticked for two months has eight
  unpaid occurrences. Eight rows is a wall, not a notification — so the oldest is the row and it
  counts the rest: "3 unpaid · $180.00 in all". The age shown is the OLDEST one's, which is the real
  age of the problem.

  *A ladder, not a drumbeat.* A bill is news on days 1, 2 and 3 late, then once a week, forever.
  Each rung is its own id, so each pops once and dismissing one buys quiet until the next rung
  rather than for good. Daily-forever is how a feed teaches someone to swipe it away.

  *All of which is OFF since 7 Dec 2026.* `LATE_NOTICES = false` in `notices.ts`: the owner asked
  for chasing a missed payment to be its own system and asked for it not to be built yet, so no
  nudge is ever sent about a bill that went unpaid. The ladder above is kept whole, with its tests,
  behind that one flag and `billNotices(list, today, { late: true })` — switching it back on is one
  word, and re-deriving the rules from scratch would not be. Only the coming-up half runs.

  *A guessed day never accuses.* A bill read out of Profiles with no day written down gets one
  invented (`dayGuessed`) — right for drawing it on a calendar, quite wrong for telling someone
  they are late. Those nudge on the way IN, where the row says the day is not set, and never on the
  way out.

  *Autopay is audited, not reminded.* Telling someone to pay a thing that pays itself is noise.
  Telling them it did not pay itself is the only reason to watch it — so autopay bills get no
  approaching nudge and a late one that says "on autopay — check it went through".

  Coming-up nudges start 3 days out. Nothing is ever news because a date passed on its own: a bill
  the owner ticked, or one a bank charge matched, stops saying anything at once — the feed is
  derived rather than stored, so there is no notification row to go and clean up. That needed one
  fix underneath: `storage` is delivered to every tab EXCEPT the one that wrote, so with the
  Updates feed reading bills alongside the Bills tab, a bill ticked paid went on being nudged in
  the panel beside it. The store now fires `BILLS_CHANGED` on every save, and `useBills` takes a
  `mirror: false` passenger mode so the second reader reads the server's payments without pushing
  the bill list a second time.

- **Bills you can talk to, and a bank that can confirm them (Dec 2026)** — three things that
  belong together.

  *The same bill twice.* A bill could arrive down two roads — typed here, and read out of
  Profiles — and the two copies had different ids, so nothing upstream could see they were one
  bill. `src/lib/bills/dedupe.ts` names a bill by what it IS (name, amount, currency, rhythm, day)
  rather than by its id: an exact match collapses, Profiles wins over a typed copy, and within one
  source the oldest survives, carrying the paid ticks of the copy it replaced. `repairBills` runs
  on every read and writes the clean blob back, so the phone cleans itself the next time it opens
  Bills instead of the owner deleting the twin everywhere. A twin that is only *nearly* the same —
  same name and amount, different day — is not deleted; it is shown in an amber card with "remove
  the 22nd one" and "they are both real", because that one is a judgement, not a bug. The add form
  also refuses a second identical bill and guards its own submit button, which is how the first
  twin got made.

  *A date that did not exist.* The add form built `firstDue` by pasting the chosen day onto the
  month on screen, so picking the 31st in November wrote `2026-11-31`. `occurrences()` compares day
  strings, so `d >= "2026-11-31"` was false for every day in November and the bill VANISHED from the
  month it was added in, reappearing in December. `safeDay()` clamps on the way in and on every
  load, which repairs the ones already stored.

  *Talking to it.* The **Bills** button on the Calendar header opens a sheet over the calendar
  holding `<JarvisChatPane purpose="bills" />` — the ONE harness in its own lane, not a second chat
  (`skills/jarvis-chat-harness`, enforced by `npm run check:chats`). Six tools behind it
  (`src/lib/bills/chat.ts`): list, add, update, remove, mark paid, set payee. It reads a rhythm out
  of ordinary words ("every 2 weeks", "once a year"), never builds an impossible date, never starts
  a repeating bill already overdue, and when two bills could match a phrase it names both and asks
  rather than writing a wrong amount onto the calendar. Two fixes the sheet turned up in the
  harness itself: a borrowed run no longer yanks the owner onto the Chat tab (which unmounted the
  pane mid-run — the other two panes live in their own apps and never hit it), and the pane's gate
  buttons now answer with the block's id rather than the step's, which is why Yes used to do
  nothing at all.

  *A bank that can confirm it.* **Your bank** sits on the Bills tab: Plaid Link loaded on the click
  rather than shipped to everyone, read-only, with the ask written out in plain words BEFORE the
  iframe opens — what is read, that it cannot move money, and that no bill closes itself until you
  say so. The sync (`/api/finance/sync`) matches charges to bills and `applyMatchedPayments` is the
  only writer of a bank-sourced payment, under three rules: evidence or nothing (a `transaction`
  payment without a `txn_id` is refused by a check constraint), consent per bill
  (`auto_paid_allowed`, off by default — a matched charge on a bill that never opted in is
  reported, not applied), and never overwrite what the owner said themselves. A payment carries its
  evidence, so a paid row says which charge closed it and the tick can be undone.
  `finance_bill_payments` is per-occurrence (`unique (bill_id, due)`) and one transaction can close
  at most one bill (`unique (txn_id)`). **Nothing is ever marked paid because a date went by** —
  `hub/bill_mark_paid` is in `alwaysAsk`, the short list of acts that stop the run at every trust
  level including Auto, and it cannot be handed a standing yes. Re-opening a bill is the safe
  direction and runs. Where a provider is not set up the panel says which one and why, and the rest
  of Bills works unchanged. Since 8 Dec 2026 the panel offers **SimpleFIN first** and Plaid second,
  because only SimpleFIN reaches the owner's real banks.

- **Bills, on the calendar (Nov 2026)** — the Calendar has a **Bills** tab beside Month, holding
  every bill Jarvis knows about. Most are not typed here at all: they are read live out of the
  **Profiles** app, so a payment filed under a profile — the girlfriend's car insurance, the DTF
  printer's payment under Northside Prints — is on this tab without a sync step, and editing the
  row in Profiles edits the bill. A row becomes a bill only when it has an amount AND a schedule,
  so receipts and past purchases stay out. Filter pills per profile (plus **No profile**), order by
  date, highest first or A–Z, and a Show filter for what is still owed or only what is late. A
  **$ still to pay** statement leads, the unpaid bills sit under it as confirm cards, and every
  bill is a ledger row. The big grey tick turns green only after a confirm card naming the bill,
  the amount and the day — and the mark is per occurrence, so November's rent says nothing about
  December's. Calendar days carry a small amount chip per state (green paid, rose late, grey still
  coming) in both views, and the day panel lists that day's bills. Bills of your own are typed with
  **Add a bill**; a profile bill whose due day was never written down says "day not set" and can be
  corrected here without touching Profiles, and one that was never a bill can be taken off the list
  while its row stays in the profile.
- **One voice for the whole hub (Nov 2026)** — the always-listening voice no longer lives only in
  Chat: it is mounted once in the root layout (`src/components/voice/VoiceProvider.tsx`), keeps
  listening across pages, and lives INSIDE the chat it is talking to (Jarvis itself keeps its
  reactor for the same voice). "Jarvis, …" goes to the chat or harness thread in
  use — Jarvis chat, Profiles, an open harness thread, a running build (Client Review / Website
  Studio), App Builder, Website Studio drafts, the Dashboard agent — and the answer is read back
  (a harness's answer when its turn finishes, or the gate it stopped at). With no chat on the
  page it types into the box you were in, and with no box it opens Jarvis and runs it here.
  Owner pages only, never inside a frame, only the visible tab listens. **Only pages that have a
  Jarvis chat or harness thread have a microphone at all (Nov 2026)** — the floating orb that used
  to put one in the bottom-left corner of every other owner page is gone (owner: "there is a
  microphone in every app on my jarvis, you can remove this; this is only for apps with a jarvis
  chatbot harness"), and with no chat on the page nothing listens even with Hands-free left on.
- **Start / stop, not always listening** — nothing listens until you tap a chat's voice button: it hears ONE request, answers, and switches the microphone off by itself; **Stop** cuts
  listening and speaking at once. Always listening for "Jarvis" is **Hands-free**, an opt-in
  switch remembered on this device (Jarvis's "Wait for the name" is the same switch), so it
  never picks up a conversation in the room and starts a task.
- **The 3D agent and its world are gone (Dec 15 2026)** — owner: "can u remove the 3d agent. its
  slowing my website down and it doesnt work correct". The Three.js avatar, the 3D | Real switch,
  the World switch and Bigger/Smaller, the scene director (`/api/new-jarvis/scene`) and the whole
  world kit went with it: about 25,000 lines of scene code and a per-topic model call that every
  Jarvis page carried. Deleted: `avatar/AvatarScene.tsx`, `avatar/shaders.ts`,
  `avatar/world/**` (46 three.js models), `lib/new-jarvis/world/**`, `lib/new-jarvis/avatar/`'s
  `looks.ts` / `commands.ts` / `state.ts` / `visemes.ts` / `store.ts`, the agent's `avatar` tool
  and the "turn yourself into a blue wolf" fast reader. The same agent was removed from
  Realtime Agent, which now offers four.
- **"Needs your yes" comes to you (Dec 15 2026)** — owner: "if i have to approve anything i
  should see it there in a pop up. i should never go looking for a approval button". One card over
  the conversation, just above the composer (`components/new-jarvis/ApprovalPopup.tsx` +
  `approval-popup.css`, list built by `lib/new-jarvis/approvals.ts` with tests), with the light
  running round it (Magic UI Border Beam) until it is answered. It carries **harness gates** —
  which used to be drawn inside their own block, so a gate on a turn you had scrolled past was
  invisible — and **proposed memories**, which used to write a row and tell you to go to "the
  Memory tab", where nothing had shown them since the shell was rebuilt (so every proposal sat
  unanswerable). Gates come first, because a run is stopped behind one; newest first within each.
  Big buttons, **Y** = yes, **N** / Escape = no, and the refusal holds the focus so the reflex key
  changes nothing. A grave act is headed "This one cannot be undone" and never gets an "Always
  allow". Answering says what happened for a couple of seconds — "Saved to memory and indexed",
  "Allowed — carrying on", "Saved on this device — the memory database wasn't reachable" — so a
  yes is never silent. Full width above the bottom rail on a phone.
- **The deck, the pulse and the chime (Dec 15 2026)** — his picks from the Features panel for
  that same card. It **breathes** (a slow glow on the card's own shadow, `njap-pulse`; nothing on
  the page moves, and reduced motion gets a steady lit border instead), the **questions behind it
  peek out of the top of the deck** — up to two, each showing its own first line, narrower and
  dimmer going back (`stackBehind`), so a queue reads as a queue and not as a number on a badge —
  and a **chime** plays when a question reaches the top: two soft notes under a fifth of a second,
  synthesised in the browser (`lib/new-jarvis/chime.ts`, tested), rising for an ordinary ask,
  falling and lower for one that cannot be undone, gentler for a memory. One chime per question
  ever; skipped rather than queued when the page has not been touched yet; and
  `jarvis:approval-chime = "off"` in localStorage silences it on that device. On a phone the
  answers are **thumb-height** — 58px, one per row, clear of the home bar.
- **Tapping the mic always listens (Nov 30 2026)** — with "Always listen" on, a tap used to switch the
  voice off instead of starting a turn (`tapStops` in `lib/voice/targets.ts`).
- **Answers speak in the voice you picked** — the hub voice sent `/api/tts` the text alone, so
  every spoken answer was Phonon's default voice; it now sends `ttsBody` with the Voice stage's
  voice, speed, expression and consistency, like the preview does.

_Seeded from this app's edit log. Rewrite it into plain features the next time the app is edited, then set Record reviewed._

- **Choose how Jarvis sounds** — a Voice stage at the top of the Dashboard, above the memory core.
  All 37 English Phonon voices as cards with the catalog's own description, filtered by the accent
  the catalog actually states (British 8, American 3, Not stated 26) plus Characters (12). Press
  **Hear <name>** to audition one without keeping it, or pick the card to keep it; Speed,
  Expression and Consistency sit under the grid. The choice is saved per account
  (`voice-settings:v1`) and the status dock shows which voice is live. A preview goes through the
  same `/api/tts` and the same body (`ttsBody`) a real answer uses, so what you audition is what
  you get. With no voice backend running it says so in plain words and names the command to start
  one — it never fails silently.
- **Shell, memory core sphere, dashboard, memory tab** — New Dashboard becomes Jarvis at /apps/jarvis; the old route redirects and the Four-Cs profile keeps its own store key, so no saved data moves. The memory core draws one glowing dot per real memory, c…
- **Moved into the hub as /apps/buildflip-2** — Brought over from legacymiles/buildflip-2-2 and the live v1: its route, UI, logic and API land in the hub's own folders, its AI goes through the shared provider, and its fonts come from the faces alr…
- **Built only after your PC has checked it, with the failing checks on screen**
- **Profiles, accounts and the memory map**
- **Show the file a write is touching**
- **Keep a build brief to one line while it runs**
- **The live line shows the newest thing, once**
- **One live line while the coding harness works**
- **Keep going when the tab closes, the bridge restarts, or a limit hits** — A build was a harness thread in the bridge and a row on the server, but nothing on the PC remembered it. Closing the tab left the thread running invisibly; a bridge restart (an update, a wake, a rein…
- **Pick which Claude powers In Queue and 24/7 agents, and give the harness your keys once** — One "Powered by" menu on every harness surface (24/7 agents, In Queue's Run now, the harness start panel; Chat lists the same picks): Claude Opus 5.5 / Opus 5 / Sonnet on your subscription, the same …
- **Carry on the moment this PC has power** — The hub stores a goal and never pushes. This is the other half -- the thing on the PC that notices it has power and asks "is there anything I can do?".
- **24/7 agents that carry on where the last machine left off** — Work that needs a MACHINE -- Flux on Pinokio, a Blender render, an Unreal build -- could only be asked for while the PC was awake. From a phone, or with Pinokio unreachable, it was a dead end.
- **A workbench in the chat — coding agents, GitHub, Vercel, Supabase, MCP, CLIs** — The chat could browse, read and run, but it could not hand a multi-file job to an agent that writes, tests and commits, and it had no way to reach the services an app actually ships through. Both are…
- **Stop gating the push, stop refusing in silence, remember the act** — Three failures from one real build, in order of what they cost.
- **The memory connector answers GET with 405, and the setup probe has its own path** — The MCP endpoint doubled as the status probe for the Memory tab's "Same memory everywhere" card, which meant a GET returned a JSON body. MCP clients take a GET on the endpoint as "open the stream", so …
- **Refresh arena scores daily, and show what a filter hides** — A leaderboard whose scores are only ever typed in by hand goes quietly wrong, so the daily check now has two halves: Hugging Face for new releases, which still land in the inbox for approval, and Art…
- **The same chat bar as every other app.** The composer is the hub's one shared `ChatComposer` (`src/components/chat-shell/ChatComposer.tsx`): the box grows as you type and only then scrolls, Enter sends and Shift+Enter makes a new line, pictures, clips and audio you attach show as thumbnails with their own remove cross, and everything this chat adds — the model picker, the browser and screen toggles, Enhance, the mic, the Cinema bar and the @ / # / / menus, which still own the Enter key while one of them is open — sits inside that one bar rather than replacing it. What the chat can reach, and the lane it runs in, are unchanged.

- **Signing in to the sites Jarvis borrows, from inside Jarvis** — gflow draws with Nano Banana by
  driving Google Flow in a browser on a separate Google account, and Claude on the PC runs the
  chat's brain and every harness thread. Both are somebody else's session, both expire, and both
  used to expire as an error with a terminal command in it. There is now one registry of borrowed
  sessions (`src/lib/signin/connections.ts`: what it is, what stops working when it is out, what
  happens instead, how long a sign-in lasts), one popup that raises itself from any failure whose
  wording names a connection, and one row per connection under **Profile › Connections › Signed in
  elsewhere** with a live badge and a "Check now".

  The popup IS the login screen. For gflow it opens that profile's own Chrome **visible**, follows
  Flow's own Sign in link so Google does not bounce it back, brings the window to the front, and
  then mirrors it into the popup as a screenshot every 2.5 seconds until Google says signed in — at
  which point the popup closes itself. For Claude it opens a real terminal running
  `claude setup-token`, and takes a pasted `sk-ant-oat…` token instead if the owner already has
  one. Nothing is ever typed for the owner: the account, the password and every agreement are
  theirs, by hand, in that window.

  **And a sign-out no longer costs the work.** A gflow set that hits a signed-out profile rewrites
  its remaining steps to Flux 2 Klein on the owner's own card and finishes, reporting
  `signinWanted` next to the finished pictures instead of in place of them; the same happens when
  Flow's browser will not start at all. The token Claude needs is kept in the bridge's own
  `out/claude-token.txt` — never a key file, because the key loader strips `CLAUDE_CODE_*` on
  purpose — and is loaded into every brain call and harness thread, so signing in once lasts about
  a year.

- **Forms: a profile opens as a popup, and ONE card asks about every entry and every deletion (Dec 24 2026, later again)** — Three complaints in one message, and all three were the same shape: the thing he pressed did something somewhere he was not looking.

  *"it should be like a popup when useers click on a profile it opens bigger so u can see all of the info."* Pressing a profile card used to toggle the form's scope silently and hide "what is inside" behind a chevron that grew the page BELOW the wall of cards — in a 22rem column on a laptop, under the fold. So he pressed a profile, nothing he could see happened, and he reported that profiles do not open. They now open in a real dialog over the page (`src/components/new-jarvis/forms/ProfileSheet.tsx`): full width, scrolled by itself, Escape or Close to shut, every section and every row of the profile and of everything inside it. The card has exactly two labelled acts — press the card to OPEN it, press the bar underneath to *Use this one for the form* — so neither press is a guess.

  *"the accept or deny for entries and deletions should be only 1 and it should be a popup in the chat. i had to go search to find it before."* The cards were drawn in a "Waiting for you" section of the Forms page, which is the searching he meant. They now go into the one queue that already comes to him — `pendingApprovals` in `src/lib/new-jarvis/approvals.ts`, drawn by `ApprovalPopup` over whatever he is looking at, the same place a stopped harness run and a proposed memory arrive. The chat no longer switches him to the Forms tab either; the card finds him. "Waiting for you" kept its list and LOST its buttons, because two Keep it buttons in two places are two answers to one question.

  *"i should be able to talk to my jarvis and tell it to remove things from my profile and it shows the pop up with the info asking to confirm the deletion from that profile."* There was no door for that at all — the chat could only tell him to go and do it in Profiles. A removal now takes the same road as an entry: the new `profile_remove` tool (`src/lib/new-jarvis/forms/remove.ts`, pure, 16 tests) finds the row by its label as he said it, and the confirm card names the profile, shows what would go, and offers *See everything on {name} first* which opens the profile dialog over the card. Nothing is deleted by a model, ever. A label on more than one profile is a QUESTION — it returns the list and removes nothing — and a row marked secret can be taken off while its value is never carried, never shown and never sent to a model. A yes becomes Profiles' own `remove_item`, so it is in "Changed today" with an undo, and the card says so.

## Must keep working

- **A chat shows an approval card before a delete, a push to main, a sign-in change, a PR merge or a
  deploy** (owner, 2026-12-30: *"switch my chats"*), unless that chat is set to run without asking.
  Chats run on Jarvis's own builder with the router picking the model, not on dsh; Claude chats
  send those commands to the card even when a settings file allows them. Tests:
  `harness-master.test.mjs`, `harness-claude.test.mjs`.
- **A run nobody is watching meets the owner's rules before every command** (2026-12-30: a 24/7 run
  started `gh auth login` and no rule was asked). Unattended threads never run on dsh, which only
  asks before a command that writes files; they use the built-in builder, which checks every call,
  and Claude runs carry the same rules as a PreToolUse hook so a settings "allow" line cannot skip
  them. Tests: `harness-master.test.mjs`, `harness-claude.test.mjs`.
- Every chat box is `ChatComposer` in First Light. A page positions it and never restyles it.
- Sending turns the mic off, so the sent words cannot come back into the box.
- **Phonon is rung 1 of the voice ladder, and no page POSTs `/api/tts` except `speakFirst()`** —
  `src/lib/ai/pickOrder.test.ts` fails otherwise. The Voice preview speaks in the same voice as a real
  answer.
- **The Router's Pick order card shows every job's first pick without a click**, and its ladders
  match `docs/pick-order.md`.
- **The red pulse is on screen exactly while a screen is shared**, on every Jarvis tab, and one
  press ends the share. The browser's own Stop sharing ends it too, and says so.
- **A paused or stopped watch sends no picture**, and no picture of the screen is saved with a chat.
- **The pulse and the circle never cover the chat box's Send button.**
- **A capped text call is answered by the free text model** when its pool has room, never refused
  over the thinking switch and never empty.
- **Every tool the connector lists reaches a handler**; `site_errors` stays owner-only.
- **Builds never need Claude Code** — with Claude signed out, a build still starts on Jarvis's own
  builder; a free model being busy moves to the next one and never to a paid one.
- **Keys never reach a model** — the builder refuses key files and blanks key values.
- **No face or profile panel in any Jarvis chat**, and exactly one voice button.
- **The Forms chat's message box is on screen with the card.** The card, its buttons and the box
  are visible together on a phone; the box is never behind the bottom dock.
- **A card can be corrected in words.** "No, that's for <profile>" moves the waiting card and
  does not leave a second one behind, with no model needed.
- **Saying the same detail twice gets a card the second time.** A previously refused detail is
  re-offered when the owner says it again; it is never answered with "you already said no".
- **An answered card leaves a line behind in the chat.** Kept reads green with the profile it
  landed on and the time; refused reads "not saved". Neither disappears silently.
- **A plain "my birthday is ..." in the Forms chat always ends in a card or a sentence**, never
  silence. "My" and the owner's own first name find the same profile; the Forms reader runs
  before the agent and never writes without Keep it.
- **One approval queue.** The Desk column, the popup and the Forms chat's in-thread card all
  read the same `pendingApprovals` and answer through the same callbacks. Never a second card
  path, and never two of them on screen at once — the Forms tab filters profile cards out of the
  page-centred popup because its chat is already showing them.
- **A detail said in the Forms chat raises its card in that chat**, under the reply that
  proposed it — never a popup over the page and never a line telling him to go and find it.

- **A removal is found by what the owner said** — label or value, and "my/me/mine" means their
  own profile. A chat that answers "tell me how it is labelled" has failed.
- **A removal survives a reload.** A row the Life record fills is taken out of the record as
  well (`profiles/recordLink.ts`); otherwise `syncLifeRecord` puts it back on the next load and
  the owner is told something was deleted that was not.
- **A model still never deletes.** `profile_remove` only ever raises the confirm card.
- **Every chat keeps a mic, and it is never disabled.** It is dictation, not an audio model: no
  chat may gate it on which model is picked.
- **One box round a chat pane.** Either the pane draws the panel (`shell`, the default) or its
  host does and it is mounted with `shell={false}` — never both. A card inside a card inside a
  card is what the owner was looking at when he said the chat was ugly.
- **The model dropdown stays readable in a 22rem column.** It shares the header with the title
  and must not be squeezed to an ellipsis; the title truncates first.
- **Picture, Talk and Send stay on one row at 44px in a pane.** That is what `compact` is for,
  and it never takes the words off a button.

- **Asking for several pictures asks the drawer ONCE.** `draw_image` must never loop a single-image
  call to make a set: the engine's lead image is what the rest reference, so a loop returns pictures
  that match nothing, and before the daily rule landed it also spent one Nano Banana 3 per picture.
- **A model deleted off the disk must leave the Router by itself.** No list, no cache to clear:
  the page is the scan. That now includes the storage donut, its ranked bars and its total, which
  are the same arithmetic over the same scan — if one of them ever disagrees with the list, one of
  them is remembering something it should not.
- **The voice lane stays visible.** Live talking, text to speech and speech to speech are three
  different jobs and each keeps its own row. Seed-VC's weight is a `.bin`; dropping `.bin` from
  `WEIGHT_EXT` deletes the owner's speech-to-speech ability from the page again.
- **The storage chart counts both halves of the disk.** Models alone answers a question nobody
  asked. If `POST /models/media` is missing or fails, the chart shows the models by themselves and
  says so — it never shows an error where a folder count belongs.

- **A picture Jarvis drew is labelled with the engine that really drew it.** The caption under each
  one says Nano Banana or Flux 2, read from what came back, never from what was asked for. The
  whole point of the step-down ladder is that the owner can tell which they got; a caption that
  guessed would make the ladder invisible and the quota untraceable.
- **The sign-in card behaves like a modal, because it says it is one.** Focus moves into it on
  open, Tab is trapped inside it, the rest of the page is `inert` and cannot scroll, and focus
  goes back where it was on close. Two blind reviews caught the earlier version claiming
  `aria-modal` while focus sat on `<body>` and the dashboard scrolled behind it.
- **Closing the card never loses the ask, and one ask never replaces another.** Dismissing leaves
  one chip per waiting connection — a queue, announced `aria-live="polite"`, taking the focus the
  card gives up — and pressing a chip brings its card back. A single chip that overwrote the
  previous one was the same dead end one level up.
- **Nothing in the card may move the owner's focus after it opens.** The focus/trap/inert effect
  keys on the connection id ALONE and reads the close handler from a ref. It once listed that
  handler in its dependencies, which are rebuilt when the probe fills in the reason — so the effect
  re-ran mid-use and re-focused the primary button, pulling the cursor out of the token box. A
  blind review found it by typing: four of eleven characters were lost.
- **A sign-in problem is a popup, never a terminal command in a chat bubble.** Every place that can
  discover a borrowed session has expired — the gflow endpoint, the bridge, the chat, a workflow —
  raises the popup through `askSignIn`. A page that answers "run `node flow.mjs signin`" or
  "Claude isn't signed in on this PC" and stops is the regression this was built against.
- **A signed-out Flow still draws the pictures.** `flow-run.mjs` steps the remaining steps down to
  Flux 2 Klein and keeps going; it must never `break` the set again. The owner is told the Flow
  profile needs signing in, but they are told next to the finished set.
- **`/signin/status` never navigates the sign-in window.** It reads the session with `signedIn()`,
  not `verifySignedIn()` — the verifying call navigates, and it yanked the owner off Google's login
  page two seconds after it opened.
- **Nobody signs in for the owner.** No password is typed, no account is created, no terms are
  accepted, and the Claude token is never printed, logged or returned by any route.
- **Jarvis never says it cannot draw without saying how to fix it.** Both engines are on the PC, so
  the PC being off is a real wall — and the house rule is that a dead end carries the way out. The
  message names the command. Replacing it with "I can't make images" is the regression.

- **The model inventory is read, never remembered.** Every row on Router › On this PC exists
  because a file for it exists on the disk at that moment. The day somebody adds a fallback list
  of "models we know about" to make the page look fuller when the PC is off, it starts telling the
  owner they have a model they deleted — which is the exact failure this page was built to end.
  A cached scan is allowed, and only when it is stamped with when and whose machine it was.
- **One list of models, in one place.** Connections answers "what is Jarvis connected to"; the
  Router answers "what does it run, and which model does which job". The Models face was moved out
  of Connections on 2026-12-23 for exactly that reason, and putting a second model list back into
  Connections would recreate the thing the owner asked about.
- **A local helper that is down still gets its row.** gflow went unnoticed for weeks because lists
  built from files cannot see a program on a port. `services.mjs` asks, and `status()` in
  `services.ts` returns "Not running on this PC" with the command to start it. Dropping the row
  when a service does not answer is the bug, not the tidy version.
- **The Router never says a model "does not fit".** WanGP streams a model's layers through the
  card from system memory, so the 21 GB checkpoint the owner runs every day sits on a 6 GB card
  perfectly well. `runsHere` answers about speed, and only ever about ONE checkpoint — never a
  family's summed folder, which would label MiniMax H3 unrunnable. Both are covered by tests in
  `src/lib/new-jarvis/inventory.test.ts`; the one that matters is named after the mistake.
- **`#connections` stays Profile › Connections.** The Toolbox tab was renamed to Connections but
  kept the id `tools` for this reason. Pointing the hash at the Toolbox tab would silently swallow
  every `#connections/<capability>` deep link — which is what the Keys step, the onboarding rows
  and every "Show me how" button use.

- **GET on `/api/jarvis/memory/mcp` must stay a 405 with no body.** It is not a free place to
  hang a health check. MCP clients read a GET on the server endpoint as a request to open the
  server-to-client SSE stream, and any body at all reads as a stream that opened and died, so the
  client reconnects immediately and never stops. The last time this was a JSON blob it was 96% of
  all traffic to the site and 503'd every page. Status belongs at `/api/jarvis/memory/status`.
- **A link box is on the page once, never twice, and never zero times.** Both halves of
  `dropLivesOnPoster` matter. Deleting the Cook Connect / Viral Studio widget slots outright would
  look tidier and would mean an unstarred app has no box anywhere; leaving them unconditional puts
  the box on screen twice, which is the thing the owner asked to be rid of.
- **A `PAINTED` entry always has its file on disk.** A named picture that is not there renders as
  a hole and nothing else in the build would catch it, so `poster.test.ts` checks the files exist.
- **The two painted shapes stay two pictures.** Pointing `wide` and `tall` at one file turns a
  composed poster into a detail of a poster — tested.
- **A poster needs no image file.** `posterArt` must keep working from `hue` + `iconStyle` alone.
  The moment a poster depends on a painted file, starring a new app gives a blank card until
  somebody renders one — and "for every starred widget added from now on" stops being true.
- **A starred app that takes no links still shows a finished poster.** The "takes no links" line
  is what fills that space; without it the card ends in a gap that reads as a loading state.
- **The border beam is the real Magic UI component.** `src/components/magicui/border-beam.tsx`,
  with `data-component` on its root and its reduced-motion still — the design check counts it. A
  hand-rolled conic-gradient imitation would pass the eye and fail the check.
- **A local model is asked through the bridge, never straight from the page.** Bionic sends no
  `Access-Control-Allow-Origin`, so a direct fetch is blocked by the browser before Bionic sees
  it — measured, while `curl` got 200 from the same URL. Bionic's `--cors` flag would fix it by
  letting every website the owner visits reach their local models; the bridge costs nothing.
- **The local rung has no cloud fallback runner.** Falling back silently would spend cloud credit
  under a picker still saying "my GPU". With no runner it fails and the ladder steps down out loud.
- **The local rung never calls the server to prepare a turn.** That posted the messages to the hub
  before the GPU saw them, under a heading promising "nothing leaves the machine".

- **A pasted link is never saved without being shown first.** The box reads; the popup saves. If
  `LinkDrop`'s submit ever writes directly — the shape the YouTube widget used to have — the whole
  point of the feature goes with it: the owner asked for the popup so a recipe cannot land in the
  wrong place without them seeing it.
- **There is one save path per destination.** Viral Studio's clips go through `addClip`/`saveBoard`
  and YouTube's through `useLibrary().save`; Cook Connect's go through its own Add a recipe screen.
  Writing a recipe row from `LinkDrop` would be a second way to write a recipe, and the second way
  is the one nobody updates.
- **A reader that hangs must still produce a popup.** `askJson`'s AbortController is what makes
  that true. Without it the box sits on "Reading…" for ever and the link is simply lost.
- **A widget is never unmounted to reorder it.** `WidgetSlot` sets CSS `order`; the widgets stay
  where they are in `Deck.tsx`. Rebuilding the grid as a list in order would throw away a
  half-typed link in a paste box and close an open photo every time anything moved.
- **A widget added later still appears for someone who already arranged theirs.** `orderedWidgets`
  appends what the saved order does not name, and drops what no longer exists. Without that, every
  future widget would be invisible to everyone who had ever dragged one.
- **`/` lands on Home.** It pointed at App plugins until 2026-12-16 and the owner's complaint was
  exactly that. The redirect, the Dashboard's default pane and the Home label are one feature;
  changing one without the others puts it back.
- **Bionic answers on port 1235, not 1234.** Every LM Studio doc prints 1234; Bionic moved it.
  Pointing at 1234 reports the PC as off while it is sitting there answering.
- **`max_tokens` for a local model stays at or above 2000** (`MIN_TOKENS` in `localLlm.ts`).
  These are reasoning models: they think first out of the same budget, so a small ceiling
  returns an empty answer with `finish_reason: "length"`. That symptom got three healthy GGUF
  builds diagnosed as corrupt and deleted on 16 Dec 2026 before anyone raised the ceiling.
- **A `local:` id never reaches a provider.** It names a file on one graphics card; no endpoint
  on the internet has heard of it, and billing the fallback breaks the whole point of the pick.

- **Forms stays reachable, and so does the install button inside it.** The whole capability was
  built and then stranded once — the extension's "Set up in one click" lived only on a tab that was
  removed. If the Forms tab goes, that button and the capture-confirm list have to go somewhere
  that exists, in the same commit.
- **The fill snapshot is published by something that is actually mounted.** The extension types
  from `/api/jarvis/record/snapshot`, and it was published only by the removed Record tab. The
  Forms tab publishes on open; if that `useEffect` goes, "Fill this form" silently types stale
  answers, which is worse than typing none.
- **Watching never gains a power the button does not have.** `watch.js` reads fields through
  `content.js`'s readers (so no passwords, hidden inputs, file pickers or CAPTCHAs), `background.js`
  sends only values the matcher placed in the Record (so an unrecognised box holding a card number
  never leaves the page), and nothing in either file submits. A capture that arrived from watching
  is marked `watched` so it cannot be mistaken for one the owner pressed Save for. Breaking any of
  those turns a recorder into a keylogger.
- **A watched site is one host, by name.** Registration is per host with a Chrome permission the
  owner granted for that host, and `background.js` checks the sender's host against the stored list
  before posting. A pattern here — `https://*/*` as a registration match rather than only as
  something that may be ASKED for — would mean the extension reading every site they visit.
- **Undo puts back that save, not the record as it was.** It replays the write marks from the
  one save it belongs to. Never swap it for a snapshot restore: that would also discard anything
  written between the save and the undo, which turns an undo button into a data-loss button.
- **Undo says what it cannot take back.** A person or a folder written in the same batch has no
  inverse, and the bar names it rather than implying everything was reversed.
- **The About picker never overrides a named person.** Focused on a business and talking about
  your son, the school goes to your son. `focusFact` only fills a target with nobody on it, and
  the tests in `src/lib/capture/focus.test.ts` hold it there.
- **Every AutoFill row says how sure it is before you approve it.** The number is not allowed
  back behind a click.

- **Nothing is written to the record without the owner ticking it.** True of capture, and true of
  the interview: `/api/jarvis/interview` never writes, it returns proposals, and they go through
  the same judge and the same write path as a mid-conversation capture (`lib/capture/live.ts` —
  one write path, not two).
- **The interview never goes silent.** With no key, on an empty answer, or on any model failure
  it asks the topic table's own question (`offlineSay`). A conversation that stops answering is
  worse than a form.
- **An answer the owner typed and ticked is theirs, not a guess.** It is written with
  `source: "you"`, so it is not sent back round the confirm queue and AutoFill will actually fill
  it (`grounded` in `forms/resolve.ts` is false for an unconfirmed AI value).
- **Skip, stop and "not applicable" are read before the model sees the answer**, and a settled
  topic is never demoted back to unasked — otherwise the same question returns every session.
- **"Clear what I guessed" clears guesses only**: `source: "ai" && !confirmed`. An AI draft the
  owner confirmed is their own answer and survives.

- **A box's name is the question, never its contents.** A label that wraps a dropdown or a big
  text box also holds the choices or the typed text, so `browser/fields` strips them before
  reading the name. Without that "State" read as "State ChooseMichiganOhio", and since the name
  is what gets sent to the matcher, typed text would have gone with it.
- **The owner's own data, or an empty state — never the examples.** `loadProfiles` (in both
  `useBills.ts` and `chat.ts`) returns `emptyProfiles()` when the real blob is missing. Seeding a
  fallback put a fixture on the owner's calendar and hid their real bills behind it. If a demo
  fallback is ever added back anywhere in Bills, this breaks again and it will look like data
  loss, not a default.
- **A bill the calendar cannot place is still named on it.** The "N bills have no due day" row is
  the other half of refusing an invented square; without it, the fix for a phantom bill becomes a
  disappearing bill.

- **A filled-in answer always has somewhere it came from.** A `Proposal` cannot hold a value
  without an `origin`, and there is no origin meaning "the model thought of it" — so there is
  nowhere for an invention to be put (`forms/types.ts`, `forms/resolve.ts`). This is the whole
  feature: a form filled with plausible guesses is worse than a blank one, because it looks
  answered. If a variant of `Origin` is ever added for model-generated text, this stops being
  true and the panel starts lying.
- **Nothing in form filling submits, ticks, signs or pays.** There is no step that presses a
  button: `plan()` emits only type-and-set actions, `browser/set` is never given a submit, and a
  checkbox whose label is a legal agreement has no answer on file so it stays unticked. The
  panel says so in its footer and the tool result says `nothingSubmitted` every time.
- **A sensitive field is named and left empty.** A matched key that `keyIsSensitive` rejects
  produces a row with a `{{key}}` token and no value, in every mode, and the value is never read.
  Passwords, one-time codes and card fields are refused before matching even starts
  (`NEVER_FILL`).
- **Sensitivity is checked through `keyIsSensitive`, never `isSensitive` directly.** The Record's
  own check takes a field key and an optional group id; the matcher speaks dotted keys
  (`jobs.employer`). Hand a dotted key to `isSensitive` and the answer is `true`, because an
  unknown key is sensitive by design — so every work-history, education and reference field was
  silently classed as a secret and "Employer" on a job application came back "never typed".
  Pinned in `forms/keys.test.ts`.
- **A box about somebody else is not filled with the owner's details.** "Spouse's last name"
  contains "last name", so containment alone would answer it. `aboutSomeoneElse` sends those to
  JEV instead. Its word boundaries matter: written as a bare `\b` through a shell they became
  literal backspace bytes once, which turned the guard off with no test failing.
- **A legend belongs to its own fieldset only.** `section()` walks the fieldset ancestors; a
  `<legend>` is not in the "nearest heading above" scan. It was, and because a legend sits at the
  top of its block it was the nearest heading above every control *after* the block — so the
  spouse heading landed on the five boxes below it, and a box under a "Previous employer" block
  would have been read as being about the previous job. Pinned in `forms/capture.test.ts`
  against a recorded real browser capture.
- **`others` means rivals; `builtFrom` means parts.** One field used to carry both, and the
  panel renders `others` as "Jarvis will not choose between these. Pick one" — so a `name` box
  correctly filled "Osh Carter" from two Record fields was presented as a conflict with a choice
  the owner did not have. They are separate fields now, and `others` carries each rival's value
  as well as its source, because a row that says "two answers" while showing one of them is a
  riddle rather than a report. Both halves pinned in `forms/resolve.test.ts`.
- **`browser/fields` keys its `values` map by the page's own field name.** Two features read
  that one call: form filling, which addresses boxes by `ref` and reads them back with
  `browser/verify`, and `record_capture`, which stashes this map in the tab and later looks it
  up by the keys a tool call names (`FieldStash` in `src/lib/new-jarvis/capture.ts`). Re-keying
  it by `ref` broke capture with no type error and no failing test — the stash simply came up
  empty and told the owner the keys were not on the page. Anything added to that response goes
  beside `values`, never instead of it.
- **Values are matched on the owner's machine, never in a prompt.** Only stripped control
  descriptions and a list of field keys and labels cross to `/api/jarvis/forms/match`; the route
  re-checks the offered keys, filters the sensitive ones, and refuses a returned key it did not
  offer. `forPrompt()` removes each box's current contents before anything is sent.

- **A day with several bills shows them all, one named row each.** Never a merged total with the
  names in a tooltip: that is the Obvious Features Law, and it is the complaint the owner raised
  more times than any other in this feature.
- **A bill is only ever drawn on the day it is actually due.** `billsByDay` refuses a square to
  any bill carrying `dayGuessed`, and every road that creates a bill without a stated day has to
  set that flag (profiles and chat both do). Drawing a placeholder as a date is what put a $629
  payment on the 1st of the month, in red, twice, for a bill due on the 13th — the owner asked
  three times. If a new source of bills is added, it sets `dayGuessed` or it reopens this.
- **A new bill starts in the month it was asked for.** `firstDueFrom` must not roll a passed day
  into next month; a bill you cannot see in the month you added it reads as a bill that did not
  save.

- **Nothing that needs a yes is ever only inside a message.** A harness gate and a proposed
  memory both reach the "Needs your yes" popup (`lib/new-jarvis/approvals.ts`, pinned in
  `approvals.test.ts`), the refusal holds the focus, and a memory that is kept is really saved —
  to the memory database, or to this device with the reason said out loud.
- **The chime never plays twice for the same question**, and never fires on a page the owner has
  not touched yet — a browser holds the audio context shut until then, and a queued-up chime
  going off later would be worse than silence.
- **A SimpleFIN amount is inverted exactly once.** SimpleFIN sends spending as a negative number;
  `Txn.amount` here means "positive = money out". `mapTxn` negates, and
  `src/lib/finance/providers/simplefin/map.test.ts` pins both directions. Pass the sign through and
  no bill ever matches its payment, while deposits start looking like bill payments.
- **The access URL never reaches a log, a browser or an error message.** It carries live bank
  credentials. `redactAccessUrl` is for anything that must show it, the connect response returns
  only a connection id, and `fetchAccountSet` never puts the URL in a thrown message.
- **A connection syncs whatever provider it names.** `providerFor` resolves it and an unknown
  provider is *reported*; nothing may go back to testing `provider !== "plaid"`, which made a
  non-Plaid connection look linked and silently never sync.
- **Disconnecting ends the link at the provider before anything here is deleted.** The stored token is
  the only way to end a Plaid link, and Plaid bills while it lives. Payments let go of their charge
  before the charge is deleted, or `finance_bill_payments_evidence` refuses the delete
  (`src/lib/finance/providers/disconnect.test.ts`).
- **The Plaid link names only products and countries Production access was granted for.** One extra,
  optional ones included, and Plaid refuses every connection.
- **The privacy policy matches the bank code.** Reading something new from a bank, or sending it
  somewhere new, changes `src/app/legal/PrivacyPolicy.tsx` in the same commit.
- **The price is stated before the bank is linked, not after.** The SimpleFIN ask names the
  $15/year charge in the consent list.
- **The SimpleFIN consent panel exists once.** Bills and Profile › Connections both mount
  `SimpleFinPanel`; neither may fork its own copy of the bullets, the price or the four steps.
- **`FINANCE_ENC_KEY` stays set wherever the hub runs.** Without it `configured()` is false, the
  bank panel disables itself, and a pasted token is refused — and its value must match across
  deployments that share one Supabase, or stored connections stop decrypting.
- **No bill is marked paid because a date went by**, whichever provider supplied the charge.
- **The library's chat never grows its own brain again.** `WebsitesChat` reaches a model only
  through `askJarvis`/`liveChat` or `askJarvisText`, and `/api/websites` stage `"ask"` returns keys
  and nothing else. `npm run check:chats` fails the build otherwise. Putting a model call back in
  that route is what made a provider's bad minute into a dead turn, with the owner's own Claude
  plan idle and a chat called "Ask Jarvis" unable to open a page.
- **A site card never opens nothing.** A key the model invented is dropped (`parseAnswer`), and a
  borrowed answer's cards are matched off its own prose by domain, then by whole-word title, so
  "Etsy" does not match inside "Etsybest" (`src/lib/websites/ask.test.ts`).
- **Nothing marks a bill paid because a date went by.** Only the owner's tick or a matched bank
  charge on a bill that opted in. `hub/bill_mark_paid` stays in `alwaysAsk` at every trust level
  including Auto, `finance_bill_payments` refuses a payment with no `txn_id`, and re-opening a bill
  is the direction that runs without asking. The one-tap tick is the owner confirming, not a
  loosening of this.
- **Bills says nothing about a bill that went unpaid.** No nudge, no red row, no counter that grows
  each morning — a passed day reads "was due Dec 1" and reads the same tomorrow
  (`src/lib/bills/view.test.ts`, `notices.test.ts`). Chasing a missed payment is a separate system
  the owner has not asked to be built; turning `LATE_NOTICES` back on is their call, not a tidy-up.
- **A Pay link is only ever one the owner typed.** Never derived from a payee's name, and `safeUrl`
  keeps anything but http(s) out of an `href` (`src/lib/bills/store.test.ts`). A guessed link is a
  page someone could type a card number into.
- **A bill's name is never truncated on a phone.** It wraps. Everything else on the row can be
  inferred from the rest of the screen; the name cannot.
- **Nothing on App plugins goes back to being an icon.** The pin button keeps its visible word,
  its 44px and its `aria-pressed` + aria-label; the page keeps exactly one `data-primary` and its
  `data-rail="app-plugins"`. Those six things are what the design check fails a build over
  (`src/lib/design-intelligence/slop.ts`), and this page is the one the site opens on.
- **The Feature Rail only names features that are on the screen.** "Search them all" is there
  because the search box is there. Adding a line to the rail means adding the control, not the
  sentence.
- **A purpose never removes a power.** Every page's chat keeps the whole tool list, the whole
  ladder and the same gates; a lane only changes what it reaches for first and makes an off-lane
  ACT ask. Asking the video chat to push to GitHub must still push to GitHub. Covered by
  `src/lib/jarvis-chat/purposes.test.ts` and the off-lane tests in `src/lib/new-jarvis/runner.test.ts`.
- **The wake stays quiet unless nothing can answer.** A warning on arrival when one brain is
  simply asleep trains the owner to ignore the one that matters (`src/lib/jarvis-chat/wake.test.ts`).
- **One agent per tab.** A pane borrows the agent through `askJarvis` + `liveChat`; it never starts
  a second loop, which would mean a second set of gates and two agents racing for the same PC.
- **`npm run check:chats` stays inside `npm run verify`.** It is the only thing stopping the next
  session writing a sixth hand-rolled chat — the rule lived in a document for exactly as long as it
  took one chat to dead-end. Exceptions go in the script's two lists with a reason, never by
  loosening a rule.
- **The registry can't be talked into anything.** `statusOf` derives the status from tests; approving
  without a passing render test is refused; a later failure removes the approval
  (`src/lib/video-hub/hub.test.ts`). No tool, timer or connector can approve.
- **Video Studio's composer** still takes `@` people, uploads and workflows, `#` moves, `/` skills,
  pictures, clips, tracks, talk-to-type, the camera deck, ratio and length; the Kids, 3D, Swap and
  Workflow Maker screens still open from their cards; a conversation survives visiting another section.
- **A clip made in Studio shows up in Library by itself**, under its channel when it was started for one.
- **Scheduling goes through `scheduleDraft`** (`src/lib/video-hub/jarvis.ts`) so duplicates are refused
  and Personas Studio's calendar always agrees.
- Folder cards' hover Edit / Move / Delete, the Photos card opening Photos, Unfiled appearing only
  when something is loose, and the drawer tree on phones.
- Auto-backup to Drive keeps running from the toolbar chip (the card component stays mounted).
- Nothing is saved or moved into Folders by any chat without the owner seeing the content and the
  exact destination first and pressing Save / Apply (Full access excepted in the main chat).
- Folders answers cite their sources with the full folder path; nested folders are never flattened.
- The PC brain (`tools/jarvis-bridge/brain.mjs`) runs Claude Code with its built-in tools removed
  (`tools: []`) — leaving them visible is what produced "Reached maximum number of turns (1)".
- **A failing brain never ends a chat turn.** The ladder (`src/lib/jarvis-brain`) steps to the
  other brain and says so; only every rung failing is shown as an error, and that message names
  each one. Two exceptions that must stay exceptions: the owner pressing **Stop** ends the turn
  without spending cloud credit (a *timeout* is not a stop and does step down), and a subscription
  pick never asks the cloud for `claude-subscription:…` — it asks for the cloud's own Claude.
  Covered by `src/lib/jarvis-brain/ladder.test.ts`.
- Drive storage numbers come only from the account's own Drive API; never estimated.
_The flows a user would notice breaking. Sign-in, data rules, routes and keys are listed from the code below by themselves._

- **Recognition only from Profiles.** `buildContactSheet` is fed by `recognitionCast()`
  (`src/lib/identity/sync.ts`): enrolled identities with profile faces; Photos-tab refs of a
  linked person stay empty and `addPersonRef` refuses them; person-folder album refs are dropped.
  An unsure match never routes a photo (`gateFaces`, `src/lib/recall/photos/faceGate.test.ts`).
- **Jarvis still speaks.** `useWakeVoice.speak` (and the older `useVoice.speak`) posts to `/api/tts` and plays the audio through an
  AudioContext, so the Reactor meter reads the voice and not the microphone. A media element that
  is routed into a context but never connected to `ctx.destination` goes silent.
- **The voice is always on, not a button.** Wake word, talk-over mid-answer and the echo test are
  untouched by the Voice stage; the dock still says the voice *state* in words (off / waiting for
  its name / listening / thinking / speaking), with the chosen voice's name after it.
- **One voice button on screen.** The empty chat has the big round button under the box and no mic
  in the bar; mid-conversation the avatar face in the bar is the only voice control. Every Jarvis
  chat (Profiles, App Builder, Website Studio, Client Review, a harness thread, the Dashboard
  agent) has the face and no second mic. Never two things that both start listening.
- **Nothing voice-related floats over a page.** The avatar lives inside the chat box (or Jarvis's
  status bar); its popover opens only when asked and closes on a click elsewhere or Escape, so it
  can never sit on top of a navigation button.
- **The avatar never blocks the chat.** It is lazy-loaded, stops drawing off screen and in a
  hidden tab, and a page with no WebGL gets a glowing core, not a blank box or a crash.
- **"Become a better cook" is not an avatar command.** The fast reader only takes a sentence that
  addresses the avatar ("yourself", "your eyes", "turn into a <form>"…); everything else goes to
  the chat unchanged (`avatar.test.ts` pins the cases).
- **A chosen look survives a reload and another device**, and "go back to normal" returns to the
  transforming default.
- **A tapped mic keeps listening until you've spoken (Nov 24 2026)** — tapping the mic waits up to
  10 s for your first word (`FIRST_WORD_WAIT_MS` in `wake.ts`); the 1.1 s end-of-sentence pause
  only counts once something was heard. Before, the mic switched itself off 1.1 s after a tap —
  opening the mic through LiveTalking's recognizer alone takes about that long.
- **Tapping the mic keeps it listening** — after a tap the mic stays on through a pause of several
  seconds before you speak; it never switches itself off before you've said anything.
- **Spoken answers use the picked Phonon voice.** `useWakeVoice.speak` sends `ttsBody(…,
  loadVoiceSettings())`, never the text alone.
- **No backend is not a crash.** With nothing configured, `/api/tts` answers `{ fallback: true }`
  and the browser's own voice speaks; the Voice stage says what to start, in plain words.
- **A saved voice that no longer exists falls back.** `clampSettings` drops a name the catalog
  does not have rather than sending it on every line.
- **A bill is never marked paid by one tap.** The tick opens a confirm card naming the bill, the
  amount and the day; only the answer writes the mark, and it is keyed to that occurrence
  (`billId|YYYY-MM-DD`) — never to the bill as a whole.
- **Profiles stays the source for the bills it owns.** `src/lib/bills/fromProfiles.ts` derives
  them on every read and never copies them into `jarvis-bills:v1`; the blob holds only typed
  bills, paid marks and the owner's corrections. A bill taken off the tab leaves the profile row
  alone.
- **A row needs an amount and a schedule to be a bill.** "Gildan 5000 × 144 · $431.28 · Oct 30" is
  a purchase and must stay off the tab; "Shopify plan · $39.00 · Monthly" is a bill. Guessing the
  other way fills the calendar with things that are not bills.
- **`npm run check:websites` must stay in verify.** It is the only thing standing between a new
  app's address field and the silent gap the owner hit twice. Classify a new field in its REGISTRY
  — and if it is a `source`, WIRE IT into `src/lib/websites/collect.ts` too: a registry entry alone
  shows the owner nothing.

- **Every place a URL can be SAVED is a source in `src/lib/websites/collect.ts`.** The library is
  derived, so a store that is not in `CollectInput` is a store whose websites do not exist as far
  as the owner can tell — and nothing says so. When a new field anywhere holds an address the
  owner typed, add it there with its own `SiteSourceKind`, and to `SAVED_KINDS` if the field's JOB
  is to hold an address.

- **Anything the owner saves onto a PROFILE bill goes in `overrides`, never onto the bill.** A
  profile bill is rebuilt from the profile on every read, so `updateBill` cannot hold it — the
  write is dropped and nothing says so. `setPayeeUrl` routes by `bill.source`; any future
  owner-owned field on a profile bill must do the same.

- **Every bill on the calendar shows a way to reach its website.** The link when one is saved, the
  "+ Add the website" row when it is not. A bill that shows neither is the bug the owner reported:
  nothing to press and no sign the feature is there.

- **A bill's pay link is only ever the address the owner saved, and only ever http(s).** Both
  the Bills tab and the calendar's day panel render it through `payeeHost` in
  `src/lib/bills/view.ts`. If a third surface starts drawing that link, it goes through the same
  function — never a guess from the payee's name, never a bare `href={bill.payeeUrl}`.

- **The month grid still shows events.** The grid moved into a shared `MonthGrid`, used by both
  views; events, clashes, the today pill and the selected day behave exactly as before, with the
  bill chips added under the date.

- **A profile opens over the page, never under it.** `ProfileSheet` is a portal dialog. If a future
  edit puts the profile's rows back inline, this breaks in exactly the way the owner reported twice:
  on his board the panel lands below the fold of a narrow column and the press reads as dead.

- **One accept/deny, in the popup.** Entries and deletions both become `ProfileApproval`s in
  `pendingApprovals`. No surface draws its own Keep it button for an intake card — a second one is a
  second answer to the same question, and the Forms page's list is deliberately read-only.

- **A model never deletes.** `profile_remove` only ever proposes; the owner's yes is what calls
  `remove_item`. Several profiles carrying the label returns the list, not a guess. A secret row's
  value is never put in the candidate, the card or a prompt.

- **A dialog over the approval card owns the keyboard.** `ApprovalPopup` bails out of its Y/N
  shortcut while any `[role="dialog"][aria-modal="true"]` is open, so reading the profile behind a
  deletion and pressing Escape or N goes back instead of answering it.

## Requested, not built yet

- **Missed payments, as its own thing** — the owner's words, 7 Dec 2026: *"u would have to set up
  another structure for missed payments do not do that now."* So nothing in Bills chases one. When
  it is asked for: `LATE_NOTICES` in `src/lib/bills/notices.ts` turns the shipped, tested ladder
  back on, and `whenLabel`'s last branch is where a row would say more than its date.

<!-- code:start -->
## From the code

_Rewritten by `npm run apps:records` from the source — do not edit by hand. `npm run check:records` fails when it is out of date._

### Where it lives

- Page `/apps/jarvis` — owner's sign-in
- Page `/apps/jarvis/sheet-preview` — owner's sign-in
- Page `/apps/new-dashboard` — owner's sign-in
- Page `/apps/new-jarvis` — owner's sign-in
- `src/app/api/bills/`
- `src/app/api/finance/`
- `src/app/api/jarvis-profile/`
- `src/app/api/jarvis/`
- `src/app/api/new-dashboard/`
- `src/app/api/new-jarvis/`
- `src/app/api/site-errors/`
- `src/app/api/studio/`
- `src/components/hub/`
- `src/components/jarvis/`
- `src/components/new-dashboard/`
- `src/components/new-jarvis/`
- `src/components/site-errors/`
- `src/components/studio-home/`
- `src/lib/armory/`
- `src/lib/bills/`
- `src/lib/finance/`
- `src/lib/jarvis-profile/`
- `src/lib/jarvis/`
- `src/lib/memory-map/`
- `src/lib/new-dashboard/`
- `src/lib/new-jarvis/`
- `src/lib/passwords/`
- `src/lib/site-errors/`
- `src/lib/studio-home/`
- `src/lib/studio/`
- `src/lib/telephony/`

### Sign-in & who can use it

- Needs a signed-in user (requireUser / auth.getUser) — `src/lib/finance/server/context.ts`, `src/lib/jarvis/record/server/files.ts`, `src/lib/jarvis/server/memory.ts`
- Owner-only check (requireOwner / isOwner) — `src/app/api/jarvis/memory/mcp/route.ts`, `src/lib/new-jarvis/forms/remove.ts`, `src/lib/new-jarvis/forms/scope.ts`

### Server routes

| Methods | Route | Who can call it |
|---|---|---|
| POST DELETE | `/api/bills/payments` | owner's sign-in |
| GET POST | `/api/bills/state` | owner's sign-in |
| GET POST DELETE | `/api/finance/bills` | owner's sign-in |
| GET POST DELETE | `/api/finance/link` | owner's sign-in |
| GET POST | `/api/finance/state` | owner's sign-in |
| POST | `/api/finance/sync` | owner's sign-in |
| GET POST | `/api/finance/webhook/plaid` | owner's sign-in |
| POST | `/api/jarvis-profile/learn` | owner's sign-in |
| POST | `/api/jarvis-profile/skill` | owner's sign-in |
| POST | `/api/jarvis/action` | owner's sign-in |
| POST | `/api/jarvis/agent` | owner's sign-in |
| GET | `/api/jarvis/armory` | owner's sign-in |
| GET | `/api/jarvis/calendar` | owner's sign-in |
| GET POST | `/api/jarvis/call` | owner's sign-in |
| GET POST | `/api/jarvis/call/webhook` | owner's sign-in |
| POST | `/api/jarvis/capture/detect` | owner's sign-in |
| GET POST | `/api/jarvis/capture/inbox` | per-account key (no session) |
| POST | `/api/jarvis/chat` | owner's sign-in |
| GET | `/api/jarvis/connectors` | owner's sign-in |
| POST | `/api/jarvis/forms/match` | owner's sign-in |
| GET | `/api/jarvis/inbox` | owner's sign-in |
| POST | `/api/jarvis/interview` | owner's sign-in |
| POST | `/api/jarvis/memory/delete` | owner's sign-in |
| GET | `/api/jarvis/memory/list` | owner's sign-in |
| GET POST | `/api/jarvis/memory/mcp` | per-account key (no session) |
| GET POST | `/api/jarvis/memory/rules` | owner's sign-in |
| GET | `/api/jarvis/memory/rules/export` | owner's sign-in |
| POST | `/api/jarvis/memory/save` | owner's sign-in |
| POST | `/api/jarvis/memory/search` | owner's sign-in |
| GET | `/api/jarvis/memory/status` | per-account key (no session) |
| GET POST | `/api/jarvis/memory/sync` | owner's sign-in |
| GET POST DELETE | `/api/jarvis/memory/vault` | owner's sign-in |
| GET DELETE | `/api/jarvis/record/capture` | owner's sign-in |
| POST OPTIONS | `/api/jarvis/record/capture/push` | per-account key (no session) |
| POST | `/api/jarvis/record/extension` | owner's sign-in |
| POST | `/api/jarvis/record/extract` | owner's sign-in |
| POST DELETE | `/api/jarvis/record/file` | owner's sign-in |
| GET | `/api/jarvis/record/file/[id]` | owner's sign-in |
| POST OPTIONS | `/api/jarvis/record/map` | per-account key (no session) |
| POST | `/api/jarvis/record/snapshot` | owner's sign-in |
| GET OPTIONS | `/api/jarvis/record/snapshot/pull` | per-account key (no session) |
| GET POST DELETE | `/api/jarvis/record/token` | owner's sign-in |
| GET POST | `/api/jarvis/skills` | per-account key (no session) |
| POST | `/api/jarvis/skills/usage` | per-account key (no session) |
| GET | `/api/jarvis/sync-status` | owner's sign-in |
| GET POST PATCH | `/api/jarvis/vault/ops` | owner's sign-in |
| POST | `/api/new-dashboard/focus` | owner's sign-in |
| POST | `/api/new-jarvis/agent` | owner's sign-in |
| GET POST | `/api/new-jarvis/agents` | owner's sign-in |
| POST | `/api/new-jarvis/autopilot` | owner's sign-in |
| GET POST | `/api/new-jarvis/board` | owner's sign-in |
| POST | `/api/new-jarvis/devops` | owner's sign-in |
| POST | `/api/new-jarvis/enhance` | owner's sign-in |
| POST | `/api/new-jarvis/ideas` | owner's sign-in |
| GET PUT | `/api/new-jarvis/inventory` | owner's sign-in |
| GET | `/api/new-jarvis/queue` | owner's sign-in |
| GET POST | `/api/new-jarvis/requests` | owner's sign-in |
| GET | `/api/new-jarvis/requests/image` | per-account key (no session) |
| GET | `/api/new-jarvis/requests/input` | per-account key (no session) |
| POST | `/api/new-jarvis/requests/video` | per-account key (no session) |
| GET | `/api/new-jarvis/requests/watch` | owner's sign-in |
| POST | `/api/new-jarvis/watch` | owner's sign-in |
| POST | `/api/new-jarvis/web` | owner's sign-in |
| GET PATCH | `/api/site-errors` | owner's sign-in |
| POST | `/api/site-errors/autofile` | per-account key (no session) |
| GET | `/api/site-errors/feed` | per-account key (no session) |
| POST OPTIONS | `/api/site-errors/report` | per-account key (no session) |
| GET POST | `/api/studio/card-versions` | owner's sign-in |
| POST | `/api/studio/character` | owner's sign-in |
| POST | `/api/studio/film3d/plan` | owner's sign-in |
| POST | `/api/studio/film3d/video` | owner's sign-in |
| POST | `/api/studio/image` | owner's sign-in |
| POST | `/api/studio/kids-flow/plan` | owner's sign-in |
| POST | `/api/studio/video-swap/job` | owner's sign-in |
| POST | `/api/studio/workflow-maker` | owner's sign-in |

### Data & database rules

- Table `app_state` (public.app_state) · RLS on — used in `src/lib/jarvis/server/syncStatus.ts`
  - policy public.app_state · app_state_all — for all using (user_id = auth.uid()) with check (user_id = auth.uid())
- Table `finance_accounts` (public.finance_accounts) · RLS on — used in `src/lib/finance/server/store.ts`
  - policy public.finance_accounts · finance_accounts_owner — for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid())
- Table `finance_alerts` (public.finance_alerts) · RLS on — used in `src/lib/finance/server/store.ts`
  - policy public.finance_alerts · finance_alerts_owner — for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid())
- Table `finance_bill_payments` (public.finance_bill_payments) · RLS on — used in `src/lib/bills/server/store.ts`, `src/lib/finance/server/store.ts`
  - policy public.finance_bill_payments · finance_bill_payments_owner — for all using (auth.uid() = user_id) with check (auth.uid() = user_id)
- Table `finance_bills` (public.finance_bills) · RLS on — used in `src/app/api/finance/bills/route.ts`, `src/lib/bills/server/store.ts`, `src/lib/finance/server/store.ts`
  - policy public.finance_bills · finance_bills_owner — for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid())
- Table `finance_connections` (public.finance_connections) · RLS on — used in `src/lib/finance/server/store.ts`
  - policy public.finance_connections · finance_connections_owner — for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid())
- Table `finance_settings` (public.finance_settings) · RLS on — used in `src/lib/finance/server/store.ts`
  - policy public.finance_settings · finance_settings_owner — for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid())
- Table `finance_txns` (public.finance_txns) · RLS on — used in `src/lib/finance/server/store.ts`
  - policy public.finance_txns · finance_txns_owner — for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid())
- Table `jarvis_memories` (public.jarvis_memories) · RLS on — used in `src/lib/jarvis/server/memory.ts`, `src/lib/jarvis/server/skills.ts`
  - policy public.jarvis_memories · jarvis owner all — for all using (auth.uid() = user_id) with check (auth.uid() = user_id)
- Table `skills` (public.skills) · RLS on — used in `src/lib/studio/server/skills.ts`
  - policy public.skills · skills_delete_own — for delete using (auth.uid() = user_id)
  - policy public.skills · skills_insert_own — for insert with check (auth.uid() = user_id)
  - policy public.skills · skills_select_own — for select using (auth.uid() = user_id)
  - policy public.skills · skills_update_own — for update using (auth.uid() = user_id) with check (auth.uid() = user_id)
- Database function `jarvis_search` — `src/lib/jarvis/server/memory.ts`
- Saved data `forms-intake:v1` — `src/lib/new-jarvis/forms/intake.ts`
- Saved data `jarvis-bills:v1` — `src/lib/bills/store.ts`
- Saved data `jarvis-camera-watch:v1` — `src/lib/new-jarvis/useCameraWatch.ts`
- Saved data `jarvis-ideas:v1` — `src/lib/new-jarvis/useIdeas.ts`
- Saved data `jarvis-inbox-had:v1` — `src/lib/new-jarvis/inboxSync.ts`
- Saved data `jarvis-launcher:v1` — `src/lib/new-jarvis/launcher.ts`
- Saved data `jarvis-onboarding:v1` — `src/lib/new-jarvis/onboarding.ts`
- Saved data `jarvis-profile:v1` — `src/lib/jarvis-profile/useJarvisProfile.ts`
- Saved data `jarvis-said:v1` — `src/lib/new-jarvis/useIdeas.ts`
- Saved data `jarvis-share-up-skip:v1` — `src/lib/new-jarvis/shareUp.ts`
- Saved data `jarvis-watches:v1` — `src/lib/new-jarvis/watches.ts`
- Saved data `jarvis-widgets:v1` — `src/components/new-jarvis/Widgets.tsx`
- Saved data `jarvis:toolkit:v1` — `src/lib/jarvis/toolkit.ts`
- Saved data `recall:v1` — `src/lib/passwords/usePasswordVault.ts`
- Server docs (server_docs via readDoc/writeDoc) — `src/app/api/jarvis/call/webhook/route.ts`, `src/lib/jarvis/record/inbox.ts`, `src/lib/new-jarvis/server/agentsStore.ts` +4 more

### Keys & outside services

- `AI_MODEL` — `src/app/api/studio/character/route.ts`
- `AI_VISION_MODEL` — `src/app/api/studio/character/route.ts`
- `CF_ACCOUNT_ID` — `src/app/api/new-jarvis/devops/route.ts`
- `CF_API_TOKEN` — `src/app/api/new-jarvis/devops/route.ts`
- `CLAUDE_SKILLS_HOME` — `src/app/api/new-jarvis/queue/route.ts`, `src/lib/jarvis/server/masterFolder.ts`
- `CLIENT_REVIEW_UNCENSORED_MODELS` — `src/app/api/new-jarvis/agent/route.ts`
- `CLOUDFLARE_ACCOUNT_ID` — `src/app/api/new-jarvis/devops/route.ts`
- `CLOUDFLARE_API_TOKEN` — `src/app/api/new-jarvis/devops/route.ts`
- `COMPOSIO_API_KEY` — `src/lib/jarvis/server/connectors/composio.ts`
- `COMPOSIO_USER_ID` — `src/lib/jarvis/server/connectors/composio.ts`
- `FINANCE_ENC_KEY` — `src/lib/finance/crypto.ts`
- `GITHUB_TOKEN` — `src/app/api/new-jarvis/devops/route.ts`
- `H3LAB_DATA_DIR` — `src/lib/studio/server/cardVersions.ts`
- `HUB_OWNER_EMAILS` — `src/app/api/jarvis/memory/mcp/route.ts`
- `JARVIS_BOARD_PROJECT` — `src/app/api/new-jarvis/board/route.ts`
- `JARVIS_BOARD_REPO` — `src/app/api/new-jarvis/board/route.ts`, `src/app/api/new-jarvis/devops/route.ts`
- `JARVIS_CALL_PROVIDER` — `src/lib/telephony/provider.ts`
- `JARVIS_CALL_TO_NUMBER` — `src/lib/telephony/provider.ts`
- `JARVIS_CALL_WEBHOOK_SECRET` — `src/app/api/jarvis/call/webhook/route.ts`
- `JARVIS_ERRORS_TOKEN` — `src/app/api/site-errors/autofile/route.ts`, `src/app/api/site-errors/feed/route.ts`
- `JARVIS_GITHUB_REPO` — `src/app/api/new-jarvis/devops/route.ts`
- `JARVIS_GITHUB_TOKEN` — `src/app/api/new-jarvis/board/route.ts`, `src/app/api/new-jarvis/devops/route.ts`
- `JARVIS_MCP_TOKEN` — `src/lib/jarvis/server/mcpAuth.ts`
- `JARVIS_MCP_USER_ID` — `src/app/api/jarvis/capture/inbox/route.ts`, `src/app/api/jarvis/sync-status/route.ts` +1 more
- `JARVIS_OWNER_UID` — `src/app/api/site-errors/autofile/route.ts`
- `JARVIS_TYPING_MODEL` — `src/lib/new-jarvis/fastTyping.ts`
- `JARVIS_UNCENSORED_MODELS` — `src/app/api/new-jarvis/agent/route.ts`, `src/lib/new-jarvis/fastTyping.ts`
- `NEXT_PUBLIC_IPHONE_SETUP_VIDEO` — `src/components/new-jarvis/IphoneGuide.tsx`
- `NEXT_PUBLIC_JARVIS_BUILD_HARNESS` — `src/lib/new-jarvis/harness/choice.ts`
- `NEXT_PUBLIC_RELEASE` — `src/app/api/site-errors/autofile/route.ts`, `src/components/new-jarvis/SiteErrors.tsx` +2 more
- `NEXT_PUBLIC_STUDIO_BRIDGE_URL` — `src/lib/studio/render.ts`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY` — `src/lib/new-jarvis/server/requestsAuth.ts`
- `NEXT_PUBLIC_SUPABASE_URL` — `src/lib/new-jarvis/server/requestsAuth.ts`
- `OPENROUTER_API_KEY` — `src/lib/jarvis/server/embed.ts`
- `PLAID_ENV` — `src/lib/finance/providers/plaid/client.ts`
- `PLAID_WEBHOOK_URL` — `src/app/api/finance/link/route.ts`
- `RECALL_DATA_DIR` — `src/lib/jarvis/record/inbox.ts`, `src/lib/jarvis/record/server/files.ts`
- `RETELL_AGENT_ID` — `src/lib/telephony/provider.ts`
- `RETELL_API_KEY` — `src/lib/telephony/provider.ts`
- `RETELL_FROM_NUMBER` — `src/lib/telephony/provider.ts`
- `SUPABASE_ACCESS_TOKEN` — `src/app/api/new-jarvis/devops/route.ts`
- `SUPABASE_PAT` — `src/app/api/new-jarvis/devops/route.ts`
- `SUPABASE_SERVICE_ROLE_KEY` — `src/lib/jarvis/server/mcpAuth.ts`
- `TWILIO_ACCOUNT_SID` — `src/lib/telephony/provider.ts`
- `TWILIO_AUTH_TOKEN` — `src/lib/telephony/provider.ts`
- `TWILIO_FROM_NUMBER` — `src/lib/telephony/provider.ts`
- `TWILIO_VOICE_URL` — `src/lib/telephony/provider.ts`
- `VAPI_API_KEY` — `src/lib/telephony/provider.ts`
- `VAPI_ASSISTANT_ID` — `src/lib/telephony/provider.ts`
- `VAPI_PHONE_NUMBER_ID` — `src/lib/telephony/provider.ts`
- `VERCEL_API_TOKEN` — `src/app/api/new-jarvis/devops/route.ts`
- `VERCEL_TEAM_ID` — `src/app/api/new-jarvis/devops/route.ts`
- `VERCEL_TEAM_SLUG` — `src/app/api/new-jarvis/devops/route.ts`
- `VERCEL_TOKEN` — `src/app/api/new-jarvis/devops/route.ts`
- AI calls through `src/lib/ai/provider.ts` — `src/app/api/jarvis-profile/learn/route.ts`, `src/app/api/jarvis/capture/detect/route.ts`, `src/app/api/jarvis/capture/inbox/route.ts` +17 more

### Called on a schedule

- .github/workflows/errors-nightly.yml calls /api/site-errors, /api/site-errors/autofile

### Tests

- `src/app/api/jarvis/memory/mcp/route.test.ts`
- `src/components/new-jarvis/blocks.render.test.ts`
- `src/lib/armory/catalog.test.ts`
- `src/lib/bills/chat.test.ts`
- `src/lib/bills/dedupe.test.ts`
- `src/lib/bills/fromProfiles.test.ts`
- `src/lib/bills/notices.test.ts`
- `src/lib/bills/server/rows.test.ts`
- `src/lib/bills/store.test.ts`
- `src/lib/bills/view.test.ts`
- `src/lib/finance/crypto.test.ts`
- `src/lib/finance/dates.test.ts`
- `src/lib/finance/findings.test.ts`
- `src/lib/finance/fold.test.ts`
- `src/lib/finance/match.test.ts`
- `src/lib/finance/merchant.test.ts`
- `src/lib/finance/money.test.ts`
- `src/lib/finance/occurrences.test.ts`
- `src/lib/finance/providers/disconnect.test.ts`
- `src/lib/finance/providers/plaid/client.test.ts`
- `src/lib/finance/providers/plaid/live-sandbox.test.ts`
- `src/lib/finance/providers/plaid/map.test.ts`
- `src/lib/finance/providers/plaid/webhook.test.ts`
- `src/lib/finance/providers/registry.test.ts`
- `src/lib/finance/providers/simplefin/index.test.ts`
- `src/lib/finance/providers/simplefin/live-demo.test.ts`
- `src/lib/finance/providers/simplefin/map.test.ts`
- `src/lib/finance/providers/sync.test.ts`
- `src/lib/finance/reconcile.test.ts`
- `src/lib/finance/server/rows.test.ts`
- `src/lib/finance/spend.test.ts`
- `src/lib/jarvis-profile/checklist.test.ts`
- `src/lib/jarvis/agentChat.test.ts`
- `src/lib/jarvis/brief.test.ts`
- `src/lib/jarvis/graph/force.test.ts`
- `src/lib/jarvis/graph/pick.test.ts`
- `src/lib/jarvis/jarvis.test.ts`
- `src/lib/jarvis/mcpProtocol.test.ts`
- `src/lib/jarvis/record/diff.test.ts`
- `src/lib/jarvis/record/extensionBundle.test.ts`
- `src/lib/jarvis/record/fields.test.ts`
- `src/lib/jarvis/record/files.test.ts`
- `src/lib/jarvis/record/record.test.ts`
- `src/lib/jarvis/record/scan.test.ts`
- `src/lib/jarvis/server/skills.test.ts`
- `src/lib/jarvis/server/syncStatus.test.ts`
- `src/lib/jarvis/skillFormat.test.ts`
- `src/lib/jarvis/syncSteps.test.ts`
- `src/lib/jarvis/toolUsage.test.ts`
- `src/lib/jarvis/tools.test.ts`
- `src/lib/jarvis/updates.test.ts`
- `src/lib/jarvis/vault/diff.test.ts`
- `src/lib/jarvis/vault/ops.test.ts`
- `src/lib/jarvis/vault/parse.test.ts`
- `src/lib/jarvis/vault/resolve.test.ts`
- `src/lib/jarvis/voice.test.ts`
- `src/lib/memory-map/build.test.ts`
- `src/lib/memory-map/layers.test.ts`
- `src/lib/new-dashboard/new-dashboard.test.ts`
- `src/lib/new-jarvis/actions.test.ts`
- `src/lib/new-jarvis/agentTools.test.ts`
- `src/lib/new-jarvis/agents/agents.test.ts`
- `src/lib/new-jarvis/agents/connector.test.ts`
- `src/lib/new-jarvis/agents/describe.test.ts`
- `src/lib/new-jarvis/agents/templates.test.ts`
- `src/lib/new-jarvis/agents/wiring.test.ts`
- `src/lib/new-jarvis/appBuilderWiring.test.ts`
- `src/lib/new-jarvis/approvals.test.ts`
- `src/lib/new-jarvis/askEvent.test.ts`
- `src/lib/new-jarvis/autopilotChat.test.ts`
- `src/lib/new-jarvis/avatar/moves.test.ts`
- `src/lib/new-jarvis/avatar/wav.test.ts`
- `src/lib/new-jarvis/bench.test.ts`
- `src/lib/new-jarvis/board.test.ts`
- `src/lib/new-jarvis/brain/brain.test.ts`
- `src/lib/new-jarvis/brain/frontDoor.test.ts`
- `src/lib/new-jarvis/breath.test.ts`
- `src/lib/new-jarvis/bridge.test.ts`
- `src/lib/new-jarvis/browserFast.test.ts`
- `src/lib/new-jarvis/capture.test.ts`
- `src/lib/new-jarvis/chatMedia.test.ts`
- `src/lib/new-jarvis/chatModels.test.ts`
- `src/lib/new-jarvis/chime.test.ts`
- `src/lib/new-jarvis/devops.test.ts`
- `src/lib/new-jarvis/dictation.test.ts`
- `src/lib/new-jarvis/drawImage.test.ts`
- `src/lib/new-jarvis/drawWiring.test.ts`
- `src/lib/new-jarvis/errorFix.test.ts`
- `src/lib/new-jarvis/felix.test.ts`
- `src/lib/new-jarvis/forms/capture.test.ts`
- `src/lib/new-jarvis/forms/forms.e2e.test.ts`
- `src/lib/new-jarvis/forms/intake.test.ts`
- `src/lib/new-jarvis/forms/keys.test.ts`
- `src/lib/new-jarvis/forms/match.test.ts`
- `src/lib/new-jarvis/forms/quick.test.ts`
- `src/lib/new-jarvis/forms/receipts.test.ts`
- `src/lib/new-jarvis/forms/redirect.test.ts`
- `src/lib/new-jarvis/forms/remove.test.ts`
- `src/lib/new-jarvis/forms/rename.test.ts`
- `src/lib/new-jarvis/forms/renameRead.test.ts`
- `src/lib/new-jarvis/forms/resolve.test.ts`
- `src/lib/new-jarvis/forms/scope.test.ts`
- `src/lib/new-jarvis/forms/wire.test.ts`
- `src/lib/new-jarvis/harness/families.test.ts`
- `src/lib/new-jarvis/harness/lane-policy.test.ts`
- `src/lib/new-jarvis/harness/link.test.ts`
- `src/lib/new-jarvis/harness/model.test.ts`
- `src/lib/new-jarvis/harness/models.test.ts`
- `src/lib/new-jarvis/ideas.test.ts`
- `src/lib/new-jarvis/improve.test.ts`
- `src/lib/new-jarvis/inboxSync.test.ts`
- `src/lib/new-jarvis/inventory.test.ts`
- `src/lib/new-jarvis/keySetup.test.ts`
- `src/lib/new-jarvis/launcher.test.ts`
- `src/lib/new-jarvis/linkdrop/destinations.test.ts`
- `src/lib/new-jarvis/liveChat.test.ts`
- `src/lib/new-jarvis/mockupPick.test.ts`
- `src/lib/new-jarvis/persist.test.ts`
- `src/lib/new-jarvis/plainErrors.test.ts`
- `src/lib/new-jarvis/poster.test.ts`
- `src/lib/new-jarvis/queue.test.ts`
- `src/lib/new-jarvis/queueBuild.test.ts`
- `src/lib/new-jarvis/reactor.test.ts`
- `src/lib/new-jarvis/reflex.test.ts`
- `src/lib/new-jarvis/requests.test.ts`
- `src/lib/new-jarvis/runner.test.ts`
- `src/lib/new-jarvis/screenCapture.test.ts`
- `src/lib/new-jarvis/screenWatch.test.ts`
- `src/lib/new-jarvis/services.test.ts`
- `src/lib/new-jarvis/shareUp.test.ts`
- `src/lib/new-jarvis/spectrum.test.ts`
- `src/lib/new-jarvis/storage.test.ts`
- `src/lib/new-jarvis/talk.test.ts`
- `src/lib/new-jarvis/threads.test.ts`
- `src/lib/new-jarvis/triage.test.ts`
- `src/lib/new-jarvis/trust.test.ts`
- `src/lib/new-jarvis/wake.test.ts`
- `src/lib/new-jarvis/watchRules.test.ts`
- `src/lib/new-jarvis/web.test.ts`
- `src/lib/new-jarvis/widgetOrder.test.ts`
- `src/lib/new-jarvis/workbench.test.ts`
- `src/lib/passwords/crypto.test.ts`
- `src/lib/passwords/vault.test.ts`
- `src/lib/site-errors/autofile.test.ts`
- `src/lib/site-errors/log.test.ts`
- `src/lib/site-errors/triage.test.ts`
- `src/lib/site-errors/watch.test.ts`
- `src/lib/studio-home/sections.test.ts`
- `src/lib/studio-home/wall.test.ts`
- `src/lib/studio/cardVersions.test.ts`
- `src/lib/studio/characters.test.ts`
- `src/lib/studio/cinema.test.ts`
- `src/lib/studio/composite.test.ts`
- `src/lib/studio/film.test.ts`
- `src/lib/studio/film3d/film3d.test.ts`
- `src/lib/studio/kids-flow/palette.test.ts`
- `src/lib/studio/kids-flow/plan.test.ts`
- `src/lib/studio/models.test.ts`
- `src/lib/studio/panels.test.ts`
- `src/lib/studio/preflight.test.ts`
- `src/lib/studio/queueText.test.ts`
- `src/lib/studio/references.test.ts`
- `src/lib/studio/skills.test.ts`
- `src/lib/studio/stitchWindows.test.ts`
- `src/lib/studio/storyboard.test.ts`
- `src/lib/studio/video-swap/casting.test.ts`
- `src/lib/studio/video-swap/intent.test.ts`
- `src/lib/studio/video-swap/plan.test.ts`
- `src/lib/studio/workflow-maker/blueprint.test.ts`
- `src/lib/studio/workflows.test.ts`
- `src/lib/telephony/decide.test.ts`
- `src/lib/telephony/script.test.ts`
<!-- code:end -->
