# God's Army

Route: `/apps/gods-army` · Category: Apps · Live

Record reviewed: 2026-12-16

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
Faith, Scott Free, Chill Pill, The Percolator, Ascend, Judgment…), seven maps each with a gimmick
(MegaMart's intercom calls out the aisle you died in), eight modes, bots that actually fight so a
link is a match the second someone opens it, and Supabase Realtime rooms when real people join.

Three things in Willie's brief were deliberately changed, and he was told:

- **Real-money tournaments are not in.** Paid-entry prize contests need per-state licensing.
- **Trademarked names are out.** Walmart became **MegaMart**, Jigsaw became **Puzzlebox**, 2pac's
  "Hail Mary" became the Music panel, where Willie adds his own track.
- **One callsign was left out** — "African Booty Scratcher" is an ethnic slur. The other 25 puns
  from his list are in, as callsigns on the fighters and as the bot names.

It is **Game Studio's first project** (`/apps/game-studio?section=projects&p=gods-army`): its
references, blueprint, asset manifest, real playtest runs with their screenshots, visual QA and
issues live there, and every check below is proven by `tools/game-qa/playtest.mjs` in a real browser.

## Features

- **Willie's own copy: its own address and its own repo** (2026-12-16). Client work does not
  live on bighomieai.com. The game is exported to a standalone Next.js app — private repo
  `legacymiles/gods-army`, live at https://gods-army.playgods.workers.dev (Cloudflare Worker
  `gods-army`; the account's free name was renamed from `jackstaxx25` to `playgods` so the link
  carries no owner name). `tools/client-export/gods-army/export.mjs <repo folder>` writes it: the
  game code unchanged except its paths (the game is at `/` there, and `/apps/gods-army` links
  forward to it), plus a small shell from `template/` — Google sign-in page, auth callback,
  session middleware, Cloudflare config, README, and `docs/original-brief.md` (Willie's brief,
  word for word). The game is still built and play-tested here; after a change, re-export, commit,
  push and `npm run deploy` in `C:\Users\honey\Projects\gods-army`. Its client folder is
  Website Studio › My websites › God's Army (client Willie), holding the repo, address, Worker and
  the brief. Measured: the export typechecks, passes all 215 game tests on its own, and the live
  address plays a match.
- **The fighter you pick is the fighter you deploy as** (2026-12-15) — the headline bug. The two v2
  warriors loaded FIRST and the per-fighter soldier was only their fallback, so every fighter on a
  side was the same body with a different tint: pick the praying mantis, deploy as the bear. Each
  of the thirteen has its own soldier — its own head, armour set (Drake, Paladin, Nightshade,
  Knight), height and silhouette — and that is what `BabylonArena` and the lineup now draw. The
  warriors are the fallback, the animal model the fallback after that. Measured cost: 38 → 30 fps
  on a loaded machine (eight distinct rigs instead of two shared), which is what telling the
  thirteen apart is worth.
- **One colour per fighter, everywhere** (2026-12-15) — `SIGNATURE` moved out of the renderer into
  `roster.ts` (`signatureOf`), so the head and armour the renderer paints, the name plate over a
  fighter's shoulder and the kill feed all read from one place. All thirteen heads used to be
  painted the same gold, which turned every one into the same brass bucket. Green is the mantis,
  cyan the penguin, orange the tiger — learnt once and read everywhere after.
- **Faces in the kill feed** (2026-12-15) — each row carries the killer's and the victim's promo
  portraits, as they looked on the pick screen, ringed in their own colour (the victim's greyed and
  faded). A kill is read as a picture mid-fight instead of two names parsed.
- **How big you are, on the pick screen** (2026-12-15) — `sizeBadge` in `roster.ts`: Heavy /
  Standard / Light / Tiny, the fighter's height in metres, and what it means for cover and for
  being seen. It used to be guesswork from the artwork.
- **Matches last a match** (2026-12-15) — measured over three maps per mode in the pure sim, 4v4
  was ending at **55 s** of its 240 s clock and 3v3 at 59 s of 210; the score limits had been set
  for a slower game than this one. Limits now land every mode near two thirds of its clock: FFA
  12 → 16 (125 s), 3v3 14 → 32 (136 s), 4v4 18 → 50 (150 s), Domination 150 → 300 (183 s). Capture
  the Flag and Squad were already right and are untouched.
- **The Angel and Demon warriors** (v2, 2026-12-13) — every fighter is drawn as one of two massive
  2.6 m armoured warriors, picked by Faction Vision: your side sees the **Seraph Lion** (lion-headed,
  white-and-gold plate, blue-glowing seams, feathered wings), the other side the **Hellbear** (horned
  black bear in spiked plate, red-glowing cracks, bat wings). Each holds its own rifle in both hands.
  Made free on the PC: Flux 2 concept sheets (front + back) → Hunyuan3D-2 mini-turbo image-to-mesh
  (~30 s each on the RTX 3050) → Blender (`tools/game-qa/projects/gods-army/blender/`:
  `clean_meshes.py` drops floaters and the floor/shadow slabs the generator adds, `render_sil.py` +
  `sheet_bbox.py` place each sheet by matching the mesh's own silhouette, `build_warriors.py`
  projects front + back sheets into the texture only where each sheet shows the subject, fits the
  Knight's Mixamo skeleton, skins it, and bakes the Knight's exact rest pose so every Mixamo move
  retargets with zero rotation error). Files: `public/game-studio/assets/soldiers/warrior-*.gltf`,
  `moves-warrior-*.glb` (53 clips each). `WARRIORS` in `src/lib/gods-army/assets.ts`,
  `loadWarrior` in `babylon/soldier.ts`. The older per-fighter soldiers stay as the fallback.
- **Warriors only where their licence allows** — Hunyuan3D-2's licence excludes the EU, the UK and
  South Korea, so `/api/gods-army/region` (Cloudflare's country header, `src/lib/gods-army/territory.ts`)
  says whether this visitor may see them; elsewhere, and when the answer can't be read, the game
  shows the older soldiers. Notice text: `public/game-studio/assets/soldiers/NOTICE-hunyuan3d.txt`.
- **Player accounts** (2026-12-13) — the game is public (`GODS_ARMY_PUBLIC` in `src/lib/hubAccess.ts`:
  the page, `/api/gods-army/*` and the static `/game-studio/assets`), so anyone plays with no account.
  Signing in (the hub's Google sign-in, any account) moves the record onto the player's own row in
  `gods_army_players` — handle, callsign, Faith, owned fighters/weapons/skins, squads, crew, stats,
  rank — and it follows them to any device. Row-level security: a player reads and writes only their
  own row, and column privileges keep `role` and `plan` out of the player's reach. Local-first: the
  device copy loads at once and is written on every change; signed in, the account's copy wins on load
  and every change is also saved to it (debounced, retried when back online). The first sign-in starts
  the account from the copy with the most progress (this device's guest record or the old `app_state`
  copy) and then clears the guest copy. Profile shows where the record lives and a "Sign in to keep
  your progress" button. Code: `src/lib/gods-army/account.ts` (pure rules), `server/{access,store}.ts`,
  `/api/gods-army/me`, `src/components/gods-army/useAccount.ts`.
- **Roles: player and owner** — owner = `HUB_OWNER_EMAILS` or `GODS_ARMY_OWNER_EMAILS` on the server,
  or a player an owner promoted on the dashboard (stored `role`). Never decided by the browser.
- **Owner dashboard** — an **Admin** tab on the Feature Rail, shown only to owners, and refused by
  `/api/gods-army/admin` to anyone else (401 signed out, 403 player — `route.test.ts`). Totals (players,
  new/active this week, matches, rooms opened, crew invites, Faith held / earned / spent), a searchable
  table of every player, and one player's whole record with **Reset record** (two presses, keeps the
  handle) and **Make an owner / Make a player**. Needs `SUPABASE_SERVICE_ROLE_KEY`.
- **Account emails** — a welcome mail on the first sign-in, and "your crew invited you" from Crew ›
  Invite your crew by email (with the room code when a room is open; ten a day; never to someone who
  turned invites off; never yourself). Through Resend (`RESEND_API_KEY`, from `GODS_ARMY_EMAIL_FROM`);
  with no key nothing is sent, the server logs "[would send]" and the player is told it did not go out.
  Links in those mails come from `publicSiteUrl`, which skips any address that only resolves on the
  machine that sent them: `OPENROUTER_SITE_URL` is `http://localhost:3000` on the owner's laptop, and
  taking it would mail every new player a dead link to their own computer.
- **Billing wired, switched off** — a `plan` on every account and one server-side entitlement check
  (`src/lib/gods-army/plan.ts` `entitled`) that the save and invite routes ask. `BILLING_ENABLED` is
  false, so every plan gets everything. No prices, no checkout, no paywall anywhere.

- **Babylon.js renderer** (default; `?renderer=three` keeps the old R3F one) — `babylon/` holds the
  world (PBR Poly Haven materials per map, HDR skies, 33 CC0 prop GLBs, static props merged by
  material: MegaMart 842 → 253 draw calls), the fighters (13 rigged Quaternius GLBs, clips blended by
  weight, faction repaint, floor ring, shoulder weapon pods sized to the fighter) and the camera rig
  (framing in fighter heights, so a gnome and a bigfoot sit the same way in frame).
- **Angel and demon soldiers** (2026-12-11) — every fighter is a Mixamo body (Knight, Paladin, Drake,
  Nightshade) wearing a war helm cut from its animal's head, a rifle in both hands and wings: layered
  feathered angel wings with a gold edge and a halo for your side, bat-wing membranes and horns for
  theirs, gold vs obsidian helm, gold vs red glowing eyes and rifle strip. Built headless by
  `tools/game-qa/projects/gods-army/blender/build_fighters.py` into `public/game-studio/assets/soldiers/`
  (13 `<id>.gltf` + shared textures). Played by `babylon/soldier.ts`; the old animal rigs are the fallback.
- **53 Mixamo moves, retargeted per body** — `moves-<body>.glb` holds walk/run/sprint/crouch in 8
  directions, idle and aim idles, turn-in-place, jump up/loop/land, hard landing, vault, climb,
  roll, fire, reload, hit, throw and four deaths, each copied onto that body's own rest pose (the
  four bodies differ by ~20° at the shoulders, so one shared file bent arms). Locomotion blends the
  two nearest of 8 directions, playback speed follows ground speed so feet don't slide, fire/reload/
  hit/throw play on the upper body only (`AnimationGroupMask`) over whatever the legs are doing.
- **COD/GTA controls** — "Click to fight" grabs the mouse (pointer lock; drag-to-look where the
  browser refuses it): mouse turns and looks up/down, arrows turn, WASD move relative to where you
  face, Shift sprint, C crouch, Space jump and vault, R reload, right-click aim (tighter camera).
- **Vaulting and climbing** — waist-high barricades on every map (gunmetal with a lit top edge, so
  they read as "goes over"); Space at one vaults it in an arc, at a taller ledge climbs it. Walls
  stop you — nobody walks up or through them (`ACTOR_RADIUS` collision).
- **Hit feedback** — spread crosshair (opens with speed, sprint, air and recoil, tightens when
  aiming), hit marker, red kill marker + "Eliminated <name>", sparks, scorch decals, muzzle light,
  feathers or embers by side, hit flash.
- **Lobby that shows the game** — a real in-game angel still behind the title, every map card a
  16:9 frame from a match on that map (`public/game-studio/assets/maps/`), a gold "Picked" badge on the
  chosen mode and map, Faith in gold, a Battle bar pinned to the bottom, and a server-rendered loading
  screen (title, pitch, still) while the 3D bundle downloads. Pinch-zoom allowed on this page.
- **Roster sheets** — `?lineup=holy` / `?lineup=fallen` put all 13 on one stage (`BabylonLineup`);
  the roster, gear and result screens show the promo poster, the deploy screen the real model.
- **Squad Battle** (mode `squad`, from the reference clips) — each player brings a squad of five, one
  life each; when one falls the next deploys (DEPLOYING callout, squad strip with the fallen crossed
  out). A round ends when a side runs out of fighters or on the clock (most fighters left wins);
  best of three with round pips and a ROUND WON / LOST / DRAWN banner. `?round=<seconds>` shortens
  rounds for playtests.
- **Soft lock-on** — corner brackets on the enemy nearest the aim line inside a ~20° cone with line
  of sight, its distance in metres, red with IN RANGE when it can be hit (`lockTarget`).
- **Spawn protection** — two seconds of shield on every deploy and respawn (`SPAWN_SHIELD`).
- **Jump** — Space or the chevron button; vaults when there is low cover ahead.
- **Quick links** — `?play=<fighter>&map=<map>&mode=<mode>` drops straight into a match.
- **Faction Vision** — one model, two skins, decided per viewer (`vision.ts`); the Roster panel has
  a "Your side / Their side" switch that shows the same fighter both ways.
- **Deploy screen** — turntable, stats, ability card, a top-down spawn plan you tap to pick a pad,
  and the roster strip with locked fighters marked.
- **Live match HUD** — team pips, clock, score, north-up radar, kill feed, floating damage numbers,
  nameplates, callouts, the MegaMart intercom, health, ammo, reload, fire and ability rings, boost
  button, lock-on brackets, round pips, squad strip, a left thumbstick on touch.
- **Third-person combat** — see COD/GTA controls above; E or Q for the ability; touch gets a move
  stick, look drag, fire ring, Jump, Crouch and Reload buttons, auto-fire on by default.
- **Bots that fight** — same `Input` type as a human, cover-aware, lead their shots, strafe, back off
  when hurt, and slide along cover when they walk into it.
- **Online rooms** — a 4-character code and a `?room=` link over Supabase Realtime, host-authoritative,
  presence picks the earliest joiner as host. Falls back to a no-op offline room with no keys set.
- **Eight modes** — Free For All, 3v3, 4v4, Team Up Adventure (the enemy winds up as the clock runs
  down), Offer You Can't Refuse (one life), Squad Battle (five fighters each, best of three),
  **Domination** and **Capture the Flag** (below). Each mode card on Battle leads with its own drawn
  emblem in its own colour (`ModeEmblem.tsx`); new modes carry a "New" tag.
- **Seven maps** — MegaMart, Zoo, Paradise, Woods, Halloween, Alley, **Fort Zion** (an 88 m two-floor
  base: HQ with a roof gallery, two towers, tunnels, lit windows, painted helipads and lanes, roof
  floodlights and a blinking mast beacon).
- **Domination** (mode `dom`, 4 a side, first to 150) — zones A, B, C on open ground between the
  bases. Stand in one with nobody from the other side to turn it (6 s alone, faster with friends,
  frozen while contested; a held zone goes neutral before it changes hands). Every zone held scores
  a point a second; kills score nothing. In the world: a lit ring that fills as it turns, a soft
  light column and a floating letter, gold for yours, red for theirs. HUD: A/B/C tiles filling with
  the taker's colour, rings on the radar, "We took B" / "We lost A" in the side's colour.
- **Capture the Flag** (mode `ctf`, 4 a side, first to 3) — each flag sits in its own base. Touch
  theirs to carry it; get it to your base while yours is home to capture. A carrier who dies drops it;
  the owners return it with a touch, or it goes home after 20 s. Flags on poles with a light beam,
  riding above the carrier's head when taken; HUD chips "Ours: home / taken / dropped".
  Rules: `src/lib/gods-army/objectives.ts` (pure, `objectives.test.ts`).
- **Bots play the objective and find their way** — `nav.ts` is a walkable grid per map with A*; a bot
  out of sight of its goal (zone, flag, or an enemy it is hunting) walks the route round the walls
  instead of into them. Tests prove a path from both spawns to every zone and flag on all seven maps,
  and that bots take zones and flags in a full match.
- **A sky you can look at** (2026-12-15) — the skybox used to be drawn from the *lighting* copy of
  the HDRI, which is deliberately blurred and prefiltered for reflections: every horizon came out a
  flat white smear and took the scene's contrast and colour with it. The sky now gets its own
  unfiltered copy at four times the size (`buildWorld` in `babylon/world.ts`), held under the
  fighters in tone so silhouettes stay legible against it. Fort Zion reads as a real sunset.
- **An ink line round every other fighter** (2026-12-15) — a pale angel against a bright horizon,
  or a demon against a brick wall its own colour, used to be something you found by the name plate.
  `SoldierView` gives every fighter but your own a 3 cm outline (`m.renderOutline`, warm-dark for
  your side, red-dark for theirs), width divided by the body scale so a gnome and a bigfoot get the
  same line. Needs `@babylonjs/core/Rendering/outlineRenderer`, registered in `babylon/bjs.ts`.
- **Air** (2026-12-15) — dust, embers over the night and lamp-lit maps, pollen over the woods: one
  particle system parked on the camera each frame, tinted from the map's palette. High quality only;
  additive sprites near the lens are the cheapest thing to overdo.
- **You come back where the fight is** (2026-12-15) — the old rule picked the respawn pad *furthest*
  from the nearest live enemy, which on every map is the far corner of your own base, so a death
  cost a long jog before you saw anybody. `spawnPad` in `engine.ts` now picks the pad nearest the
  middle of the live enemies that has nobody within 17 m and no clear line from anybody within 42 m,
  and the candidates include forward pads built a third and a half of the way to the enemy base
  (snapped to walkable ground with `navSnap`). Falls back to the old rule when nothing is safe.
  Measured over all seven maps: respawn-to-first-contact 1.4 s → 0.6 s. Tests: `spawn.test.ts`.
- **Your own wings are actually see-through** (2026-12-15) — the rule below has been in this record
  for weeks and was not holding: `update` sets your own wing meshes to `visibility = 0.35`, but a
  glTF material arrives with `transparencyMode` OPAQUE and PBR ignores `visibility` in that mode, so
  the wings filled the middle of the screen in solid white, hiding the ground, your own gun and what
  you were shooting at. `SoldierView`'s constructor now gives your fighter's wings their own
  alpha-blended copy of the material (`needDepthPrePass`, so overlapping feathers sort), never the
  shared one.
- **Quieter name plates** (2026-12-15) — plates scale down with distance and drop the fighter's name
  past a third of the way out (`data-far` in `MatchHud.tsx`). Six full-size name blocks stacked
  across the middle was what you read instead of the map.
- **The key list steps back** (2026-12-15) — the controls strip faded to a hint after 13 seconds
  (`keysUp` in `MatchHud.tsx`, `.ga-keys[data-faded]`); left up for the whole match it covered a
  quarter of the screen and made the game read as a demo. Hover brings it back, so does the scoreboard.
- **Six guns, each with a feel** (`weapons.ts`) — Seraph AR, Hornet SMG, Judgment 12 shotgun,
  Longinus sniper, Brimstone LMG and the Halo .45 sidearm: own fire rate, damage, falloff, recoil
  climb, hip spread and aim spread, headshot multiplier. Every fighter carries a primary and the
  sidearm; 1 / 2, the wheel or the weapon panel switches. Tracers, muzzle flash, shell-side recoil
  kick on the camera, hit markers, headshot ding.
- **Promo posters** — every fighter has a holy and a fallen promo poster
  (`public/game-studio/assets/promo/`, full 832×1216 and 288×420 thumbs, `FighterPoster.tsx`). They
  replace the 3D turntables on Roster, Gear Hub, Shop (cards that flip to the fallen side on hover),
  Profile (a player card with rank bar and stat tiles), the MVP podium and the header's fanned lineup.
- **Sound that places you** — footsteps by surface (metal above the ground floor), landings, bullets
  whizzing past within 2.6 m, ricochets off walls near you, a 3-2-1 countdown, and a looping
  ambience per map (store hum, birds, crickets, crows, wind, drips).
- **Camera that never looks through a wall** — the boom pulls in while something is between you and it.
- **MegaMart restocked** — every shelf carries packets in muted colours on four board levels.
- **Plot Twist / Victory / Defeat** — a tie reads **PLOT TWIST**, never "draw", and defeat shows the
  feet, both Willie's asks.
- **Gear Hub, Shop, Squad presets** — three saved squads, weapons and skins bought with Faith.
- **Your own music** — load any audio file; it plays over the match, volume per device.
- **Profile, Friends, Crew** — handle, rank, record, invite toggle.
- **Pick your host** — Angel or Demon on the deploy screen is a real choice, not a preview of how
  the other side sees you. Enlist with the fallen and you deploy as the demon: horns, membrane
  wings, ember motes, your squad demonic beside you and the enemy drawn as the angels.
- **Crests** — the antennae, dorsal fin, nose horn, tusks, ears and lit eyes that make each
  fighter its own animal in silhouette at range, in its own colour.
- **Every fighter wears its own head** (2026-12-16) — all thirteen, each modelled from that
  fighter's own poster, replacing the borrowed Mixamo animals a body shipped with (a panda stood
  in for the bear, a bull for the rhino, a fox for the tiger, a velociraptor for the mantis).
  Built on the owner's own machine at no cost: the head is cropped out of `<id>-holy.webp` and cut
  out with rembg, **Flux 2 Klein** (WanGP) redraws it turned about 20 degrees under bright even
  light, Hunyuan3D-2mini shapes it, and Blender decimates it to 14,000 faces and projects the
  drawing back on as a 1024px JPEG texture — about 450 KB a head, 79 fps with six on screen.
  The turn is not cosmetic: a dead-on face gives the shape step no depth to read and comes back a
  flat sheet, which is what made every earlier attempt fail. The head hangs on `mixamorig:Head`,
  so nothing is re-skinned, and the borrowed head and crest are hidden once it lands. Placement is
  four numbers per fighter in `HEADS` (`src/lib/gods-army/assets.ts`), solved from what the game
  actually rendered so every head is 0.29 of its body's height instead of anywhere from 0.30 to
  0.35. Because Hunyuan3D made them, every one is `gated` — see "Warriors only where their licence
  allows". Source notes: `public/game-studio/assets/heads/NOTICE.txt`.

- **A sharpening pass** (2026-12-16) — a full-resolution contrast-adaptive sharpen on the arena
  camera at high quality, which is the half of AMD's FidelityFX worth having here. FSR proper
  renders the scene smaller and upscales it, trading the detail in a face for frames the game is
  not short of.

- **Poster bodies — the game's look** (2026-12-16) — tried first as a copy at
  `/apps/gods-army/poster`; the owner picked it over the old look the same day, so it is now
  `/apps/gods-army` itself and the copy's link redirects there. A fighter listed in
  `POSTER_BUILT` (`src/lib/gods-army/assets.ts`) is drawn **whole** from its own poster — head,
  fur, armour, wings and rifle in one rigged model — instead of a shared armoured frame wearing a
  head. **All 13 fighters have one** (built 2026-12-16). Built free on the PC, about 13 minutes a
  fighter: Flux 2 Klein redraws each poster as front
  and back sheets in a wide A-pose, Hunyuan3D-2mini shapes them, and `build_warriors.py` textures,
  rigs and animates them on the warriors' skeleton, so all 53 moves play. One command builds any
  list of fighters: `tools/game-qa/projects/gods-army/poster-body/run_all.sh <id>…` (the look of
  each fighter and side is in `looks.json` there). Each build prints an arm probe: lower-body
  vertices weighted to an arm bone stretch into strands when the arm moves (fallen bigfoot's right
  hand to its thigh, on the first drawing); `redo.sh <id> <side> <seed>` redraws that side and
  rebuilds. The rig fitter now also finds a short fighter's armpit (the gnome's arms never stood
  clear for 8% of its height). The bodies are about 13 MB a fighter, 173 MB in all; a match loads
  only the fighters in it. A poster body keeps its drawn colours (no
  signature tint), and gets no crest or separate head; its halo hangs above the model's own top.
  A fighter not built yet, and every visitor where Hunyuan3D models may not be shown, gets the old
  armoured soldier (`LookContext` "standard" in `src/components/gods-army/look.ts`). The frame is
  **upscaled with AMD FidelityFX Super Resolution 1**: the canvas is drawn at twice its CSS pixels
  and FSR renders the scene at two thirds of that, then upscales and sharpens.
- **Your fighter never blocks your aim** (2026-12-16) — running past cover or backing into a wall
  pulls the camera in, and a 3 m bear then stood over the crosshair. Each frame the line through
  the crosshair is tested against your own fighter; while it passes through, your fighter fades to
  a fifth (a blended copy of its materials is swapped in only then). Playtest: it happened in 7% of
  frames, every one now see-through.
- **Aim assist** (2026-12-16) — while you shoot or aim, the view eases sideways onto an enemy within
  about 8 degrees of the crosshair (never through cover: the lock needs a clear line), and a shot
  that would just miss is pulled onto the body: 4 degrees from the hip, 2 down the sights, more
  than bots get. Playtest hit rate went from 0-3% to 6%, with kills.
- **Fixed: four fighters had no body** (2026-12-16) — when a generated head landed, the code hid
  every mesh whose name contained "Helm"; the Paladin body's whole mesh is called
  `Paladin_J_Nordstrom_Helmet`, so the bear, bigfoot, gnome and rhino were a head floating over
  wings and a rifle. Only the node named exactly `Helm` is hidden now.

- **A real lobby anyone can join, and majority rules the start** (2026-12-16) — Willie's first
  question about his own copy was "I don't see a way for real people to play; this is just bots."
  Play with people now leads the Battle screen: **Open games** lists every room whose host is
  sitting in it, live, with host, mode, map, whether it is using bots and how full it is — one tap
  joins, no code needed; a room code and a join link still work for a private game. Rooms announce
  themselves over one shared Supabase presence channel (`gods-army:lobby`) that hosts track and
  browsers only read, so browsing the list never puts you in it, and a room whose host has gone
  quiet for two minutes drops off by itself. **Who you play against** is two large choices —
  *People and bots* (bots fill every empty seat, so a match starts at once) or *People only* (no
  bots; the teams are as big as the people present) — set by the host for the room and by you when
  playing alone. Starting is a show of hands, never the host's alone: everybody has the Start
  button, pressing it marks you ready for the whole room to see, and the match begins as soon as
  **half the room or more** has pressed it — 1 of 2, 2 of 3, 2 of 4. The host broadcasts the one
  start (it already runs the simulation) but has no veto, and a people-only match refuses to start
  with fewer than two people and says so on the button. Each round needs a fresh show of hands.
  Rules are pure and tested (`src/lib/gods-army/lobby.ts`, 15 tests).
- **Fixed: online rooms crashed the whole page** (2026-12-16) — found by opening one. `meId` was
  read one line above where it was created, and `const` is not hoisted, so the moment presence put
  anybody in the room — which is the first thing that happens, since it puts *you* in it — the
  screen fell over to "This page hit a problem". Online play could not be used at all.
- **Fixed: nobody could ever be ready** (2026-12-16) — Supabase presence keeps one entry per
  `track()` call and **appends**, so updating yourself leaves the first entry in place. Both
  readers took `[0]`, which is frozen at what you said when you joined: every vote was invisible
  and no match could have started. They read the newest entry now.

- **Talking to each other** — real chat, not the kill feed's canned lines. In the lobby a room has
  a log and a field with an Everyone / Team only switch; in a match, Enter opens a one-line field
  (Shift+Enter for everyone), lines fade off the left of the screen after nine seconds, and **V**
  opens a wheel of four calls — Enemy here, Need help, Pushing, Falling back — picked with 1-4 or
  a tap. It rides the room's own Supabase Realtime channel (`sendChat` in `net.ts`), so it needs
  no server of its own, and a team line is simply never sent to the other side rather than hidden
  on arrival. Rules and limits are pure (`src/lib/gods-army/chat.ts`): 140 characters, 5 messages
  per 6 seconds per player, 60 kept.

## Must keep working

- `node tools/client-export/gods-army/export.mjs <folder>` produces an app that passes
  `npx tsc --noEmit` and `npm test` with no edits; a new hub import in the game means adding that
  file to the export list, or the client copy stops building.
- Presence readers take the **newest** entry (`metas[metas.length - 1]`), never `[0]`: both the
  lobby list and the room's member list. Reading `[0]` silently freezes every player's state at the
  moment they joined.
- `meId` stays declared above every line that reads it in `GodsArmyApp.tsx`.
- The host re-announces its room only when the room actually changes, plus once every four
  minutes. Every `track()` APPENDS an entry that every browser then receives, so a fast heartbeat
  grows the payload all evening and becomes the lag it was meant to prevent.
- Half the room or more starts the match (`votesNeeded`), and the host never gets a veto.
- Picking a fighter in `POSTER_BUILT` deploys its poster body (`soldier:you` wears `WarriorAngel` /
  `WarriorDemon`); any fighter without one still gets its normal soldier, never a gap.
- `/apps/gods-army/poster` redirects to `/apps/gods-army`, keeping its query.
- Your own fighter goes see-through whenever it stands over the crosshair, and solid again after.
- The bear, bigfoot, gnome and rhino show their armoured body under their generated head.
- Visitors from the EU, the UK and South Korea must never be shown anything Hunyuan3D made — the
  two warriors and every generated head in `HEADS` (`territory.test.ts`); a failed region check
  means the borrowed head and the crest, never an error on screen.
- A generated head arrives after the body, so it is placed from the skull's position **at that
  moment**, never the one captured when the fighter was built. Using the stale one left the head
  hanging in the air several metres off its own shoulders.
- **While a field has the keyboard, the game must not.** `useControls` returns early when the
  event came from an input, textarea, select or anything editable. Without it, typing a chat line
  fired the ability, swapped the weapon and walked the player into a wall, and the letters never
  reached the box — "holding the left gate" arrived as "holingthlftgt".
- **1-4 mean a comms call only while the wheel is open**, and the press is stopped in the capture
  phase so the weapon handler never sees it. 1 and 2 are the weapon slots the rest of the time.
- **A team message never leaves for the other side.** `visibleTo` filters on arrival as a second
  line, but the first is that the other team's browser is never sent it at all.
- **The host you pick is the host you deploy in.** `skinFor` takes `state.youSide`; nothing may
  hard-code `"holy"` for your own fighter again. It did, and the Angel / Demon switch was a lie.
- Both sides stay opposite whichever host you join, and the enemy is never drawn as your own
  side (`spawn.test.ts`).
- **Your pick is the body you play.** The per-fighter soldier loads first; the two warriors are only
  the fallback when a fighter has no soldier or its soldier fails, and the animal model the fallback
  after that. Loading the warriors first is what made all thirteen the same figure once already.
- A soldier or warrior that fails to load falls back down that chain — the match never waits on it.
- Every fighter's colour comes from `signatureOf` in `roster.ts` and nowhere else: the armour, the
  name plate and the kill feed must never drift apart.
- Score limits are set from the measured pace, not from taste. Change how fast fighters meet (spawn
  pads, bot aggression, time to kill) and re-measure before leaving the limits alone.
- **The game works signed out and with no Supabase keys** — the record stays on the device, Profile
  says "Accounts are off on this server", the admin API answers 503 with a plain sentence, events are
  quietly not logged. Nothing about a match may wait on `/api/gods-army/me`.
- **The admin API refuses non-owners on the server** — middleware lets `/api/gods-army` through (the
  game's owner need not be the hub's), so `requireOwner()` in the route is the lock. Keep
  `src/app/api/gods-army/admin/route.test.ts` passing.
- A player must never be able to set their own `role` or `plan`: the migration's column grants leave
  them out of `authenticated`'s insert/update. Don't add a blanket `grant update` on the table.
- The server stores `sanitizeProfile(...)` of what the browser sent, never the raw body.
- **The sky is drawn from its own unprefiltered HDRI copy, never from `scene.environmentTexture`** —
  sharing that one is what produced the white-smear horizon, and it looks like fog rather than a bug.
- **A respawn pad is never inside the fight** — `spawnPad` must keep its distance and line-of-sight
  rejections, and must always return something (the far-pad fallback). `spawn.test.ts` holds both on
  every map, and that every pad can be walked off in both directions.
- Fighter outlines are off for your own fighter and scaled by `1 / scaleK`; a fixed world width makes
  the gnome look inked and the bigfoot look unmarked.
- The first sign-in must not lose a guest's grind (`pickSeed`), and must clear the guest copy so the
  next person on a shared computer does not inherit it.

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
- **Never call `Skeleton.returnToRest()`** on the Quaternius rigs — it folds the IK bones and the
  animals turn into sticks. Character GLBs must have `skin.skeleton` at the common root
  (`tools/game-qa/fix-skin-root.mjs`), or quadrupeds stand on their tails.
- One-shot presses (ability, jump) are cleared only after a sim step has seen them; at 100+ fps
  most frames run no 60 Hz step and clearing every frame dropped presses.
- In Squad Battle the kill that ends a round revives everyone at once; anything counting kills
  must count `deaths`, not `alive`.
- The playtest sweep (`tools/game-qa/playtest.mjs`, seven maps; `--warm api/gods-army/region` on a
  cold dev server) passes every check with no console
  errors, and the stand-in bodies stay marked as stand-ins in the manifest until they are replaced.

- `.ga-root` uses `overflow-x: clip`, never `hidden` — `hidden` makes it a scroll container and the
  pinned Battle bar silently stops sticking.
- **Your own wings fade to a third** so they never block the over-the-shoulder view — and the wing
  material must stay an alpha-blended COPY made for your fighter alone: shared and OPAQUE, the
  `visibility` that does the fading is silently ignored, which is how it broke once already.
- Wall collision: a fighter must never walk up or through a wall (the owner saw it once). Vault and
  climb only from Space at low cover / a ledge.
- A/D must strafe the way the screen says: at yaw 0 screen-right is -x in this right-handed scene.
- Soldier moves stay one file **per body** (`moves-<body>.glb`); never share one across bodies.
- **See-through meshes stay out of the SSAO geometry buffer** (`renderTransparentMeshes = false`):
  otherwise a zone's light column or a tracer is shaded as a solid wall and comes out black.
- Objective events name the side they are good for (taker, capturer, or the flag's owner on a drop or
  a return); the HUD colours them from that alone. Kills never score in an objective mode.
- Bots path with `nav.ts` only on the ground floor (`y < 1`); upper floors use the stairs logic.
- Only weighted animation loops run (rotation tracks + Hips position only) — running every clip at
  weight 0 made 46,686 animatables and halved the frame rate.

## Requested, not built yet

- **Put `RESEND_API_KEY` on the live Worker** — `npx wrangler secret put RESEND_API_KEY`. Everything
  else about mail is done (2026-12-14): bighomieai.com is a **verified** Resend sending domain, and the
  key is in the laptop's `.env.local`, so welcome and crew-invite mail sends from a local run. The
  Worker has `GODS_ARMY_OWNER_EMAILS` but not the Resend key, so live still logs "[would send]".
  DNS (Cloudflare): CNAME `send` → send.forge.rmta.net and `rsend` → rsend.forge.rmta.net, both DNS
  only, plus TXT `resend._domainkey`. The domain's **Zoho Mail** records — three MX, the SPF and
  `zmail._domainkey` — were left alone, and Resend's optional receiving MX was deliberately NOT added,
  because it would take over inbound mail for the domain.
- **Voice chat in a room.** Text chat and the call wheel are built; talking is not.
- **Real friends list.** Crew still shows the seeded demo friends; real friends/follows between
  accounts are not built. Faith is still earned in the browser (the match runs there), so a modified
  client can inflate its own Faith — the server only clamps and validates it.

- **MotionBricks moves.** Installed and runs on the 3050, but it outputs its own 30-joint skeleton
  with no exporter to Mixamo bones yet; the vault and climb use Mixamo clips until that retarget exists.

- **ElevenLabs support voice.** Needs an API key; nothing is wired yet.
- **The remaining maps from the brief**: Zoo variants, Island, Prison, Closed School, La La Land,
  Office, House, Submarine, Airplane, Halloween Theme Park day/night.
- **The rest of the 37-animal roster** — thirteen are built; eight helms come from stand-in animal
  heads (wolf → werewolf, panda → bear, raptor → mantis, bull → rhino, fox → tiger, deer → kangaroo,
  bird → penguin, goblin → gnome): no CC0 model of those animals exists.
- **From the visual QA (Game Studio issues):** a set-dressing pass so maps read as dense as the
  reference interiors; brighter night maps. Fort Zion and MegaMart got it (2026-12-15); the Zoo,
  Paradise, Woods, Halloween and the Alley have not. The Woods and Alley map cards still need a
  re-shoot (`tools/game-qa/projects/gods-army/map-cards.mjs --only woods,alley`; it timed out twice
  on a loaded laptop).
- **Search & Destroy and downed/revive** — from the brief's mode list; not built yet.
- **Creature motion** — wings that flap, tails, a quadruped gait; the warriors all use one biped set.
- **Tournaments.** The brackets were skipped at Willie's own pick; the money side stays out.

<!-- code:start -->
## From the code

_Rewritten by `npm run apps:records` from the source — do not edit by hand. `npm run check:records` fails when it is out of date._

### Where it lives

- Page `/apps/gods-army` — public
- Page `/apps/gods-army/poster` — public
- `src/app/api/gods-army/`
- `src/components/gods-army/`
- `src/lib/gods-army/`

### Sign-in & who can use it

- Needs a signed-in user (requireUser / auth.getUser) — `src/lib/gods-army/server/access.ts`
- Owner-only check (requireOwner / isOwner) — `src/app/api/gods-army/admin/route.ts`, `src/lib/gods-army/server/access.ts`, `src/lib/gods-army/server/store.ts`

### Server routes

| Methods | Route | Who can call it |
|---|---|---|
| GET POST | `/api/gods-army/admin` | public |
| POST | `/api/gods-army/events` | public |
| POST | `/api/gods-army/invite` | public |
| GET PUT | `/api/gods-army/me` | public |
| GET | `/api/gods-army/region` | public |

### Data & database rules

- Table `app_state` (public.app_state) · RLS on — used in `src/lib/gods-army/server/store.ts`
  - policy public.app_state · app_state_all — for all using (user_id = auth.uid()) with check (user_id = auth.uid())
- Table `gods_army_players` (public.gods_army_players) · RLS on — used in `src/lib/gods-army/server/access.ts`
  - policy public.gods_army_players · gods_army_players_own_insert — for insert to authenticated with check (user_id = auth.uid())
  - policy public.gods_army_players · gods_army_players_own_read — for select to authenticated using (user_id = auth.uid())
  - policy public.gods_army_players · gods_army_players_own_update — for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid())
- Saved data `gods-army:v1` — `src/lib/gods-army/profile.ts`

### Keys & outside services

- `EMAIL_FROM` — `src/lib/gods-army/server/mail.ts`
- `GODS_ARMY_EMAIL_FROM` — `src/lib/gods-army/server/mail.ts`
- `GODS_ARMY_OWNER_EMAILS` — `src/lib/gods-army/server/access.ts`
- `GODS_ARMY_SITE_URL` — `src/lib/gods-army/server/mail.ts`
- `HUB_OWNER_EMAILS` — `src/lib/gods-army/server/access.ts`
- `NEXT_PUBLIC_SITE_URL` — `src/lib/gods-army/server/mail.ts`
- `NEXT_PUBLIC_SUPABASE_URL` — `src/lib/gods-army/server/store.ts`
- `OPENROUTER_SITE_URL` — `src/lib/gods-army/server/mail.ts`
- `RESEND_API_KEY` — `src/lib/gods-army/server/mail.ts`
- `SUPABASE_SERVICE_ROLE_KEY` — `src/lib/gods-army/server/store.ts`

### Tests

- `src/app/api/gods-army/admin/route.test.ts`
- `src/lib/gods-army/account.test.ts`
- `src/lib/gods-army/bots.test.ts`
- `src/lib/gods-army/chat.test.ts`
- `src/lib/gods-army/engine.test.ts`
- `src/lib/gods-army/fort.test.ts`
- `src/lib/gods-army/lobby.test.ts`
- `src/lib/gods-army/objectives.test.ts`
- `src/lib/gods-army/spawn.test.ts`
- `src/lib/gods-army/territory.test.ts`
- `src/lib/gods-army/weapons.test.ts`
<!-- code:end -->
