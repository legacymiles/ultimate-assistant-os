# Image Studio

Route: `/apps/image-studio` · Category: Image · Live

Record reviewed: 2026-12-17 — every chat on the page moved onto the hub's one shared composer.

> **This file is the truth about this app.** Read it before changing the app and update it in the
> same commit. Everything above the "From the code" block is written by hand and kept; that block
> is rewritten from the code by `npm run apps:records`, and `npm run check:records` (part of
> `npm run verify`) fails when it is stale. Edit prompt: `npm run change-it -- image-studio "what to change"`.

## What it does

A studio of specialist image agents, each an expert in one look. Nostalgia turns you into a photo from any decade — 70s Polaroid, 90s disposable, VHS still. Glamour shoots sultry, magazine-grade editorial portraits. Family Portrait arranges everyone you upload into the photo you'd frame. Cartoon → Real brings any cartoon or anime character to life as a real person. GTA Life drops you into your most unhinged moments: wrestling bears, yacht chaos, headlining a stadium. Write a prompt, add reference photos and tag each one as a Person to keep or a Style to borrow; the agent rewrites your idea into a detailed prompt you can edit, then generates up to four variations. Everything lands in a gallery you can filter by agent, download, or refine into the next round.

**Inspire** (`/apps/image-studio/inspire`) lives inside Image Studio: a public AI image inspiration library and prompt-building studio. Anyone can browse; any signed-in account gets a private library. The agents above stay owner-only. The loop is: discover an image → read its prompt as Prompt DNA → keep the ingredients that make it work → build something new.

**Styleprint** (`/apps/image-studio/styleprint`) is Image Studio's third application, added 2026-12-15, and is **separate from Inspire in every way that matters** — its own navigation, workspace, routes, tables, bucket and stylesheet. It shares accounts, the AI provider and the free-first drawing ladder, and nothing else. Where Inspire is about the PROMPT behind one picture, Styleprint is about the STYLE behind a look: a reference image becomes a fourteen-characteristic spec that works on any subject, which you can refine in words, prove, publish, mix and remix. Nothing of Inspire's was changed to add it.

## Features

### Inspire

- **Explore — "Immersive lab"** (picked from three coded mockups, 2026-11-24). The whole first screen is a **Prompt Scan** stage (the standout, WebGL, `PromptScan.tsx` + pure `src/lib/image-studio/inspire/scan.ts`, trail engine reused from `src/lib/viral-studio/trail.ts`): a featured picture drawn entirely out of its own prompt words, each glyph lit in the colour under it; the pointer paints a trail that scans the real picture through with a thin RGB-split edge; with no pointer (phones, idle) it scans itself on a wandering path. The headline sits over it; the picture's ingredients float as chips pinned to the parts they describe (`pins` in `seed.ts`, placed through the cover crop, kept clear of the headline and info) — select some and "Build with N". Five wide featured images rotate (dots, arrows, pause while pointing). The gallery rises over the hero as a rounded sheet: search, category pills, art-style, subject and newest/oldest filters, masonry of 48 starter images drawn locally with Flux 2 Klein from the exact prompts shown, plus everything members publish. Hovering a card scans the picture away to the prompt beneath it (one WebGL context, hovered card only). Each card carries a DNA ribbon. Reduced motion shows a still pre-baked scan; no WebGL shows a CSS version. No likes, followers, comments or counts — by design.
- **Prompt DNA** — every image's original prompt shown untouched but lit up where its ingredients are, and the same ingredients as chips grouped into 10 kinds (Subject, Art Style, Lighting, Camera/Lens, Composition, Environment, Texture, Colour, Mood, Visual Effects), each glowing in its kind's hue. Hover a chip for what it contributes; click chips or lit words to select; copy, save to your chip library, or "Build with these". Copy prompt, Save prompt, Remix this prompt (opens the Builder with the ingredients loaded and the original kept as history). AI extraction (Sonnet) with a built-in offline extractor as fallback and for the starter set.
- **Image detail** — full-size view, creator, model, save into one or more collections, download, "How it was made" for generated images, and Style Discovery: related images by overall DNA or by one facet (style, lighting, composition, texture, colour, mood).
- **Chat** — "Glass conversation" (picked from three coded mockups, 2026-12-02; was **Reverse Prompt**, and `?view=reverse` still opens it). Upload, drag-drop or paste up to 4 images and then talk to the vision model about them: the picture sticky on the left, the conversation in a blurred glass column on the right, a hairline iris rule down the model's side of the thread. **Nothing runs on upload** (owner's rule, 2026-12-04, built from the "Bar from the start" mockup of three): the chat bar is on screen from the first second, a picture waits in it as "ready to send" (and on the stage as "not sent yet") until you send it with your own words, so the first prompt is a request rather than a guess. Four one-tap requests make that one click — the first is "Write the prompt behind it" until a prompt exists, then "Make it darker". Every turn is the `chat` action, which answers the question AND carries the prompt forward in one call, and fills the "what the model saw" breakdown on the turn that writes the first prompt — so "135mm, and make it colder" lands as a sentence and a new version, with no Refine button. Each version arrives as a card inside the answer that wrote it; the newest is marked `live` and carries Magic UI's border beam (`src/components/magicui/border-beam.tsx`, `data-component="@magicui/border-beam"`), with Copy, Edit, Open in Prompt Builder, Save image + prompt + chips, Ingredients (Prompt DNA) and What the model saw. Four starter questions, a composer that takes more reference images mid-conversation (paperclip, drop or paste), Enter to send and Shift+Enter for a new line. It never dead-ends: a model that refuses or answers unreadably leaves the measured draft (shape, brightness, colour) and says so plainly. With no AI key it says what it can measure and names the key to add.
- **Prompt Builder** — pick a deliverable (T-shirt, Hoodie, Poster, Logo, Social, Album, Character, Product, Digital Artwork, Custom); each adds its own hidden technical layer (aspect, print-safe layout, isolation, typography rules) at generate time. Chip library of 16 drawers (~190 described chips) with universal search, custom chips, saved/favourite chips, suggestions; drag-and-drop ordering; import and combine saved prompts; style references with a purpose each (style, character, clothing, composition, colour, environment) kept in a Style Reference Library; live prompt preview with chips as glowing inline blocks (the standout), manual editing, Enhance (keeps the creative direction), Translate an idea into chips, Recommendations; generate 1–4 images free on the PC (WanGP Flux 2 Klein) or the paid image model (needed for references). Every result keeps its full prompt, chips, references, settings and history.
- **My Library** — private workspace: Images (saved from Explore, uploaded, generated), Prompts (with previous versions), Chips (favourites, custom), References; search, filters, sort, collection filter, move between collections, publish/unpublish/edit/delete own images. Saving someone else's image keeps their attribution and prompt untouched.
- **Collections** — named folders (T-shirt Ideas, Logo Inspiration…) holding images, prompts, chips and references; rename, delete (items stay in the library), move items between them.
- **Publishing** — upload with title, description, original prompt, model, art style, category, subject; chips suggested from the prompt and editable before sharing; Private or Public. A published prompt is locked exactly as shared; AI rewrites are stored separately (`enhancedPrompt`).
- **Accounts, plan, moderation** — browsing is public; saving, uploading, publishing and AI need sign-in (hub Google login). Free plan with 40 AI actions a day (owner unlimited); monetization wired but off (`plan.ts` `MONETIZATION_ENABLED = false`). Owner-only Moderation tab: every member-published image with Unpublish and Delete. Terms and Privacy linked in the footer.

### Styleprint

- **Visual DNA extraction** — upload up to four references of one look and a vision model reads fourteen characteristics out of them: lighting, contrast, colour, camera, lens, composition, texture, motion, technique, background, flaws, mood, subject treatment and the signature detail. `cleanSpec()` (`src/lib/image-studio/styleprint/spec.ts`) runs over every answer before it is stored: unknown fields are dropped, text is capped, and `scrubSubject()` removes anything that named the picture's subject — wardrobe, a particular place, a named person, a particular prop — and says which phrases it took out. Three anti-copy rules are present in every spec's negatives and cannot be edited away, so a style describes a look and never the photograph it was read from. With no AI key it measures what the pixels alone can say (shape, exposure, contrast, palette), fills those four fields, and says so instead of pretending.
- **Style Director** — one instruction in your own words ("colder, and keep the grain") changes only the fields it touches. The answer carries a field-by-field diff: changed rows are marked and show what they used to say. `applyEdit()` never overwrites — every edit mints a new version and keeps the old one, on a draft and on a saved style alike, capped at 30.
- **Proof on three subjects** — three fixed, deliberately unrelated subjects (a night street, someone getting into a car, a close portrait). If the look holds on all three it is a style rather than a copy of one picture. Changing the look clears the proofs, because three pictures of a style that no longer exists are worse than none.
- **Approve before save** — a draft lives in its own table (`styleprint_drafts`), is never listed, published or reachable by another account, and is deleted the moment it is approved. The gate is the schema, not a flag, so no query can leak an unapproved style by forgetting a filter.
- **Explore** — published styles on shelves: Featured, Trending now (uses per day since publication, not total uses, so a style published this morning can lead), Most used, Recently added (never repeating Featured), Staff picks, New creators. Search matches a style's whole spec, not just its name; category and origin filters; five sorts. Pure and tested (`src/lib/image-studio/styleprint/explore.ts`).
- **Free by default, and it cannot drift back** (2026-12-16) — the owner's rule is free models unless they say otherwise, and Styleprint broke it twice over. The text brain fell through to `anthropic/claude-sonnet-5`, so every Style Director turn, mix fuse and picture-agent reply was billed (calls carrying a picture were already safe: `provider.ts` pins a free reader in front of those). And the image picker offered a paid lane the moment an `OPENROUTER_API_KEY` existed, treating a key as permission. Now: the brain is the hub's free reader (`server/ai.ts` `MODEL()`), the picture chat's own dropdown is free-first with the price on every option (`brains.ts`, pure and tested — an unrecognised pick falls back to free, never through to a server default), and a paid image model stays listed but **off** until `ALLOW_PAID_IMAGES=1`, the hub's own existing switch that Styleprint simply never asked.
- **Style Mixer** — two to five styles on a bench with influence sliders that always total 100% (move one and the rest rebalance proportionally, nothing can be driven below 5%). `planMix()` decides who owns each characteristic BEFORE any model is called: the four that cannot be averaged — lighting, composition, technique, signature — go whole to the strongest parent and the loss is recorded, the rest blend strongest-first. The AI then fuses the prose; the **provenance table is written from the plan, never asked of the model**, so it is always true. Works with no key at all (`draftMix`). A mix never modifies its parents — asserted in the tests by snapshot.
- **Pick any style into either slot** (2026-12-16) — every bench slot is a labelled control showing that style's own picture; pressing it opens a dialog holding **every** style you can reach, as picture cards, searchable and filtered by category (`StylePicker.tsx`). The new style takes the old slot's influence exactly, so the balance you set survives the swap, and the fuse below clears because it was a fuse of different styles. It replaced a capped list of twelve name-only pills — you cannot choose a look by reading its name.
- **The fuse draws, in the ONE chat** (2026-12-16, moved 2026-12-17) — a fused mix had fourteen paragraphs of prose and nothing to look at, so it got a subject box and a Draw button. That turned out to be a second place to type a prompt (the owner: *"there should only be 1 place to enter a prompt. no questionarre."*), and a poorer one — no attachments, no model picker, no thread. The Mixer now has a single **Draw it with this mix** button that opens the same chat every style draws in, addressed `#generate/draft:<id>`; `GenerateView` takes a `StyleDraft` as well as a saved Styleprint and sends `draftId` instead of `styleprintId`. Still filed as a real Generation in History with its prompt, still drawn free, parents still untouched.
- **Remix, duplicate, versions** — both copy a style into your library, start private, record the parent, and seed the history with where it came from. Any version can be rolled back. The original is only ever read.
- **Generation workspace — one chat, not a form** (2026-12-17; the owner: *"the page is like i am filling out a quesiionare form instead of a prompt"*). It was a pinned 530px style card over a column of eight labelled fields (subject textarea, model radios, shape, how many, negative, reference, button) with the results in a second column. It is now the style as a 44px chip that scrolls away, one thread holding what you said and the pictures themselves, and one composer — the shared `src/components/chat-shell/ChatComposer.tsx` — whose box grows as you type, takes pictures by button, drop or paste, and carries every control as a chip in its own dock row. Sending draws; attaching a photo runs the agent over it first; "Write it for me" fills the box so the subject can be edited before anything is spent. Underneath, your prompt + the style's spec + optionally a reference + the model you picked. `render.ts` is the ONLY place a spec meets a model, and it speaks two dialects (prose for diffusion, labelled blocks for instruction-following multimodal), always subject-first so a long spec cannot crowd out what you asked for. **Only controls the chosen model honours are shown**: no negative-prompt box on a model that ignores one (its "never" list is written into the prompt instead), no reference slot on a model that cannot take one, and the reason is said in a line. A model that cannot run stays visible and says why. "See exactly what gets sent" shows the assembled blocks before you spend anything.
- **The attached photo actually reaches the drawer** (2026-12-17) — the owner attached a picture of himself, asked for "a man walking with a monkey", and got a stranger with no monkey. Three separate faults, all in our code and none in Flux. (1) The picture only ever went to a VISION model, which turned it into words; `drawOne` never received it, so Flux drew from text alone and a likeness was impossible. (2) Whatever that reader wrote **replaced** what the owner typed, so his own words — the monkey — could vanish entirely; the reader now runs only when he typed nothing, and his words are the subject otherwise. (3) `models.ts` declared `references: false` for the free lane and the route refused the photo outright with "Flux 2 Klein can't take a reference image". That was never measured: `tools/wangp-image` resolves up to three references to files for Flux and reports `refs: true`. Measured 17 Dec 2026 — same prompt, same seed, a different picture with a reference than without; and end to end in the page, a man with monkeys in Direct Flash Night. The `hasReference` line in `render.ts` ("keep the subject's identity") had existed all along and had never once been switched on, because the client never sent the field.
- **Bionic is in the brain menu** (2026-12-17) — the owner asked twice for his two local models and they were filtered out twice: once by `brains.ts`, which only admitted `claude-api` and `other`, and once by `<ModelPicker cloudOnly>`. Both filters were justified by "the route runs on the server and cannot reach 127.0.0.1" — true of the route, false of the browser, which is the same thing that makes the free local draw work. A local pick is now answered in the tab through the PC bridge (`askLocal`) and is never sent to the route; `brainToSend` returns the free default if one ever reaches it, so no `local:` string can be billed anywhere. They also showed as "Costs money", because cost was read from an OpenRouter `:free` suffix that a GGUF on your own card does not carry.
- **One universal model dropdown** (2026-12-17; the owner: *"it should be 1 universal llm dropdown menu on every chat … this one is missing llms that i have added"*). Styleprint kept its own copied list of four brains, so every model added to `src/lib/new-jarvis/chatModels.ts` — the list the Jarvis chat, the 24/7 Queue and the harness read — was invisible here. `brains.ts` now DERIVES its list from that one file (cloud routes only, since the route that uses the pick runs on the server), and the control is the hub's own `<ModelPicker>`, so it also gets the live OpenRouter search and the paste-an-id box. Adding a model in one place now adds it everywhere.
- **The picture chat** (2026-12-16, folded into the composer 2026-12-17) — the agent that decides WHAT to make is a real conversation: a thread you can scroll, **pictures you can attach** (up to three, shown before they are sent, each removable), and a brain dropdown. An attached picture is read for what is IN it — your dog, your street — and that becomes the subject; it is never read as a style reference, because the style is already chosen, and the panel says so. Attaching cannot cost more than not attaching: `provider.ts` pins a free reader in front of any call carrying an image.
- **The style you picked stays on screen** (2026-12-16) — the generation workspace opens with that style's own wall card pinned beside the prompt box, at card size, with "Pick a different style" and "Mix it with another" on it. By the time you are writing a subject you have scrolled a long way from the wall you chose it on, and a 48px swatch at the bottom of the other column was not an answer.
- **My Styleprints** — six real shelves (Created by me, Private, Published, Remixed, Mixed styles, Favorites), unfinished drafts above them, and an empty state per shelf that names the feature and carries the button that starts it.
- **It can actually draw now** (2026-12-17; the owner: *"i cant even generate a image on style print so its end to end workflow still needs improved"*). It never could, on the live site, and not because of a flaky key. Styleprint's free lane is Flux 2 Klein in WanGP on 127.0.0.1:3391 on the owner's PC; bighomieai.com is a Cloudflare Worker, so `localUp()` was probing the worker's own loopback and answering no to every request since the hub left Vercel. With the paid lane off by the owner's own rule, `pickModel` returned null and the route answered 503 every single time. The server cannot reach that PC — the hub's design is that the PC asks and the hub never pushes — but the owner's BROWSER is on it, and `tools/wangp-image` already sends the CORS and private-network headers for exactly this. So a local render is two calls: `planDraw` asks the route what to draw (only it can turn a style into a prompt), the tab draws it on the card (`localDraw.ts`), and `generate` is called again with the bytes to validate, store and file. Nothing is charged and nothing is trusted for coming from the tab — `ingestPreview` decodes and re-encodes it like any other picture. Measured end to end on 17 Dec 2026: plan → preflight → draw → stored, about two minutes.
- **Generation history** — every run with its prompt, style, style VERSION, model, lane and settings, grouped by day; "Run it again" posts the same body back, so it really is the same run.
- **Creators, follow, reports** — a creator page shows only published work and a follower count; following is public, what you made privately is not. Anyone signed in can report a published style; the owner's queue keeps it up or takes it down. Taking down hides it from everyone but its creator and never deletes their work.
- **Honest about what it is** — a Styleprint is a style PROFILE, not a trained LoRA: the label says so on Explore and on every style's page, there is no adapter to download, and the specs are stored so trained adapters can be added later without any style changing. The provider banner says in plain words what can draw right now (free on the PC, paid, or nothing) before anyone presses a button.
- **Starter set** — **forty** real styles in code (`seed.ts`), covering all six categories, each with nine or more filled characteristics. Read-only: the store merges them into reads and refuses writes. Every one of them carries **three real generated pictures** (120 in all, `public/styleprint/`, listed in the generated `gallery.ts`): drawn free on the owner's own card by WanGP (Flux 2 Klein), each one put through the style's own `render()` and the real `flux2-klein` model object by `tools/styleprint-gallery/render.ts`, so they are exactly what the app produces rather than art bought in. A style whose pictures have not been drawn still falls back to a CSS swatch and says it is a swatch; `explore.test.ts` asserts every listed example really exists in `public/`, so the app can never claim a picture it cannot show.
- **"Graded gallery" — the room has colour** (2026-12-16, the owner's pick of three coded directions) — there is no black on any screen. The field is one plum-to-navy grade; Aceternity's Aurora Background (MIT, `Aurora.tsx`, mounted once in the shell) drifts four ribbons behind every page, each taking its hue from `--room`, so the open style still colours the room; and each section carries its own full-bleed band, cycling amber → teal → violet → rose, alternating strong and quiet and walking toward the next hue down its own length so a 6,600px wall is not one flat tint. Measured, because the rule it answers is measured (`house-standard` 2c): across three runs, 9–12 of 12 background points carry chroma ≥ 0.02 at 1440 and 8–9 of 12 at 390, chroma spread 0.038–0.069, hue span 186–243°. The old look ticked "glass needs something behind it" with three lights at 0.08–0.17 alpha and still read as flat black — that gap is what got the rule rewritten with numbers in it. `--ink-2`/`--ink-3` were raised to 0.72/0.62 in the same change: a lighter ground means white ink reads less, and 0.54 had fallen to 3.86:1 on the brightest point (now 6.20:1 and 5.06:1 on that same pixel).
- **The gallery look** — the room is lit rather than flat: three slow drifting lights over the near-black field, hue-driven by `--room`, which is measured off the open style's own dominant colour (`room.ts`, pure and tested) so a cold style cools the whole page. Cards are their picture, with the name and use count over the art and the style's own colour in the hover glow. A style page opens as a **band** — the picture full width, the name across it, every action spelled out in a bar beneath.
- **The reveal** — the gallery opens on one real example with its grade pulled out in-shader, which a pointer paints back in a trail that closes behind you (`StyleTrail.tsx`, the `webgl-trail-reveal` technique over the shared ring buffer in `src/lib/viral-studio/trail.ts`). `pushPath` fills in the gap between two animation frames, so a slow machine gets a trail rather than a blob following the cursor. With no WebGL or reduced motion it is the same comparison with a draggable handle (`CompareSlider.tsx`), the flattened side matched in CSS to what the shader does.
- **Talk to the picture agent** — the generation workspace opens on a chat: say what you want a picture of and the agent writes the subject, suggests two alternatives, and never touches the style (`PictureAgent.tsx`, `/api/image-studio/styleprint/brief`, `brief()` in `server/ai.ts`). It is deliberately NOT the Style Director: the Director edits a look, this one only decides what is in the picture. It is handed the style's name, category and description and never its fourteen fields, so it cannot write the grain into the subject. With no AI key, or when a model answers with nothing readable, it says so and your own words go through as the subject.
- **Compare two styles** — a slider between two real pictures, used in two places: as the reveal's fallback, and on the Mixer bench, where it puts the two styles you are blending against each other before you fuse them.

### Agents

- **Specialist image agents with reference photos** — Five agents (Nostalgia, Glamour, Family Portrait, Cartoon -> Real, GTA Life) defined in one registry. Prompt + Person/Style reference photos are rewritten by Sonnet 5 with the agent's brief, then gen…
- **24/7 agents that carry on where the last machine left off** — Work that needs a MACHINE -- Flux on Pinokio, a Blender render, an Unreal build -- could only be asked for while the PC was awake. From a phone, or with Pinokio unreachable, it was a dead end.
- **Draw pictures free on the owner's own card instead of paying a model** — Every image the hub made went to a paid model. WanGP is already installed under Pinokio with Flux 2 Klein 4B on disk, so the picture is now drawn on the RTX 3050 first — no key, no account, no spend,…
- **Fix reference uploads that silently did nothing** — Photos whose MIME type the OS left blank were filtered out before decoding, and images dragged from a web page carry a URL rather than a file, so both cases added nothing and showed no message. Files…
- **The same chat bar as every other app.** The composer is the hub's one shared `ChatComposer` (`src/components/chat-shell/ChatComposer.tsx`): the box grows as you type and only then scrolls, Enter sends and Shift+Enter makes a new line, a picture you attach shows as a thumbnail with its own remove cross, and everything this chat adds — the brain picker and the "ready to send" chips — sits inside that one bar rather than replacing it. What the chat can reach, and the lane it runs in, are unchanged.

## Must keep working

_The flows a user would notice breaking. Sign-in, data rules, routes and keys are listed from the code below by themselves._

- **No native module in a server route.** The live site is a Cloudflare Worker, which cannot load one: a single `import sharp` anywhere in a route's imports kills the whole route before it runs (ten Image Studio routes answered 500 that way). All server-side picture work goes through `src/lib/images/server/pixels.ts`: Cloudflare's Images binding (`IMAGES` in `wrangler.jsonc`) on the Worker and in `next dev`, sharp only on a plain Node host, loaded so no bundler can follow it.
- Every stored picture is still a still webp, at most 2048 px plus a 480 px thumbnail, turned the right way up with its metadata (GPS, camera serial) gone, and a file that is not a picture is refused with a plain sentence.
- The Images binding's free allowance is 5,000 transformations a month (a saved picture uses three, a no-key colour reading one). When it runs out the screen says so instead of blaming the file.
- Inspire Explore loads for a signed-out visitor and shows the starter set even if the database tables are missing.
- `/apps/image-studio` and `/api/image-studio/{rewrite,generate}` stay owner-only; only `/apps/image-studio/inspire` and `/api/image-studio/inspire/*` are public (`INSPIRE_PUBLIC` in `src/lib/hubAccess.ts`).
- A private image's file is never served to anyone but its owner (and the studio owner).
- A published prompt can't be edited; Remix and Enhance never overwrite the original.
- Remix and Chat → "Open in Prompt Builder" land in the Builder with the chips loaded; the Builder draft survives a reload.
- `?view=reverse` still opens the Chat screen (`src/lib/image-studio/inspire/views.ts` `VIEW_ALIASES`) — saved prompts and bookmarks point at it. The STORED names stay `reverse` too: a prompt's `origin` and an image's `source`.
- Chat never calls the AI when a picture is added — only when the person sends. Every Chat turn is the `chat` action on `/api/image-studio/inspire/ai`; the `reverse` action is still served for other callers. Neither ever throws at the screen.
- Sending with no picture says so in plain English instead of letting the route answer "Add an image to analyse".
- Starter images: regenerate with `node scripts/inspire-seed.mjs` (needs WanGP running); prompts live in `src/lib/image-studio/inspire/seed.ts`.
- The Explore hero scans on a laptop (pointer) and on a phone (auto-sweep), never mounts more than one WebGL context per gallery card, and falls back to a still picture-of-words when WebGL is off or motion is reduced.

### Styleprint

- **Every picture the starter set claims exists.** `explore.test.ts` checks each example's file is really in `public/styleprint/`; a style whose pictures were never drawn shows a swatch and says so. The app must never show a picture it cannot serve, and must never present a swatch as a photograph.
- **The reveal degrades to the slider, not to nothing.** No WebGL, a shader that will not compile, a picture that will not load, or `prefers-reduced-motion` all end at `CompareSlider`, and its flattened side matches the shader's `flat_()` so both tell the same truth.
- **No screen of this app is black or colourless**, and the numbers in the Features entry above are how that is checked rather than judged. A loading or reserved slot is tinted too — the reserved featured slot shipped as a black rectangle at the top of the page for an hour, which is the exact failure the rule names.
- **The feature rail and the featured slot are in the FIRST paint.** The rail carries the page's real sourced component and the featured slot carries its `data-standout`, so a page that has not fetched anything yet is still a designed page — and the 640px jump when the featured style arrived is gone with it.
- **No sideways scroll at 390px.** A fixed full-viewport layer measures against the layout viewport, which on a phone is a few pixels wider than the content box; `.sp-root` clips it with `overflow-x: clip` rather than `hidden`, which would kill the sticky rail and topbar.
- **Nothing in Styleprint spends money unless the person chose it.** The text brain is free; the picture chat's dropdown defaults to free and prices every paid option on the control itself; `brainToSend` maps any unrecognised pick back to free; a paid image model is off until `ALLOW_PAID_IMAGES=1` even with a key present. `brains.test.ts` and `styleprint.test.ts` hold all four. A default that quietly becomes paid is a regression, not a tuning.
- **There is one model list, and Styleprint does not keep a copy.** `brains.ts` derives from `src/lib/new-jarvis/chatModels.ts`; `brains.test.ts` asserts every cloud brain in that file is offered here. A second hand-maintained list is the regression — it is what made the owner's added models invisible for weeks.
- **There is exactly ONE box in this app you can type a picture prompt into**, and it is the chat bar on the generate screen. Measured, not assumed: the generate screen reports a single `textarea` and the Mixer reports none. Adding a second subject field anywhere — the Mixer, a style page, a quick-draw shortcut — is the regression, however convenient it looks; route it to `#generate/<id>` or `#generate/draft:<id>` instead. (Style creation's own fields — name, description, what to notice in a reference, and the Style Director's instruction — are not picture prompts and are not covered by this.)
- **The attach button says what it is.** It was a 32px circle holding a bare grey `+`, and the owner's report was "i cant even see the button for uploading images in the chat". A picture is the main thing you bring to an image chat: the control is 224×40 and reads "Add a photo to work from", becoming "1 picture" once one is on. Send carries the word "Draw it". An icon alone is not a control here — that is the Obvious Features Law, and this broke it.
- **There is one composer, and Styleprint does not keep a copy.** The generate screen mounts `src/components/chat-shell/ChatComposer.tsx`. Before it, eight pages had each hand-rolled their own auto-grow textarea and attach button, which is why no two chats looked alike; `PictureAgent.tsx` was Styleprint's and was deleted. A new chat here writes no textarea of its own.
- **The browser draws when the server cannot.** The free lane only ever exists on the machine the person is sitting at, so `localReady` + `planDraw` + a posted `image` is the path that makes the live site work at all. Removing it puts the app back to answering 503 for every request from bighomieai.com. The route must keep validating those bytes through `ingestPreview` and must never charge for them.
- **A swapped mixer slot keeps its influence and clears the fuse.** Showing a fuse of styles that are no longer on the bench is the one lie this screen must not tell.
- **The picture agent never edits a style.** It is given the style's name, category and description only, returns a subject, and has no path to the spec. The Style Director remains the only thing that changes a look.
- **Inspire is untouched by Styleprint.** Styleprint reads and writes `styleprint_*` tables and the `styleprint-images` bucket only; it mounts no Inspire component and no Inspire route. The one thing it imports from Inspire is `parseJsonLoose` / `salvageString` (`src/lib/image-studio/inspire/server/ai.ts`), on purpose: two copies of that parser would drift apart the first time the next malformed-JSON model is fixed.
- A reference picture is **never** served to anyone but the account that uploaded it, and publishing a style publishes its spec, never its reference.
- Image bytes are never served by key alone: the caller must name the style, draft or generation the picture belongs to, and that container must both hold the key and be one they may see (`/api/image-studio/styleprint/file`). An address grants nothing on its own.
- An unapproved draft is never visible to another account, and approving deletes it.
- A remix or a mix never modifies the style it came from — `styleprint.test.ts` asserts it by snapshot.
- Every spec keeps the three anti-copy negatives, and no code path can store a spec containing a subject (the scrub is inside `cleanSpec`, not in the prompt).
- Influence percentages always total 100, and the provenance shown is derived from the plan rather than from the model's own account of its blend.
- The Mixer, the spec editor, version history, remixing and the library all work with no AI key and with WanGP off; what needs a model says which key to add.
- `/api/image-studio/styleprint/moderation` is owner-only in middleware AND by `requireOwner()` in the route. Every other Styleprint route is listed in `STYLEPRINT_PUBLIC` so a signed-in member reaches it, and resolves the caller itself. A new route that is not on that list is silently owner-only — `/brief` shipped that way for an hour and only the generated record caught it, so check this record's route table after adding one.
- The Styleprint stylesheet is scoped to `.sp-root`: no `*` reset and no `body` rule escapes into the other 49 apps.

## Requested, not built yet

- **Styleprint: trained LoRA adapters.** The specs are deliberately stored so that a real trained adapter can be attached to a Styleprint later — a downloadable model file, trained from the reference set — without any existing style changing. Until that exists the UI says plainly that a Styleprint is a profile and not a LoRA.
- **Styleprint: a style camera** (shoot a reference with your phone) and **Styleprint codes you can paste anywhere** — both proposed and deliberately left out of the first build at the owner's choice, 2026-12-15.

<!-- code:start -->
## From the code

_Rewritten by `npm run apps:records` from the source — do not edit by hand. `npm run check:records` fails when it is out of date._

### Where it lives

- Page `/apps/image-studio` — owner's sign-in
- Page `/apps/image-studio/inspire` — public
- Page `/apps/image-studio/styleprint` — public
- `src/app/api/image-studio/`
- `src/components/image-studio/`
- `src/lib/image-studio/`

### Sign-in & who can use it

- Needs a signed-in user (requireUser / auth.getUser) — `src/app/api/image-studio/inspire/collections/route.ts`, `src/app/api/image-studio/inspire/images/[id]/route.ts`, `src/app/api/image-studio/inspire/images/route.ts` +12 more
- Owner-only check (requireOwner / isOwner) — `src/app/api/image-studio/inspire/admin/route.ts`, `src/app/api/image-studio/styleprint/moderation/route.ts`, `src/lib/image-studio/inspire/server/access.ts` +1 more

### Server routes

| Methods | Route | Who can call it |
|---|---|---|
| POST | `/api/image-studio/generate` | owner's sign-in |
| GET POST | `/api/image-studio/inspire/admin` | public |
| POST | `/api/image-studio/inspire/ai` | public |
| POST PATCH DELETE | `/api/image-studio/inspire/collections` | public |
| GET | `/api/image-studio/inspire/file/[id]` | public |
| POST | `/api/image-studio/inspire/generate` | public |
| GET POST | `/api/image-studio/inspire/images` | public |
| GET PATCH DELETE | `/api/image-studio/inspire/images/[id]` | public |
| GET POST PATCH DELETE | `/api/image-studio/inspire/library` | public |
| GET | `/api/image-studio/inspire/me` | public |
| POST | `/api/image-studio/rewrite` | owner's sign-in |
| POST | `/api/image-studio/styleprint/analyse` | public |
| POST | `/api/image-studio/styleprint/brief` | public |
| GET | `/api/image-studio/styleprint/creator` | public |
| POST | `/api/image-studio/styleprint/direct` | public |
| GET POST PATCH DELETE | `/api/image-studio/styleprint/drafts` | public |
| GET | `/api/image-studio/styleprint/explore` | public |
| POST | `/api/image-studio/styleprint/favorite` | public |
| GET | `/api/image-studio/styleprint/file` | public |
| POST | `/api/image-studio/styleprint/follow` | public |
| POST | `/api/image-studio/styleprint/generate` | public |
| GET | `/api/image-studio/styleprint/history` | public |
| GET | `/api/image-studio/styleprint/me` | public |
| POST | `/api/image-studio/styleprint/mix` | public |
| GET POST | `/api/image-studio/styleprint/moderation` | owner's sign-in |
| POST | `/api/image-studio/styleprint/report` | public |
| GET POST PATCH DELETE | `/api/image-studio/styleprint/styleprints` | public |

### Data & database rules

- Table `inspire_collections` (public.inspire_collections) · RLS on — used in `src/lib/image-studio/inspire/server/store.ts`
  - policy public.inspire_collections · inspire_collections_own — for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid())
- Table `inspire_images` (public.inspire_images) · RLS on — used in `src/lib/image-studio/inspire/server/store.ts`
  - policy public.inspire_images · inspire_images_own_write — for all to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid())
  - policy public.inspire_images · inspire_images_read — for select to anon, authenticated using (visibility = 'public' or owner_id = auth.uid())
- Table `inspire_library` (public.inspire_library) · RLS on — used in `src/lib/image-studio/inspire/server/store.ts`
  - policy public.inspire_library · inspire_library_own — for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid())
- Table `inspire_usage` (public.inspire_usage) · RLS on — used in `src/lib/image-studio/inspire/server/store.ts`
  - policy public.inspire_usage · inspire_usage_own_read — for select to authenticated using (user_id = auth.uid())
- Table `styleprint_drafts` (public.styleprint_drafts) · RLS on — used in `src/lib/image-studio/styleprint/server/store.ts`
  - policy public.styleprint_drafts · styleprint_drafts_own — for all to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid())
- Table `styleprint_favorites` (public.styleprint_favorites) · RLS on — used in `src/lib/image-studio/styleprint/server/store.ts`
  - policy public.styleprint_favorites · styleprint_favorites_own — for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid())
- Table `styleprint_follows` (public.styleprint_follows) · RLS on — used in `src/lib/image-studio/styleprint/server/store.ts`
  - policy public.styleprint_follows · styleprint_follows_own — for all to authenticated using (follower_id = auth.uid()) with check (follower_id = auth.uid())
  - policy public.styleprint_follows · styleprint_follows_read — for select to anon, authenticated using (true)
- Table `styleprint_generations` (public.styleprint_generations) · RLS on — used in `src/lib/image-studio/styleprint/server/store.ts`
  - policy public.styleprint_generations · styleprint_generations_own — for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid())
- Table `styleprint_refs` (public.styleprint_refs) · RLS on — used in `src/lib/image-studio/styleprint/server/store.ts`
  - policy public.styleprint_refs · styleprint_refs_own — for all to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid())
- Table `styleprint_reports` (public.styleprint_reports) · RLS on — used in `src/lib/image-studio/styleprint/server/store.ts`
  - policy public.styleprint_reports · styleprint_reports_own — for all to authenticated using (reporter_id = auth.uid()) with check (reporter_id = auth.uid())
- Table `styleprint_usage` (public.styleprint_usage) · RLS on — used in `src/lib/image-studio/styleprint/server/store.ts`
  - policy public.styleprint_usage · styleprint_usage_own_read — for select to authenticated using (user_id = auth.uid())
- Table `styleprints` (public.styleprints) · RLS on — used in `src/lib/image-studio/styleprint/server/store.ts`
  - policy public.styleprints · styleprints_own_write — for all to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid())
  - policy public.styleprints · styleprints_read — for select to anon, authenticated using ((visibility = 'public' and removed = false) or owner_id = auth.uid())
- Database function `inspire_add_usage` — `src/lib/image-studio/inspire/server/store.ts`
- Database function `styleprint_add_usage` — `src/lib/image-studio/styleprint/server/store.ts`
- Database function `styleprint_count_favorite` — `src/lib/image-studio/styleprint/server/store.ts`
- Database function `styleprint_count_use` — `src/lib/image-studio/styleprint/server/store.ts`
- Saved data `inspire:builder:v1` — `src/components/image-studio/inspire/store.tsx`

### Keys & outside services

- `HUB_OWNER_EMAILS` — `src/lib/image-studio/inspire/server/access.ts`, `src/lib/image-studio/styleprint/server/access.ts`
- `IMAGE_STUDIO_INSPIRE_IMAGE_MODEL` — `src/app/api/image-studio/inspire/generate/route.ts`
- `IMAGE_STUDIO_INSPIRE_MODEL` — `src/lib/image-studio/inspire/server/ai.ts`
- `IMAGE_STUDIO_REWRITE_MODEL` — `src/app/api/image-studio/rewrite/route.ts`, `src/lib/image-studio/inspire/server/ai.ts`
- `IMAGE_STUDIO_STYLEPRINT_MODEL` — `src/lib/image-studio/styleprint/server/ai.ts`
- `NEXT_PUBLIC_SUPABASE_URL` — `src/lib/image-studio/inspire/server/store.ts`, `src/lib/image-studio/styleprint/server/store.ts`
- `SUPABASE_SERVICE_ROLE_KEY` — `src/lib/image-studio/inspire/server/store.ts`, `src/lib/image-studio/styleprint/server/store.ts`
- AI calls through `src/lib/ai/provider.ts` — `src/app/api/image-studio/generate/route.ts`, `src/app/api/image-studio/inspire/generate/route.ts`, `src/app/api/image-studio/inspire/me/route.ts` +6 more

### Tests

- `src/lib/image-studio/files.test.ts`
- `src/lib/image-studio/image-studio.test.ts`
- `src/lib/image-studio/inspire/ai.test.ts`
- `src/lib/image-studio/inspire/inspire.test.ts`
- `src/lib/image-studio/inspire/scan.test.ts`
- `src/lib/image-studio/styleprint/brains.test.ts`
- `src/lib/image-studio/styleprint/explore.test.ts`
- `src/lib/image-studio/styleprint/room.test.ts`
- `src/lib/image-studio/styleprint/styleprint.test.ts`
<!-- code:end -->
