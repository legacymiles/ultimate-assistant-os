// ---------------------------------------------------------------------------
// God's Army — kill feed, callouts and the MegaMart intercom.
//
// Seeded, never Math.random: the same match replays the same way, and a host
// and a joiner read the same feed.
// ---------------------------------------------------------------------------

/** The client's list, verbatim, minus one that did not make it. */
export const KILL_PHRASES = [
  "INCREDIBLE",
  "EXCELLENT",
  "ELIMINATION",
  "HA HA HA HA",
  "MY BAD",
  "Ooooo",
  "DO YOU FORGIVE ME",
  "HUMILIATION",
  "TERRIFYING",
] as const;

export type KillPhrase = (typeof KILL_PHRASES)[number];

/** Centre-screen callouts, by how many you took in a row. */
export const STREAKS: { at: number; text: string; sub: string }[] = [
  { at: 2, text: "DOUBLE KILL", sub: "2 kills in a short period" },
  { at: 3, text: "TRIPLE KILL", sub: "3 kills in a short period" },
  { at: 4, text: "GHOST", sub: "4 down and still standing" },
  { at: 5, text: "HUMILIATION", sub: "5 in a row — somebody stop him" },
  { at: 7, text: "TERRIFYING", sub: "7 straight. This is not a drill" },
];

/** Deterministic 0..1 from any string. */
export function hash01(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 100000) / 100000;
}

export function phraseFor(seed: string): KillPhrase {
  return KILL_PHRASES[Math.floor(hash01(seed) * KILL_PHRASES.length)];
}

export function streakFor(streak: number): { text: string; sub: string } | null {
  let best: { text: string; sub: string } | null = null;
  for (const s of STREAKS) if (streak >= s.at) best = { text: s.text, sub: s.sub };
  return streak >= 2 ? best : null;
}

/** MegaMart only. */
export function intercomLine(aisle: string | null): string | null {
  if (!aisle) return null;
  return `Clean up in aisle ${aisle}.`;
}

/** The three results, with the client's wording. */
export type Outcome = "victory" | "defeat" | "tie";

export const OUTCOME_COPY: Record<
  Outcome,
  { title: string; sub: string; tone: string }
> = {
  victory: {
    title: "VICTORY",
    sub: "The host of heaven held the field.",
    tone: "#ffd25e",
  },
  defeat: {
    title: "DEFEAT",
    sub: "You were under their feet the whole match.",
    tone: "#ff3b4d",
  },
  tie: {
    title: "PLOT TWIST",
    sub: "Nobody won. Nobody is happy about it.",
    tone: "#b026ff",
  },
};
