// ---------------------------------------------------------------------------
// The sound a question makes when it arrives.
//
// Owner's pick, 2026-12-15: "Chime when one appears". The "Needs your yes"
// card can land while he is reading something else on the page, so it says so
// out loud — two soft notes, under a fifth of a second, synthesised here so
// there is no file to load and nothing to go missing offline.
//
// It never plays twice for the same question (the card tracks that), it is
// quiet by design, and `jarvis:approval-chime = "off"` in localStorage
// silences it for good on that device.
// ---------------------------------------------------------------------------

export type ChimeTone = "ask" | "grave" | "memory";

export interface ChimeNote {
  /** Pitch in hertz. */
  hz: number;
  /** When it starts, in seconds from the top of the chime. */
  at: number;
  /** How long it rings, in seconds. */
  hold: number;
}

/**
 * The notes a chime plays. Pure, so the shape of each sound can be checked without an audio
 * device: a question rises, a grave one falls.
 */
export function chimeNotes(tone: ChimeTone): ChimeNote[] {
  if (tone === "grave") {
    // Falling, and lower — this one is asking about something it cannot undo.
    return [
      { hz: 659.25, at: 0, hold: 0.17 },
      { hz: 493.88, at: 0.1, hold: 0.22 },
    ];
  }
  if (tone === "memory") {
    // Gentle: it only wants to remember something.
    return [
      { hz: 880, at: 0, hold: 0.14 },
      { hz: 1174.66, at: 0.08, hold: 0.19 },
    ];
  }
  // Rising and bright: a run is stopped, waiting on you.
  return [
    { hz: 1046.5, at: 0, hold: 0.13 },
    { hz: 1567.98, at: 0.08, hold: 0.18 },
  ];
}

/** How loud the chime is allowed to get. Low on purpose. */
export const CHIME_GAIN = 0.055;

/** Whether this device wants the chime at all. */
export function chimeWanted(storage?: Pick<Storage, "getItem"> | null): boolean {
  try {
    const store = storage ?? (typeof window === "undefined" ? null : window.localStorage);
    return store?.getItem("jarvis:approval-chime") !== "off";
  } catch {
    // A browser that will not hand over localStorage is no reason to go silent.
    return true;
  }
}

let ctx: AudioContext | null = null;

/** Plays the chime. Does nothing on a server, without WebAudio, or when this device muted it. */
export function playChime(tone: ChimeTone): void {
  if (typeof window === "undefined" || !chimeWanted()) return;
  const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return;
  try {
    ctx ??= new Ctor();
    // Browsers hold the context shut until the page has been touched. If it is still shut the
    // chime is skipped rather than queued up to go off later and startle him.
    if (ctx.state === "suspended") void ctx.resume();
    if (ctx.state !== "running") return;
    const now = ctx.currentTime;
    for (const note of chimeNotes(tone)) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = note.hz;
      const start = now + note.at;
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(CHIME_GAIN, start + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + note.hold);
      osc.connect(gain).connect(ctx.destination);
      osc.start(start);
      osc.stop(start + note.hold + 0.02);
    }
  } catch {
    // Sound is never worth an error on screen.
  }
}
