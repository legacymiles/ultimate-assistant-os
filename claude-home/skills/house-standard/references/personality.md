# Personality first — how a request becomes a site nobody has seen before

The owner, 2026-12-26: *"they need personality … its not using new, cool or unique components like
dropdowns … every website has the same boring look with big blocks and tiles … it shouldnt have the
exact same layout as before just square boring blocks with a new background color … i want to be
suprised every single time."*

**Why the sameness happens:** Anthropic calls it *distributional convergence*. Safe choices dominate
the web, so an unguided model samples the centre: Inter, a purple gradient, centred hero, three equal
cards. The fix is not "be creative". It is to make decisions the centre can't make for you, in this
order, written into the brief that `~/.claude/tools/mockup-gate/brief.mjs` checks. The gate will not
let a screen be written until that brief passes.

Research behind this page: Awwwards Sites of the Year 2023–2025, Codrops case studies Nov–Dec 2026,
the Kokonut / React Bits / Aceternity / Magic UI / Cult / Motion Primitives / Origin registries, NN/g,
Laws of UX, Emil Kowalski, Rauno Freiberg, and Anthropic's frontend-aesthetics cookbook (read 2026-12-26).

## The method — seven decisions, before any pixel

1. **The world (a noun, not an adjective).** The real place or object this business lives in: a TV
   control room, a barber's chair, the kitchen pass, a darkroom, a toy box. → `personality.metaphor`
2. **Who it is for, and three feeling words only THIS site fits.** "Modern, clean, sleek" fit every
   site ever made, and brief.mjs refuses them. → `personality.for`, `personality.feeling`
3. **The voice.** Three words for the tone, plus the world's own vocabulary for headings ("Book a chair",
   not "Get started"; "Go live", not "Publish"). → `personality.voice`
4. **The lead design skill, chosen for the request** (see the leads table below), then INVOKED with the
   Skill tool. The gate checks the call really happened. → `lead.skill`, `lead.why`
5. **The layout archetype** that matches how people move through the world: browse, follow a path,
   explore, or operate. `node brief.mjs --grammar` lists 44. **Never** a hero + section stack + card
   grid. → `layout`
6. **The signature interaction**: one action from the world, acted out (tear a ticket, pull a cord,
   scrub a tape, cut to a scene). It is the ten-second moment and the page's one standout. → `signature`
7. **Palette, type and motion from the world's materials.** One dominant colour, one ink and one sharp
   accent (the 2025 Sites of the Year used exactly two). Lettering you would really see there
   (sign-painting, timecode, menu engraving) plus one utility face. Inter, Roboto, Space Grotesk and
   Geist are banned as display faces. Pick light or dark from the *use scene*, never from the category.
   → `axes`

Then three directions that differ in **layout**, not colour, drawn from at least two skills. A new
background colour is not a new direction.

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

| Idea | World | Layout | Palette · type | Signature + components |
|---|---|---|---|---|
| **Content-creator studio** | a broadcast control room seconds before ON AIR | `control-room` (or `broadcast-ticker`) | cyclorama off-white, tally red, chroma-key green · condensed grotesk + timecode mono | GO LIVE counts the studio in. Scene-switcher nav (Kokonut Morphic Navbar), render queue in a Status Island, Clip Trimmer filmstrip, picks circled on a Contact Sheet, view counts on split-flap |
| **Barber shop** | the chair, the pole, the ticket queue | `tactile-toybox` | enamel cream, pole red + navy, chrome · sign-painter script + slab | "Take a ticket" (Kokonut Tear Button), chair picker (Seat Map), time on a Wheel Picker, before/after Image Comparison |
| **SaaS scheduling tool** | air-traffic control: slots, runways | `cockpit-dashboard` | one saturated hue (not purple) on paper · characterful grotesk + tabular numerals | the hero is the product working; ⌘K navigation (cmdk); meetings on a Timezone Planner dial |
| **Photographer** | darkroom, contact sheet, loupe | `index-list-first` | safelight amber on fixer-grey · editorial serif + small caps | a loupe follows the cursor (Magic UI Lens); frames circled in china marker (Contact Sheet) |
| **Restaurant** | the kitchen pass and its ticket rail | `editorial-spread` | tomato, butcher paper, char · hand-set menu serif | your order prints and tears off (Kokonut Receipt Printer); the menu turns by its corner (Page Flip); booking on the floor plan (Seat Map) |
| **Kids app** | toy box, sticker book | `tactile-toybox` | saturated primaries on soft paper, no grey · chunky rounded | drag stickers out (React Bits Stack / Bounce Cards); pull a cord for night mode (Kokonut Pull Cord); 64 px targets |
| **Trading tool** | a cockpit and a pit-trader ticket | `cockpit-dashboard` | warm grey "paper terminal", one phosphor accent, red/green only for price · tabular mono | lot size on a Detent Dial; Slide to Confirm for orders; Break Glass to close everything; NumberFlow digits |
| **Music app** | crate digging, vinyl, mixtape | `curved-gallery` | colours taken live from the album art · variable display face that reacts to the audio | grab the spinning disc to scrub; crates on a Circular Gallery; build and send a tape |
| **Real estate** | blueprint, floor plan, keys | `map-first` | blueprint cyan on drafting paper, brass · technical sans + serif addresses | rooms light up on the plan; lines draw themselves; a wall-by-wall teardown |
| **Fitness coach** | scoreboard, chalk, stopwatch | `persona-poster` | chalk white + hazard yellow (never gym black) · athletic condensed numerals | Hold to start; the streak as Activity Terrain; results on split-flap |

## Components — make the controls themselves feel new

Every page has at least one ★ piece **because it acts out the world**. An ⚠ piece needs a written
`reason` in the brief (brief.mjs refuses it otherwise). A plain shadcn Select, Dropdown or Dialog ships
restyled to the tokens, or it is swapped for a purpose-built picker. **Behaviour stays conventional**
(Jakob's law): a select still behaves like a select. Personality lives in the world, layout, motion
and copy, never in how a control works.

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
- **Backgrounds, only when the world earns them:** React Bits Topography, Ferrofluid, CRT Warp, Dither;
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
