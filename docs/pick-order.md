# Pick order — which model goes first

<!-- Generated from src/lib/ai/pickOrder.ts. Do not edit by hand:
     change the ladder there, then run
     PICK_ORDER_WRITE=1 npx vitest run src/lib/ai/pickOrder.test.ts -->

Read this BEFORE you pick a model for anything — a voice, a picture, a clip, an AI call.
Rung 1 is the default. A rung below it is used only when the one above is down, out or
refusing. Anything else installed is used only when the owner names it.
The same ladders are on screen in Jarvis › Toolbox › Router, at the top.

## Speaking (voice)

Every app that talks out loud: Jarvis's answers, the voice preview, Alex, AI Live Studio.

1. **Phonon · your PC** (free, picked first) — Always first. The voice you picked in Jarvis › Voice, on the processor, no key, works offline. `tools/phonon-tts (127.0.0.1:8123) · src/lib/voice-settings/localPhonon.ts speakFirst`
2. **fish.audio · cloud** (paid, backup) — Only when Phonon is not answering (a phone, the laptop asleep) AND a FISH_API_KEY is saved. `src/lib/voice-studio/backend.ts resolveTtsPlan`
3. **Edge online voice** (free, then 3rd) — Alex's live face only, when Phonon is not running. `tools/live-face/serve.py`
4. **The browser's own voice** (free, then 4th) — Last resort, so an answer is never silent. The robot voice — a sign the rungs above are down. `src/lib/jarvis/useVoice.ts`

Never: ElevenLabs or any other paid voice, unless you name it.

## Drawing pictures

Every picture an app or a session draws: heroes, icons, posters, character sheets.

1. **Nano Banana 3 · Google Flow** (free, picked first) — The day's FIRST set only (20 a day), or when one image is asked for by name as nb3. `tools/jarvis-flow/flow-set.mjs NB3_LEADS_PER_DAY · docs/images.md`
2. **Nano Banana 2.1 · Google Flow** (free, backup) — Every set after the first (400 a day). `tools/jarvis-flow · docs/images.md`
3. **Flux 2 Klein · your GPU** (free, then 3rd) — The backup: Google Flow down, signed out or out of pictures for the day. Steps down by itself. `tools/jarvis-flow → WanGP in Pinokio`

Never: OpenRouter, GPT Image, DALL·E, Gemini image or any paid source, unless you name it.

## Making video

Every generated clip. Free first: Google Flow's daily credits, then your own graphics card.

1. **gflow video · Veo 3.1 Lite** (free, picked first) — Always first (owner, 2026-12-30). 4 to 8 seconds from words, a start picture or reference pictures. 50 free credits a day per account, 10 a clip; out on one account, the next; out on all, a popup asks for another. `tools/gflow-video (node video.mjs make) · tools/gflow-video/API.md`
2. **MiniMax H3 · your GPU** (free, backup) — The backup: gflow video out of credits, refused or signed out. First only for a clip driven by your own audio, a stitched film whose frames must match, or more than 10 seconds. `WanGP in Pinokio · C:\pinokio\api\wan`
3. **Wan 2.1 / 2.2 · your GPU** (free, then 3rd) — After H3: when H3 is down, or for a short quick take where H3 is overkill. `WanGP in Pinokio`

Never: muapi, Higgsfield, Kling, Sora, Seedance, RunPod or a paid Veo API, unless you name it. Veo only through gflow video.

## Reading pictures and sound

A photo, a screenshot or a recording handed to any app. Pinned in front of whatever the app picked.

1. **Nemotron 3.5 Super VL** (free, picked first) — First for any picture or video. `src/lib/ai/assigned.ts PINNED`
2. **particle-1** (free, backup) — When the one above is refusing or down. `src/lib/ai/assigned.ts PINNED`
3. **gemma-4-31b-it** (free, then 3rd) — When the one above is refusing or down. `src/lib/ai/assigned.ts PINNED`
4. **Nemotron 3 Nano Omni** (free, then 4th) — First for anything with sound in it; last for a plain picture (slow). `src/lib/ai/assigned.ts PINNED`

## Thinking (app AI calls)

Every aiFetch call an app makes without naming a model. Free first; a paid rung only for what free cannot do. Your front-page pick overrules all of it.

1. **Nemotron 3.5 Super VL** (free, picked first) — Anything with a picture or video in it `src/lib/ai/router.ts TIER_RULES`
2. **INTELLECT-4** (free, picked first) — Ordinary text questions `src/lib/ai/router.ts TIER_RULES`
3. **Nemotron 3 Nano Omni** (free, picked first) — Anything with sound in it `src/lib/ai/router.ts TIER_RULES`
4. **OpenRouter free pool** (free, backup) — When the free model for that job is down `src/lib/ai/router.ts TIER_RULES`
5. **DeepSeek V4.1 Flash** (paid, only if needed) — Only when needed: a bit more complicated, or strict JSON was asked for `src/lib/ai/router.ts TIER_RULES`
6. **MiMo-V2.6-Flash** (paid, only if needed) — Only when needed: sound or video the free listener could not take, or that needs strict JSON `src/lib/ai/router.ts TIER_RULES`
7. **GPT-6 Luna Pro** (paid, only if needed) — Only when needed: the hardest questions `src/lib/ai/router.ts TIER_RULES`
8. **Jev Router** (paid, only if needed) — Only when needed: could take too long, or is enormous `src/lib/ai/router.ts TIER_RULES`

## Jarvis chat brain

Who answers in the chat when nothing is picked in its model menu. A pick moves to the top.

1. **Claude · cloud (OpenRouter)** (paid, picked first) — First when nothing is picked in the chat's model menu. `src/lib/jarvis-brain/ladder.ts`
2. **Claude · your plan on the PC** (your plan, backup) — When the cloud fails and the PC helper is up. `src/lib/jarvis-brain/ladder.ts`
3. **Nemotron 3.5 Super VL** (free, then 3rd) — The free floor, so a turn never ends in an apology. `src/lib/jarvis-brain/ladder.ts`

## Making music

Songs, hooks and persona takes in Music Creator and Jarvis Audio Studio.

1. **ACE-Step 1.5 · your PC** (free, picked first) — Always first, whenever the PC studio is up. `tools/music-local (127.0.0.1:3393) · music-creator/studio.tsx renderLocal`
2. **The cloud music server (YuE 2)** (paid, backup) — Only with the PC off. **Down:** Its pod was deleted, so with the PC off no song is made today. `music-creator/studio.tsx jobs/song`
