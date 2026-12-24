// ---------------------------------------------------------------------------
// The live ASMR engine — the stage's audio graph.
//
//   song source ─► songGain ─────────────────────────────┐
//   hit ─► gain ─► pan ─► busIn ─┬─────────────► asmrLevel ┼─► pre ─► shaper ─► speakers
//                                └─► room ─► wet ─┘         │
//
// One AudioContext, one clock: the song node and every contact are scheduled
// on it, so they cannot drift. The hits are the samples `synth.ts` renders —
// the very samples the export mixes — played through an AudioBufferSourceNode
// each, at the exact context time the transport computes. The room is a
// ConvolverNode over the same impulse the export uses (normalize off), and
// the soft clipper's curve is the export's `softClip`.
//
// Rendering every distinct sound happens ONCE per film, in small slices in
// idle time after the film loads (nearest-first), so a frame never waits on
// the synth.
// ---------------------------------------------------------------------------

import type { WorldFilm } from "../film";
import type { ContactMaterial } from "./material";
import { asmrGainFor, songGainFor } from "./mix";
import { guestHit, planHits, type PlannedHit } from "./plan";
import type { MixPrefs } from "./prefs";
import { HitCache, hitKey, RING, roomImpulse, SHAPER_PRE, softClipCurve, WET, type HitSpec } from "./synth";
import { AsmrTransport, type HitSink, type Voice } from "./transport";

export class AsmrLive implements HitSink {
  /** Connect the song's source node here instead of `ctx.destination`. */
  readonly songInput: GainNode;
  private busIn: GainNode;
  private wet: GainNode;
  private level: GainNode;
  private pre: GainNode;
  private shaper: WaveShaperNode;
  private room: ConvolverNode;
  private curve = softClipCurve();
  private cache: HitCache;
  private buffers = new Map<string, AudioBuffer>();
  private transport: AsmrTransport;
  private film: WorldFilm | null = null;
  private hits: PlannedHit[] = [];
  private warmTimer: ReturnType<typeof setTimeout> | null = null;
  private interval: ReturnType<typeof setInterval> | null = null;
  private guests = 0;
  private mode: MixPrefs["mode"] = "both";

  constructor(readonly ctx: AudioContext, mix: MixPrefs) {
    this.cache = new HitCache(ctx.sampleRate);
    this.songInput = ctx.createGain();
    this.busIn = ctx.createGain();
    this.wet = ctx.createGain();
    this.wet.gain.value = WET;
    this.level = ctx.createGain();
    this.pre = ctx.createGain();
    this.shaper = ctx.createWaveShaper();
    this.shaper.oversample = "none";
    this.room = ctx.createConvolver();
    this.room.normalize = false;
    const [l, r] = roomImpulse(ctx.sampleRate);
    const ir = ctx.createBuffer(2, l.length, ctx.sampleRate);
    ir.copyToChannel(l as Float32Array<ArrayBuffer>, 0);
    ir.copyToChannel(r as Float32Array<ArrayBuffer>, 1);
    this.room.buffer = ir;

    this.busIn.connect(this.level);
    this.busIn.connect(this.room);
    this.room.connect(this.wet);
    this.wet.connect(this.level);
    this.level.connect(this.pre);
    this.songInput.connect(this.pre);
    this.pre.connect(this.shaper);
    this.shaper.connect(ctx.destination);

    this.transport = new AsmrTransport(this, () => this.ctx.currentTime);
    this.setMix(mix);
  }

  setMix(m: MixPrefs) {
    const t = this.ctx.currentTime;
    this.mode = m.mode;
    this.songInput.gain.setTargetAtTime(songGainFor(m.mode), t, 0.02);
    this.level.gain.setTargetAtTime(asmrGainFor(m.mode, m.level), t, 0.02);
    // Song only is the song exactly as uploaded: no clipper in the path.
    if (m.mode === "song") {
      this.pre.gain.setValueAtTime(1, t);
      this.shaper.curve = null;
    } else {
      this.pre.gain.setValueAtTime(SHAPER_PRE, t);
      this.shaper.curve = this.curve;
    }
  }

  /** A new film: plan its hits and warm the synth in idle slices. */
  setFilm(film: WorldFilm | null, fromSec = 0) {
    if (film === this.film) return;
    this.film = film;
    this.hits = film ? planHits(film) : [];
    this.transport.setHits(this.hits);
    this.warm(fromSec);
  }

  /** Render every distinct sound, nearest the playhead first, ~4 ms at a time. */
  private warm(fromSec: number) {
    if (this.warmTimer) clearTimeout(this.warmTimer);
    const order = [...this.hits].sort((a, b) => Math.abs(a.atSec - fromSec) - Math.abs(b.atSec - fromSec) || a.atSec - b.atSec);
    const seen = new Set<string>();
    const specs: HitSpec[] = [];
    for (const h of order) {
      const k = hitKey(h.spec);
      if (!seen.has(k)) {
        seen.add(k);
        specs.push(h.spec);
      }
    }
    let i = 0;
    const slice = () => {
      const t0 = performance.now();
      while (i < specs.length && performance.now() - t0 < 4) this.bufferOf(specs[i++]);
      this.warmTimer = i < specs.length ? setTimeout(slice, 8) : null;
    };
    slice();
  }

  private bufferOf(s: HitSpec): AudioBuffer {
    const k = hitKey(s);
    let b = this.buffers.get(k);
    if (!b) {
      const data = this.cache.get(s);
      b = this.ctx.createBuffer(1, data.length, this.ctx.sampleRate);
      b.copyToChannel(data as Float32Array<ArrayBuffer>, 0);
      this.buffers.set(k, b);
    }
    return b;
  }

  /** HitSink: one contact, at context time `when`. */
  play(h: PlannedHit, when: number, rate: number): Voice {
    const src = this.ctx.createBufferSource();
    src.buffer = this.bufferOf(h.spec);
    src.playbackRate.value = rate;
    const g = this.ctx.createGain();
    g.gain.value = h.gain;
    const p = this.ctx.createStereoPanner();
    p.pan.value = h.pan;
    src.connect(g);
    g.connect(p);
    p.connect(this.busIn);
    src.start(when);
    src.onended = () => {
      src.disconnect();
      g.disconnect();
      p.disconnect();
    };
    const end = when + RING[h.spec.material] / rate;
    return {
      when,
      end,
      stop: (fade) => {
        const now = this.ctx.currentTime;
        try {
          if (fade) {
            g.gain.setTargetAtTime(0, now, 0.012);
            src.stop(now + 0.08);
          } else {
            src.stop(0);
          }
        } catch {
          /* already stopped */
        }
      },
    };
  }

  /**
   * The song has just been started at context time `ctxAt` from film time
   * `filmT` at `speed`. Hits are scheduled ahead on the same clock from here.
   * A 25 ms interval keeps scheduling even when the tab drops frames.
   */
  start(filmT: number, ctxAt: number, speed: number) {
    this.transport.start(filmT, ctxAt, speed);
    if (!this.interval) this.interval = setInterval(() => this.transport.tick(), 25);
  }

  /** Called from the frame loop too — cheap: a pointer compare when nothing is due. */
  tick() {
    this.transport.tick();
  }

  stop() {
    this.transport.stop();
    if (this.interval) clearInterval(this.interval);
    this.interval = null;
  }

  /** A tapped-in guest: its contact sound on this run's clock. */
  guest(g: { atSec: number; midi: number; material: ContactMaterial }): boolean {
    if (this.mode === "song") return false;
    const h = guestHit(g, this.guests++);
    this.bufferOf(h.spec);
    return this.transport.guest(h);
  }

  get playing() {
    return this.transport.playing;
  }

  get hitCount() {
    return this.hits.length;
  }

  dispose() {
    this.stop();
    if (this.warmTimer) clearTimeout(this.warmTimer);
    for (const n of [this.songInput, this.busIn, this.wet, this.level, this.pre, this.shaper, this.room]) n.disconnect();
    this.buffers.clear();
  }
}
