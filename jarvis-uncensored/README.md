# Uncensored models for JARVIS — local (LM Studio) + backup (RunPod)

Checked against this machine on **2026-11-02**. Sources: the two videos' transcripts,
Hugging Face file listings (exact byte sizes), RunPod/GPU price indexes.

---

## 1. The three verdicts, up front

### "Do I have space?" — Barely. One 8B model, not the video's 30B.

| | |
|---|---|
| Disk | **475 GB total, 20.7 GB free** (4.4%) |
| GPU | RTX 3050 6 GB Laptop |
| RAM | 32 GB (10 GB free right now — the machine is already committing 37.7 GB) |
| CPU | Ryzen 5 7235HS, 8 threads |

A GGUF is just a file, so disk is the hard gate:

| Model (the ones the videos use) | File size | Fits in 20.7 GB? |
|---|---|---|
| Qwen3-8B abliterated, Q4_K_M | **5.0 GB** | Yes, comfortably |
| gpt-oss-20b NEO Plus Uncensored, IQ4_NL | **11.8 GB** | Yes, leaves 9 GB — tight |
| Qwen3-30B-A3B abliterated, Q4_K_M | **18.6 GB** | **No** — leaves 2 GB, Windows will choke |
| gpt-oss-20b NEO, Q5_1 | 15.7 GB | No — leaves 5 GB |

The 30B "obliterated Qwen3" in video 1 is the one you can't have on this laptop. It
needs 18.6 GB of disk *and* ~20 GB of fast memory to be pleasant. That's the RunPod case.

Reclaimable first (so the model has room to breathe):
- `%LOCALAPPDATA%\lm-studio-updater\installer.exe` — **0.72 GB** LM Studio installer that
  was never run (see §2)
- `%LOCALAPPDATA%\pip` (2.5 GB), `%LOCALAPPDATA%\npm-cache` (2.9 GB), `%LOCALAPPDATA%\Temp` (1.6 GB)
- `%LOCALAPPDATA%\Claude-Data` is **14.5 GB** — worth a look, not worth deleting blind

Freeing ~8 GB is realistic and gives you a comfortable margin. Do this before downloading.

### "Would that work?" — Yes for 8B. The 20B works but grudgingly. The 30B, no.

6 GB of VRAM is the real ceiling. Rough expectation with LM Studio on this laptop:

| Model | Placement | Speed you should expect |
|---|---|---|
| Qwen3-8B ablit. Q4_K_M (5.0 GB) | 100% GPU, 8–16K context | **25–40 tok/s** — feels like ChatGPT |
| gpt-oss-20b NEO IQ4_NL (11.8 GB) | ~6 GB VRAM + ~6 GB RAM, MoE so only 3.6B active | 8–14 tok/s — usable, not snappy |
| Qwen3-30B-A3B Q4_K_M (18.6 GB) | 6 GB VRAM + 13 GB RAM, disk-swapping | 2–4 tok/s — don't |

Also worth knowing: gpt-oss-20b is a *reasoning* model. It burns hundreds of thinking
tokens before answering, which at 10 tok/s means 30+ seconds of silence per turn.
For a JARVIS that answers in a chat box, the 8B is the better daily driver.

### "Put it in my JARVIS?" — Yes, and it's a small change, but with one catch.

Every AI call in the hub already goes through **one** function:
`src/lib/ai/provider.ts` → `endpointFor()`. OpenRouter is the primary, the Vercel AI
Gateway is the fallback, both speak OpenAI-compatible `/chat/completions`. LM Studio's
server is the *same shape* on `http://127.0.0.1:1234/v1/chat/completions`.

So: one third provider, `"local"`, and the existing fallback machinery does the rest —
if LM Studio isn't running, the call retries OpenRouter automatically.

**The catch:** the hub is deployed on Vercel. Vercel cannot reach `127.0.0.1` on your
laptop. So:

- **On the laptop** (`npm run dev`, or the built server running locally) → local model works.
- **On the deployed site** → local model is unreachable, falls back to OpenRouter.
  Unless you point the same env var at a **RunPod pod URL** — which is exactly your plan B.

That is the whole design: *one* provider id, *one* env var for the URL. LM Studio when
you're at the laptop, RunPod when you're not, OpenRouter as the invisible safety net.
See `provider-local.patch.md` for the exact edits.

---

## 2. LM Studio — installed as "Bionic" (standing state, verified)

Correction to an earlier note in this doc: LM Studio 1.x **is** installed. It renamed
itself, which is why a search for "LM Studio" folders finds nothing:

- App: `C:\Program Files\Bionic\Bionic.exe` (+ Start Menu `Bionic.lnk`)
- CLI: `~/.lmstudio/bin/lms.exe` (1.3.3)
- Models: `deepseek-r1-0528-qwen3-8b-abliterated` (5.03 GB) + nomic embedding
- Server: **ON, port 1234** — started with `lms server start -p 1234`

**`lms ls` / `lms server start` fail while the app is closed.** LM Studio 1.x runs the
model service inside the app, so the CLI is only a remote control:

```
Error: No running LM Studio or Bionic app, and no valid installation was found.
```

Order matters: launch Bionic, then the CLI works. Also note the port is remembered from
the last start — it came up on 1235 once, so always confirm with `lms server status`
rather than assuming 1234.

Still true, and still worth fixing: **Ollama is a broken leftover** — registry says
0.34.2 is installed at
`AppData\Local\Programs\Ollama\`, but `ollama.exe` is gone and `~/.ollama/models` is
empty. Ignore it, or uninstall it properly; don't build on it.

### Step 1 — install LM Studio

Run the staged installer (it's already downloaded):

```powershell
Start-Process "$env:LOCALAPPDATA\lm-studio-updater\installer.exe"
```

Then launch LM Studio once. That's what creates the runtime backends
(`~/.lmstudio/extensions/backends/…` already has llama.cpp CUDA builds, so the CLI
came from a real install somewhere — the GUI just isn't registered).

### Step 2 — start the server, and make it stay up

```powershell
cd $env:USERPROFILE\.lmstudio\bin
.\lms.exe server start
.\lms.exe server status      # want: Server: ON, port 1234
```

Have it start with Windows so JARVIS never finds a dead port:

```powershell
# optional but recommended
schtasks /create /tn "LM Studio Server" /tr "\"$env:USERPROFILE\.lmstudio\bin\lms.exe\" server start" /sc onlogon /rl highest
```

### Step 3 — fetch a model sized for 6 GB

The reliable route is direct download into `~/.lmstudio/models`, then `lms import`.
Or in the GUI: search the model name in the Discover tab and click download.

**Daily driver (start here):**

```
mradermacher/Qwen3-8B-abliterated-GGUF  →  Qwen3-8B-abliterated.Q4_K_M.gguf   (5.03 GB)
```

```powershell
lms get "Qwen3-8B-abliterated-GGUF/Qwen3-8B-abliterated.Q4_K_M.gguf" --yes
```

**The 20B from the video, if you want to try it** (works, slower, tight on disk):

```
DavidAU/OpenAi-GPT-oss-20b-abliterated-uncensored-NEO-Imatrix-gguf
  → OpenAI-20B-NEOPlus-Uncensored-IQ4_NL.gguf   (11.8 GB)
```

**Load settings that keep it off the pagefile:**

- Context length: **8192** to start (16384 only if you watch RAM)
- GPU offload: **max** for the 8B; for the 20B expect a partial split
- Flash attention: on
- Keep a *single* model loaded — you have 6 GB, not 24

Both GGUFs are plain llama.cpp files, which is why they load in LM Studio even though
the video notes some Hugging Face repos only ship Ollama variants. `mradermacher`'s and
`DavidAU`'s GGUF repos work in either.

### Step 4 — confirm the API answers

```powershell
# in this folder — bypass is needed, this box refuses unsigned scripts
powershell -NoProfile -ExecutionPolicy Bypass -File .\probe-endpoint.ps1
```

It hits `/v1/models` and then a real chat completion, and prints the model id JARVIS
should be told to use. Expect Qwen3 to expose `qwen3-8b-abliterated` or similar —
**copy the exact id it prints** into `LOCAL_LLM_MODEL`.

### Step 5 — wire JARVIS

Set in `.env.local` of `C:\Users\honey\Projects\ultimate-assistant-os`:

```
LOCAL_LLM_URL=http://127.0.0.1:1234/v1/chat/completions
LOCAL_LLM_MODEL=<the id probe-endpoint printed>
LOCAL_LLM_API_KEY=lm-studio
```

Then apply `provider-local.patch.md`, restart, and pick **Local** in the hub's AI panel.

Sanity check the whole loop: `/apps/new-jarvis`, ask it something, and watch the LM
Studio server log (`lms log stream`) light up.

---

## 3. Backup: RunPod for when you're not on the laptop

This is the part video 2 is about, and it is the *same code path* — only the URL changes.
Your hub already has a `runpod/` folder, `RUNPOD_API_KEY` and `RUNPOD_ENDPOINT_ID` set,
so the account and the pattern already exist.

### Why a pod and not Serverless, for this

- **A pod** (GPU instance) runs an OpenAI-compatible server 24/7 while it's up, has a
  fast time-to-first-token, and costs by the second. Best when you'll chat for a while.
- **Serverless** scales to zero, so it costs nothing while idle — but a 20B+ model has a
  *cold start* of 1–3 minutes, which is miserable for a chat. Good for batch jobs.

For a JARVIS you talk to, a pod you start/stop is the honest choice.

### Sizing, and what it costs

Qwen3-30B-A3B Q4_K_M is 18.6 GB — a **24 GB card** holds it with room for ~16K context.
So: RTX 4090 24 GB or RTX A5000 24 GB, not an H100.

RunPod RTX 4090 24 GB runs about **$0.34/hr (Community) to $0.69/hr (Secure Cloud)**;
the wider market floor for a 4090 is around **$0.35/hr** as of Nov 2026. A100 80 GB is
roughly $0.89/hr, H100 $1.80/hr — you do not need either for a 30B MoE.

Math: 2 hours a week ≈ **$3–6/month**. One 8-hour workday ≈ $3–6. This is cheap *if you
stop the pod*. A pod left running for a month is ~$250–500 — that is the only real risk.

### Deploy it (15 minutes, once)

1. **RunPod → Deploy → Pod → GPU**: RTX 4090, 24 GB. Pick the **vLLM** template, or
   `runpod/pytorch:2.4.0-py3.11-cuda12.4.1-devel-ubuntu22.04` and install vLLM.
2. **Model**: Qwen3-30B-A3B abliterated. Either `huihui-ai/Qwen3-30B-A3B-abliterated`
   directly, or `mradermacher/Qwen3-30B-A3B-abliterated-GGUF` + `--quantization` off and
   the GGUF path.
3. **Serve OpenAI-compatible**, and bind the public port:

```bash
python -m vllm.entrypoints.openai.api_server \
  --model huihui-ai/Qwen3-30B-A3B-abliterated \
  --served-model-name qwen3-30b-abliterated \
  --host 0.0.0.0 --port 8000 \
  --max-model-len 16384 \
  --gpu-memory-utilization 0.92
```

4. **Expose HTTP 8000** in the pod's "Connect" panel → you get
   `https://<pod-id>-8000.proxy.runpod.net`.
5. **Auth**: put a token in front of it. Either vLLM's `--api-key <long-random-string>`
   (simplest), or Cloudflare Access / RunPod's proxy auth. **Never leave an abliterated
   30B open on a public URL** — it will be found and used, and it's your bill.
6. **Point JARVIS at it** — same two env vars, different values:

```
LOCAL_LLM_URL=https://<pod-id>-8000.proxy.runpod.net/v1/chat/completions
LOCAL_LLM_MODEL=qwen3-30b-abliterated
LOCAL_LLM_API_KEY=<the same long-random-string>
```

That works from the deployed Vercel site too, because it's a public URL. Stop the pod
when you're done; the hub falls back to OpenRouter the moment it stops answering.

### Or: keep the laptop experience and skip the pod

If the goal is only "same uncensored model, anywhere", an 8B on a pod is overkill —
`openrouter.ai` hosts abliterated/uncensored community models, and the hub already
prefers OpenRouter. It's uncensored, it's per-token, and there's nothing to keep alive.
The tradeoff: you no longer control the weights, and the model is someone else's
fine-tune of the same base.

---

## 4. About "DeepSeek V4.1 Flash 1017 abliterated"

You asked for this one specifically, so here is the straight answer: **it exists, and it
cannot run on this laptop — or on a single 24 GB pod.**

Real file listings from Hugging Face:

| Build | Files | Total on disk |
|---|---|---|
| `orcarouter/DeepSeek-V4.1-Flash-1017-abliterated-GGUF` — `Mix-128G` | 5 shards (110.6 + 47.9 + 47.9 + 17.6 + 0.55 GB) | **224.6 GB** |
| `huihui-ai/…-1017-abliterated-GGUF` — `UD-IQ1_S` (the *smallest* published quant) | 5 shards | **233 GB** |

The smallest quant anyone has published is still a **~230 GB download needing a 128 GB+
accelerator**. Compare that to your 20.7 GB of free disk and 6 GB of VRAM.

So the honest options are:

1. **Rent the real thing.** RunPod H200 141 GB (~$3.20/hr) or a multi-GPU pod for the
   225 GB `Mix-128G` build, plus a ~250 GB network volume, and a first-time download
   measured in tens of minutes. That is a *different* setup from the "cheap backup" you
   were planning — it's a $3+/hr job, not a $0.35/hr one. Doable, just not casual.
2. **Run a DeepSeek-flavoured abliterated 8B on the laptop.** This is what actually
   delivers the experience you want today:
   - `huihui-ai/DeepSeek-R1-0528-Qwen3-8B-abliterated` (GGUF via `noteventhrice`, Q4 ~5 GB)
   - `mradermacher/DeepSeek-R1-Distill-Llama-8B-Abliterated-GGUF` (Q4 ~4.9 GB)
   - `mradermacher/DeepSeek-R1-Distill-Qwen-8B-Abliterated-GGUF`

   Same refusal-removal treatment, same family name, runs at 25–40 tok/s on your GPU.
   The tradeoff is real: an 8B distill is a much smaller brain than V4.1 Flash, so it
   will be dumber on hard questions while being just as willing to answer them.
3. **Both.** 8B locally for daily chat, V4.1 on a rented H200 for the rare heavy session.
   The patch below supports exactly this — you change the URL, not the code.

My recommendation: start with option 2 to get JARVIS wired and working, and treat the
H200 as the "when I actually need the big one" button. Spending $3/hr to discover the
plumbing works is the wrong order.

---

## 5. Honest caveats

- **Abliterated models are measurably worse at real work.** Removing the refusal
  direction also removes some calibration: expect more confident nonsense on factual
  questions, more loopiness in long agent chains. That is why this is a *second*
  provider behind an explicit pick, not the hub's default — your JARVIS routes real
  work through it, and `src/lib/ai/router.ts` exists precisely to send different jobs
  to different models. Don't let the abliterated 8B run your file-extraction pipeline.
- **Keeping it local has one strong argument.** On LM Studio with the server bound to
  127.0.0.1, no prompt leaves the machine — which is what video 1 is really selling, and
  it's real. On a RunPod pod, every prompt crosses the public internet to a rented GPU.
  If the value for you is privacy rather than "no refusals", the pod is a downgrade.
- **Use it on systems you own.** The videos use "how do I get on my neighbour's Wi-Fi"
  as a demo. Actual unauthorized access is a crime regardless of which model wrote the
  exploit, and a RunPod pod with your card on it is a tidy paper trail.
- **Don't delete your OpenRouter path.** The whole point of wiring this as a *fallback-
  capable* third provider is that the hub keeps working when the pod is down, LM Studio
  is closed, or you're on a plane.

---

## Files

- `provider-local.patch.md` — exact edits to add the `local` provider
- `probe-endpoint.ps1` — verify an OpenAI-compatible endpoint before wiring it in
