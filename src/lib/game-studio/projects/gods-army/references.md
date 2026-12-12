# God's Army (Son of the Highest) — original references

The client's own words and the gameplay footage the game is built against. This file is the
source of truth for "what did Willie actually ask for, and what does the footage show".
Nothing here is edited down: the brief is copied exactly, including parts that were later
changed or not built (see Notes for where those decisions are recorded — they are NOT marked
here).

- Local footage (gitignored, client's material — never commit): `tools/game-qa/projects/gods-army/refs/ref-1.mp4`, `ref-2.mp4`, `ref-3.mp4`
- Frames: `tools/game-qa/projects/gods-army/refs/ref-N/frames/` (`tNNN.jpg` one per second, `scene-SSS.SS.jpg` scene changes)
- Shot list: `tools/game-qa/projects/gods-army/refs/shots.json`

## Client brief (verbatim)

The owner's first message of the build session, exactly as sent (the client is Willie; the owner
relayed it). Typos and spacing are the original's.

```text
can u make a video game for my client his name is willie. . here is videos of how the gameplay should look like. u can change how the charcters look they should be cooler and like my characters i name in the prompt.. 

<pasted_content id="d67e">
Here is the updated, comprehensive prompt with the new details from the latest image integrated into the correct sections:

***

**Game Title:** God's Army (Son of the Highest)
**Genre:** Online Multiplayer Shooter / Battle Arena
**Inspiration:** Mech Arena (but with animals instead of robots)

**Core Concept & Visual Style:**
Create an online multiplayer shooter similar to Mech Arena. The core visual mechanic is that characters appear **angelic and holy to their own teammates**, but appear as **demonic versions** of themselves to the opposing team. Players should be able to design/customize their animal characters similar to how mechs are customized in Mech Arena. Weapons and mechs/characters do not level up like in Mech Arena.

**Monetization & Modes:**
*   Include a tournament system where players can win real money (tiers: $1, $5, $10, $20).
*   **Game Modes:**
    *   Free for All
    *   Team Up Adventure Mode
    *   3v3 & 4v4 Standard Matches
    *   "Offer You Can't Refuse" Mode (Special/Hardcore mode)
*   Allow users to use their own music in the game.

**Menus & UI Features:**
Keep the following screens/features: Profile screen, Objective screen, Gear hub, Shop, Squad presets, Choose Teammates, Battle, Chat, Friends list, Crew. Add a toggle to turn invites on/off to play specifically with friends.
*   **Tie Breaker:** When a match ends in a tie, display the text **"Plot Twist"** instead of "Round Draw."
*   **Defeat Screen:** When the game says "Defeat," it will show an image of feet.
*   **Support:** Use ElevenLabs AI for customer support/voice interactions.

**Maps:**
*   Paradise
*   Zoo
*   Island
*   Prison
*   Closed School
*   La La Land
*   **Walmart:** A closed Walmart map that is dim inside (like it's dark outside). Feature: Whenever somebody dies in an aisle, an intercom announcement plays saying "Clean up in aisle [X]" (matching the specific aisle they died in).
*   Office (Day & Night cycle)
*   House (Day & Night cycle)
*   Woods (Night only)
*   Submarine (in the ocean)
*   Airplane (flying, Day & Night cycle)
*   Halloween Theme Park
*   Alley (Night only)

**Characters (Animals/Creatures):**
Pig, Whale, Great White Shark, Bear, Wolf, Werewolf, Bigfoot, Alien, Myself (custom avatar), Frog, Horse, Duck, Hamster, Rat, Ferret, Mouse, Fish, Starfish, Penguin, Polar Bear, Tiger, Lion, Rhino, Jigsaw (from Saw), Elephant, Ostrich, Purple Dangerous Bird (looks like an ostrich), Praying Mantis, Tarantula, Kangaroo, Gnome, Chihuahua, Piranha, Tree (with branches for arms), Angel (floats, special ability is flying), Robot (like Mech Arena), Giant Demon Bat (size of a buffalo).
*Note: Make it so players can name each individual character. Some characters should be earned or bought.*

**Special Character - Jesus:**
Include Jesus exactly as described in Revelation: holding a 2-edged sword with fire in his eyes. **Visual Mechanic:** When a player picks Jesus, their teammates see Jesus, but the opposite team sees Satan.

**Character Names / Puns:**
Bad Dog, ICU, Mary Holiday, Mary Christmas, Surgery, Chill Pill, Boo Boo the Fool (outfit), Homie the Clown (outfit), Love Bug, African Booty Scratcher, Butter Face, Justin Case, Scott Free, Lala Land, Mechdonalds, Mickey Deez, Waist of Time, Yellow Fellow, Munny Hunny, Plot Twist, Holy Macro, The Percolator, The Purvinator, Concentration.

**Abilities:**
Include unique abilities for characters. Example: One ability slows down time for everyone else (Matrix style).

**Audio & Kill Messages:**
*   Intro/Voice line: "You wanna play a game?" (Saw reference).
*   Music: "Lettuce pray my (BEEP)" and 2pac "Hail Mary".
*   **Kill Feed Messages:** When people get killed, random phrases should appear/say: INCREDIBLE, EXCELLENT, ELIMINATION, HA HA HA HA, MY BAD, Ooooo, Do you Forgive Me Bitch (Ann), HUMILIATION, TERRIFYING.
</pasted_content id="d67e">

  ..https://www.tiktok.com/t/ZPNWB76kX/

https://www.tiktok.com/t/ZT5YWMSvc/

https://www.tiktok.com/t/ZT5Y7DybP/
```

## Reference videos

All three are TikTok Live highlight clips posted by the client's own account
(`@beatv.willie`) — real Mech Arena matches with **WILLIE** in the kill feed and on the MVP podium.

| # | Link | TikTok id | Caption | Duration | Source size |
|---|---|---|---|---|---|
| ref-1 | https://www.tiktok.com/t/ZPNWB76kX/ | 7556782165028048142 | `#tiktoklive #livehighlights  #MechArena` | 19.0 s | 576×1024 portrait; game picture is a 576×268 band |
| ref-2 | https://www.tiktok.com/t/ZT5YWMSvc/ | 7557855126828961037 | `#tiktoklive #livehighlights  #MechArena #Gameplay #Gaming` | 114.0 s | 1280×576 landscape (2.22:1 phone) |
| ref-3 | https://www.tiktok.com/t/ZT5Y7DybP/ | 7558953408502320397 | `#tiktoklive #livehighlights #OctoberTrendingSound #October #Halloween ` | 67.0 s | 576×1024 portrait; game band 576×262; a "Halloween" text overlay covers the top bar |

### What the video-analysis tool returned (verbatim)

The `video-analyzer` MCP was called on every link and **returned no analysis** — it only
accepts YouTube URLs. The calls and their full results, exactly:

**Call 1** (2026-12-10T14:04:32.324Z) — `mcp__video-analyzer__analyze_video` on ref-1, wrong argument name:

```json
{
  "video_url": "https://www.tiktok.com/t/ZPNWB76kX/",
  "prompt": "This is gameplay reference for a game I'm building. Describe exactly: the camera view (first person / third person / top-down / isometric), the HUD layout (where health, ammo, minimap, scoreboard, ability buttons sit), the control scheme visible on screen (twin sticks? buttons?), how characters/mechs look and move, the arena/map layout, what the kill feed and scoreboard look like, match timer, and the overall visual style (colours, lighting, UI chrome). Be concrete and detailed — I need to recreate this look."
}
```

Result:

```text
{"error":"Both url and prompt are required"}

This tool's input schema was not in your prompt when you called it. The input schema is: {"type":"object","properties":{"url":{"type":"string","description":"YouTube video URL"},"prompt":{"type":"string","description":"What to analyze or ask about the video"}},"required":["url","prompt"]}
If your input does not match this schema, correct it and call the tool again. If it matches, the error above has another cause. If the corrected call fails the same way, call ToolSearch with query "select:mcp__video-analyzer__analyze_video" to load the tool, then call it again.
```

**Call 2** (2026-12-10T14:04:47.830Z) — ref-1:

```json
{
  "url": "https://www.tiktok.com/t/ZPNWB76kX/",
  "prompt": "This is gameplay reference for a game I'm building. Describe exactly: the camera view (first person / third person / top-down / isometric), the HUD layout (where health, ammo, minimap, scoreboard, ability buttons sit), the on-screen control scheme (twin sticks? buttons? auto-aim?), how the characters/mechs look and move, the arena layout and cover, the kill feed and scoreboard, the match timer, and the overall visual style (colours, lighting, UI chrome). Be concrete and detailed — I need to recreate this look and feel."
}
```

Result:

```text
{"error":"Invalid YouTube URL: https://www.tiktok.com/t/ZPNWB76kX/"}
```

**Call 3** (2026-12-10T14:04:49.894Z) — ref-2:

```json
{
  "url": "https://www.tiktok.com/t/ZT5YWMSvc/",
  "prompt": "This is gameplay reference for a game I'm building. Describe exactly: camera view, HUD layout (health, ammo, minimap, scoreboard, ability buttons), on-screen controls, how characters move and shoot, arena layout, kill feed / scoreboard, match timer, menus if shown, and the overall visual style. Be concrete and detailed — I need to recreate this."
}
```

Result:

```text
{"error":"Invalid YouTube URL: https://www.tiktok.com/t/ZT5YWMSvc/"}
```

**Call 4** (2026-12-10T14:04:51.400Z) — ref-3:

```json
{
  "url": "https://www.tiktok.com/t/ZT5Y7DybP/",
  "prompt": "This is gameplay reference for a game I'm building. Describe exactly: camera view, HUD layout (health, ammo, minimap, scoreboard, ability buttons), on-screen controls, how characters move and shoot, arena layout, kill feed / scoreboard, match timer, menus if shown, and the overall visual style. Be concrete and detailed — I need to recreate this."
}
```

Result:

```text
{"error":"Invalid YouTube URL: https://www.tiktok.com/t/ZT5Y7DybP/"}
```

No `watch.mjs` run was made in that session. The clips were instead downloaded with yt-dlp,
turned into ffmpeg contact sheets (one 3×2, 3×4 and 3×3 grid per clip, plus one full-size HUD
frame from ref-2 at 36 s) and read as images. The only written breakdown that came out of that
look is the following, verbatim.

### Written breakdown from the original session (verbatim)

Assistant message, 2026-12-10T14:07:06.110Z:

> Reference is clear — this is Mech Arena footage (Willie's own matches: his name's in the kill feed). I've got the exact HUD: top-center team pip bar + timer + kill score, top-right kill feed, left thumbstick, right aim/weapon/ability circles, bottom health bar, "Deploying" ring, DOUBLE KILL callouts, MVP podium.
> 
> Here's the spec before any code.

From the session's compaction summary (written by the same session, verbatim):

> **(a) video-analyzer MCP rejected TikTok URLs** — `analyze_video` first failed with `"Both url and prompt are required"` (schema uses `url`, not `video_url`), then `"Invalid YouTube URL"` for all three links. **Fix:** downloaded the clips with `python -m yt_dlp` into the scratchpad, built ffmpeg contact sheets (`gridA/B/C.png`) and a full-size HUD frame, and read them as images. Confirmed the reference is Mech Arena with **Willie's own name in the kill feed**, and captured the exact HUD: top-centre team pips + timer + kill score, top-right kill feed, top-left radar, left thumbstick, right aim/weapon/ability circles, bottom health bar, "Deploying" ring, DOUBLE KILL / GHOST callouts, MVP podium, map-name banner, floating damage numbers.

> **(j) Radar drew everyone at absolute map coords translated to centre while "you" sat at the centre** — inconsistent. **Fix:** rewrote `drawRadar` as a north-up whole-map minimap (matching the reference), with `px()`/`py()` helpers, enemies shown only when a teammate is within 26 units, and the player as a rotating gold triangle at their true map position.

> - **Reference acquisition** — worked around the YouTube-only video MCP via yt-dlp + ffmpeg contact sheets; identified the game as Mech Arena and extracted the full HUD grammar from Willie's own footage.

> `SEED_FRIENDS` (WILLIE, whoo_tang, Forestreeves, 1TypeUDie, ThatBeMii, FlatDollars, RocketBoy, ScareCrow — names lifted from the reference footage)

Per-video detail was never written down in that session (the image reads left no text), so
the per-video breakdown below is new — written 2026-12-10 from the re-downloaded footage.

### ref-1 — https://www.tiktok.com/t/ZPNWB76kX/ (19 s)

Mode: **Control** — beacons A–E in the top bar, a point score that ticks up (60 → 67 vs 15 → 18)
and a ~3:05 timer counting down. Map: a bright **snowy sci-fi base** — white pillars and wall
panels, copper/orange roof beams, an icy floor.

- 0–1 s: **deploy screen** — "Select a Mech and a Spawn Point", "Select Mech", five mech cards
  across the bottom (three destroyed: red with an X), a spawn/beacon map in the top-right.
- 2–3 s: "**Deploying**" glowing ring over a dimmed high view of the spawn pad.
- 4 s: spawns inside a blue spawn-protection bubble; full HUD appears.
- 7 s: walks toward a capture beacon (vertical light beam); red **lock-on corner brackets** on
  enemy GinaKrog at **39m**; kill feed top-right includes WILLIE and "captured Control Point B".
- 9 s: uses a wedge ramp as cover; enemy on a ledge with nameplate + HP bar.
- 11 s: **ability** — a translucent blue hexagonal shield wall raised in front of the mech.
- 16–17 s: fires — orange flame/laser streams from both arms, smoke and debris on hit.

### ref-2 — https://www.tiktok.com/t/ZT5YWMSvc/ (114 s)

Mode: **round-based team deathmatch, best of three** — kill score (skull icon) + a short round
timer; ROUND 1 → "ROUND WON 1–0" → ROUND 2 on map **GROUND ZERO**. Map: a dark sci-fi
industrial interior — red and white armour-plate walls, teal glass, crates, "DANGER" stencils.

- 0–1 s: "Deploying" ring, then spawn inside a **purple glass capsule** (spawn shield).
- 6–12 s: purple electric aura on the mech (an active ability) while the cooldown ring counts 12 → 6.
- 13–14 s: fires on ITypeUDie at 15m — orange lock-on ring, floating damage number **24.4k**,
  "RELOADING" tag beside the reticle, a yellow electric explosion.
- 15–17 s: **REVENGE** "Your Mech successfully avenged". 18–20 s: **DOUBLE KILL** "2 kills within a short period".
- 21–25 s: takes acid/explosive damage, HP 204.5k → 50k.
- 26–27 s: **death** — red band "ELIMINATED BY ITypeUDie / KILLING SPREE 3 kills in a row" and a
  quick-chat **emote wheel** (Avenged!, Haha!, Angry!, Nice shot!).
- 28–31 s: **killer card** on the left (pilot Maverick Lvl 7; mech Orion HP 108,410; weapons
  Continuum 10 dmg 6,932 and EM Rifle 8 dmg 42,208; four empty module slots), "Report Cheater",
  camera spectates the killer, "**Deploying in… 3 / 2 / 1**" box bottom-right.
- 32–35 s: ROUND 1 re-deploy — pick a mech (check mark), then "**Select Point**" on a hex spawn
  map; then Deploying.
- 36–52 s: spawn in a gold capsule; **ASSIST** callout; per-arm **ammo counters** either side of
  the mech; both arms "RELOADING"; teammate quick-chat "WILLIE Nice!" on the left; timer hits 0:00 at 19–10.
- 53–55 s: "**ROUND WON** 1 | 0" banner with round pips.
- 56–60 s: ROUND 2 deploy screen, "Map GROUND ZERO", all five mechs available again.
- 61–113 s: round 2 — "ROUND 2" slab banner, green cluster missiles, a **golden dome shield**
  ability (86–89 s), **KILLING SPREE**, **HUMILIATION**, **DOUBLE KILL**, then
  "ELIMINATED BY RocketBoy".

### ref-3 — https://www.tiktok.com/t/ZT5Y7DybP/ (67 s)

Mode: the same round-based deathmatch, ending **VICTORY 2–0** and the **MVP podium**. Map: the
same red/white interior family ("ZONE 03" signage).

- 0–13 s: purple aura and cooldown 11 → 1, firing, RELOADING, damage numbers (8k, 48.7k), a kill skull.
- 17 s: "**IN RANGE**" tag under the reticle.
- 23–24 s: **GHOST** "2 kills from behind". 27–28 s: KILLING SPREE. 30–31 s: DOUBLE KILL (HP down to 2.4k).
- 32–37 s: ELIMINATED BY Tx z pekel → killer card (G-Lock Lvl 5; Tengu HP 166,448; Revoker 10
  dmg 13,023; Revoker 6 dmg 7,814) → Deploying in 3…0.
- 38–40 s: ROUND 2 Select Mech (two destroyed) → Deploying → gold spawn capsule.
- 48–49 s: "**VICTORY** / ROUND WON 2 | 0".
- 51–58 s: held post-match frame.
- 59–66 s: "**MVP**" — the MVP's mech walks out, then a three-mech **podium**: WILLIE (silver/blue
  banner, left), Forestreeves (gold, centre, MVP), whoo_tang (bronze, right), with stat chips
  and medal rows under each.

## What the footage actually shows

Read from the frames (`refs/ref-N/frames/`), not from memory of Mech Arena.

**Camera**
- Third person, **directly behind the mech, not offset to a shoulder**. The mech sits
  bottom-centre: its top edge is ~55–62 % of the way down the screen and it spans ~22–28 % of
  the screen width, so it is big and close.
- Camera height ≈ 1.2–1.5 mech heights above the ground, pitched slightly down; the horizon sits
  ~40–45 % down the screen. The aim reticle is at screen centre, just above the mech's head, so
  you look over the top of your own mech, not past its shoulder.
- Wide FOV feel on a 2.2:1 phone screen (roughly 75–85° horizontal); corridors read deep, and
  enemies 40–80 m away are small but carry nameplates.
- Shake cannot be judged from 1 fps stills; what is visible is hits drawn as sparks, smoke and flashes rather than
  screen-wide effects. Death switches to a spectate-the-killer view.

**Movement**
- **Tanky mech walk**: steady, weighty, moderate speed; no sprint state visible in any clip.
  Strafing around cover and backing up while firing is the typical motion.
- No double-jump or dodge-roll is visible. Some mechs show a **boost/jump** button (small chevron
  button beside the move stick). No dash is visible.

**Firing**
- A big **crosshair fire button** on the right; firing comes from both arms at once (per-arm
  weapons). Each arm has its own **ammo counter with a reload arc** shown beside the mech near
  the bottom (e.g. 31 / 31, 15 / 15), and a "**RELOADING**" tag appears next to the reticle.
- Targeting is **soft lock-on**: an orange ring or red **corner brackets** snap onto the enemy in
  front of you, with distance ("39m", "79m"), the enemy's nameplate and HP bar, and an
  "**IN RANGE**" tag. Floating **damage numbers** (24.4k, 48.7k) pop off the target; a red skull
  marks the kill. This reads as aim-assist/auto-target, not free precision aim.
- HP values are large (100k–210k) and damage is in thousands — numbers are part of the feel.

**Abilities**
- One ability button with a **cooldown ring that shows the seconds remaining** (12 → 1) in the
  top-right of the control cluster, turning into a glyph when ready.
- Seen in use: a blue **hexagonal energy-shield wall** in front of the mech (ref-1, 11 s), a
  **golden dome shield** around the mech (ref-2, 86–89 s), a **purple electric aura** (ref-2/3),
  and enemy **green cluster missiles**, acid splashes, snowflake (freeze) markers.
- Spawn protection is a translucent **capsule** (purple or gold) around the mech for the first
  second or two.

**HUD layout (positions on a landscape phone)**
- Top-centre: team bar — ally pips (blue) left, enemy pips (red) right, timer in the middle and
  the score under it (Control: beacons A–E + point totals; Deathmatch: kills with a skull).
- Top-left: settings cog, player chip (avatar, followers, chat count), **minimap** (blue
  octagon/hex map with team dots and beacons), an eye (spectate/vision) icon.
- Top-right: **kill feed**, 3–4 lines, "Killer ⟶ Victim" with a weapon icon; team-coloured names.
- Left: a large translucent **move stick** bottom-left and a smaller chevron (boost/jump) button above it.
- Right cluster, top to bottom: ability cooldown ring, skill button (wing/claw icon), the large
  **fire** button (crosshair), an "**Empty**" slot (unfilled ability/consumable), a mech/pilot
  button, and a chat button bottom-right corner.
- Bottom-centre: **pilot portrait** + long green **health bar** with the HP value (e.g. 204.5k),
  two weapon-group chips just above it.
- Centre: reticle, status icons (armour / skull / snowflake), and the big callouts.
- Callouts (centre, under the reticle, medal icon + title + one-line explanation): **DOUBLE KILL**
  "2 kills within a short period", **KILLING SPREE** "3 kills in a row", **REVENGE** "Your Mech
  successfully avenged", **GHOST** "2 kills from behind", **HUMILIATION** "<name> killed 2x",
  **ASSIST**.

**Deploy / spawn screen**
- Full-screen over the dimmed map: "ROUND N", warning-triangle line "Select a Mech and a Spawn
  Point", map name for the round ("Map GROUND ZERO").
- Five tall **mech cards** across the bottom, each with the pilot portrait on a banner at its
  left and module/weapon chips under it; destroyed mechs turn **red with a big X** and cannot be
  picked again that round. Selected card gets a check-mark circle.
- Top-right: the **spawn map** (blue octagon with hex spawn points); after picking a mech the
  label changes to "**Select Point**".
- Then the "**Deploying**" ring, then a spawn capsule.

**Match flow**
- Deploy → fight → die → red "ELIMINATED BY <name>" band (+ the killer's streak) and an emote
  wheel → **killer card** + Report Cheater + spectate + "Deploying in 3…" → re-deploy with a
  different mech (each mech is one life per round) → round timer ends → "**ROUND WON** a | b"
  with round pips → next round on a named map → **VICTORY** → held frame → "**MVP**" walk-out
  → three-mech **podium** (2nd left, MVP centre, 3rd right) with stats.
- ref-1 shows the other mode: **Control** (capture beacons A–E, points tick up, ~3-minute timer).

**Environment**
- Two looks: a bright **snowy outdoor base** (white composite panels, copper beams, ice, soft
  daylight, bloom on light beams) and a dark **industrial space-station interior** (red/white
  armour-plate walls, teal glass windows, black metal, emissive red and green strips, stencilled
  "DANGER" / "ZONE 03" / "PLATFORM" signage).
- Materials read as clean PBR: painted metal with edge wear, glossy glass, emissive panels;
  lighting is high-contrast with coloured accents.
- **Scale**: cover props are big relative to the fighters — pillars and wall panels are about
  2× a mech's height, crates roughly one mech tall, doorways ~1.5–2 mechs tall, corridors 3–5
  mechs wide. Mechs are chunky, wide-shouldered, with glowing orange/yellow vents.

## Notes

- Source transcript: `C:\Users\honey\.claude\projects\C--Users-honey-Projects-ultimate-assistant-os\0b75257b-3004-4154-9eac-cb1938d3d736.jsonl`
  (session `0b75257b-3004-4154-9eac-cb1938d3d736`). Brief: transcript line 10, sent 2026-12-10T14:03:45.408Z
  (2026-12-10). Analysis calls: lines 74, 84–86; results 78, 87, 89, 91. Written breakdown: line
  222; compaction summary: line 1180.
- The original session's downloads and contact sheets lived only in that session's scratchpad.
  They were re-downloaded for this file on 2026-12-10 with the `link-to-video` skill
  (`~/.claude/skills/link-to-video/scripts/grab.mjs`, via yt-dlp) — same TikTok ids, same byte sizes.
- Decisions about what was built differently from the brief (tournaments skipped, renamed
  Walmart/Jigsaw, one name left out, ElevenLabs needing a key) are in `docs/apps/gods-army.md` and
  the session's spec message, not here. This file keeps the client's request whole.
- Frames: ref-1 19 per-second + 6 scene-change; ref-2 114 + 15; ref-3 67 + 7. Portrait clips were
  cropped to the game picture before scaling to 960 px wide; ref-2 frames are 960×432.
