# Music Video Studio

Route: `/apps/seedance-studio` · Category: Video · Live

Record reviewed: 2026-12-31

> **This file is the truth about this app.** Read it before changing the app and update it in the
> same commit. Everything above the "From the code" block is written by hand and kept; that block
> is rewritten from the code by `npm run apps:records`, and `npm run check:records` (part of
> `npm run verify`) fails when it is stale. Edit prompt: `npm run change-it -- seedance-studio "what to change"`.

## What it does

An audio-driven video engine: drop a song and the film is cut TO it, not laid over it. The track is decoded in the browser and never uploaded — tempo, bar lines, sections, energy and the exact moments it drops are all measured locally and free. A listening model transcribes the words with their times (or paste your own lyrics and have them timed), and then Jarvis's Studio chat — the same @-mentioned workflows, the same people out of your Photos library, the same uploads — plans the film as a SCORE: a shot sheet where every cut is pinned to a second of the track, snapped to a measured bar line, and landing on the drops. Lip-sync ranges say which seconds are sung to camera, and on those cuts the words outrank the prompt: the performer is on camera, mouthing those exact words, and the visual idea becomes the world around them. The board is editable after the plan and after the render — move a cut, split it, lock it, toggle whether it sings, rewrite the woven prompt, or render one cut on its own before committing the queue — with a second board showing just the cuts that sing. The film renders free on the owner's own GPU, every clip trimmed back to its planned slot so the picture cannot drift, and the song laid over it at full level as the master. The original three-lane cutting room is still there behind a toggle. Video prompts run end to end under the track — add them with a +, drag to reorder, drag an edge to trim, and open any one to write its prompt, attach reference images, pick one of your own videos for it and set its Custom VFX pacing; the reel's Art style and VFX editing style apply to every block. Your own videos can be added in the chat and in Director and cut to the song instead of (or alongside) H3 shots. The first image becomes that block's artwork, so the lane reads as a storyboard before anything is rendered. The song lane draws the real waveform, decoded in the browser. The lip-sync lane holds plain ranges — no prompts, just drag and trim them onto the seconds you want sung; whichever video prompts they land on turn amber and lip-sync to the audio, while the rest play under the music. Wired to Seedance 2 through the Vercel AI Gateway (real video when AI_GATEWAY_API_KEY is set), with graded stand-ins so the cutting room is fully usable offline.

## Features

- **31 more transitions, 47 in all, each made from both shots** (2026-12-31, `tools/studio-bridge/vfx/transitions.py`): slow ones for quiet parts (Light Reveal, Focus Pull, Smoke, Ink Bloom, Dark Rise, a portal that opens or closes), ones carried by the people in the shot (Body Wipe, Figure Match, Freeze Lift, Echo), and hard ones for the drops (Datamosh, Scan Lock, Shutter Blades, Crash Zoom, Pixel Sort). People are cut out for every transition that uses them.
- **Every VFX editing style has its own set of transitions** (`STYLE_JOINS` in `vfx/styles.ts`), so 30 styles cross their shots in 30 ways.
- **The owner's VFX library is saved for good** (`vfx/library.ts`, their words in `skills/music-video-vfx/references/owner-library.md`): all 66 named transitions and every technique, each tied to what is really built (56 built, 10 by the nearest thing), plus the timing, integration and never rules. The AI that turns a request into a style is given the rules. The whole table is in [docs/music-video-vfx.md](../music-video-vfx.md).
- **The song is heard the way a person hears it** (`audio/music-map.ts`): drums and top end count more than deep bass, so a quiet intro with a big bass note reads quiet; a loud return after the music stops is always the drop, and the run-up is the build. On the owner's song it now finds 82.35 and 192.07, which it used to miss.
- **The edit follows how loud the song is.** Every second is read as quiet, middle or loud from its section and the bars around it. Quiet parts get longer shots, slow transitions and no heavy effects; the layered and hard transitions wait for the loud parts.
- **Collage Glitch, Window Cascade and Figure First transitions.** Pieces of the next shot glitch in and lock together with its person as white light; small windows of it slide in and one opens; or, in quiet parts, its person appears first and their world opens around them.
- **More kinds of transition per film.** Each style reaches past its own two for others that suit its group, never the same one twice running.

- **One chat look, First Light (Dec 30 2026)** — the owner: *"lock in First Light and build it in every app"*. The director chat, the story chat, the VFX tune chat and Create use the shared box. A tune that fails now says so and is logged.
### The story comes first: a director you talk to, and VFX that are really performed (2026-12-29)

- **The story comes back as a reply in the chat** (owner picked design 1, "In the chat"; `src/components/seedance/story/`: `StoryCard`, `useStory`, `story.css`), in Create and in Director. An outline is on the card in under two seconds; the written story follows. It shows what was heard, the idea, five to eight scenes with their times and type (story, performance, b-roll), the clips each one uses, and what the footage does not show.
- **Accept it, or say what to change.** Pace, amounts of b-roll/performance/story and feelings ("Make it more magical", darker, more playful, richer) answer at once (`treatment/story.ts` `quickChange`, `MOODS`); "end on them cooking in the kitchen" moves that clip to the end when one of their videos shows it (`endClip`); anything else goes to the director, and only the scenes it touches move. Every change says which scenes changed, and **Put it back** undoes the last few.
- **What the story locks:** art style (one colour lock over every shot, uploads included, `vfx/colour.ts`; skin stays natural), VFX editing style, and VFX pacing per scene. All three can be changed on the card. A style they picked themselves is never replaced by a feeling or by the story.
- **The director** (`src/lib/seedance/treatment/`, route `/api/seedance/direct`): one treatment written from the brief, the song's structure and words, their pictures and what is in their clips; a second pass criticises it and fixes it. It understands the song rather than drawing its words, never repeats a picture, and with clips it only tells what was filmed (`onlyFilmed`). With no AI it still gives an outline and says so. `SEEDANCE_DIRECT_MODEL` picks the model.
- **The song is kept in this browser** (`create/songKeep.ts`, IndexedDB, last four): a reload, or Create to Director, no longer asks for the file again.
- **Professional VFX knowledge is separate from the styles** (`vfx/craft.ts`; the whole list with what works, what partly works and what is missing: [docs/music-video-vfx.md](../music-video-vfx.md), written by `scripts/vfx-knowledge.ts`): for each technique, when to use it, what footage and tracking it needs, how it meets the artist, camera and room, its light and occlusion, its timing to the music, what it combines with, and which part of the renderer performs it. `craft.test.ts` fails when a technique says it works and no renderer code does it.
- **Tracking that is really tracking** (`tools/studio-bridge/vfx/space.py`, `tracked.py`): 3D camera solve, planar tracks, one point, body joints, room depth and floor, clean plate. `truth_test.py` films a made-up room with a known camera and compares. A shot that cannot be solved says why and gets its fallback.
- **Restraint and variety** (`vfx/plan.ts`, `vfx/moments.ts`): shots are left clean on purpose, the same idea never comes twice in a row, the biggest effects wait for the biggest moments, and pacing decides how long and how hard. A film leaves the real world only when the style, the person or a picture of a place asks for it, once or twice.

### 30 new VFX editing styles, a separate effects engine, and My styles (2026-12-27)

- **The VFX editing styles are 30 new complete treatments** (`src/lib/seedance/vfx/styles.ts`): Riot Frame, Out of Frame, Chrome Havoc, Phantom Pressure, Detonation Theory, Signal Damage, Iced Out Illusions, Floating Assets, Neon Velocity, Clone Theory, Cashfall Cinema, Wallbreak Typography, Nightwatch Protocol, Concrete Atmosphere, Laser Grid Lock, Streetframe Collage, Urban Reality Shift, Emberstorm, Velvet Suspension, Liquid Reverie, Memory in Motion, Halo Drift, Frozen in Motion, Afterglow Film, Scribble Warfare, Dimension Type, Prism Collision, Reality Rip, Particle Invasion, Meltdown Morph. Each says exactly what the viewer sees, who it suits, the footage it wants, how strong it is, and carries a recipe (`vfx/recipe.ts`, 24-line spec from `specOf`).
- **The eight old generic styles are gone from every list** (Larger Than Life, Raw Kinetic, Velvet Noir, Afterhours Pulse…). They are kept in `RETIRED_PRESETS` only so a project saved with one still opens. The 32 **Music video directors** and the ten **Custom VFX pacing** presets are untouched, in their own places.
- **Techniques are a separate system, not more style cards** (`vfx/techniques.ts`): impact, tracking, overlays, motion graphics, 3D, environment, transitions, time and invisible effects. Each knows what it does, when to use it, what footage it needs, what it goes with, and whether this PC can make it (`ready` / `partly` / `not-yet` with the reason and the best alternative). Styles call techniques; so do the chat ("put rain in it", "no glitches") and Director's per-shot picker.
- **The effects are really rendered** on the owner's PC: `tools/studio-bridge/vfx/` (Python + OpenCV, free, local; `compositor.py` with the effects in `effects.py`, `graphics.py`, `solid.py`, `transitions.py`), called from `edit.mjs`. It cuts people out (U²-Net), follows the camera, builds solid 3D objects lit by the shot, and joins two shots with both pictures. What it cannot do on a shot it swaps or leaves out, and says which and why.
- **The planner reads the footage first** (`vfx/analyse.py` → `look.ts` → `plan.ts`): who is in each shot, how big, how steady, how dark, what shines. Effects go only where they fit, a share of the shots stays clean, lips are never covered, flashes stay at three a second or fewer. A style's signature effect lands about every nine seconds on the clearest shots for it.
- **B-roll from your own videos** (`vfx/cutaways.ts`): stretches with nobody in them become cutaways, details and openings, each with a reason, at most 30% of the film. Missing coverage is named ("film a wide shot of the place"), never faked.
- **My styles** (`fx/MyStyles.tsx`, kept on the PC in `C:/dev/music-video-studio/my-styles/<id>/` with the original video): **Cinematic Field Notes — Travel Documentary Edit** and **Elemental Arena Overdrive — Subject-Tracked VFX**, read from the owner's two videos; each lists what the video shows and what it does not. A new style can be made from a video or from words (`/api/seedance/style`) and gets its name, description, recipe, a real rendered preview and a drawn poster.
- **The style page** (`fx/StyleStage.tsx`, `StyleDetail.tsx`): one big screen playing the style's own render, a poster rail to flick through, tabs for VFX editing styles / My styles / Music video directors, and the full recipe behind "Read everything about it". Opens over Create and over Director.
- **Director**: every shot's sheet has **Effects on this shot** (The style decides / Keep it clean / I'll pick, up to three, each saying whether that shot can carry it), and **Where the effects land** shows shots, B-roll, effects and joins on lanes before anything is rendered.
- **The finished video comes with its own comparison** (`fx/PeelResult.tsx`): drag across to see the same cut without effects, and a list of every effect that landed, was swapped or was left out, with the reason.
- **Shots are cast for the style** (`vfx/casting.ts`): slow R&B styles look for a clear singer and a calm camera, styles that wrap the performer look for one, and a moment shown in the last 12 seconds is swapped for a new one.
- **Black and White World and Colour Isolation** are real techniques: "everything black and white" drains the footage underneath so fire, light and lettering keep their colour, and "only the singer in colour" keeps one person in colour.
- **A video is only watched once**: what is in it is remembered by its content on the PC (`out/clips/seen/`), so adding it again is instant. A shot that would run off the end of an uploaded clip starts a little sooner instead of freezing.
- **Mix chat knows effects by name**: "add smoke" brings in a style built on smoke.
- **The opening shows what it makes** (`PosterReel.tsx`, `poster-reel.css`): beside the audio box, three moving columns of the style posters. Hovering one plays that style's real render; pressing one opens step 2 on that style. Still columns for anyone who asked for less motion.
- **Built-in previews are silent** (owner, 2026-12-28): the old demo song is out of all 70 preview clips and off this PC, and no commercial song is ever published in one. A preview made on the owner's PC for My styles still plays the song it was cut to.
- **The song's name never picks the shot.** A style's main effect waits for a shot where the person is clear when there is one within seven seconds; only a drop takes whatever shot it lands on.
- **A drop is a drop even with a voice on it.** A jump to the loudest part of a track with no repeating hook is cut as a drop, whatever stray words the listener heard (it used to become a "verse" and be cut half as fast).
- **With their own videos added, the chat only says what will happen to those videos.** It never promises a filmed image (`replyFor(…, clips)`).
- **A My styles preview shows the style's best ten seconds** (`create/showcase.ts`): round the first drop, unless the effects it is named for land better somewhere else. Its still is taken from that moment.
- **Readable at a glance** (`PageRail.tsx`, `page-rail.css`): both pages open with a row saying what you can do there (Director's steps aside once a song or video is in), nothing reads below 15px, every button carries a word (Attach, Send, Make), and phone buttons are at least 44px, except the small + marks on the timeline, where the lane itself is the target. Director scrolls as a normal page with its bar pinned and the open shot following along. On a phone the five choices sit two to a row with their picture beside them.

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
- **Every tile plays its style.** Hover (or keyboard focus) plays a 10-second preview of that style; on a phone the tile in the middle of the screen plays by itself. Previews are real: the director cuts a real song in each style, and `tools/studio-bridge/edit.mjs` — the same editor that renders the user's film — renders the hook over generated stills (`tools/mv-style-previews/`: `art.mjs` prompts, `draw.mjs` stills on gflow / Flux 2, `render.mjs` → `public/seedance/styles/<id>.mp4` + poster, `tiles.mjs` → Look/Cut tile pictures). A missing clip falls back to the poster, then a gradient.
- **Sorted for your song.** With a song dropped, the wall is ordered by fit (`styleWall.ts` `fitFor`: the song's energy from its sections plus its tempo against each style's cut rate) and each tile shows a fit score and why; "All styles" turns that off. Filters: search (names, techniques, "Cole Bennett"…), Energy, Camera (smooth / wild / handheld chaos), Transitions (morphing / seamless / glitch / hard cuts), Look (filmed / painted / animated), with a Clear and an empty state that offers it.
- **Open a style** for the big preview (silent), its rhythm cut to the user's own song (`MixPreview`), its cut line and cuts a minute at the real tempo, camera, picture look, light and who it learned from. "Use this style" sets the cut AND resets the look to the style's own picture, says so in the chat, re-plans if a plan exists, and moves to step 3.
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
- **Music map** — `audio/bands.ts` + `audio/music-map.ts`: kick/snare/hat/bass lanes, tempo and phase fitted to the drums to a hundredth of a BPM, downbeat from kicks + arrangement steps, 4/8-bar phrases, real section names (intro, verse, pre-chorus, chorus, bridge, breakdown, build, drop, instrumental, outro) with a confidence and a reason, vocal entrances, ad-libs, silences, tempo drift, an energy curve and an emotional arc. First checked against a stem-based analysis of a demo song (bar lines within 47 ms of its downbeats, section starts within 150 ms). The standing test is now the owner's own track (`music-map.real.test.ts`): 140 BPM held for four minutes, sections on bar lines, drops at 41, 82, 151 and 192 s, and quiet dips that really are quiet.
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

- A drop is never reported in a quiet part, and the moment the music comes back after stopping is always a drop on a bar line (`music-map.test.ts`, and `music-map.real.test.ts` with the owner's song).
- A held or reversed picture (Freeze Lift, Reverse Snap) never lands on a shot that is sung, and "no glitches" removes every glitchy transition.
- A quiet part never gets a hard transition or an effect that takes over the picture, unless the person asked for that effect by name or set it on the shot.
- No transition or accent lands three times running, and no shot carries more than two whole-shot looks.
- A transition with nobody to light is a clean cut, never a white frame.

- "The last scene should be ..." trades the two scenes completely (clip, words and name) and the summary's ending changes with it (`endClip`, `swapClip`).
- When the AI cannot be reached, a story made from clips is told with those clips (`toldWithClips`), never with scenes nobody filmed.
- The film's last seconds play the story's last scene (`landEnding`), even when that clip was seen before.
- Every clip they add gets a scene before any clip is seen twice, and a clip that sings keeps to the hooks. Two real clips count as the same picture only when they are the same clip, however alike the words about them are.
- The story card lists each picture they gave and what it really does in the film (`pictureUses`); it never says a photo will replace a filmed face.
- The finished film opens parked on its best moment, never on a black frame, and "Save my video" is in view on both pages without scrolling.
- The PC helper finds ffmpeg by itself (`tools/studio-bridge/ffmpeg.mjs`, imported first): it runs as a Windows service, which cannot see a program installed only for the owner's login.
- The zoom cut never passes through a blank frame (not ffmpeg's `zoomin`; see `TRANSITIONS` in `tools/studio-bridge/edit.mjs`).
- With only a few clips, every clip gets a scene (`useWhatWasFilmed`) and the film comes back to earlier pictures (`goBack` in `treatment/scenes.ts`) instead of repeating one.
- A style's headline effect comes round about every fifteen seconds at most, never on every other shot (`AT_MOST` in `vfx/plan.ts`).
- A scene's words always match its picture: a scene whose clip shows something else takes the clip that fits, or says what its own clip shows (`trueToClips`).
- The colour lock never uses ffmpeg's `pl=1`: it turns strong yellows and oranges grey. Brightness is taken out of the tint in `edit.mjs` instead.
- Light rays start at a light that is really in the shot. A double exposure uses a place with no horizon and never covers a face.
- Create and Director are downloaded separately (`StudioDoor.tsx`); a finished video always has Save in the bar at the bottom.
- The story reply, Accept, change by message, Put it back and the pace per scene, in Create AND in Director.
- A change by message moves only the scenes it is about, and never says something changed when it did not.
- A VFX editing style the person picked is never replaced by the story or by a feeling.
- The song comes along to Director and survives a reload in the same browser.
- An other-world moment never appears unless the style, the words or a picture asked for it.
- A technique is only marked as working when renderer code performs it (`craft.test.ts`), and `truth_test.py` passes.
- The colour lock never darkens a face.

_The flows a user would notice breaking. Sign-in, data rules, routes and keys are listed from the code below by themselves._

- The VFX editing styles, My styles and Music video directors stay three separate lists; a technique never appears as a style card.
- A project saved with a retired style still opens and still plays its preview.
- A finished edit never says an effect landed when it did not: the list comes from the renderer's own report (`vfx-report.json`).
- The owner's original reference videos in `my-styles/<id>/original.mp4` are never changed, and never used as footage unless they pick them.
- A cut whose video is missing on the PC stops with a plain message; it never renders a test card into the film.
- A mistake or crash in one effect costs that effect, not the film.
- Shots cut from uploaded videos end with the song, however many moments were swapped or covered with B-roll.
- Fire, sparks and weather never cover a face: faces are found every few frames and kept clear, and sparks rise from either side of the performer.
- Every uploaded clip that is planned into an edit keeps at least half of its planned time, and with many clips the takes get shorter so more of them fit.
- Stopping an edit, or closing the PC helper, leaves no effects engine running behind it.
- Once there is a plan for the uploaded videos, and while a film is being made or watched, the Create chat folds to one line; one button brings the choices back.
- The finished film opens on its best effect, not on the black it fades up from; play still starts at the top.
- "No glitches" also keeps out colour splits, torn frames and stutters.
- A mirror or kaleidoscope never lands on a shot with a face in it; it is for roads, rooms and objects.
- A lens bend never shows black edges: the picture is bent first and the rim cropped after.
- A light leak is a soft warm edge of light, never rings in the middle of the picture.
- A title standing in the scene keeps every letter in frame for the whole shot, whatever the camera does, and never crosses a face.
- A clip that was removed is never cut to again, even if it had already been looked at.
- An effect that breaks is named in the result with its reason, joins between shots included; a file Windows holds for a moment is waited for, not lost.
- A shot that runs the PC out of memory is made again on its own once the others are done; only if it still fails is it reported as failed.
- Floating objects are the objects the style names (cut diamonds with real refraction, chrome rings), and glints only go on hard shine, never on a face.
- In Director, the preview plays the person's own clip at the moment under the playhead (`GET /clip/:id/file` on the PC helper, in pieces so it can jump). With the helper off, a still from the clip shows instead.
- The finished film in Director keeps its full height and comes into view by itself; making it does too.
- Every bar under Where the effects land carries its number, however short the hit is.
- Tests use saved footage, never new H3 renders: `C:/dev/music-video-studio/test-footage/README.md` lists what is there.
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
- The handed-over song arrives as a name and a length; the sound is found again in this browser, and only if it is gone does the page say to drop the file in.
- A field Create never answered leaves the reel's own alone, so bringing a plan in can only add.

## Requested, not built yet

- Five or more new test videos, each in a different VFX editing style, from the owner's own song and clips only (asked 2026-12-31; the song and clips are on the owner's PC).

- **Effects not made yet**: extending a set, making new in-between frames for true slow motion, and correcting reflections after something is removed. Object removal works in the renderer but has no way to mark the object on the page yet. Cut-outs of fine hair or of several people crossing are partly there, and each partly-working technique says its limit in the app.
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
| POST | `/api/seedance/direct` | owner's sign-in |
| POST | `/api/seedance/interpret` | owner's sign-in |
| POST | `/api/seedance/style` | owner's sign-in |
| POST | `/api/seedance/transcribe` | owner's sign-in |
| POST | `/api/seedance/tune` | owner's sign-in |

### Data & database rules

- Saved data `mv-create:v1` — `src/components/seedance/create/CinemaCreate.tsx`
- Saved data `mv-handoff:v1` — `src/lib/seedance/handoff.ts`
- Saved data `mv-my-styles:v1` — `src/lib/seedance/create/myStyles.client.ts`
- Saved data `mv-presets:v1` — `src/lib/seedance/presets/registry.ts`
- Saved data `seedance-chat:v1` — `src/components/seedance/SeedanceChat.tsx`
- Saved data `seedance-studio:v3` — `src/lib/seedance/repo.ts`

### Keys & outside services

- `AI_GATEWAY_API_KEY` — `src/app/api/seedance/route.ts`
- `AI_VIDEO_MODEL` — `src/app/api/seedance/route.ts`
- `MUSIC_LISTEN_MODEL` — `src/app/api/seedance/transcribe/route.ts`
- `SEEDANCE_DIRECT_MODEL` — `src/app/api/seedance/direct/route.ts`
- `SEEDANCE_INTERPRET_MODEL` — `src/app/api/seedance/interpret/route.ts`
- `SEEDANCE_LISTEN_MODEL` — `src/app/api/seedance/transcribe/route.ts`
- `SEEDANCE_STYLE_MODEL` — `src/app/api/seedance/style/route.ts`
- `SEEDANCE_TUNE_MODEL` — `src/app/api/seedance/tune/route.ts`
- AI calls through `src/lib/ai/provider.ts` — `src/app/api/seedance/direct/route.ts`, `src/app/api/seedance/interpret/route.ts`, `src/app/api/seedance/style/route.ts` +2 more

### Tests

- `src/lib/seedance/audio/grid.test.ts`
- `src/lib/seedance/audio/music-map.real.test.ts`
- `src/lib/seedance/audio/music-map.test.ts`
- `src/lib/seedance/audio/transcribe.test.ts`
- `src/lib/seedance/create/bridge.test.ts`
- `src/lib/seedance/create/footage.test.ts`
- `src/lib/seedance/create/fromVideo.test.ts`
- `src/lib/seedance/create/mix.test.ts`
- `src/lib/seedance/create/plan.test.ts`
- `src/lib/seedance/create/preview.test.ts`
- `src/lib/seedance/create/showcase.test.ts`
- `src/lib/seedance/create/songKeep.test.ts`
- `src/lib/seedance/create/styleWall.test.ts`
- `src/lib/seedance/create/styles.test.ts`
- `src/lib/seedance/create/timeline.test.ts`
- `src/lib/seedance/create/tune.test.ts`
- `src/lib/seedance/create/vfxEdit.test.ts`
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
- `src/lib/seedance/treatment/story.test.ts`
- `src/lib/seedance/treatment/treatment.test.ts`
- `src/lib/seedance/vfx/casting.test.ts`
- `src/lib/seedance/vfx/colour.test.ts`
- `src/lib/seedance/vfx/craft.test.ts`
- `src/lib/seedance/vfx/cutaways.test.ts`
- `src/lib/seedance/vfx/library.test.ts`
- `src/lib/seedance/vfx/mine.test.ts`
- `src/lib/seedance/vfx/moments.test.ts`
- `src/lib/seedance/vfx/place.test.ts`
- `src/lib/seedance/vfx/vfx.test.ts`
<!-- code:end -->
