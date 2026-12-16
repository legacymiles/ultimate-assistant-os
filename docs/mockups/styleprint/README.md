# Styleprint — interactive prototypes

Phase 3 of the Styleprint build. Nine clickable screens for the second application inside
Image Studio. **Open `index.html`** — it links the rest.

To view them, serve the repo over HTTP (a `file://` URL will not load the fonts or the shared
script):

```
python -m http.server 4931 --bind 127.0.0.1
```

then open <http://127.0.0.1:4931/docs/mockups/styleprint/index.html>.

## The screens

| | Screen | What it proves |
|---|---|---|
| 01 | `01-explore.html` | The discovery wall — featured, trending, staff picks, categories, live search, sort, creators. Hovering a tile fans three example generations. |
| 02 | `02-create.html` | Upload → analyse → fourteen-field spec → proof on three subjects → approve → save. The seven-step approval trail is on screen the whole way. |
| 03 | `03-director.html` | The chat **edits** the spec rather than rewriting it: changed fields are marked and keep their old value underneath. |
| 04 | `04-detail.html` | Hero, "specialises in", six example generations on six different subjects, the full spec, version history, related styles. |
| 05 | `05-generate.html` | Prompt + loaded style. Controls change with the model, and a panel shows exactly what will be sent. |
| 06 | `06-mixer.html` | Influence sliders that rebalance to 100%, a provenance table naming which field came from which parent, and a refining chat. |
| 07 | `07-library.html` | Six shelves with lineage on every card (mixed-from percentages, remix-of attribution). |
| 08 | `08-history.html` | Every run with its prompt, style version, model and settings — including a failed one and why it failed. |
| 09 | `09-creator.html` | Published styles, follow, and a plain note on what stays private. |

## Things that actually work

- **Explore** — category and shelf filters, sort, live search. Filter to nothing (Portrait +
  Staff picks) and the empty state names the feature and offers the button that starts it.
- **Create** — click the drop zone, then *Analyse*. The step trail advances, the fourteen fields
  land, previews appear. Private / Publish changes the approve button's wording.
- **Director** — the four chips are wired to real field edits. "Make it look like an actual
  disposable camera" changes four of the fourteen fields, and each shows what it said before.
- **Mixer** — drag a slider and the others rebalance. Add a third style from the picker; try to
  drop below two and it refuses.
- **Generate** — switch model: Flux 2 Klein hides the reference slot (its lane cannot carry one)
  and shows a negative prompt, Gemini does the opposite, Flux 2 Dev says plainly it cannot run.
  Generate and watch the placeholders resolve.
- **Mine** — six shelves, delete asks what will actually happen.

## About the pictures

Every preview is **drawn in CSS**, from the same primitives a photographer would name: a light
source, a falloff, a cast, a grain, a blur (`styleprint.css`, the `.sw[data-look]` block). A tile
therefore demonstrates its own aesthetic rather than standing in for it, and no image model was
spent on a mockup. The built app replaces each swatch with a real generation; the layer names
stay the same.

Two subject shapes are used so twenty-two tiles do not read as twenty-two identical blobs: a
cropped bust for the portrait-ish looks, a figure in a doorway of light for the environmental
ones (`SCENE_LOOKS` in `shell.js`).

## The design, in four lines

**The darkroom.** A near-black field lit by one warm safelight — amber (`oklch(0.80 0.15 75)`) is
the only accent, and it marks only the primary action and live state. Instrument Serif for
display, because an art-direction marketplace reads editorial rather than sci-fi; Geist for the
interface; Geist Mono for spec fields, because a Styleprint **is** a specification. Glass panels
over real depth with 2.5% grain. Deliberately a cousin of Inspire's near-black room, not a copy —
the two applications should look like they come from the same studio and not like the same app.

House standard held: nothing under 15 px, hero `clamp(3.25rem, 7vw, 6.5rem)`, every page opens
with a labelled Feature Rail, one `data-primary` per screen, no icon-only controls, 375 px has no
horizontal overflow and no control under 44 px.

## What is deliberately not here

- Real server calls, auth, persistence — Phases 4 and 5.
- Real generated imagery — the swatches stand in.
- The owner moderation queue is built from the patterns above rather than prototyped separately.
- Style camera and pasteable Styleprint codes were proposed and **cut** (owner's picks,
  2026-12-15). They are not in the build.
