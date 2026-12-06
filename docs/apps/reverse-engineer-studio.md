# Reverse Engineer Anything Studio

Route: `/apps/reverse-engineer-studio` · Category: Apps · Live

Record reviewed: 2026-12-06

> **This file is the truth about this app.** Read it before changing the app and update it in the
> same commit. Everything above the "From the code" block is written by hand and kept; that block
> is rewritten from the code by `npm run apps:records`, and `npm run check:records` (part of
> `npm run verify`) fails when it is stale. Edit prompt: `npm run change-it -- reverse-engineer-studio "what to change"`.

## What it does

Drop in screenshots, a screen recording, a web address or a source ZIP, say what you want, and six agents rebuild it as a working app on your own PC. ffmpeg cuts a recording at every screen change, a local Chrome captures a site at three widths and measures its colours, fonts and network calls, a ZIP is unpacked and never run, and REA maps a site's or project's routes. The Investigation agent grades every finding confirmed, inferred or assumed with the frame or file behind it and asks before guessing anything that matters. Then Architecture plans pages, tables, API routes and test scenarios, Coding writes the real project, it launches in its own process with none of your keys, and Testing clicks through it in a real browser and sends failures back for repair. Nothing is called verified unless it launched and every check passed. This page opens the Studio when it is running on this PC and shows the one command that starts it when it is not.

**This page is a door, not the app.** The Studio itself is a separate project that runs on the owner's PC
(`C:deveverse-engineer-anything-studio`, repo `legacymiles/reverse-engineer-anything-studio`, its own
`CLAUDE.md`): Node + Hono + SQLite + Vite/React, served at `http://localhost:4780`. It cannot run on Vercel because it
needs the local Chrome, ffmpeg and a process per generated app. Change the Studio in its own repo; change only the door here.

## Features

- **Live status of the Studio on this PC** — the page asks `http://localhost:4780/api/health` every 8 s while visible
  (the Studio answers that one route to any site, including Chrome's private-network preflight) and says Running /
  Not running / Looking.
- **Open the Studio** — when it is running, one button opens it in a new tab; the card's Magic UI Border Beam runs only then.
- **Start it** — when it is not running, the one PowerShell command that starts it, with a copy button and Check again;
  the page notices the Studio by itself once it is up.
- **What goes in** — screenshots, screen recordings, web addresses, ZIPs/source, and what each becomes.
- **How a teardown runs** (the page's standout) — the six stages and which agent owns each, and the rule that nothing
  is called verified unless it launched and every check passed.

## Must keep working

- The status reads "Not running on this PC" (never a spinner forever) when the Studio is off or the page is opened on
  another device; the start command and copy button work then.
- With the Studio running (`npm start` in its folder), the status turns to Running within 8 s and Open the Studio
  opens `http://localhost:4780`.
- The page stays readable at 390 px: the start command scrolls inside its box, never the page.

## Requested, not built yet

_Nothing waiting._

<!-- code:start -->
## From the code

_Rewritten by `npm run apps:records` from the source — do not edit by hand. `npm run check:records` fails when it is out of date._

### Where it lives

- Page `/apps/reverse-engineer-studio` — owner's sign-in
- `src/components/reverse-engineer-studio/`

### Sign-in & who can use it

- _No sign-in code of its own; the hub middleware decides access (see routes below)._

### Server routes

- _None._

### Data & database rules

- _No database, storage or saved data of its own._

### Keys & outside services

- _None._

### Tests

- _None yet._
<!-- code:end -->
