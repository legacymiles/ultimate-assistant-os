# Jarvis Remote — design

**End goal:** stand anywhere with a phone or laptop and switch the things around you, without
learning which brand app does what. Never switch the wrong thing: every device can show a picture.

**Quality bar:** Apple's Home app, plus it tells you what it can't connect and what to buy.

**Depth:** commercial (a household shares it). Billing is not built.

## The 16 picked features

Scan for nearby devices · a picture on every device · point the camera to pick · a remote per
device · rooms · make a dumb device smart · control from anywhere · ask Jarvis · scenes ·
household access · animated beam scan · spotlight device cards · schedules · devices on Find My
Life · energy per device · home-screen tiles.

## How it connects (no box to buy)

| Path | Brands | Laptop needed |
|---|---|---|
| Brand cloud, called by the site | SwitchBot (incl. infrared remotes), Govee, LIFX | No |
| PC helper, polls the site | Roku, Sonos, Samsung TV, Philips Hue, WiZ, Kasa, Yeelight | Yes, on |

A web page cannot search a home network, and nothing on the internet reaches into it: the helper
only makes outgoing calls. Until a real device exists the home is a labelled practice home.

Not in v1: Google/Nest, Chromecast, LG, Ecobee, Tuya, Broadlink, Kasa power strips, native phone
widgets (tiles are iPhone Shortcut links).

## Data and access

`server_docs`, no migration: one home document (compare-and-swap on `rev`), a secrets document the
browser never receives, one document per device picture, and a small index. Only a hub owner can
start a home; everyone else joins by a one-use invite link. Members get everything or named rooms;
only owner and admins set things up. Helper and tile links carry their own random keys, which can
be rotated.

## Code

`src/lib/jarvis-remote/` (pure engine + tests, `server/`), `src/components/jarvis-remote/`,
`src/app/api/jarvis-remote/`, `tools/jarvis-bridge/remote/`.
