// ---------------------------------------------------------------------------
// The ASMR transport — schedules contact sounds on the SONG'S clock.
//
// The song is an AudioBufferSourceNode started at context time `startedAt`
// from film time `offset`, at `speed`. So film time T sounds at context time
//
//     when(T) = startedAt + (T - offset) / speed
//
// and every contact is scheduled at exactly that instant on the same
// AudioContext — sample-accurate, never "about now". A dropped video frame
// cannot move a sound; the sound and the song are on one clock.
//
// Scheduling looks ahead (`LOOKAHEAD` s of context time) from a cursor that
// only ever moves forward, so a landing can be scheduled once per run and
// never twice. Pause, seek and a speed change end the run: every voice that
// has not started yet is cancelled (it was never heard), sounding ones fade,
// and the next run re-plans from its own start. Cost per tick: a pointer
// comparison plus the hits actually due — well under a millisecond.
//
// Pure. The audio graph is behind `HitSink`; tests drive a fake one.
// ---------------------------------------------------------------------------

import { firstAtOrAfter, type PlannedHit } from "./plan";

/** How far ahead hits are handed to the audio thread, in context seconds. */
export const LOOKAHEAD = 0.25;
/** A hit due further in the past than this (a throttled tab) is skipped, not played late. */
export const LATE = 0.04;

export interface Voice {
  /** Context time it starts. */
  when: number;
  /** Context time it has finished ringing. */
  end: number;
  /** Cancel (not started) or fade out (sounding). */
  stop(fade: boolean): void;
}

export interface HitSink {
  play(hit: PlannedHit, when: number, rate: number): Voice;
}

export class HitScheduler {
  private i = 0;
  constructor(private times: number[]) {}
  /** Next run starts at film time `t`: only hits at or after it are due. */
  reset(t: number) {
    this.i = firstAtOrAfter(this.times, t);
  }
  /** Indices of hits with film time < `until` not yet taken this run. */
  take(until: number): number[] {
    const out: number[] = [];
    while (this.i < this.times.length && this.times[this.i] < until) out.push(this.i++);
    return out;
  }
}

export class AsmrTransport {
  private hits: PlannedHit[] = [];
  private sched = new HitScheduler([]);
  private voices: Voice[] = [];
  private running = false;
  private startedAt = 0;
  private offset = 0;
  private speed = 1;

  constructor(private sink: HitSink, private clock: () => number) {}

  setHits(hits: PlannedHit[]) {
    const was = this.running ? this.filmNow() : null;
    this.stop();
    this.hits = hits;
    this.sched = new HitScheduler(hits.map((h) => h.atSec));
    if (was !== null) this.start(was, this.clock(), this.speed);
  }

  get playing() {
    return this.running;
  }

  /** Film time now, on the song's clock. */
  filmNow(): number {
    return this.offset + Math.max(0, this.clock() - this.startedAt) * this.speed;
  }

  /** Context time at which film time `t` sounds in this run. */
  whenOf(t: number): number {
    return this.startedAt + (t - this.offset) / this.speed;
  }

  /** A run begins: the song started at context time `ctxAt` from film time `filmT`. */
  start(filmT: number, ctxAt: number, speed: number) {
    this.stop();
    this.offset = filmT;
    this.startedAt = ctxAt;
    this.speed = speed > 0 ? speed : 1;
    this.sched.reset(filmT);
    this.running = true;
    this.tick();
  }

  /** Hand the audio thread everything due within the lookahead. Call often (≥ 10×/s). */
  tick() {
    if (!this.running) return;
    const now = this.clock();
    const until = this.offset + (now + LOOKAHEAD - this.startedAt) * this.speed;
    for (const i of this.sched.take(until)) {
      const h = this.hits[i];
      const when = this.whenOf(h.atSec);
      if (when < now - LATE) continue;
      this.voices.push(this.sink.play(h, Math.max(when, now), this.speed));
    }
    // Forget voices that have finished ringing.
    if (this.voices.length > 64) this.voices = this.voices.filter((v) => v.end > now);
  }

  /** A guest body's contact: scheduled straight away on this run's clock. */
  guest(h: PlannedHit): boolean {
    if (!this.running) return false;
    const now = this.clock();
    const when = this.whenOf(h.atSec);
    if (when < now - LATE) return false;
    this.voices.push(this.sink.play(h, Math.max(when, now), this.speed));
    return true;
  }

  /** The run ends: cancel what has not started, fade what is sounding. */
  stop() {
    if (!this.running && !this.voices.length) return;
    const now = this.clock();
    for (const v of this.voices) {
      if (v.end <= now) continue;
      v.stop(v.when <= now);
    }
    this.voices = [];
    this.running = false;
  }
}
