# God's Army v2 — audit and implementation order

Date: 2026-12-12 · Owner brief: "substantially upgrade it until it feels like a professionally
developed multiplayer shooter", plus a reusable shooter standard for every future game.
Reference: `tools/game-qa/projects/gods-army/refs/v2/owner-reference.webp` (gitignored) — two
armored bear warriors, angel (white/gold/blue) and demon (black/red), the look the owner wants.

## 1. Architecture as it is (keep it — nothing here needs a rebuild)

| Layer | What it is | Where | Verdict |
|---|---|---|---|
| Engine | Pure TypeScript sim, fixed 60 Hz, deterministic seeded hash for spread/bots | `src/lib/gods-army/engine.ts` (1,365 lines, 933 lines of tests) | **Keep.** Clean, tested, renderer-agnostic. Extend, don't replace |
| Rendering | Babylon.js 9.39, right-handed, PBR, GLB soldiers, merged static map meshes | `src/components/gods-army/babylon/` (`world.ts`, `soldier.ts`, `fighters.ts`, `fx.ts`, `rig.ts`) | **Keep.** Right engine for the browser; ~60–84 fps on an RTX 3050 laptop |
| Multiplayer | Host-authoritative over Supabase Realtime broadcast: host runs the one sim, clients send `Input`, host broadcasts trimmed `Snapshot`s; host migrates on leave | `src/lib/gods-army/net.ts`, `useMatch.ts` | **Keep the model.** Server-authoritative in the sense that matters (one sim decides every hit). Missing: client prediction/interpolation, input sequence numbers, rejoin into a running match |
| Controller | Third-person over-shoulder boom, mouse look under pointer lock, WASD, sprint, crouch, jump, mantle, vault, step-up; touch sticks | `rig.ts`, `BabylonArena.tsx` | Works (14/14 playtest). Missing: slide, ladders, peek/lean, drop-down intent |
| Animation | 53 Mixamo moves retargeted per body in Blender; weighted loops + upper-body mask overlays | `tools/game-qa/projects/gods-army/blender/`, `soldier.ts` | Pipeline is good. **The bodies on it are the problem** (below) |
| Weapons | One weapon per fighter: damage, fireRate, range, magazine, reload; projectile shots; fixed ±0.035 rad hashed spread | `roster.ts`, `engine.ts` `stepMatch` | **Weakest system.** No weapon classes, no recoil, no movement/ADS spread, no headshots (the `crit` flag exists but nothing sets it), no switching |
| Map | 6 maps as pure data: flat floor + axis-aligned boxes (`Block` with `h`), 8 block kinds | `maps.ts` | Single storey only. No floors, ramps, stairs, interiors, ladders. `floorAt` already supports standing on top of boxes, so multi-level is an **extension**, not a rewrite |
| UI | React overlay HUD, lobby panels, deploy and result screens; Magic UI components | `MatchHud.tsx`, `Panels.tsx`, `DeployScreen.tsx`, `ResultScreen.tsx` | Solid base. Missing: chat, pings, team status, match intro, MVP |
| Audio | Procedural WebAudio blips and noise, user's own music track | `sound.ts` (168 lines) | Placeholder-grade. No samples, no spatial audio, no footsteps |
| Asset pipeline | Headless Blender 5.2 scripts → GLB in `public/game-studio/assets/soldiers/`; Mixamo FBX gitignored | `tools/game-qa/projects/gods-army/blender/` | Good and reproducible |
| QA | Headless Chrome playtest (14 checks, fps, draw calls, recording); jury for the pages | `tools/game-qa/playtest.mjs` | Good. Needs shooter-specific checks (below) |

## 2. Inventory — existing features (must keep working)

Modes FFA · 3v3 · 4v4 · Team Up Adventure · Offer You Can't Refuse · Squad. Six maps (MegaMart,
Zoo, Paradise, Woods, Halloween, Alley) with gimmicks. 14 abilities. Faction Vision (your side
sees angels, the other side demons). Bots with line of sight and lock-on. Spawn shield. Kill
feed, damage pops, hit sparks. Faith economy, unlocks, profile saved. Lobby with real map
stills, sticky Battle bar. Custom-music panel. Vault, mantle, step-up, jump, crouch, sprint.
Camera boom collision. Online rooms when Supabase is configured; bots fill otherwise.

## 3. What is weak, by the owner's parts

| Part | Finding | Severity |
|---|---|---|
| 2 Characters | Mixamo knight/paladin bodies wearing low-poly Quaternius animal-head helms, flat procedural wings, box rifle. Owner: "super lame" next to the reference | **Critical — first** |
| 3 Map | Flat boxes on a plane; no buildings you enter, no second floor, no rooftop, no sniper perch | High |
| 4 Combat | One gun each, no classes, no recoil/ADS/headshots/switching, procedural sound | High |
| 5 Movement | No slide, ladder, lean; landing/stop transitions absent; no foot-speed matching check | Medium |
| 6 Comms | No chat, no pings, no voice. Voice must NOT be faked | Medium |
| 7 Modes | No CTF / Domination / S&D; no killcam, spectator, downed/revive | Medium |
| 8 Presentation | No match intro or MVP; lobby is good | Medium |
| 9 Graphics | Untextured grey cover, flat player disc, smoke-blob sky artifact | Medium |
| 10 Sound | Blips only | Medium |
| 11 Perf | 60–84 fps, p5 26 on Woods; draw calls 186–479 | OK — guard it |

## 4. Implementation order (the owner's priority, with dependencies)

1. **Characters** — new Angel and Demon warriors from concept → mesh → rig → the existing 53
   retargeted moves; wings and weapon as separate meshes on bones so they move with the body.
   Route chosen by the owner 2026-12-12: free local image→3D (Flux 2 sheets on WanGP →
   Hunyuan3D-2 on the PC → Blender clean-up → Mixamo auto-rig in the owner's browser).
2. **Shooter standard + scorecard** in Game Studio (reusable, theme-free) — written alongside
   step 1 so every later step is scored against it.
3. **Map** — multi-level industrial complex: extend `Block` with `base` (bottom height) so floors,
   roofs, catwalks and stairs are boxes the sim already understands; ladders as a block kind.
4. **Combat** — weapon classes (AR, SMG, shotgun, sniper, pistol, heavy) as data, recoil and
   spread model, headshot hit zone, two-weapon switching, ADS.
5. **Movement** — slide, ladder, lean; land/stop one-shots.
6. **Comms** — team text chat over the existing Realtime channel (+ mute/report), pings.
   Voice only if a real WebRTC path is wired; otherwise not shown.
7. **Presentation** — match intro lineup + countdown, MVP + XP on the result screen.
8. **Modes/features** — Domination, CTF, S&D; downed/revive; killcam.
9. **Sound/visual polish, performance** — sampled audio, spatial panning, textures, LODs.

Ship-first: steps 1–2 land in this session and are playable; 3–9 are filed as Backlog cards for
the 24/7 agents with this document as the brief.
