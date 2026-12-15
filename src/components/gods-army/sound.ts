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

// --- guns -------------------------------------------------------------------
//
// A real gunshot is four things at once: a sharp crack (supersonic snap and
// the action), a mid-band blast, a low thump you feel more than hear, and the
// room answering a moment later. Each gun mixes them differently; distance
// takes the crack off first and the thump last, the way it sounds outdoors.

let room: ConvolverNode | null = null;
let roomIn: GainNode | null = null;

/** A short, dark impulse for the "room answering" tail, made once. */
function tail(a: AudioContext): GainNode | null {
  if (!master) return null;
  if (roomIn) return roomIn;
  const len = Math.floor(a.sampleRate * 1.1);
  const ir = a.createBuffer(2, len, a.sampleRate);
  for (let ch = 0; ch < 2; ch += 1) {
    const d = ir.getChannelData(ch);
    for (let i = 0; i < len; i += 1) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2);
  }
  room = a.createConvolver();
  room.buffer = ir;
  roomIn = a.createGain();
  roomIn.gain.value = 0.55;
  const lp = a.createBiquadFilter();
  lp.type = "lowpass";
  lp.frequency.value = 2400;
  roomIn.connect(room).connect(lp).connect(master);
  return roomIn;
}

let noiseBuf: AudioBuffer | null = null;
function whiteNoise(a: AudioContext): AudioBuffer {
  if (noiseBuf && noiseBuf.sampleRate === a.sampleRate) return noiseBuf;
  const frames = Math.floor(a.sampleRate * 1.5);
  noiseBuf = a.createBuffer(1, frames, a.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < frames; i += 1) d[i] = Math.random() * 2 - 1;
  return noiseBuf;
}

/** One band of noise with a fast attack and an exponential fall. */
function burst(
  a: AudioContext,
  out: AudioNode,
  t: number,
  o: { type: BiquadFilterType; hz: number; q?: number; dur: number; gain: number; send?: number },
): void {
  const src = a.createBufferSource();
  src.buffer = whiteNoise(a);
  const f = a.createBiquadFilter();
  f.type = o.type;
  f.frequency.value = o.hz;
  f.Q.value = o.q ?? 0.8;
  const g = a.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(o.gain, t + 0.003);
  g.gain.exponentialRampToValueAtTime(0.0001, t + o.dur);
  src.connect(f).connect(g).connect(out);
  const r = o.send ? tail(a) : null;
  if (r && o.send) {
    const sg = a.createGain();
    sg.gain.value = o.send;
    g.connect(sg).connect(r);
  }
  src.start(t, Math.random() * 0.8);
  src.stop(t + o.dur + 0.05);
}

/** The low thump: a sine dropping fast. */
function thump(a: AudioContext, out: AudioNode, t: number, from: number, to: number, dur: number, gain: number): void {
  const osc = a.createOscillator();
  osc.type = "sine";
  osc.frequency.setValueAtTime(from, t);
  osc.frequency.exponentialRampToValueAtTime(to, t + dur);
  const g = a.createGain();
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(g).connect(out);
  osc.start(t);
  osc.stop(t + dur + 0.02);
}

type Gun = "rifle" | "smg" | "shotgun" | "sniper" | "pistol" | "heavy";

const GUN_MIX: Record<Gun, { crack: number; crackHz: number; body: number; bodyHz: number; bodyDur: number; low: [number, number, number, number]; send: number }> = {
  rifle: { crack: 0.5, crackHz: 3800, body: 0.55, bodyHz: 1100, bodyDur: 0.14, low: [150, 48, 0.16, 0.7], send: 0.35 },
  smg: { crack: 0.42, crackHz: 4400, body: 0.4, bodyHz: 1500, bodyDur: 0.09, low: [190, 70, 0.1, 0.45], send: 0.22 },
  shotgun: { crack: 0.55, crackHz: 3000, body: 0.85, bodyHz: 700, bodyDur: 0.3, low: [120, 36, 0.3, 1.0], send: 0.6 },
  sniper: { crack: 0.85, crackHz: 5200, body: 0.7, bodyHz: 900, bodyDur: 0.26, low: [110, 32, 0.34, 1.0], send: 0.9 },
  pistol: { crack: 0.45, crackHz: 4200, body: 0.45, bodyHz: 1300, bodyDur: 0.1, low: [170, 60, 0.12, 0.5], send: 0.25 },
  heavy: { crack: 0.5, crackHz: 3200, body: 0.65, bodyHz: 850, bodyDur: 0.17, low: [120, 40, 0.2, 0.85], send: 0.4 },
};

export const sfx = {
  /** A gunshot. `dist` in metres: 0 is your own gun. */
  gun(kind: string = "rifle", dist = 0): void {
    // Bots fire before the player's first click; a context the browser has not
    // let start yet only fills the console with warnings.
    if (dist > 0 && (!ctx || ctx.state !== "running")) return;
    const a = ac();
    if (!a || !master || muted) return;
    const m = GUN_MIX[(kind as Gun) in GUN_MIX ? (kind as Gun) : "rifle"];
    const t = a.currentTime + 0.002;
    const far = Math.min(1, dist / 60);
    const vol = dist <= 0 ? 1 : Math.max(0.05, 0.75 / (1 + dist * 0.09));
    const out = a.createGain();
    out.gain.value = vol;
    // Far away the air eats the top end.
    const air = a.createBiquadFilter();
    air.type = "lowpass";
    air.frequency.value = 14000 - far * 11000;
    out.connect(air).connect(master);
    const jitter = 0.94 + Math.random() * 0.12;
    burst(a, out, t, { type: "highpass", hz: m.crackHz * jitter, dur: 0.035, gain: m.crack * (1 - far * 0.7) });
    burst(a, out, t, { type: "bandpass", hz: m.bodyHz * jitter, q: 0.7, dur: m.bodyDur, gain: m.body, send: m.send * (dist > 0 ? 1.4 : 1) });
    thump(a, out, t, m.low[0] * jitter, m.low[1], m.low[2], m.low[3] * (1 - far * 0.4));
  },
  /** Back-compat: the old one-size shot. */
  shot(): void {
    sfx.gun("rifle", 0);
  },
  /** Your round landed: a short, dry tick. */
  hit(): void {
    blip(1900, 0.045, "square", 0.07, 1500);
    noise(0.03, 0.06, 5000);
  },
  /** A headshot: a bright metallic ping that cuts through the gunfire. */
  headshot(): void {
    blip(2600, 0.16, "triangle", 0.16, 2400);
    blip(3900, 0.1, "sine", 0.08);
  },
  /** Magazine out, magazine in, charging handle: three clicks spread over the reload. */
  reload(seconds = 1.8): void {
    const step = Math.max(0.2, seconds / 3.2);
    noise(0.05, 0.12, 2200);
    blip(300, 0.04, "square", 0.06, 200);
    window.setTimeout(() => {
      noise(0.05, 0.14, 2600);
      blip(520, 0.05, "square", 0.07, 300);
    }, step * 1000 * 1.4);
    window.setTimeout(() => {
      noise(0.07, 0.16, 3200);
      blip(900, 0.04, "square", 0.08, 500);
    }, step * 1000 * 2.6);
  },
  /** Weapon switch: cloth and a latch. */
  swap(): void {
    noise(0.09, 0.08, 1200);
    window.setTimeout(() => blip(700, 0.04, "square", 0.07, 420), 90);
  },
  /** Trigger on an empty magazine. */
  dry(): void {
    blip(1200, 0.025, "square", 0.05);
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
  /** One footfall: a soft scuff and a low tap. Heavier when sprinting. */
  step(sprint = false, metal = false): void {
    if (!ctx || ctx.state !== "running") return;
    noise(0.05, sprint ? 0.07 : 0.045, metal ? 3200 : 900 + Math.random() * 300);
    blip(metal ? 210 : 95 + Math.random() * 20, 0.06, "sine", sprint ? 0.1 : 0.07, 55);
  },
  /** Coming down from a jump or a ledge. */
  land(hard = false): void {
    if (!ctx || ctx.state !== "running") return;
    noise(0.1, hard ? 0.16 : 0.09, 700);
    blip(80, 0.16, "sine", hard ? 0.22 : 0.13, 40);
  },
  /** A round cracking past your head. */
  whizz(): void {
    const a = ac();
    if (!a || !master || muted || a.state !== "running") return;
    const t = a.currentTime;
    const o = a.createOscillator();
    const g = a.createGain();
    o.type = "sawtooth";
    o.frequency.setValueAtTime(2600 + Math.random() * 900, t);
    o.frequency.exponentialRampToValueAtTime(700, t + 0.16);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.05, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.17);
    const f = a.createBiquadFilter();
    f.type = "bandpass";
    f.frequency.value = 2200;
    o.connect(f).connect(g).connect(master);
    o.start(t);
    o.stop(t + 0.18);
    noise(0.05, 0.05, 6000);
  },
  /** Your round hitting the world: a chip, now and then a ricochet. */
  ricochet(): void {
    if (!ctx || ctx.state !== "running") return;
    noise(0.04, 0.05, 4200);
    if (Math.random() < 0.28) blip(3400 + Math.random() * 1200, 0.22, "sine", 0.035, 1500);
  },
  /** The deploy countdown: three ticks and a higher go. */
  tick(go = false): void {
    blip(go ? 1320 : 880, go ? 0.32 : 0.12, "square", go ? 0.12 : 0.09);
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

// --- ambience: a bed under each map, made the same way ---------------------

const AMBIENCE: Record<string, { hz: number; q: number; gain: number; detail?: "birds" | "crickets" | "hum" | "wind" | "crows" | "drip" }> = {
  megamart: { hz: 120, q: 0.6, gain: 0.05, detail: "hum" },
  zoo: { hz: 900, q: 0.4, gain: 0.03, detail: "birds" },
  paradise: { hz: 700, q: 0.3, gain: 0.035, detail: "birds" },
  woods: { hz: 500, q: 0.5, gain: 0.04, detail: "crickets" },
  halloween: { hz: 380, q: 0.5, gain: 0.045, detail: "crows" },
  alley: { hz: 260, q: 0.5, gain: 0.04, detail: "drip" },
  fort: { hz: 420, q: 0.35, gain: 0.05, detail: "wind" },
};

let amb: { src: AudioBufferSourceNode; gain: GainNode; lfo: OscillatorNode; timer: number } | null = null;

/** Start the map's ambience (replacing any other). Quiet: it sits under the guns. */
export function startAmbience(mapId: string): void {
  stopAmbience();
  const a = ac();
  if (!a || !master || a.state !== "running") return;
  const cfg = AMBIENCE[mapId] ?? AMBIENCE.fort;
  const src = a.createBufferSource();
  src.buffer = whiteNoise(a);
  src.loop = true;
  const f = a.createBiquadFilter();
  f.type = "lowpass";
  f.frequency.value = cfg.hz;
  f.Q.value = cfg.q;
  const gain = a.createGain();
  gain.gain.value = 0;
  gain.gain.linearRampToValueAtTime(muted ? 0 : cfg.gain, a.currentTime + 2.5);
  // A slow swell, so it breathes instead of hissing.
  const lfo = a.createOscillator();
  const depth = a.createGain();
  lfo.frequency.value = 0.07;
  depth.gain.value = cfg.hz * 0.35;
  lfo.connect(depth).connect(f.frequency);
  src.connect(f).connect(gain).connect(master);
  src.start();
  lfo.start();
  const detail = () => {
    if (muted || !ctx || ctx.state !== "running") return;
    switch (cfg.detail) {
      case "birds":
        for (let i = 0; i < 3; i += 1) window.setTimeout(() => blip(2600 + Math.random() * 1400, 0.07, "sine", 0.02, 3600), i * 110);
        break;
      case "crickets":
        for (let i = 0; i < 6; i += 1) window.setTimeout(() => blip(4300, 0.025, "square", 0.012), i * 60);
        break;
      case "crows":
        blip(520, 0.28, "sawtooth", 0.025, 380);
        break;
      case "drip":
        blip(1500 + Math.random() * 600, 0.05, "sine", 0.03, 900);
        break;
      case "hum":
        blip(60, 1.2, "sine", 0.03);
        break;
      case "wind":
        noise(1.6, 0.03, 600);
        break;
    }
  };
  const timer = window.setInterval(detail, 2600 + Math.random() * 2400);
  amb = { src, gain, lfo, timer };
}

export function stopAmbience(): void {
  if (!amb) return;
  window.clearInterval(amb.timer);
  try {
    amb.src.stop();
    amb.lfo.stop();
  } catch {
    // Already stopped.
  }
  amb.gain.disconnect();
  amb = null;
}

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
