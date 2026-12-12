# God's Army

Route: `/apps/gods-army` · Category: Apps · Live

Record reviewed: 2026-12-10

> **This file is the truth about this app.** Read it before changing the app and update it in the
> same commit. Everything above the "From the code" block is written by hand and kept; that block
> is rewritten from the code by `npm run apps:records`, and `npm run check:records` (part of
> `npm run verify`) fails when it is stale. Edit prompt: `npm run change-it -- gods-army "what to change"`.

## What it does

A browser arena shooter built for the client Willie, from his own design brief and three clips of
Mech Arena he sent as reference — the same deploy card, the same live HUD, animals instead of mechs.

The mechanic the whole game hangs on is **Faction Vision**: every fighter is drawn from the
*viewer's* side. Your team is angelic — pale coats, gold trim, a halo. The other team is the same
animal rendered demonic — dark coat, horns, lit eyes. The simulation never stores a skin; it stores
a team, and `vision.ts` decides what each player sees. Jesus is the clearest case: your side sees
**Son Of The Highest**, their side sees **Satan**, same model.

Thirteen fighters, each with its own ability (Terrifying, Concentration, Freight Train, Hop Of
Faith, Scott Free, Chill Pill, The Percolator, Ascend, Judgment…), six maps each with a gimmick
(MegaMart's intercom calls out the aisle you died in), five modes, bots that actually fight so a
link is a match the second someone opens it, and Supabase Realtime rooms when real people join.

Three things in Willie's brief were deliberately changed, and he was told:

- **Real-money tournaments are not in.** Paid-entry prize contests need per-state licensing.
- **Trademarked names are out.** Walmart became **MegaMart**, Jigsaw became **Puzzlebox**, 2pac's
  "Hail Mary" became the Music panel, where Willie adds his own track.
- **One callsign was left out** — "African Booty Scratcher" is an ethnic slur. The other 25 puns
  from his list are in, as callsigns on the fighters and as the bot names.

## Features

- **Faction Vision** — one model, two skins, decided per viewer (`vision.ts`); the Roster panel has
  a "Your side / Their side" switch that shows the same fighter both ways.
- **Deploy screen** — turntable, stats, ability card, a top-down spawn plan you tap to pick a pad,
  and the roster strip with locked fighters marked.
- **Live match HUD** — team pips, clock, score, north-up radar, kill feed, floating damage numbers,
  nameplates, callouts, the MegaMart intercom, health, ammo, reload, fire and ability rings, a left
  thumbstick on touch.
- **Third-person combat** — WASD/arrows camera-relative, drag to look, click to fire, Space for the
  ability; auto-fire on by default on touch.
- **Bots that fight** — same `Input` type as a human, cover-aware, lead their shots, strafe, back off
  when hurt, and slide along cover when they walk into it.
- **Online rooms** — a 4-character code and a `?room=` link over Supabase Realtime, host-authoritative,
  presence picks the earliest joiner as host. Falls back to a no-op offline room with no keys set.
- **Five modes** — Free For All, 3v3, 4v4, Team Up Adventure (the enemy winds up as the clock runs
  down), Offer You Can't Refuse (one life).
- **Six maps** — MegaMart, Zoo, Paradise, Woods, Halloween, Alley.
- **Plot Twist / Victory / Defeat** — a tie reads **PLOT TWIST**, never "draw", and defeat shows the
  feet, both Willie's asks.
- **Gear Hub, Shop, Squad presets** — three saved squads, weapons and skins bought with Faith.
- **Your own music** — load any audio file; it plays over the match, volume per device.
- **Profile, Friends, Crew** — handle, rank, record, invite toggle.

## Must keep working

- The arena renders. Two separate bugs have already made it a black screen: lighting a dark map with
  its own **sky** colour (black light), and a camera boom long enough to push the camera **outside**
  the arena wall, where back faces are culled.
- **Only one live WebGL canvas per screen.** A roster strip of live turntables ate the browser's
  context budget and took the match's canvas down with it. Lists use `FighterCrest` (flat SVG).
- Bots must land shots. `bots.test.ts` runs a real minute of 3v3 and fails if any bot deals zero
  damage, because that shipped once.
- The match clock must match wall time. The loop is a fixed 60 Hz accumulator, not a capped `dt`.
- Jesus must read as Satan to the other team, and as himself to yours.
- A tie says PLOT TWIST. Defeat shows the feet.
- The app must work with no Supabase keys: solo against bots, no crash, rooms visibly unavailable.

## Requested, not built yet

- **ElevenLabs support voice.** Needs an API key; nothing is wired yet.
- **The remaining maps from the brief**: Zoo variants, Island, Prison, Closed School, La La Land,
  Office, House, Submarine, Airplane, Halloween Theme Park day/night.
- **The rest of the 37-animal roster** — thirteen are built.
- **Tournaments.** The brackets were skipped at Willie's own pick; the money side stays out.

<!-- code:start -->
## From the code

_Rewritten by `npm run apps:records` from the source — do not edit by hand. `npm run check:records` fails when it is out of date._

### Where it lives

- Page `/apps/gods-army` — owner's sign-in
- `src/components/gods-army/`
- `src/lib/gods-army/`

### Sign-in & who can use it

- _No sign-in code of its own; the hub middleware decides access (see routes below)._

### Server routes

- _None._

### Data & database rules

- Saved data `gods-army:v1` — `src/lib/gods-army/profile.ts`

### Keys & outside services

- _None._

### Tests

- `src/lib/gods-army/bots.test.ts`
- `src/lib/gods-army/engine.test.ts`
<!-- code:end -->
