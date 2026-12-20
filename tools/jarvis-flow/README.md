# jarvis-flow — Nano Banana images on the Flow quota

Draws with **Nano Banana 3 / 2.1** by driving Google Flow in a browser, on a
**separate Google account**, for nothing.

```powershell
node tools\jarvis-flow\flow.mjs draw "a lone red fox on a snowy ridge at blue hour" --count 4 --out .\art
```

```
1/4  Nano Banana 3 (1K) — lead image — Nano Banana 3 sets the look
      saved .\art\flow-2026-12-18T20-54-11-01.jpg   (16 left in that pool today)
2/4  Nano Banana 2.1 / 2 Lite — 2.1, matched to the lead image
      saved .\art\flow-2026-12-18T20-54-11-02.jpg   (396 left in that pool today)
```

## Why this exists

Nano Banana 3 beats Flux 2 Klein at photorealism, legible text and
reference-following, and there is **no free API route to it**:

- Flow has no documented developer access. Not in its help pages, not in the
  Gemini API docs, not on the pricing page.
- `gemini-nano-banana-3` is listed as **"Not supported"** on the Gemini API free
  tier — paid only, Tier 1 at ~$0.0336 per 1K image.

The Flow subscription quota is the only free door, and the only way through it
is a browser.

## The ladder

A **set** leads on Nano Banana 3 and continues on 2.1, with the lead **attached
as a reference** so the rest match it. A set of six costs **one** NB3 call, not
six, and the five cheap ones inherit the good one's look.

Daily caps (<https://support.google.com/flow/answer/16729550>):

| | No plan | Plus & Pro | Ultra |
|---|---|---|---|
| Nano Banana 3, 1K | 20/day | 150/day | 600/day |
| NB 2.1 + 2 Lite (one shared pool) | 400/day | 1,000/day | 1,000/day |
| NB3 native 2K | — | 75/day | 300/day |

Images cost **0 Flow credits** — they sit outside the credit system on their own
caps. A pool resets **24h after the first generation in it**, not at midnight.
Failed and safety-blocked generations do not count.

## Commands

| | |
|---|---|
| `flow.mjs signin` | Once. Opens a visible window; sign in by hand. |
| `flow.mjs status` | Signed in? Which plan? Is the browser healthy? |
| `flow.mjs quota` | What is left in each pool, and when it resets. Offline, instant. |
| `flow.mjs draw "<prompt>"` | `--count N` · `--out DIR` · `--model nb3\|2.1` · `--size 1k\|2k` |

`JARVIS_FLOW_PLAN=pro` (or `ultra`) raises the caps. It defaults to `none`
deliberately: under-claiming only steps down early, over-claiming fails
mid-build. `JARVIS_FLOW_VISIBLE=1` brings the window on screen.

## How it is put together

| File | Job |
|---|---|
| `flow-quota.mjs` | **Pure.** Per-pool daily counts on Flow's real reset rule. |
| `flow-set.mjs` | **Pure.** The ladder. Simulates consumption while planning. |
| `flow-store.mjs` | The ledger and the remembered project, in `out/`. |
| `flow-profile.mjs` | The browser: own profile, off-screen, own context. |
| `flow-draw.mjs` | **The only file that knows Flow's UI.** |
| `flow-wangp.mjs` | The fallback lane: Flux 2 Klein on the owner's card. |
| `flow.mjs` | The CLI. |

`npx vitest run tools/jarvis-flow/` — 47 tests, none of which need a browser
or a graphics card.

## When Flow runs out

The set does not come back short. Once a pool is spent the ladder steps
NB3 → 2.1 → **Flux 2 Klein on the owner's own card**, and the lead image is
handed to Flux as a reference exactly as it is handed to 2.1, so a fallback
picture continues the set rather than arriving as a stranger.

That lane talks to **`tools/wangp-image`** on `127.0.0.1:3391`, which already
holds one Python worker with the model pinned in RAM — about 128 s for the
first picture and 18 s for each one after. Start it with
`node tools/wangp-image/server.mjs` (and WanGP in Pinokio); if it is not
answering, the step says so and names the command.

Two things follow from the fallback having to work on exactly the day Flow
does not:

- **Chrome is opened only if a step really needs Flow.** When both pools are
  dry the whole set is local, and an all-local set must not be refused for
  being signed out of something it never uses.
- **Nothing is charged for a local picture**, and the output says
  "no quota used" rather than printing a pool it did not touch.

Flux 2 Klein is a real step down from Nano Banana 3 — ask it for a diving
helmet and you get a brass cap. That is the point of the order, and the
reason the run says which model drew each image.

## Things that cost an afternoon to learn

- **The model picker is not where you would look.** Not on the home composer,
  not on the project composer. It is project → gear **"Agent settings"** →
  **"Image defaults"** → a radio per model.
- **Flow defaults to x2 outputs**, so one prompt costs *two* images off the pool.
  `setImageDefaults` forces x1 every time. The first test run spent 2 of 20
  before anyone noticed.
- **The settings panel does not close by itself.** "Back" goes from Image
  defaults *up* to the Agent settings root; Escape does nothing. Left open it
  covers the composer, and from the next image on the gear is gone — which looks
  exactly like "not in a project". `closeSettingsPanel` exits on *the prompt box
  being visible again*, not on having clicked something.
- **Signed out, `flow.google.com` redirects to `/about`.** Signed in it stays on
  `/`. That redirect is the only reliable session signal: the account menu is
  itself a link to `accounts.google.com`, so "is a Sign in control visible?" is
  wrong in **both** directions.
- **Sign-in can finish in a tab Google opened.** Check every page in the
  context, never `pages()[0]`.
- **A first-run walkthrough puts a click shield over everything.** Next ×2 then
  Done; `clearWalkthrough` does it and it persists in the profile.
- **Library items are matched by thumbnail URL, not title.** Flow auto-titles by
  content, so six foxes give six entries all called "Red fox on snowy ridge".
- **Playwright comes from the bridge's copy** (`../jarvis-bridge/playwright.mjs`).
  A bare `import("playwright")` here finds the stray
  `C:\Users\honey\node_modules`; see the long note in that file.

## Known gaps

- **Only the aspect ratio Flow already has.** `--size 2k` is planned for but the
  free tier has no 2K, so it was never exercised.
- **Fragile by nature.** Flow is a Labs product; Nano Banana Pro retires
  2026-12-22. Expect `flow-draw.mjs` to need reworking every month or two.
  Nothing else should need touching.

## The risk, stated plainly

Scripted access to Flow is against Google's terms, and enforcement lands on the
whole Google account. That is why this runs on a **separate** account and its
own Chrome profile, never the owner's main one. The separate account bounds the
loss; it does not remove the risk.
