# Starts the Bionic (LM Studio fork) local model server and pre-loads the
# Qwen 4B abliterated model at its full context, so the DeepSeek Harness
# "Bionic (local)" route is ready without opening Bionic's UI.
#
# Installed as a Startup-folder shortcut so it runs at Windows logon. This is
# what keeps the server alive across restarts — Bionic's own auto-start is
# off, and the server dies whenever the Bionic app closes.

$ErrorActionPreference = 'Continue'
$lms = "C:\Users\honey\AppData\Local\Programs\Bionic\resources\app\.webpack-bionic\lms.exe"

# 1. Start the server (no-op if it is already running).
& $lms server start 2>&1 | Out-Null

# 2. Load the fast text model with its full 131072 context window, but only
#    if it is not already loaded — `lms load` is not idempotent and would
#    otherwise stack a ":2" duplicate. (The harness prompt is ~28k tokens,
#    so 131072 leaves ~100k of headroom.)
$loaded = (& $lms ps 2>&1 | Out-String)
if ($loaded -notmatch '(?m)^huihui-qwen3\.5-4b-abliterated\s') {
  & $lms load huihui-qwen3.5-4b-abliterated --context-length 131072 --parallel 2 --yes 2>&1 | Out-Null
}

# 3. (Optional) The vision model for images. It is an 18 GB 30B that runs
#    mostly on CPU: loading takes ~1.5 min and inference is slow. Leave it
#    commented so logon stays fast and light. To use images, either run the
#    line below once, or uncomment it to load at every logon.
#
# & $lms load muse-glimmer-30b-abliterated --context-length 65536 --parallel 1 --yes
