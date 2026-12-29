# Deal Scout — page board brief (style picked: Tower, 2026-12-27)

The owner picked **Tower**: white frost glass over a pale cloud sky, graphite hairlines, corner brackets,
ONE signal cyan, amber only for a locked/hot target, Michroma for small wide readouts, Inter Tight for
reading with tabular figures and big thin numbers. Mechanical, precise motion (sweeps, bracket snaps,
digits resolving). Reference implementation: `screens/_reference-tower.html` (read it first — match it).

Every screen:
- Links `../tokens.css` (`<link rel="stylesheet" href="../tokens.css">`) and only ADDS page CSS in its own `<style>`; never redefines the tokens.
- Same top bar on every page: small "‹ Money Agent Studio" crumb, the DEAL SCOUT mark, tabs
  PROPERTY · DEALS · PIPELINE · CALENDAR · SOURCES (aria-current on this page; real `<a href>` to the sibling screen files, e.g. `property-scan.html`), zip 44105 Cleveland · Cuyahoga County, OH.
- One composed scene at 1440×900 (may scroll if the content needs it) and a clean stack at 390 with NO sideways scroll (`document.documentElement.scrollWidth <= 390`).
- Not a card/tile grid. Instruments, readouts, ledgers, strips, dossiers.
- Text size floor: reading text ≥ 13px, Michroma labels ≥ 10.5px. Visible focus. prefers-reduced-motion respected.
- `<meta name="mockup-label" content="<screen id>">` and one `data-standout` element; at least one control marked `data-component` (dropdown, tabs, toggle-group, detent-dial, cmdk-command, vaul-drawer, sonner toast…).
- Every button reads as an action and does something visible in the mockup (opens a drawer, switches a view, shows a toast) — no dead controls.
- REAL figures only. Read `C:/Users/honey/Projects/ultimate-assistant-os/.claude/worktrees/nervous-benz-500076/src/lib/money-deals/categories.ts` (11 strategies: entry, discount, capital, risk, months, skill, financeable, payoff, risks[], steps[]; 9 deal categories), `math.ts` (rental cash flow, 70% rule, flip, item flip with sell channels and grades) and `sources.ts`/`sourcesSeed.ts` (182 sources, fields). Use their actual numbers and wording. Listings/lots/dates are illustrations: label them "sample" once per screen. Content shared with the style board: `../style-3/CONTENT.md`.
- No image files; draw in SVG/CSS/canvas. Three.js allowed only via unpkg import map with a static fallback.

## The screens (id → file)
| id | what the person does there |
|---|---|
| property-scan | Home. Type a zip; radar map of the county with locked deals (map view); strategy filter dropdown; cash dial; list of found deals beside the map. (Adapt the reference.) |
| deal-dossier | One property full screen: Tranchi facts (badge, price, BELOW MARKET, est. value + source, bd/ba/sqft, HUD rent, cash flow), the **offer calculator** (70% rule max offer, BRRRR, rental cash flow with editable rate/down/vacancy), the **risk check** in plain words, "Add to pipeline", links out to the county source. |
| strategies | The scoreboard: all 11 strategies compared — cheapest / safest / most capital / fastest / easiest (switchable) — with the cash dial showing what fits $5,000; select one → its **playbook**: what it is, steps, risks, payoff, financeable, skill. |
| deals-scan | The flip finder (second app): free stuff, gov surplus, equipment, vehicles, liquidation, estate, storage, marketplace, clearance — category switch, live lot feed (GSA surplus style: lot, location, ends, high bid), each with resale estimate and flip grade. |
| deal-flip | One item flip sheet: the tractor trailer — bid $5,000, sells ~$20,000, buyer's premium 10%, transport $800, sell channel picker (local / eBay / marketplace / equipment auction / dealer) changing fees, profit $13,700, ROI, profit per day, max bid for a target ROI, grade A. "Add to pipeline". |
| analyzer | Paste a listing link or text → the reader pulls price, address, details, flags (as-is, cash only, occupied, scam words) and gives a verdict + runs the right calculator. Show the empty state, the reading state and the result. |
| pipeline | Deal pipeline to real profit: stages Watch → Contacted → Offer → Won → Sold → Passed, deals move between them, totals of real profit (bought, sold, costs), undo. Not a kanban of cards — a precise ledger/track. |
| calendar | County auction calendar: upcoming sheriff sales, tax sales, land bank releases, GSA closings for Cuyahoga, a month/agenda switch, "remind me", where each date came from. |
| watchlist | Saved searches that watch: each zip/category search with last checked, new since last look count, how it alerts; add a watch. |
| sources | Every free source searched (182): filter Property/Deals + category + search-by-zip; each row: name, what it gives, reach, needs account?, search link, rating, pause; "Add a source" drawer with URL + search template ({zip}, {county}, {state}); seed vs yours. |
