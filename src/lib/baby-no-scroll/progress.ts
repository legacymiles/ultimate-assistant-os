// ---------------------------------------------------------------------------
// Progress, adaptive difficulty and stickers — the part that makes the arcade
// grow with the child.
//
// The rules, in plain words:
//   - Two wins in a row → the next round is one level harder.
//   - Three struggles since the last win → one level easier. Never below 1.
//     A struggle is a game saying "that took a lot of tries", not a failure:
//     nothing in the arcade has a game over.
//   - Every win earns 1–3 stars; stars only ever go up (nothing is spent).
//   - Every third win of any game earns a sticker for the sticker book.
//   - The parent can lean it Easier or Harder; Auto is the rules above alone.
//
// No streak bonuses, no daily rewards, no "come back tomorrow": rewards are
// for playing well, never for playing longer. Pure and tested.
// ---------------------------------------------------------------------------

export type Difficulty = "easier" | "auto" | "harder";

export const MAX_LEVEL = 10;

export interface GameProgress {
  level: number;
  wins: number;
  /** Wins since the last level change or struggle. */
  streak: number;
  /** Struggles since the last win. */
  struggles: number;
  plays: number;
}

export interface Progress {
  stars: number;
  games: Record<string, GameProgress>;
  /** Sticker ids, in the order they were earned. */
  stickers: string[];
  wins: number;
}

export const EMPTY_PROGRESS: Progress = { stars: 0, games: {}, stickers: [], wins: 0 };

export const STICKERS = [
  "rocket", "rainbow", "dino", "unicorn", "star", "sun", "whale", "cupcake",
  "robot", "flower", "planet", "car", "crown", "heart", "lion", "balloon",
  "octopus", "icecream", "moon", "trophy",
] as const;

function blank(): GameProgress {
  return { level: 1, wins: 0, streak: 0, struggles: 0, plays: 0 };
}

export function gameOf(p: Progress, id: string): GameProgress {
  return p.games[id] ?? blank();
}

const clampLevel = (n: number) => Math.max(1, Math.min(MAX_LEVEL, Math.round(n)));

/** The level a game should start at right now, with the parent's lean. */
export function levelFor(p: Progress, id: string, difficulty: Difficulty = "auto"): number {
  const base = gameOf(p, id).level;
  const lean = difficulty === "easier" ? -1 : difficulty === "harder" ? 2 : 0;
  return clampLevel(base + lean);
}

export function recordPlay(p: Progress, id: string): Progress {
  const g = gameOf(p, id);
  return { ...p, games: { ...p.games, [id]: { ...g, plays: g.plays + 1 } } };
}

export interface WinResult {
  progress: Progress;
  levelUp: boolean;
  sticker: string | null;
}

export function recordWin(p: Progress, id: string, stars: number): WinResult {
  const g = gameOf(p, id);
  const earned = Math.max(1, Math.min(3, Math.round(stars)));
  let streak = g.streak + 1;
  let level = g.level;
  let levelUp = false;
  if (streak >= 2 && level < MAX_LEVEL) {
    level += 1;
    streak = 0;
    levelUp = true;
  }
  const wins = p.wins + 1;
  let sticker: string | null = null;
  const stickers = [...p.stickers];
  if (wins % 3 === 0) {
    sticker = STICKERS[stickers.length % STICKERS.length];
    stickers.push(sticker);
  }
  return {
    levelUp,
    sticker,
    progress: {
      stars: p.stars + earned,
      wins,
      stickers,
      games: { ...p.games, [id]: { ...g, level, streak, struggles: 0, wins: g.wins + 1 } },
    },
  };
}

/** "That took a lot of tries." Three of these since a win eases the game off. */
export function recordStruggle(p: Progress, id: string): Progress {
  const g = gameOf(p, id);
  const struggles = g.struggles + 1;
  const ease = struggles >= 3 && g.level > 1;
  return {
    ...p,
    games: {
      ...p.games,
      [id]: { ...g, streak: 0, struggles: ease ? 0 : struggles, level: ease ? g.level - 1 : g.level },
    },
  };
}

/** Whatever was saved, made safe to use. A broken blob must never stop the arcade opening. */
export function normalizeProgress(raw: unknown): Progress {
  if (!raw || typeof raw !== "object") return { ...EMPTY_PROGRESS };
  const r = raw as Partial<Progress>;
  const games: Record<string, GameProgress> = {};
  if (r.games && typeof r.games === "object") {
    for (const [k, v] of Object.entries(r.games)) {
      if (!v || typeof v !== "object") continue;
      const g = v as Partial<GameProgress>;
      games[k] = {
        level: clampLevel(Number(g.level) || 1),
        wins: Math.max(0, Number(g.wins) || 0),
        streak: Math.max(0, Number(g.streak) || 0),
        struggles: Math.max(0, Number(g.struggles) || 0),
        plays: Math.max(0, Number(g.plays) || 0),
      };
    }
  }
  return {
    stars: Math.max(0, Number(r.stars) || 0),
    wins: Math.max(0, Number(r.wins) || 0),
    stickers: Array.isArray(r.stickers) ? r.stickers.filter((s): s is string => typeof s === "string") : [],
    games,
  };
}
