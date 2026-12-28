"use client";

// ---------------------------------------------------------------------------
// Soundprint — measuring a song in the owner's browser, and cutting what the
// listener is sent.
//
// Everything measured here comes from the samples: the same engine Music
// Video Studio cuts films to (src/lib/seedance/audio — tempo, beat grid,
// drum lanes, real section names, drops, silences, the energy arc), plus the
// whole-track features (key, brightness, percussion, stereo). Free, no key, and
// true whether or not any model is reachable.
//
// The listener is then sent the song itself: the original MP3 when it is small
// enough (full fidelity, smallest body), otherwise a 16 kHz mono WAV — the rate
// the listening model hears at anyway, so nothing it could use is thrown away.
// ---------------------------------------------------------------------------

import { analyzeRange, type LoadedAudio } from "./audio-analysis";
import { analyzeSong, mapFor } from "@/lib/seedance/audio/analyze.client";
import { bytesToBase64, encodeWav, resampleLinear } from "@/lib/music-classified/wav";
import { huesFor } from "./spec";
import { measuredMoments, summarise } from "./moments";
import type { MeasuredSummary, Moment } from "./types";

export const AUDIO_EXT = /\.(mp3|wav|m4a|aac|flac|ogg|oga|opus|aiff?|webm|mp4)$/i;
/** What the browser will even try to decode. The server's own limit is the same. */
export const MAX_FILE_BYTES = 60 * 1024 * 1024;
/** The longest stretch sent to the listener in one go, as WAV. */
export const LISTEN_MAX_SEC = 300;
const LISTEN_RATE = 16_000;
/** An MP3 up to this size goes to the listener as it is. */
const MP3_PASSTHROUGH_BYTES = 9.5 * 1024 * 1024;

export interface Measured {
  audio: LoadedAudio;
  summary: MeasuredSummary;
  moments: Moment[];
  peaks: number[];
  hues: [number, number];
}

/** Why a file cannot be used, in plain words — or null when it can. */
export function refuseFile(file: File): string | null {
  const okType = file.type.startsWith("audio/") || file.type.startsWith("video/") || AUDIO_EXT.test(file.name);
  if (!okType) return `${file.name} isn't an audio file. Drop an MP3, WAV, M4A, FLAC, OGG or AIFF.`;
  if (!file.size) return `${file.name} is empty.`;
  if (file.size > MAX_FILE_BYTES) return `${file.name} is ${(file.size / 1048576).toFixed(0)} MB — the limit is ${MAX_FILE_BYTES / 1048576} MB. Export it as an MP3 and drop it again.`;
  return null;
}

/** Bars for the waveform: the loudest sample in each slice, normalised to the loudest slice. */
export function waveformPeaks(samples: Float32Array, bars = 400): number[] {
  const out = new Array<number>(bars).fill(0);
  const per = Math.max(1, Math.floor(samples.length / bars));
  let top = 1e-9;
  for (let b = 0; b < bars; b++) {
    let m = 0;
    const end = Math.min(samples.length, (b + 1) * per);
    for (let i = b * per; i < end; i++) {
      const v = Math.abs(samples[i]);
      if (v > m) m = v;
    }
    out[b] = m;
    if (m > top) top = m;
  }
  return out.map((v) => Math.round((v / top) * 1000) / 1000);
}

/** Decode and measure. Throws only when the browser cannot read any sound in the file. */
export async function measureFile(file: File): Promise<Measured> {
  const { timeline, audio } = await analyzeSong(file);
  const map = mapFor(audio, timeline);
  const f = analyzeRange(audio, 0, audio.durationSec);
  const summary = summarise(map, {
    bpm: f.bpm,
    bpmConfidence: f.bpmConfidence,
    key: f.key,
    keyConfidence: f.keyConfidence,
    brightness: f.brightness,
    brightnessHz: f.brightnessHz,
    percussion: f.percussionLabel,
    dynamics: f.dynamics,
    density: f.density,
    stereo: f.stereo,
  });
  const energy10 = Math.round((map.sections.reduce((n, s) => Math.max(n, s.arousal), 0) || 0.5) * 10);
  return {
    audio,
    summary,
    moments: measuredMoments(map, summary),
    peaks: waveformPeaks(audio.samples),
    hues: huesFor(summary.brightness01, energy10),
  };
}

export interface ListenClip {
  clip: string;
  format: "wav" | "mp3";
  clipFrom: number;
  clipTo: number;
}

/** The whole song for the listener, in the smallest form that loses nothing it can hear. */
export async function wholeSongClip(file: File, audio: LoadedAudio): Promise<ListenClip> {
  const isMp3 = /\.mp3$/i.test(file.name) || file.type === "audio/mpeg";
  if (isMp3 && file.size <= MP3_PASSTHROUGH_BYTES) {
    return { clip: bytesToBase64(new Uint8Array(await file.arrayBuffer())), format: "mp3", clipFrom: 0, clipTo: audio.durationSec };
  }
  return stretchClip(audio, 0, Math.min(audio.durationSec, LISTEN_MAX_SEC));
}

/** One stretch of the song as 16 kHz WAV — what a follow-up listen ("how does the second voice come in?") is sent. */
export function stretchClip(audio: LoadedAudio, from: number, to: number): ListenClip {
  const a = Math.max(0, Math.min(from, audio.durationSec));
  const b = Math.max(a + 1, Math.min(to, audio.durationSec, a + LISTEN_MAX_SEC));
  const slice = audio.samples.subarray(Math.floor(a * audio.sampleRate), Math.floor(b * audio.sampleRate));
  const wav = encodeWav(resampleLinear(slice, audio.sampleRate, LISTEN_RATE), LISTEN_RATE);
  return { clip: bytesToBase64(wav), format: "wav", clipFrom: Math.round(a * 10) / 10, clipTo: Math.round(b * 10) / 10 };
}
