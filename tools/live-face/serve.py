"""Alex's live face: starts LiveTalking (C:/dev/livetalking) ready to talk.

Run by the Jarvis PC helper (tools/jarvis-bridge/face.mjs) with LiveTalking's
own Python and its folder as the working directory. LiveTalking itself is an
unmodified checkout; what it gets wrong for a live agent is fixed here:

  * It took ~95 s to come up, nearly all of it importing the speech recognizer
    before the server would answer. Here the face answers first and the
    recognizer loads behind it; /api/asr says 503 until it can really hear, so
    the page listens through the browser until then.
  * The recognizer loaded on the FIRST sentence (15 s of silence after you
    spoke), and so did the voice resampler (4 s). Both are warmed at start.
  * It guessed the language, and heard English as Chinese. Pinned to English
    (LIVE_FACE_LANG to change).
  * His voice came from Microsoft's online service, which took 2-3 s a sentence
    and sometimes sent back nothing at all - the sentence simply went missing.
    Phonon (tools/phonon-tts, local, free, on the CPU) speaks first; the online
    voice is the net, and is asked twice before a sentence is given up.
  * It listened on every network card with no sign-in. Here: this PC only.
  * On a rented GPU (RunPod) it is told to listen on every address, so the pod's
    proxy can reach it (LIVE_FACE_HOST), to send its video through a relay
    (TURN_URLS/TURN_USER/TURN_PASS: RunPod pods take no UDP), and to stop its own
    pod after POD_IDLE_SECONDS with nobody talking to it, so it never bills idle.
  * It held the graphics card for ever. It leaves by itself once no face has
    been on screen for LIVE_FACE_IDLE_MIN minutes (default 20), so WanGP can
    have the card; the page starts it again when a face is wanted.
"""

import asyncio
import importlib.util
import json
import os
import sys
import threading
import time
import urllib.request

sys.path.insert(0, os.getcwd())

LANG = os.environ.get("LIVE_FACE_LANG", "en")
IDLE_MIN = float(os.environ.get("LIVE_FACE_IDLE_MIN", "20"))

PHONON = os.environ.get("LIVE_FACE_PHONON", "http://127.0.0.1:8123/v1/tts")
HOST = os.environ.get("LIVE_FACE_HOST", "127.0.0.1")
POD_IDLE = float(os.environ.get("POD_IDLE_SECONDS", "0") or 0)
# The quiet clock is only fair once somebody has actually reached him. Before
# that the page is still polling, fetching his relay and opening WebRTC, and a
# 60 s clock started at "ready" kills the pod mid-handshake (Dec 6 2026: it did,
# twice). Until the first real request lands he gets this window instead; after
# it, POD_IDLE as before. Leaving the page still stops him in 90 s either way.
POD_FIRST_CONNECT = float(os.environ.get("POD_FIRST_CONNECT_SECONDS", "300") or 0)
POD_ID = os.environ.get("RUNPOD_POD_ID", "")
TURN_URLS = [u.strip() for u in os.environ.get("TURN_URLS", "").split(",") if u.strip()]
VOICE = os.environ.get("LIVE_FACE_VOICE", "Easton")

from aiohttp import web  # noqa: E402
import aiortc  # noqa: E402
import edge_tts  # noqa: E402
import server.rtc_manager as rtc  # noqa: E402
import server.routes as routes  # noqa: E402
import tts.edge as edge  # noqa: E402
import server.asr_server as asr  # noqa: E402
from server.session_manager import session_manager  # noqa: E402
from utils.logger import logger  # noqa: E402

# --- hearing: English, warmed, and honest about whether it is ready ----------

hearing = threading.Event()
_load = asr._load_sensevoice
_handler = asr.asr_websocket_handler
_model = None


class _OneLanguage:
    def __init__(self, inner):
        self.inner = inner

    def generate(self, *args, **kw):
        kw["language"] = LANG
        return self.inner.generate(*args, **kw)


def load_once():
    global _model
    if _model is None:
        _model = _OneLanguage(_load())
    return _model


async def handler(request):
    if not hearing.is_set():
        return web.Response(status=503, text="Still loading the speech recognizer.")
    touch()
    return await _handler(request)


asr._load_sensevoice = load_once
asr.asr_websocket_handler = handler
# Looking for the package is enough; importing it is the 90 seconds.
asr.is_funasr_available = lambda: importlib.util.find_spec("funasr") is not None


# --- his voice: this PC first, the online one when it can't -------------------


def local_voice(text, voice=VOICE, speed=None, timeout=20):
    """A WAV from Phonon, or b"" when it isn't there."""
    if not PHONON:
        return b""
    ask = {"text": text, "voice": voice, "format": "wav"}
    if speed:
        ask["speed"] = speed
    body = json.dumps(ask).encode()
    req = urllib.request.Request(PHONON, data=body, headers={"Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as res:
            data = res.read()
        return data if data[:4] == b"RIFF" else b""
    except Exception as err:
        logger.warning("[live-face] Phonon didn't answer (%s); using the online voice", err)
        return b""


async def make_voice(self, voicename, text):
    # What the page asked for: a Phonon voice by name, or an online one ("…Neural").
    want = getattr(self, "live_tts", {})
    named = str(want.get("voice") or "")
    if named.endswith("Neural"):
        voicename, named = named, ""
    speed = want.get("speed") if isinstance(want.get("speed"), (int, float)) else None
    data = await asyncio.get_running_loop().run_in_executor(None, local_voice, text, named or VOICE, speed)
    if not data:
        for attempt in (1, 2):
            data = b""
            try:
                async for chunk in edge_tts.Communicate(text, voicename).stream():
                    if chunk["type"] == "audio":
                        data += chunk["data"]
                break
            except Exception as err:
                logger.warning("[live-face] online voice, try %d: %s", attempt, err)
    # Cut off while it was being made: there is nothing left to say.
    if data and self.state == edge.State.RUNNING:
        self.input_stream.write(data)


_say = edge.EdgeTTS.txt_to_audio


def say(self, msg):
    self.live_tts = (msg[1] or {}).get("tts") or {}
    return _say(self, msg)


edge.EdgeTTS._EdgeTTS__main = make_voice
edge.EdgeTTS.txt_to_audio = say


def warm():
    import numpy as np

    try:
        import resampy

        resampy.resample(np.zeros(24000, dtype=np.float32), 24000, 16000)
    except Exception:
        logger.exception("[live-face] could not warm the voice")
    local_voice("Ready.", timeout=60)
    if not asr.is_funasr_available():
        return
    try:
        load_once()
        asr._run_inference(np.random.randn(16000).astype(np.float32) * 0.001, 16000, True)
        hearing.set()
        logger.info("[live-face] hearing is ready")
    except Exception:
        logger.exception("[live-face] the speech recognizer did not load")


# --- leave the graphics card alone when nobody is looking ---------------------


# --- talking to it is what keeps a rented pod running -------------------------

_last_talk = time.time()
_talked = False


def touch(real=True):
    """real=False restarts the clock without claiming anyone has connected."""
    global _last_talk, _talked
    _last_talk = time.time()
    if real:
        _talked = True


def _counted(fn):
    async def wrapped(request):
        touch()
        return await fn(request)

    return wrapped


# Speech in (the recognizer), a line to say (typed or spoken), and a new face on
# screen all count. A status poll does not: an open tab is not someone talking.
routes.human = _counted(routes.human)
routes.humanaudio = _counted(routes.humanaudio)


def stop_own_pod():
    """Stop this pod: compute stops billing, its saved drive stays."""
    import shutil
    import subprocess

    ctl = shutil.which("runpodctl")
    if ctl:
        try:
            subprocess.run([ctl, "stop", "pod", POD_ID], check=True, timeout=60)
            return True
        except Exception as err:
            logger.error("[live-face] runpodctl stop failed: %s", err)
    key = os.environ.get("RUNPOD_API_KEY", "")
    if not key:
        return False
    req = urllib.request.Request(
        f"https://api.runpod.io/v2/pods/{POD_ID}/action",
        data=json.dumps({"action": "stop"}).encode(),
        method="POST",
        headers={"Authorization": f"Bearer {key}", "Content-Type": "application/json", "User-Agent": "live-face/idle-stop"},
    )
    try:
        urllib.request.urlopen(req, timeout=60).read()
        return True
    except Exception as err:
        logger.error("[live-face] REST stop failed: %s", err)
        return False


def pod_watchdog():
    while True:
        time.sleep(5)
        quiet = time.time() - _last_talk
        limit = POD_IDLE if _talked else max(POD_IDLE, POD_FIRST_CONNECT)
        if quiet >= limit:
            logger.warning(
                "[live-face] %s for %.0f s - stopping pod %s",
                "nobody has talked" if _talked else "nobody ever connected",
                quiet,
                POD_ID,
            )
            if stop_own_pod():
                return
            touch(False)  # try again after another quiet window


# --- the video goes through a relay when the pod can't take UDP ----------------

_RTCConfiguration = rtc.RTCConfiguration


def relayed_configuration(iceServers=None, **kw):
    servers = [aiortc.RTCIceServer(urls=TURN_URLS, username=os.environ.get("TURN_USER", ""), credential=os.environ.get("TURN_PASS", ""))]
    return _RTCConfiguration(iceServers=servers, **kw)


if TURN_URLS:
    rtc.RTCConfiguration = relayed_configuration


def watchdog():
    last = time.time()
    while True:
        time.sleep(15)
        if session_manager.sessions:
            last = time.time()
        elif IDLE_MIN > 0 and time.time() - last > IDLE_MIN * 60:
            logger.info("[live-face] nobody has needed the face for %g minutes - stopping", IDLE_MIN)
            os._exit(0)


# --- this PC only (unless told otherwise) ---------------------------------------

_site_init = web.TCPSite.__init__


def local_site(self, runner, host=None, port=None, **kw):
    _site_init(self, runner, HOST, port, **kw)
    threading.Thread(target=warm, daemon=True).start()
    threading.Thread(target=watchdog, daemon=True).start()
    if POD_IDLE > 0 and POD_ID:
        touch(False)  # the clock starts when he can first be talked to
        threading.Thread(target=pod_watchdog, daemon=True).start()


web.TCPSite.__init__ = local_site

if __name__ == "__main__":
    import torch.multiprocessing as mp
    from dotenv import load_dotenv

    mp.set_start_method("spawn")
    load_dotenv()
    import app

    app.main()
