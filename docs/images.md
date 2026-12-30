# Drawing a picture, from anywhere in this repo

One question, answered once: **an app here needs an image — what does it call?**

There is one answer per place you are standing, and they all end at the same
two engines on the owner's PC. Nothing here costs money.

| You are | Call | Lives in |
|---|---|---|
| A **hub page or component** (browser) | `drawOnMyPc()` | `src/lib/images/pcDraw.ts` |
| A **Claude Code session** (shell) | `node tools/jarvis-flow/flow.mjs draw …` | `tools/jarvis-flow/` |
| **Anything else on the PC** (a script, another repo) | `POST http://127.0.0.1:3392/draw` | `tools/jarvis-flow/flow-serve.mjs` |
| **Jarvis chat** | the `draw_image` tool — just ask it for a picture | §6 |

Full argument-by-argument contract for the last two: **`tools/jarvis-flow/API.md`**.

**gflow starts by itself at Windows sign-in** once `tools/jarvis-flow/install-autostart.ps1` has been run from the main checkout (`tools/jarvis-flow/README.md`, "Starting by itself at sign-in"). If `127.0.0.1:3392/health` does not answer, check that shortcut first, then `tools/jarvis-flow/out/flow-serve.log`.

---

## 1. The two engines

| Engine | What it is | Good at | Costs |
|---|---|---|---|
| **gflow** (Nano Banana 3 / 2.1) | Google Flow driven in a browser on a **separate** Google account, `127.0.0.1:3392` | Photoreal, **legible text**, consistent sets | Free — 20 NB3/day, 400 NB2.1/day |
| **Flux 2 Klein** | WanGP on the owner's own card, `127.0.0.1:3391` | Always available, no daily cap | Free — GPU minutes |

gflow leads (owner's call, 2026-12-23) and **steps down to Flux by itself** when
a daily pool is spent, so a request never comes back empty. `pcDraw` also steps
down if a gflow draw fails outright.

The owner can switch the order in Image Studio's engine switch
(`setPreferredEngine("flux")`).

---

## 2. From a hub page — the only call you need

```ts
import { drawOnMyPc, probeAnyDrawer } from "@/lib/images/pcDraw";

// Optional: is anything reachable? Use it to show the button honestly.
const drawer = await probeAnyDrawer();   // { up, engine, why }

const out = await drawOnMyPc({
  prompt: "a brass diving helmet on a workbench",
  width: 1024,
  height: 576,
  refs: [dataUrl],      // optional; see §3
});

if (!out) {
  // NOT an error: this tab cannot reach the PC (a phone, another computer).
  // Leave the screen no worse than it was.
} else {
  out.image;     // a data URL
  out.engine;    // "gflow" | "flux" -- which one REALLY drew it
  out.label;     // caption it with this, never with a guess
  out.refsUsed;  // how many of your references actually reached the drawer
  out.note;      // set when something stood in for what you asked for
}
```

Four things it does for you, so no screen reinvents them:

- **Queues.** Both engines draw one at a time and answer `429` to the second.
  Fire three at once; they take turns. A failure does not jam the queue.
- **Reshapes.** Flow has no aspect control and always draws 16:9. `drawOnMyPc`
  steers the prompt toward your frame, then centre-crops to it.
- **One line.** Flow's prompt box submits on Enter, so a prompt with a blank
  line in it used to send half a sentence. Prompts are flattened.
- **Tells the truth.** `label` and `engine` always name the engine that really
  drew the picture, so a Nano Banana image is never captioned "Flux".

**Always render `out.note` if it is set.** It is how the owner learns their
photo went somewhere else, and why.

---

## 3. Reference pictures — the consistent-character case

Pass data URLs in `refs`. **Both engines use them**, since 2026-12-23: Nano
Banana uploads them, Flux takes them directly. At most three.

One condition. Flow refuses the first upload on a profile until the owner has
accepted its *"Rights to use this image"* dialog. Never click that for them:

```powershell
node tools\jarvis-flow\flow.mjs allow-uploads
```

Until that is done, `/health` reports `uploads: false`, a draw carrying a photo
goes to **Flux** instead, and `out.note` says so and names the command. A plain
prompt is unaffected.

> Why it is a reported capability and not an assumption: a Flow step that draws
> without a reference nobody was told about looks exactly like the model
> ignoring the prompt. A `/health` with no `uploads` field — an older gflow —
> is read as **no**, because guessing yes is the silent drop being avoided.

For a character that must survive across separate calls or across days, pass
**the same reference every time**. A set's internal lead reference only holds
that one call together.

---

## 4. When to use which engine

Use **gflow** for a small number of pictures that have to be genuinely good: a
hero, an app icon, a poster, anything with readable text, a set that must look
like one camera took it.

Use **Flux** for volume and placeholders. Twenty Nano Banana 3 images a day is
the whole budget; a grid of forty thumbnails should never touch it.

### One Nano Banana 3 a day, then 2.1 — automatic, you cannot forget it

The owner's rule (2026-12-24). The **first set of the day** leads on Nano
Banana 3; **every set after it leads on 2.1**, even with nineteen NB3 images
still in the pool. This is enforced in `tools/jarvis-flow/flow-set.mjs`
(`NB3_LEADS_PER_DAY`), so `drawOnMyPc()` and Jarvis's `draw_image` already obey
it — there is nothing to pass and nothing to remember.

It exists because the ladder used to be per *set*, and a page or session that
drew one image at a time started a new set every call, so every call spent an
NB3. Ten one-off draws, ten of the twenty gone.

The count is the **account's**, not the folder's: the ledger and the Chrome
profile live in `~/.jarvis-flow`, shared by every checkout (`JARVIS_FLOW_OUT`
overrides). Before 2026-12-24 each clone and worktree kept its own, so two of
them could each take a daily Nano Banana 3 lead.

**When one image genuinely has to be the good one**, ask for it by name:
`"model": "nb3"` on `POST 127.0.0.1:3392/draw`, or `--model nb3` on the CLI. A
pin skips the ladder. Do that for a hero shot, an icon, anything with legible
text — not as a habit, and never in a loop.

A draw that was held back says so in its note, and the caller should pass that
sentence on rather than silently serving a slightly softer picture.

---

## 5. Why the browser, and not the server

`bighomieai.com` runs on a **Cloudflare Worker, which cannot reach
`127.0.0.1`.** The owner's *browser* can, because it is on the same machine.
So a hub page calls the PC directly, and the endpoint answers with
`Access-Control-Allow-Private-Network`. The hub never pushes; the PC answers.

This is why `drawOnMyPc` returns `null` rather than throwing when nothing is
reachable: on a phone, there is simply no PC to ask.

---

## 6. Jarvis chat draws

Ask Jarvis for a picture and it makes one. The tool is `draw_image`
(`src/lib/new-jarvis/agentTools.ts`), and it is a **hub** tool, which here means
it runs in the owner's own browser tab: the chat's server half is a Cloudflare
Worker and cannot reach 127.0.0.1, so the page is the only thing in the chain
that can (§5). Its branch is in `src/components/new-jarvis/NewJarvis.tsx`,
beside `app_builder`, which takes the same route for the same reason.

| It takes | Means |
|---|---|
| `prompt` | the picture described in full — the drawer never sees the conversation |
| `count` | 1-4, asked for as ONE set, capped so one slip cannot spend the day's quota |
| `aspect` | `square`, `portrait`, `landscape`, `wide` |

**A photo attached to the message is a reference, with nobody saying so.** That
is the consistent-character case: attach a picture of someone and say "put him
on a beach", and the drawer gets that person. Up to three, images only, and the
ORIGINAL rather than the composer's thumbnail — drawing from the thumbnail
would throw away the likeness that is the whole point. The pure half of this
(`src/lib/new-jarvis/drawImage.ts`) is tested; everything in it is arithmetic
that goes quietly wrong otherwise.

**More than one picture is ONE request, never a loop.** `drawSetOnMyPc()` asks
the engine for the whole set at once, which is the only thing that makes the
pictures match: the engine draws the lead and attaches it as a reference to
every picture after it. Drawing them one at a time — which is what this did
until 2026-12-24 — made each its own set, so four pictures looked like four
different cameras. After a set fails part-way it drops to Flux rather than
asking Flow again, because Flow may already have charged for part of it and
re-asking is how one request costs two days of quota.

Each picture appears in the answer the moment it lands, rather than a set being
held back for a minute a piece: the branch patches `block.drawn` per image, and
`ChatView` renders it above the words, because the picture IS the answer and
the sentence under it is the caption.

What it does NOT do: ask permission (it costs nothing and nothing leaves the
machine, so `actions.ts` classifies it `read`/no-confirm), and it does not
pretend when the PC is off. Both engines are local, so that is the one case the
chat cannot work around — it says so and names the command that fixes it
(`NO_DRAWER`), which is the house rule about dead ends.

---

## 7. Signed out is never an error

gflow drives a real browser on a **separate Google account**, and Google signs
that profile out every so often. Until 2026-12-24 that ended a whole set: the
run stopped at the first step, and the page was handed a shell command to run.

It no longer stops **for a hub page**. When Flow is signed out (or its browser
will not start at all), the **remaining steps are rewritten to Flux 2 Klein on
the owner's own card** (`fallBackToLocal` in `tools/jarvis-flow/flow-set.mjs`)
and the set finishes. The reply still carries `signinWanted: true`, so the owner
is told — but they are told next to the pictures, not instead of them.

| Where | What it says |
|---|---|
| `POST /draw` reply | `signinWanted: true`, `signedOut: true`, `ok: true`, every step drawn |
| `GET /health` | `session: { state, needsSignin, why, signingIn }` |
| The hub | the sign-in popup, raised by `askSignIn("gflow", why)` |

### …but silence IS an error (2026-12-29)

The owner: *"i guess it just started creating images with flux .. we should let
me know asap and fix it instead of creating with flux"*. Measured that day:
every mechanism above had worked perfectly, and the standing note had been
sitting in `~/.jarvis-flow/flow-signin.json` — correct and unread — for **eight
hours**. A note a page can read if a page is open is not a person being told.

So `tools/jarvis-flow/flow-notify.mjs` goes **outward**, the moment any detector
sees it (the draw loop, the keep-warm visit, `flow.mjs status`):

- a **Windows notification** whose *Sign in now* button opens
  `GET 127.0.0.1:3392/signin/open`, which brings the real Google window up
- a row in the owner's **In Queue** (`skill:jarvis-flow`) via this machine's
  memory connector — still there tomorrow, on the phone, with the PC off
- de-duplicated across all of them in `~/.jarvis-flow/flow-notified.json`: a new
  sign-out always tells, the same one nags every 6 h (`JARVIS_FLOW_NAG_MS`)
- `node tools/jarvis-flow/flow-notify.mjs test` proves both channels arrive

And **a Claude Code session no longer substitutes Flux by itself**:
`flow.mjs draw` exits **3** and draws nothing when Flow is signed out.
`--signin` puts Google's window up, waits, and draws for real once the owner is
back; `--flux-ok` (or `JARVIS_FLOW_FLUX_OK=1`, for the unattended 24/7 runners)
is how a caller says yes to Flux on purpose. The keep-warm visit also came down
from four hours to **90 minutes**, because that interval is the longest the
owner can be left not knowing.

**The popup is the sign-in** (`src/components/new-jarvis/SignInPopup.tsx`).
`POST /signin` opens the Flow profile's own Chrome **visible**, follows Flow's
own "Sign in" link so Google does not bounce it, and brings the window to the
front; `GET /signin/status` mirrors that window into the popup as a live
screenshot every 2.5 s and flips to "signed in" by itself. Nothing is typed for
the owner — the account, the password and any agreement are theirs, by hand, in
that window.

The same popup covers **Claude on the PC**: the desktop app refreshes its OAuth
in its own host process and never writes `~/.claude/.credentials.json`, so
headless runs (the chat's brain, harness threads, 24/7 agents) had nothing to
use. The fix is a long-lived token from `claude setup-token`, saved in the
bridge's own `out/claude-token.txt` (never a key file — `keys.mjs` strips
`CLAUDE_CODE_*` on purpose) and loaded into every brain and harness call by
`loginEnv()` in `tools/jarvis-bridge/auth-claude.mjs`. The popup's button opens
a real terminal window running that command; "I have a token already" takes a
pasted `sk-ant-oat…` instead.

One registry describes both, so a third borrowed session is one object:
`src/lib/signin/connections.ts` (what it is, what it costs when it is out, what
happens instead, how long a sign-in lasts) with `signInProblem(message)`
matching a failure's wording to a connection, and `wordsFor()` writing every
line the owner reads. Profile › Connections shows both rows under **"Signed in
elsewhere"**.

---

## 8. Where everything is

| Thing | Path |
|---|---|
| The hub-side door, queue, reshape, engine choice | `src/lib/images/pcDraw.ts` (+ `pcDraw.test.ts`) |
| Jarvis chat's tool: what its arguments mean | `src/lib/new-jarvis/drawImage.ts` (+ `drawImage.test.ts`) |
| Jarvis chat's tool: that it is reachable at all | `src/lib/new-jarvis/drawWiring.test.ts` |
| Which lane and why (pure, older layer) | `src/lib/images/lanes.ts` |
| The Flux client | `src/lib/image-studio/styleprint/localDraw.ts` |
| gflow: CLI, engine, endpoint | `tools/jarvis-flow/` |
| gflow: the full contract | `tools/jarvis-flow/API.md` |
| Borrowed sign-ins: the registry and the words | `src/lib/signin/connections.ts` (+ `connections.test.ts`) |
| Borrowed sign-ins: the popup | `src/components/new-jarvis/SignInPopup.tsx` |
| Claude's long-lived token on the PC | `tools/jarvis-bridge/auth-claude.mjs` (+ `auth-claude.test.mjs`) |
| The engine switch the owner sees | `src/components/image-studio/EngineSwitch.tsx` |
| Build notes and every dead end | `~/.claude/memory/flow-nano-banana-drawer.md` |
