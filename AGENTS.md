# AGENTS.md — read this before you touch anything

This is the contract for any AI tool, agent or harness working in this repository:
Claude Code, Codex, Cursor, Copilot, Gemini CLI, Devin, Jules, or a script someone wrote
this afternoon. Claude Code also reads [`CLAUDE.md`](CLAUDE.md), which goes far deeper;
this file is the part that is true for everyone, and it is short on purpose.

---

## 1. What this repository is

**One Next.js 15 application** — the **Ultimate Assistant OS** — a hub that holds
**40 apps as routes inside itself**.

```
/                     the hub: an animated carousel of every app
/apps/<slug>          one app, e.g. /apps/jarvis, /apps/projects-timeline
/api/<folder>         that app's server routes
```

It is **not** a monorepo. There are no workspaces, no sub-packages, no separate
deployments, no microservices. `npm install` once at the root and every one of the 40
apps is running.

The full inventory is [`docs/apps/README.md`](docs/apps/README.md), generated from
[`src/lib/catalog.ts`](src/lib/catalog.ts), which is the **single source of truth** for
what the hub contains. Read that file before you form any opinion about what this site is.

**Each app has its own record, `docs/apps/<slug>.md`** — what it does, its features, what must
keep working, what was requested, and a generated "From the code" block (pages, routes and who
can call them, sign-in, tables with their row-level security policies, saved keys, env keys,
tests). Read an app's record before you change it, and update it in the same commit. For an
edit, `npm run change-it -- <slug> "what to change"` prints the full edit prompt.

### What fooled the tools that came before you

A harness was handed this repo and rebuilt **only Projects Timeline**, because three
separate signals told it that was the whole project: the root `README.md` was titled
"Projects Timeline", `package.json` was named `projects-timeline`, and the site's own
`<title>` said it too. All three were corrected on 2026-11-07. So:

1. **Projects Timeline is ONE app** (`/apps/projects-timeline`), not this project. If
   your copy of `README.md` is titled "Projects Timeline", or `package.json` is named
   `projects-timeline`, **you are on a stale commit — `git fetch` and read `main`.**
2. **The hub is the thing at `/`.** It is a carousel of all 40 apps. A rebuild that
   produces one app's dashboard is not this site, however good that dashboard is.
3. **`src/app/apps/` has more directories than the catalog has entries** (53 vs 40).
   That is correct and intentional: the catalog is the list of apps the hub *advertises
   as tiles*; some routes are sub-pages, studio homes, or reached from inside another
   app. Never delete a route because it is not in the catalog, and never conclude an app
   is missing because its directory is absent from a tile list.

### The rule that follows

> **Do not recreate this site. Clone it and run it.**

If you were asked to "rebuild", "recreate", "port" or "reproduce" this website, the
correct action is `git clone` → `npm ci` → `npm run dev`. Scaffolding a fresh Next.js
app and writing pages that resemble the screenshots produces something that is not this
site and never converges on it: there are ~5,200 tracked files, 259 test files, 40 apps
and several hundred API routes. Rebuild from scratch only if a human says so in those
words.

---

## 2. Build it

No key, no account, no database. Internet only to install.

```bash
git clone https://github.com/legacymiles/ultimate-assistant-os.git
cd ultimate-assistant-os
npm ci
npm run dev           # http://localhost:3000
```

```bash
npm run build && npm start    # production build
```

**Requirements**

| | |
|---|---|
| Node | **>= 22.11**. Pinned in `.nvmrc` (24) and `package.json` `engines`. Next itself would take 20, but the check scripts import the app's TypeScript directly through Node's own type stripping, which needs 22.11+. Verified on 24.14. |
| Package manager | **npm**, with the committed `package-lock.json`. Use `npm ci`, not `npm install`, so the lockfile decides. Do not switch to pnpm, yarn or bun. The `overrides` entry in `package.json` pinning `@cloudflare/workers-utils`'s `vitest` to this repo's is load-bearing, not leftovers: wrangler ships that package with an *optional* peer on `vitest ^4.1.0 || ^5.0.0`, and npm 10 (what Node 22 bundles) answers an optional peer it cannot satisfy by trying to add a nested vitest 5 that the lockfile has no entry for — so a bare `npm ci` dies with `Missing: vitest@5.1.2 from lock file`. npm 11 (Node 24) honours the `optional` flag and never had the problem. The override changes no installed package; it only stops the older npm from reaching for one. |
| OS | Developed on Windows, deployed on Linux. Both work; nothing here is Windows-only. |
| Env vars | **None required.** See §3. |
| Network | Needed for `npm ci` and nothing else. **`npm run build` fetches nothing** — every webfont is committed (§6), so the build runs in a fully offline or egress-filtered sandbox. Verified by building with all outbound HTTP(S) pointed at a dead proxy. |
| Disk | ~2.5 GB of `node_modules` (Three.js, Cesium, ffmpeg-static). This is expected. |

**If `npm ci` or the build fails, that is a bug in this repository — report it.** It is
not a signal to delete the lockfile, downgrade a dependency, change the framework or
start over. Check your Node version first, then say what broke.

### Checks you can run

```bash
npm test                        # 259 vitest files, 3,831 tests, no keys needed
npx vitest run src/lib/<area>   # one area
npm run check:apps              # docs/apps/README.md still matches the catalog
npm run check:records           # every docs/apps/<slug>.md matches its app's code
npm run change-it -- <slug> "…" # the edit prompt for one app, from its record
npm run check:fonts             # every declared webfont is committed
npm run check:router            # AI router table vs OpenRouter (hits the network)
```

### Did it work?

A rebuild or a change is only correct if all of these hold:

- `npm run build` exits 0.
- `/` renders the hub carousel, not a 404 and not a default Next.js page.
- Every `/apps/<slug>` route in [`docs/apps/README.md`](docs/apps/README.md) answers.
  Two of them answer with a **redirect** rather than a page — `/apps/ea-world` and
  `/apps/ea-lab` both go to `/apps/trading-studio`, on purpose (§6). A 307 there is
  correct; a 404 is not.
- `npm test` passes.
- No page shows a blank white screen. A crash must land in `app/error.tsx` /
  `app/global-error.tsx` (`CrashScreen`) with a plain-English message.

---

## 3. Environment variables

`.env.example` is the complete list. **Every single one is optional**, and this is a
deliberate design property of the repo, not an accident:

- With **no** `.env.local` the whole hub runs in **local demo mode** — data goes to
  `localStorage` or to files beside the project, AI features fall back to built-in
  offline analyzers, and media features show an explanatory panel instead of failing.
- Each key switches **one** capability from demo to real. `.env.example` documents what
  each one buys, what it costs, and what happens without it.

So:

- **Never block on a missing key.** "I cannot build this without credentials" is wrong here.
- **Never invent values** to make something look like it works.
- `NEXT_PUBLIC_*` is compiled into the browser bundle. Never add that prefix to a
  secret — `SUPABASE_SERVICE_ROLE_KEY` especially, which bypasses row-level security.
- Copy to `.env.local` (gitignored). Never commit a filled-in env file.

---

## 4. Where things live

| Need | Go to |
|---|---|
| **What apps exist** | [`docs/apps/README.md`](docs/apps/README.md) ← generated · source `src/lib/catalog.ts` |
| Add an app to the hub | one object in `src/lib/catalog.ts` `PROJECTS`, then `npm run apps:index` and `npm run apps:records` |
| **What one app does, and what must keep working** | `docs/apps/<slug>.md` ← hand-written half + generated "From the code" block (`npm run apps:records`) |
| An app's page | `src/app/apps/<slug>/page.tsx` |
| An app's UI | `src/components/<folder>/` |
| An app's logic, types, tests | `src/lib/<folder>/`, with `*.test.ts` beside the code |
| An app's server routes | `src/app/api/<folder>/` |
| Webfonts | `public/fonts/` (committed woff2) declared in `src/lib/fonts/index.ts` |
| Build config, redirects, rewrites, file tracing | `next.config.mjs` |
| Deploy config | `vercel.json` |
| Every AI call | `src/lib/ai/provider.ts` |
| **Every web search** | `src/lib/search/client.ts` — `searchWeb` · `searchNews` · `research` · `readPage`. Never call a search provider from an app: the chain (self-hosted SearXNG, then DuckDuckGo, then Tavily), the cache, the rate limits and the usage log all live in one place. [`docs/search-api.md`](docs/search-api.md) |
| Database schema | `supabase/` |
| Design language | [`DESIGN.md`](DESIGN.md) |
| Product intent | [`PRODUCT.md`](PRODUCT.md) |
| Deep per-app detail, folder-name exceptions, conventions | [`CLAUDE.md`](CLAUDE.md) |

`<folder>` is usually the slug, but not for every app. `CLAUDE.md` has the exception
table. Look it up rather than guessing — a guess creates a second home for something
that already has one.

---

## 5. Deploying

Vercel, project-linked, from GitHub `main`.

- `vercel.json` enables deployments for `main` and `jarvis/*` **only**; every other
  branch is off, on purpose, to control build spend. Do not widen that pattern.
- Set env vars in the hosting environment, not in a committed file.
- One thing genuinely breaks on a host that does not break locally: features that fall
  back to **writing files next to the project** (STD Safe, Recall Lists, Dances
  history). A deployed filesystem is read-only, so those need either
  `SUPABASE_SERVICE_ROLE_KEY` or their `*_DATA_DIR` pointed at a mounted volume.
  `.env.example` says which per feature.

---

## 6. Gotchas that have each cost someone an afternoon

- **Webfonts are committed, and must never be fetched at build time again.** All ten
  families (JetBrains Mono, Oxanium, Syne, Inter, Space Grotesk, Chakra Petch, Archivo
  Black, Instrument Serif, Geist, Geist Mono) live as `latin`-subset woff2 files in
  [`public/fonts/`](public/fonts) — about 355 KB — and are declared once in
  [`src/lib/fonts/index.ts`](src/lib/fonts/index.ts) with `next/font/local`. One home,
  one declaration site: `public/fonts/` is where the repo already kept its first two
  self-hosted faces, so do not start a second font folder.

  This used to be `next/font/google` in eleven files, which fetched Google *while
  compiling*. It failed about half the time, with an error that never mentioned fonts or
  the network and instead named a random app page:

  ```
  An error occurred in `next/font`.
  TypeError: Cannot read properties of null (reading '1')
      at .../@next/font/dist/google/loader.js
  > Build failed because of webpack errors
  ```

  Measured 2026-11-07: three failures and three passes on identical commits, in a
  pristine clone as readily as in a working checkout. If you ever see that error again,
  something reintroduced `next/font/google` — find it and move the face into
  `src/lib/fonts` instead.

  Adding a face: add it to [`scripts/fetch-fonts.mjs`](scripts/fetch-fonts.mjs), run
  `npm run fonts:fetch`, commit the woff2, then declare it in `src/lib/fonts/index.ts`.
  `npm run check:fonts` fails if a declared file is missing, and CI runs it.
- **Two dev servers must never share `.next`.** It corrupts the directory — `EINVAL
  readlink`, then blanket 500s. Use `NEXT_DIST_DIR=.next-preview npm run dev -- -p 3210`,
  or `npm run dev:preview`, for a second one.
- **`npm run build` runs a `prebuild` step** (`scripts/timeline-log.mjs --quiet-fail`).
  It is designed to fail silently and never block a build. If it ever does block one,
  that is a bug.
- **`src/app/apps/ea-world/page.tsx` and `src/app/apps/ea-lab/` are deliberately absent**
  from the repo; `next.config.mjs` redirects both routes into `/apps/trading-studio`.
  Do not "fix" this by creating those files — it blocks the owner's pull.
- **`public/pod-play-connect/` is a prebuilt Vite SPA**, served through a rewrite. Its
  source lives in another repo. Do not try to build it from here.
- **`docs/apps/README.md` is generated.** Edit `src/lib/catalog.ts` and re-run the
  script; a hand-edit will be overwritten and `--check` will fail in the meantime.
- **`docs/apps/<slug>.md` is half generated.** Write above the "From the code" block freely;
  the block itself is rewritten by `npm run apps:records`, and `npm run check:records` fails
  when it no longer matches the code.

---

## 7. Working in this repo

- **A chat with Jarvis uses the ONE harness, and `npm run check:chats` fails the build if it
  does not.** Reach a brain through `askBrain` (`src/lib/jarvis-brain`) or `askJarvis`
  (`src/lib/new-jarvis/askEvent` + `liveChat`) with a lane registered in
  `src/lib/jarvis-chat/purposes.ts`, or mount `<JarvisChatPane purpose="…" />`. A lane only
  changes what the chat reaches for first; it never removes a tool. A second chat loop means a
  second set of gates and a brain fallback that dead-ends.
- **`main` is the truth.** Before building on top of anything, `git fetch` and confirm
  you are not behind. Several checkouts of this repo exist on the owner's machine on
  different branches with different app counts; an app that looks missing is almost
  always a stale checkout rather than a deleted app.
- **One home per thing.** Before creating a new folder — `notes/`, `utils/`, another
  `docs/` — check §4. The row almost certainly already exists.
- **Tests live beside the code** they test, and run with no keys. Keep it that way.
- **Never a white page.** Every crash goes through the error boundary and gets logged
  (`src/lib/site-errors/`). Every error a user can see is in plain English.
- **Mobile matters.** Every app is used on a phone. Check narrow widths.

---

## 8. The look gate — three stops, none of them optional

This section exists because the same failure happened dozens of times: an app ships
technically correct, visually black and generic, and the owner has to ask for it to be made
better. The rules for the look were already written in `CLAUDE.md`, and they were skipped
anyway. So they are restated here as **stops** — points where you hand control back — and one
of them is enforced by a script.

**Why it always lands on black.** The token set starts at `--color-canvas: #0a0b0f`. An agent
that does not *choose* a direction inherits near-black by default, every single time. "I used
the house tokens" is not a design decision; it is the absence of one.

**How to choose one without a rewrite.** Remap the hub's own tokens inside the app's own
scope, the way `.popover-panel` already does in `globals.css` and `src/components/ea-lab/
ea-lab.css` now does for EA Lab:

```css
[data-my-app] {
  --color-canvas: …; --color-panel: …; --color-line: …;
  --color-ink: …; --color-ink-muted: …; --color-brand: …;
}
```

Every existing `text-ink` / `border-line` / `bg-panel` class in that app then resolves to the
new palette. One block, no class rewrite, and it cannot leak into the other 51 apps. There is
no excuse left for inheriting the default.

### Stop 1 — mockups, before any code

Any work that changes what a screen looks like: build the mockups **first**, then **stop and
wait for the owner to pick one**. Three coded directions (`website-edit-mockups`), real
HTML/CSS, the change actually made in each.

- **Inferring the pick is the same as skipping the step.** Accepting features is not picking a
  look. A pick is the owner naming a lane, in their own words, in their own message.
- **At least one of the three must not be dark.** Three shades of black is one mockup shown
  three times.
- The only skips are the owner's own words: "quick", "rough", "no mockups", "just do it".

### Stop 2 — the gate, before you report

`jury` and the design check are **run**, and their real numbers printed in the report — the
before number as well as the after, because "8/10" means nothing without what it was. Saying
"I did not run them" is not an honest alternative to running them — it is the step, skipped,
with a note attached. Two rounds of fixing, then escalate; never report a fail as done.

Running them:

```bash
node tools/jarvis-bridge/design-check.mjs <url> --mode build --src src/components/<app>
node "$HOME/.claude/skills/jury/scripts/audit.mjs" <url>
```

- The design check needs its own browser once per machine: `npm install && npx playwright
  install chromium` inside `tools/jarvis-bridge`.
- **Pass `--src src/components/<app>`.** Without it the check scans the whole repo and fails
  you for a placeholder image in somebody else's `docs/` folder.
- It reads into shadow DOM, so in dev it reports Next.js's own dev-tools button as an
  unlabelled control. That one is not yours and does not ship.
- Gradient-filled text (`background-clip: text`) computes as `rgba(0,0,0,0)` and every
  contrast checker calls it unreadable. Use `color: #fff; -webkit-text-fill-color:
  transparent;` — a real fallback, and the warning goes with it.
- `jury`'s score comes from a **critic that has not seen the code**: give a fresh agent the
  screenshots and the picked mockup, tell it what is environment (dev badges, scratch data,
  the shared shell) so it does not deduct for those, and take the number it gives you.

### Stop 3 — `npm run check:look`, before you commit

Part of `npm run verify`. Every app's own components must carry at least one
`data-standout` and one real `data-component` (a sourced Magic UI / Aceternity / React Bits /
21st.dev piece), which is the house standard's floor made mechanical. Apps that predate the
check are listed in `scripts/check-look.mjs` as legacy and are exempt **until they are
touched** — rebuild one and it comes off the list.

### What the owner reads as basic

A centred card grid on a near-black page · default type at one size and weight · rounded boxes
with a faint shadow as the only depth · everything the same visual weight · a feature the owner
has to hunt for · no motion, or motion on everything.

### Three traps this gate caught the first time it ran

- **`embedded` does not mean "drop the heading".** A shell prop that removes a wordmark was
  read as removing the `h1` too, and the page shipped with no heading at all — no first
  element, and nothing for a screen reader. Suppress a title only for a shell that prints its
  own.
- **A fix inside one app often belongs in the shell.** EA Lab could not pass the 44px, 8px and
  15px floors while sitting under a studio shell that broke all three. Fix it where it lives
  (`src/components/studio-home/`), say which other apps that changes, and move on.
- **Never draw a chart with no data behind it.** An empty state that invents a shape is a lie
  on a screen the owner makes decisions from. Draw nothing, and say what would fill it.

---

## 9. It has to WORK, not just build — the four things the owner keeps repeating

The owner has said each of these more than once, and the next time should be never. A build
that passes `verify` but fails one of these is not finished, whatever the report says.

**1. Not plain black, and it moves.** §8 covers the palette. On top of it, every new or rebuilt
page has real motion: an entrance, scroll-driven reveals or parallax, hover and press feedback,
and one effect that makes it memorable (a WebGL or shader layer, a trail reveal, an animated
component from Magic UI / Aceternity / React Bits). `prefers-reduced-motion` gets a calm
version, never a broken one. "Minimal" means few things on screen, each **large** — it never
means flat and dead.

**2. One path, big buttons, no dead ends.** Each screen answers "what do I press next?" with
one large primary button. Advanced controls (cast swaps, references, clip lists, model
pickers) sit behind one clearly labelled "More options", never in the main path. Every click
leads somewhere visible: a step opens, a result appears, or a plain sentence says what
happened and offers the next press. **Every failure state has a button**: Try again, Fix it,
or a link to where the fix is. A page that leaves the owner looking at an error with nothing to
press is a dead end, and dead ends are bugs.

**A spinner with no deadline is the worst dead end of all**, because it looks like progress.
Every `fetch` to anything outside the page - the PC helper on 42010, a model, a render job -
carries `signal: AbortSignal.timeout(...)`, and every poll loop counts the replies it did not
get and gives up out loud. Measured 2026-12-18: the helper kept its port open but stopped
answering, three un-timed fetches in `src/lib/studio/render.ts` never returned, and a clip sat
on "Rendering" for ever - silent, unlogged, with nothing to press. Re-opening a job must also
free anything left mid-flight by a closed tab, not show it spinning again.

**3. Errors are logged, not just shown.** Showing a message is half the job. In the browser,
every `catch` that tells the owner something failed also calls
`reportCaught(err, "<app>/<step>")` from `src/lib/site-errors/client.ts`; on the server, a
route's catch-all calls `reportServer(err, "<app>/<route>")` from `src/lib/site-errors/store.ts`
and answers 500, not 409. Bad model output (broken JSON, an empty answer) counts as a failure
too. Then you read it yourself: the jarvis-memory connector's **`site_errors`** tool lists every
open failure. Call it **before** asking the owner what went wrong, and after every live test.

**4. Test the real output, on the live site, on autopilot.** "The page loads" is not a test.
Run the app's main job end to end and look at what it made:

| App does | The test |
|---|---|
| makes images | generate one; open it; it is the thing asked for |
| makes video | render a clip; pull frames; a vision model scores them against the prompt and the workflow's scorecard; under the bar → fix the prompt/skill and render again |
| reverse engineers | the reading names what the original really does (check it against frames yourself), and the recreation looks like the original |
| connects to X | a real round trip to X, not a mocked one |
| any button | it was pressed, and what it opened was seen |

Do it on the deployed site after every deploy (with `wrangler tail` running), not only on
localhost — the live Worker kills things localhost never does. Keep testing and fixing until it
passes; showing the owner a link is not the end of the job.

**Keep the checklist current.** Claude Code on the owner's PC has the `build-checklist` mod
(`~/.claude/tools/mods/build-checklist/`): a panel listing **Design** first, then the owner's
features in their words, then recommendations, then **Testing (autopilot)** last. On every
build or edit, fill it with `checklist_set`, and tick an item only with `checklist_tick` plus
the evidence (what you ran or saw). Never report done while a Design or Testing item is open.

---

## 10. Pictures, sound, clips and files reach a model that can READ them

The owner's rule (2026-12-26), after handing a picture to Styleprint: *"we have to make a global
agent md rule that make sure any app and all apps get images correctly. even if there is no
harness to switch models."*

**The second half is the rule.** Most apps here have no model picker. The app names one model, or
none, and whatever it names has to still work the moment somebody drops a photo on it. There is
exactly one place that makes that true:

> **Every AI call that carries an image, a sound, a clip or a file goes through `aiFetch`
> (`src/lib/ai/provider.ts`). No exceptions you have not written down.**

`aiFetch` reads what the body actually carries (`mediaIn`), puts a free reader that can SEE in
front of whatever the app asked for (`assigned.ts` `VISION_MODEL` / `AUDIO_MODEL`, the table the
Router's **Set models** strip shows), drops models that cannot read the request, retries down a
chain of models that can, and benches one whose provider is down. A bare `fetch` to a provider
gets none of that — it works on the model it was written against and fails the day that model is
busy, retires, or has its vision endpoint fall over.

`npm run check:images` is the gate. Three rules, each the shape of a real failure:

1. **A file that builds an `image_url` / `input_audio` / `video_url` / `file` part may not also
   call a provider URL itself.** Go through `aiFetch`, or through a helper built on it
   (`src/lib/image-studio/server.ts` `chat()`, `askBrain`, `askJarvis`). A call that is genuinely
   not a chat completion — a video generator's own API, a post to Instagram — goes in
   `MAY_SEND_MEDIA_ITSELF` **with its reason**.
2. **The pins stay pinned.** `VISION_MODEL` and `AUDIO_MODEL` must be in `PINNED` and each must
   really list the modality it is pinned for. A reader named but not pinned is never put in front
   of anything, which is the bug the check exists for.
3. **One pin table.** Only `assigned.ts` names those ids. Two copies is how the Router page ends
   up showing a model the router stopped using.

**Four more things, learned the hard way:**

- **Never let a model pick beat capability.** A pick is a preference about how well a question is
  answered, never a claim that the model can see. Honouring it over capability is what produced
  *"the vision model couldn't read that image"* — on a free account, with a free reader sitting
  right there.
- **Cap the reply and the thinking goes with it.** Both pinned readers think by default and
  reasoning comes out of `max_tokens`. Measured: `max_tokens: 1800` spent 4,664 characters on
  reasoning and ran out mid-JSON. `quietThinking` handles it for anything `aiFetch` routes; a
  hand-rolled call has to remember, which is another reason not to hand-roll one.
- **The free lane really does go down.** Measured 2026-12-26: `nemotron-3.5-super-vl:free`
  answered **503 "content safety screening is temporarily unavailable" to every image** over
  several minutes while answering text in 1.4 s, and `nemotron-3-nano-omni…:free` took 181 s
  before aborting. The same paid Nemotron answered in 449 ms for $0.00005. So an image path with
  only free rungs in it is not a cheap path, it is an outage — the chain must reach a paid model
  that can see, and `cooldown.ts` benches a 503 for five minutes so the dead rung leaves the chain.
- **A picture that failed to be READ is a logged failure**, not just a message: `reportCaught` in
  the browser, `reportServer` on the server (§9.3). Then read it with the `site_errors` tool
  before asking the owner what happened.

**Where it SHOWS.** Jarvis › Toolbox › Router: the **Set models** strip at the top names every
standing assignment with what it takes and makes, and **Brains** gives every model in the chat's
menu its own in/out chips. Both read `assigned.ts`, so there is nothing to keep in step by hand.
