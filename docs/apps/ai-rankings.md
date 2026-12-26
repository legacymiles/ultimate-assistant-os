# AI Rankings

Route: **`/apps/ai-rankings`** · Category: AI · **public**: visitors browse, only the owner edits.

Record reviewed: 2026-12-25

A category-first leaderboard of AI models. A visitor picks a category (text-to-speech, realtime
voice, image-to-video…) and sees two lists for it: **Top ranked** and **Just dropped**. One-tap
filters cover open source, runs locally, free, and released within 7, 30 or 90 days. The category
and filters are kept in the URL (`?c=tts&open=1&r=30`), so every view is a link you can share.

Spec: [`docs/superpowers/specs/ai-rankings-public-leaderboard.md`](../superpowers/specs/ai-rankings-public-leaderboard.md)

## How the score works

**Every category is judged on its own dimensions**, each carrying its own weight, and the score out
of 100 is their weighted blend. Text-to-speech is judged on its public arena score, naturalness,
emotion, clarity, pronunciation accuracy, speed, cost and age; text-to-video on motion, prompt
adherence, consistency, native audio, clip length and cost; LLMs on arena Elo, reasoning, coding,
cost per million tokens, throughput and context. All fourteen sets live in
[`src/lib/ai-rankings/dimensions.ts`](../../src/lib/ai-rankings/dimensions.ts), weighted out of 100
(a test enforces that), and each one names its own leaderboard — "Arena Elo" for LLMs, "SWE-bench"
for coding agents.

A dimension's 0–100 comes from the first of four places that has an answer:

1. a **measurement** in that dimension's own unit — `$4.50/M tokens`, `120 ms to first audio`,
   `3.2% word error` — mapped onto 0–100 by a scale that says which value scores 100 and which
   scores 0. Prices, latencies and context windows use a log scale, because $0.01 → $0.10 an image
   is the same size of step as $0.10 → $1.00;
2. the owner's **1–10** for that dimension, ×10;
3. the **public score** — an arena Elo or a benchmark percent, with its source, label and date. Elo
   is measured from the category leader: the leader scores 100, and every 4 Elo behind costs one
   point. A percent is used as it is;
4. a **derivation** from the record itself — age from the release date (full marks today, nothing
   left after 18 months), openness from the weights and whether it runs on your GPU, and a rough
   cost from free/freemium/paid until a real price is typed in.

A dimension with none of the four is left **empty**, never guessed, and the weights renormalise over
what is known — so a thinly measured model is scored on what is known rather than punished for the
gaps. Each row carries a `known/of` mark saying how much of its category's weight that was.

**A derived value counts for half its weight** (`DERIVED_WEIGHT` in `dimensions.ts`). A cost of 30
because a model is "paid" is a guess standing in for a price nobody has looked up, and at full
weight that guess decided a category outright: GLM-5.3 took first place in LLMs over Gemini 4 Argon
— the actual arena leader — by 89 to 80, mostly on the strength of the word "free". Halved, the two
sit at 89.6 and 87.9: being free still counts, it just no longer outvotes a measurement. The
discount is on influence only — `coverage` still counts the dimension as known, because it is — and
it ends the moment the guess becomes a real number, typed in or read by the daily refresh.

**A derivation alone is never a score.** New, open and free is not evidence of being good at
anything, so a model with no benchmark, rating or measurement stays **unranked** no matter how many
derived cells it fills. One real number is enough to rank it.

Ranks are always computed over the whole board, so filters don't renumber anything: an
open model that is #5 overall still shows #5 with "Open source" on. Use **one score source per
category** (the seed test enforces this).

Because of that, a filtered **Top ranked** list has holes in it, and the holes are filled in: each
model the filter removed is shown in its own place as a muted row with its rank, its score and the
reason it is out ("closed", "paid", "cloud only", "older"). A run of more than three is named three
deep and then counted ("+ 2 more above"), and nothing is shown past the last matching row — below
it there is no hole, just the rest of the board. With **Open source** on, the list also opens with
where the best open model stands: *"Best open source: Fibo 2.0 at #5 of 8 · 31 points behind GPT
Image 2.6"*. All of it is pure and tested: `topRowsWithGaps`, `hiddenReason` and `openStanding` in
`leaderboard.ts`.

**Every column sorts the list.** "Which is best overall" is rarely the question a reader arrives
with — they want the cheapest that is still good, or the fastest, or the one that sounds most
human. Clicking a column head sorts by that dimension and the rows keep their true overall ranks,
so the new answer never costs you the old one; the sort is in the URL (`?c=tts&s=cost`) like
everything else, and below the column layout the same sort is a select. A `Best for cost: …` line
names the leaders the overall order hides. The holes above are only filled in while the list is in
rank order: sorted by cost, a missing #2 is not a hole.


**Must keep working**
- The header search reaches OpenRouter on **every** view, not just the ranked board. On
  Charts especially: that is where comparing happens.
- Searching for a model you already own answers "already on your board". It must never
  come back empty — an empty answer reads as a broken connection.
- A model Artificial Analysis has not measured is never given an invented intelligence
  or speed, and is never dropped without a word. It goes in the amber panel under the
  chart with its real price.


**Must keep working**
- Adding a model from OpenRouter looks it up on Artificial Analysis by slug and fills in
  its real intelligence and speed. A model with published scores must get a dot.
- The amber panel never claims AA has not benchmarked something. It says only that the
  lookup came back with nothing published.

## Staying current

`.github/workflows/ai-rankings-sweep.yml` calls `POST /api/ai-rankings/sweep` once a day (13:17
UTC). The run has three halves, and every feed behind them is published on the page itself —
`SOURCES` in [`src/lib/ai-rankings/sources.ts`](../../src/lib/ai-rankings/sources.ts) is rendered by
`SourcePanel` on the overview, with what each source covers, how often it is read and a link to
check it by hand. The categories no feed covers are named there too, because quiet-because-nothing-
shipped and quiet-because-nothing-is-watching look identical from outside.

**New releases**, from two feeds:
1. **Hugging Face trending** for each category's pipeline tags — original releases from the last 45
   days that clear the category's likes bar, minus quantised copies, other people's fine-tunes, and
   anything already on the board, in the inbox, or dismissed before;
2. **the Artificial Analysis boards** — any arena entry that is not on the board yet. This is what
   makes a hosted model findable at all: Veo, Kling, Seedance, GPT and Gemini have no HF repo to
   trend, so before this the daily check was blind to half the field. The entries are already in
   hand from the score refresh, so it costs no extra call. An arena entry says a model exists and
   nothing about where its weights are, so an approved one starts **hosted and paid** with no
   Hugging Face id, and its release date is honestly blank rather than dated to the day it was
   found — which would otherwise hand it a full recency score it had not earned.

A model both feeds find in one run is suggested once. Nothing goes public until the owner approves
it; the owner can also press **Check now** in the inbox.

**Measurements.** The same run re-reads the numbers the new dimensions are made of — price,
throughput and context window — from Artificial Analysis's free LLM data endpoint
(`src/lib/ai-rankings/metrics.ts`), for the language categories. Prices move far more often than
arena scores do, and a dimension nobody re-reads is exactly the kind of stale number that makes a
board quietly wrong. Each measurement records where it came from in `metricsFrom`, and the refresh
only ever rewrites its own: a number the owner typed in the sheet is marked `owner` and is never
overwritten. No price is taken from the media boards — a per-image price and a per-second video
price are not the same number, and a wrong price is worse than no price because it sorts the board.

**Scores.** The same run refreshes the **scores** already on the board from Artificial Analysis's free API
(`src/lib/ai-rankings/scores.ts`). Six of its free boards are the exact sources the seed used, one
per category — speech, text-to-image, image editing, text-to-video (audio), image-to-video (audio)
and music with vocals — so a refresh writes the same label back and the one-source-per-category
rule holds. LLMs (LMArena) and 3D (3D Arena) are not AA boards and are left alone, and so is
realtime-voice: its Big Bench Audio percent is a Pro-tier evaluation the free endpoints do not
carry.

A score is only rewritten when exactly **one** AA entry claims the model, matched on name and
maker with case and punctuation ignored. AA's product prefixes and resolution suffixes are seen
through ("Dreamina Seedance 2.5 1080p" is the board's "Seedance 2.5"), but two candidates
("Kling 2.1 Master" and "Kling 2.1 Pro" for a board entry of "Kling 2.1"), a next version
("Veo 4.1" for "Veo 4"), a different lab with the same model name, or a score the owner sourced
elsewhere all mean the model keeps the number it has. Only the scores that moved get a new
`asOf`. Each board is re-read at most once every 20 hours, so a run costs 6 of the free tier's
100 daily calls.

## Cost vs intelligence — the live half

The header carries a two-way switch: **Ranked board** (everything above — curated, scored by
hand and by benchmark, stored) and **Cost vs intelligence** (`?v=graph`). They answer different
questions and neither replaces the other:

| | the board | the graph |
|---|---|---|
| asks | which of these is good, and why do I think so | what exists right now, what does it cost, how smart is it |
| covers | 14 categories, every kind of model | language models only |
| source | the owner, plus a daily sweep | OpenRouter, read live |
| stored | yes, in `server_docs` | **nothing** |

**It stores nothing on purpose.** OpenRouter's list changed ~40 times last month; any copy kept
here would be wrong by an amount nobody could see. So the graph is read through
`GET /api/ai-rankings/llm-graph` on every open, cached half an hour at the CDN, with a
**Refresh from OpenRouter** button and the read time printed on the page. No API key — the
model list is public, which is why this feature is free and automatic rather than another row
in Connections.

**What is plotted: what one TASK costs, not what a million tokens costs.** The owner's words
were *"i guess im wanting more of a average cost per task"*, and the two numbers do not rank the
same way — a model that is cheap to read and dear to write looks cheap per million and is not.
A task is `(in × priceIn + out × priceOut) / 1e6` — plain arithmetic on the real published
prices, never a measured benchmark run — and its size is **named on screen so it can be argued
with**: a question (2k in, 500 out), a long document (60k, 2k) or an agent task (200k, 25k, the
default). The switch is in the URL as `?task=`. Which model is cheapest genuinely flips between
them, which is the point of making the size a control instead of a constant. The axis is
logarithmic — an agent task runs $0.003 to $3.25, a factor of a thousand — and anything under a
cent is written in cents (`0.005¢`), because the first build printed `$5.0e-5` on the question
axis and nobody reads an axis in scientific notation.

**One lit curve per maker, after the owner rejected the single line.** Their words:
*"i dont like how its all on one line"*, beside a chart of Pass@1 against spend with a curve per
model. Each maker's line traces **the best score they sell as the price rises** — their
best-so-far, not their models in price order. Price order drew spaghetti: a maker's models are
not ordered by how smart they are (Anthropic's run 37, 7, 55, 59, 44, 65, 50), so the lines
zig-zagged across each other and nothing could be read. A model that cost more than a cheaper
one by the same maker and **scored no better sits below the line as a hollow dot** — the money
that bought nothing is more visible this way, not less.

**Five makers carry an ink, and only five.** `MAKER_INKS` was run through the dataviz validator
against this app's own `#0a0b0f` field: ten candidate hues failed the dark-mode lightness band,
six failed CVD separation, and these five pass every check with one WARN (`#c026d3` against
`#6366f1`, ΔE 6.5 deuteranopia) that the validator allows only when a second channel carries
identity — it does, every curve is labelled with its maker's name at its end. Eighteen makers
have more than one scored model, and eighteen colours is a crayon box, so everyone else is drawn
in one neutral grey, still visible and still clickable. **Free models are emerald `#10b981`
whoever makes them** — that ink is reserved and never handed to a maker.

**The ink follows the maker, never their rank.** The chip row above the chart lists the five in
colour and the six biggest of the grey crowd; pressing a grey one pins it into colour
(`?pin=`). The first build handed the inks out in rank order, so pinning DeepSeek turned
Anthropic amber and Google blue while their lines had not moved a pixel. Now each maker asks for
a slot derived from its own name and only a collision moves anyone, so pinning a sixth maker
recolours at most one other.

**Free gets its own lane.** `log(0)` has no position on a price axis, and both usual fudges
lie — plot a free model at the cheapest paid price and it looks like it costs that. So free
models sit in a lane left of the axis behind a drawn break, and the axis proper starts at the
cheapest price anyone charges. With **Free only** on there is no paid model left, so the lane
takes the whole chart and the price ruler is not drawn at all.

**The y-axis is a choice, named.** Twelve metrics, each with its source and its coverage printed
beside it: Artificial Analysis' intelligence, engineering and seven subject indices, and Design
Arena Elo for one-shot and agentic work. They are never blended — a model can top the exam board
and lose every design pairing. Whichever is chosen, **most of OpenRouter has no number for it**
(126 of 449 have an intelligence index), and those models are named in a shelf under the graph
rather than plotted at a guess: the honest place for a model nobody has benchmarked is nowhere,
not the bottom.

**The four tiles count what the graph draws**, not what the filters allow. They used to count
everything past the filters, which includes the models with no score for the chosen metric — the
ones the chart cannot place and does not draw. So "Free to use 11" sat above a lane holding six
dots and "Just dropped 36" above twenty rings. Both numbers were true of something, but not of
the picture under them. Each tile now counts the plotted ones and says how many more it is not
showing, in words: *"5 more cost nothing but have no intelligence score, so they are named below
instead."* On a metric no free model has been scored on, the tile reads 0 and says so rather
than showing a number with nothing to point at.

**Clicking a dot** opens the full sheet, and the owner's ask decides its order — the date
OpenRouter listed the model is the first block, before price and before scores, with the caveat
that it is the listing date and not the maker's announcement. Then both raw prices and the
blend, every published score, the per-category arena placings, context, modalities, reasoning,
moderation and the Hugging Face repo.

| | |
|---|---|
| Page | the `Cost vs intelligence` tab in `Leaderboard.tsx` → `LlmGraph.tsx` |
| The chart | `src/components/ai-rankings/LlmCurves.tsx` (SVG; arrow keys step dot to dot, Enter opens one) |
| The glass card's pattern | `src/components/ui/animated-grid-pattern.tsx` (`@magicui/animated-grid-pattern`, installed from the registry; its squares are switched off under reduced motion, the ruled grid stays) |
| The sheet | `src/components/ai-rankings/LlmModelFacts.tsx` |
| Money, dates, the two reserved inks | `src/components/ai-rankings/format.ts` |
| OpenRouter → points | `src/lib/llm-graph/normalize.ts` (pure, tested) |
| What the y-axis can be | `src/lib/llm-graph/metrics.ts` |
| Task sizes, cost per task, maker curves, the inks | `src/lib/llm-graph/families.ts` (pure, tested) |
| Scales, ticks, frontier, free lane | `src/lib/llm-graph/plot.ts` (pure, tested; takes the x accessor so it measures whatever the chart draws) |
| Filters, sorting, best value | `src/lib/llm-graph/filters.ts` (pure, tested) |
| Tests | `src/lib/llm-graph/llmGraph.test.ts` + `families.test.ts` — 80 of them |
| Route | `GET /api/ai-rankings/llm-graph` (public; `?fresh=1` skips the cache) |

**Must keep working**

- Free models are their own colour and their own lane. That is the whole reason the view exists.
- A dot click shows the date OpenRouter listed the model.
- No model is ever plotted at a guessed score. Unmeasured means off the graph and named below it.
- The page never 500s when OpenRouter is down: the route answers 200 with `stale` set and the
  page says so in plain words.
- Non-LLMs stay off. Image, music and video models are listed by OpenRouter with token prices of
  0 and would otherwise appear as free models with no score — `isLanguageModel` keeps them out.
- The two views never overwrite each other's URL state.
- **Every dot opens its sheet, grey or not.** Colour recedes the crowd; it must never shrink a
  hit target or drop a click handler. All 81 keep a 22 px target.
- The 30-day ring stays visible on the grey dots. The Feature Rail promises "anything listed in
  30 days" is on this chart, and keeping the ring only on the coloured makers would quietly
  break that for most of the field.
- **A maker's colour never changes because the ranking moved.** Pinning, filtering or a new
  model arriving must not repaint the makers that were already on screen (`assignInks`, tested).
- **The x-axis measures one task, and every number on the page measures the same one.** The
  headline sentence, the table's `Per task` column and the tooltip all take the cost accessor;
  the first build left `bestValue` on price per million and it named a model that was not the
  leftmost near the top.
- The chart legend describes what is actually drawn. It advertised a dashed frontier line for
  one build after the ladder was made solid, and "hollow means open weights" for one build after
  hollow started meaning "cost more, scored no better". **One shape, one meaning.**
- The task switch's sizes print their token counts beside their names. They are assumptions, and
  an assumption that does not show its working is a fabrication.
- **A tile's number matches what is on the chart beneath it.** Count the plotted models, not
  everything past the filters, and name the unscored remainder in the note. A number that
  disagrees with the picture it labels is worse than no number.

## AI News — every model the weekly round-up talked about (2026-12-24)

**📺 AI News** in the rail (`?view=news`) reads the [AI Search](https://www.youtube.com/@theAIsearch)
channel, which publishes a round-up most weeks and lists every model it covers in the video
description. The feed shows each video and each of those links, says what each one is, and says
plainly whether it is on the board and why.

**It is read from YouTube's own RSS feed** — `https://www.youtube.com/feeds/videos.xml?channel_id=…`
— because `<media:description>` carries the FULL description, links and all. No API key, no quota,
no OAuth; the Data API would cost all three to return the same text.

A description has a fixed shape and all of it is parsed in `src/lib/ai-rankings/channel.ts` (pure,
tested against a real description): intro prose with the sponsor link, a chapter block
(`09:35 Gemini Helium`), a link block (`Gemini Helium https://…`), hashtags, then the channel's own
socials and affiliate gear. The link block is found **by position** — everything after the last
chapter line — which is what keeps the sponsor link out without having to name sponsors; the
channel's own hosts (`amzn.to`, `ko-fi`, `substack`, `nvda.ws`, its X and newsletter) are blocked by
host. Chapter and link are paired on normalised containment either way round, so chapter
"Kling 4.5" finds link "Kling 4.5 Preview", and each row carries its timestamp as a link straight to
that moment in the video. `splitNames` turns "Mistral 5 Nano and Flash" into two names, carrying the
stem onto the short half.

**Language models are added on their own; nothing else ever is.** The gate is one field of the live
OpenRouter catalogue: `architecture.output_modalities`. A model whose outputs are text and nothing
else writes words; one that lists audio, image or video among them does not — however its name
reads. That distinction is not available from a keyword list, and the week this shipped proved it:
**Lyria 4** and **Gemini Helium** were announced in the same video by the same company with the same
shape of version number, and the only thing separating them is that Lyria's outputs are
`["text","audio"]`. Confirmed is therefore exactly two things (`isConfirmedLlm` in `channelAdd.ts`):

1. the OpenRouter catalogue lists it and every output modality is `text`;
2. its link is a Hugging Face repo whose `pipeline_tag` writes text
   (`text-generation`, `text2text-generation`, `image-text-to-text`).

A name is never evidence. A model with no stated modality fails the gate — unknown is not a yes.
Every row prints the reason it was or was not added ("On OpenRouter as `google/lyria-4`, but it
outputs text + audio — not a language model, so it was left for you"), so the rule can be checked
rather than trusted.

**Undo really undoes.** Clearing the decision alone would leave the model sitting on the board,
where the row reads "Already on your board" and offers nothing — the owner pressed Undo and the
thing they undid stayed. So **Undo on an add takes the model back off the board** (unless they have
since scored it by hand: `metricsFrom` holding `owner` means their work outranks this feed), and it
leaves behind an `open` decision rather than no decision, so **the nightly run never puts it back**.
Once the owner has touched a link, that link is theirs.

**Each row's state answers the owner's one question** — is this on my rankings? — in a word:
*Added automatically* (green), *Added by you*, *Already on your board*, *Left off*, or *Your call*
(amber) with **Add to rankings** and **Leave it** beside it, and **Undo** after either. A decision
is stored per link in its own server doc (`ai-rankings-channel`), so it survives a re-read and the
same link is never offered twice.

**Auto-update** is the fourth half of the existing daily sweep (`checkChannel`): the channel posts
weekly, the sweep runs daily, so a new round-up is read and its language models are on the board
within a day with nobody pressing anything. The owner can also press **Check for a new video**.
Added models arrive **measured** — price per 1M (3:1 blended, the board's own cost unit) and context
window straight from the catalogue, each marked `OpenRouter` in `metricsFrom` so the daily refresh
may keep them current and a number typed by hand is never overwritten.

**Must keep working**

- An image, video, music, 3D or research release is NEVER added without the owner pressing Add.
  The modality gate is the only thing standing between the LLM board and a video model with a
  chat-model name.
- A model with no OpenRouter entry is never auto-added, even when everything about its name says
  LLM — there is no price to add it with and no evidence it writes text.
- The sponsor link and the affiliate gear stay off the feed.
- A link the owner left off stays off after the feed is re-read.
- `releasedAt` stays blank when the catalogue has no date: dating a model to the day it was found
  would hand it a full recency score it had not earned.
- Undo takes the model back off the board, and the daily run never re-adds a link the owner has
  decided about — an automatic add that is undone and quietly restored the next night is the worst
  version of this feature.
- The video's one-line blurb is the description's first line with the sponsor plug and its
  affiliate address cut off (`headlineOf`): an advert under the video title is not news.
- Every failure here leaves a trace as well as a message: the browser calls `reportCaught`
  (`ai-rankings/news-*`), the routes call `reportServer`, and the empty state offers **Try again**.
- **The hero is drawn in every state** — reading, failed and loaded. It is what the page is and
  needs no data to say so, so the title, the blurb and Check for a new video are on screen in
  under a second while the feed is still being matched against OpenRouter; only the five numbers
  and the video cards wait. The design check caught the cost of the old behaviour: with one grey
  sentence on screen the page had no `data-standout` at all.

- **The search box finds models that are not on the board.** Typing a name no board model
  carries must still show OpenRouter's matches with an Add button, and typing one that is on the
  board must still filter the board. Searching "qwen3.5" and getting "nothing matches" is the
  exact failure this fixed.
- **AI News and Charts stay the same size as Ranked board.** They are destinations the owner
  asked for; demoting either back into the category rail is how they were lost the first time.
- **Opening AI News checks the channel by itself.** No button press, at most once an hour.

## Add a model from OpenRouter (2026-12-24)

**+ Add model** in the header opens a search over the whole OpenRouter catalogue (~490 models),
fetched once and filtered in the browser so every keystroke is instant. Filters: All, Language
(text in, text out), Free, Open weights, Not on my board. A clicked model lands on the board with
its real price, context window, open-weights flag, vision/tools support and any Design Arena Elo
OpenRouter publishes — filed under whichever category the picker names, LLMs by default. Rows
already on the board say "On your board" instead of offering to add them twice.

The text-only rule does **not** apply here. Search shows every model OpenRouter serves, image and
video ones included, because this is the owner clicking; the rule only ever governs what is added
*without being asked*. The old paste-a-link add is still there beside it, as **From a link**, for
anything OpenRouter does not serve.

## Four destinations, and a search box that reaches OpenRouter (2026-12-25)

The owner opened the app the day after the AI News tab shipped and could not find it: *"i dont
see the page for the youtube channel? i am not connected to openrouter because i tried searching
for qwen3.5 and it doesnt show up."* Both features were live and working. Both were invisible.

**What was wrong.** ⚡ Charts and 📺 AI News were 10px chips sitting third and fourth in a
sideways-scrolling strip of fourteen category filters — the same size, weight and colour as
"Image editing". A whole page the owner asked for had been filed as a filter. And the search box
at the top of the page — the only search on screen — searched *the board only*, so typing
"qwen3.5" returned "Nothing matches these filters" while OpenRouter was serving ten of them. The
490-model catalogue was behind **+ Add model**, which the owner never found.

**What it is now.**

- **Four destinations, all the same size, all named in words**: Ranked board · ⚡ Charts ·
  📺 AI News (with a WEEKLY pill) · Cost vs intelligence. The category rail is categories again.
- **The search box reaches both.** Type two characters and anything OpenRouter serves that is not
  on the board appears under the header as "Not on your board yet — N on OpenRouter", each row
  with its live price per million, its context window, the category it would land in, and one
  44px **Add to rankings** button. Catalogue fetched once on the first keystroke, filtered in the
  browser after that. The full panel with filters is still one click away.
- **Which shelf a clicked model lands on is read from its output modalities**
  (`categoryForOrModel`), never from its name — the same evidence rule as the auto-add gate.
- **AI News checks by itself.** Opening the tab runs the channel check without a button press, at
  most once an hour per browser (`ai-rankings:news:auto-check`). The check is idempotent, so it
  can never add anything twice. This matters because the daily sweep is a no-op: see below.

### The daily sweep has never actually run

`.github/workflows/ai-rankings-sweep.yml` has gone green every day and done nothing. Its first
line is `if [ -z "$TOKEN" ]; then echo "AI_RANKINGS_SWEEP_TOKEN is not set; skipping."; exit 0`,
and the 2026-12-24 run log says exactly that. The repo variable `PERSONAS_SITE_URL` is correctly
`https://bighomieai.com`; it is the **secret** that is missing. Until it is set in both places —
`gh secret set AI_RANKINGS_SWEEP_TOKEN` and the same value as a Cloudflare Worker secret — the
only thing that refreshes the live board is opening the app. A green check is not a working job.

## Searching OpenRouter from anywhere, and comparing a model nobody measured (2026-12-25)

The owner, still unable to do the thing the previous change was supposed to deliver:
*"U DONT HAVE A CLI, MCP OR API FOR OPENROUTER? WHY CANT I SEARCH OTHER MODELS STILL
LIKE IF I WAANT TO COMPARE OPUS 5.5 U DONT HAVE TO ADD IT I WANT TO DO IT FROM
OPENROUTER THATS THE POINT SO I DONT HAVE TO TELL U TO KEEP ADDING THEM."*

Three separate causes, each measured on the live site before anything was changed.

**1. The inline OpenRouter results only rendered on the ranked board.** The search box
sits in the header of all three views, but the panel under it was gated on `!view`, so
on **Charts** — the one page you go to in order to *compare* two models — typing a name
did nothing whatsoever. It now runs on every view, and renders directly under the
header instead of below the entire page, where it was invisible even once it did run.

**2. A model you already own came back as nothing.** The panel filtered out anything
with `onBoard`, and `anthropic/claude-opus-5.5` is on the board. So the one search the
owner actually ran returned an empty result, which reads exactly like "not connected".
Results now include what you own, marked **✓ Already on your board**, ordered by how
well they match rather than by whether you have them — typing "opus 5.5" puts Opus 5.5
first and offers Opus 5.6 under it.

**3. The Charts page held 53 models and OpenRouter has ~350.** This is the real one.
Intelligence and measured speed come from Artificial Analysis, which has benchmarked
**46 of OpenRouter's 347 text models**. Opus 5.5 is one of the other 301, so it could
not be put on a chart at any price — the lab's own search box only ever filtered the
measured 53. That box now reaches the whole catalogue (`orSuggestions` in `PerfLab.tsx`,
fetched once on the first keystroke). Picking an unmeasured model adds it with its real
OpenRouter price, context window and standard-task cost, and it appears under the chart
in a marked panel: *"1 model here with no measured speed or intelligence"*, saying AA
has not benchmarked it yet. It is never estimated onto the plot and never silently
dropped — those were the only two previous outcomes, and both were wrong.

A model added this way lives in that browser session only: the lab's dataset is rebuilt
from AA and OpenRouter every six hours, and writing a blank-metric row into it would put
a permanent empty row on everyone's charts. **+ Add model** on the board is how one is
kept.

Also: `:batch` endpoints and `~` moving aliases are second doors to models already in
the list. Searching "opus" returned seventeen rows, eight of them "(batch)" copies.
`isAliasId` keeps them out of the inline panel and ranks them last everywhere else; the
full OpenRouter panel still lists them.

## A model's own Artificial Analysis page (2026-12-26)

The owner, on the amber panel the section above added: *"WHY DO I GET THIS ERROR? I SAID
IT SHOULD AUTO UPDATE TO CHART. AND I KNOW THESE HAVE BEEN TESTED TO HAVE SCORES."*

He was right, and the panel's wording was wrong. It said *"Artificial Analysis has not
benchmarked them yet"*. AA had: `artificialanalysis.ai/models/claude-opus-5-5` answers
200 with **Intelligence Index 55, output speed 120 tok/s, time to first answer token
269.96s, $12.22 and 27.9 minutes per Intelligence Index task**.

The real cause was our own cut. `getPerfDataset` reads the AA leaderboard page, which
parsed to 218 rows of which 44 carried a readable Intelligence Index, and then
`selectPerfRows` kept the top 34 by intelligence plus the 10 fastest, capped at 54 —
40 rows survived. Claude Opus 5.5 is 19th of the 73 models AA ranks and misses both
halves of that cut, so it was never in the dataset, and nothing in the UI went looking.

Two changes:

1. **The cut no longer throws away scores we already fetched** — 60 / 10 / 80 instead of
   34 / 10 / 54, so every scored leaderboard row is kept.
2. **Adding a model from OpenRouter asks AA for that model's own page.**
   `parseAaModelPage` (pure, tested against the real page text) reads intelligence,
   output speed, TTFA, cost and time per task; `aaSlugCandidates` turns an OpenRouter id
   into AA's slug — `anthropic/claude-opus-5.5` → `claude-opus-5-5`, a `:free` suffix
   dropped, the display name tried second. Route `/api/ai-rankings/perf/model`
   (public, cached a day, never 500s — a failure just leaves the model unmeasured). The
   browser cannot fetch AA itself: no CORS.

So picking Opus 5.5 out of the chart's search now puts a labelled dot on the chart with
intelligence 55 and 120 tok/s, and the amber panel disappears because there is nothing
left to warn about. The panel now says only that *these* came back with nothing
published, which is the claim the evidence actually supports.

## Performance lab — intelligence vs measured speed (2026-12-15)

A third view beside the board and the graph: **⚡ Charts** in the category rail (`?view=perf`, named the Performance lab until 2026-12-24),
for the question *"which model is smartest, fastest, cheapest — and best value?"*. Where Cost vs
intelligence plots every OpenRouter model by price, the lab plots a selected field (~50 LLMs) by
**measured** intelligence against **measured** output speed, with task cost as bubble size — every
model labelled on the chart, zoom/pan, search, free/paid/open-weight filters, rankings, a
free-vs-paid panel and a 2–5 model comparison table.

**All three charts live in one tab, picked with one click** (2026-12-24). They used to be separate
sections you scrolled to find — and only two of them existed. Now one picker names the question each
chart answers, and the three are the ones the owner asked for, in `CHARTS` in `PerfLab.tsx`:

| Chart | The question | Where the good models are |
|---|---|---|
| Intelligence vs Speed | Which smart model is also quick? | top right |
| **Cost vs Intelligence** (new) | What is the cheapest model this smart? | top left |
| Cost vs Speed | What is the cheapest model this fast? | top left |

All three are drawn at one size, so switching never makes the page jump, and the pinned model, the
filters and the labels carry across all three. The A/B/C/D/E/F/G section lettering is gone: the
letters named nothing and two of them had already been merged into one section.

**It re-reads its sources on a clock** (`src/lib/ai-rankings/perf.ts`, pure parsers tested in
`perf.test.ts`): the Artificial Analysis leaderboard (Intelligence Index at the model's stated
effort, TTFA, AA task economics), each selected model's AA page for output tok/s, and OpenRouter's
models API for $/1M prices. The dataset is rebuilt at most every 6 hours behind
`GET /api/ai-rankings/perf` (public, GET-only), and the daily sweep workflow warms it. Selection is
automatic — top 34 by Intelligence Index plus 10 fastest by AA task time, with hand-verified seed
models keeping their slots — so a model AA lists tomorrow is charted tomorrow. When a source can't
be read, the route serves the dated seed snapshot (`perfSeed.ts`, read 2026-12-15) labelled
`source: "seed"`; an unreadable number is N/A, never estimated. Standard task = 10,000 in +
2,000 out, named on the page. Free means a $0 OpenRouter `:free` endpoint today; open-weight means
downloadable weights on paid hosting (family list in `perf.ts`, seed verdicts override).

**Must keep working**

- The lab and the graph are different answers (measured speed + TTFA here, every OpenRouter model
  there) — switching views must not repaint or drop either one's URL state (`?v=graph`, `?view=perf`).
- Positional AA parsing: an unscored row's first bare number is its TTFA, not its Intelligence
  Index. The 2026-12-15 smoke test caught TTFA 117.32 being read as the top score.
- A wrong OpenRouter price match is worse than N/A: matching stays exact-or-unique (`matchOpenRouter`).
- Seed fallback is labelled stale on the page; the lab never shows a blank chart for a failed read.

## Where things are

| | |
|---|---|
| Page | `src/app/apps/ai-rankings/page.tsx` → `src/components/ai-rankings/Leaderboard.tsx` |
| UI pieces | `ModelSheet.tsx` (view, rate, edit) · `InboxPanel.tsx` · `AnalyzeLink.tsx` (paste a link) · `parts.tsx` |
| Categories, scoring, filters | `src/lib/ai-rankings/leaderboard.ts` (pure, tested) |
| **What each category is judged on** | `src/lib/ai-rankings/dimensions.ts` (pure, tested) — `CATEGORY_DIMS` is the per-category list, `LIB` the shared definitions |
| Measured prices, speeds, context | `src/lib/ai-rankings/metrics.ts` (pure parts tested) |
| The published list of feeds | `src/lib/ai-rankings/sources.ts` → `SourcePanel.tsx` on the overview |
| Owner actions | `src/lib/ai-rankings/boardActions.ts` (pure, tested; all input is cleaned here) |
| Sweep | `src/lib/ai-rankings/sweep.ts` (pure parts tested against recorded HF responses) |
| Score refresh | `src/lib/ai-rankings/scores.ts` (pure, tested; `AA_BOARDS` is the list of free AA boards) |
| Storage + who may edit | `src/lib/ai-rankings/boardServer.ts`: one `server_docs` row (`ai-rankings-public-board`), or `.data/ai-rankings/` locally |
| Routes | `GET/POST /api/ai-rankings/board` (GET is public; POST is owner-only, checked in the route) · `POST /api/ai-rankings/sweep` (token or owner) · `GET /api/ai-rankings/perf` (public, GET-only) |
| Performance lab | `PerfLab.tsx` (?view=perf) + `src/lib/ai-rankings/perf.ts` (pure, tested) + `perfSeed.ts` snapshot — see its section above |
| Access rules | `AI_RANKINGS_PUBLIC` in `src/lib/hubAccess.ts`; the sweep is in `TOKEN_AUTH_PATHS` in `src/middleware.ts` |
| Seed | `src/lib/ai-rankings/seedModels.ts`: 115 models researched 2026-11-08. It is only used until the first save |
| Cost vs intelligence | `src/lib/llm-graph/` + `LlmGraph.tsx` — see the section above |

The old private board (`store.ts`, `types.ts`, `fromDashboard.ts`) still exists. The Dashboard's
"screenshot → AI Rankings" destination writes to it in the browser. The owner sees a one-time
**Import them** banner that brings its AI records onto the public board (`fromOldBoard.ts`).

## Setup for the live site

- `HUB_OWNER_EMAILS` decides who the owner is. Without Supabase configured (local), whoever is at
  the keyboard is the owner.
- `SUPABASE_SERVICE_ROLE_KEY` is needed so the board saves to Postgres on Vercel; without it, saves
  only last until the next deploy.
- `AI_RANKINGS_SWEEP_TOKEN`: set the same value on Vercel and as a GitHub Actions secret to turn on
  the daily sweep.
- `ARTIFICIAL_ANALYSIS_API_KEY` turns on the score refresh (free tier: 100 calls a day, this uses
  6). Without it the releases half still runs and the inbox line says the scores were not
  refreshed. Attribution is required on every tier; the page footer credits them.

## Change it

Before you start: read `leaderboard.ts` (the categories live in `CATEGORIES`), `dimensions.ts` (what
each one is judged on) and this file. To add a category, add one object to `CATEGORIES` with its
family, its HF pipeline tags and its likes bar, **and one entry to `CATEGORY_DIMS`** — the rail,
overview, inbox, forms and score columns all pick it up from there, and a category with no
dimensions scores on nothing. To change what a category is judged on, edit its `CATEGORY_DIMS` list:
weights are out of 100 (a test enforces it), a dimension id reused from `LIB` keeps its meaning
everywhere, and a new one goes in `LIB` first with a code of four characters or fewer so it fits a
column head.

Keep the rules: every write is checked as the owner on the server, nothing the sweep finds goes
public without approval, every score names its source, ranks are never renumbered by a filter, a
dimension with no number is left empty rather than guessed, a derivation alone never ranks a model
and counts for only half its weight, and the daily refresh never overwrites a measurement the owner
typed.

Not built yet: visitor accounts with "follow a category" alerts. The judgement dimensions —
naturalness, motion, adherence and the rest — are the owner's to fill in; nothing estimates them,
by design, and a row shows which are still empty. A score source AA's free tier does not serve —
realtime-voice's Big Bench Audio percent, and anything behind the Pro `rank` and `release_date`
fields — still has to be typed in the model sheet by hand.

<!-- code:start -->
## From the code

_Rewritten by `npm run apps:records` from the source — do not edit by hand. `npm run check:records` fails when it is out of date._

### Where it lives

- Page `/apps/ai-rankings` — public
- `src/app/api/ai-rankings/`
- `src/components/ai-rankings/`
- `src/lib/ai-rankings/`

### Sign-in & who can use it

- Needs a signed-in user (requireUser / auth.getUser) — `src/lib/ai-rankings/boardServer.ts`
- Owner-only check (requireOwner / isOwner) — `src/lib/ai-rankings/boardServer.ts`

### Server routes

| Methods | Route | Who can call it |
|---|---|---|
| POST | `/api/ai-rankings/analyze-url` | owner's sign-in |
| GET POST | `/api/ai-rankings/board` | public |
| GET POST | `/api/ai-rankings/channel` | public |
| POST | `/api/ai-rankings/classify` | owner's sign-in |
| GET | `/api/ai-rankings/llm-graph` | public |
| GET POST | `/api/ai-rankings/openrouter` | public |
| GET | `/api/ai-rankings/perf` | public |
| GET | `/api/ai-rankings/perf/model` | public |
| POST | `/api/ai-rankings/site-url` | owner's sign-in |
| POST | `/api/ai-rankings/sweep` | per-account key (no session) |

### Data & database rules

- Saved data `ai-rankings:v2` — `src/lib/ai-rankings/store.ts`
- Server docs (server_docs via readDoc/writeDoc) — `src/lib/ai-rankings/boardServer.ts`, `src/lib/ai-rankings/channelServer.ts`

### Keys & outside services

- `AI_MODEL` — `src/app/api/ai-rankings/analyze-url/route.ts`, `src/app/api/ai-rankings/classify/route.ts` +1 more
- `AI_RANKINGS_SWEEP_TOKEN` — `src/app/api/ai-rankings/sweep/route.ts`
- `ARTIFICIAL_ANALYSIS_API_KEY` — `src/app/api/ai-rankings/sweep/route.ts`
- `HUB_OWNER_EMAILS` — `src/lib/ai-rankings/boardServer.ts`
- AI calls through `src/lib/ai/provider.ts` — `src/app/api/ai-rankings/analyze-url/route.ts`, `src/app/api/ai-rankings/classify/route.ts`, `src/app/api/ai-rankings/site-url/route.ts`

### Called on a schedule

- .github/workflows/ai-rankings-sweep.yml calls /api/ai-rankings/perf, /api/ai-rankings/sweep

### Tests

- `src/lib/ai-rankings/analyzeLink.test.ts`
- `src/lib/ai-rankings/backfillUrls.test.ts`
- `src/lib/ai-rankings/boardActions.test.ts`
- `src/lib/ai-rankings/channel.test.ts`
- `src/lib/ai-rankings/dimensions.test.ts`
- `src/lib/ai-rankings/fromDashboard.test.ts`
- `src/lib/ai-rankings/fromOldBoard.test.ts`
- `src/lib/ai-rankings/leaderboard.test.ts`
- `src/lib/ai-rankings/metrics.test.ts`
- `src/lib/ai-rankings/nulkey.test.ts`
- `src/lib/ai-rankings/perf.test.ts`
- `src/lib/ai-rankings/scores.test.ts`
- `src/lib/ai-rankings/seedModels.test.ts`
- `src/lib/ai-rankings/siteUrl.test.ts`
- `src/lib/ai-rankings/sources.test.ts`
- `src/lib/ai-rankings/sweep.test.ts`
<!-- code:end -->
