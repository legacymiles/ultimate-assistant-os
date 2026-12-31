# DTF Studio

Route: `/apps/dtf-studio` · Category: Apps · Live

Record reviewed: 2026-12-31 — 114 shared styles, realistic scenes fade into the shirt instead of being cut out, and the AI tab rebuilt to the owner's pick (2, Polished): one chat, one Styles button with a popup, two tap-or-type questions, the design previewed on the shirt. Before that: Legacy Miles Shop: the same app on legacymileshop.com under the shop's name, with no way into Jarvis. Before that: Create moved into the Studio's AI tab (the Create page is gone; its links redirect), with Put it on shirt / Save style to Explore on every result; real-first prompts with designed backdrops; the cut no longer punches holes and keeps a drawing whole when its backdrop is not flat.

> **This file is the truth about this app.** Read it before changing the app and update it in the
> same commit. Everything above the "From the code" block is written by hand and kept; that block
> is rewritten from the code by `npm run apps:records`, and `npm run check:records` (part of
> `npm run verify`) fails when it is stale. Edit prompt: `npm run change-it -- dtf-studio "what to change"`.

## What it does

A customer-facing apparel studio wired to the shop's real Lancelot M1630 Pro DTF printer. Pick a tee, oversized tee, hoodie, crewneck, long sleeve, tank or tote — shown as a real photo recoloured to the fabric, folds and knit intact — upload art or set type and it is pressed into the cloth as you drag, resize and rotate it. A Preview shows it worn, folded, hanging and laid flat, and each picture downloads. An AI designer reads reference pictures and edits the actual layers when you press Apply. A print-readiness engine checks DPI at the real size, transparency, background boxes, soft edges, hairlines, placement and the 290 mm safe width before anyone can pay. Orders land on a production board (DTF Production): approve the artwork, make an artwork-only 300 DPI PNG for ColorboxRIP, gang several onto one sheet, and send them to a Windows print station that files them by order number and tracks opened and printed — it never prints by itself.

## Features

**114 shared styles + scenes that fade into the shirt (owner, 2026-12-31)**
- `src/lib/print-styles/` is ONE catalogue feeding both this app's Explore and Styleprint: the owner's two lists of 50, plus athlete promo, action shot, rookie card, funny family and extra movie posters. Add a style in `sets/` and it is in both. No real athletes, teams, brands or shows; "The Cartoon Network of You" is "The Cartoon Show of You" and the shared monogram is "Interlocking Monogram".
- Two finishes (`finishFor`, `create/brief.ts`): realistic scenes **fade** (drawn on the shirt's own colour, then `create/fade.ts` melts the edges: scene kept, clothes stay solid, no frame); logos, lettering and badges are **cut** out as before. Designs saved without a finish are cut-outs.
- Wide fades export as solid halftone dots (`halftone.ts`), because DTF film cannot print half-clear ink.
- The artist follows the owner's Master T-Shirt Design Agent prompt (`ARTIST_SYSTEM`, `craft.ts`): scene kept, five words at most, no neon unless asked, contrast by shirt colour.
- Interview (`create/interview.ts`, chat body `interview: true`): one call returns the idea, four styles and No text + three titles; answers can be tapped or typed.
- Styles remember when they were last used (`lastUsedAt`); Explore and the Styles popup have a "Last used" filter.
- Every style card shows a picture when there is one (`create/covers.ts`): what the person drew in it, its own example, else a gallery picture with a close look; the rest show their inks.

- **One chat look, First Light (Dec 30 2026)** — the owner: *"lock in First Light and build it in every app"*. The Create chat uses the shared box with the router in it and a labelled Style button.

**Legacy Miles Shop — `legacymileshop.com` (owner, 2026-12-30)**
- The owner's own shop domain shows this app, renamed: every wordmark, tab title, link preview and the tab icon say **Legacy Miles Shop** (`brandFor(host)` in `src/lib/shop/site.ts`, handed to the pages by the DTF layouts through `components/dtf/brand.tsx`). On bighomieai.com it is still DTF Studio.
- ONE code base, not a copy: the same Worker answers both domains (`wrangler.jsonc` `routes`), so every change to DTF Studio reaches the shop by itself.
- Not connected to Jarvis: on the shop's host `/` is the studio, `/login` is the shop's own sign-in (`/apps/dtf-studio/sign-in`, `ShopSignIn.tsx`), and every other hub page — Jarvis included — redirects to `/` (`shopRoute`, in `src/middleware.ts`). There is no link or back button to the hub anywhere in the shop.
- The harness stays: APIs are not touched, so the AI artist, drawing on the owner's PC, In Queue and the print station work the same.
- Sign-in on the shop's domain needs `https://legacymileshop.com/**` in Supabase › Authentication › URL Configuration › Redirect URLs; without it Google returns the customer to bighomieai.com.

**Customer studio — `/apps/dtf-studio` (public; sign-in to save, ask the AI, and buy)**
- Real-photo garments, Showroom layout (owner's pick, 2026-11-23): a full-bleed light studio stage with the garment photo large in the middle; a floating dark tool dock on the left (Product, Upload, Text, AI, Layers, Check — the selected layer's inspector opens in the same dock); undo/redo, Preview, Designs, Orders and an oversized Add to bag + price pill along the top; zoom in/out/whole-garment and hide-guides buttons on the right.
- Photos: tee (front/back), oversized tee front and hoodie (front/back) are openmerch-engine's MIT photos; crewneck, long sleeve, tank, tote, oversized back and three side/sleeve views were rendered on the owner's GPU with Flux 2 Klein by editing the real tee photo (`public/dtf/garments/`, credits in `CREDITS.md`). Each photo is calibrated (collar point + px per cm from the real garment length) in `src/lib/dtf/mockups.ts`.
- Colour: the fabric is recoloured in the browser from the photo's own shading — colour × shading^γ with γ rising on dark fabric so folds stay visible, a little sheen on dark cloth, fibre speckle on heathers (`src/components/dtf/mockup/photoRender.ts`).
- Print on the cloth: the artwork is multiplied by the fold shading and the knit detail and clipped to the cloth. Drag, corner-resize anchored to the opposite corner, rotate with snapping, drop-to-upload — directly on the photo.
- Filmstrip along the bottom (`data-standout="live-mockups"`): Front / Back / Left sleeve / Right sleeve tiles that switch the side being edited (a dot marks printed sides), then live mockups of the current design — redrawn a moment after every edit.
- Preview page: worn (front and back), folded, hanging, flat lay (tees), worn + hanging (hoodie), worn (crewneck, long sleeve, tank), carried (tote), plus the product shots of printed sides. Scenes are Flux renders of blank white garments with a cloth mask made from a second "recolour it chroma green" render of the same frame; the print is bent through a perspective quad and the fabric's folds. Download mockup saves a 2000 px PNG.
- Bag, saved designs, orders, AI proposal and production-board thumbnails all use the same photo renderer.
- Layers: images and text, duplicate, delete, lock, hide, reorder, numeric position in cm (across / down from collar), undo/redo with drags collapsed into one step, keyboard nudges.
- Text: nine committed OFL fonts, weight, tracking, line height, alignment, caps, italic, ink colour with a contrast warning.
- Placement zones per garment and side: full front, front chest, left/right chest, full back, upper back, sleeve (10 × 10 cm, centred on the outer sleeve), long sleeve, tote faces — boundary shown while editing, hidden in Preview.
- Centre guides and the magnet (2026-11-24): every placeholder carries a dotted cross through its middle. Artwork drags freely anywhere inside the box; within about 9 screen pixels of a centre line it is pulled onto it and the guide brightens, so dead centre is easy to hit and easy to refuse — hold Alt, or keep dragging. Nothing is forced onto a grid.
- Nothing leaves the placeholder (2026-11-24): every edit goes through `containInZone` in the reducer, so a drag, a keyboard nudge, a rotation, a resize, a typed number in the inspector and an applied AI proposal all stop at the boundary. Artwork bigger than the zone — or turned until its corners need more room — is scaled down to fit rather than cropped.
- AI designer (violet): sees garment, colour, layers, zones, readiness and up to four reference pictures; answers with proposals made of DesignOps, each with a rendered thumbnail; Apply changes the real layers as one undo step; original SVG graphics; palettes; built-in offline designer when no model is configured. 60 turns/day per customer.
- Print readiness (`src/lib/dtf/readiness.ts`): effective DPI at print size, transparency, solid-background detection, soft/semi-transparent edges, stroke-width (fine line) analysis, zone fit, safe/max printer width, file type by bytes, empty design. One-click background removal makes a processed copy; Restore original brings the upload back.
- Drafts autosave on the device (IndexedDB for files) and to the account when signed in; Your designs lists them; a bag with per-design size/colour/quantity; checkout through Stripe when keyed, otherwise an order the shop confirms payment for (says so plainly); order tracking with the eight stages.

**The AI tab — the Studio's left dock (sign-in to draw and save; Create folded in 2026-12-30)**
- There is no separate Create page any more (owner, 29 Dec 2026). `/apps/dtf-studio/create` and its `?mode= ?style= ?design= ?edit=` links redirect to `/apps/dtf-studio?tool=ai&…`, which opens the AI tab. UI `src/components/dtf/create/ArtistChat.tsx` inside `studio/StudioAi.tsx`.
- **One chat, no mode buttons (owner's pick "2 Polished", 2026-12-31).** Board: `docs/superpowers/specs/dtf-studio-create/design/styles-popup/`. AI Design, Portrait, Meme & Quote, Style and Edit layout are gone from the tab; old `?mode=` links still open. The AI panel is wider than the other tools on a laptop, and on a phone the chat takes the screen while the shirt shrinks.
- **Styles button → popup** (`create/StylesPopup.tsx`): every Explore style, with All / Favourites / Last used / Mine / each kind and its count, search, hearts, and a big look before **Use this style**. A pick answers the look question, rides along on the next idea, or redraws the design on screen.
- **Two quick questions, then it draws.** The artist pitches an idea, asks which look (four picture answers), then which words (No text + three). Tap or type; the last answer is the go-ahead. A look already picked, or words already given, is not asked again. Nothing left to ask → the "Like this?" card with **Draw it**. Later changes always go through that card. **New design** clears the chat for a fresh idea; the last one stays in My designs.
- **The design shows on the shirt at once** (`artPreview` in `useStudio.ts`, `placeArt` in `project.ts`) without being part of the order. **Keep this one** makes it a layer; **Try another**, **Change style** and **More tools** sit beside it. A kept design is replaced in place by the next one kept, never stacked. Add to bag waits until it is kept. A faded design on a different shirt colour offers **Draw it for this shirt**.
- The layout assistant's server (`/api/dtf/me/ai`, `src/lib/dtf/ai/`) still exists but no screen uses it since Edit layout was removed.
- **Real first, designed backdrops (owner, 29 Dec 2026).** People, animals and things are drawn PHOTOREAL unless a cartoon or drawn look is asked for (`wantsRealism` in `brief.ts`), and every design gets a designed backdrop from a bank of seven proven on Nano Banana 3 (90s airbrushed shield with chrome stars, torn-poster collage, painted wreath with ribbon, graffiti burst, tattoo flash, neon frame on brick, concert-poster sunburst — `BACKDROPS` in `craft.ts`), a different one per variation, never a plain circle. Proof set: `docs/superpowers/specs/dtf-studio-create/real-people/`.
- **Drawn whole, cut only where it is safe.** One draw, no automatic redraw. The outside of the design is one flat key colour; `alpha.ts` `keyFlood` cuts it from the edges inward plus enclosed pockets of pure key, and unmixes key colour from smoke and glow at the rim — it never reaches into a face, a white shirt or a highlight. A picture that cannot be cut out (it runs to its edges, or `floodLeak`) fades into the shirt instead of printing as a box. The uncut picture is kept with the version (`rawAssetId`), so **Restore background** undoes a cut; **Remove background** pressed on purpose cuts even a kept backdrop (`force`).
- **More tools** under a finished design: Save style to Explore (the LOOK is read into a reusable 14-trait style; "Fine-tune" opens it), Restore/Remove background, Recolour one ink, Trim, Two more versions, Fix text, placement + width in cm, Download PNG, the 300 DPI spec and contrast warnings. Versions with Undo/Redo/Back to the original show once there are two.
- Drawn on the owner's PC through `drawOnMyPc` (gflow Nano Banana → Flux 2 Klein). PC off → the confirmed brief goes to In Queue `app:dtf-studio`. A vision reader proof-reads the lettering after every draw.
- Failures show in the panel with a button (Try again, Open Explore, Sign in); every caught failure is logged (`dtf-create/*`, `dtf-studio-ai/*`).

**Explore styles — `/apps/dtf-studio/explore`**
- A flash wall of every style: the 126 shop styles + the person's own. Search (`/`), sort (featured, recent, popular, name), category chips plus Favourites, Last used and Mine, a Featured row.
- Open a style → a drawer with all 14 traits, print notes, the picture it was read from (shown, never copied), preview art; **Use this style** (opens the Studio's AI tab with it), **Edit in chat**, Duplicate (opens the copy; second copies are numbered), Favourite, rename (Enter or Save name) and delete with a confirm. Starters are read-only — duplicate to change one.
- Style mode reads a dropped picture into the 14 traits + inks, refines in chat ("grittier, drop the purple" changes only those traits, highlighted), **Preview it** draws three new subjects in the style, **Save to Explore**.

**My designs — `/apps/dtf-studio/designs`**
- Every drawn design, separate from styles: search, sort (recent / oldest / name), filters (favourites, AI design, portrait, meme), a Recent strip; each card opens in the Studio's AI tab, goes On a shirt, or More ▾ → Rename, Duplicate, Download PNG, Delete (confirm). The More menu closes on a pick, a click elsewhere or Escape.

**Production — `/apps/dtf-production` (owner only)**
- KPI row, a board by stage, and a full order record: mockups, flat previews, customer references, print jobs with a fresh pixel-level readiness pass, press position, payment, shipping, tracking number, production notes, history.
- Approve & make print file: the browser renders the artwork-only PNG at 300 DPI; the server refuses it unless the PNG's pHYs DPI and pixel size match the stated physical size and it fits the printer. Low-resolution sources must be acknowledged by the operator first.
- Print queue: send to station, take back, mark printed / failed, download PNGs, CSV job sheet, gang sheet (300 mm roll or A3/A3+, shelf packing, 90° turns, quantities, nothing scaled) exported at 300 DPI with pHYs.
- Print bridge pairing (token shown once, only its SHA-256 stored) and settings (safe width, gang gap/margin, shop name, pickup note).

**Print station — `tools/dtf-print-station/` (Windows, Node ≥ 22, no dependencies)**
- Polls the queue with its token, files each PNG under the export folder by order number with `job.json` and `PRODUCTION.txt`, watches the folder, serves a 127.0.0.1-only page with Open in ColorboxRIP / Show in folder / Mark printed / Report problem, survives the website being offline. Never starts a print; no ColorboxRIP API is assumed.

**Printer profile — `src/lib/dtf/printers.ts`**: Lancelot M1630 Pro, ColorboxRIP, Epson F1080/XP600, CMYK+W, 300 mm max, 290 mm safe. The export never converts to CMYK, generates white, sets ink limits, mirrors or underbases — ColorboxRIP and its profile own those.
- **The same chat bar as every other app.** The composer is the hub's one shared `ChatComposer` (`src/components/chat-shell/ChatComposer.tsx`): the box grows as you type and only then scrolls, Enter sends and Shift+Enter makes a new line, each reference picture shows as a thumbnail with its own remove cross, and everything this chat adds — the reference pictures and the line about what it will change — sits inside that one bar rather than replacing it. What the chat can reach, and the lane it runs in, are unchanged.

## Must keep working
- A faded design never goes blotchy: dark clothes on a dark shirt stay solid ink, and no hard or ragged rectangle reaches the shirt.
- Every one of the owner's 100 listed styles is in both this app and Styleprint (`print-styles.test.ts` pins the names).
- On legacymileshop.com: the name is Legacy Miles Shop everywhere, `/` opens the studio, `/login` is the shop's sign-in, and `/apps/jarvis` (or any hub page) lands back on the shop. bighomieai.com keeps DTF Studio unchanged.
- `wrangler.jsonc` `routes` lists bighomieai.com and www.bighomieai.com as well as the shop: a deploy removes any custom domain that is not listed.
- Every shirt, hoodie, sweatshirt, long sleeve and tank prints in ONE blue box per side, 28 × 45 cm, front and back (owner, 2026-12-30) — it never changes size. The canvas tote keeps its own 28 × 28 cm box, and the hoodie front is 28 × 35 cm, starting 1 cm below the collar by the neck and stopping 2 cm above the kangaroo pocket (which starts 38.2 cm below the collar). An old design saved on a chest spot opens on the big box.
- Keep this one keeps the AI tab's conversation: the layer editor opens over it, and pressing AI again brings the chat back with the drawing still there.
- Save style to Explore always saves: when the AI reader is busy, the style is written from the design's own plan (how it was made, never its subject or words).

- On legacymileshop.com a visitor's browser never goes looking for a PC helper just by opening a page, and on a phone the hint under the shirt stays clear of the zoom buttons.
- An empty design, or one wider than the printer, can't be added to the bag or ordered (server re-checks; it never trusts the browser's price or readiness).
- A customer only ever sees their own designs, uploads and orders; the customer order view never includes production notes or storage keys.
- Uploads are judged by their bytes (PNG/JPEG/WebP/SVG only); SVGs are sanitised; every file class (original, ai, processed, reference, mockup, production) keeps its own storage prefix.
- A print file is only stored with matching pHYs DPI and physical size; low-res enlargement needs the operator's tick.
- Station routes need the paired token; nothing a station does can start a print; Stripe webhook verifies the signature.
- Files over 4.5 MB move through signed storage URLs in production (uploads, print files, station downloads).
- The AI tab never draws before the person answers the last quick question, says yes, or presses **Draw it**, and never says "transparent" unless the cut is real alpha (corners clear).
- The cut never removes pixels inside the subject (faces, white shirts, highlights); a backdrop that can't be cut safely fades into the shirt, never a hard box, and Restore background always brings the drawn picture back.
- Keep this one lands the art in the Studio as a normal layer, so readiness, bag, checkout and the print file all work on it unchanged.
- Save style to Explore saves the LOOK as a style, never the picture as a subject.
- A design that is only previewed can never reach the bag; keeping a second version replaces the first, it does not stack.
- See-through edges look the same on the shirt photo as in the print file: no grey haze on dark shirts (`pressPrint`).
- The Styles popup closes on Escape, keeps the keyboard inside, and gives focus back to the Styles button.
- Old `/apps/dtf-studio/create` links still land in the AI tab with their mode, style or design.
- A style is never saved as a copy of the uploaded picture: the picture is kept only as "read from", and the drawer is told never to draw it as a subject.
- Every design keeps its original version; Undo/Redo/Back to the original survive a reload.
- The Studio AI tab, Explore and My designs fit a 390 px phone with no sideways scroll.

## Setup the owner must do once

1. Paste `supabase/migrations/20261123000000_dtf_studio.sql` into the Supabase SQL editor (tables, RLS, order sequence, private `dtf-assets` bucket).
2. Optional: `STRIPE_SECRET_KEY` + `STRIPE_WEBHOOK_SECRET` (webhook → `/api/dtf/webhook/stripe`, event `checkout.session.completed`) to take cards; `RESEND_API_KEY` + `DTF_EMAIL_FROM` to send order emails; `NEXT_PUBLIC_SITE_URL` for links in emails.
3. Pair the print station from DTF Production › Print bridge and run `tools/dtf-print-station/start-station.cmd` on the printer PC.

## Requested, not built yet

- Pictures for the shared styles: each shows a close match from the gallery, or its inks, until its own is drawn on the owner's PC.

- Better lettering: Flux 2 Klein misspells words (the spelling check catches it). Signing Google Flow back in (`node tools/jarvis-flow/flow.mjs signin`) lets Nano Banana draw the text instead.

- More lifestyle scenes per garment (a woman wearing the tee was dropped: its mask kept catching skin and denim).
- A 3D spin view was removed in the Showroom rebuild; bring back only as a real-photo 360 if asked.

<!-- code:start -->
## From the code

_Rewritten by `npm run apps:records` from the source — do not edit by hand. `npm run check:records` fails when it is out of date._

### Where it lives

- Page `/apps/dtf-production` — owner's sign-in
- Page `/apps/dtf-studio` — public
- Page `/apps/dtf-studio/create` — public
- Page `/apps/dtf-studio/designs` — public
- Page `/apps/dtf-studio/explore` — public
- Page `/apps/dtf-studio/sign-in` — public
- `src/app/api/dtf/`
- `src/components/dtf/`
- `src/lib/dtf/`

### Sign-in & who can use it

- Google sign-in — one tap + button (src/lib/auth/google.ts) — `src/components/dtf/ShopSignIn.tsx`
- Needs a signed-in user (requireUser / auth.getUser) — `src/app/api/dtf/me/account/route.ts`, `src/app/api/dtf/me/ai/route.ts`, `src/app/api/dtf/me/assets/route.ts` +11 more
- Owner-only check (requireOwner / isOwner) — `src/app/api/dtf/admin/jobs/route.ts`, `src/app/api/dtf/admin/orders/[id]/route.ts`, `src/app/api/dtf/admin/orders/route.ts` +4 more

### Server routes

| Methods | Route | Who can call it |
|---|---|---|
| POST | `/api/dtf/admin/jobs` | owner's sign-in |
| GET | `/api/dtf/admin/orders` | owner's sign-in |
| GET PATCH | `/api/dtf/admin/orders/[id]` | owner's sign-in |
| GET POST | `/api/dtf/admin/print-file` | owner's sign-in |
| GET PUT | `/api/dtf/admin/settings` | owner's sign-in |
| GET POST DELETE | `/api/dtf/admin/station` | owner's sign-in |
| GET | `/api/dtf/assets/[id]` | public |
| GET | `/api/dtf/capabilities` | public |
| DELETE | `/api/dtf/me/account` | public |
| POST | `/api/dtf/me/ai` | public |
| GET POST | `/api/dtf/me/assets` | public |
| POST | `/api/dtf/me/checkout` | public |
| POST | `/api/dtf/me/create/chat` | public |
| POST | `/api/dtf/me/create/check` | public |
| GET POST | `/api/dtf/me/create/designs` | public |
| POST | `/api/dtf/me/create/style` | public |
| GET POST | `/api/dtf/me/create/styles` | public |
| GET | `/api/dtf/me/orders` | public |
| GET | `/api/dtf/me/orders/[id]` | public |
| GET POST | `/api/dtf/me/projects` | public |
| GET DELETE | `/api/dtf/me/projects/[id]` | public |
| GET | `/api/dtf/station/file` | per-account key (no session) |
| GET | `/api/dtf/station/jobs` | per-account key (no session) |
| POST | `/api/dtf/station/status` | per-account key (no session) |
| POST | `/api/dtf/webhook/stripe` | per-account key (no session) |

### Data & database rules

- Table `dtf_assets` (public.dtf_assets) · RLS on — used in `src/lib/dtf/server/store.ts`
  - policy public.dtf_assets · dtf_assets_own_read — for select to authenticated using (user_id = auth.uid())
- Table `dtf_orders` (public.dtf_orders) · RLS on — used in `src/lib/dtf/server/store.ts`
  - policy public.dtf_orders · dtf_orders_own_read — for select to authenticated using (user_id = auth.uid())
- Table `dtf_projects` (public.dtf_projects) · RLS on — used in `src/lib/dtf/server/store.ts`
  - policy public.dtf_projects · dtf_projects_own — for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid())
- Table `dtf_settings` (public.dtf_settings) · RLS on — used in `src/lib/dtf/server/store.ts`
- Database function `dtf_next_order_seq` — `src/lib/dtf/server/store.ts`
- Saved data `dtf-studio:bag:v1` — `src/lib/dtf/client.ts`
- Saved data `dtf-studio:draft:v1` — `src/lib/dtf/client.ts`
- Server docs (server_docs via readDoc/writeDoc) — `src/lib/dtf/server/create.ts`

### Keys & outside services

- `AI_MODEL` — `src/app/api/dtf/me/ai/route.ts`
- `DTF_CHECK_MODEL` — `src/lib/dtf/server/create.ts`
- `DTF_CREATE_MODEL` — `src/lib/dtf/server/create.ts`
- `DTF_EMAIL_FROM` — `src/lib/dtf/server/mail.ts`
- `EMAIL_FROM` — `src/lib/dtf/server/mail.ts`
- `HUB_OWNER_EMAILS` — `src/lib/dtf/server/access.ts`
- `NEXT_PUBLIC_SITE_URL` — `src/lib/dtf/server/mail.ts`
- `NEXT_PUBLIC_SUPABASE_URL` — `src/lib/dtf/server/store.ts`
- `OPENROUTER_SITE_URL` — `src/lib/dtf/server/mail.ts`
- `RESEND_API_KEY` — `src/lib/dtf/server/mail.ts`
- `STRIPE_SECRET_KEY` — `src/lib/dtf/server/orders.ts`
- `STRIPE_WEBHOOK_SECRET` — `src/lib/dtf/server/orders.ts`
- `SUPABASE_SERVICE_ROLE_KEY` — `src/lib/dtf/server/store.ts`
- AI calls through `src/lib/ai/provider.ts` — `src/app/api/dtf/capabilities/route.ts`, `src/app/api/dtf/me/ai/route.ts`, `src/lib/dtf/server/create.ts`

### Tests

- `src/lib/dtf/ai/offline.test.ts`
- `src/lib/dtf/ai/schema.test.ts`
- `src/lib/dtf/ai/svg.test.ts`
- `src/lib/dtf/create/covers.test.ts`
- `src/lib/dtf/create/create.test.ts`
- `src/lib/dtf/create/interview.test.ts`
- `src/lib/dtf/engine.test.ts`
- `src/lib/dtf/server/jobs.test.ts`
- `src/lib/dtf/station-lib.test.ts`
<!-- code:end -->
