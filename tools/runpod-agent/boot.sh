#!/usr/bin/env bash
# ---------------------------------------------------------------------------
# Alex on a rented GPU: LiveTalking + MuseTalk on a RunPod pod.
#
# The hub starts the pod (src/lib/realtime-agent/pod.ts) with this script as
# its boot command, fetched from /api/realtime-agent/pod/boot. Everything slow
# lands on the pod's saved drive (/workspace, a RunPod network volume), so the
# first start takes ~10 minutes and every later start under two:
#
#   /workspace/rta/livetalking   the code, pinned to the commit used on the PC
#   /workspace/rta/venv          its Python packages, on top of the image's torch
#   /workspace/rta/models        MuseTalk weights, pinned revisions
#   avatars/alex_muse            Alex, built once from his talking clip
#
# Then it runs tools/live-face/serve.py (written below by the hub) with the pod
# settings: listen on every address for RunPod's proxy, send video through the
# relay, and stop this pod after POD_IDLE_SECONDS with nobody talking.
#
# Progress is readable at :8011/status while it works, so the page can say
# where it is instead of spinning.
#
# Env from the hub: SRC_URL (Alex's clip), TURN_URLS/TURN_USER/TURN_PASS,
# POD_IDLE_SECONDS. RunPod adds RUNPOD_POD_ID. Idempotent.
# ---------------------------------------------------------------------------
set -uo pipefail

WORK=/workspace/rta
LT="$WORK/livetalking"
VENV="$WORK/venv"
PY="$VENV/bin/python"
COMMIT=c7269433a2b6ecebcd9342445d2ecc882c98b0da
AVATAR_ID=alex_muse
STATUS=/tmp/rta-status.json
mkdir -p "$WORK"

status() {
  printf '{"step":"%s","detail":"%s","at":%s}\n' "$1" "${2:-}" "$(date +%s)" > "$STATUS"
  echo "==> $1 ${2:-}"
}
fail() {
  status failed "$1"
  echo "!! $1" >&2
  # Leave the status server up so the page can read why; the hub stops the pod.
  sleep infinity
}

# A tiny status page on :8011 until the face itself is up on :8010.
python3 - "$STATUS" <<'PY' &
import http.server, sys
path = sys.argv[1]
class H(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        try:
            body = open(path, "rb").read()
        except OSError:
            body = b'{"step":"booting"}'
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)
    def log_message(self, *a):
        pass
http.server.ThreadingHTTPServer(("0.0.0.0", 8011), H).serve_forever()
PY

status booting "checking the saved drive"

# ------------------------------------------------------------ system packages
# The container disk is wiped on every stop, so these come back each start.
if ! command -v ffmpeg >/dev/null 2>&1 || ! command -v turnserver >/dev/null 2>&1; then
  status installing "system packages"
  apt-get update -qq >/dev/null && DEBIAN_FRONTEND=noninteractive apt-get install -y -qq ffmpeg libgl1 libglib2.0-0 coturn >/dev/null \
    || fail "could not install ffmpeg and coturn"
fi

# ------------------------------------------------------------ the video relay
if [ -n "${TURN_SECRET:-}" ] && [ -z "${TURN_URLS:-}" ]; then
  # The address the face's own candidates carry: the relay may only send there.
  POD_IP=$(python3 -c 'import socket; s=socket.socket(socket.AF_INET, socket.SOCK_DGRAM); s.connect(("8.8.8.8", 80)); print(s.getsockname()[0])')
  turnserver --listening-port 3478 --listening-ip 0.0.0.0 --relay-ip "$POD_IP" --allowed-peer-ip "$POD_IP" \
    --use-auth-secret --static-auth-secret "$TURN_SECRET" --realm rta --fingerprint \
    --no-tls --no-dtls --no-cli --no-multicast-peers --min-port 49160 --max-port 49400 \
    --log-file stdout --simple-log > /tmp/turn.log 2>&1 &
  sleep 1
  kill -0 $! 2>/dev/null || fail "the video relay would not start"
  echo "==> video relay up on :3478 (relaying to $POD_IP)"
fi

# ------------------------------------------------------------ the code
if [ ! -d "$LT/.git" ] || [ "$(git -C "$LT" rev-parse HEAD 2>/dev/null)" != "$COMMIT" ]; then
  status installing "LiveTalking"
  rm -rf "$LT" && mkdir -p "$LT" && cd "$LT" && git init -q && git remote add origin https://github.com/lipku/LiveTalking.git \
    && git fetch -q --depth 1 origin "$COMMIT" && git checkout -q FETCH_HEAD || fail "could not fetch LiveTalking"
fi
cd "$LT"

# ------------------------------------------------------------ python packages
# On top of the image's own torch (reinstalling torch is the easiest way to
# break a working pod), in a venv on the saved drive so it survives a stop.
if [ ! -x "$PY" ] || [ ! -f "$WORK/.deps-$COMMIT" ]; then
  status installing "Python packages (first start only)"
  python3 -m venv --system-site-packages "$VENV" || fail "could not make the venv"
  "$PY" -m pip install -q --upgrade pip >/dev/null
  "$PY" -m pip install -q -r requirements.txt huggingface_hub diffusers accelerate omegaconf || fail "pip install failed"
  touch "$WORK/.deps-$COMMIT"
fi

# ------------------------------------------------------------ weights
mkdir -p "$WORK/models"
[ -L "$LT/models" ] || { rm -rf "$LT/models"; ln -s "$WORK/models" "$LT/models"; }
status installing "MuseTalk weights"
MODELS="$WORK/models" "$PY" - <<'PY' || fail "could not fetch the MuseTalk weights"
import os, pathlib, shutil, urllib.request
from huggingface_hub import hf_hub_download
MODELS = pathlib.Path(os.environ["MODELS"])
WANT = [
    ("TMElyralab/MuseTalk", "c9ac4cdcedcae22c186fbbf67261961e246c4760",
     [("musetalkV15/unet.pth", "musetalkV15/unet.pth"), ("musetalkV15/musetalk.json", "musetalkV15/musetalk.json")]),
    ("stabilityai/sd-vae-ft-mse", "31f26fdeee1355a5c34592e401dd41e45d25a493",
     [("config.json", "sd-vae/config.json"), ("diffusion_pytorch_model.safetensors", "sd-vae/diffusion_pytorch_model.safetensors")]),
    ("openai/whisper-tiny", "169d4a4341b33bc18d8881c4b69c2e104e1cc0af",
     [("config.json", "whisper/config.json"), ("preprocessor_config.json", "whisper/preprocessor_config.json"), ("model.safetensors", "whisper/model.safetensors")]),
    # Third-party mirror of the BiSeNet face-parsing weights; MuseTalk's own installer uses it.
    ("ManyOtherFunctions/face-parse-bisent", "0073b233a5a3c4b1377d4dbf49245017938a72b5",
     [("79999_iter.pth", "face-parse-bisent/79999_iter.pth"), ("resnet18-5c106cde.pth", "face-parse-bisent/resnet18-5c106cde.pth")]),
]
for repo, rev, files in WANT:
    for remote, local in files:
        dest = MODELS / local
        if dest.exists() and dest.stat().st_size > 0:
            continue
        print("  fetch", local)
        src = hf_hub_download(repo_id=repo, filename=remote, revision=rev)
        dest.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(src, dest)
s3fd = pathlib.Path("avatars/musetalk/utils/face_detection/detection/sfd/s3fd.pth")
keep = MODELS / "s3fd.pth"
if not keep.exists():
    print("  fetch s3fd")
    urllib.request.urlretrieve("https://www.adrianbulat.com/downloads/python-fan/s3fd-619a316812.pth", keep)
s3fd.parent.mkdir(parents=True, exist_ok=True)
if not s3fd.exists():
    shutil.copy2(keep, s3fd)
print("  weights ready")
PY

# ------------------------------------------------------------ Alex
mkdir -p "$WORK/avatars" data
[ -L "$LT/data/avatars" ] || { rm -rf "$LT/data/avatars"; ln -s "$WORK/avatars" "$LT/data/avatars"; }
if [ ! -f "$WORK/avatars/$AVATAR_ID/avator_info.json" ]; then
  [ -n "${SRC_URL:-}" ] || fail "no clip of Alex to build his face from (SRC_URL)"
  status installing "building Alex's face (first start only)"
  curl -fsSL -o "$WORK/alex.mp4" "$SRC_URL" || fail "could not download Alex's clip"
  rm -rf "$WORK/avatars/$AVATAR_ID"
  "$PY" -m avatars.musetalk.genavatar --file "$WORK/alex.mp4" --avatar_id "$AVATAR_ID" --version v15 \
    || fail "could not build Alex's MuseTalk face"
fi

# ------------------------------------------------------------ run him
[ -f "$WORK/serve.py" ] || fail "serve.py is missing"
status starting "loading the model onto the card"
# The face takes :8010; the status page stays on :8011 until he answers.
export LIVE_FACE_HOST=0.0.0.0 LIVE_FACE_PHONON="" LIVE_FACE_IDLE_MIN=0
export POD_IDLE_SECONDS="${POD_IDLE_SECONDS:-60}"
"$PY" "$WORK/serve.py" --transport webrtc --model musetalk --avatar_id "$AVATAR_ID" \
  --listenport 8010 --batch_size 8 --max_session 2 --REF_FILE en-US-AndrewNeural --stun "" &
FACE=$!
for _ in $(seq 1 300); do
  if curl -fs -o /dev/null http://127.0.0.1:8010/api/admin/config; then status ready "talk to him"; break; fi
  kill -0 "$FACE" 2>/dev/null || fail "the face stopped while loading"
  sleep 2
done
wait "$FACE"
fail "the face stopped"
