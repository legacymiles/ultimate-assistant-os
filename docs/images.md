# Drawing a picture, from anywhere in this repo

One question, answered once: **an app here needs an image — what does it call?**

There is one answer per place you are standing, and they all end at the same
two engines on the owner's PC. Nothing here costs money.

| You are | Call | Lives in |
|---|---|---|
| A **hub page or component** (browser) | `drawOnMyPc()` | `src/lib/images/pcDraw.ts` |
| A **Claude Code session** (shell) | `node tools/jarvis-flow/flow.mjs draw …` | `tools/jarvis-flow/` |
| **Anything else on the PC** (a script, another repo) | `POST http://127.0.0.1:3392/draw` | `tools/jarvis-flow/flow-serve.mjs` |
| **Jarvis chat** | *nothing yet — see §6* | — |

Full argument-by-argument contract for the last two: **`tools/jarvis-flow/API.md`**.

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

---

## 5. Why the browser, and not the server

`bighomieai.com` runs on a **Cloudflare Worker, which cannot reach
`127.0.0.1`.** The owner's *browser* can, because it is on the same machine.
So a hub page calls the PC directly, and the endpoint answers with
`Access-Control-Allow-Private-Network`. The hub never pushes; the PC answers.

This is why `drawOnMyPc` returns `null` rather than throwing when nothing is
reachable: on a phone, there is simply no PC to ask.

---

## 6. Jarvis chat cannot draw yet

As of 2026-12-23 there is **no image tool in `src/lib/new-jarvis/agentTools.ts`**.
Jarvis can build an app, search the web and queue work, but if asked for a
picture it has nothing to call.

The shape it would need: a browser-side tool calling `drawOnMyPc`, since the
chat's server half is the Worker and cannot reach the PC — the same route
`app_builder` already takes by handing work to the page.

Until then, do not tell the owner Jarvis can draw.

---

## 7. Where everything is

| Thing | Path |
|---|---|
| The hub-side door, queue, reshape, engine choice | `src/lib/images/pcDraw.ts` (+ `pcDraw.test.ts`) |
| Which lane and why (pure, older layer) | `src/lib/images/lanes.ts` |
| The Flux client | `src/lib/image-studio/styleprint/localDraw.ts` |
| gflow: CLI, engine, endpoint | `tools/jarvis-flow/` |
| gflow: the full contract | `tools/jarvis-flow/API.md` |
| The engine switch the owner sees | `src/components/image-studio/EngineSwitch.tsx` |
| Build notes and every dead end | `~/.claude/memory/flow-nano-banana-drawer.md` |
