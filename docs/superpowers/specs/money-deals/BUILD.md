# Deal Scout — build contract for the screen builders

Repo root: `C:/Users/honey/Projects/ultimate-assistant-os/.claude/worktrees/nervous-benz-500076`
(a git worktree — run everything from there, never `cd` to the main checkout, never commit, never `git stash`).

## What exists (read before writing)
- **Approved mockups** — the look and layout to match, one per screen:
  `docs/superpowers/specs/money-deals/design/pages/screens/<id>.html` (+ `../tokens.css`). The owner approved these.
  Port them faithfully: same composition, same standout moment, same Tower look. Replace every sample with real data.
- **Shell + shared state**: `src/components/money-deals/DealScout.tsx` (bar, nav, toast, lazy screens) and
  `src/components/money-deals/scout.tsx` — `useScout()` gives: `board, change, sources, section, focusId, go(section, id?),
  draft, openDraft(draft), zip, place, placeState, placeError, setZip(zip), cash, setCash(n), say(text,{tone,action}),
  saveDeal(draft, stage?)`; plus helpers `feed<T>(params)` and `post<T>("analyze"|"resale", body)` that throw an Error
  whose message is already plain words. Do not change scout.tsx / DealScout.tsx / deal-scout.css — if you need something
  added there, say so in your report.
- **Shared styles**: `src/components/money-deals/deal-scout.css` (tokens + `.glass .brk .phead .mono .k .num .sample
  .field .cmd-list .go .btn .btn.primary .live`). Every screen adds its OWN stylesheet next to it:
  `src/components/money-deals/screens/<Name>.css`, imported by the component, and EVERY selector starts with `.ds `
  (so nothing leaks). Use the tokens (`var(--cyan)` …), never new literal colours or font-families.
- **Pure logic, already tested — use it, don't re-implement**: `src/lib/money-deals/`
  `categories.ts` (PROPERTY_CATEGORIES, RANKINGS, rankCategories, fitsBudget, bestForBudget, categoryById, DEAL_CATEGORIES,
  dealCategoryById) · `math.ts` (rental, RENTAL_DEFAULTS, maxOffer70, flip, belowMarketPct, SELL_CHANNELS, itemFlip, usd) ·
  `board.ts` (Deal, DEAL_STAGES, moveDeal, updateDeal, removeDeal, realProfit, totals, saveSearch, recordCheck, markSeen,
  addDates, upcoming, newId, dealKey) · `sources.ts` (Source, mergeSources, editSource, removeSource, restoreSource,
  checkSource, hostOf, newSourceId, fillSearchUrl, openUrl, cleanZip, EXTRA_KINDS) · `sourcesSeed.ts` (182 sources) ·
  `feeds.ts` (ZipPlace, SurplusLot, FairRent, rentFor, milesBetween) · `sweep.ts` (SweepRow, saleKindOf) ·
  `analyze.ts` (Listing) · `resale.ts` (Resale, soldChecks).
- **Server routes** (all failures already come back as `{ error: "<plain words>" }`):
  `GET /api/money-deals/feed?kind=` `place&zip` → {place} · `surplus&q&state` → {lots,total} (live GSA auctions) ·
  `county&county&state` → {layers} (county open-data layers: parcels, tax delinquent…) · `flood&lat&lng` → {flood} ·
  `rent&zip&countyFips` → {rent: FairRent} or {ready:false, why} (no HUD key) · `clearance&q` → {items, down}
  (Slickdeals + DealNews) · `sweep&app=property|deals&q&category` → {rows: SweepRow[], searched, partial} (searches the
  source sites through the owner's search service) · `calendar&county&state` → {dates, pages} · `geocode&q` → {lat,lng,label}|{found:false}.
  `POST /api/money-deals/analyze {url?,text?}` → {listing: Listing, page?, note?} ·
  `POST /api/money-deals/resale {title,details?}` → {resale: Resale} | {resale:null, checks, why}.

## Rules (the owner's, enforced at the gate)
1. **Real data only.** No sample listings, lots or dates in the built app. Where there is no data yet, a designed empty
   state that says what to do and has the button that does it. Never invent a value, rent, resale or metric; an AI
   estimate is labelled "AI estimate" with its range and the sold-listing links (`soldChecks`).
2. **Nothing fails silently.** Every fetch in try/catch → `reportCaught(err, "deal-scout/<screen>/<step>")` from
   `@/lib/site-errors/client` + the plain-words message on screen + a real button (Try again / open the source / type it in).
   No empty `catch {}` on anything a person triggered.
3. **No dead controls.** Every button/link does something visible within a second. Destructive actions are undoable
   (`say(text, { action: { label: "Undo", run: undo } })` — `change()` returns the undo).
4. **Phone + desktop.** No sideways scroll at 390px; one composed scene at 1440. Targets ≥ 44px. Reading text ≥ 13px,
   Michroma labels ≥ 10.5px. Visible `:focus-visible`. Every animation off under `prefers-reduced-motion`.
5. **No new dependencies.** React + CSS + SVG/canvas only. Mark the screen's standout with `data-standout` and its
   registry-style controls (dropdown, tabs, toggle-group, detent-dial, drawer, command) with `data-component="<name>"`.
6. Floor for type safety: strict TS, no `any`, components are named exports matching the placeholder
   (`export function PropertyScan()` …). Keep each file readable (split sub-components into the same folder, prefixed
   with the screen name, e.g. `PropertyScanMap.tsx`).
7. Pure helpers you write (formatting, plotting maths, parsing) go in `src/lib/money-deals/<name>.ts` WITH a
   `<name>.test.ts` next to it (vitest).

## Done means (check each, report the evidence)
- `npx tsc -p tsconfig.json --noEmit 2>&1 | grep money-deals` prints nothing.
- `npx vitest run src/lib/money-deals` passes.
- Running app checked in a real browser with the Claude_Browser tools (open your OWN tab with tabs_create; other
  builders share the browser): the dev server for this worktree is on the port the lead gives you, page
  `/apps/money-agent-studio?tab=property&ds=<section>`. Use zip 44105. Screenshot 1440 and 390
  (`resize_window`), `document.documentElement.scrollWidth <= 390`, no console errors from your screen, every button
  clicked once. Then reset preset desktop and close your tab.
