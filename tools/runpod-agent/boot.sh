#!/usr/bin/env bash
# ---------------------------------------------------------------------------
# Alex on a rented GPU: LiveTalking + MuseTalk on a RunPod pod.
#
# The hub starts the pod (src/lib/realtime-agent/pod.ts) with this script as
# its boot command, fetched from /api/realtime-agent/pod/boot. Everything slow
# lands on the pod's saved drive (/workspace, a RunPod network volume), so the
# first start takes 30-40 minutes (the Python packages onto the drive are the
# slow part: 22 minutes measured) and later starts only a few:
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
# Env from the hub: SRC_URL (Alex's clip), HARU_VOICE_URL (the voice Haru
# speaks in, optional), TURN_URLS/TURN_USER/TURN_PASS,
# POD_IDLE_SECONDS. RunPod adds RUNPOD_POD_ID. Idempotent.
# ---------------------------------------------------------------------------
set -uo pipefail

WORK=/workspace/rta
LT="$WORK/livetalking"
VENV="$WORK/venv"
PY="$VENV/bin/python"
COMMIT=c7269433a2b6ecebcd9342445d2ecc882c98b0da
# Bumped when the clip his face is built from changes, so the saved drive builds
# the new one instead of serving the old face forever. alex_muse2 (Dec 6 2026) is
# the 15.5 s talk+idle+lean loop; alex_muse was a single 5 s clip, which is why he
# repeated the same twitchy motion every few seconds.
AVATAR_ID=alex_muse2
STATUS=/tmp/rta-status.json
mkdir -p "$WORK"

# Everything this script prints also lands on the saved drive. RunPod removes a
# stopped pod's own log with the container, and setup that failed is exactly
# when it is needed, so this is the copy that survives (Dec 4 2026: a face build
# failed and took the reason with it).
LOG="$WORK/boot.log"
tail -n 2000 "$LOG" > "$LOG.keep" 2>/dev/null && mv "$LOG.keep" "$LOG"
echo "=== $(date -u +%FT%TZ) pod ${RUNPOD_POD_ID:-?} ===" >> "$LOG"
exec > >(tee -a "$LOG") 2>&1

status() {
  printf '{"step":"%s","detail":"%s","at":%s}\n' "$1" "${2:-}" "$(date +%s)" > "$STATUS"
  echo "==> $1 ${2:-}"
}
# Stop this pod: compute stops billing, the saved drive stays.
stop_me() {
  [ -n "${RUNPOD_POD_ID:-}" ] || return 0
  runpodctl stop pod "$RUNPOD_POD_ID" >/dev/null 2>&1 && return 0
  curl -fsS -m 60 -X POST "https://api.runpod.io/v2/pods/$RUNPOD_POD_ID/action" -A live-face/boot     -H "Authorization: Bearer ${RUNPOD_API_KEY:-}" -H "Content-Type: application/json" -d '{"action":"stop"}' >/dev/null
}
fail() {
  # The last of the log goes on screen with it: one line, no quotes to break the JSON.
  local tail_text
  tail_text=$(tail -n 8 "$LOG" 2>/dev/null | tr -d '"\\' | tr -s "[:space:]" " " | tail -c 400)
  status failed "$1 — $tail_text"
  echo "!! $1" >&2
  # Long enough for the page to read why; then it must not sit there billing.
  sleep 120
  stop_me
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

# A setup that hangs must not bill for ever either.
( sleep "${POD_BOOT_LIMIT:-3600}"; grep -q '"step":"ready"' "$STATUS" || { echo "!! setup took too long, stopping"; stop_me; } ) &

# ------------------------------------------------------------ system packages
# The container disk is wiped on every stop, so these come back each start.
if ! command -v ffmpeg >/dev/null 2>&1 || ! command -v turnserver >/dev/null 2>&1 || ! command -v aria2c >/dev/null 2>&1; then
  status installing "system packages"
  apt-get update -qq >/dev/null && DEBIAN_FRONTEND=noninteractive apt-get install -y -qq ffmpeg libgl1 libglib2.0-0 coturn aria2 >/dev/null \
    || fail "could not install ffmpeg, coturn and aria2"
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

# MuseTalk's face builder imports face_recognition, which LiveTalking never
# declares (Dec 6 2026: this is the one thing that stopped Alex's face being
# built, twice). dlib-bin is the prebuilt wheel - plain dlib compiles itself,
# which needs a C++ toolchain and several minutes. Its own marker, so a drive
# provisioned before today picks it up without redoing the rest.
if [ ! -f "$WORK/.face-deps" ]; then
  status installing "the face builder's packages"
  "$PY" -m pip install -q dlib-bin face-recognition-models || fail "could not install dlib"
  "$PY" -m pip install -q --no-deps face_recognition || fail "could not install face_recognition"
  "$PY" -c "import face_recognition" || fail "face_recognition still will not import"
  touch "$WORK/.face-deps"
fi

# ------------------------------------------------------------ weights
mkdir -p "$WORK/models"
[ -L "$LT/models" ] || { rm -rf "$LT/models"; ln -s "$WORK/models" "$LT/models"; }
# Sixteen connections at once: measured on a pod (Dec 4 2026), one connection
# from Hugging Face gave 1.4 MB/s (an hour for these 4 GB) and sometimes froze;
# sixteen gave 29 MB/s. Downloaded to the pod's own disk, then copied across, so
# a half-finished file can never pass for a weight on the saved drive.
fetch() { # url  path-under-models
  local dest="$WORK/models/$2"
  [ -s "$dest" ] && return 0
  status installing "weights: $2"
  rm -rf /tmp/rta-dl && mkdir -p /tmp/rta-dl "$(dirname "$dest")"
  aria2c --console-log-level=warn --summary-interval=0 --download-result=hide \
    -x16 -s16 -k4M --max-tries=10 --retry-wait=3 --connect-timeout=20 --timeout=60 --lowest-speed-limit=50K \
    -d /tmp/rta-dl -o part "$1" || return 1
  cp /tmp/rta-dl/part "$dest.part" && mv "$dest.part" "$dest" && rm -rf /tmp/rta-dl
}
hf() { # repo  revision  file  path-under-models
  fetch "https://huggingface.co/$1/resolve/$2/$3" "$4" || fail "could not fetch $4"
}
status installing "MuseTalk weights"
MT=c9ac4cdcedcae22c186fbbf67261961e246c4760
hf TMElyralab/MuseTalk $MT musetalkV15/unet.pth musetalkV15/unet.pth
hf TMElyralab/MuseTalk $MT musetalkV15/musetalk.json musetalkV15/musetalk.json
VAE=31f26fdeee1355a5c34592e401dd41e45d25a493
hf stabilityai/sd-vae-ft-mse $VAE config.json sd-vae/config.json
hf stabilityai/sd-vae-ft-mse $VAE diffusion_pytorch_model.safetensors sd-vae/diffusion_pytorch_model.safetensors
WH=169d4a4341b33bc18d8881c4b69c2e104e1cc0af
for f in config.json preprocessor_config.json model.safetensors; do hf openai/whisper-tiny $WH $f whisper/$f; done
# Third-party mirror of the BiSeNet face-parsing weights; MuseTalk's own installer uses it.
FP=0073b233a5a3c4b1377d4dbf49245017938a72b5
hf ManyOtherFunctions/face-parse-bisent $FP 79999_iter.pth face-parse-bisent/79999_iter.pth
hf ManyOtherFunctions/face-parse-bisent $FP resnet18-5c106cde.pth face-parse-bisent/resnet18-5c106cde.pth
fetch https://www.adrianbulat.com/downloads/python-fan/s3fd-619a316812.pth s3fd.pth || fail "could not fetch s3fd"
S3FD="$LT/avatars/musetalk/utils/face_detection/detection/sfd/s3fd.pth"
[ -s "$S3FD" ] || { mkdir -p "$(dirname "$S3FD")" && cp "$WORK/models/s3fd.pth" "$S3FD"; } || fail "could not place s3fd"
echo "==> weights ready"

# ------------------------------------------------------------ Haru, his voice
# Full duplex: Haru hears audio and answers in audio, so it stands in for the
# recognizer, the language model and the text-to-speech all at once - which is
# what the owner heard as lag, not a setting anywhere. 10.5 GB, pulled over many
# connections like the rest, because one from Hugging Face measured 1.4 MB/s.
#
# NOTHING HERE MAY STOP THE POD. Alex works without Haru - that is the chain
# that answered on Dec 6 - so a download that fails, a repo that moved or a
# wheel that will not build costs him a better voice and nothing else. Every
# step is checked by hand instead of through `hf`, which calls `fail`, and the
# marker is written only once the whole thing worked. serve.py speaks through
# Haru only when it finds that marker AND HARU_VOICE names a reference clip.
HARU_REV=8d6e83bcd3701a76fc27a764965665da1df7da78
HARU_SRC=69442f20726c72d72c43e8ed09328dfe2aec1772
if [ "${HARU:-1}" = "1" ] && [ ! -f "$WORK/.haru-$HARU_SRC" ]; then
  status installing "Haru, his voice (first start only)"
  haru_ok=1
  for f in config.json model.safetensors tokenizer.json tokenizer_config.json; do
    fetch "https://huggingface.co/higurashi-ai/Haru-4B/resolve/$HARU_REV/$f" "haru-4b/$f"       || { echo "==> Haru: could not fetch $f - carrying on without him"; haru_ok=0; break; }
  done
  if [ "$haru_ok" = "1" ]; then
    rm -rf "$WORK/haru-src"
    git clone -q https://github.com/higurashi-ai/Haru "$WORK/haru-src"       && git -C "$WORK/haru-src" checkout -q "$HARU_SRC"       && "$PY" -m pip install -q -e "$WORK/haru-src/haru"       && "$PY" -c "import haru"       && touch "$WORK/.haru-$HARU_SRC"       || echo "==> Haru: could not install - carrying on without him"
  fi
fi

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
# His voice for Haru, when the hub sent one and Haru actually installed. Both
# have to be true, and neither is required: serve.py falls back to the chain it
# has always used, so a clip that will not download costs a better voice only.
if [ -n "${HARU_VOICE_URL:-}" ] && [ -f "$WORK/.haru-$HARU_SRC" ]; then
  if [ -s "$WORK/haru-voice.wav" ] || curl -fsSL --max-time 120 -o "$WORK/haru-voice.wav" "$HARU_VOICE_URL"; then
    export HARU_VOICE="$WORK/haru-voice.wav"
    echo "==> Haru will speak in the uploaded voice"
  else
    rm -f "$WORK/haru-voice.wav"
    echo "==> Haru: could not download his voice - using the usual one"
  fi
fi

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
