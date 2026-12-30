---
name: house-standard
description: "The owner's locked bar for every app, site, widget or page: the house look (large, minimal, glass, futuristic) and the Obvious Features Law - nothing small, nothing hidden - plus the design stack that runs when no skill is named. Use on EVERY build, redesign or UI edit, and when work looks basic, generic or its features are hard to find."
metadata:
  category: Design
  nicknames: the bar, house standard, the house look, the standard, obvious features law
  locked: 2026-12-07 by the owner
  runs-with: design-intelligence (process) + interactive-web-studio (lead) + impeccable (closing)
---

# The House Standard — the bar, locked

The owner is done saying "make it better", "that looks basic" and "redesign this website".
This skill is the floor those sentences were asking for. It is **not** advice. Every line here
is a pass/fail, and a build that misses one is not finished — it is a fail to be fixed before
reporting.

**Three laws. In this order.**

0. **It makes sense first** (owner, 2026-12-30: *"cool … but it lacks direction and doesnt consider
   what the website is actually for … childish"*). What it is for, real sites of its kind looked at, then
   the look. `references/personality.md` is the method. Cool that ignores the job is a fail.
1. **The look is not a choice any more.** Large, minimal, futuristic; glass where it fits the level. Section 2.
   **There is no default theme, and dark is never the default** (owner, 2026-12-23: *"if i have
   to say dont make the website dark and boring 348 times … i need u to surprise me … be unique i
   want to be amazed everytime"*). Every build draws a NEW direction from the Surprise Engine
   (2e); dark is allowed only when that direction earns it, and even then it must pass the colour
   count in 2c. Image grids get real key art (2f). Large and minimal never change.
2. **Every feature is obvious.** Nothing small, nothing hidden, nothing behind a hover.
   Section 3. This is the law that gets broken most, so it is checked hardest.
3. **Real components, every page.** Searched in a live registry, named in the markup.
   Section 4.

## 1. The stack that runs when nobody names a skill

**The lead is CHOSEN for the request, then INVOKED — enforced (owner, 2026-12-26).** The mockup gate
denies every page, component and stylesheet write until a lead skill was really called with the Skill
tool and a brief passed `node ~/.claude/tools/mockup-gate/brief.mjs` (§2e). `interactive-web-studio` is
the lead when nothing in the request points elsewhere — but read the request first: a law firm, a
skate shop, a kids app and a trading cockpit do not want the same lead. How to choose, with worked
examples: `references/personality.md`.

Unless the owner names a design skill, this is the stack:

| Role | Who | Owns |
|---|---|---|
| Process | `design-intelligence` | Understand → research → direction → components → cohesion → check |
| **Lead** | `interactive-web-studio` | Direction, palette within the house tokens, layout logic, motion personality |
| **Look floor** | **this skill** | Scale, glass material, obviousness. Not overridable by the lead |
| Motion | `animate` → `review-animations` | Springs, entrances, pointer response |
| Closing pass | `impeccable` | The craft sweep, always last |
| Proof | design check + the Feature Legibility pass (section 5) → `jury` | The score in the report |

**When the owner names a skill** (`hallmark`, `awwwards`, `taste-skill`, `brutalist-skill`,
`minimalist-skill`, `soft-skill`, `cinematic-ui`, `design-md-library`, …) that skill **replaces
the lead**, and may replace the glass material and palette. It **never** replaces the scale
floor (section 2a) or the Obvious Features Law (section 3). Say in the report which skill led.

**Say the stack out loud in the first reply of any build**, one line:
`Look: house-standard (locked) · lead interactive-web-studio · DI process · impeccable closing.`

## 2. The house look

### 2a. Large — the scale floor (never overridable)

| Thing | Floor |
|---|---|
| Hero h1 | `clamp(3.25rem, 7vw, 7rem)`, weight 300–400, tracking `-0.03em` |
| Section h2 | `clamp(2rem, 4vw, 3.5rem)` |
| Body | 17–19 px, line-height 1.6 |
| Smallest text anywhere | **15 px.** Nothing below it. Not captions, not table cells, not labels |
| Primary button | ≥ 56 px tall desktop / 52 px phone, ≥ 180 px wide, 17 px label |
| Any tappable thing | ≥ 44 × 44 px, ≥ 8 px gap to its neighbour |
| Section rhythm | 128–200 px vertical desktop, 88–112 px phone |
| Breathing room | ≥ 40 % of any section is empty space |
| Blocks per screen | ≤ 6 things competing in one viewport |

Dense beats sparse **inside a data table or a record list** — that is the owner's taste and it
stands. Dense never means small: a dense table still has 15 px type and 44 px rows.

### 2b. Minimal

- **One** accent hue. It covers under 8 % of the pixels and marks only the primary action and live state.
- Three type sizes per screen, one family plus one mono. Never a fourth family.
- Nothing decorative. If an element carries no information and no state, delete it.
- One primary action per screen. It is the only filled accent element on it.

### 2c. Glass — the house material

**Where glass applies (owner, 2026-12-18: "do not blindly apply dark glassmorphism to every
project — the design should match the application's audience and purpose"; and 2026-12-23: no
more dark-and-boring by default — see 2e).** Glass is a material that can sit on ANY ground:
bright daylight scenes, saturated colour fields, warm paper, a live 3D world, a photo. The ground
comes from the Surprise Engine (2e), never from habit. For a **client** site, a public
product or any audience it does not suit (a children's app, a bakery, a law firm, a reading app,
anything editorial or warm), the lead skill picks the material and theme from the audience and
the references, and records the choice and the reason in the project's `DESIGN_SYSTEM.md`
("Theme: light — chosen because …"). That is not a fail here. What still applies to every
project, whatever its material: the scale floor (2a), minimal (2b), the Obvious Features Law
(section 3), real components (section 4) and the gates (section 5).

Tokens, copied into the project's own token file and renamed to it:

```css
--field:    /* from the direction (2e) — a colour, a scene or a world; #06080c-style near-black only if the direction earns it */
--glass:    rgba(255,255,255,0.045);
--glass-hi: rgba(255,255,255,0.075);      /* hover / active */
--edge-top: rgba(255,255,255,0.10);       /* 1px top edge — the light source */
--edge:     rgba(255,255,255,0.06);
--ink:      rgba(255,255,255,0.94);
--ink-2:    rgba(255,255,255,0.64);       /* never below 0.58 on glass */
--accent:   /* one hue, chosen by the lead */;
/* backdrop-filter: blur(24px) saturate(140%);  radius 20px panels / 14px controls / 999px pills */
```

Rules that keep it glass and not grey plastic:

- **Glass needs something behind it.** One slow light, a mesh, real imagery or depth. A glass
  panel over a flat fill is a **fail** — that is the grey-plastic look.
- **No black page. Ever.** (The owner's rule, 16 Dec 2026, after the third time: *"the
  background is completely black boring and basic again that is forbidden put it in the rules
  why is it a plain background lmao no colors this is why i keep saying its scary"*.) A dark
  app is fine; a **colourless** one is not. The failure is not "I used `#06080c`" — it is
  **lights so faint they may as well not be there**, which ticks the rule above while the page
  still reads black. So it is measured, not judged:

  | Check | Pass |
  |---|---|
  | Screenshot the page at 1440 and 390, pick 12 points of **background** (never on an image or a card). | — |
  | Of those 12, how many have chroma — in oklch, `C ≥ 0.02`? | **≥ 8** |
  | Spread between the most and least saturated of the 12 | **≥ 0.04 C** — one even wash is still a flat page |
  | Hue span across the page | **≥ 60°** — one tint everywhere is a filter, not a room |
  | Strongest background light's own alpha | **≥ 0.35** over the field. Under 0.2 is invisible; 0.08–0.17 is what shipped and got this rule written |
  | Sections that are visually identical ground | **0** — each band carries its own tint or its own grade |

  Write the counts in the report, like the Feature Legibility pass. "There are three radial
  gradients in the CSS" is not evidence; the pixels are. **A page that fails this is a design
  check fail, not a note**, and `--mode retrofit` fixes it first, before anything in §7's list.
  Where the content is the colour (a gallery, a photo wall), the room still gets its own —
  borrowed from whatever the person is looking at is the best version of this, not an excuse
  to leave the rest black.
- Light from the top: a 1 px `--edge-top` hairline on the upper edge, a soft inset below it.
- **Never stack more than two glass layers.** Three is mud.
- 2–3 % grain over the field. It is what stops the gradient banding that reads as cheap.
- Glass is the **material, not the direction.** `design-intelligence` bans "glass as a
  substitute for a direction" and that ban still holds: the lead still owes a direction in
  4–6 lines. Glass with no direction is a fail at both gates.

### 2e. Surprise — never the same site twice (owner, 2026-12-23)

The owner: *"its no reason for boring basic safe websites be unique i want to be amazed
everytime … i have a ton of skills and tools component websites."* Safe is the failure. So the
look of every build is GENERATED, like a Felix novelty engine, not defaulted:

**Surprise serves the job.** Be new in type, pictures, motion and the one signature moment, not by
turning a work tool into a toy. For tools people work in, three axes different from the last builds is
enough and the ground may stay light and calm. For everything else, four.

1. **Draw a direction from the design grammar** — one value per axis, written into the design
   brief and passed through `node ~/.claude/tools/mockup-gate/brief.mjs <brief.json>` before any
   screen (the gate enforces it; the brief also needs a personality, the lead and why, three
   directions on three different layouts, and four+ registry components including a control):

   | Axis | Some values (go wider) |
   |---|---|
   | Ground / theme | bright daylight, saturated colour field, pastel candy, warm paper/editorial, chrome & sky, sunset gradient world, neon night (earned only), a live 3D world, full-bleed photo/film |
   | Palette family | duotone, split-complementary, monochrome + one shock colour, earth, acid, jewel, ice, brand-derived |
   | Type pairing | grotesk + mono, high-contrast serif + sans, wide display + condensed, rounded + geometric, variable-axis animated |
   | Layout system | one of the 30 archetypes in `brief.mjs --grammar` — control-room, editorial-spread, os-desktop, infinite-canvas, sticky-split-story, kinetic-poster, collage-scrapbook, broadcast-ticker, museum-plinth… **Never a uniform card/tile grid**; bento only with real hierarchy |
   | Hero mechanic | 3D object you drag, scroll-scrubbed film, WebGL trail reveal, kinetic type, live demo of the product, game-like toy |
   | Signature component | one real registry piece that IS the page's moment (Magic UI, Aceternity, React Bits, 21st.dev, shadcn) |
   | Imagery | promo-poster key art (2f), Blender renders, H3 clips, Flux stills, real product UI, photography |
   | Motion personality | springy/playful, cinematic/slow, snappy/precise, liquid/oil, physical/weighty |

2. **Diverge.** The new direction differs from the owner's last three builds on **≥ 4 axes,
   including Ground**. Look them up in the design bank before choosing.
3. **The design bank** — `~/.claude/aios/design-bank.md`: one line per build (date, app,
   the eight axis values, the jury score). Read it before choosing; append after shipping. It is
   how "never the same twice" is checked rather than hoped for.
4. **Use the arsenal, out loud.** The report names which design skill led, which registry
   components were used, and which asset skills made the art — at least one of each. The owner
   has dozens of skills and component sites; a build that reaches for none of them is a fail.
5. **Make the bold version, not the safe one.** When two directions are close, build the one that
   would make someone show a friend. The audience rule (2c) still decides fit — bold for a law
   firm is different from bold for a game — but "fit" never means "plain".

**One direction, every page** (owner, 2026-12-24: *"the cool designs are consistent across all pages
in the app not just the first page?"*). The "never twice" rule is between BUILDS, never between
pages of one app. Draw the direction once, put it in one token file, and apply it to every page,
screen, dialog, menu, form, settings, login, legal, 404, empty, loading and error state. Inner pages
are as designed as the home page: their own layout and standout moment (§4) in the same ground,
palette, type, components and motion. Unstyled or stock-looking inner pages fail the build.

**Proof:** screenshot every route and main state at 1440 and 390 into one contact sheet and look at
it: it must read as one product, with no page plainer than the front page. The report says
`consistency: N/N pages on the direction`.

### 2f. Menus, grids and launchers → think `promo-poster` first

The owner (2026-12-23): *"keep this skill in mind when creating menus, grids, for apps etc. it
doesnt get used like it should unless i say it."* So it is reached for **unasked**: whenever a NEW
build has a menu, grid, tile row, launcher, carousel or picker whose cards stand for **things** —
apps, products, games, worlds, shows, modes, services, projects, personas, courses, recipes,
listings — plan key art for those cards with the **`promo-poster`** skill (free, Flux 2 Klein on
WanGP; title set in CSS over the art, never in the image) and use it where it makes the page
better. Write the decision in `DESIGN_SYSTEM.md` ("Cards: promo-poster key art" or why not).

**Not every grid.** Leave it out of data tables, icon/feature grids, logos, avatars, controls,
settings, charts, and galleries of the person's own photos or uploads. When in doubt: if the card
is an advert for something, it gets a poster; if it is a tool or a datum, it does not.

**Forward-looking.** This applies to new apps, sites and creations, and to a screen being rebuilt
anyway. Existing apps are not retrofitted with posters unless the owner asks.

### 2d. Futuristic — earned, not stickered

The futurism is in how it **moves and responds**, never in sci-fi clip art.

- Springs, not eases. 180–260 ms for state, 500–800 ms for entrances, staggered 40–60 ms.
- Numbers that change roll (`@number-flow/react`). Headlines arrive per word or per line.
  Surfaces answer the pointer. Focus is a light, not an outline.
- **Banned on sight:** HUD brackets and corner ticks, scanlines, wireframe globes, the
  purple-to-pink gradient, "cyber" display fonts, glow on everything, a terminal typing effect
  used as decoration.

## 3. The Obvious Features Law

The owner's words: *"features should ALWAYS be easy for users to understand"* and *"I hate that
a lot of features are small and hidden and I have to find them."* So:

1. **If a feature is only reachable by hovering, by an unlabelled icon, inside a three-dot menu,
   or by a keyboard shortcut — it is not shipped.** It is a fail, not a nicety.
2. **Every page opens with a Feature Rail.** A visible row (desktop) or stack (phone) of what
   this page can do: each item an icon **plus a word label plus one short line** saying what it
   does. Mark its root `data-rail="<page>"`. It is not the nav — it is the page introducing
   itself. Legal, privacy, terms and 404 are the only exempt pages.
3. **Icon-only controls are banned**, with exactly three exceptions: close (×), back, and the
   ⌘K palette trigger. Each still carries a visible tooltip and an `aria-label`.
4. **Two clicks, maximum.** Everything the app can do is reachable in ≤ 2 clicks from the page
   the user lands on. A third click means it is hidden — restructure.
5. **One primary action per screen**, marked `data-primary`, filled in the accent, ≥ 56 px.
   Two primaries means neither is.
6. **Empty states teach.** Each names its feature, says in one line what it does, and carries
   the button that starts it. "No items yet" alone is a fail.
7. **Consequences in plain words.** Any delete, send, publish or money button states what will
   happen, on or beside the button, before it is pressed.
8. **Every feature in the spec is visible in a screenshot.** If you cannot point at it in the
   390 px and the 1440 px capture, the user cannot find it either.
9. **A choice made of pictures is never offered as a list of names.** Picking a style, a
   theme, a template, a clip, a colour — anything whose whole point is how it LOOKS — opens a
   real dialog of the actual images, searchable and filtered, not a capped row of text pills
   in the corner of a panel. (16 Dec 2026, the Style Mixer: twelve name-only pills where forty
   pictures belonged.)

## 4. Real components — every page, with evidence

**Before any of this is built, the owner sees it before it is built.** Every build, major
redesign and edit shows two boards — three coded style directions, then every user page in the
picked style — delivered to their screen, not left on disk. The rule and its gate
(`board.mjs <dir> --check`) are in their CLAUDE.md under "Mockups are SHOWN". The look floor in
this skill is what each mockup must already meet.

Search a live registry **before** writing layout code, every time:

- `mcp__magicui__searchRegistryItems` / `getRegistryItem` — **verified live.**
- `mcp__shadcn__search_items_in_registries` — live; the registries must be in `components.json`
  (see section 6) or there is nothing to search.
- 21st.dev — URL install, `npx shadcn@latest add "https://21st.dev/r/<author>/<slug>"`. Its MCP
  needs an API key from 21st.dev/mcp and **is not installed** — so 21st.dev is a browse-and-URL
  source here, not an MCP one. Never claim an MCP retrieval from it.
- Aceternity `@aceternity`, React Bits `@react-bits`, RareUI — registry installs.

Then: **every page carries at least one real sourced component**, root marked
`data-component="@magicui/<item>"` (or `@aceternity/…`, `@react-bits/<Name>-TS-TW`,
`21st.dev/<author>/<slug>`). Restyle it to the direction — demo styling is not a finish.
Primitives (Sonner, cmdk, Vaul, plain shadcn) do not count. Never mark your own code.

Put the Components table — component → source → licence — in the README and the report.

## 5. The bar

A build is finished when **all three** are true, and the report prints the line:

```
House standard: PASS · design check 0 fails · feature legibility 0 fails · colour 10/12 points, 84° hue span · jury 8.7/10
```

1. **Design check: zero fails.**
   `node tools/jarvis-bridge/design-check.mjs http://localhost:<port> --mode build --important /`
   (from the plugins app, `C:\Users\honey\Projects\ultimate-assistant-os`. The old
   `C:/dev/jarvis-plugins-studios` copy was deleted on 2026-12-15 and does not exist.)
   (`--mode redesign` on an existing site, `--mode review` for a client edit.) Open the
   screenshots and look at them.

   **One known false fail**, so nobody fixes a thing that is not broken: against a DEV server
   whose data arrives over an API, the check reads the page at ~800 ms and reports
   `no-standout` / `no-real-component` because the markup it wanted has not mounted yet. Before
   acting on either, read the live page for `[data-standout]` and `[data-component]` yourself.
   If they are there, say so in the report as a timing artefact and move on. If they are not,
   it is a real fail.
2. **Feature Legibility pass: zero fails.** Count these off the screenshots and the source —
   write the counts in the report, not the word "done":

   | Check | Pass |
   |---|---|
   | Unlabelled icon buttons outside the three exemptions | 0 |
   | Tappable things under 44 px | 0 |
   | Text under 15 px | 0 |
   | Pages with no `data-rail` (legal/404 aside) | 0 |
   | Screens with ≠ 1 `data-primary` | 0 |
   | Features in the spec not visible in a screenshot | 0 |
   | Anything needing a 3rd click | 0 |
   | Empty states that do not teach | 0 |

3. **`jury` ≥ 8.5.** Below it, fix the ranked issues and re-run. **Two rounds, then report
   honestly** — say the number and what is still wrong. Never report a pass you did not measure.

## 6. Make the registries installable (once per repo)

If `components.json` is missing or has no registries, nothing above can be installed and the
component rule quietly becomes impossible. Fix it first:

```json
{
  "$schema": "https://ui.shadcn.com/schema.json",
  "style": "new-york", "rsc": true, "tsx": true,
  "tailwind": { "config": "", "css": "src/app/globals.css", "baseColor": "neutral", "cssVariables": true },
  "aliases": { "components": "@/components", "utils": "@/lib/utils", "ui": "@/components/ui", "lib": "@/lib", "hooks": "@/hooks" },
  "registries": {
    "@magicui":    "https://magicui.design/r/{name}.json",
    "@aceternity": "https://ui.aceternity.com/registry/{name}.json",
    "@react-bits": "https://reactbits.dev/r/{name}.json"
  }
}
```

## 7. Retrofit — bringing an old site up to the bar

The owner should never have to ask for a redesign one site at a time. Given an existing app or
site:

1. Baseline it: design check `--mode redesign`, plus the Feature Legibility counts, plus the
   colour counts in §2c. Write all three down.
2. **Keep every function.** List what it does before touching it; nothing may disappear.
3. Fix in this order — it is the order that changes the most per edit:
   **a.** the colour of the room (2c) — a page that reads black is fixed before anything else;
   **b.** the scale floor (2a) — type up, buttons up, nothing under 15 px;
   **c.** the Feature Rail and the unlabelled icons (3.1–3.3) — this is what the owner feels;
   **d.** the glass tokens and grain (2c);
   **e.** one real registry component and one standout per page (4, DI);
   **f.** motion (2d), then `impeccable`.
4. Re-run every gate. Report baseline → new, all the numbers, and name anything still failing.

## After every run

`add_finding` on `house-standard`: which law the build broke first, what the Feature Legibility
and colour counts were before the fix, and which registry component actually earned its place.
