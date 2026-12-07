// A sound when he is finally ready.
//
// Starting him takes six to ten minutes, which is long enough that nobody sits
// and watches the page (owner, Dec 6 2026: "there should be a sound when it
// starts so users know that it has started"). So the moment setup reports
// ready, the page plays a short two-note chime - loud enough to notice from
// another tab, short enough not to be annoying.
//
// It is synthesised rather than loaded from a file: no asset to 404, nothing to
// download, and it works the same on a phone. Browsers only allow sound after a
// gesture, so `armChime` is called on the Start click - which is a gesture - and
// the context is already unlocked by the time he is ready several minutes later.

/** The chime, as plain numbers so it can be checked without a browser. */
export interface Note {
  /** Hertz. */
  hz: number;
  /** Seconds from the start of the chime. */
  at: number;
  /** Seconds this note lasts. */
  secs: number;
}

/** Two rising notes, a perfect fifth apart: "ready", not "alarm". */
export const READY_CHIME: Note[] = [
  { hz: 587.33, at: 0, secs: 0.18 }, // D5
  { hz: 880, at: 0.16, secs: 0.42 }, // A5
];

/** How long the whole chime runs, in seconds. */
export function chimeLength(notes: Note[] = READY_CHIME): number {
  return notes.reduce((end, n) => Math.max(end, n.at + n.secs), 0);
}

type Ctor = typeof AudioContext;

function ctor(): Ctor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { AudioContext?: Ctor; webkitAudioContext?: Ctor };
  return w.AudioContext ?? w.webkitAudioContext ?? null;
}

let ctx: AudioContext | null = null;

/**
 * Called on the Start click, so the browser counts it as a gesture and lets the
 * chime play minutes later. Safe to call more than once, and safe where there
 * is no audio at all - a missing chime must never break starting him.
 */
export function armChime(): void {
  try {
    const C = ctor();
    if (!C) return;
    ctx ??= new C();
    if (ctx.state === "suspended") void ctx.resume();
  } catch {
    // No audio on this device. He still starts; you just don't hear it.
  }
}

/** Play the chime. Does nothing if `armChime` never got its gesture. */
export function playChime(notes: Note[] = READY_CHIME): void {
  try {
    const C = ctor();
    if (!C) return;
    ctx ??= new C();
    if (ctx.state === "suspended") void ctx.resume();
    const now = ctx.currentTime;
    for (const n of notes) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = n.hz;
      // A quick swell and a soft tail, so it reads as a chime and not a beep.
      gain.gain.setValueAtTime(0.0001, now + n.at);
      gain.gain.exponentialRampToValueAtTime(0.22, now + n.at + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + n.at + n.secs);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now + n.at);
      osc.stop(now + n.at + n.secs + 0.02);
    }
  } catch {
    // Same again: never let a sound stop him being usable.
  }
}
