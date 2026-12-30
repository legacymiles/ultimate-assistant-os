# Wholesale Vendor Sourcing

Route: `/apps/vendor-sourcing` · Category: Apps · Live

Record reviewed: 2026-12-30

> **This file is the truth about this app.** Read it before changing the app and update it in the
> same commit. Everything above the "From the code" block is written by hand and kept; that block
> is rewritten from the code by `npm run apps:records`, and `npm run check:records` (part of
> `npm run verify`) fails when it is stale. Edit prompt: `npm run change-it -- vendor-sourcing "what to change"`.

## What it does

The buyer's desk for a clothing resale business. Every factory-direct supplier found on Alibaba,
1688, AliExpress, Made-in-China and Global Sources sits in one index with price, MOQ, GSM, fabric,
shipping and reviews, ranked three ways — Cheapest, Best quality and Best value — and every row says
what the low price costs you. It works out the real landed cost per piece and the margin left at the
owner's retail price, scores how far each supplier has earned their trust, labels a trading company
as a middleman instead of hiding it, and tracks samples and real orders. The chat docked at the
bottom runs the same eleven tools the buttons do, so one sentence saves a supplier, prices it and
re-ranks the board.

## Features

- **The chat fills the database, not a chatbot** (owner, 2026-12-27: *"u just make the website i will add vendors my self with the jarvis chat harness agent on the website"*). The dock is `JarvisChatPane purpose="sourcing"` — the ONE harness, lane registered in `src/lib/jarvis-chat/purposes.ts` — with `onJob` running every turn against this account's desk through `/api/vendor-sourcing/chat`. Eleven tools in `src/lib/vendor-sourcing/agent.ts`: `save_vendor`, `save_product`, `rate_product`, `log_sample`, `log_purchase`, `log_message`, `set_costing`, `show`, `compare`, `remove`, `draft_negotiation`. Each one really writes and reports the real figures back.
- **One door into the database.** Every button on the page calls the same `applyTool` the chat calls (`useDesk.run`), so pressing Rate 8/10 and typing "rate it 8" write the identical row. There is one set of rules and one set of tests.
- **Landed cost per piece**: unit + freight + duty + fees + the fixed per-order cost spread over the run. The quantity is lifted to the vendor's MOQ (you cannot buy 10 from a vendor who sells 100) and `underMoq` says so rather than pretending. Freight is the vendor's quote when there is one, otherwise estimated from the piece weight at sea / air / express rates — and marked as an estimate.
- **Three lanes, one set of numbers.** The lane changes the ORDER ONLY; every row keeps all eleven figures, which is the point of three lanes over one sort. Lane winners are stamped before sorting, so a stamp survives a re-sort.
- **The cheapest row names its catch.** `quality()` returns `caveats` — "280 GSM is thin for hoodies — 400 is the mark", "Mostly synthetic — it will pill", "Sold by a trading company — the real factory price is lower" — and the row prints it, so Cheapest never reads as Best.
- **The owner's own rating outranks the stars.** A 1-10 they gave something they held is weighted 75/25 against every marketplace signal, and "would not order again" is a caveat at the top of the row.
- **Reliability that your own orders fill.** Years active, trade assurance, response rate and reviews open the score; arrived orders, judged samples and reorder flags are what actually raise it, and a refused reorder drops it hard. `proven` is true only once the owner has really bought or rated.
- **Factory vs middleman is labelled**, never hidden — a trading company reselling the same hoodie carries a "Middleman" badge and a caveat.
- **Price history**: a changed price is appended, never overwritten, so "a better deal" can be proved against what it used to cost.
- **The dossier opens in place.** A row expands into six panes — the loupe, what it really costs, can you trust them, your verdict (ten 44px buttons + would/would-not reorder), samples, and what to do with it — never a modal, because a modal hides the row you were comparing against.
- **The loupe is the standout** (`data-standout="buyer-loupe"`, `@magicui/lens`): the fabric is drawn from its own composition and GSM — more natural fibre gives a slubbier warmer weave, synthetic gets the flat sheen — and the glass magnifies it 8× with the GSM and composition under it. The two numbers you cannot judge from a photo.
- **Side by side**: two to four products pinned, fourteen rows of what decides it, the winner of each row highlighted.
- **Sample ladder**: requested → paid → shipped → arrived → judged, each step stamping its own date, so a supplier already tested is never tested twice by accident.
- **Supplier threads**: what you sent and what they answered, per vendor. Nothing is ever sent for the owner — they send it on the marketplace and log what was said.
- **Negotiation written from real numbers**: `negotiationScript` quotes the best competing offer already on the desk by name and figure, which is what actually moves a price, and asks for the right thing per goal (price, MOQ, samples, terms).
- **It works with no AI key at all.** `offlineRead` parses the sentences the owner will type most — "add Nanchang Yiyang on 1688", "Hangzhou Luoqi, $7.95, moq 200, 450gsm, 100% cotton", "show me the cheapest hoodies under $10", "rate the boxy hoodie 8, would order again" — and saves them on the spot. An "Add by hand" section does the same through forms.
- **Every supplier link reaches the Websites library.** A shop page the owner pasted is the most deliberately saved address they have, so `src/lib/vendor-sourcing/websites.ts` hands each vendor and product link to `/api/websites` as a `supplier` source, with the marketplace named under it. A supplier nobody linked never becomes an empty row.
- **The clerk keeps your words.** A product you describe as "380gsm boxy hoodie" is saved under that name, not a label built from its category and weight. Only when you give nothing but numbers does it fall back to "Hoodies 380gsm".
- **The board and its controls never disagree.** When the clerk narrows the view — save a poncho and the board shows ponchos — the Kind and Marketplace controls follow. A board silently filtered under a control reading "Everything" is the failure this prevents.
- **A failure says what happened in plain words, and never a status code.** `deskError` carries the HTTP status to the error log and `ownerWords` puts the sentence on screen, on a `role="alert"` banner with Try again and Dismiss. Try again really re-reads and recovers.
- **The phone gets the board, not the chat.** The dock opens on a laptop and starts shut on a phone (69px, 8% of the screen) behind a 44px "Open the clerk" button, because open it took 339px of 812 and pushed the whole index below the fold.
- **A pasted listing link is a real row.** The owner's actual workflow is: find it on Alibaba, copy the address, paste it. `listingFromUrl` reads the two things a link genuinely carries - the marketplace from the host, the listing's own title from the path - strips the tracking query so the same product is not two links next week, files it under the category the title really says (a "Hooded Blanket Cape" is a poncho, read before the word hooded drags it into hoodies), and saves it under a named "Unnamed <market> supplier" bucket rather than inventing a factory. No price, no MOQ, no GSM is ever guessed; the clerk saves the row and asks for them. Figures typed in the same breath are taken too, so one paste can be the whole row.
- **The clerk is a COLUMN on a laptop, a bar on a phone.** 340px of 1440 - under a quarter - standing the full height, so an answer has 814px to be read in instead of a 232px window across the foot of the page. "Hide the clerk" collapses it to a 60px rail carrying one vertical, labelled 62x132 button, and the board gets all 1440. Below 1180px nothing changes: the phone keeps the bar it had. It is the SAME `JarvisChatPane` in the same lane throughout - only the box it sits in moved.
- **The desk never restyles the shared pane.** Three leaks were found and closed at their source rather than patched from outside: `.vs h2` was drawing the pane's own 15px heading at up to 3.25rem of Instrument Serif (now `:not(.vs-dock *)`), the desk reached into the pane's Tailwind class names to recolour it (now four `--jcp-*` variables the pane itself reads), and `jarvis-chat.css` was imported by the chat DOCK alone, so every host that mounts the PANE got none of its stylesheet (now imported by the pane). The pane borrows this desk's colours; it does not borrow its headings.
- **Look: the Polished direction**, picked by the owner on 2026-12-27 from three coded style boards (`docs/project/vendor-sourcing/design/`). A buyer's loupe over a contact sheet of fabric: bleached linen in daylight travelling 176° of hue from warm linen to cool indigo shadow, ink-indigo text, ONE cobalt accent, Instrument Serif for names and figures against Inter with tabular numerals for every column. One token file (`vendor-sourcing.css`) dresses every section, panel, form, empty and error state.

## Must keep working

- **The chat is the standard `JarvisChatPane`, never a restyled or redrawn one.** It is the look the owner picked for every Jarvis chat on 2026-12-26; a desk that re-skins it from outside, or a mockup that draws a chat instead of showing this one, is the failure they called out on 2026-12-30: *"i just went over this universal jarvis chat harness for a reason so i dont have to keep telling u to reddesign it"*.
- **The clerk never takes more than a quarter of a laptop screen.** 340px at 1440. It was a full-width bottom bar before, and that read as half the page.

- A sentence typed into the dock really writes a row and the board updates without a reload.
- **A promise is never counted as a save.** Measured 2026-12-30, reported by the owner: they pasted an Alibaba link, the clerk answered "ok", and the desk stayed empty. The model had replied in prose and called no tool, and the turn returned that prose as if it were the result. Now a turn that writes nothing reads the sentence itself and does the write, logs `vendor-sourcing/no-tool-call` so a chatty model is visible rather than silent, and when there is genuinely nothing to save it says so and asks for the supplier and the price - it never says "Done."
- **Naming a row that already exists updates it; it never opens a second one.** "Soaring Raven Hooded Blanket Cape Cotton, $12.40, moq 30, 320gsm" is a price for a row on the desk, not a new supplier. Read as a supplier it made a duplicate product AND a supplier named after the product - the duplicate the owner's checklist forbids. A product match now wins over a vendor guess.
- A button and a sentence write the identical row — both go through `applyTool`.
- The lane buttons re-rank and the stamps move; every row still shows all eleven figures in every lane.
- The quantity never drops below the vendor's MOQ, and `underMoq` is visible when the owner's planned quantity is lower.
- A supplier saved twice updates the first row and never duplicates, whatever the spelling of "Co., Ltd".
- A changed price appends to `priceHistory` instead of overwriting it.
- Deleting a supplier takes their products, samples, orders, messages and compare pins with them, and says it cannot be undone BEFORE the press.
- With no AI key, the plain sentences still save and the dock says so rather than failing silently.
- Nothing loads or saves without a signed-in account; the `server_docs` table is never exposed to the browser.
- Every failure reaches the error log (`reportCaught` / `reportServer`), says in plain words what broke, and leaves a button.
- **Every money figure on the page is the real one.** The landed-cost readout is a `@magicui/number-ticker`, whose animation is driven by an IntersectionObserver — and an observer does not fire in a hidden tab, a background render or a print. Measured 2026-12-27: every figure read $0. The component now writes the figure anyway if it has not animated within 1.2s, so a price can never be silently wrong.
- The standout is in the server-rendered HTML and has a size floor, so there is no window in which the page's signature moment is missing.
- Motion is an entrance, not a scroll effect, and every animation only ever runs forwards INTO view — nothing on this page can leave content invisible if an animation or an observer does not run.
- The page's ground carries real colour: 8 of 8 background samples at C >= 0.02 in oklch, 0.048 chroma spread, 176° of hue span. A near-white page technically covered in gradients is the failure this measures.

## Requested, not built yet

- **Subset the two fonts.** 456 KB for Instrument Serif and Inter is what a measured mobile LCP of 3068 ms and a CLS of 0.061 are paying for, on a page with no images at all. One variable weight per family, the display serif subset to the characters the headings actually use, and `font-display: optional` with a metric-matched fallback.
- **The loupe should answer a finger.** Its copy says "move your pointer across it to magnify the weave 8x" on a 390px phone. Switch the words on `pointer: coarse` to "press and drag", and make the magnifier follow touch — it is the page's signature moment and it is currently mouse-only.
- **Deal radar**: ping when a vendor the owner rated 8+ gets undercut by a new quote. The price history it needs is already recorded.
- **MOQ budget solver**: type a budget, see which vendors and quantities are reachable today.
- **Reading a pasted listing screenshot end to end.** The chat route already accepts images and asks the model to read price, MOQ, fabric and GSM off them; it has not been measured against real Alibaba screenshots.
- **Live marketplace search.** Deliberately not built — the owner said they would add vendors themselves.

<!-- code:start -->
## From the code

_Rewritten by `npm run apps:records` from the source — do not edit by hand. `npm run check:records` fails when it is out of date._

### Where it lives

- Page `/apps/vendor-sourcing` — owner's sign-in
- `src/app/api/vendor-sourcing/`
- `src/components/vendor-sourcing/`
- `src/lib/vendor-sourcing/`

### Sign-in & who can use it

- _No sign-in code of its own; the hub middleware decides access (see routes below)._

### Server routes

| Methods | Route | Who can call it |
|---|---|---|
| GET POST | `/api/vendor-sourcing` | owner's sign-in |
| POST | `/api/vendor-sourcing/chat` | owner's sign-in |

### Data & database rules

- Server docs (server_docs via readDoc/writeDoc) — `src/lib/vendor-sourcing/server/store.ts`

### Keys & outside services

- AI calls through `src/lib/ai/provider.ts` — `src/lib/vendor-sourcing/server/brain.ts`

### Tests

- `src/lib/vendor-sourcing/engine.test.ts`
<!-- code:end -->
