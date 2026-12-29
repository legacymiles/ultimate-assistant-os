# Deal Scout — shared content for every style lane (same words, different world)

Deal Scout lives inside Money Agent Studio as two apps plus a Sources page:
- **Property**: type a zip → distressed/discounted homes in that county, Tranchi-style.
- **Deals**: free stuff, government surplus, equipment and liquidation finds you can flip.
- **Sources**: every free site searched (182 of them), editable — add, pause, rate.

Each lane shows ONE screen at 1440 wide that must also work at 390: the **Property home for zip 44105
(Cleveland, Cuyahoga County, OH)**, with a strip into Deals and Sources. It must contain:

1. The zip input (44105 typed) + a "cash I have" control set to $5,000.
2. The strategy scoreboard: which is cheaper, safer, needs more capital. REAL figures (use exactly):
   | Strategy | Entry $ | Risk 1-5 | Capital 1-5 | Months to money |
   |---|---|---|---|---|
   | Tax lien | $100 – $5,000 | 2 | 1 | 6–36 |
   | Tax deed | $500 – $25,000 | 4 | 2 | 3–12 |
   | Land bank | $1 – $15,000 | 2 | 3 | 6–18 |
   | Pre-foreclosure | $5,000 – $60,000 | 3 | 4 | 3–9 |
   | Probate | $5,000 – $50,000 | 2 | 4 | 4–12 |
   | Sheriff sale | $5,000 – $80,000 | 5 | 4 | 2–8 |
   | Bank seized (REO) | $10,000 – $60,000 | 2 | 4 | 3–9 |
   | Gov seized | $3,000 – $50,000 | 1 | 3 | 3–12 |
   | Motivated seller | $5,000 – $50,000 | 2 | 3 | 2–6 |
   | Cashflowing rental | $15,000 – $70,000 | 2 | 4 | 1–3 |
   | Fix & flip | $20,000 – $120,000 | 4 | 5 | 4–9 |
   Cheapest to start: Tax lien. Safest: Gov seized. Most capital: Fix & flip. With $5,000 you can do: Tax lien, Land bank, Tax deed (stretch).
3. Three sample property deals (label them "sample listing" — they are illustrations, not real):
   - LAND BANK · 3417 E 116th St · $4,500 · Est. value $61,000 (county) · 3 bd / 1 ba / 1,240 sqft · Est. rent $1,150/mo (HUD fair market rent) · cash flow +$412/mo · 93% below market
   - SHERIFF SALE · 9811 Parkgate Ave · $22,000 · Est. value $74,000 (county) · 4 bd / 1.5 ba / 1,610 sqft · Est. rent $1,390/mo · cash flow +$288/mo · 70% below · auction Jan 14
   - TAX DEED · 12507 Kinsman Rd · $9,800 · Est. value $48,000 · 2 bd / 1 ba / 980 sqft · rent $1,020/mo · +$351/mo · 80% below · "occupied — check before bidding"
   Each deal shows a risk check line in plain words (e.g. "Title may carry liens — get a title search, about $250").
4. A Deals strip with one real-math flip: **2016 Utility dry-van trailer, GSA surplus auction · bid $5,000 · sells around $20,000 · after 10% buyer's premium and $800 transport: profit $13,700 · grade A** (label "sample lot").
5. Sources strip: "182 free sources searched · 44 searched by zip automatically · add a site" — name a few real ones: Cuyahoga County Land Bank, Cuyahoga Sheriff sales (RealAuction), GSA Auctions, HUD Home Store, Zillow pre-foreclosure, Facebook Marketplace free, Craigslist free, PublicSurplus.
6. Buttons that read like actions: "Find deals in 44105", "Add to my pipeline", "Run the offer math", "See every source".

## Hard rules for every lane
- ONE self-contained HTML file with its own `<style>` (and optional small `<script>` for motion only). Fonts from Google Fonts by `<link>` are fine. No external images except an inline SVG/CSS-drawn art or WebGL/canvas drawn in code. No image models.
- Its OWN world: own ground, own palette, own type families, own signature mechanic. It must not look like any other lane. **Not** buff paper + vermilion + Six Caps (that was round 1, rejected as "they all look the same").
- Not a card/tile grid layout. Use the layout archetype named in your brief.
- Mark at least one real registry-style control with `data-component="<name>"` (e.g. a dropdown, dial, command palette, drawer, tabs) and one `data-standout` element.
- No sideways scroll at 390. Every animation wrapped for `prefers-reduced-motion`. Visible focus rings.
- Never invent a metric, testimonial or logo. Sample figures labelled as sample.
- Put `<meta name="mockup-label" content="<direction name>">` and `<meta name="mockup-reading" content="<one line: what this world is>">` in the head.

## Round 3 rules (owner: "these designs are childish .. do some super cool ones try futuristic")
- Premium, futuristic, film-grade — never toy, craft, clay, sticker, cork or kid metaphors. Think a $50M sci-fi film's interface designer made a real-estate scanner.
- Restraint: hairlines, precise type, one accent, motion that feels engineered. Big confident numbers.
- WebGL via three from https://unpkg.com/three@0.160.0/build/three.module.js (import map) is allowed; ALWAYS ship a static fallback (SVG/CSS) for no-WebGL / no-network / reduced motion, with all text in HTML.
- The page must fill a 1440×900 screen as one composed scene (and stack cleanly at 390).
