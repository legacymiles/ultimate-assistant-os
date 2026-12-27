# Music Video Studio

Route: `/apps/seedance-studio` · Category: Video · Live

Record reviewed: 2026-12-26

> **This file is the truth about this app.** Read it before changing the app and update it in the
> same commit. Everything above the "From the code" block is written by hand and kept; that block
> is rewritten from the code by `npm run apps:records`, and `npm run check:records` (part of
> `npm run verify`) fails when it is stale. Edit prompt: `npm run change-it -- seedance-studio "what to change"`.

## What it does

An audio-driven video engine: drop a song and the film is cut TO it, not laid over it. The track is decoded in the browser and never uploaded — tempo, bar lines, sections, energy and the exact moments it drops are all measured locally and free. A listening model transcribes the words with their times (or paste your own lyrics and have them timed), and then Jarvis's Studio chat — the same @-mentioned workflows, the same people out of your Photos library, the same uploads — plans the film as a SCORE: a shot sheet where every cut is pinned to a second of the track, snapped to a measured bar line, and landing on the drops. Lip-sync ranges say which seconds are sung to camera, and on those cuts the words outrank the prompt: the performer is on camera, mouthing those exact words, and the visual idea becomes the world around them. The board is editable after the plan and after the render — move a cut, split it, lock it, toggle whether it sings, rewrite the woven prompt, or render one cut on its own before committing the queue — with a second board showing just the cuts that sing. The film renders free on the owner's own GPU, every clip trimmed back to its planned slot so the picture cannot drift, and the song laid over it at full level as the master. The original three-lane cutting room is still there behind a toggle. Video prompts run end to end under the track — add them with a +, drag to reorder, drag an edge to trim, and open any one to write its prompt, attach reference images, pick one of your own videos for it and set its Custom VFX pacing; the reel's Art style and VFX editing style apply to every block. Your own videos can be added in the chat and in Director and cut to the song instead of (or alongside) H3 shots. The first image becomes that block's artwork, so the lane reads as a storyboard before anything is rendered. The song lane draws the real waveform, decoded in the browser. The lip-sync lane holds plain ranges — no prompts, just drag and trim them onto the seconds you want sung; whichever video prompts they land on turn amber and lip-sync to the audio, while the rest play under the music. Wired to Seedance 2 through the Vercel AI Gateway (real video when AI_GATEWAY_API_KEY is set), with graded stand-ins so the cutting room is fully usable offline.

## Features

### Your videos, Custom VFX pacing, and Film setup gone (2026-12-26)

- **Add your own videos, in the chat and in Director** (owner, 2026-12-26: *"make sure i can add videos so u can edit them on the regular chat and director"*). The **Your videos** tray (`src/components/seedance/YourVideos.tsx` + `your-videos.css`) takes as many clips as you like by drop, "+ Add videos" or the chat's attach button. Each one goes to the PC bridge's `/clip` (`tools/studio-bridge/server.mjs`), which returns its length, size, a thumbnail and a motion curve (`clips.mjs` `motionFrom`, 64×36 grey frames at 4 fps). The tray shows a thumbnail, the length and a calm / some / lots-of-movement word. Two upload at a time; a failure is logged (`reportCaught`) and keeps Retry / Forget.
- **Create edits your videos into the song.** With clips in the tray, the button reads **Edit my N videos** and `editFromClips` (`src/lib/seedance/create/yourVideos.ts`) plans the cut with the chosen VFX editing style, picks which clip and which second fills each slot by its motion against the song's energy (`footage.ts` `planFootage`), and sends it to the bridge's `/edit` with the clips — no H3 needed.
- **Director lays your videos on the timeline.** "Edit my N videos into this song" turns an empty timeline into shots cut from the clips (`shotsFromClips`, 1–15 s each, ending on the song's last second); on a timeline that already has shots it fills only those with no video (`layOnShots`). Each prompt's sheet has a **Your video** picker ("None — make this shot with H3 on my PC" or a clip) and a **Starts at** slider.
- **Make my video** (Director header) makes what is missing on the PC (H3 for shots with no video), keeps every piece already made, and cuts it all to the song (`timeline.client.ts` `makeTimeline` → `/film` then `/edit`). The result panel plays it, with Download and "Make it again with my changes"; failures show Add the song / Try again / Dismiss.
- **Every moment plays the shot that owns it** (`timeline.ts` `pinToTime`). Measured before the fix: a 25-shot reel cut from three videos never showed the boxer clip once, because the re-cut drew from the other pieces.
- **Custom VFX pacing** — a fourth lane under Lip sync and a section in every prompt's sheet (`PacingPicker.tsx`, `Blocks.tsx` `PacingBlockView`, engine `src/lib/seedance/direction/vfxBlocks.ts`). Ten presets from 1 calmest to 10 wildest: Slow Burn, Weightless, Flow State, Hypnotic Loop, Pulse, Speed Ramp, Impact Cuts, Rapid Fire, Explosive, Chaos Mode — each says what it does, with an intensity slider and what it reacts to (beats, bass, snares, vocals, melody, drops, freestyle, no sync). Picked on a prompt, the block follows that shot when it moves or is resized and goes when the shot is deleted (`followPrompts`); added on the lane (+ or a click), it is free and can be dragged, trimmed, nudged with arrows and deleted.
- **Renamed across the app:** "How it looks" → **Art style**, "How it's cut" → **VFX editing style** (Create, the style wall, the picker, the chat, Director, the handoff).
- **Film setup removed** (owner: *"the film setup settings should be deleted … the lighting, camera, tempo era, etc"*). The camera deck is gone from Director's prompts and from the Create chat; old reels lose their stored deck on load (`SeedanceStudio.tsx` `withoutDeck`). A prompt is now its words, its video, its pacing and its reference images.
- **Director saves by itself** a moment after every change, so the cut, your videos and the pacing survive a refresh (the song file still has to be dropped in again; it is never uploaded).

### Song first, then a wall of 40 director styles (2026-12-24)

- **Three steps, in the order the owner asked for.** Create opens on ① Song → ② Style → ③ Direct (`CinemaCreate.tsx` `step`, rail `.mvw-rail`). Every step can be reached from the rail at any time; none is a gate. Someone already mid-conversation comes back to the chat, not to step 1.
- **Step 1, Start with your audio** (`SongStep.tsx`): one big drop zone; the audio is measured in the browser and the readout shows BPM, length, sections and hooks, with the sections drawn as a strip whose height is the energy. "Skip — just chat" goes straight to the chat.
- **Any audio, not only songs** (owner, 2026-12-25: "this is just optimized for music. i want this to versatile with the audio"). A voice-over, podcast, speech, ambient sound, a sound effect or a video's soundtrack all work. When the tempo finder is not sure of a beat (`styleWall.ts` `STEADY_BEAT` = 0.6 confidence; a mixed song measured 0.94, a voice-over 0.15, wind 0.01, a 3 s boom 0.42) the readout says "Free timing" and "peaks" instead of a BPM and hooks, the wall is ranked on the audio's energy alone and never quotes a BPM, and the style detail says the cuts follow its energy and pauses. Directed end to end on all four with 0 QC errors (QC 8.4–9.8).
- **Step 2, Pick a director** (`StyleWall.tsx`): 40 editing styles on one wall — the first eight plus **32 new director styles** (`src/lib/seedance/presets/directors.ts`), each written as a compact "DNA" (camera, transitions, effects, look, pace by energy) and expanded into a full preset. They cover dynamic camera (Orbit Drop, Spin Cycle, Crash Zoom Frenzy, Handheld Riot, Night Shift Fisheye — in the spirit of Cole Bennett), smooth morphing (Liquid Morph, Silk Transitions, Dream Pop Haze, One-Take Odyssey), VFX (Elemental Fury, Neon Blade, Glitch Prophet, Thermal Vision), painted and animated worlds (Starry Night Motion — the living painting, Ink & Wash, Paper-Cut Collage, Clay Dreams, Rotoscope Rush, Anime Impact, Pixel Quest, Comic Panel Punch) and more. References name principles, not footage.
- **Every tile plays its style.** Hover (or keyboard focus) plays a 10-second preview of that style; on a phone the tile in the middle of the screen plays by itself. Previews are real: the director cuts a demo song in each style, and `tools/studio-bridge/edit.mjs` — the same editor that renders the user's film — renders the hook over generated stills (`tools/mv-style-previews/`: `art.mjs` prompts, `draw.mjs` stills on gflow / Flux 2, `render.mjs` → `public/seedance/styles/<id>.mp4` + poster, `tiles.mjs` → Look/Cut tile pictures). A missing clip falls back to the poster, then a gradient.
- **Sorted for your song.** With a song dropped, the wall is ordered by fit (`styleWall.ts` `fitFor`: the song's energy from its sections plus its tempo against each style's cut rate) and each tile shows a fit score and why; "All styles" turns that off. Filters: search (names, techniques, "Cole Bennett"…), Energy, Camera (smooth / wild / handheld chaos), Transitions (morphing / seamless / glitch / hard cuts), Look (filmed / painted / animated), with a Clear and an empty state that offers it.
- **Open a style** for the big preview with sound, its rhythm cut to the user's own song (`MixPreview`), its cut line and cuts a minute at the real tempo, camera, picture look, light and who it learned from. "Use this style" sets the cut AND resets the look to the style's own picture, says so in the chat, re-plans if a plan exists, and moves to step 3.
- **New looks and techniques:** looks `living-painting`, `paper-collage`, `ink-wash` (taxonomy + Look picker), shoot techniques `fpv-dive`, `elemental-fx`, `glowing-eyes`, `color-pop`, `shatter`, `speed-lines`, `brushstroke-motion`, `thermal-vision` (fx catalog, realised in the shot prompt).

### Director mode rebuilt — "One take" (2026-12-04)

- **One playhead of light.** The beam crossing the timeline, the scan line crossing the film and the scrub head on the transport are the same number drawn three times (`Spine.tsx` `.mvd-beam`, `Stage.tsx` `.mvd-scan`, the transport's range), so the film and the timeline can never disagree about where you are.
- **One desk at the top, and it folds.** The chat and the song slot are one object (`.mvd-desk`), because they are one job: say what happens, drop the song. `✦ Direct my video` is a single press — one continuous storyline, cut to the song. The whole desk collapses to a summary line (`no song yet · 3 prompts`) once the directing is done, so the film owns the screen.
- **A song slot you cannot miss** — a full-width button with a waveform that surfaces as the pointer crosses it. The file is measured on this machine by the chat's own `TrackStrip` (handed down as `incomingSong`), so there is only ever one measurement of one track and one tempo.
- **Film setup has two new rails: How it looks and How it's cut** (`FilmSetup.tsx` over `lib/seedance/filmSetup.ts`, pure + tested) — the same 13 rendering styles and 8 directors the Create screen offers, including a mix, picked here and inherited by every prompt on the timeline. A prompt's sheet shows the same two rails: unset they read the reel's answer with an amber dot; changed, a cyan dot and a `Go back to the reel's answer` button. Exactly the rule the cinema rails already followed, extended to look and cut.
- **"How it's cut" is geometry, not a label** — `cutHoldSec` turns the chosen style's bars-per-cut into seconds against the measured tempo, and that is the length of the next prompt you add. Choose a quicker style and the next shot you drop IS quicker. Each rail says what it means in plain words against the song in the room ("about 13 cuts a minute — roughly 4.6s a shot at 120 BPM").
- **The stage is never a hole** — before anything is rendered it wears a plate in the film's own look, graded to the shot under the playhead (amber when it sings, violet under music) and drifting slowly, with the shot's own prompt read over it.
- **Keyboard scrub and nudge** — `space` plays, `← →` scrub a second (shift, five), `, .` step a cut at a time, `home / end` jump to either end, and with a lip-sync range selected `alt + ← →` nudges it half a second (shift, a tenth). Typing in any field is never intercepted, and a focused lip-sync range keeps its own arrows.
- **The look: "Lit from within", the Create screen's palette carried through** — `director.css` scopes the hub's own tokens under `.mvd` (ground `#07070c`, card `#1e1840`, ribbon `#e8a33d → #ff4d9d → #00cae0`), so the whole editor re-skins without a single className changing. A conic border beam runs the desk's edge; the rail's level meter only animates while the reel is playing.

### The style picker is a mixer, and a video can be the brief (2026-12-04, "Lit from within")

- **Three tabs, not two** — the picker is now **How it looks** · **How it's cut** · **From a video**. The first two keep the separation taxonomy.ts exists for; the third answers both at once by measuring, never by mixing the vocabularies.
- **Pick one editing style, or two and slide between them** (`create/StylePicker.tsx`) — the Cut tab is a mixer: two style cards, a blend slider on the ribbon, and the split written in plain words ("50% Larger Than Life, 50% Raw Kinetic — about 10 cuts a minute, between Larger Than Life's 8 and Raw Kinetic's 13, with Raw Kinetic deciding the calls that have no middle").
- **A 5-second preview you judge it by** (`create/MixPreview.tsx` over `create/preview.ts`) — the hook's real cut rhythm running over the user's own photos, with the style's transitions and its grade as a CSS filter. It is free and instant: nothing is generated and no key is needed, because the preview and the film come off the same preset. Deterministic, so two attempts can be compared — which is the whole point of "go back and keep trying". Flash-safe like the rendered film.
- **Nothing is used until you press Use this mix** — the Cut tab holds a draft. Sliding, swapping and talking to the chat change the draft and re-cut the preview; the film only changes on the button. "Keep trying" puts the draft back to what is on the film.
- **Every mix you've tried, kept** — each version watched is remembered newest-first and deduped by its stable mix id, so backing out of an attempt never loses it. One click puts any of them back on screen.
- **A mix is one string** — the chosen cut is saved as `larger-than-life` or `mix:larger-than-life+raw-kinetic@62` either way, so a mix survives a reload, and the director engine, the plan and the render needed no changes: a mix is an ordinary preset by the time they see it.
- **Tell it what to change, in your own words** (`create/TuneChat.tsx` over `create/tune.ts`, route `/api/seedance/tune`) — "too choppy", "more of the first one", "70% Velvet Noir", "swap them over". The preview re-cuts and the old version stays in the history. It works with **no key**: the rules reading is pure and tested, and the model only runs for sentences the rules cannot read. A reply that names a style the library does not have is discarded.
- **From a video: drop a clip and it copies the style** (`create/FromVideoTab.tsx` over `create/fromVideo.ts` + `create/probeVideo.client.ts`) — decoded on the user's own machine by seeking, so a long file costs no more than a short one. It reports the look with an honest confidence (the gap to the runner-up) and the cut as a blend that lands on the video's real pace. **Only the style is copied, never the footage**, and the summary says so every time.
- **The look: "Lit from within"** — still a dark room, no longer a gloomy one. Surfaces lift from `#0a0b0f` to a violet `#141028` with a `#1e1840` card gradient, and one ribbon (`#e8a33d` → `#ff4d9d` → `#00cae0`) runs through the headline, the live tile, the blend slider and every primary button. Magic UI's `MagicCard` lights the style cards under the cursor; `BorderBeam` still runs the modal's edge.

### Mixing two editing styles, and reading a style off a video (2026-12-04, engine)

- **Two directors, one slider** (`src/lib/seedance/create/mix.ts`, pure + tested) — pick one editing style or two and blend them. The contract the UI can rely on: **the ends of the slider are exact** — at 0 the mix *is* style A, at 1 it *is* style B, field for field, proved over all 56 pairs of built-in directors both ways round. In between, numbers blend (bars-per-cut, drop moves, grade), weighted pools blend by weight so a move fades in rather than pops in, and discrete choices (booleans, typography mode, which sections get a special pace) follow whichever style leads and flip at the midpoint. A mix carries its own id (`mix:a+b@70`) and a plain-English label, so a blend can be named, saved and re-opened.
- **A mix is never a back door to an approved preset** — a blend is `testing` unless *both* parents are approved, and both parents' clichés are avoided whoever leads. The registry rule that only the owner approves a style still holds.
- **Read a style off any video** (`src/lib/seedance/create/fromVideo.ts`, pure + tested) — the video is measured in the browser: no upload, no key, nothing paid. It reads the cut rate, the median shot length, letterboxing, motion, and per-frame brightness, saturation, contrast, edge density, colour count and warmth. **Only the style is copied — never the footage**, and the summary says so out loud.
- **The look half** matches those measurements against 13 rendering-style fingerprints and reports a confidence that is the gap to the runner-up, so two genuinely similar looks come back as "worth checking" rather than as certainty.
- **The cut half returns a mix, not a near-miss** — it finds the two directors whose cut rates *bracket* the measured rate and solves the blend so the result lands on the video's real pace. Outside the library's range it returns one style and says plainly that the video is faster or slower than any single style, instead of faking a match.

### Create — the front door (2026-12-02, "Cinema")

- **One chat, in the middle of the page** — `/apps/seedance-studio` opens Create (`components/seedance/create/CinemaCreate.tsx`): "What should it feel like?" over one big chat box, and nothing else to do. Drop or paste the song and photos anywhere; each photo is tagged Artist / Place / Look (tap to change). Jarvis answers with what it heard and a three-line plan from the real director engine, then **Make my video** and **Free preview**. The chat stays centred until you send something, then pins to the bottom so it never scrolls away. The WebGL trail-reveal hero (`TrailHero.tsx`) now appears only when there is something to watch — the preview cut or the finished film.
- **Two choices, on the chat** (2026-12-02) — four tiles inside the composer: **Look**, **Cut**, **Song**, **Photos**. Look and Cut open the big picker (`create/StylePicker.tsx`), a modal with two tabs so the two vocabularies are never mixed: **How it looks** = the 13 rendering styles, each with a frame generated in that exact style and a line of plain English, plus "Let the director choose"; **How it's cut** = the 8 directors, the chosen one large with its real cut rhythm running, the rest as a list you can preview by hovering. Magic UI's `BorderBeam` runs amber round the modal. Pictures live in `public/seedance/{looks,cuts}/`, generated free on the owner's GPU with Flux 2 Klein.
- **What a cut actually does, in seconds** (2026-12-02) — `create/styles.ts` (pure, tested): each director's own `editing.pacing` bars-per-cut measured against the song in the room, so a tile reads "Holds a shot about 7s, then the hook cuts every 3s" and the numbers move with the tempo instead of being copy. Also the cuts-a-minute figure and the rhythm strip.
- **Surprise me** (2026-12-03) — a pill beside the picker's tabs that sets a look and a cut in one press, never the pair already chosen (`create/styles.ts` `shuffleStyles`, pure and tested across every position of the random dial). It re-cuts the plan the way picking a director does, and the chat says what it landed on, so a randomised setting is still one the user can read back.
- **Start from an idea** (2026-12-02) — a shelf of eight starting points under the chat (`create/IdeaShelf.tsx`, `create/ideas.ts`): press one and it sets the look, sets the cut and writes the first message, all still editable. Each plays its own clip when one exists at `public/seedance/ideas/<id>.mp4`, otherwise shows that director's frame. Hidden once the conversation starts.
- **Follow-ups in plain words** — `lib/seedance/create/plan.ts` `parseIntent`: "more B-roll", "less of her singing", "no surprises", "try another take", "make it vertical", "use Velvet Noir"; the reply says what changed. The Advanced coverage popup (5 sliders that always total 100, Auto by default, visual-surprise slider) sits in the composer.
- **Make my video** — plan → `scoreFrom` → `toStoryboard` → bridge `/film` on the owner's GPU (artist photo on every artist shot, place photos on the world shots) → bridge `/edit` (cut, grade, B-roll, surprise) → the finished video plays in the hero. **Free preview** cuts the plan over stand-in cards in about a minute. When the bridge is off or too old, it says exactly what to run.
- **Director mode** — the full editor (the previous studio screen) is only reached from the Director mode button (`?mode=director`); its Back returns to Create.
- Lyrics are heard in the background when a listening key is set and the plan quietly updates with them; the chat history and settings persist on this device (`mv-create:v1`), media never does.

### Production engine (2026-12-02 — engine built and tested; the new studio screen is awaiting the owner's mockup pick)

- **Three vocabularies, never mixed** — `taxonomy.ts`: Rendering style (what the image is: photoreal, anime, claymation…), Production techniques (how it is cut, 10 categories, `fx/catalog.ts`), Composition (what it contains: performance, B-roll, story…). A director preset configures all three side by side.
- **Music map** — `audio/bands.ts` + `audio/music-map.ts`: kick/snare/hat/bass lanes, tempo and phase fitted to the drums to a hundredth of a BPM, downbeat from kicks + arrangement steps, 4/8-bar phrases, real section names (intro, verse, pre-chorus, chorus, bridge, breakdown, build, drop, instrumental, outro) with a confidence and a reason, vocal entrances, ad-libs, silences, tempo drift, an energy curve and an emotional arc. Checked on Paper City against a stem-based analysis: bar lines within 47 ms of the reference downbeats, every section boundary within 150 ms.
- **Eight director presets** — `presets/library.ts`: Larger Than Life, Raw Kinetic, Velvet Noir, Afterhours Pulse, Surreal Frequency, Cinematic Story, Live Wire, Art-Directed Montage. Each is a full editing philosophy (pacing per section, sync, drop moves, transitions, VFX, overlays, grade, camera, motion, typography, lyric approach, clichés to avoid) with the principles it took from named directors — never their shots.
- **Preset lifecycle** — `presets/registry.ts`: researching → in development → testing → awaiting approval → approved / rejected / disabled, versions, history, rollback. Only the owner can approve; research candidates (`presets/candidates.ts`) can never ship approved (a test enforces it).
- **The director** — `direction/director.ts`: one engine for One-Click and Director Mode. Plans the generation slots (4–15 s, on section and phrase lines) and a separate edit decision list on the song's clock, with the sync hierarchy section > phrase > drop > accent > beat, rationed accents, one move per drop, accelerating montages, motivated transitions, lip-synced shots never re-timed. Seeded from the song, so one preset makes a different edit for every track.
- **Edit decision list** — `direction/edl.ts`: an editable timeline of events (slot, in-point, speed, freeze, stutter, reverse, effects, layers, transition) plus grades, overlays and typography. Saved, re-renderable, never flattened.
- **Quality control** — `direction/qc.ts`: hard flash cap (3 per second, removed automatically) and seven scored axes — music, pacing, restraint, continuity, performer, originality, safety — with every deduction written as a note. A deliberately bad edit scores under 6 in the tests.
- **Lyric intelligence** — `direction/lyrics.ts` + `POST /api/seedance/interpret`: theme, tone, story, motifs, metaphors, attitude shifts and key moments, each with a treatment (literal / amplify / contrast / carry). Works without a key (offline reading: hook + recurring words, labelled as not understood).
- **Real post-production** — `tools/studio-bridge/edit.mjs`, bridge `POST /edit`: renders the EDL with ffmpeg — all 78 post techniques (17 transitions, 15 grades, overlays, camera, motion, VFX, typography, layers) — from the film's real clips or, with `animatic: true`, from stand-in cards in about 40 s, on the song. Flash budget enforced again in the renderer.
- **Preset brief for the chat director** — `presets/brief.ts`: `/api/jarvis/chat` accepts `direction: {presetId, renderingStyle, performanceShare, slots}`; the preset is looked up server-side and the model is told the edit is done in post.
- **Command line** — `npx vite-node --config vitest.config.ts scripts/mv-direct.ts -- <song> [--preset id|all] [--lyrics song-map.json]` directs a real song with every preset and writes the music map, directions, QC and EDLs.
- **Visual coverage control** — `direction/coverage.ts`: five kinds (lyrical story · emotion & metaphor · atmospheric B-roll · performance · details & transitions), suggested 25/25/25/20/5. Auto by default (adapts to genre/preset, how much is sung, how story-like the words are, energy — with reasons); set by hand it always totals 100, moving one slider rebalances the others in proportion, locked ones hold. The director allocates slots deficit-first so the film lands within a few points of the mix.
- **Dedicated B-roll system** — `direction/broll.ts`: a bank of footage tied to the song's world, not its words (city, driving, weather & reflections, architecture, scenery, artist in the world, details, crowds, establishing, abstract, slow-motion), weighted per preset, cliché subjects only when the song or vision asks. Placed first by farthest-point spacing so it runs through the whole film; detail slots get their own close-ups.
- **Visual surprise** — `direction/surprise.ts`: about one a minute (max 4, level 0–1, 0 = off) at the drop, first chorus, bridge/breakdown, last chorus or the beat after a silence — symbolic images chosen from what the song is about (never its nouns), with framing direction, never on a lip-synced shot.
- **Lyric passages** — `direction/lyrics.ts`: consecutive lines grouped into passages, each literal / emotional / metaphorical / narrative / performance / none (literal capped at 1 in 5); a passage that carries on is one continuous scene across slots.
- **Weekly preset research** — skill `music-video-preset-research` (saved to Jarvis): research → original candidates → tested on real songs → PR for approval. Never approves anything itself.

### The Create plan travels into Director mode (2026-12-06)

- **One link, the whole plan** — `Director mode →` on Create now writes a handoff (`lib/seedance/handoff.ts`, pure + tests) and the Director reads it once on arrival: the look, the cut, the idea, the shape, the track's name and length, and the planned board laid out as prompts on the timeline with its lip-sync ranges. Nothing is set twice.
- **A handoff, not a sync** — written on the click, read once, then cleared. The two screens are not two views of one thing: Create is where a film is decided, the Director is where it is edited, and a live sync would let one overwrite the other.
- **It never lands on top of work** — a blank Director takes the plan straight away; a Director with anything in it (a written prompt, a reference image, a camera rail, a second shot, a song, a lip-sync range, a look or a cut) is asked first, with **Bring it in** / **Not now**. Either answer clears the handoff, so a declined plan does not come back.
- **The offer says what it would cost, and only that** — `handoffWarning` names the real changes against this reel: "It would change the look" when the cut already matches, "…replace all 3 shots on this timeline and the lip sync on them, change the look and the cut, swap the track…" when it would. A rail the plan agrees with is not listed.
- **The song's name and length travel; the file does not** — a File cannot be serialised and an object URL dies with the page that made it. The timeline is the right width and names the track, and the line says to drop the file in again. Better than a reel that looks loaded and cannot play.
- **A plan goes stale** — a handoff older than 24 hours is dropped rather than offered, because a link clicked last week is not a plan anyone is still holding in their head.

### Earlier

_Seeded from this app's edit log. Rewrite it into plain features the next time the app is edited, then set Record reviewed._

- **Free first, by what the request actually carries** — Every general call now picks its model from the request rather than from a single default, at one seam (planCall in src/lib/ai/provider.ts), so none of the 37 call sites needed touching.
- **An @ names the photo you just uploaded, in every chat** — The Chat tab already offered this conversation's uploads behind @. The two other composers for the same conversation did not, which is the wrong two: the Studio idea box is where a shot actually star…
- **Seedance Studio cuts to the song, and the Skills tab survives a deploy** — The skills library was reading ~/.claude/skills, a folder that exists on one PC. Deployed, the Toolbox came back empty — the opposite of what a library is for. Every personal SKILL.md is now mirrored…
- **Three lanes, and prompts only in the video blocks** — The timeline is now exactly three lanes. Video prompts run end to end under the song and are the only place a prompt lives — its words, its camera deck, its reference images. The song sits in the mid…

## Must keep working

_The flows a user would notice breaking. Sign-in, data rules, routes and keys are listed from the code below by themselves._

- Videos can be added in BOTH the Create chat and Director, and an upload that fails says why and keeps a Retry.
- An edit of your videos uses every clip it planned: each moment plays the shot (and clip) that owns it on the timeline.
- A pacing block picked on a prompt follows that prompt; deleting the prompt deletes its pacing.
- No "Film setup", camera deck, lighting, era or tempo controls anywhere in the app.
- The words "Art style" and "VFX editing style" are used everywhere; "How it looks" / "How it's cut" are not.
- Director's reel survives a refresh without pressing Save.

- Dropping a song still measures it in the browser with no upload and no key.
- Any audio a browser can decode is accepted — speech, ambient, effects, a video's sound — and audio with no steady beat never shows or ranks by a made-up BPM.
- Create opens on the song step, and the rail can always jump to any step; nothing is gated behind a song.
- The style wall shows every style — filters narrow it, ordering never hides one — and an empty filter result always offers Clear.
- Hovering a tile (or the centred tile on a phone) plays only that tile's preview; one leaving tile never stops another.
- Every built-in style directs a song with 0 QC errors (`scripts/mv-direct.ts`), or its preview cannot be rendered.
- On a phone the filter bar is not sticky and never scrolls the page sideways.
- A tile or Look/Cut picture that is missing hides itself — never a broken-image icon.
- Create works with no keys: the plan, the reply and the coverage all run in the browser; only lyrics need a listening key.
- Director mode (`?mode=director`) still opens the full editor.
- The Look and Cut tiles always open the picker, and every option in it shows a picture and a plain line — a bare name is the bug this replaced.
- A cut's times are measured from the dropped song, never hard-coded; with no song yet they read against 100 BPM and say so.
- Picking a look changes only what the shots are made of; it never re-cuts the film, and the chat says what changed.
- Choosing a look or a cut does not count as starting the conversation — the opening layout and the idea shelf stay until the user sends something.
- Surprise me always changes both the look and the cut; handing back what was already set reads as a dead button.
- The picker never scrolls sideways on a phone. Its `overflow-x` stays hidden, because the BorderBeam's travelling highlight sits outside the box on a corner and `overflow: auto` counted that as 110px of pannable width.
- The chat still plans a score and "Make the film" still renders it through the bridge's `/film`.
- Every edit the director makes stays flash-safe (≤ 3 flashes in any second).
- Lip-synced shots are never sped up, slowed, reversed or stuttered.
- The picker's three tabs never mix their vocabularies: a rendering style never appears as a cut, or the taxonomy is broken.
- Sliding, swapping or talking to the chat changes only the draft. The film changes on "Use this mix" and nowhere else.
- The preview is the same every time for the same mix, or two attempts cannot be compared.
- The preview shows a frame at rest, not a black rectangle — an unplayed preview that looks broken is worse than none.
- The confirmation chat answers with no API key set, and never names a style the library does not have.
- An uploaded video is read on the user's own machine, and the page always says only the style is copied.
- A mix's endpoints are exact: a blend at 0 or 1 is the parent style itself, or the slider lies about what will be rendered.
- A mix only counts as approved when both parent styles are approved — blending is not a way around the owner's approval.
- Reading a style off an uploaded video happens in the browser with no upload and no key, and never copies the footage itself.
- When a video's pace sits outside every style's range, the app says so rather than returning a nearest match.
- Director mode's beam, scan line and transport always read the same second — three views of one playhead.
- The one-click `Direct my video` button is never scrolled out of the desk; only the chat's message list scrolls.
- A prompt opens with the reel's look and cut already in it, and clearing a rail goes back to inheriting rather than blanking it.
- An invalid stored look is dropped on load rather than carried forward.
- Adding a prompt uses the length the chosen cut style wants, measured against the real tempo.
- Keyboard shortcuts never fire while the user is typing, and never double-handle a lip-sync range's own arrows.
- `Director mode →` carries the Create plan over; a Director that already has work in it is asked before any of it is replaced.
- The offer's small print lists only what would really change on this reel — a bar that warns about nothing teaches the owner to stop reading it.
- Both answers to the offer clear the handoff: a plan turned down does not reappear on the next visit.
- The handed-over song arrives as a name and a length with no url, and the page says to drop the file in again.
- A field Create never answered leaves the reel's own alone, so bringing a plan in can only add.

## Requested, not built yet

- Real clips for the idea shelf: the eight cards show generated stills today and will play `public/seedance/ideas/<id>.mp4` as soon as those are rendered.
- Switch on the weekly research schedule once the Preset Lab screen exists.
- Snare lane on dense mixes: the full-mix detector finds kicks and hats reliably but misses a buried backbeat; local stem separation (Demucs) would fix it.
- Planned techniques (catalog `planned`): true morph, pixel sort, displacement, parallax / depth effects, dust and scratches.

<!-- code:start -->
## From the code

_Rewritten by `npm run apps:records` from the source — do not edit by hand. `npm run check:records` fails when it is out of date._

### Where it lives

- Page `/apps/seedance-studio` — owner's sign-in
- `src/app/api/seedance/`
- `src/components/seedance/`
- `src/lib/seedance/`

### Sign-in & who can use it

- _No sign-in code of its own; the hub middleware decides access (see routes below)._

### Server routes

| Methods | Route | Who can call it |
|---|---|---|
| POST | `/api/seedance` | owner's sign-in |
| POST | `/api/seedance/interpret` | owner's sign-in |
| POST | `/api/seedance/transcribe` | owner's sign-in |
| POST | `/api/seedance/tune` | owner's sign-in |

### Data & database rules

- Saved data `mv-create:v1` — `src/components/seedance/create/CinemaCreate.tsx`
- Saved data `mv-handoff:v1` — `src/lib/seedance/handoff.ts`
- Saved data `mv-presets:v1` — `src/lib/seedance/presets/registry.ts`
- Saved data `seedance-chat:v1` — `src/components/seedance/SeedanceChat.tsx`
- Saved data `seedance-studio:v3` — `src/lib/seedance/repo.ts`

### Keys & outside services

- `AI_GATEWAY_API_KEY` — `src/app/api/seedance/route.ts`
- `AI_VIDEO_MODEL` — `src/app/api/seedance/route.ts`
- `MUSIC_LISTEN_MODEL` — `src/app/api/seedance/transcribe/route.ts`
- `SEEDANCE_INTERPRET_MODEL` — `src/app/api/seedance/interpret/route.ts`
- `SEEDANCE_LISTEN_MODEL` — `src/app/api/seedance/transcribe/route.ts`
- `SEEDANCE_TUNE_MODEL` — `src/app/api/seedance/tune/route.ts`
- AI calls through `src/lib/ai/provider.ts` — `src/app/api/seedance/interpret/route.ts`, `src/app/api/seedance/transcribe/route.ts`, `src/app/api/seedance/tune/route.ts`

### Tests

- `src/lib/seedance/audio/grid.test.ts`
- `src/lib/seedance/audio/music-map.real.test.ts`
- `src/lib/seedance/audio/music-map.test.ts`
- `src/lib/seedance/audio/transcribe.test.ts`
- `src/lib/seedance/create/footage.test.ts`
- `src/lib/seedance/create/fromVideo.test.ts`
- `src/lib/seedance/create/mix.test.ts`
- `src/lib/seedance/create/plan.test.ts`
- `src/lib/seedance/create/preview.test.ts`
- `src/lib/seedance/create/styleWall.test.ts`
- `src/lib/seedance/create/styles.test.ts`
- `src/lib/seedance/create/timeline.test.ts`
- `src/lib/seedance/create/tune.test.ts`
- `src/lib/seedance/create/yourVideos.test.ts`
- `src/lib/seedance/direction/coverage.test.ts`
- `src/lib/seedance/direction/director.test.ts`
- `src/lib/seedance/direction/energy.test.ts`
- `src/lib/seedance/direction/vfxBlocks.test.ts`
- `src/lib/seedance/filmSetup.test.ts`
- `src/lib/seedance/handoff.test.ts`
- `src/lib/seedance/presets/presets.test.ts`
- `src/lib/seedance/reel.test.ts`
- `src/lib/seedance/score.test.ts`
<!-- code:end -->
