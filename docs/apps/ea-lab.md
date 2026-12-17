# EA Lab

Route: `/apps/ea-lab` · Category: Utilities · Live

Record reviewed: 2026-12-17

> **This file is the truth about this app.** Read it before changing the app and update it in the
> same commit. Everything above the "From the code" block is written by hand and kept; that block
> is rewritten from the code by `npm run apps:records`, and `npm run check:records` (part of
> `npm run verify`) fails when it is stale. Edit prompt: `npm run change-it -- ea-lab "what to change"`.

## What it does

A bench where a MetaTrader Expert Advisor stops being a claim and becomes a measurement, and a
sheet of the accounts it can be measured on. Drop an .ex4 into the watched folder and it is
registered, installed into an idle test terminal, backtested headless, filed by strategy and rated
— without the terminal being touched by hand. It reads like a database because it is one.

Two columns do the work no MetaTrader report does. The first is NAKED: peak UNHEDGED exposure,
reconstructed from the open book rather than from closed trades, which is the figure that actually
ends accounts — one hedge EA from the owner's own folder posts a 71.6% win rate and quietly reaches
231× its base lot unhedged. The second is modelling quality, which rides with every number, because
a profit factor from a 25%-quality run and one from real ticks are not the same kind of fact and the
lab refuses to rank them together. Ratings are built on out-of-sample results only: ranking on
in-sample profit factor just sorts the folder by how thoroughly each EA memorised the past. EAs are
filed by HOW THEY FAIL — martingale, hedge-recovery, grid, scalper, trend, mean-reversion — since
grouping by indicator would file a doubling grid next to a fixed-stop breakout for both reading an
RSI.

Alongside the bench is the sheet: every MT4 and MT5 account the owner trades, with balance, equity,
open P/L and what is running on each, replacing a Google spreadsheet that kept the same rows with
the passwords typed into column E.

## The rule the design is built around

**The password never leaves the PC.** `TradingAccount` in `src/lib/ea-lab/accounts.ts` has no
password field at all — not an optional one, not a masked one — so the shape the hub stores and
syncs cannot carry a secret. The password lives only in `C:\EA-Lab\accounts.json` on the machine
with MetaTrader on it, sealed with AES-256-GCM under a key in `C:\EA-Lab\.account-key` that is
generated once and never transmitted. The runner is the only thing that needs it, and it writes it
into a startup INI that is deleted eight seconds later rather than onto a command line, which any
process on the machine can read.

That encryption protects a **stray copy** of `accounts.json` — a backup, a OneDrive sync, a "copy
the EA-Lab folder". It does not protect against someone who has the machine, because the key sits
beside the data so the runner can start unattended and forward-test overnight. Saying so here is
better than implying a guarantee that is not there.

## Forward testing, and the gate in front of it

A backtest says what an EA did to the past; a forward test is the only thing that says what it does
to a live feed with a real spread. So the runner signs a terminal in to an account, puts the EA on a
chart via a generated profile, and leaves it.

Reading the account back is the part MetaTrader does not offer — there is no API and no command line
that reports a balance. `tools/ea-lab-runner/reporter/EaLabReporter.mq4` and `.mq5` are the answer: a
tiny EA on its own chart that writes the account state into the terminal's Files folder every 30
seconds, which the runner copies out. The same file is how a sign-in is verified — if it appears with
the right login number in it, the login worked; if it does not, the terminal's own log says why.

**One terminal, one account.** A forward test claims a terminal for its whole life. The backtest rig
is never claimed and the runner refuses to accept it as a forward terminal, because testing closes
the rig before and after every run — sharing them would mean one dropped file in the inbox silently
killing a fortnight of forward data.

**The money gate** (`canForwardTest`, and re-checked on the runner because the browser is not where a
rule about real money belongs): demo accounts run freely; prop accounts are refused outright, since
their rules are invisible to the bench and breaking one costs the account rather than a drawdown;
real accounts need both an out-of-sample result and a deliberate arm that expires after an hour.

## The scout

Two bots to try each day, with the reasoning shown, because a recommendation you cannot argue with is
one you cannot trust. Picks are deterministic per day, so refreshing does not reshuffle the afternoon,
and the two are deliberately never the same kind of job — one thing to measure and one thing to run.

The inversion that matters: **a bigger claim lowers the score.** "412% in three months" is not
evidence of a good bot, it is evidence of a martingale that has not died yet. Telegram candidates are
scored on what the message actually contained — a runnable file, a third-party account link
(myfxbook, fxblue, an MQL5 signal), or just a picture — and posters are counted by distinct author, so
one person posting the same screenshot five times stays one person's opinion.

## The look

**Signal Floor**, picked by the owner on 2026-12-17 from three coded mockups (Daylight Ledger ·
Trading Desk · Signal Floor). The first rebuild was still dark and the owner's words were "another
boring black page... for the 137th time" — the cause was structural, not taste: the hub's tokens
start at `--color-canvas #0a0b0f`, so any screen that does not CHOOSE a palette inherits near-black.
EA Lab now chooses one. `src/components/ea-lab/ea-lab.css` remaps the hub's own tokens inside
`[data-ea-lab]` only — the same trick `.popover-panel` uses in `globals.css` — to a deep indigo
field (#141034 lifting to #221652 under violet, cyan and magenta glows), glass panels, and
violet #8B6BFF / cyan #39E3FF / magenta #FF5CA8 as the data colours. It is one block, it cannot
reach the other 51 apps, and it is why no Tailwind class in these components had to be rewritten.

The page leads with what it knows rather than with a table header: one full-width **equity wall**
(not four boxes) carrying four figures
(equity across accounts, bots measured, best rating, bots on a live feed) at 92px, whose numbers
roll to their new value when a test lands, over the real equity curve of the account holding the
most. That curve is drawn from readings only: under two it draws nothing rather than inventing a
shape, because a decorative line on a money screen is a lie the owner would act on. Under the wall
is the road an EA travels — drop folder → terminal →
report → rated → forward test — drawn as nodes with a beam running along each leg whose BOTH ends
are live. A beam into a dead stage would animate work that is not happening, so it is not drawn.

Under those sits the **Feature Rail**: Sheet · Bench · Accounts · Forward tests · Today's 2 picks,
always visible, each with its count. Before this, forward testing and the scout were behind nothing
at all — they did not exist — and the lesson taken was that a feature nobody can see may as well not.
Nothing in this app is behind a menu. Each rail item prints its own one-line hint rather than
hiding it in a tooltip, which is the same as hidden on a phone.

Measured, not asserted (2026-12-17): the hub design check went 0/10 → **6/10**, and Feature
Legibility from `1 unlabelled icon · 91 text<15px · 6 small targets · 3 tight gaps · rails 0/1 ·
primaries 0/1` to `0 · 0 · 0 · 0 · rails 1/1 · primaries 1/1`. The one remaining "unlabelled
control" is Next.js's own dev-tools button inside `nextjs-portal`'s shadow root, which does not
exist in production. Getting there raised every text size in this app to the 15px floor and needed
the shared studio shell (`src/components/studio-home/`) lifted to the same floors — 44px targets,
8px gaps, 15px type, an accessible name on the back link — which also improves Game Studio and
App Builder.

Real components, from the repo's own vendored set: `NumberTicker` on every stat, `AnimatedBeam` on
the pipeline, `BorderBeam` on each of the day's two picks and on whatever is running on a live feed.

## Features

- **The sheet** — accounts and bots on one grid, sortable on values rather than display text, filterable
  across every column, exportable to CSV (where the password column exports as the word "sealed").
- **Accounts** — add, edit, delete; demo/real/prop with the kind guessed from the server name and
  defaulting to real, because guessing demo wrongly is the expensive direction.
- **Check sign-in** — starts a terminal, waits for the reporter, and reports success or the broker's
  actual reason in plain words.
- **Forward tests** — start, watch and stop; day count and return since the start balance.
- **Today's 2 picks** — with the reasons, the runners-up, and what was held back and why.
- **Telegram reading** — folds group messages into candidates, separating files, verified links and
  screenshots.
- **The bench** — drop folder, headless backtest, exposure analysis, rating, strategy filing (unchanged).
- **Live P/L** — a "Today" column measured from the last reading at or before midnight in the owner's
  own timezone, so a weekend gap is not reported as Monday's profit.
- **Paper trade before real money** — fourteen days on a demo feed, and a full-length losing run FAILS;
  a gate that cannot fail is not a gate. Checked before the arm, so arming an account cannot skip it.
- **Group claim vs your result** — what the group said against what the bench measured, in one line.
- **Dashboard widget** — the card IS the drop target: drag an .ex4 onto the homepage and the runner
  takes it, compiles it if it is source, backtests it, and the top three ratings appear on the card.
  It names the watched folder too, because Explorer is often quicker than finding the browser.

## Must keep working

- `C:\EA-Lab\inbox` is read by exact path. The folder must not move.
- The backtest rig must never be offered as a forward terminal.
- A prop account must never run a forward test. A real account must never run an unrated EA, and never
  outside its arm window.
- No route, type or export may carry a trading password out of the PC.
- Editing one field of an account must not clear its saved password.
- The runner must never parse a report; parsing stays in `src/lib/ea-lab/report.ts`.
- **The page keeps its `h1`.** `embedded` (from StudioHome) means "drop your hub link and wordmark";
  it is NOT "drop the heading". Reading it that way left the Trading Studio page with no `h1` at
  all. Only `hideTitle` suppresses it, and only the Dashboard widget sheet passes it, because that
  shell prints "EA Lab" in its own chrome.
- **The equity curve is drawn from real readings or not at all.** Fewer than two samples draws
  nothing; never a placeholder shape.
- **An untested EA must stay eligible for the scout's backtest pick.** `Candidate.blocked` means
  "must never be run", not "cannot be rated yet". Passing a rating's own blocked line through it
  once held back a library of twenty and left the scout recommending nothing at all; the mapping
  now goes through `libraryCandidate()`, which blocks only on a compile failure, and a test guards it.

## Requested, not built yet

- Pulling Telegram messages live: the reader and scorer are built and tested, but it needs the owner's
  own `api_id` / `api_hash` from my.telegram.org before anything can be fetched.
- Equity and drawdown charts (wants the `dataviz` skill).
- Dukascopy tick import for 99% modelling quality.

<!-- code:start -->
## From the code

_Rewritten by `npm run apps:records` from the source — do not edit by hand. `npm run check:records` fails when it is out of date._

### Where it lives

- Page `/apps/ea-lab` — owner's sign-in
- `src/components/ea-lab/`
- `src/lib/ea-lab/`

### Sign-in & who can use it

- _No sign-in code of its own; the hub middleware decides access (see routes below)._

### Server routes

- _None._

### Data & database rules

- _No database, storage or saved data of its own._

### Keys & outside services

- _None._

### Tests

- `src/lib/ea-lab/accounts.test.ts`
- `src/lib/ea-lab/exposure.test.ts`
- `src/lib/ea-lab/live.test.ts`
- `src/lib/ea-lab/rating.test.ts`
- `src/lib/ea-lab/report-mt5.test.ts`
- `src/lib/ea-lab/report.test.ts`
- `src/lib/ea-lab/scout.test.ts`
- `src/lib/ea-lab/sheet.test.ts`
<!-- code:end -->
