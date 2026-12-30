# Purpose first, then personality: how a request becomes a site that is cool AND makes sense

The owner, 2026-12-30: *"it comes up with a cool website but it lacks direction and doesnt consider
what the website is actually for … some are super childish … a emailing categorization app and it
made a paper island … its a time and place for things."* And 2026-12-26: *"every website has the same
boring look with big blocks and tiles."* Both are true at once, so the order is fixed: **what it is
for → what the best ones look like → then make it ours.**

**What went wrong before this page changed.** It told every build to invent a "world" (a control
room, a wallet, a toy box) before asking what the site does. The world became the design. An app that
organises email addresses came back as a paper island, then a wallet.

## The method: before any pixel

`node ~/.claude/tools/mockup-gate/brief.mjs --start "<the request>" --dir <dir>` does steps 1 to 3 for
you in about 30 seconds: it names the kind of site, photographs real ones, and writes a half-filled brief.

1. **What it is for.** Copy the owner's exact words into `purpose.said`, then name the famous app it
   could be mistaken for and how it differs (`purpose.not`). One plain sentence for the job, and what is
   on the first screen. A stranger must know what this is in five seconds.
2. **What every good one has.** `kinds.json` lists it for 18 kinds. A social app has a feed, explore,
   an editable profile, activity and one Create button with AI inside. Say where each lives.
3. **Look at real ones.** Open `contact.jpg` and LOOK. For each site write how it feels and what you
   take (pace, layout, type, one control). Never a page from memory.
4. **The level**, one of four:

   | Level | For | Looks like |
   |---|---|---|
   | `professional-saas` | software, tools, web apps | the real product is the hero, calm neutrals, one accent, small fast motion |
   | `luxury-editorial` | premium brands, portfolios | big photography, refined type, few words, slow reveals |
   | `futuristic-cinematic` | AI, tech, launches, creators | light and depth, video or 3D hero, scroll scenes |
   | `experimental-artistic` | sites that must stand out | one invented mechanic, kinetic type, WebGL |

5. **Who it is for, three feeling words, the voice.** "Modern, clean, sleek" fits every site and is
   refused. Headings use words its users already use ("Send reply", "Post now").
6. **The lead skill** (table below), INVOKED with the Skill tool. The gate checks the call.
7. **The layout** people already know from this kind of site, done better. The third direction may surprise.
8. **The signature:** one memorable interaction that does part of the job ("Make one like this" on any
   post; ask where an invoice goes and the right address opens). Not a trick beside the job.
9. **Pictures and motion, named now.** Every slot says what it shows. Draw stills for the board; the
   rest go in the media queue and land on the live page by themselves. Never a blank coloured box.

**A concept world is optional.** Tools people work in (email, dashboards, money, health, AI) get none:
the product is the look. Shops, food, travel and portfolios may use one as an accent if it makes the job
clearer. Games, kids and launches can go all the way. Ask: would a grown-up paying for this find it
silly? Paper, wallets, islands, toy boxes and stickers on a work tool are the failure this page exists for.

**Art-directed, not stacked.** Pick components because the job needs them, then restyle every one to the
same tokens. Five registry pieces in their demo styling is a parts bin.

Then three directions that differ in **layout**, from at least two skills.

## Choosing the lead skill

| The request feels… | Lead | Stack on top |
|---|---|---|
| playful, interactive, a toy or a world, 3D | `interactive-web-studio` | `blender-to-web`, `scroll-craft`, `webgl-trail-reveal` |
| bold, editorial, art-directed, kinetic type | `awwwards` | `animate`, `oil-motion` |
| a brand that must be ownable and recognisable | `hallmark` | `brandkit`, `promo-poster` |
| a polished product, company, shop or studio | `taste-skill` | `dataviz`, `animate` |
| film, drama, light, slow camera | `cinematic-ui` | `h3-scroll-world`, `scroll-craft` |
| warm, calm luxury (spa, hotel, jewellery) | `soft-skill` | `real-estate-reveal` |
| raw, loud, underground, industrial | `brutalist-skill` | kinetic type |
| one object or one work carries everything | `minimalist-skill` | `exploded-showcase` |
| "make it look like <site>" | `design-md-library` | the named site's own patterns |
| an unusual style picked from a wide catalogue | `ui-ux-pro-max` or `frontend-design:frontend-design` | — |

`house-standard` (the floor) and `impeccable` (the closing pass) always run as well. They are never the lead.

## Worked examples

| Idea | It is for | Level · layout | Look | Signature |
|---|---|---|---|---|
| **Creator app** | see what people post, be seen, post in a minute | cinematic · `feed-explore` | white chrome that vanishes behind full-colour posts, one hot red | "Make one like this" on every post opens Create with AI ready |
| **Email addresses organiser** | know what each address is for and what never goes there | SaaS · `three-pane-workspace` | white on cool grey, one pine accent, real pictures for channels | ask "where does an invoice go?" and the right address opens |
| **Scheduling tool** | find a slot that works | SaaS · `command-first` | one accent, tabular numbers | type "lunch with Ana next week" and it lands |
| **Photographer** | see the work, book | editorial · full-bleed gallery | the photographs, almost no words | a lens follows the cursor over a frame |
| **Restaurant** | see the food, the menu, book a table | editorial · `editorial-spread` | big real food pictures, a warm menu face | pick your table on the floor plan |
| **Trading tool** | see the position, act safely | SaaS · `cockpit-dashboard` | quiet neutrals, red and green only for price | slide to confirm an order |
| **AI product launch** | understand it in one scroll, try it | cinematic · scroll story | light, depth, a video or 3D hero | the hero is the product, live |
| **Kids app** | play and learn | experimental · `tactile-toybox` | bright, chunky, characters | drag, throw, hear it answer. Here a toy world is right |

Built and checked examples of the first two: `docs/mockups/purpose-first/` in the plugins app.

## Components — make the controls themselves feel new

Every page has at least one ★ piece **because it does the job better**. An ⚠ piece needs a written
`reason` in the brief (brief.mjs refuses it otherwise). A plain shadcn Select, Dropdown or Dialog ships
restyled to the tokens, or it is swapped for a purpose-built picker. **Behaviour stays conventional**
(Jakob's law): a select still behaves like a select. Personality lives in the pictures, type, layout,
motion and copy, never in how a control works.

**★ Distinctive in 2026**
- **Menus and navigation:** Kokonut Marking Menu (hold and flick, radial), Morphic Navbar, Profile
  Dropdown, Status Island / Cult Dynamic Island, Scroll Index; React Bits Infinite Menu (3D sphere),
  Flowing Menu, Staggered / Gooey / Bubble / Pill Nav; Aceternity Navbar Menu (mega-menu that slides
  between panels); Cult Direction Aware Tabs; Motion Primitives Toolbar Expandable; Vaul / Cult Family
  Drawer.
- **Pickers:** Kokonut Detent Dial, Wheel Picker, Timezone Planner, Seat Map, Focal Point Picker,
  Slot / Stay / Tip / Avatar / Platform Picker; Cult Halo Select; Origin UI Select (51 variants) when it
  must stay a plain select.
- **Inputs:** Kokonut Morph Popover / Cult Popover Form (a button grows into its form), Amount Pad,
  Liquid Slider, Signature Pad; React Bits Elastic Slider, Curved Input; Cult Halo Dropzone.
- **Buttons:** Kokonut Hold, Tear, Slide to Confirm, Break Glass, Pull Cord, Patch Cable; Aceternity
  Stateful Button; React Bits Specular; Cult Metal / Texture.
- **Cards that aren't cards:** Kokonut Lenticular, Boarding Pass, Receipt Printer, Page Flip, Contact
  Sheet; React Bits Lanyard, Folder, Card Swap, Holo Card; Motion Primitives Morphing Dialog / Aceternity
  Expandable Card (instead of "click a card, get a modal").
- **Galleries and media:** React Bits Dome / Circular Gallery, Flying Posters, Infinite Spiral, Depth
  Carousel; the 3D path marquee; Kokonut Clip Trimmer; Image Comparison; Magic UI Lens.
- **Text:** React Bits Text Pressure, Variable Proximity, Split Flap, Masked Heading, Fold Text, Curved
  Loop; Kokonut Plucked / Extruded / Spoiler / Marker Text; Motion Primitives Text Morph, Text Scramble.
- **Numbers and data:** NumberFlow, Sliding Number, Kokonut Activity Terrain, Liquid Gauge.
- **Feedback:** Sonner, Kokonut Promise Toast, Stacked Empty State, Save Status, Undo Button.
- **Backgrounds, only when the subject earns them:** React Bits Topography, Ferrofluid, CRT Warp, Dither;
  Kokonut Ink, Caustics, Rain Glass, Halftone; Cult Fluted Glass.

**⚠ Overused: a reason, or swap it.** Dock / Floating Dock, equal-tile Bento, Aurora, Beams, Meteors,
Sparkles, Particles, Spotlight, Lamp, Retro Grid, dot and grid patterns, Border Beam on everything,
Shimmer / Rainbow / Shiny buttons, gradient text, Typewriter, Flip Words, Placeholders-and-Vanish
input, Hero Parallax, Macbook Scroll, Infinite Moving Cards, tweet walls, a Floating Navbar.

Install paths: `npx shadcn add @kokonutui/<name>` (kokonutui.com/r/registry.json) · reactbits.dev ·
ui.aceternity.com · magicui.design · cult-ui.com · motion-primitives.com · coss.com/origin · Magic UI
and shadcn MCPs in Claude Code.

## The numbers that keep it usable

- Response: 0.1 s feels instant, 1 s keeps flow, 10 s is the attention limit (NN/g). Doherty threshold: 400 ms.
- Loading: nothing under 1 s; a skeleton for a page under 10 s; a spinner for one module at 2–10 s;
  progress plus a time estimate over 10 s.
- Motion: about 100 ms for toggles, 200–300 ms for dialogs, 400 ms at most for big moves. Entering runs
  longer than exiting. Ease-out in, ease-in out, never linear. Keyboard and command actions stay
  instant. Animate only transform and opacity. Every animation can be interrupted.
  `prefers-reduced-motion` gets a fade.
- Gestures: a destructive action fires only on release.
- Targets: 24 px minimum (WCAG 2.2 AA), 44 px as the house floor, 56–64 px for kids and touch-heavy apps.
- Progressive disclosure: two levels at most. Exactly one standout per page (Von Restorff).
- Contrast: 4.5:1 for body text, 3:1 for large. Body measure 65–75 characters.
- Peak-end: design the signature moment AND the ending (confirmation, 404, footer).
- Core Web Vitals: LCP ≤ 2.5 s, INP ≤ 200 ms, CLS ≤ 0.1. A full Three.js world can still score 8.8 on
  performance (Messenger).

## The 20 tells of an AI-made site — any one fails the design check

1. Inter, Roboto, Space Grotesk or Geist as the display face.
2. Purple-to-blue gradient on white, or an indigo accent.
3. The template hero: centred H1, grey subline, primary + ghost button, a screenshot in a browser frame.
4. An eyebrow pill above the H1 ("✨ New").
5. Three equal icon + title + text cards, or an equal-tile bento.
6. A grey "Trusted by" logo strip under the hero.
7. Gradient text on the key phrase.
8. Aurora, beams or particles that have nothing to do with the subject.
9. Glass and blur on every surface.
10. One 12–16 px radius and shadow-lg on everything.
11. The same fade-up on every section.
12. Icons in tinted rounded squares.
13. The "10k+ users · 99.9% · 4.9★" metric strip.
14. Features → How it works → Testimonials → Pricing → FAQ → CTA, numbered 01/02/03.
15. Fake testimonial cards with avatar circles and stars.
16. Copy like "Unlock / Elevate / Seamless / Supercharge / all-in-one", triplets, em-dash rhythm.
17. Untouched browser surfaces: selection colour, scrollbar, focus ring, caret, proportional numbers.
18. Dark by default with a neon accent.
19. A coloured bar down one side of rounded cards.
20. Stock shadcn controls left as they ship: zinc, 6 px radius, the default Select and Dialog.

Also: mono as a "tech" costume, everything centred in a max-w-7xl column, and a generic 3D blob as
hero art.

## What makes people share it

- **The ten-second moment:** something happens about the subject before a word is read. Every Site
  of the Year since 2023 is a world, a character or an object you play with.
- **Their data becomes the art.** People post *their* version, as with git.gp.
- **An artifact they send**, like a mixtape link.
- **Fidget-able real-object controls**, such as pull cords and tear-offs.
- **Sound**, opt-in, with a visible mute.
- **A cursor with a character**, kept off touch screens and out of forms.
- **One choreographed scroll sequence**, rather than effects scattered everywhere.
- **An easter egg.**
- **A memorable ending.**
- **Craft you can feel:** a response under 100 ms and nothing janky.
