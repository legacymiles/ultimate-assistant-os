# Model picker: OpenRouter and Bionic

A configuration-only DeepSeek Harness bundle that adds two provider routes to
`@deepseek-ai/dsh-llm-pi-ai`:

- **OpenRouter** (`https://openrouter.ai/api/v1`, OpenAI Chat Completions):
  the models the user had before the old plugin broke — GLM 5.3 free, GLM
  Latest free, OpenRouter's Free Models Router, Nemotron 3.5 Super VL free,
  and GLM 5.3 paid. (Muse Ember 1.1 free is no longer offered by OpenRouter;
  the paid `meta/muse-ember-1.1` remains available.) The key is the
  `OPENROUTER_API_KEY` credential reference (no secret in this bundle).
- **Bionic (local)** (`http://127.0.0.1:1235/v1`, OpenAI Chat Completions): the
  two abliterated models running in the Bionic app (an LM Studio fork):
  - `huihui-qwen3.5-4b-abliterated` — Qwen 3.5 4B Abliterated
  - `muse-glimmer-30b-abliterated` — Muse Glimmer 30B Abliterated (vision)

## Bionic

Bionic's local server is served by `Bionic.exe` itself, so it dies whenever
the app closes. To keep it up across restarts, `start-bionic.ps1` (in this
folder) is installed as a Startup-folder shortcut (`Start Bionic Local
Server.lnk`): it runs `lms server start` and pre-loads the Qwen at logon.
Run it by hand to bring everything back up without rebooting:

```powershell
& "C:\Users\honey\Projects\ultimate-assistant-os\tools\dsh-model-picker\start-bionic.ps1"
```

The two models are loaded on demand (just-in-time). Both are **reasoning**
models — they spend output tokens on thinking (`reasoning_content`) before the
answer, which is why `maxTokens` must stay generous or replies are cut off
with "Output token limit reached".

- **Qwen 3.5 4B Abliterated** (text only) — loaded at a **131,072**-token
  context. The harness prompt is ~28k tokens, so this leaves ~100k headroom;
  still use a **new** chat for long work.
- **Muse Glimmer 30B Abliterated (vision)** — the model that accepts images.
  It is an 18 GB 30B that runs mostly on CPU (6 GB laptop GPU), so loading
  takes ~1.5 min and inference is slow. Load it before sending images:

  ```powershell
  & "C:\Users\honey\AppData\Local\Programs\Bionic\resources\app\.webpack-bionic\lms.exe" load muse-glimmer-30b-abliterated --context-length 65536 --parallel 1 --yes
  ```

The Muse's earlier "paging file is too small" failure is fixed: Windows'
pagefile on this PC is now 24 GB initial / 48 GB max, and the model loads.

## Install

Install the bundle in the active profile through the plugin manager, then pick
**OpenRouter** or **Bionic (local)** in the model menu.
