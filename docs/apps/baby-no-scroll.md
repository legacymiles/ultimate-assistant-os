# Baby No Scroll

Route: `/apps/baby-no-scroll` · Category: Apps · Live

Record reviewed: 2026-12-28

> **This file is the truth about this app.** Read it before changing the app and update it in the
> same commit. Everything above the "From the code" block is written by hand and kept; that block
> is rewritten from the code by `npm run apps:records`, and `npm run check:records` (part of
> `npm run verify`) fails when it is stale. Edit prompt: `npm run change-it -- baby-no-scroll "what to change"`.

## What it does

**Since 2026-12-14 the app opens on the Kids Arcade welcome screen**: a parent picks who is playing — Babies 0–1, Toddlers 1–3 or Kids 3–6 — optionally types the child's name and adds their photo, sets the parent password if there is none, and presses Let's play. The screen then locks onto a whole arcade for that age: a storefront of animated game posters with a huge START GAME, 31 games across the three shelves, the child's own bobblehead character (their photo, or a drawn kid or animal) wearing outfits, hats and accessories they unlock with stars, a crowned dancing celebration on every win, levels that adapt, and stickers. The parent's console (YouTube, one game, the lock) is one button away. The original description follows.

A child lock for a screen you are about to put in a small pair of hands. Pick a YouTube video or playlist, or one of eleven games, set a password, press Hand it over, and that one thing fills the screen with everything else taken away: no scrolling, no bouncing, no pinch, no pull-to-refresh, no long-press menus, no keyboard, no back gesture, and over a video no YouTube controls, no channel link and no wall of other videos at the end. The way back out is the parent's password: a dull steel key in a corner that must be pressed and held for over a second (a baby slaps, a baby does not press and wait), then a number pad the app draws itself, so the phone's own keyboard never opens. Three wrong tries and the pad makes you wait, longer each time, and it closes itself if left alone. The padlock is what a new install starts with, and parents who prefer no password keep it. It opens only by being dragged an angle across two edges of the screen: along a line of widely spaced dots to the next corner, then a right-angle turn and along a second line of dots to the corner opposite. The dots have to be followed within a fingertip and nothing lights up on the way — no line fills, nothing glows, so the screen never demonstrates the gesture to whoever is watching. Stray off the dots, or let go anywhere along the way, and the lock goes straight back to its corner. A baby's thumb travels one way and stops, so it gets nowhere; a parent who knows the shape does it in a second. The games are built for a hand that cannot aim and every touch is correct: a racing sky of glossy balloons whose pops climb a musical scale, with gold balloons that set off fireworks and rainbow ones that split into a flock; a Musical Playroom with a toy shelf of six instruments (piano, xylophone, drums, harp, bells, bongos), one big instrument on screen at a time, all tuned so no mashing sounds wrong; rainbow soap bubbles; fireworks that launch to wherever a finger lands; squishy jelly friends with faces that wobble and bounce; a fish tank to feed; a toy-town road of beeping vehicles; peekaboo animals hiding in a meadow; neon finger paint that sings as it moves; eggs to crack open; and Silly faces, a Snapchat-style magic mirror where the front camera puts puppy ears, a crown or a lion's mane on the face it sees (tracked with jeeliz FaceFilter), a swipe changes the lens and an open mouth sets off its trick, every lens is named out loud as it lands and a pulled face earns praise by name — the picture never leaves the device, and with no camera the child's own bobblehead wears the lenses instead. Everything is drawn on a canvas at 60fps and every sound is synthesised in the browser, so there is nothing to download and it works on a plane. It is honest about its ceiling: a web page cannot disable a home button, so the setup screen tells you to install it and put Guided Access or Screen Pinning underneath it for a device you actually walk away from.

## Features

- **Welcome screen** (`arcade/AgeSelect.tsx`) — "Who's playing today?": Feature Rail, the child card (name, optional photo with drag + zoom crop into a circle, Remove photo; the photo is shrunk to a 320 px JPEG in the browser and kept only in this device's localStorage — never synced, never uploaded), three animated age cards, an inline parent-password setup when none is set, and one huge Let's play — a full-width, 96px-tall violet (#7455f5) pill with a 32px label and a 40px play icon. It stays disabled until an age is picked ("Pick an age first") and a parent password is set ("Set a password first"), then it hands the screen to the arcade. `?mode=youtube|games` still opens the console directly.
- **Kids Arcade** (`arcade/Arcade.tsx`) — the child's side of the lock. Library: their character chip, a star counter (Magic UI NumberTicker), a Feature Rail (Play · Dress up · Stickers), a hero poster with START GAME (Magic UI BorderBeam), a shelf of animated canvas posters with New / Star game ribbons and the level, and a progress bar to the next unlock. Games starring the child open a Ready screen first (dress up, pick the car and track, GO!). **Since 2026-12-15 the only way out of a game or the arcade is the parent's lock in a corner** — whichever one the parent chose, the swipe lock by default (owner: "it should only be the lock like before"). The top-centre "Hold for games" bubble is gone; in its place sits the child's own face and name as a badge that nothing can press. The arcade no longer forces a password on a parent who picked the swipe.
- **Shelves** (`lib/baby-no-scroll/ages.ts`) — Babies: the eleven original games + Message Friends + Silly Faces + Fishing Friends + Pop-Up Pals, led by Balloon Pop. Toddlers: Race to the Finish (star), Animal Rescue, Shape Builder, Memory Adventure, Hungry Monster, Color Lab, Tidy Time, Block Tower, Dino Dash, Fishing Friends, Pop-Up Pals, Message Friends, Silly Faces and the baby toys. Kids: Race to the Finish, Turbo Track, Shape Builder, Memory Adventure, Puzzle Adventure, Build a City, Star Catcher, Color Lab, Music Maker, Tidy Time, Block Tower, Space Blasters, Dino Dash, Message Friends, Silly Faces.
- **Race to the Finish** (`games/RaceTrack.tsx`, `lib/.../games/race.ts`) — the toddler star game: drag the car along a winding road (forgiving grab radius, the car follows the road, tap-assist on low levels) to a finish arch with a floating crown. Levels add bends, star pickups, puddles and a sleepy cow to tap out of the way. Six worlds (meadow, beach, candy, snow, jungle, space) and eight cars, the driver is the child's character. Win → the big celebration, then the next level.
- **New games** — Animal Rescue (drag animals home by colour → habitat → door symbol, decoy homes), Shape Builder (fit shapes into pictures that come alive; rotation and mirror pieces at higher levels), Memory Adventure (cards dealt from a treasure chest, peek, matches fly home, mid-round shuffle for kids), Hungry Monster (feed N snacks, counted aloud, ten-frame dots), Message Friends (all ages; a drawn chat with four cartoon friends — babies tap letters, toddlers send picture words, kids type on a **full QWERTY keyboard with a space bar, a backspace and an emoji page of 30 drawn stickers** (owner, 2026-12-15) and are asked to spell a word back; replies come only from a fixed word list, never echo what the child typed, and nothing is ever sent anywhere), Turbo Track (steer a racer, collect stars, beat the rival), Star Catcher (catch falling stars in a basket), Puzzle Adventure (jigsaw worlds that unlock in a chain), Color Lab (mix paint drops to colour a picture), Build a City (sandbox island town, roads join themselves, saved), Music Maker (a step sequencer with five critter instruments, saved). Each has pure logic + vitest tests in `lib/baby-no-scroll/games/` and a poster in `lib/baby-no-scroll/posters/`.
- **Six more games, 2026-12-15** — **Tidy Time** (drag every toy into the bin it belongs in; the round asks by colour, then by shape, then by what the toy is, in words on screen as well as out loud, and a wrong bin shakes and springs the toy home rather than taking it), **Block Tower** (tap to drop a swinging block, the overhang is trimmed off, the camera climbs with the tower and the child rides the top in person, crowned at the goal line), **Space Blasters** (the child flies a rocket with their own face in the window and auto-fires at smiling bubbles until the goal row along the top is filled — nothing shoots back and the child can never lose), **Dino Dash** (tap to jump the child's dinosaur over logs and onto coins, a progress vine runs to the flag, a stumble costs nothing), **Fishing Friends** (lower the line from the boat and the fish swim up to meet the hook; rainbow fish, a crab and a boot), and **Pop-Up Pals** (tap the animals popping out of burrows; babies never lose one, toddlers are asked for a named animal, shown as a picture and as the word). Each has pure logic + vitest tests in `lib/baby-no-scroll/games/` and an animated poster in `lib/baby-no-scroll/posters/`.
- **The child in the games** (owner, 2026-12-15: "none of the games show the image of the kid uploaded") — the photo they added on the welcome screen is now in the games themselves, not only on the character chip: on the back of every Memory Adventure card, inside every Puzzle Adventure picture, on about one balloon in six in Balloon Pop, beside their own bubbles in Message Friends, in the rocket window in Space Blasters, riding the dinosaur in Dino Dash, in the boat in Fishing Friends, on top of the tower in Block Tower, driving in Race to the Finish and Turbo Track, and crowned in every celebration. It stays in this device's localStorage throughout — nothing is uploaded.
- **Character system** (`lib/baby-no-scroll/character.ts`, `cosmetics.ts`, `kid.ts`, `kidStore.ts`) — one bobblehead drawn on canvas, used by the race, Turbo Track, Star Catcher, the celebration and Dress up: the child's photo (or a drawn kid with 5 skin tones, or bear, bunny, puppy, kitty, robot, dino, unicorn), outfits, hats, accessories, six expressions (happy, silly, wow, tongue, wink, laugh). Items unlock at star thresholds; locked chips show how many stars are left.
- **Rewards and adaptive difficulty** (`lib/baby-no-scroll/progress.ts`) — stars per win (1–3), two wins in a row → level up (max 10), three struggles → level down, a sticker every third win (Sticker book sheet). Parent lean: Easier / Auto / Harder. No timers, no losing screens, no pressure. Progress is kept in this device's localStorage only.
- **Celebration** (`arcade/Celebration.tsx`) — rays, fireworks, confetti, the child's character wearing a crown, dancing and pulling a new funny face every ¾ s (tap it for another), stars flying in, "Hooray, <name>!" spoken, then "Again!" or the next level on its own.
- **Parent console › Kids Arcade tab** — age group, difficulty, volume (all sounds and the voice), camera permission for Silly Faces (also pre-loads the face tracker), progress summary with a two-step Reset progress, and a link back to the welcome screen.
- **Parent password** — set on the console before the hand-over (4–8 numbers, typed twice, refuses `1111`/`1234`-style runs). Stored only as a salted SHA-256 hash, never the digits. Hand it over stays disabled until one is set.
- **Password gate on the locked screen** — a steel key in the chosen corner: press and hold 1.2 s to open the in-app number pad (a tap only wiggles it; triple-tap moves it to the next corner). Checks the moment the last digit lands. 3 wrong tries → 30 s wait, doubling to a 5 min cap, kept for the life of the tab. Pad closes itself after 20 s untouched. A real keyboard's digits and Backspace work too.
- **Angled drag lock (optional)** — the padlock dragged along two dotted lines on two edges of the screen with a right-angle turn between them, chosen under "How it unlocks". A tap shows the dots; they put themselves away after 4 s. Nothing on the locked screen responds to the drag: no lit line behind the puck, no travelling pulse, no glow on the lock, the corner or the far end (owner, Nov 2026: "it shouldnt glow and show the line while unlocking") — so the screen never shows a watching child how far a drag got, or that it was getting anywhere. The second leg only starts counting once 96% of the first has been travelled, the turn cannot be undone mid-drag, and a finger more than 48 px off the edge it is following throws the drag away and sends the lock home — so one diagonal swipe to the far corner, a cut corner, or a sloppy traverse opens nothing. Letting go sends it home with a knock, wherever the finger is when it happens: the release is heard on the window, not just on the lock, so a finger that slides off the edge of the screen cannot leave the lock parked halfway. "Hold at the end" adds a second on the last corner; off by default, since the path is the safeguard. Keyboard: focus the lock and hold Enter for 1.8 s.
- **YouTube** — one video or playlist, no controls, no end-screen wall, loop forever, saved shows newest first.
- **Balloon pop** — canvas sky of glossy balloons racing up past clouds; touch pops (shards, confetti, shockwave), tap empty sky inflates a new one from the finger, dragging pops everything it crosses, quick pops climb a pentatonic melody, gold balloons fire fireworks, rainbow balloons split into five.
- **Musical playroom** — toy shelf of six instruments (piano, xylophone, drums, harp, bells, bongos); one fills the screen at a time; every pitched one is pentatonic; dragging plays every key/bar/string crossed; remembers the last instrument.
- **Bubbles · Fireworks · Jelly friends · Aquarium · Zoom zoom · Peekaboo** — six more canvas games, every touch anywhere answered instantly with picture and sound.
- **Silly faces** — the front camera as a magic mirror. **Since 2026-12-14 tracked with MediaPipe Face Landmarker** (`@mediapipe/tasks-vision`, WASM in `public/mediapipe/wasm`; `lib/baby-no-scroll/faceEngine.ts`, `faceTrack.ts`) instead of jeeliz: up to 4 faces at once, each with its own lens and identity (one face leaving does not reset the others; a 0.55 s grace keeps a lens through a blink or a turn), landmark-anchored eyes/nose/mouth, One Euro smoothing (no lag on fast moves), detection once per new camera frame, GPU with CPU fallback, and a tracker that is loaded once and pre-warmed from the console and the arcade. The model (`public/baby-no-scroll/face/face_landmarker.task`, MediaPipe float16 v1, 3.76 MB, Apache-2.0, sha256 `64184e22…c9ff`) is served by the app itself, so the camera game works offline and fetches nothing from anyone; Google's public MediaPipe bucket is only a fallback if the file is ever missing. No picture ever leaves the device. **Since 2026-12-15 the lens does not trail the face: it is drawn where the face IS.** The tracker keeps each face's smoothed speed and carries its position forward to the instant of the draw, plus 35 ms for the model's own thinking time (`predictPose` in `faceTrack.ts`), so the half-frame of lag that made a sticker look dragged along behind a moving head is gone and it reads as stuck on. Two guards keep the guess honest: it never predicts more than 100 ms ahead however stale the reading, never moves a lens more than a third of a face width, and a face that is lost stops being predicted at once rather than sailing off. Faces are matched frame to frame against the predicted position too, so a toddler lunging across the screen keeps the same lens instead of being read as somebody new. A lens now lands 70% visible on the frame the face arrives and is fully on within two camera frames, where it used to fade up over a quarter of a second. Twenty-three lenses — puppy, crown, googly eyes, bunny, superhero mask, disguise, kitty, unicorn, pirate, heart glasses, party hat, flower crown, wizard, bear, alien, lion mane, rainbow, and since 2026-12-15 a fire dragon (ribbed horns, a scaled brow and real flame out of an open mouth), a robot (steel visor with a light scanning across it, blinking antenna, a speaker grille that opens into a mouth), a space helmet (glass dome the face shows through, with reflections, drifting stars, an oxygen hose and breath fogging the glass), a shark (dorsal fin, gills, and a jaw that really opens with the mouth), butterfly wings (flapping of their own accord, with antennae, and more butterflies let loose on an open mouth) and a dinosaur (a frill of plates, a scaly snout and a roar that shakes rocks loose) — that follow the face's position, size and tilt. Tap a face to change just that face's lens. Swipe left/right changes lens (Snapchat-style carousel, kept out of the lock's corners; lifts above them on a phone), tap = sparkles + giggle, open mouth = the lens's trick (puppy tongue, rainbow). The console's **Allow the camera** asks the browser before the hand-over so the baby never sees the permission dialog. **It talks** (`LENS_NAME` and `praiseLine` in `lib/baby-no-scroll/faceLenses.ts`, spoken through `audio.ts` `say`): every lens that lands is named out loud ("Puppy ears!") on arrival, on a swipe and on a face tap, which is how a child who cannot read the carousel learns the word; pulling a face or tapping earns praise, alternating plain lines with the child's own name ("Wow, Mia!"), at most once every 9 s and never on top of another line. Volume 0 in the console silences it with everything else. No camera, blocked camera or no WebGL → **the child's own bobblehead wears the lenses** (their photo if they added one, otherwise the character they dressed up, drawn by the shared `character.ts` painter with their hat and glasses off so the lens is the only thing on the head), and it laughs when tapped. Camera light goes off when the game closes; nothing is recorded or sent.
- **Finger paint** — neon ribbons per finger with stars and a note for every stretch of distance; a tap blooms a flower of light.
- **Hide and seek** — six eggs to crack.
- **Escape-proofing** — fullscreen (repaired by the next touch if lost), wake lock, keyboard lock, back gesture swallowed, reload comes back locked, install-as-app prompt on phones.

## Must keep working

- A password must be set before Hand it over works when "Password" is chosen; the right password always opens the screen, a wrong one never does.
- Holding the corner key opens the pad; tapping it never does.
- The angled drag never opens from a single straight or diagonal swipe, a cut corner, or a drag that wanders more than a fingertip off the dots — only from one that follows the first leg end to end, turns, and follows the second.
- Nothing on the locked screen lights up, fills or glows while the lock is being dragged.
- Letting go, a cancelled pointer or the app losing the window puts the lock back in its corner every time, whether or not the finger was still on it.
- Baby No Scroll shows no microphone anywhere: the hub's voice only exists on pages that have a Jarvis chat or harness thread.
- Closing the app completely and reopening it lands unlocked (on the welcome screen, or the console with `?mode=`) — the forgot-my-password route.
- The arcade only locks with an age picked and a parent password set; leaving the arcade always takes the password, never the drag lock.
- Every game on every shelf opens from its poster and from START GAME; the race can be won by dragging the car along the road, and a win always plays the celebration and then moves on.
- There is no hold-to-return-home button anywhere in the arcade: the corner lock is the only way out, and the face badge in the top centre cannot be pressed.
- A fresh install unlocks by the swipe, not a password, and the arcade never switches a parent to a password they did not set.
- The swipe lock runs along the screen's longest side first and then turns: on a phone held upright, up and then across.
- No game's own heading, goal row or instruction bar is hidden behind the child's face badge or under a corner lock.
- The child's photo never leaves the device: not synced, not uploaded; Remove photo deletes it.
- Message Friends never sends anything anywhere and never repeats what the child typed, and its keyboard never opens the device's own.
- Tidy Time says what it wants in words on screen as well as out loud, and a wrong bin never takes a toy away.
- Block Tower's tower is always on screen: the camera never leaves the blocks or the ground behind.
- No child can lose a game: Space Blasters never shoots back, Dino Dash stumbles instead of ending, and a baby never loses a Pop-Up Pal.
- Silly faces tracks more than one face at once, and one face leaving does not reset the others.
- A Silly faces lens sits ON the face while the head moves, not behind it, and a tap lands on the face where it is drawn.
- The space helmet shows the child's face through the glass — it never covers or erases it.
- Every Silly faces lens does something when the mouth opens.
- Silly faces never shows the browser's camera question on a locked screen once the console's Allow the camera is done, and falls back to the child's own bobblehead (never a black screen) when the camera is unavailable.
- Silly faces names each lens out loud and praises by name, and never speaks twice on top of itself or more than once every 9 s.
- A saved setting of the old "Baby piano" opens the Musical playroom.
- Every game answers every touch, and nothing on a locked screen scrolls, zooms or opens a menu.

## Requested, not built yet

_Nothing waiting._

<!-- code:start -->
## From the code

_Rewritten by `npm run apps:records` from the source — do not edit by hand. `npm run check:records` fails when it is out of date._

### Where it lives

- Page `/apps/baby-no-scroll` — owner's sign-in
- `src/components/baby-no-scroll/`
- `src/lib/baby-no-scroll/`

### Sign-in & who can use it

- _No sign-in code of its own; the hub middleware decides access (see routes below)._

### Server routes

- _None._

### Data & database rules

- Saved data `baby-no-scroll:city:v1` — `src/lib/baby-no-scroll/games/city.ts`
- Saved data `baby-no-scroll:kid:v1` — `src/lib/baby-no-scroll/kid.ts`
- Saved data `baby-no-scroll:music:v1` — `src/lib/baby-no-scroll/games/musicmaker.ts`
- Saved data `baby-no-scroll:progress:v1` — `src/lib/baby-no-scroll/kid.ts`
- Saved data `baby-no-scroll:v1` — `src/lib/baby-no-scroll/store.ts`

### Keys & outside services

- _None._

### Tests

- `src/lib/baby-no-scroll/device.test.ts`
- `src/lib/baby-no-scroll/faceLenses.test.ts`
- `src/lib/baby-no-scroll/faceTrack.test.ts`
- `src/lib/baby-no-scroll/games/blast.test.ts`
- `src/lib/baby-no-scroll/games/catcher.test.ts`
- `src/lib/baby-no-scroll/games/city.test.ts`
- `src/lib/baby-no-scroll/games/colorlab.test.ts`
- `src/lib/baby-no-scroll/games/count.test.ts`
- `src/lib/baby-no-scroll/games/dash.test.ts`
- `src/lib/baby-no-scroll/games/fishing.test.ts`
- `src/lib/baby-no-scroll/games/memory.test.ts`
- `src/lib/baby-no-scroll/games/messages.test.ts`
- `src/lib/baby-no-scroll/games/musicmaker.test.ts`
- `src/lib/baby-no-scroll/games/popup.test.ts`
- `src/lib/baby-no-scroll/games/puzzle.test.ts`
- `src/lib/baby-no-scroll/games/race.test.ts`
- `src/lib/baby-no-scroll/games/rescue.test.ts`
- `src/lib/baby-no-scroll/games/shapes.test.ts`
- `src/lib/baby-no-scroll/games/sort.test.ts`
- `src/lib/baby-no-scroll/games/tower.test.ts`
- `src/lib/baby-no-scroll/games/turbo.test.ts`
- `src/lib/baby-no-scroll/instruments.test.ts`
- `src/lib/baby-no-scroll/kid.test.ts`
- `src/lib/baby-no-scroll/lock.test.ts`
- `src/lib/baby-no-scroll/password.test.ts`
- `src/lib/baby-no-scroll/posters/posters.test.ts`
- `src/lib/baby-no-scroll/youtube.test.ts`
<!-- code:end -->
