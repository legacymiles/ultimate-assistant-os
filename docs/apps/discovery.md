# Discovery

Route: `/apps/discovery` · Category: Apps · Live

Record reviewed: 2026-12-18

> **This file is the truth about this app.** Read it before changing the app and update it in the
> same commit. Everything above the "From the code" block is written by hand and kept; that block
> is rewritten from the code by `npm run apps:records`, and `npm run check:records` (part of
> `npm run verify`) fails when it is stale. Edit prompt: `npm run change-it -- discovery "what to change"`.

## What it does

A map of your own area that is actually worth opening. Thirteen one-press modes — restaurants, shopping, events, date nights, family, kids, babies, adult activities, parks, free things, deals, gas, community resources — over one spine of places and events, where the same restaurant is one row however many people recommend it. Save absolutely anything and it files itself into fifteen collections that keep themselves; a California find saved on holiday is still on the shelf when you get home, even though it never clutters your Ohio feed. Birthday freebies are source-backed and sorted by what you must DO — an offer needing fourteen days' membership, fifteen days before your birthday, is the one thing on the list you will otherwise lose. The fuel planner works out the cheapest stop on your real driving route and what the detour costs you, with four answers instead of a price list. A rewards wallet encrypts your loyalty numbers and says plainly that nothing syncs, because none of those programmes publish a way for an app to read a balance. The local concierge answers from the listings on screen and admits when something is not there, rather than inventing a restaurant. Every single listing says who said so and when it was last checked — community, official or an automatic sweep — and a stale community resource shouts about it, because driving to a closed food pantry is the failure that matters. Works with no keys at all: places come from OpenStreetMap, routing from OSRM, fuel from drivers' own reports.

## Features

**The map (the home screen).** Leaflet over CARTO's dark tiles. Thirteen one-press modes from
`src/lib/discovery/categories.ts` (`MAP_MODES`). Markers are capped at 240 nearest-first by the
server, which says so in words; the view groups overlapping ones by cell AND category so a dense
town reads "7 restaurants" rather than a wall of pins, and the groups come apart as you zoom (the
grid is screen-space, so zoom 15+ is one pin per thing). Search a town to recentre. Map/list
switch. One floating button, which hands its question to the concierge.

**Location, asked for and never taken.** Nothing calls `getCurrentPosition` on mount. The app opens
on your saved home town or on no location with a visible ask, and typing a town is a first-class
answer forever, not a degraded mode. The choice is remembered in `discovery:where:v1`.

**One place/event spine.** A place and an event are separate tables. The same restaurant is one
row however many people recommend it: `canonicalKey` (normalised name + ~150 m grid) stops exact
repeats, and `findDuplicates` ranks near-misses and asks a human — it never decides. Community
submissions are duplicate-checked while the submitter is still on the page.

**Discover feed.** Nine named shelves built on read, never materialised. Ranking is
relevance .28 / freshness .22 / verification .20 / distance .18 / popularity .12, so popularity
alone cannot carry a listing; one save by somebody you follow outscores a hundred strangers by
design. A greedy diversifier keeps any five consecutive cards to at most two of one category. Every
card shows the reasons it is there, and "Not for me" takes a reason — "not interested in this kind
of thing" becomes a standing preference, the rest hide one item.

**Save anything, filed by itself.** Fifteen automatic collections plus your own. One `saveThing`
call files it, snapshots it, recounts and bumps the counter, and returns the collection so the app
can say "Saved to Date Nights". The snapshot is why an item still reads after the place behind it
is hidden.

**Smart scopes.** Nine location bands and eight time windows. The feed narrows; the library never
does — a California find stays on the shelf in Ohio. "This weekend" is relative to the day you ask.
Past events leave every upcoming list and stay in your history, labelled "finished".

**Happening Now.** Calendar, list and map. Recurring events show their pattern ("Every Saturday
9am–1pm") instead of a fake single date, and the calendar says out loud that recurring and undated
events are in the list view instead of silently dropping them.

**Birthday freebies, source-backed.** `publishable()` refuses any offer without a merchant, a stated
benefit and an `http(s)` link to the merchant's own page — enforced on the seed and on the owner,
not only on submissions. Sorted by what you must DO: `signup-now` ranks above `claimable`, because
a claimable offer keeps until tomorrow and a closing sign-up window does not. Month and day only;
there is no column for the year.

**Fuel on your actual route.** OSRM gives the real driving line; stations are tested against the
corridor, not a circle. Four answers — cheapest overall, cheapest without going out of your way,
best value once the detour's own fuel is paid for, cheapest near the destination — each with the
sentence explaining it. Drivers report pump prices with a timestamp; where nobody has, a labelled
EIA regional average fills in and is never called a station price.

**Rewards wallet.** AES-256-GCM + scrypt, member numbers revealed one at a time. `rejectSecrets`
refuses the whole request, naming the field, if anything password-shaped is present; a Luhn check
refuses payment cards. Every provider is `integration: "manual"` and the screen says nothing syncs.

**Community board.** Food pantries, giveaways and free clothing on the app's shortest verification
window (14 days), with a loud warning past it. Anyone can add a place, event, resource, deal or
station; nothing goes live unchecked. "Out of date" flags a listing for re-check.

**Local concierge.** Goes through the one Jarvis brain door on the registered `discovery` lane. Every
turn carries the rows currently on screen plus a system note whose first rule is to answer from them
or say it does not have the answer.

**Owner desk.** Moderation queue, flagged listings, source health (naming the key each source needs),
counts, and what is switched on in plain words. Publish and Verify are deliberately separate buttons.

**Event Scout.** "Sweep for events near here" on the owner desk. It reads calendars that venues
publish about themselves — a library, a park, a church, a brewery, a university — which is the one
door into event listings that is open by invitation rather than by scraping. Friends Night Out
already finds those (`discoverFeeds` walks the institutions OpenStreetMap knows about around a point
and probes each site for a published calendar) and already parses them (`fetchFeeds`), so Discovery
reuses both rather than writing a second iCal parser; Ticketmaster joins in when its free key is
set. Discovery's own half is `src/lib/discovery/eventScout.ts` (pure: provenance in the spec's three
words, RRULE into English, expiry, the press-release filter, entity decoding) and
`server/eventScout.ts` (the sweep). Everything it files is "found automatically" and **nothing is
ever marked confirmed** — a calendar is evidence, not proof. Found calendars are remembered, so a
sweep still works while OpenStreetMap is rate-limiting. Owner-pressed, never on a timer.

## Must keep working

- **No invented birthday freebies.** `publishable()` runs on every write, the seed included. An
  offer with no source link must never appear.
- **No password field, anywhere in the wallet.** `rejectSecrets` must keep refusing loudly, and
  there must be no column to write one into.
- **No fuel price presented as live.** Every figure stays labelled as a driver's timestamped report
  or an EIA regional average. There is no "live" report kind, by design.
- **Nothing unverified reads as confirmed.** `provenanceBadge` is computed from the source and the
  age of the last check — never a stored flag. Red is reserved for stale.
- **Adult-only listings never reach family, kids or baby reads.** `audienceAllows` is enforced in
  `repo.filterAudience`, the map route and `buildShelves`.
- **A save is never hidden by a location filter.** `inLocationScope` returns true for anywhere,
  saved and travel; collections apply no scope at all.
- **The app works with no keys.** No Supabase → `.data/discovery` files. No `EIA_API_KEY` → user
  reports only. No `DISCOVERY_WALLET_KEY` → the wallet says so instead of storing anything.
- **Typing a town works as well as granting location**, forever, on every screen. This broke once:
  the hook read a `center` field the map route never returned, so every town anybody typed answered
  "we couldn't find it" while the server had the right answer. `firstUsablePlace` is tested.
- **`/api/discovery/admin` stays owner-only** in `hubAccess.ts` as well as in the route.
- **No screen may ever stay invisible.** `Reveal` fades sections in on scroll, and where a browser
  throttles its rendering an IntersectionObserver callback never fires at all — measured, with a
  fresh observer on a fully on-screen element — which left every shelf below the fold at opacity 0.
  It now checks geometry on mount, listens to scroll, and shows unconditionally after four seconds.
  A reveal is decoration; the content under it is the app.
- **An absent number is not zero.** `Number(null)` is `0`, so a visitor with no location was being
  placed at 0°N 0°E and told "0 things within 25 miles". `num` and `n` guard null, undefined and ""
  before converting, and a distance scope with no origin widens to "anywhere" rather than emptying.
- **The Event Scout never files a press release.** An RSS post has a title and a date exactly like a
  listing does; the first real sweep brought back eighteen museum announcements. A one-off whose
  date has already passed is dropped, and a recurring event is never dropped for its first date.
- **Our faults are logged, the caller's are not.** `errorResponse` sends 5xx and store-unreachable
  to `reportServer` under the route's own name, and the browser's fetch helper sends network
  failures and 5xx to `reportCaught`. A 400 stays out: filing valid rejections buries the real ones.

## Requested, not built yet

- **Age + audience gate (11 bands).** The owner skipped it when picking features. Only the minimal
  `adultOnly` floor was kept, because toddler activities and nightlife share one database.
- **The Event Scout on a timer.** It is built and works on real calendars, but the owner presses it.
  A scheduled sweep wants a cron caller and a rate-limit budget, and neither exists yet.
- **Ticketmaster.** Wired, and off until `TICKETMASTER_API_KEY` is set. The key is free; the desk
  says so rather than pretending the source is unavailable.
- **Shopping & deal discovery beyond local offers** (retail price tracking).

<!-- code:start -->
## From the code

_Rewritten by `npm run apps:records` from the source — do not edit by hand. `npm run check:records` fails when it is out of date._

### Where it lives

- Page `/apps/discovery` — public
- `src/app/api/discovery/`
- `src/components/discovery/`
- `src/lib/discovery/`

### Sign-in & who can use it

- Needs a signed-in user (requireUser / auth.getUser) — `src/app/api/discovery/birthday/route.ts`, `src/app/api/discovery/fuel/route.ts`, `src/app/api/discovery/map/route.ts` +3 more
- Owner-only check (requireOwner / isOwner) — `src/app/api/discovery/admin/route.ts`, `src/lib/discovery/server/access.ts`

### Server routes

| Methods | Route | Who can call it |
|---|---|---|
| GET POST | `/api/discovery` | public |
| GET POST | `/api/discovery/admin` | owner's sign-in |
| GET POST | `/api/discovery/birthday` | public |
| GET | `/api/discovery/collections` | public |
| GET | `/api/discovery/community` | public |
| GET | `/api/discovery/deals` | public |
| GET | `/api/discovery/events` | public |
| GET POST | `/api/discovery/fuel` | public |
| GET POST | `/api/discovery/map` | public |
| GET POST | `/api/discovery/wallet` | public |

### Data & database rules

- Saved data `discovery:where:v1` — `src/lib/discovery/useDiscovery.ts`

### Keys & outside services

- `DISCOVERY_WALLET_KEY` — `src/lib/discovery/server/wallet.ts`
- `EIA_API_KEY` — `src/lib/discovery/server/fuelPrices.ts`, `src/lib/discovery/server/sources.ts`
- `HUB_OWNER_EMAILS` — `src/lib/discovery/server/access.ts`
- `NEXT_PUBLIC_SUPABASE_URL` — `src/lib/discovery/server/store.ts`
- `SUPABASE_SERVICE_ROLE_KEY` — `src/lib/discovery/server/store.ts`
- `TICKETMASTER_API_KEY` — `src/lib/discovery/server/eventScout.ts`, `src/lib/discovery/server/sources.ts`

### Tests

- `src/lib/discovery/birthday.test.ts`
- `src/lib/discovery/classify.test.ts`
- `src/lib/discovery/concierge.test.ts`
- `src/lib/discovery/dedupe.test.ts`
- `src/lib/discovery/eventScout.test.ts`
- `src/lib/discovery/fuel.test.ts`
- `src/lib/discovery/provenance.test.ts`
- `src/lib/discovery/rank.test.ts`
- `src/lib/discovery/scope.test.ts`
- `src/lib/discovery/server/access.test.ts`
- `src/lib/discovery/server/profile.test.ts`
- `src/lib/discovery/server/wallet.test.ts`
<!-- code:end -->
