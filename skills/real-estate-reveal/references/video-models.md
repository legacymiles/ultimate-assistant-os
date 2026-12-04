# Video engine: which model makes the clips

> **Ranked by the owner, 2026-12-04.** `{{VIDEO_ENGINE}}` is **MiniMax H3 on WanGP in
> Pinokio** — free, local, on their own GPU. Every paid engine below it is reached ONLY if
> the owner names it in their request; never fall back to one because WanGP is down or a
> clip failed. If WanGP is not running, start it (`C:\pinokiopi\wan`) or say so.
> The rest of the skill only reads `{{VIDEO_ENGINE}}` from here.

## What a clip needs, whatever the model

| Need | Why |
|---|---|
| **Image-to-video** anchored on a real listing photo | Keeps the house real (source of truth) |
| **First + last frame control** if the model has it | Lets clips chain with no cut. Last frame of N = first frame of N+1 |
| 16:9, 1080p or higher, 5–8 s, **no audio** | The desktop scrub source |
| Slow, single-direction camera | Scrubbing backwards has to look as good as forwards |
| No people, text or logos | They warp while scrubbing and date the footage |

Per-clip prompt shape (engine-neutral):
```
[start frame: <image file>] [end frame: <next image file or last frame of previous clip>]
Slow cinematic <push-in | glide | orbit | crane up | pull back> <from → to>, steady gimbal,
real estate film, architecture unchanged, same furniture/finishes/landscaping, natural
<dusk | daylight | night> light, subtle <water | foliage | light> motion, no people, no text, no audio.
```

## Order (owner's ranking)

| # | Engine | How it is reached from here | First/last frame | Notes |
|---|---|---|---|---|
| **1** | **MiniMax H3 on WanGP in Pinokio** — `{{VIDEO_ENGINE}}` | `node tools/h3-render/render.mjs --where local --prompt-file <shot.txt> --ref <photo> --out <clip.mp4>` in `C:/dev/jarvis-plugins-studios` | first frame (`--ref`) | **FREE**, the owner's own GPU, ~6 min a clip. The default and usually the only one you need. Chain clips with the `h3-scene-continuity` skill, since there is no end-frame pin |
| 2 | Seedance 2 (`bytedance/seedance-2.0`) | **PAID.** The hub's AI Gateway path, `src/app/api/seedance/route.ts` (`AI_VIDEO_MODEL`, `AI_GATEWAY_API_KEY`) | first frame (image) | What the source video used. Only if the owner names it |
| 3 | MiniMax H3, hosted API | **PAID.** The hub's Auteur backends in `src/lib/auteur/server/video/` (`MINIMAX_API_KEY`) | first **and last** — the only engine here that pins an end frame | Only if the owner names it, or asks for seamless end-frame chaining |
| 4 | Higgsfield MCP (`https://mcp.higgsfield.ai/mcp`) | **PAID.** | An MCP connector. Optional, and the owner does not want it required | model-dependent | The video's route. It exposes Seedance and other models behind one account. **Owner uses the `higgsfield-models` skill (muapi.ai, MUAPI_API_KEY) instead of the MCP** |
| 5 | H3 on RunPod Serverless | **PAID per second.** The Auteur `runpod` backend | first frame | Superseded by row 1, which is the same model for nothing |
| — | **Stills fallback, no key** | `scripts/prep-clips.mjs --kenburns` turns a photo into a slow push clip | n/a | Always works. The site stays complete and the clips can be swapped later |

Rules:
1. No key set means use the stills fallback, and tell the owner which clips are stand-ins.
2. A paid render needs a yes first: say the engine, the clip count and a rough cost.
3. If a key is missing, add the blank line to `.env.local` and show the owner that exact line.
4. After any engine run, put every clip through `scripts/prep-clips.mjs` before the site uses it.
