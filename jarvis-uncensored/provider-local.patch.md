# Patch: add a `local` provider to JARVIS

> **STATUS: APPLIED** to `C:\Users\honey\Projects\ultimate-assistant-os` on 2026-11-02.
> Six files changed, not four — the API gate in §4b also had to accept `"local"`, or
> the UI's own save would have been silently discarded.
>
> Unverified: `node_modules` in that project is **empty** (0 entries), so `vitest` and
> `tsc` could not run. Run `npm i` there, then `npx vitest run src/lib/ai`, then a real
> `npx tsc --noEmit`. Type review below was done by inspection.

Four files, ~40 lines. The existing fallback machinery does the rest: if the local
endpoint doesn't answer, `fallbackFor()` already retries on OpenRouter.

> Paths below are relative to `C:\Users\honey\Projects\ultimate-assistant-os`.
> After applying: `npx vitest run src/lib/ai` then restart the dev server.

---

## 1. `src/lib/ai/settings.ts`

Widen the union — line 18:

```diff
-export type ProviderId = "openrouter" | "vercel-gateway";
+export type ProviderId = "openrouter" | "vercel-gateway" | "local";
```

And in `normalise()` — line 94, or the saved choice silently resets to `"auto"`:

```diff
-    choice: r.choice === "openrouter" || r.choice === "vercel-gateway" ? r.choice : "auto",
+    choice:
+      r.choice === "openrouter" || r.choice === "vercel-gateway" || r.choice === "local"
+        ? r.choice
+        : "auto",
```

No change needed to `saveSettings` — its `patch` type is derived from `AiSettings`.

---

## 2. `src/lib/ai/provider.ts`

Add the endpoint, next to `GATEWAY_URL` (line 60):

```ts
/**
 * Any OpenAI-compatible server the owner runs themselves: LM Studio on
 * 127.0.0.1:1234 when they are at the laptop, a RunPod vLLM pod when they are
 * not. Same request shape as both cloud providers, so nothing else changes —
 * only this URL does, which is why it is ONE env var and not two providers.
 */
const LOCAL_URL = process.env.LOCAL_LLM_URL?.trim();

/**
 * The model a self-hosted server should answer as. LM Studio ignores a model
 * it has not loaded, and RunPod's vLLM has its own `--served-model-name`, so
 * this is never guessed from the owner's cloud picks: the hub's `model`
 * setting is an OpenRouter id ("anthropic/claude-opus-5") and passing that to
 * a local llama.cpp would be a 404.
 */
const LOCAL_MODEL = process.env.LOCAL_LLM_MODEL?.trim() || "local-model";

/** What the local server is called in the ledger and the status panel. */
export const LOCAL_NAME = process.env.LOCAL_LLM_NAME?.trim() || "Local / RunPod";
```

`endpointFor()` — insert before the gateway branch (line 68):

```diff
   if (provider === "openrouter") {
     const key = process.env.OPENROUTER_API_KEY;
     return key ? { url: "https://openrouter.ai/api/v1/chat/completions", key, provider } : null;
   }
+  if (provider === "local") {
+    // A self-hosted server still wants SOME Authorization header, but LM Studio
+    // accepts any value. RunPod pods get a real one from `--api-key`.
+    return LOCAL_URL
+      ? { url: LOCAL_URL, key: process.env.LOCAL_LLM_API_KEY?.trim() || "lm-studio", provider }
+      : null;
+  }
   // VERCEL_OIDC_TOKEN authenticates to the gateway only …
```

`aiEndpoint()` needs **no change** — `if (choice !== "auto") return endpointFor(choice)`
already covers it. `fallbackFor()` also needs none: a local primary falls through to
`endpointFor("openrouter")`, which is exactly the wanted behaviour.

`sendable()` — line 280, the model in the body has to become the local id:

```diff
 function sendable(body: Record<string, unknown>, model: string, provider: ProviderId): string {
-  const out: Record<string, unknown> = { ...body, model };
+  // The local server only knows its own model name; an OpenRouter id would 404.
+  const out: Record<string, unknown> = { ...body, model: provider === "local" ? LOCAL_MODEL : model };
   if (provider === "openrouter") out.usage = { include: true };
   if (body.stream === true) out.stream_options = { include_usage: true, ...(body.stream_options as object) };
   return JSON.stringify(out);
 }
```

`usage: { include: true }` stays OpenRouter-only — correct as written, llama.cpp would
ignore it but vLLM's strict schema may not.

That last change means the ledger records the OpenRouter id on a call the local server
actually answered (`usedModel` is set before `sendable`). If you want the spend panel
to be exact, set `usedModel = LOCAL_MODEL` in the same place:

```ts
    usedModel = model;
+   if (usedProvider === "local") usedModel = LOCAL_MODEL;
```

---

## 3. `src/lib/ai/status.ts`

`LABEL` is the only exhaustive `Record<ProviderId, …>` in the codebase — it will fail
typecheck until it's extended. Line 79:

```diff
-const LABEL: Record<ProviderId, string> = { openrouter: "OpenRouter", "vercel-gateway": "Vercel AI Gateway" };
+const LABEL: Record<ProviderId, string> = {
+  openrouter: "OpenRouter",
+  "vercel-gateway": "Vercel AI Gateway",
+  local: LOCAL_NAME,
+};
```

`remaining()` hits a credit URL per provider — guard it, because a pod has no `/credits`
endpoint (line 61):

```diff
 async function remaining(id: ProviderId, key: string): Promise<number | null> {
   const hit = creditCache[id];
   if (hit && Date.now() - hit.at < 60_000) return hit.value;
+  // A self-hosted server has no credit to read: the owner is paying by the hour,
+  // which is the pod's dashboard's job, not this panel's.
+  if (id === "local") return null;
   let value: number | null = null;
```

Add it to the list the panel renders, line 90, and fix the "no key set" wording that
currently assumes exactly two providers:

```diff
-    (["openrouter", "vercel-gateway"] as ProviderId[]).map(async (id): Promise<ProviderStatus> => {
+    (["openrouter", "vercel-gateway", "local"] as ProviderId[]).map(async (id): Promise<ProviderStatus> => {
```

```diff
-      if (!ep) return { ...base, level: "warn", message: `No key set (${id === "openrouter" ? "OPENROUTER_API_KEY" : "AI_GATEWAY_API_KEY"}).` };
+      if (!ep)
+        return {
+          ...base,
+          level: "warn",
+          message:
+            id === "local"
+              ? "Not configured (set LOCAL_LLM_URL)."
+              : `No key set (${id === "openrouter" ? "OPENROUTER_API_KEY" : "AI_GATEWAY_API_KEY"}).`,
+        };
```

Also add to the `KEYS` list near line 47 so the panel reports it:

```ts
  { name: "LOCAL_LLM_URL", set: false, usedBy: "Local uncensored model — LM Studio on this laptop, or a RunPod pod" },
```

Import `LOCAL_NAME` at the top of the file (line 2):

```diff
-import { UNPICKED_MODEL, aiEndpoint, endpointFor } from "./provider";
+import { LOCAL_NAME, UNPICKED_MODEL, aiEndpoint, endpointFor } from "./provider";
```

---

## 4. `src/components/hub/AiPanel.tsx`

A fourth segmented option, line 228. `Seg` already supports `disabled` and `title`:

```diff
                     options={[
                       { id: "auto", label: "Auto", title: "OpenRouter when it has a key, else the gateway" },
                       { id: "openrouter", label: "OpenRouter", disabled: !or?.configured },
                       { id: "vercel-gateway", label: "Vercel", disabled: !gw?.configured, title: "Vercel AI Gateway" },
+                      { id: "local", label: "Local", disabled: !status.providers.find((p) => p.id === "local")?.configured, title: "LM Studio here, or a RunPod pod" },
                     ]}
```

The fallback toggle's label ("retry on the other provider") becomes slightly wrong with
three providers — optional, but worth rewording to "If it fails, retry on another
provider" (line 234).

---

## 4b. `src/app/api/ai/settings/route.ts` — the gate that eats the choice

Found by grepping for every other place that assumes two providers. Line 10 whites a
saved choice against a whitelist, so `"local"` would be dropped on save and the panel
would silently snap back to Auto:

```diff
-const CHOICES: ProviderChoice[] = ["auto", "openrouter", "vercel-gateway"];
+const CHOICES: ProviderChoice[] = ["auto", "openrouter", "vercel-gateway", "local"];
```

## 5. `.env.local` / `.env.example`

```bash
# Any OpenAI-compatible server you run: LM Studio locally, or a RunPod vLLM pod.
LOCAL_LLM_URL=http://127.0.0.1:1234/v1/chat/completions
LOCAL_LLM_MODEL=qwen3-8b-abliterated
LOCAL_LLM_API_KEY=lm-studio
LOCAL_LLM_NAME=LM Studio (Qwen3-8B)
```

To switch to the pod, change only these:

```bash
LOCAL_LLM_URL=https://<pod-id>-8000.proxy.runpod.net/v1/chat/completions
LOCAL_LLM_MODEL=qwen3-30b-abliterated
LOCAL_LLM_API_KEY=<the --api-key you gave vLLM>
LOCAL_LLM_NAME=RunPod (Qwen3-30B)
```

---

## What to expect afterwards

- **LM Studio closed / pod stopped** → call fails fast, `fallback` retries OpenRouter,
  JARVIS keeps working, and the AI panel shows the local provider in red with the
  reason. That's the whole point of doing this as a *provider* rather than a rewrite.
- **Deployed on Vercel with `127.0.0.1`** → the local call fails in production, every
  time, then falls back. Expected. Use the pod URL for the deployed site, or leave
  `LOCAL_LLM_URL` unset there entirely — `endpointFor("local")` returns `null` and the
  option shows as not configured.
- **Both configured** → local first, OpenRouter second. Uncensored when you have it,
  correct-ish when you don't.

## Things this patch deliberately does NOT do

- **It does not touch `modelId()`** in `settings.ts`, which requires `vendor/model`.
  A local id like `qwen3-8b-abliterated` has no slash and would be rejected — so the
  local model is carried by `LOCAL_LLM_MODEL` instead, and the hub's `model` picker
  keeps meaning "OpenRouter model". Cleaner than loosening a validator that also
  guards the cloud picks.
- **It does not auto-detect the model** from `/v1/models`. Tempting, but it turns a
  config error into a silent wrong-model answer. `probe-endpoint.ps1` prints the id.
- **It does not add local models to `router.ts`.** The router picks models by what a
  request contains, and its table is OpenRouter ids. Letting it route to a local model
  would need per-provider ids — a real change, and pointless while one abliterated 8B
  is the entire local menu.
