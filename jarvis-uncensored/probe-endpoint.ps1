# Probe an OpenAI-compatible endpoint (LM Studio, vLLM on RunPod, llama.cpp).
# Verifies the two things JARVIS actually needs: a model list, and a chat completion.
#
#   .\probe-endpoint.ps1
#   .\probe-endpoint.ps1 -Url http://127.0.0.1:1234/v1 -ApiKey lm-studio
#   .\probe-endpoint.ps1 -Url https://abc123-8000.proxy.runpod.net/v1 -ApiKey sk-xxx
#
# This machine's execution policy refuses unsigned scripts, so run it as:
#   powershell -NoProfile -ExecutionPolicy Bypass -File .\probe-endpoint.ps1

[CmdletBinding()]
param(
  [string]$Url    = "http://127.0.0.1:1234/v1",
  [string]$ApiKey = "lm-studio",
  [string]$Model  = "",
  [int]$MaxTokens = 120
)

$ErrorActionPreference = "Stop"
$base   = $Url.TrimEnd("/")
$auth   = @{ Authorization = "Bearer $ApiKey"; "Content-Type" = "application/json" }
$failed = 0

function Section($t) { "" ; "=== $t ===" }

# ---- 1. is anything listening? ---------------------------------------------
Section "1. Model list  ($base/models)"
try {
  $models = Invoke-RestMethod -Uri "$base/models" -Headers $auth -TimeoutSec 30
  $ids = @($models.data | ForEach-Object { $_.id })
  if ($ids.Count -eq 0) {
    "  Reachable, but it reports ZERO models. Load one first."
    "  LM Studio:  lms load <model>   /   or press Load in the app."
    $failed++
  } else {
    "  Reachable. $($ids.Count) model(s):"
    $ids | ForEach-Object { "    - $_" }
    if (-not $Model) { $Model = $ids[0] }
    "  Using: $Model"
  }
} catch {
  "  FAILED: $($_.Exception.Message)"
  "  Server likely not running.  lms server start   (then)   lms server status"
  exit 1
}

# ---- 2. can it actually answer? -------------------------------------------
Section "2. Chat completion  (model=$Model)"
$body = @{
  model      = $Model
  messages   = @(
    @{ role = "system"; content = "You are a terse test harness. Answer in one short sentence." }
    @{ role = "user";   content = "Reply with exactly: endpoint ok" }
  )
  max_tokens  = $MaxTokens
  temperature = 0
  stream      = $false
} | ConvertTo-Json -Depth 6

$sw = [System.Diagnostics.Stopwatch]::StartNew()
try {
  $res = Invoke-RestMethod -Uri "$base/chat/completions" -Headers $auth -Method Post -Body $body -TimeoutSec 300
  $sw.Stop()
} catch {
  $sw.Stop()
  "  FAILED after $([int]$sw.Elapsed.TotalSeconds)s: $($_.Exception.Message)"
  "  A 404 here usually means the model id is wrong; a 400 usually means the body shape is."
  exit 1
}

$choice = @($res.choices)[0]
$text   = $choice.message.content
if (-not $text) { $text = $choice.message.reasoning_content }
$usage  = $res.usage
$secs   = [math]::Max($sw.Elapsed.TotalSeconds, 0.001)

"  Answer: $($text -replace '\s+', ' ')"
"  Finish: $($choice.finish_reason)"
if ($usage) {
  "  Tokens: $($usage.prompt_tokens) in / $($usage.completion_tokens) out"
  if ($usage.completion_tokens -gt 0) {
    "  Speed:  {0:N1} tok/s (wall clock, includes prefill)" -f ($usage.completion_tokens / $secs)
  }
} else {
  "  (server did not report usage)"
}
"  Wall:   {0:N2}s" -f $secs

# ---- 3. what JARVIS should be told ----------------------------------------
Section "3. Paste into .env.local"
"  LOCAL_LLM_URL=$base/chat/completions"
"  LOCAL_LLM_MODEL=$Model"
"  LOCAL_LLM_API_KEY=$ApiKey"

"" 
if ($failed -gt 0) { "Probe finished with warnings." ; exit 1 }
"Probe passed."
