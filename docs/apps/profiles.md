# Profiles

Route: `/apps/profiles` · Category: AI · Live

Record reviewed: 2026-12-27 — **the chat renames a profile, says so first, and is a popup**.
Measured live: "rename My Son to Leonard" did NOTHING (0 changes, "Here's My Son."), and
"change the name of my son's profile to Leonard" silently queued an edit to the *row* called
Full name, turning "Leo Marquez" into "Leonard". The word "name" matched a row, so the reader
searched for a row and the profile's own name was never touched by any path. One reader now
decides profile-vs-row for every brain (`intent.ts`), and the change card reads the request
back and names the profile it writes to before anything is saved

> **This file is the truth about this app.** Read it before changing the app and update it in the
> same commit. Everything above the "From the code" block is written by hand and kept; that block
> is rewritten from the code by `npm run apps:records`, and `npm run check:records` (part of
> `npm run verify`) fails when it is stale. Edit prompt: `npm run change-it -- profiles "what to change"`.

## What it does

A web of folders for the owner's life — their son, girlfriend, businesses, jobs — where every
profile opens into its own world of information. Only the current level is ever shown; you click
to go deeper. Jarvis is the way information gets in and gets found: the owner tells it things in
plain words (or drops photos in), Jarvis works out where each piece belongs and proposes the
changes, and nothing is saved until the owner taps Save. The chat is answered by the owner's
**Jarvis harness** on their PC (Claude or DeepSeek, through the local bridge) when it is on, the
hub's cloud model when it is not, and an offline reader with neither.

Design rule from the owner: show the current level, click to go deeper, use Jarvis to find or
manage anything. Not a dashboard, not a CRM, not a file manager — no charts, stats, sidebars or
tab bars.

## Features

- **The chat renames a profile, and shows what it will do before it does it (Dec 27 2026)** —
  the owner: *"i asked it to change the name of a profle to another name. it did not do it. idk
  what it did with the info … it should show the profile it is being saved to and the
  information being saved to it. users can accept or talk to the chat and say what they want
  different … that chat should be a popup and it should be responding back so users can know
  it understands."* Two separate failures, both measured against the seed before anything was
  written: `rename X to Y` fell through every branch to search and proposed nothing, and
  `change the name of X to Y` hit the generic `change <thing> to <value>` branch, which searches
  for a ROW — and "Full name" matched. The surname was being dropped into a row edit the owner
  never saw clearly, while the card he meant kept its name.
  - **One reader, every brain.** `src/lib/profiles/intent.ts` (pure, 43 tests) reads a sentence
    for a profile-level instruction before any model is asked. `readRename` covers `rename X to
    Y`, `change the name of X to Y`, `X is now called Y`, `call X Y`; it decides PROFILE vs ROW
    on everything said before the new name, so `change his full name to Leonard Marquez` is the
    row and `change the profile name to Leonard` is the card. When both readings are honest it
    proposes the one that was said and offers the other as a button — it never picks silently.
    When the profile cannot be pinned down it proposes nothing and names the real candidates.
    The offline reader calls it first (so a rename works with no PC and no key), and
    `renamePromptBlock()` teaches the harness and the cloud model the same distinction, so all
    three brains answer a rename the same way.
  - **The read-back.** `headline` / `headlineParts` derive one record line — `RENAME · My Son
    → Leonard`, old value struck through — from the CHANGES, never from what a brain said about
    them, so the words above the slip and the write underneath it cannot disagree. A signed slip
    keeps the line it was signed with (`splitHeadline`): re-deriving it afterwards reads
    "Leonard → Leonard", because by then the rename has happened.
  - **The profile it writes to.** `targetOf` names the target before anything is applied, and
    the card shows it as a tappable SAVING TO row with the profile's mark and its path — the
    old right-hand panel said this across the room, and on a phone never at all.
  - **Say what you want different.** "Not what I meant" swaps the slip for the other reading in
    place, without retyping the request; the chips Jarvis offers are now shown in the small peek
    card too, because "which of these did you mean?" with the answers hidden is a dead end.
  - **A popup.** The chat sheet is a centred 640px popup on a laptop and a bottom sheet with a
    handle on a phone, one column. A proposed change is the one pale object on screen — a paper
    amendment slip, unsigned — and Save is a stamp you tap or drag across it. "Changed today"
    moved into a header drawer, so nothing the old panel did was lost.

- **A row can be held back from the AI, and the board says when one should be (Dec 25 2026)** —
  found in passing while photographing the Forms profile wall: My Son carried a row labelled
  `ssn` as an ORDINARY row. Nothing was leaking, and nothing was stopping it either — until now
  the only thing that ever set `secret`/`noAi` was `imports.ts`, when the Life record said a
  field was sensitive. A number typed by hand, said in a chat or read off a photo sat in plain
  sight, counted as "a detail a form can use", and showed in the profile card's sample. The
  owner asked for one thing — *"Yes, mark it secret"* — and there was no way to do it: no change
  op touched those flags and no button existed.
  - **The flip.** `hold_item` (`src/lib/profiles/types.ts`, applied in `changes.ts`) sets or
    clears `secret` + `noAi` on one row, with an inverse that carries the exact prior flags back,
    so a row that was masked but AI-readable returns to being exactly that. It is **not** in
    `PUBLIC_OPS`: a brain that could un-hold a row could help itself to the number the row is
    keeping from it.
  - **The control.** Every row has a lock in its action strip, and a held row wears a visible
    `held back` chip beside its label — visible without hovering, because the strip is invisible
    on a phone.
  - **The nudge.** A row that reads sensitive and is still being handed out shows an amber line
    IN the row: what it is, and a `Keep it private` button. One press, right where the problem
    is.
  - **The guard.** `sensitivityOf` (`src/lib/profiles/sensitive.ts`) grades a label and the
    SHAPE of its value in two tiers. `never` — SSN, password, PIN, CVV, API key, seed phrase —
    is held back the moment the row is made, however it was typed, including when a model filed
    it. `warn` — account/routing/card/licence/passport number, or a run of 13+ digits — is left
    alone and nudged, because a form may genuinely need it and holding a row stops it being
    fillable at all. Counted in digits, not characters: a phone number is not a card number, and
    a warning that cries wolf is a warning nobody reads.

- **Each profile card has its own spotlight (Dec 9 2026)** — the bento cards are wrapped in
  Magic UI's Magic Card in orb mode (`data-component="@magicui/magic-card"`), a spring-tracked
  glow in that profile's own hue, behind the glass. It REPLACES the card's hand-rolled `::after`
  spotlight rather than sitting on top of it: two spotlights on one card is mud, and the CSS one
  could not be sprung, blurred, or stilled under reduced motion. The 3D tilt stays.

- **Talk to it** — the hub's voice ("Jarvis, …") goes to the Profiles chat on any Profiles page,
  opens the answer in the peek card and reads it back, saying when changes are waiting for Save.
  Its one voice button is Jarvis's living 3D avatar (Nov 2026): at the start of the chat bar, in
  place of the old decorative orb, and in the open chat where the Dictate mic was (the Dictate mic
  is gone — one voice button, owner's rule). Tap the face to talk, tap again to stop; the ▾ beside
  it opens the avatar's settings above it.
- **The one Profiles app (Nov 2026)** — the same app is Jarvis › Dashboard › Profile, the
  Dashboard's Profiles tab and `/apps/profiles`. The old Profile tabs (Who you are, Business &
  personal, Life record, How you work) are gone from Jarvis; **Connections**, the **Backend
  checklist**, **Finish setup** and **Saved documents** live in Profiles › Settings (inside
  Jarvis). `/apps/jarvis#connections` opens Settings with Connections expanded.
- **Your existing profiles come in** — every Dashboard profile is imported once (businesses into
  My Businesses, people where they belong, accounts and passwords as private rows); the Life
  record is synced into My Profile every time Profiles opens, updated in place, its Work history
  becoming job profiles inside My Jobs. The examples clear themselves the moment real data
  arrives.
- **Read my screen feeds Profiles** — it stays in the main Jarvis chat bar; what it saves to the
  Life record shows up in My Profile straight away (it fires `jarvis:record-changed`).
- **The one identity system (Nov 2026)** — every person profile IS a Jarvis identity: its
  profile id is the one id Camera Autopilot, the Images library (Dashboard Folders/Photos),
  Jarvis Memory and the LLM harness use for that person (`src/lib/identity/`, spec
  `docs/superpowers/specs/unified-identity.md`). Renames, nicknames, the profile picture and face
  references flow out to all of them; nothing else can mint a person.
- **Synced with Folders, Memory and Photos — one way** — each real profile gets a folder under
  "Profiles" in the Dashboard (nested and moved/renamed with it) holding a searchable note of its
  details (private rows left out); photos uploaded to a profile are copied to Photos › <profile>.
  Folders and copied photos of a person carry their identity id. **Nothing comes back by
  itself**: pictures in the Images library are not shown in the profile and can never become a
  profile picture or a face reference. The gallery's **From Images library** button lists that
  person's library pictures so the owner can pick some in — the only road from the library in.
- **Profile picture and face references** — in a person's lightbox: *Make profile picture* and
  *Use for face recognition*; gallery tiles show a star / face badge. Person › Settings › **Face
  recognition**: the consent switch (off = their face data is deleted everywhere), the profile
  picture, the reference strip and *Add reference photos* (uploads straight into the profile).
- **Every profile photo is offered to recognition, and confirmed once (Dec 2026)** — the bug this
  fixes: only the *Add reference photos* button ever set the `ref` flag, so photos added the
  ordinary way — the gallery's **Add photos**, the Images-library picker, Jarvis dropping one in —
  sat in the profile doing nothing, and face recognition never looked for that person. Now every
  photo in a person's profile that is not already a reference is a **candidate**
  (`src/lib/identity/enroll.ts`), derived rather than written, so photos already sitting in
  profiles catch up by themselves. Vision reads them first (`POST /api/identity/face-check`) and
  says of each: one clear face, more than one face, no face in it (a logo, a letter, a
  screenshot, the dog), or hard to read — the clear faces arrive pre-ticked, the rest listed with
  the reason beside the picture. The owner confirms, and that one tap does everything: the photos
  become references, the person's face recognition **switches itself on** if it was off, and
  `syncIdentity()` builds the templates and hands them to Camera Autopilot. No second switch, no
  apply button. A photo turned down is remembered and never offered again. The confirm card and
  the roster of who is being looked for appear in **both** places the owner looks: Profiles ›
  Face recognition (per person and for everyone) and the **Photos** tab, above the review queue —
  because that is where someone stands when they ask why a photo was not filed under their son.
- **"Look through the photos already here for Leo" (Dec 2026)** — enrolling someone only points
  Camera Autopilot at photos that arrive from now on. Everything already filed was triaged when
  nobody knew that face, so the son's photos sit in Unsorted under nobody's name. The catch-up is
  a row in the **Photos** tab (Profiles › Face recognition carries a note pointing at it, since
  the library is not in Profiles): it says how many pictures have never been checked for that
  person and that it is one AI look each, and it only runs when the owner presses the button.
  Six photos per call, one call at a time, stoppable at any point and it keeps what it found
  (`src/lib/identity/sweep.ts` for the rules, `sweepRun.ts` for the run,
  `POST /api/identity/face-sweep` for the look). Each picture is read at full size out of this
  device's storage, never the 180px card thumbnail — a face at the edge of the frame is not in
  that crop at all, and photos whose pixels this browser no longer holds are counted and named as
  only checkable on the device they came in on. Sure matches arrive ticked, maybes do not. A
  confirmed match **tags** the picture with the person so it turns up under their name
  everywhere; it is never moved, because re-filing hundreds of photos is a far bigger action than
  the owner asked for. Every photo looked at is remembered (`identity-swept:v1`), so looking
  again only costs the ones that arrived since.
- **A rename reaches every copy of it (Dec 2026)** — Profiles is the one people store, but the
  person's NAME is copied into several places at sync time: the Photos person, the word tagged on
  their photos, the identity card Jarvis is handed in chat. A page used to settle Profiles against
  the account once, at load, and never again — so renaming a child on a phone left a laptop tab
  open since breakfast showing the old name everywhere, with nothing on screen saying it was
  stale. Now an open page picks the edit up by itself (`src/lib/identity/live.ts`): instantly from
  another tab on the same device (a `storage` event, no request), when the owner comes back to the
  tab, and on a slow tick while the tab is actually visible — a hidden tab is left alone rather
  than spending Supabase quota on pixels nobody is looking at. Anything that changed is pushed
  back out through `syncIdentity`, so the Photos people list, the face templates and the memory
  cards follow. The tag word follows too: the word last written for each person is remembered
  (`identity-name-tags:v1`), and a rename rewrites it across every photo of theirs in one pass
  (`src/lib/identity/tags.ts`) — only the tag this wrote, never one the owner typed.
- **Face recognition for Camera Autopilot** — Autopilot matches new photos ONLY against the
  reference photos authorized in profiles, for people whose consent is on. Profiles › Settings ›
  Face recognition holds the master switch, the two thresholds (file-by and ask-me), whether face
  data is encrypted (`IDENTITY_ENC_KEY`), possible duplicate people, and *Delete face data*.
  Faces the Photos tab already had were carried into the matching profile once (consent marked
  "carried over"); a person with no profile got one.
- **Jarvis knows who you mean** — every Jarvis chat, the New Jarvis agent and the Autopilot chat
  get a PEOPLE block built from the identities (names, nicknames, relationship, safe facts),
  people the message names first, and a word that fits two people is flagged so Jarvis asks.
  Each person is also one `identity` memory (`identity:<id>`) so search, the jarvis-memory MCP
  and the harness find "who is Brandy". Photos dropped into the Profiles chat are run through
  recognition; a sure match decides where they are filed, an unsure one is only mentioned.
- **New profiles start from what is already known** — "create a profile for my 3D printing
  business" searches Jarvis Memory and the Dashboard's folders, notes and photos first, files
  what it finds into the new profile (cited), puts it in the right parent (a teacher inside the
  child's School, a business inside My Businesses, a job inside My Jobs) and asks questions for
  that kind of profile: equipment with purchase date, seller and price, vendors, websites and
  which email is used for which site for a business; school, doctor and sizes for a child;
  anniversary and favorites for a partner; codes, coworkers and payday for a job. After saving,
  the chat stays with the new profile so the answers are filed there.
- **It looks things up for you (Nov 2026)** — a question about the owner's *records* ("what's my
  son's teacher's email") is answered from the profiles as before. A question about how something
  *works* ("how do I set up the RIP software", "why won't it print white", "what temperature for
  the shaker") is searched on the web first and answered from real pages, each one shown as a Web
  source card under the answer. Search is free and needs no key or account — DuckDuckGo
  server-side, with the top two results opened and read in full, since a snippet names a page but
  can't give a setting. The split is deliberate: facts about the owner's life still come only from
  the outline and are never invented, and a researched fact is an answer, not a row — it is never
  written into a profile unless the owner asks. With nothing found, the chat says it hasn't
  checked rather than guessing a menu path.
- **Equipment profiles ask the questions that make an answer correct** — a machine is the one
  profile where the owner's own words are never enough: a shop listing like *"Lancelot M1630 Pro
  A3 13-inch all-in-one DTF kit with auto powder shaker"* is a bundle name, and the same name
  ships with or without the shaker, the cutter or a pre-loaded laptop. So a machine now gets its
  own intake guide (Details, Software, Supplies, Settings that work, Maintenance, Problems and
  fixes, Purchase, Support) and is asked for the model and serial *on the plate*, the software and
  its version, what it consumes and by which brand, the settings that already work, and what else
  it needs to run. "Add my DTF printer" gets that guide; "add my printing business" still gets the
  business one, and each machine inside a business becomes its own profile.
- **It says what it would need to know** — when a how-to question lands on a machine whose profile
  is missing the facts that would change the answer (no software, no consumables, no computer), the
  chat answers as far as it honestly can, then asks for the one or two that matter most for *that*
  question, with a half-sentence on why each changes the answer, offered as chips. It never
  recites the whole form and never refuses to answer because something is missing.
- **Never-send-to-AI values** — what the Life record marks sensitive (SSN and the like) and
  imported passwords are withheld from every prompt; the owner can still tap to see them.

- **Profiles home** — only the main profiles, as glass cards. Each shows its next upcoming date
  and a peek of what's inside; My Profile shows who it is connected to. Hover lifts a card and
  lights it in that profile's colour.
- **Webbed folders** — every profile has one home (its path) and can be linked inside other
  profiles. My Son lives on the home screen and is also linked inside My Profile.
- **People are round, things are square** — a person gets a glowing round mark; a business, job,
  place or object a rounded-square tile with an icon.
- **Every world has its own light** — opening a profile shifts the whole background to its hue;
  its mark flies from the card into the page header.
- **Profile pages** — profiles inside it as mini-app folder cards (each previews its contents),
  a Photos and videos card, then sections of details that fold open. Sections exist only when they
  have rows. Rows can be copied, edited in place, removed (with Undo) and added.
- **Private values** — codes, serials and account numbers are hidden until tapped (setting).
- **Gallery** — every photo and video in a profile and everything inside it, filterable by
  sub-profile, photos or videos; lightbox with arrow keys; add photos by upload.
- **Settings** — per profile: name, description, colour, icon or initials, "Jarvis can search
  this profile", where it lives and is linked, Archive (undoable). App: which brain answers,
  harness status, hide private values, clear or restore the examples, start a fresh conversation,
  restore archived profiles.
- **Jarvis, four sizes** — orb while scrolling, a bar on every page (`/` to focus; focus offers
  questions for the page), a peek card for quick answers, and a full conversation sheet.
- **Answers with sources** — the answer first, then source cards with the path
  (`MY BUSINESSES › NORTHSIDE PRINTS › BUSINESS EMAILS`); tapping one flies there level by level
  and flashes the row. Photo answers show a strip and Open gallery.
- **Telling Jarvis things** — one message can become several changes (a new profile, rows in
  it, a date filed in two places). They show as one card — "3 changes waiting for your OK" — with
  Save all, Review each (untick any) and Cancel. Follow-up questions come with quick replies.
- **Live panel** — while changes wait, the right side of the sheet shows the profile being
  written, new rows glowing, and the path it is filed into. Otherwise it is Changed today: every
  save with Undo.
- **Drop photos into the chat** — Jarvis files them into the right profile's photos.
- **Dictation** in the chat where the browser supports it.
- **Examples** — a first visit opens on a clearly marked example world, cleared in one tap
  (anything the owner added is kept).
- **Voice and writing (Dec 2026)** — the other half of a profile's identity, next to the photo,
  in Person › Settings › *Voice and writing* (`src/components/profiles/style.tsx`, engine
  `src/lib/profiles/style.ts`). Two slots that start **empty on purpose**, because neither can be
  guessed from anything else on the page: a **recording** of them talking (MediaRecorder, with the
  browser's own speech recognition writing down what was said — free, on-device, the same engine
  as talk-to-type; a browser without it keeps the audio and says plainly there is nothing to read)
  and **something they wrote**. Each gets a **read**: the arithmetic (sentence length, pace,
  contractions, exclamations, emoji, hedges, first person — always, no key needed) plus prose from
  a model on top (`/api/profiles/style`). The read's one line goes into every Jarvis chat turn
  (`styleDigest` in the context) and into `get_profile`, so anything drafted for them sounds like
  them in Jarvis and in Claude Code both. Replacing a sample makes its old read stale on sight.
- **Voice cloning is off, and says who would get the audio** — one switch per person, naming the
  provider, with a confirm step. It is the only thing that lets a recording leave the device, it
  is tied to that exact recording (a new one switches it off and says so), and `patch_node` is
  not a `PUBLIC_OP`, so **no brain can grant it** (`style.test.ts` guards that).
- **Claude Code can read the record (Dec 2026)** — the memory connector's `get_profile` tool
  (`src/lib/profiles/forAgent.ts` + `server/read.ts`) hands an outside agent the same web the
  owner sees, stricter: `noAi` rows are left out entirely and `secret` values are **masked**, so
  it learns a door code exists and never the digits. Read-only; to add something it proposes and
  the owner confirms in Jarvis. Together with the capture hook (Claude Code → Jarvis) that is
  both directions of one record.
- **Syncs across devices** via the hub's app_state blob sync when Supabase is configured; local
  only otherwise.

## Must keep working

- **A removal has two halves.** A row the Life record fills is bound to it by
  `node.recordKeys`. `applyChanges` cuts that binding on `remove_item` and names the key;
  whoever writes the board (the Profiles page, the Forms intake) clears the value out of the
  record too. A removal that stops at the board is undone by `withImports` on the next page
  load — that is exactly what the owner saw on 2026-12-25, twice.
- **Undo puts both halves back.** The log entry carries `record`, the restore relinks
  `recordKeys`, and the record is filled again — otherwise Undo restores a row the record no
  longer holds, and the next load adds a second copy beside it.
- **A held row is held everywhere.** `secret`/`noAi` rows stay out of `resolve.ts` candidates,
  the `forAgent` digest, `recallBridge` notes, the Websites library and `cardDetail`'s rows —
  they are counted as "kept back" instead. Marking a row private has to be the end of it.
- **No model may flip it.** `hold_item` stays out of `PUBLIC_OPS`, so `sanitizeChanges` drops it
  from anything a brain returns.
- **Nothing is held back quietly that a form might need.** Only `never`-level rows are marked on
  their own; `warn` asks.
- **The lock and the chip survive a phone.** The row's action strip only appears on hover, so the
  `held back` chip and the amber `Keep it private` line must stay outside it.

- **One spotlight per card, in that profile's hue.** Both ends of the glow AND the rim gradient
  (`gradientFrom`/`gradientTo`, which colour the rim in orb mode too) stay inside the profile's
  own hue family. Left at the component's defaults they washed every card purple-and-pink
  whatever its hue.

- Jarvis › Profile shows only Profiles, and Profiles › Settings shows Connections and the Backend
  checklist working.
- Profiles never writes the Dashboard store on a device that has no Dashboard copy (it would
  overwrite the account's real folders); it reconciles first (`recallBridge.ts` `syncToRecall`).
- Life record sensitive values and imported passwords never reach a prompt (`noAi`).
- A voice recording never leaves the device unless cloning is authorized for **that** recording:
  `canClone` wants a recording, a granted consent, a named provider and a matching fingerprint.
- Nothing a model returns can set a voice sample, a writing sample or clone consent: those ride
  on `patch_node`, which `sanitizeChanges` drops.
- `get_profile` never carries a credential: `noAi` out, `secret` masked, audio never serialised.
- **One-way images**: a Profile upload is copied into the Images library; a library picture
  never appears in the profile, never becomes its picture or a face reference unless the owner
  picks it in from the profile (`patch_media` refuses `fromRecall`; `libraryMediaFor` is only
  the picker). Covered by `src/lib/identity/identity.test.ts`.
- Face recognition is consent-gated per person; switching it off or *Delete face data* removes
  the face templates and the Autopilot description, and they are never in a prompt or a memory.
- One person = one identity: Camera Autopilot adopts a same-named Photos person instead of
  making a second one; `identityIds` / `identityId` are set on library pictures and folders.

- Asking "What email do I use for my printing suppliers?", "What is the gas code at my job?",
  "Show me pictures of my son" and "Move my son's teacher profile into his school folder" on the
  examples gives the right answer or change (covered by `src/lib/profiles/profiles.test.ts`).
- Nothing Jarvis proposes is saved without Save; every save can be undone.
- The harness thread never gets to act: it is started strict and every gate is refused.
- With no PC, no keys and no network the chat still answers (offline reader).
- Esc closes the innermost thing first: lightbox, chat, peek, then goes back a level.

## Requested, not built yet

- Photos are stored as downscaled JPEG data in the synced blob; a large library will want
  Supabase Storage.
- Searching the owner's jarvis-memory store and folders beyond Profiles' own Memory notes.
- On-device face detection/embeddings (MediaPipe is already a dependency) to crop references to
  the face and give a numeric similarity alongside the vision model's.
- Merge two duplicate person profiles in one step (today: flagged, archive one by hand).

<!-- code:start -->
## From the code

_Rewritten by `npm run apps:records` from the source — do not edit by hand. `npm run check:records` fails when it is out of date._

### Where it lives

- Page `/apps/profiles` — owner's sign-in
- `src/app/api/profiles/`
- `src/components/profiles/`
- `src/lib/profiles/`

### Sign-in & who can use it

- _No sign-in code of its own; the hub middleware decides access (see routes below)._

### Server routes

| Methods | Route | Who can call it |
|---|---|---|
| POST | `/api/profiles/agent` | owner's sign-in |
| POST | `/api/profiles/research` | owner's sign-in |
| POST | `/api/profiles/style` | owner's sign-in |

### Data & database rules

- Table `app_state` (public.app_state) · RLS on — used in `src/lib/profiles/server/read.ts`
  - policy public.app_state · app_state_all — for all using (user_id = auth.uid()) with check (user_id = auth.uid())
- Saved data `profiles:v1` — `src/lib/profiles/server/read.ts`, `src/lib/profiles/useProfiles.ts`

### Keys & outside services

- AI calls through `src/lib/ai/provider.ts` — `src/app/api/profiles/agent/route.ts`, `src/app/api/profiles/style/route.ts`

### Tests

- `src/lib/profiles/forAgent.test.ts`
- `src/lib/profiles/integrations.test.ts`
- `src/lib/profiles/intent.test.ts`
- `src/lib/profiles/profiles.test.ts`
- `src/lib/profiles/recordLink.test.ts`
- `src/lib/profiles/research.test.ts`
- `src/lib/profiles/sensitive.test.ts`
- `src/lib/profiles/style.test.ts`
<!-- code:end -->
