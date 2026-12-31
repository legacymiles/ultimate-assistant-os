"""Timed lines for one sound file, with a Whisper model already on this PC.

usage: python transcribe.py <model.pt> <audio.wav>   -> JSON on stdout
The model is given as a file path, so nothing is ever downloaded.
"""
import json
import sys

import torch
import whisper

model_path, audio = sys.argv[1], sys.argv[2]
device = "cuda" if torch.cuda.is_available() else "cpu"
model = whisper.load_model(model_path, device=device)
result = model.transcribe(audio, fp16=device == "cuda", condition_on_previous_text=False, verbose=None)
print(json.dumps({
    "lang": result.get("language"),
    "device": device,
    "segments": [
        {"startMs": round(s["start"] * 1000), "endMs": round(s["end"] * 1000), "body": s["text"].strip()}
        for s in result["segments"]
        # Whisper invents words over silence; these two numbers mark those lines.
        if s["text"].strip() and not (s.get("no_speech_prob", 0) > 0.6 and s.get("avg_logprob", 0) < -1)
    ],
}))
