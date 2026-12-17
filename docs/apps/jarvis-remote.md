# Jarvis Remote

Route: `/apps/jarvis-remote` · Category: Utilities · Live

Record reviewed: 2026-12-17

> **This file is the truth about this app.** Read it before changing the app and update it in the
> same commit. Everything above the "From the code" block is written by hand and kept; that block
> is rewritten from the code by `npm run apps:records`, and `npm run check:records` (part of
> `npm run verify`) fails when it is stale. Edit prompt: `npm run change-it -- jarvis-remote "what to change"`.

## What it does

Your lights, TVs, speakers, fans, thermostats and plugs on one remote, from your phone or laptop. Scan finds what's nearby through your laptop helper (Roku, Sonos, Samsung TV, Philips Hue, WiZ, Kasa, Yeelight) and through brand accounts that work with the laptop off (SwitchBot, including infrared remotes, Govee and LIFX). Every device can show a picture so you never switch the wrong thing, or point your camera at it. Rooms, scenes, schedules at a time or sunset, plain-words commands, household invites with per-room access, energy use, one-tap phone tiles, and a helper that names the add-on for anything that can't connect.

## Features

- Scan: brand accounts straight from the site; Wi-Fi devices through the laptop helper
- A picture per device: your own photo, a product photo you pick, or a drawing of its kind
- Camera tab: point at a thing and it highlights the matching device
- A remote per device with only the buttons it has, including "Blink it"
- Rooms, scenes (four ready made plus your own), schedules by time, sunset or sunrise
- Plain-words commands, typed or spoken, and from Jarvis chat (`home_remote`)
- Make it smart: names the add-on for a thing that can't connect
- Household invites with everything or named rooms; who-did-what log
- Energy from metering plugs; phone tiles for iPhone Shortcuts
- Dashboard widget and a "Smart things at home" list on Find My Life
- A labelled practice home until the first real device appears

## Must keep working

- A member only sees and switches what was shared with them
- Brand keys never reach the browser
- The laptop helper only calls out; nothing on the internet calls into the home network
- With no keys and no laptop the practice home still works
- A practice device is never presented as a real one

## Requested, not built yet

- Google/Nest, Chromecast, LG, Ecobee, Tuya, Broadlink, Kasa power strips
- Native phone widgets; billing

<!-- code:start -->
## From the code

_Rewritten by `npm run apps:records` from the source — do not edit by hand. `npm run check:records` fails when it is out of date._

### Where it lives

- Page `/apps/jarvis-remote` — public
- `src/app/api/jarvis-remote/`
- `src/components/jarvis-remote/`
- `src/lib/jarvis-remote/`

### Sign-in & who can use it

- Google sign-in — one tap + button (src/lib/auth/google.ts) — `src/components/jarvis-remote/JarvisRemoteApp.tsx`
- Needs a signed-in user (requireUser / auth.getUser) — `src/lib/jarvis-remote/server/auth.ts`
- Owner-only check (requireOwner / isOwner) — `src/lib/jarvis-remote/server/auth.ts`

### Server routes

| Methods | Route | Who can call it |
|---|---|---|
| GET POST | `/api/jarvis-remote` | public |
| POST | `/api/jarvis-remote/helper` | per-account key (no session) |
| POST | `/api/jarvis-remote/identify` | public |
| GET | `/api/jarvis-remote/photo` | public |
| GET | `/api/jarvis-remote/run` | per-account key (no session) |
| POST | `/api/jarvis-remote/tick` | per-account key (no session) |

### Data & database rules

- Table `server_docs` (public.server_docs) · RLS on — used in `src/lib/jarvis-remote/server/store.ts`
- Server docs (server_docs via readDoc/writeDoc) — `src/lib/jarvis-remote/server/store.ts`

### Keys & outside services

- `HUB_OWNER_EMAILS` — `src/lib/jarvis-remote/server/auth.ts`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY` — `src/lib/jarvis-remote/server/auth.ts`
- `NEXT_PUBLIC_SUPABASE_URL` — `src/lib/jarvis-remote/server/auth.ts`, `src/lib/jarvis-remote/server/store.ts`
- `PERSONAS_TICK_TOKEN` — `src/app/api/jarvis-remote/tick/route.ts`
- `SUPABASE_SERVICE_ROLE_KEY` — `src/lib/jarvis-remote/server/store.ts`
- AI calls through `src/lib/ai/provider.ts` — `src/app/api/jarvis-remote/identify/route.ts`

### Called on a schedule

- .github/workflows/personas-tick.yml calls /api/jarvis-remote, /api/jarvis-remote/tick

### Tests

- `src/lib/jarvis-remote/engine.test.ts`
<!-- code:end -->
