# Wholesale Vendor Sourcing — style board spec (read this, then write ONE file)

Three coded style directions for the owner to pick from. Each is ONE self-contained HTML file
(inline `<style>`, inline `<script>` allowed, Google Fonts by link allowed, NO build step, NO
external images — draw anything pictorial as inline SVG/CSS). It must look finished at BOTH
1440 px and 390 px wide (the board frames it at both).

Every direction shows THE SAME SCREEN: the sourcing manifest with the Jarvis harness docked.
Only the art direction and layout differ. A new background colour is NOT a new direction.

## What the owner asked for (this is the product)

Find the cheapest factory-direct clothing suppliers — Alibaba first, then 1688, AliExpress,
Made-in-China, Global Sources. Products: ponchos, hoodies, sweatshirts, sweatpants, joggers,
matching sets, streetwear, unique men's and women's clothing. Compare price, MOQ, shipping cost,
fabric composition, GSM, quality, reviews. Sort into **Cheapest / Best Quality / Best Value**.
Keep a vendor database with samples, purchases and the owner's own 1–10 quality rating and
would-order-again flag. Work out **landed cost per item** and **resale profit**. Vendor
reliability score, supplier messaging, sample tracking, side-by-side compare. Premium,
futuristic, mobile-friendly, with a **persistent chat harness that operates the app**.

## Must be visible on the page (all of it — this is a feature-legibility gate)

1. **Feature Rail** — a visible row (desktop) / stack (phone) of what this page does. Each item:
   a small mark + a WORD LABEL + one short line. Mark the root `data-rail="manifest"`.
   Items: Find vendors · Compare side by side · Landed cost · Samples · Messages · My ratings.
2. **Lane selector** — CHEAPEST · BEST QUALITY · BEST VALUE, as a real labelled control. One is active.
3. **A search line** showing a real sourcing query, e.g. `380gsm boxy hoodie, blank, MOQ under 50`,
   with the marketplaces it is searching named: ALIBABA · 1688 · ALIEXPRESS · MADE-IN-CHINA · GLOBAL SOURCES.
4. **The manifest: 7 product rows.** Each row carries, in tabular figures:
   vendor name · marketplace · unit price · MOQ · GSM · fabric · ship $/pc · **landed $/pc** ·
   reliability /100 · the owner's rating (or "—") · margin at a stated resale price.
   Use the SAMPLE rows at the bottom of this file VERBATIM. Put a visible `SAMPLE DATA` mark on
   the manifest — these are illustrative rows, not real quotes.
5. **A landed-cost readout** — unit price, qty, freight mode (SEA / AIR / EXPRESS), duty %,
   → cost per piece, suggested retail, margin %. Digits styled as rolling/odometer figures.
6. **The Jarvis harness, docked and persistent** — not a floating bubble. It shows a short
   sequenced transcript proving it OPERATES the app, e.g.
   `> find me 400gsm hoodies under $9 with MOQ 30` → `SEARCHING ALIBABA · 1688 …` →
   `34 HITS · 9 UNDER MOQ 30` → `SAVED 3 TO VENDOR DB · RANKED BY VALUE`, and a composer
   with a real placeholder. Mark it `data-harness`.
7. **One primary action**, filled in the accent, ≥56 px tall, marked `data-primary`
   (`REQUEST SAMPLES` or `RUN SOURCING SWEEP`).
8. **One standout moment** marked `data-standout` — the direction's signature (below).
9. A small `data-component="…"` mark on whichever element stands in for the registry component.

## Non-negotiable floor (all three directions)

- Nothing under 15 px. Any tappable thing ≥ 44 px. Primary button ≥ 56 px.
- No unlabelled icon buttons. No feature reachable only by hover.
- **Never a plain black page and never a flat fill** — the ground has real colour variation
  (≥ 60° of hue across the page), and each band carries its own tint.
- Dense tables are good (the owner's taste) — dense never means small type.
- Phone at 390: the manifest becomes stacked records, the harness stays docked at the bottom,
  the Feature Rail becomes a scrollable stack. Nothing scrolls sideways by accident.
- Label the direction in the page: `<meta name="mockup-label" content="…">` and
  `<meta name="mockup-reading" content="one line on what this direction is">`.
- Put the direction's name in a corner badge so the owner can tell them apart on the board.

## The three directions

### 1 — `screens/dir-1-as-asked.html` · "As asked" · lead brutalist-skill · layout SPLIT-FLAP BOARD
The world: **the bill-of-lading desk at a container port, under the manifest board.**
- Ground: oiled **kraft manifest card stock** under a sodium dock lamp — warm amber-brown paper,
  a hot sodium pool behind the board, cold shadow at the edges. Not white, not black, not grey.
- Palette: carbon ink (#101010) on kraft (#C9A571 → #E8D3B0 wash), **hazard red #E61919 as the
  only accent**, container-yellow warning stripes for structure, and ONE phosphor green #3F8F2E
  reserved solely for the BEST VALUE stamp. Nothing else coloured.
- Type: `Archivo Black` (or `Saira Condensed` 800) stencilled CAPS at crate scale for headings,
  `IBM Plex Mono` for EVERY figure, MOQ, GSM and vendor code. The two never swap jobs.
- Structure: 90° corners only, no border-radius, no blur, no soft shadow. `display:grid; gap:1px`
  with a dark parent so the hairlines are the grid. Visible compartments, rules that span the
  container, registration marks and crosshairs at intersections, `REV`/`UNIT` strings.
- **Signature (`data-standout`): the board flips.** Each manifest cell is a split-flap: a flap
  hinge line across the middle of the glyph, and on load (and when a lane is pressed) the rank
  column and the landed-cost figures flip character by character with a CSS `rotateX` and a dry
  snap. A red rubber **BEST VALUE** / **OVER MOQ** stamp lands once on the winning row, slightly
  rotated, slightly ink-starved.
- Texture: 2–3 % grain over the kraft; supplier thumbnails drawn as 1-bit halftone dot SVG.
- Motion: mechanical and dry. Flaps flip and thud, stamps land once, figures roll digit by digit.
  Nothing fades, nothing floats, no easing that looks like a spring.

### 2 — `screens/dir-2-polished.html` · "Polished" · lead taste-skill · layout INDEX-LIST-FIRST
The world: **a buyer's loupe over a contact sheet of fabric swatches.**
- Ground: cool **bleached linen / porcelain** daylight — a pale cotton-white with a genuine
  gradient of daylight falling left to right and a faint woven texture; a soft indigo cast in
  the shadows so it is never a flat fill.
- Palette: ink-indigo (#1B2434) text on linen, a single **cobalt #2F5BEA** accent for the active
  lane and the primary, graphite hairlines, and amber only for a warning. Price movement is the
  only place red/green appear.
- Type: a high-contrast editorial serif for the big figures and vendor names (e.g. `Instrument
  Serif` / `Fraunces`), with a precise grotesk + tabular lining figures for the data columns.
- Structure: a dense typographic **index** — the manifest is the page, one supplier per row,
  generous row height, hairline rules, and a row EXPANDS in place into its dossier (fabric, GSM,
  reviews, your rating, sample history) rather than opening a card. Lots of calm negative space
  above the index; the index itself is tight.
- **Signature (`data-standout`): a loupe.** Hovering/holding a row lifts a magnified swatch +
  fabric spec panel that follows the pointer, showing GSM, composition and the 1-bit fabric
  weave enlarged — the thing a real buyer does before ordering.
- Motion: calm and expensive. 500–800 ms entrances, staggered rows, rows expand with weight.
- This direction is the premium, quiet one: it must look like a high-end product, not a terminal.

### 3 — `screens/dir-3-bold.html` · "Bold" · lead cinematic-ui · layout TERMINAL-CONSOLE
The world: **a night-shift sourcing war room — the harness IS the page.**
- Ground: deep **oxblood-into-ink** night, lit by a sodium-amber desk pool at the bottom (where
  the harness is) and a cold cyan wash at the top where results arrive — a real top-to-bottom
  temperature gradient, plus letterboxed bands. Dark, but NOT black and NOT colourless: the hue
  must travel visibly from cyan to amber down the page.
- Palette: bone #EDE6DA text, **sodium amber #F2A33C** as the accent, a cold cyan #4FD6E6 for
  live/incoming state, hazard red only for OVER MOQ.
- Type: a wide technical display (e.g. `Saira Condensed` / `Archivo Expanded`) for the headline
  state, `JetBrains Mono` for everything the harness says and every figure.
- Structure: the chat harness is the spine down the centre/bottom and results **materialise into
  the manifest above it as the conversation goes** — the owner types, the board fills. Letterbox
  bars top and bottom, a slow drifting light, lens-grade vignetting.
- **Signature (`data-standout`): the sweep.** Pressing RUN SOURCING SWEEP runs a light bar down
  the five marketplaces in turn; each one reports its hit count as it is crossed, and rows drop
  into the manifest as they are found, newest first, with the cheapest one locking on with
  brackets and a count-up of its landed cost.
- Motion: cinematic — slow camera-like moves, a light that travels, long holds, nothing bouncy.

## SAMPLE rows — use these verbatim in all three (illustrative, not real quotes)

| # | Vendor (sample) | Market | Unit | MOQ | GSM | Fabric | Ship/pc | Landed/pc | Rel. | My rating | Margin @ retail |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | Nanchang Yiyang Garment | 1688 | $6.80 | 100 | 340 | 80/20 cotton-poly fleece | $1.95 | $9.12 | 71 | — | 70% @ $29.99 |
| 2 | Dongguan Hongtu Apparel | ALIBABA | $8.40 | 50 | 400 | 100% cotton french terry | $2.10 | $11.02 | 88 | 8/10 · reorder | 63% @ $29.99 |
| 3 | Quanzhou Jinjiang Knit | ALIBABA | $7.25 | 30 | 380 | 95/5 cotton-spandex | $2.40 | $10.11 | 64 | 5/10 · no | 66% @ $29.99 |
| 4 | Yiwu Chenxi Trading | ALIEXPRESS | $9.90 | 5 | 320 | 60/40 cotton-poly | $3.10 | $13.42 | 52 | — | 55% @ $29.99 |
| 5 | Hangzhou Luoqi Textile | MADE-IN-CHINA | $7.95 | 200 | 450 | 100% cotton heavy fleece | $1.70 | $10.04 | 93 | 9/10 · reorder | 67% @ $29.99 |
| 6 | Guangzhou Weiyi Fashion | GLOBAL SOURCES | $11.20 | 100 | 420 | 70/30 cotton-poly brushed | $2.05 | $14.09 | 79 | 7/10 · maybe | 53% @ $29.99 |
| 7 | Shantou Ruixin Knitwear | 1688 | $5.95 | 300 | 280 | 100% poly fleece | $1.60 | $8.01 | 58 | 3/10 · no | 73% @ $29.99 |

Lane answers to show: CHEAPEST → row 7 · BEST QUALITY → row 5 · BEST VALUE → row 2.
Mark the lane winner with the stamp. Row 7 should carry a visible quality caveat (280 GSM,
100% poly) so "cheapest" is honestly not "best".
