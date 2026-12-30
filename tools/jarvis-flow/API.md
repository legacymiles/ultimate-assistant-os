# gflow image — the API

**Read this before using gflow.** It is the contract: what it takes, what it
gives back, what it costs, and the ten things that have already caught
somebody out. The skill (`jarvis-flow`) says *when* to reach for this tool; this
file says *how* it behaves.

**Writing code inside the plugins app?** Read **`docs/images.md`** instead —
a hub page does not call this endpoint directly, it calls `drawOnMyPc()`, which
handles queueing, reshaping and the step down to Flux. This file is the
contract for the CLI and the HTTP endpoint themselves.

Owner's name for it: **gflow image**, or just **gflow**. The folder and skill id
stay `jarvis-flow` — the title is what people say, the id is what code points
at. Do not rename the id.

---

## 1. What it is, in one paragraph

gflow draws images with **Nano Banana 3 / 2.1** by driving **Google Flow**
(flow.google.com) in a real Chrome window on a **separate Google account**.
Flow has no API; this is browser automation. When the daily Nano Banana pools
run out it falls back to **Flux 2 Klein** on the owner's own GPU, so a set never
comes back short. Two front doors, one engine.

---

## 2. The two front doors

Both run the same loop (`flow-run.mjs`). They never disagree because there is
only one of them.

### CLI — for a Claude Code session with a shell

```powershell
node tools\jarvis-flow\flow.mjs status      # is it signed in?
node tools\jarvis-flow\flow.mjs quota       # what is left today
node tools\jarvis-flow\flow.mjs draw "<prompt>" [options]
node tools\jarvis-flow\flow.mjs signin      # opens a VISIBLE window for the owner
node tools\jarvis-flow\flow.mjs allow-uploads   # once, so --ref works on Nano Banana
```

| Option | Meaning |
|---|---|
| `--count N` | How many images in the set. Default 1. |
| `--out DIR` | Where to write them. Default: the current directory. |
| `--model nb3\|2.1` | Pin every image to one model instead of using the ladder. |
| `--size 1k\|2k` | 2k needs a paid Flow plan; on the free tier it is refused. |
| `--ref PATH` | Your own picture to draw from. Repeatable. Works on BOTH lanes. §6. |

Exit codes: `0` drew at least one image · `1` drew nothing · `2` not signed in.

### HTTP — for hub pages, Jarvis, anything without a shell

```bash
node tools/jarvis-flow/flow-serve.mjs       # 127.0.0.1:3392
```

| Route | Does |
|---|---|
| `GET /health` | `{ ok, busy, browserOpen, session, drawer: { up, model, why }, pools }` |
| `GET /quota` | `{ ok, plan, pools }` |
| `POST /draw` | the body below |
| `POST /signin` | opens Google's own login screen, on screen and in front (§11) |
| `GET /signin/open` | the same, from a plain navigation — the Windows notification's button (§11a) |
| `GET /signin/status` | `{ signedIn, signingIn, at, image }` — poll it; `image` is a live screenshot |
| `POST /signin/close` | parks the window off-screen again |

```jsonc
// POST /draw
{
  "prompt": "a brass diving helmet on a workbench",  // required
  "count": 3,                                         // 1..20, default 1
  "size": "1k",                                       // "1k" | "2k"
  "model": "2.1",                                     // optional pin, see §5
  "refs": ["data:image/jpeg;base64,..."]              // up to 8, see §6
}
```

```jsonc
// 200
{
  "ok": true, "drawn": 3, "asked": 3,
  "images": [
    { "index": 1, "image": "data:image/jpeg;base64,...",
      "lane": "flow", "pool": "nb3-1k",
      "label": "Nano Banana 3 (1K)", "why": "lead image", "left": 18 }
  ],
  "notes": ["..."],       // things the caller should know
  "log":   ["1/3  Nano Banana 3 (1K) — lead image", "..."]   // what the CLI would print
}
```

`/draw` also answers `signinWanted: true` when the set met an expired Google
session. The pictures still come back (§11); this is what the caller turns into
a sign-in prompt.

Errors: `400` no prompt or bad JSON · `404` wrong path · **`429` already
drawing** (one set at a time — Flow and the card each do one thing at once) ·
`500` with `error`.

Guards: binds 127.0.0.1 only **and** checks the remote address; `count` capped
at 20 so one call cannot spend the day; 2 MiB body limit; Chrome closed after
10 minutes idle.

**A hub page can call this even though the site is a Cloudflare Worker.** The
Worker cannot reach loopback, but the owner's *browser* is on the machine. That
is what the private-network CORS header is for — the same route
`src/lib/image-studio/styleprint/localDraw.ts` already takes for WanGP.

---

## 3. The ladder — the single most important thing

A **set** leads on Nano Banana 3 and continues on **2.1**, with the lead image
attached as a reference so the rest match it.

```
image 1  → Nano Banana 3          (the lead; no reference)
image 2+ → Nano Banana 2.1        (lead attached, so they match)
```

So a set of six costs **one** NB3 call, not six.

### ONE Nano Banana 3 a day — the owner's rule, and it is enforced

The ladder above is per **set**, and that left a hole: a session drawing one
image at a time starts a new set every call, so every call led on NB3. Ten
one-off draws spent ten of the twenty. Nobody was doing anything wrong.

So since 2026-12-24 the lead is rationed **per day as well as per set**:

```
the day's FIRST set   → leads on Nano Banana 3
every set after it    → leads on Nano Banana 2.1   (NB3 untouched)
```

It is not about running out — it holds the good model back even with nineteen
left, because the point is not to spend it on work nobody asked to be good.
The allowance returns when the ledger's 24-hour window rolls over, and the
output says plainly when it held back:

```
note: Nano Banana 3 has already drawn today, so this set leads on 2.1 to keep
      the 20-a-day pool for work that needs it.
```

**Need the good model anyway? Ask for it by name** — `--model nb3`, or
`"model": "nb3"` over HTTP. A pin skips the ladder entirely and is the whole
reason pinning exists: deliberate beats accidental. Use it for the one image
that has to be right — a hero shot, an icon, anything with legible text — not
as a habit.

The knob is `NB3_LEADS_PER_DAY` in `flow-set.mjs`. **Do not raise it** unless
the owner says so.

> **Ask for the whole set in ONE call.** Separate calls do not match each
> other, and only the first of the day gets the good model — so six one-image
> calls now give you one good image and five that lead on 2.1 with nothing
> tying them together. One call with `--count 6` gives six that match.

When a pool is spent the step falls down the ladder and says so:

```
Nano Banana 3  →  Nano Banana 2.1  →  Flux 2 Klein on the owner's card
```

Flux is a real step down. Ask both for a diving helmet and Nano Banana gives a
diving helmet; Flux gives a brass cap. Every line of the log names the model
that drew that image — read it before judging the output.

---

## 4. Outputs — "it drew two and I asked for one"

Flow's composer ships on **x2 outputs**. Left alone, every prompt costs two out
of the daily pool. gflow sets **x1** on every Flow image, in:

> project → the gear, **"Agent settings"** → **"Image defaults"**

(Not `button.settings-trigger-button`, which is a 0x0 invisible decoy.) The
same panel holds the model radios, so the model and the output count are set
together, per image — which is why a set can change model between images.

Verified 2026-12-23: after `setImageDefaults`, the x1 control reads
`aria-checked="true"`. It is a `mat-button-toggle` — the clickable element is
the ancestor `button[role=radio]`, not the `span.toggle-text` that carries the
"x1" label.

**Two real caveats.**

**(a) The first image on a fresh profile is not ours to set.** The settings
panel only exists *inside a project*, and a project only exists once something
has been generated. So image 1 of a brand-new profile draws on Flow's own
defaults — x2, and whatever model was last selected. There is nothing to set
beforehand; from image 2 on, gflow owns the model and the count. The project is
then remembered in the ledger, so this happens once per profile, not once per
run.

**(b) One image can appear as several URLs.** Flow renders an asset in more
than one place and the `/asb/` tokens differ, so two URLs for the *same*
picture do not match even after the size suffix is stripped. Measured: a
one-image generation gave two URLs whose bytes hashed **identically**.

> This bit once already. Collecting "all the new URLs" looked like catching a
> hidden x2 — it saved the same picture twice and charged the pool twice for
> it. The engine now deduplicates by **content hash**, which is the only
> honest test. A genuine multi-output generation still gives several distinct
> hashes; those are all kept and all charged, and the run says so.

## 5. Pinning a model

`--model` / `"model"` accepts the pool ids and the obvious aliases:

| You pass | You get |
|---|---|
| `nb3`, `nb3-1k`, `Nano Banana 3` | Nano Banana 3, 1K |
| `2.1`, `nb21`, `Nano Banana 2.1` | Nano Banana 2.1 / 2 Lite |
| anything unknown | **null — you get the normal ladder**, not an error |

One resolver, `poolFromName()` in `flow-quota.mjs`, serves both front doors.

> This argument was silently ignored for a while: the endpoint checked
> `POOLS[body.model]`, but `POOLS` is keyed by constant name (`NB3_1K`), not by
> pool id, so the lookup was always `undefined`. Nothing failed — the picture
> came back, on prompt, good quality — and only the quota ledger refusing to add
> up gave it away. **A wrong route is invisible when every route returns
> something plausible.**

---

## 6. Reference images — yes, this is supported

**You can hand gflow your own picture to draw from**, and that is a first-class
use of it: keeping a character consistent across a set, matching a product
shot, holding a style. This section is the one people get wrong, because
**two different things** here are both called a reference.

### 6a. The internal lead reference — always on, nothing to do

Images 2..n of a set automatically get image 1 attached, so the set matches.
This is the ladder in §3. You do not pass anything; you cannot turn it off.

### 6b. Your own reference image — `--ref` / `"refs"`

A picture **you** supply: a product shot, a character, a style plate, "draw it
like this".

**For consistent characters**, pass the same reference on every call. Within one
set the lead reference (6a) already holds the character steady; across separate
calls, or across days, your own reference is what carries it, because the lead
only lives for the length of one set.

```powershell
node tools\jarvis-flow\flow.mjs draw "the same helmet, underwater" --ref .\helmet.jpg
```

```jsonc
{ "prompt": "the same helmet, underwater", "refs": ["data:image/jpeg;base64,..."] }
```

CLI takes **paths**; HTTP takes **data URLs** (it shares no filesystem with its
caller). Both become data URLs internally. png / jpg / webp / gif. Max 8.

**Both lanes use them**, since 2026-12-23:

| Lane | Uses your reference? |
|---|---|
| **Nano Banana 3 / 2.1** (Flow) | **Yes** — uploaded and attached per image |
| **Flux 2 Klein** (the owner's card) | **Yes** — passed as a data URL |

Flow gates the **first upload on a profile** behind a dialog the automation must
not click:

> **Rights to use this image** — "Make sure you have the necessary rights to any
> content or files that you upload, including content of minors… you must comply
> with Google's Prohibited Use Policy." **[Cancel] [I agree]**

Accepting terms on the owner's behalf is not something a session does. So there
is a command that puts them in front of it and waits:

```powershell
node tools\jarvis-flow\flow.mjs allow-uploads
```

It opens a **visible** window, gets as far as the dialog, and records the
agreement **only after Flow actually accepts an upload** — a dismissed dialog
looks the same as a cancelled one, so the upload landing is the proof. The
answer lives on the profile (`uploadsAllowed` in the ledger), not in source, so
nothing has to be edited to switch it on. Until it is given, a Flow step with
refs **says** it could not use them rather than drawing something that ignores
your picture.

**"Attached" means a chip in the prompt box, nothing less** (2026-12-30). An
upload can reach the library and never reach the prompt, and the prompt box
looks fine either way. Both attach functions count
`flow-ingredient-bar flow-ingredient-chip` and report a miss unless the count
rose. The menu lists uploads as `role="option"`; one click attaches and closes
it. The **home composer has no upload button**, so a draw with references opens
a project first (free).

**Two things about uploads that cost an hour:**

- **An uploaded file has NO thumbnail.** It is listed by name with a generic
  file icon (`image fb-1.jpg Image`), so the count of items carrying an `<img>`
  goes *down* after an upload, not up. Diffing thumbnails — which is how the
  lead image in 6a is found — silently finds nothing and drops the reference.
  Uploads are matched by **filename**; library items are matched by thumbnail
  URL. Two different lists, two different rules.
- **The filename must be unique per run.** Flow keeps every past upload in that
  list forever, so a second `ref-1.jpg` would attach the one from last week.
  `refToFile` stamps each name.

### 6c. A reference costs VRAM

Measured on the 6 GB card: **1280×720 with a reference fails outright**
("unsufficient VRAM" — WanGP's own spelling), while **960×544 draws in 19 s**.
So `sizeFor()` quietly drops to 960×544 whenever a reference is attached. A
smaller picture that exists beats a bigger one that does not.

---

## 7. Quota — what it costs and how it is counted

Free tier, per day: **20** Nano Banana 3 (1K) · **400** Nano Banana 2.1 / 2 Lite
combined. (Plus & Pro: 150 / 1,000. 2K needs a paid plan.) Images cost **no**
Flow credits — the pools are the limit.

Pools reset **24 hours after the first generation in that pool**, not at
midnight. `quota` prints the real reset time per pool.

**The ledger is ours, not Google's.** `out/flow-quota.json` counts what *gflow*
drew. Images drawn by hand in the Flow UI, or by another session on another
machine, are not in it — so the real remaining quota can be lower than it says.
If a draw fails with Flow's own limit message while the ledger says there is
room, believe Flow.

> **Check the ledger after a session.** It is the only thing that reconciles,
> and it is what caught §5. If the numbers do not add up, something drew that
> you did not account for.

---

## 8. Where everything is

| File | Owns |
|---|---|
| `flow.mjs` | the CLI: arguments, printing, writing files |
| `flow-serve.mjs` | the HTTP endpoint: routing, guards, data URLs |
| `flow-run.mjs` | **the draw loop — the one copy.** Never write a second |
| `flow-set.mjs` | the ladder (pure): which model draws which image, and why |
| `flow-quota.mjs` | pools, limits, windows, `poolFromName` (pure) |
| `flow-refs.mjs` | caller reference images, and the Flow-upload gate (§6) |
| `flow-draw.mjs` | **the only file that knows Flow's UI.** Selectors live here |
| `flow-wangp.mjs` | the Flux 2 lane on the owner's card |
| `flow-profile.mjs` | the dedicated Chrome profile and the sign-in check |
| `flow-store.mjs` | where the ledger and profile live on disk |
| `~/.jarvis-flow/` | **the shared home: the Chrome profile and the ledger.** §8a |

Tests: `*.test.mjs` beside the code, run by the repo's `npm run verify`.

### 8a. One home per machine, not one per checkout

The ledger and the Chrome profile live in **`~/.jarvis-flow`** (changed
2026-12-24). They used to live in `out/` beside the script, which quietly meant
every clone and every git worktree kept **its own ledger and its own profile**
while all of them signed in to the same Google account. So "one Nano Banana 3 a
day" was counted per FOLDER: two checkouts could each take their own daily lead
and the real spend against Google's 20 was double what either ledger believed.
A new worktree also had to sign in to Flow again and re-accept the upload
terms, for no reason anyone could see.

- `JARVIS_FLOW_OUT` still overrides it, and still wins.
- A checkout's old `out/` is **adopted once** into the shared home
  (`adoptInto` in `flow-store.mjs`): it only ever fills a gap, so the first
  checkout to run donates its signed-in profile and its real ledger, and every
  one after that adds nothing. A log is not state and stays where it is.
- Where the shared home has no ledger yet, `loadLedger` reads the old local one
  rather than reporting an empty pool — erring towards "already drawn" costs a
  slightly softer picture, erring the other way costs the quota.
- On this machine the old paths are **junctions** to `~/.jarvis-flow`, so a
  checkout still running older code lands in the same place.

**If Flow's UI moves, fix `flow-draw.mjs` and nothing else.** The lanes and the
engine are deliberately separate so a Flow redesign cannot take the fallback
down with it.

---

## 9. Traps already paid for

1. **x2 outputs** (§4) — silently doubles what every prompt costs, and cannot
   be set at all until a project exists.
2. **One picture, several URLs** (§4b) — dedupe by content hash, never by URL,
   or you save it twice and charge for it twice.
3. **The model pin** (§5) — `POOLS` is keyed by constant name, not pool id.
4. **`fetch` cannot wait for a render.** undici gives up after 300 s waiting for
   response *headers*, whatever `AbortSignal` says, and the drawer sends none
   until the picture is done. Every render over five minutes died with "the
   drawer stopped answering". It is `node:http` with `setTimeout(0)` now.
5. **A long `busy` is not a wedged helper.** Aborting the HTTP request does not
   stop the render; an abandoned job keeps going, and on a loaded machine that
   is many minutes. Checking for a big `python.exe` proves nothing — none is
   visible even while it draws perfectly. Ask `/health` again.
6. **The Agent settings panel does not close by itself.** "Back" goes *up* a
   level, Escape does nothing, and the panel covers the composer. `closeSettingsPanel()`
   exits on *the prompt box being visible again*, never on having clicked.
7. **The sign-in check lied twice** — it watched only the first tab, and a
   visible `accounts.google.com` link exists when you *are* signed in. It is
   judged on the URL now, across every tab (`readSession`).
8. **An upload has no thumbnail, a library item has no useful title.** Match
   uploads by filename (unique per run) and library items by thumbnail URL
   (§6b). Getting these the wrong way round drops the reference in silence. A
   visible prompt box proves nothing: only a new chip in it does.
9. **Ingredients are matched by thumbnail URL, not title.** Flow auto-titles by
   content, so six foxes give six entries all called "Red fox on snowy ridge",
   and positions shift as images land.
10. **Chrome opens only when a Flow step needs it.** An all-local set must work
   while signed out — do not add an eager sign-in check.
11. **`/signin/status` must use `signedIn`, never `verifySignedIn`.** The second
   one NAVIGATES to Flow's home to settle the question, so polling it while the
   owner is signing in throws them off the Google login page. Measured doing
   exactly that on 2026-12-24: the window opened on the login box and the next
   poll put it back on the marketing page.
12. **A URL read at `domcontentloaded` is not the URL you end up on.** Signed
   out, `flow.google.com/` holds for a moment before bouncing to `/about` — and
   `flow.google.com/` reads as SIGNED IN. Anything judging the session has to
   settle first; `verifySignedIn` waits 4 s for this reason, and `showSignin`
   now waits too.
13. **Google's login URL cannot be guessed.** A bare
   `accounts.google.com/ServiceLogin?continue=…` is bounced back to the
   marketing page; Flow's own link carries `passive`, `osid`, `followup` and
   `ec`. So the link is READ off the page (`signInHref`), never written down.

---

## 10. The rules that are not technical

- **Separate Google account, always.** Scripted access is against Google's terms
  and enforcement lands on the whole account. If asked to point gflow at the
  owner's main account: say no, and say why.
- **Never create the account, type a password, or accept terms.** Sign-in and
  agreements are the owner's, by hand, in the visible window.
- **Not for bulk.** Twenty NB3 images a day. Placeholders, drafts, mockup art
  and anything iterative go straight to WanGP as they always did.


---

## 11. Signed out is not an error

**Owner, 2026-12-24:** *"i shouldnt be getting errors to sign in on my workflows
from gflow... we always need a solution for our problems."*

A Google session that has lapsed used to end the whole set and hand the caller
`"Not signed in. Run \`node flow.mjs signin\` first."` — a shell instruction, to
a hub page with no shell. It no longer does.

**A signed-out Flow is a spent pool.** Everything still to draw steps down the
ladder to Flux 2 on the owner's card, exactly as it does when Nano Banana's
daily quota runs out (`fallBackToLocal` in `flow-set.mjs`). The set finishes, the
caller gets its pictures, and the sign-in is asked for *alongside* them:

- `POST /draw` answers `signinWanted: true` and `ok: true` with the images.
- A standing note is written (`flow-signin.json`), so a CLI run, the endpoint
  and the keep-warm check all see the same thing.
- `GET /health` carries `session: { state, ageMs, needsSignin, why, signingIn }`.
  `state` is the last verdict a REAL check reached, by any process, from
  `flow-session.json` next to the ledger — not this process's memory. It used to
  be per-process, and on 2026-12-29 that meant the long-lived endpoint told
  Jarvis "signed out" for twenty minutes after `flow.mjs status` had loaded
  flow.google.com and cleared the note, because the process that found out was
  not the one answering. `ageMs` still gates how long a verdict is worth
  trusting (`SESSION_STALE_MS`, 6 h, in `src/lib/signin/connections.ts`).
- In the hub, `pcDraw` turns that into the sign-in popup (`src/lib/signin/`).

**The same goes for a browser that will not start** (Playwright missing, no
Chrome, a locked profile). Measured on 2026-12-24: that ALSO ended the set and
returned nothing, with the free local drawer up and idle beside it. It steps
down the same way now — no sign-in is asked for, because signing in would not
fix a missing browser.

## 11a. …but SILENCE is an error

**Owner, 2026-12-29:** *"i guess im signed out of gflow skill .. i need to set it
up so when im signed out i can get a notifcation or something .. i guess it just
started creating images with flux .. we should let me know asap and fix it
instead of creating with flux"*

Everything in §11 worked. The note was written, the set stepped down, the
pictures arrived. And the note sat in `~/.jarvis-flow/flow-signin.json` —
correct and unread — for **eight hours**, while the owner got Flux pictures and
no explanation. §11 made the fallback invisible; this makes it audible.

**Three changes, and the order matters.**

1. **The check happens BEFORE anything is drawn.** `drawSet` verifies the
   session up front whenever the plan contains a Flow step — so a signed-out
   session is known in the three seconds Chrome takes to say so, not after a
   two-minute Flux render. An all-local set (pools spent, or pinned to Flux)
   still never opens Chrome and is never held up.
2. **The CLI stops.** `node flow.mjs draw` exits **3**, draws nothing, and
   prints a block saying Nano Banana is signed out. Flags:

   | Flag | What it does |
   |---|---|
   | `--signin` | puts Google's window up, waits up to 10 min, draws for real once back |
   | `--flux-ok` | say yes to Flux 2 on purpose (also `JARVIS_FLOW_FLUX_OK=1`, for unattended runners) |

   The HTTP door is unchanged: a hub page has nobody to ask, so it still falls
   back, and `POST /draw` now answers `signedOut: true` alongside
   `signinWanted: true`. A browser that will not start also still falls back
   without asking — signing in would not fix it — but every substitution is
   reported in the summary either way.
3. **The owner is told by machine** (`flow-notify.mjs`), from whichever detector
   saw it first:

   | Channel | What arrives |
   |---|---|
   | Windows notification | *"Nano Banana is signed out"* + a **Sign in now** button opening `GET /signin/open` |
   | In Queue | a row in `skill:jarvis-flow` through this machine's memory connector — survives the PC being off |

   De-duplicated in `~/.jarvis-flow/flow-notified.json` by the note's own
   `since` stamp: a **new** sign-out always tells however recent the last one
   was, the **same** one nags every 6 h (`JARVIS_FLOW_NAG_MS`). The toast carries
   one tag, so a nag replaces the old card instead of stacking.
   `node flow-notify.mjs test` fires both and says which arrived.

The toast's AppUserModelID is Windows PowerShell's own, because a toast with an
ID that has no Start-menu entry is dropped silently; registering one of our own
would mean writing a shortcut into the owner's Start menu. The XML is loaded
from a string in a temp `.ps1`, not built with `AppendChild` — under PowerShell
5.1 `GetElementsByTagName(...)` then `AppendChild` throws *"Collection was
modified"*, the documented WinRT iterator bug, and the toast arrives blank.

### Staying signed in

`flow-serve` visits Flow every **90 minutes** while nothing is drawing
(`JARVIS_FLOW_WARM_MS`), plus once a minute after it starts. A real visit
refreshes Google's own session cookies, and if the session has lapsed anyway the
standing note is written **then** — while the owner is not waiting on anything —
and they are told then too. The interval came down from four hours on
2026-12-29 because it is, exactly, the longest the owner can be left not
knowing.

### The sign-in window

`POST /signin` opens the Flow profile's own Chrome, on screen and in front, and
navigates to **Google's own login box** (the link read off Flow's page, trap 13).
`GET /signin/status` returns whether it worked plus a live screenshot of that
window, so the hub popup can show the owner the real screen rather than claim
one exists. The screenshot is never written to disk and never logged.

Nothing here types, and nothing accepts a term on the owner's behalf — §10 still
holds in full.
