"use client";

// ---------------------------------------------------------------------------
// Sound, synthesised.
//
// No audio files ship with the game: every shot, hit, kill and the MegaMart
// intercom chime are made on the fly with WebAudio. That keeps the download
// tiny and means the battle track slot is free for the player's own MP3 —
// which is the point of "your own music in battle".
// ---------------------------------------------------------------------------

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let muted = false;

function ac(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (!ctx) {
    const Ctor =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    ctx = new Ctor();
    master = ctx.createGain();
    master.gain.value = 0.32;
    master.connect(ctx.destination);
  }
  if (ctx.state === "suspended") void ctx.resume();
  return ctx;
}

export function setMuted(v: boolean): void {
  muted = v;
  if (master) master.gain.value = v ? 0 : 0.32;
}

export function isMuted(): boolean {
  return muted;
}

/** Browsers need a gesture before any of this makes a sound. */
export function unlockAudio(): void {
  ac();
}

function blip(
  freq: number,
  dur: number,
  type: OscillatorType,
  gain = 0.3,
  slideTo?: number,
): void {
  const a = ac();
  if (!a || !master || muted) return;
  const osc = a.createOscillator();
  const g = a.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, a.currentTime);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), a.currentTime + dur);
  g.gain.setValueAtTime(gain, a.currentTime);
  g.gain.exponentialRampToValueAtTime(0.0008, a.currentTime + dur);
  osc.connect(g).connect(master);
  osc.start();
  osc.stop(a.currentTime + dur + 0.02);
}

function noise(dur: number, gain: number, filterHz: number): void {
  const a = ac();
  if (!a || !master || muted) return;
  const frames = Math.floor(a.sampleRate * dur);
  const buf = a.createBuffer(1, frames, a.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < frames; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / frames);
  const src = a.createBufferSource();
  src.buffer = buf;
  const biq = a.createBiquadFilter();
  biq.type = "lowpass";
  biq.frequency.value = filterHz;
  const g = a.createGain();
  g.gain.value = gain;
  src.connect(biq).connect(g).connect(master);
  src.start();
}

export const sfx = {
  shot(): void {
    noise(0.07, 0.16, 2600);
    blip(420, 0.06, "square", 0.08, 140);
  },
  hit(): void {
    blip(180, 0.07, "square", 0.14, 90);
  },
  hurt(): void {
    noise(0.14, 0.22, 700);
    blip(90, 0.18, "sawtooth", 0.16, 55);
  },
  kill(): void {
    blip(880, 0.1, "triangle", 0.22);
    window.setTimeout(() => blip(1320, 0.14, "triangle", 0.2), 70);
  },
  died(): void {
    blip(300, 0.5, "sawtooth", 0.2, 70);
    noise(0.4, 0.2, 500);
  },
  ability(): void {
    blip(300, 0.22, "sine", 0.2, 1200);
  },
  deploy(): void {
    blip(220, 0.14, "sine", 0.18, 660);
  },
  /** The two-tone chime before "Clean up in aisle seven". */
  intercom(): void {
    blip(784, 0.22, "sine", 0.17);
    window.setTimeout(() => blip(587, 0.3, "sine", 0.17), 180);
  },
  victory(): void {
    [523, 659, 784, 1047].forEach((f, i) =>
      window.setTimeout(() => blip(f, 0.4, "triangle", 0.2), i * 140),
    );
  },
  defeat(): void {
    [392, 330, 262].forEach((f, i) =>
      window.setTimeout(() => blip(f, 0.55, "sawtooth", 0.16), i * 200),
    );
  },
  twist(): void {
    [440, 622, 440, 622].forEach((f, i) =>
      window.setTimeout(() => blip(f, 0.26, "square", 0.14), i * 150),
    );
  },
};

// --- the player's own battle track -----------------------------------------

let track: HTMLAudioElement | null = null;
let trackUrl: string | null = null;

export function setTrack(file: File | null): string | null {
  stopTrack();
  if (trackUrl) URL.revokeObjectURL(trackUrl);
  trackUrl = null;
  track = null;
  if (!file) return null;
  trackUrl = URL.createObjectURL(file);
  track = new Audio(trackUrl);
  track.loop = true;
  track.volume = 0.5;
  return file.name;
}

export function hasTrack(): boolean {
  return track !== null;
}

export function playTrack(): void {
  if (!track || muted) return;
  void track.play().catch(() => {});
}

export function stopTrack(): void {
  if (!track) return;
  track.pause();
  track.currentTime = 0;
}

export function setTrackVolume(v: number): void {
  if (track) track.volume = Math.max(0, Math.min(1, v));
}
