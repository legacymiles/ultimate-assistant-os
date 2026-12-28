"""
Make music with WanGP, locally and for nothing.

Why this exists: Mashup, Remix and the other Audio Studio tools rendered on a
rented RunPod pod. That pod was deleted (RunPod answers `pod: null` for
MUSIC_POD_ID, checked 2026-12-27), so every render failed. The owner's PC
already has WanGP with ACE-Step 1.5 and YuE2, so the song is made on their own
card instead, with no key and no spend.

ACE-Step 1.5 is the engine because it is the one that takes AUDIO in:

  audio_prompt_type ""   text -> song (caption + lyrics)
                    "A"  cover: re-performs `audio_guide` in the caption's
                         style. `audio_scale` (0-1) = how closely it follows
                         the source. This is "remix it as drill".
                    "B"  timbre: borrows the sound/voice of `audio_guide2`.
                         This is "keep the same voice".
                    "AB" both.

Same worker shape as tools/wangp-image/generate.py: `--serve` loads WanGP once
and reads one JSON job per stdin line, one JSON result per stdout line. All
WanGP noise goes to stderr.

Use of the WanGP API is subject to the WanGP Terms and Conditions.
"""

from __future__ import annotations

import argparse
import json
import os
import shutil
import sys
import time
from pathlib import Path

DEFAULT_ROOT = Path(os.environ.get("WANGP_ROOT", r"C:/pinokio/api/wan/app"))

# The DiT-only turbo: 8 steps, no 5 Hz LM. The LM variants need vLLM, which
# does not run on Windows, so they are not offered.
DEFAULT_MODEL = "ace_step_v1_5"


def emit(payload: dict) -> None:
    sys.stdout.write(json.dumps(payload) + "\n")
    sys.stdout.flush()


def note(text: str) -> None:
    sys.stderr.write(f"[music-local] {text}\n")
    sys.stderr.flush()


def plain_english(err: BaseException) -> str:
    text = f"{err}".strip() or err.__class__.__name__
    low = text.lower()
    if "out of memory" in low or ("cuda" in low and "memory" in low):
        return (
            "The graphics card ran out of memory. Close other GPU apps (WanGP's own window, "
            "a game, a browser using the GPU) and try again."
        )
    if "no module named" in low or "modulenotfound" in low:
        return "WanGP's Python packages are not on this interpreter. Run this with WanGP's own venv."
    return text


def open_session(root: Path, profile: str):
    sys.path.insert(0, str(root))
    os.chdir(root)
    from shared.api import init  # type: ignore

    session = init(
        root=root,
        cli_args=["--attention", "sdpa", "--profile", profile],
        console_output=True,
        console_isatty=False,
    )
    # ACE-Step's int8 (quanto) weights die on the RTX 3050 with "INT8 GEMM not
    # supported on this GPU for these dimensions" (measured 2026-12-27). WanGP's
    # int8 choice is global in wgp_config.json and Flux/H3 depend on it, so it
    # is switched off for THIS process only: the bf16 file is picked instead.
    try:
        import wgp  # type: ignore

        wgp.transformer_quantization = os.environ.get("MUSIC_QUANT", "bf16")
        wgp.text_encoder_quantization = os.environ.get("MUSIC_TE_QUANT", "bf16")
    except Exception as e:  # noqa: BLE001
        note(f"couldn't switch off int8 ({e}); renders may fail on this card")
    return session


def settings_for(job: dict) -> dict | str:
    """The WanGP settings for one job, or a plain sentence saying what is wrong."""
    caption = str(job.get("caption") or "").strip()
    lyrics = str(job.get("lyrics") or "").strip() or "[Instrumental]"
    if not caption:
        return "Say what the song should sound like."

    source = str(job.get("source") or "").strip()
    timbre = str(job.get("timbre") or "").strip()
    if source and not Path(source).is_file():
        return "The source song couldn't be found on this PC."
    if timbre and not Path(timbre).is_file():
        return "The voice reference couldn't be found on this PC."

    mode = ("A" if source else "") + ("B" if timbre else "")
    settings: dict = {
        "model_type": job.get("model") or DEFAULT_MODEL,
        "prompt": lyrics,
        "alt_prompt": caption,
        "duration_seconds": max(10, min(240, int(job.get("seconds") or 60))),
        "num_inference_steps": 8,
        "multi_prompts_gen_type": "FG",
        "audio_prompt_type": mode,
        "repeat_generation": 1,
    }
    if source:
        settings["audio_guide"] = source
        settings["audio_scale"] = max(0.05, min(1.0, float(job.get("strength", 0.5))))
    if timbre:
        settings["audio_guide2"] = timbre

    custom: dict = {}
    bpm = job.get("bpm")
    if bpm:
        custom["bpm"] = int(round(float(bpm)))
    if job.get("key"):
        custom["keyscale"] = str(job["key"])
    if job.get("language"):
        custom["language"] = str(job["language"])
    if custom:
        settings["custom_settings"] = custom

    seed = int(job.get("seed", -1))
    if seed >= 0:
        settings["seed"] = seed
    return settings


# ----- the helpers around the song model ----------------------------------
#
# Everything a mashup, a remix or a sample needs besides the song itself. They
# run in the same process as the loaded WanGP session (its Python, its venv),
# and none of them holds the GPU for long.

KEYS = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"]
# Krumhansl-Schmuckler key profiles.
MAJOR = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88]
MINOR = [6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17]


def analyze(path: str) -> dict:
    """Tempo, key and length of one recording."""
    import numpy as np
    import librosa

    y, sr = librosa.load(path, sr=22050, mono=True, duration=240)
    tempo, _ = librosa.beat.beat_track(y=y, sr=sr)
    bpm = float(np.atleast_1d(tempo)[0])
    # Half/double-time guard: most records sit between 70 and 180.
    while 0 < bpm < 70:
        bpm *= 2
    while bpm > 180:
        bpm /= 2
    chroma = librosa.feature.chroma_cqt(y=y, sr=sr).mean(axis=1)
    best = (-2.0, 0, "major")
    for i in range(12):
        for name, prof in (("major", MAJOR), ("minor", MINOR)):
            r = float(np.corrcoef(np.roll(prof, i), chroma)[0, 1])
            if r > best[0]:
                best = (r, i, name)
    seconds = float(librosa.get_duration(path=path))
    return {
        "bpm": round(bpm, 1),
        "key": f"{KEYS[best[1]]} {best[2]}",
        "tonic": best[1],
        "mode": best[2],
        "seconds": round(seconds, 2),
    }


def split(path: str, vocals: str, backing: str) -> dict:
    """The singer and the band, apart. WanGP's own Roformer separator."""
    from preprocessing.extract_vocals import extract_vocal_and_background_stems  # type: ignore

    v, b = extract_vocal_and_background_stems(path, vocals, backing)
    return {"vocals": v, "backing": b}


_whisper = None


def lyrics(path: str) -> dict:
    """The words that are sung, one line per phrase, for a cover to sing."""
    global _whisper
    import whisper  # type: ignore  # openai-whisper, already in WanGP's venv

    if _whisper is None:
        _whisper = whisper.load_model(os.environ.get("MUSIC_WHISPER", "small"), device="cpu")
    out = _whisper.transcribe(path, fp16=False, condition_on_previous_text=False)
    lines = [seg.get("text", "").strip() for seg in out.get("segments", []) if seg.get("text", "").strip()]
    return {"lyrics": "\n".join(lines), "language": out.get("language", "")}


def align(reference: str, moving: str) -> dict:
    """How many seconds `moving` must be delayed to land on `reference`'s beats."""
    import numpy as np
    import librosa

    sr, hop = 22050, 512
    a, _ = librosa.load(reference, sr=sr, mono=True, duration=60)
    b, _ = librosa.load(moving, sr=sr, mono=True, duration=60)
    ea = librosa.onset.onset_strength(y=a, sr=sr, hop_length=hop)
    eb = librosa.onset.onset_strength(y=b, sr=sr, hop_length=hop)
    n = min(len(ea), len(eb))
    if n < 8:
        return {"offset": 0.0}
    ea, eb = ea[:n] - ea[:n].mean(), eb[:n] - eb[:n].mean()
    corr = np.correlate(ea, eb, mode="full")
    max_lag = min(n - 1, int(2.0 * sr / hop))  # never shift more than two seconds
    mid = n - 1
    window = corr[mid - max_lag: mid + max_lag + 1]
    lag = int(np.argmax(window)) - max_lag
    return {"offset": round(lag * hop / sr, 4)}


def run_helper(job: dict) -> dict:
    kind = job.get("kind")
    if kind == "analyze":
        return {"ok": True, **analyze(job["path"])}
    if kind == "split":
        return {"ok": True, **split(job["path"], job["vocals"], job["backing"])}
    if kind == "lyrics":
        return {"ok": True, **lyrics(job["path"])}
    if kind == "align":
        return {"ok": True, **align(job["reference"], job["moving"])}
    return {"ok": False, "error": f"Unknown job kind: {kind}"}


def run_one(session, job: dict) -> dict:
    started = time.monotonic()
    job_id = job.get("id")

    def done(payload: dict) -> dict:
        payload.setdefault("ms", int((time.monotonic() - started) * 1000))
        payload["id"] = job_id
        return payload

    try:
        if job.get("kind") and job.get("kind") != "song":
            return done(run_helper(job))
        out = Path(job.get("out") or "")
        if not out.name:
            return done({"ok": False, "error": "No output path given."})
        settings = settings_for(job)
        if isinstance(settings, str):
            return done({"ok": False, "error": settings})

        result = session.submit_task(settings).result()
        if not getattr(result, "success", False):
            errors = [getattr(e, "message", str(e)) for e in (getattr(result, "errors", None) or [])]
            return done({"ok": False, "error": "; ".join(errors) or "WanGP finished without producing a song."})

        made = list(getattr(result, "generated_files", None) or [])
        if not made:
            return done({"ok": False, "error": "WanGP reported success but produced no file."})

        out.parent.mkdir(parents=True, exist_ok=True)
        dest = out.with_suffix(Path(made[0]).suffix or out.suffix)
        shutil.copyfile(made[0], dest)
        return done({"ok": True, "path": str(dest), "source": str(made[0]), "model": settings["model_type"], "mode": settings["audio_prompt_type"]})
    except BaseException as e:  # noqa: BLE001 - one job must never kill the worker
        return done({"ok": False, "error": plain_english(e)})


def serve(root: Path, profile: str) -> int:
    try:
        note("loading WanGP…")
        session = open_session(root, profile)
    except BaseException as e:  # noqa: BLE001
        emit({"ok": False, "ready": False, "error": plain_english(e)})
        return 1
    emit({"ok": True, "ready": True, "model": DEFAULT_MODEL})
    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue
        try:
            job = json.loads(line)
        except Exception:
            emit({"ok": False, "error": "That job could not be read."})
            continue
        if job.get("stop"):
            return 0
        emit(run_one(session, job))
    return 0


def main() -> int:
    ap = argparse.ArgumentParser(description="Make music with WanGP (ACE-Step 1.5).")
    ap.add_argument("--serve", action="store_true")
    ap.add_argument("--job", help="One job as JSON, for a test from the command line.")
    ap.add_argument("--analyze", help="Measure tempo/key of one file with librosa only (no WanGP).")
    ap.add_argument("--helper", help="One split/lyrics/align/analyze job as JSON, without loading WanGP's models.")
    ap.add_argument("--root", default=str(DEFAULT_ROOT))
    ap.add_argument("--profile", default="4", help="WanGP memory profile; 4 suits a 6 GB card.")
    args = ap.parse_args()

    if args.analyze:
        try:
            emit({"ok": True, **analyze(args.analyze)})
            return 0
        except Exception as e:  # noqa: BLE001
            emit({"ok": False, "error": f"Couldn't measure that song: {plain_english(e)}"})
            return 1

    root = Path(args.root)
    if args.helper:
        # The quick steps need WanGP's code on the path (its separator) but
        # not its song model, which takes minutes and gigabytes to load.
        sys.path.insert(0, str(root))
        os.chdir(root)
        try:
            out = run_helper(json.loads(args.helper))
        except BaseException as e:  # noqa: BLE001
            out = {"ok": False, "error": plain_english(e)}
        emit(out)
        return 0 if out.get("ok") else 1
    if not (root / "shared" / "api.py").exists():
        emit({"ok": False, "error": f"No WanGP install at {root}. Set WANGP_ROOT or pass --root."})
        return 1
    if args.serve:
        return serve(root, args.profile)
    if not args.job:
        emit({"ok": False, "error": "Pass --job '{...}' or use --serve."})
        return 1
    session = open_session(root, args.profile)
    out = run_one(session, json.loads(args.job))
    emit(out)
    return 0 if out.get("ok") else 1


if __name__ == "__main__":
    raise SystemExit(main())
