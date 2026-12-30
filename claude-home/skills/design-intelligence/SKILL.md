---
name: design-intelligence
description: "The shared Design Intelligence process every Jarvis website build runs - App Builder, Client Review and Redesign alike: understand the project, research real references, commit to one distinctive direction, find and install real components (shadcn CLI + MCP, Magic UI, Aceternity, 21st.dev, Base UI/Radix, Sonner, cmdk, Vaul, NumberFlow, Emil Kowalski's motion skills), give every page one standout, then prove it with the design check (Playwright, 390 + 1440 px, fails slop). Use on every website or web-app build, redesign, client edit or client-review version, and whenever a build looks generic, template-like or 'AI-made'. Nicknames: design intelligence, DI, component discovery, design check, one-standout rule, no slop."
metadata:
  category: Build & Ship, Design
  nicknames: design intelligence, DI, component discovery, design check, one standout, anti-slop
  runs-before: the design base skill (interactive-web-studio by default)
  runs-after: impeccable (closing pass)
  source-of-truth: C:\Users\honey\Projects\ultimate-assistant-os\src\lib\design-intelligence\ (sources.ts, brief.ts, slop.ts)
---

# Design Intelligence

The owner should be able to say "Build a premium investment website", "Redesign this client's
website" or "Prepare this website for client review" and get something distinctive, researched,
built from real components and **checked** — without supplying a single design idea or ever
saying "make it better".

This skill is the **process around** the design skill, not a design. It never picks a palette,
typeface or layout — the base skill (`interactive-web-studio` by default, or whichever the brief
or the owner names) owns every aesthetic decision. This skill makes sure that decision is
researched, built from real parts, given one memorable moment, and proven by a check the builder
did not write.

The same rules are compiled into every Jarvis app brief by `src/lib/design-intelligence/brief.ts`.
If you change the rules, change them there too.

## Pick the mode

| Mode | When | The difference |
|---|---|---|
| **build** | A new site or app | All six steps |
| **redesign** | An existing site gets a new look | Run the design check on the current site FIRST (the baseline); keep every function; finish with zero fails and a higher score |
| **review** | Client edits, a client-review version, a revision | Match the site's own design — no redesign, no unrequested change. Anything added is built in the site's language with a real component. Check before and after: **no new fails** |

## The six steps (build and redesign)

1. **Understand** — what it is FOR in the owner's own words, who it is for, what it must make them
   feel. `node ~/.claude/tools/mockup-gate/brief.mjs --start "<request>" --dir <dir>` names the kind,
   photographs real sites of that kind and half-fills the brief in about 30 seconds. Redesign: also list everything the current site
   does (the functionality inventory) and what reads as generic on it today.
2. **Research** — LOOK at the photographs (`contact.jpg`): 3–5 real, current references for this
   category and audience, plus the named quality bar. Write down the one principle each teaches. See *Sources* — the inspiration sites
   are browse-only.
3. **Choose a direction** — run the base design skill and commit to ONE direction it proposes
   (type pairing, colour world, layout logic, motion personality) in 4–6 lines. If it would suit
   any other site, it is not a direction.
4. **Find and implement real components and effects** — see *Components*.
5. **Build it cohesive** — one token system, every state (hover, focus, loading, empty, error)
   in the same language, real content everywhere, motion that means something.
6. **Preview, inspect, test, refine** — the design check, look at the screenshots, then
   `impeccable`'s closing pass and `review-animations` on anything that moves.

## The design stack — several skills, one site (owner, 2026-12-02)

From the "10 repos that turn Claude into a design god" video (Chase AI, N-vO8lhdxS4). Using
several design skills together is the point. The one thing that must not happen is two of them
each picking colours and fonts, so each has a role:

| Role | Who | What they give |
|---|---|---|
| **Lead** (one) — owns palette, type, layout | `hallmark` new pages (50 themes, dealt) · `taste-skill` company/product/shop/SaaS (palettes by trade, hero entrance, dealt moments) · `awwwards` portfolio/agency/launch (concept, art direction, choreography) · `interactive-web-studio` apps/tools/dashboards/games (default) · a named swap (`soft-skill`, `minimalist-skill`, `brutalist-skill`, `cinematic-ui`, `redesign-skill`) | The direction, in 4–6 lines |
| **System** (optional) | `design-md-library` — one proven DESIGN.md, made the project's own, copied to the root | Tokens, scale, component rules every page shares |
| **Rules from the others** | Hallmark's floor (contrast, focus, reduced motion, no invented facts, phone layout) and its reflex list · Taste's copy layer (`references/copy-*.md`) · Awwwards' motion choreography and page transitions | Craft on top of the lead's look |
| **Components** | React Bits (`@react-bits`, 420+), Magic UI, Aceternity, 21st.dev — see *Components* | The moving parts people remember |
| **Motion** | Emil's `animate` + `review-animations` · `oil-motion` (generated video tied to scroll/pointer, frames from WanGP) · `webgl-trail-reveal` · `scroll-craft` / `h3-scroll-world` (scroll films, H3 on WanGP) | Motion with a reason |
| **3D and assets** (default when the idea has something to show — free and local since 2026-12-23) | `blender-to-web`, `anymachine`, `blueprint`, `exploded-showcase`, Flux 2 stills, H3 clips — the table is *The asset studio* in `app-pipeline` | Real characters, objects and worlds instead of placeholders |
| **Copy a site you like** | `clone-site` → `remix-site` | Measured teardown, then made yours in three directions |
| **Checkers** (all, in order) | taste `scripts/gate.mjs <page>` → hallmark `scripts/sloplint.mjs <page> --render` → `impeccable` audit + polish → the hub design check (`--mode build`) → `jury` score card | Proof, from tools the builder did not write |

Say which skill plays each role in the Report. A checker the build could not run (no page file,
a framework shell) is named, never silently skipped.

## Sources — verified 2026-11-12, honest about what each one is

| Source | Real access | Use it for | Licence note |
|---|---|---|---|
| **shadcn/ui** | CLI v4, registries, **shadcn MCP** (installed, user scope) | The one install path for everything below | MIT |
| **React Bits** | registry `@react-bits` (`npx shadcn@latest add @react-bits/<Name>-TS-TW`), MCP at reactbits.dev/get-started/mcp | 420+ animated text, backgrounds, cursors, galleries, UI sounds | MIT + Commons Clause: free in any site; never resell the components themselves |
| **Magic UI** | registry `@magicui`, **Magic UI MCP** (installed) | Animated effects, backgrounds, text | MIT; Pro is paid — never pull Pro items |
| **Aceternity UI** | registry `@aceternity` | Hero effects, motion components (`motion/react`) | Own licence: fine in client sites, never redistribute as a template |
| **21st.dev** | URL install; 21st MCP needs an API key from 21st.dev/mcp | Community components | Per author; free plan: 2 MCP retrievals/day |
| **RareUI** | `npx rareui add <name>` | Extra effects | MIT; tiny single-author lib — read before use |
| **Beautiful UI** (beautifului.dev) | copy-paste only | AI-chat surfaces | MIT page — read it first |
| **Base UI / Radix** | via `shadcn init` (Base UI default, `-b radix`) | Primitives | MIT |
| **Sonner** | `npx shadcn@latest add sonner` | Toasts — never hand-roll | MIT |
| **cmdk** | `npx shadcn@latest add command` | ⌘K palette for any app with search/actions | MIT |
| **Vaul** | `npx shadcn@latest add drawer` | Phone bottom sheets | MIT; **unmaintained** — stable, but expect no fixes |
| **NumberFlow** | `npm i @number-flow/react` | Any number that changes: prices, KPIs, counters | MIT |
| **Emil Kowalski skills** | installed in ~/.claude/skills | `emil-design-eng`, `animate`, `review-animations`, `choreograph`, `gestures`, `animation-performance`, `break-ui`, `pick-ui-library`, `ask-sonner`, `improve-animations`, `find-animation-opportunities` | MIT |
| **Unicorn Studio** | embed script + OAuth MCP (not installed) | WebGL scenes — only with a real Unicorn Studio account and scene | Proprietary SDK, keep the watermark. For a hand-built reveal use `webgl-trail-reveal` |
| **Awwwards** | **browse only — no API** | Ideas | ToS forbids reproduction/commercial use |
| **Recent** (godly.website redirects here) | **browse only — no API** | Ideas | No terms published |
| **Aura** (aura.build) | **browse only — no MCP, API or CLI** | Ideas | Terms unverified |

**Never claim to have used Awwwards, Godly/Recent or Aura programmatically.** Never scrape them,
never copy a page — take the principle, not the design.

## Components

```bash
npx shadcn@latest init                       # Base UI by default; -b radix for Radix
# components.json → "registries": {
#   "@magicui":    "https://magicui.design/r/{name}.json",
#   "@aceternity": "https://ui.aceternity.com/registry/{name}.json",
#   "@react-bits": "https://reactbits.dev/r/{name}.json" }
npx shadcn@latest add @magicui/<item>
npx shadcn@latest add @aceternity/<item>
npx shadcn@latest add @react-bits/<Name>-TS-TW      # e.g. SplitText-TS-TW, StarBorder-TS-TW
npx shadcn@latest add "https://21st.dev/r/<author>/<slug>"
npx shadcn@latest add sonner command drawer
npm i @number-flow/react
```

- Search first (shadcn MCP / Magic UI MCP, or the sites), install second, write your own last.
- **Restyle every installed component to the direction.** Demo styling is not a finish.
- Pick components because the direction needs them — never build a page around a component
  because it exists.
- **No-install folders** (a hub worktree, a Redesigner lane — `node_modules` belongs to another
  checkout): read the item's registry JSON and port its source into the app's own folder using
  only packages already there (`motion`, `gsap`, `lucide-react`, `tailwind-merge`, `three`, R3F).
- **Every page of a build or redesign shows at least one real sourced component**
  (owner's rule, 2026-11-30: sites kept arriving with none). Search with the Magic UI MCP
  (`searchRegistryItems`, `getRegistryItem`) or shadcn MCP BEFORE writing layout code, and say which
  you picked and why. Mark its root `data-component="@react-bits/<Name>-TS-TW"` (or `@magicui/<item>`, `@aceternity/<item>`,
  `21st.dev/<author>/<slug>`, `rareui/<name>`). The check looks the name up in the registry. Sonner,
  cmdk, Vaul and plain shadcn parts are primitives: use them, but they do not count. Never mark
  something you wrote yourself.
- Add a **Components** table to the README and the report: component → source → licence.

## The One-Standout Rule — on EVERY page (owner, 2026-12-02)

**Every page gets exactly one** memorable moment, not just the home page. The owner's Cook
Connect shipped with a designed first screen and fifteen forgettable ones, and the check passed
it 10/10, because the rule only ever graded `/`. Legal and error pages (`/legal`, `/privacy`,
`/terms`, `/404`…) are the only exemption, and the report names every page it let through.

Each page gets **exactly one** memorable
visual or interactive feature that fits the direction — the hero's mechanic, a scroll moment, a
piece of data made physical; in an app, a palette that feels instant, a number that rolls, a
drag with weight. One, executed perfectly. Not several competing gimmicks, and never effects
added only to look modern.

Mark its root element `data-standout="<what it is>"`. It must survive `prefers-reduced-motion`
(a still, legible version) and a phone. The design check fails ANY page of a build or redesign
without one.

## Banned — each reads as basic, generic AI output

- Placeholder copy of any kind (lorem ipsum, "Feature 1", "Your Company", "John Doe", 555
  numbers, "coming soon") and stand-in image services
- A centred hero that is one big heading, one sentence and two buttons
- The same grid of rounded, shadowed cards section after section
- Default type at one weight (Inter/system on white) with Tailwind's stock blue button
- A purple-to-pink gradient, glass or blur as a substitute for a direction
- Motion on everything, or none at all; emoji doing an icon's job
- Installed components left in their demo styling

## The design check

**From the plugins-app repo, this is the whole command — it needs no setup:**

```bash
npm run design:check -- http://localhost:3000 --mode build --important /,/pricing   # build | redesign | review
```

It installs the bridge’s browser packages on first use in a checkout and then runs the check.
That matters: `node_modules/` is gitignored, so **every new worktree starts without them**, and
before 2026-12-18 the check simply died with "Playwright is not installed" — ten of this repo’s
twelve worktrees could not run it, and a studio shipped with no real component on any page.
A gate one forgotten install away from never running is a gate nobody runs.

```bash
# build and redesign hold EVERY page they open and look at up to 14. A screen reachable only by
# a click (one route, a ?v= switch, a tab) is never graded unless you pass it with --paths or
# give it its own address.
# On a Jarvis harness thread the bridge sets the path for you:
node "$JARVIS_DESIGN_CHECK" http://localhost:3000 --important /
# PowerShell:  node $env:JARVIS_DESIGN_CHECK http://localhost:3000 --important /
# Any other repo, or no npm script: run the file in THIS repo’s checkout.
#   C:\Users\honey\Projects\ultimate-assistant-os\tools\jarvis-bridge\design-check.mjs
# (The old C:\dev\jarvis-plugins-studios clone was deleted 2026-12-15 — there is one folder now.)
```

**Git Bash mangles a path-like argument.** `--important /,/pricing` arrives as
`C:/Program Files/Git/...` and the check then grades a route that does not exist. Prefix the
command with `MSYS_NO_PATHCONV=1`, or run it from PowerShell.

**Give the page time.** Each page gets 45 s to load, and a cold Next dev server can take longer
than that to compile one route — open the page in a browser first, then run the check, or the
report says "The page did not load" about a page that is fine.

It loads each page (the important ones plus up to 6 linked pages) at **390 px and 1440 px** in
headless Chromium (or the installed Chrome/Edge when Playwright's is missing), scrolls so reveal-on-scroll content shows, saves full-page screenshots and
`report.json` to the temp folder, and scans the source in the current folder.

| Fails | Warns |
|---|---|
| placeholder copy or images · sideways scroll · console errors · broken images · non-2xx page · (build/redesign) ANY page with no `data-standout` · (build/redesign) an page with no real `data-component`, or one its registry has never heard of · 4+ look-alike card grids · the full default look (default type + plain page + stock blue) · 8+ low-contrast texts (text on a gradient counts when NO stop of it reads; failing one end of a gradient only warns, `gradient-contrast`) | missing alt · 3–7 low-contrast texts · small tap targets on a phone · no h1 · 3 card grids · two of the three default tells · flat type scale · >3 font families · >40 elements animating · >2 standouts · standout vanishes under reduced motion · stock blue / AI gradient / no font declared in source |

Exit 0 pass · 1 fail · 2 could not run. **Open the screenshots and look at them.** Fix every
fail, then the warnings you agree with, and re-run — two rounds, then report honestly. Put the
first line (`Design check: PASS · score 9.5/10 · …`) in the report.

## Report

The named quality bar · the direction in one line · the standout · the Components table · the
design check line · the 390 px screenshot. Redesign: baseline score → new score.

## After every run

`add_finding` on `design-intelligence`: which reference actually changed the direction, which
component source earned its place, and what the check caught that a read of the code missed.
