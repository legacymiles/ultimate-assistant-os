// ---------------------------------------------------------------------------
// The contract between the Kids Arcade and every game in it.
//
// A game is a React component that fills its parent (position:absolute,
// inset:0 — usually a <div className="bns-game"> holding a <GameCanvas/>).
// The arcade owns everything around it: the celebration, stars, levels, the
// child's face badge and the parent's lock. A game only plays, and says when
// the child has done something worth celebrating.
//
// Screen real estate a game must leave free for the arcade:
//   - every corner, 110 x 110 px: the parent's lock key lives in one of them
//   - the top centre, 320 x 96 px: the child's own face badge (decoration, not
//     a control — the hold-to-go-home button that used to sit here was removed
//     at the owner's request in Dec 2026, so the lock is the only control on a
//     locked screen)
// Decorations may pass under those areas; nothing the child must touch may.
// ---------------------------------------------------------------------------

import type { AgeGroup } from "@/lib/baby-no-scroll/ages";

export interface ArcadeGameProps {
  age: AgeGroup;
  /** 1..10, adaptive. Level 1 must be winnable by a child who has never seen the game. */
  level: number;
  /**
   * The child finished a round. 1–3 stars (3 = did it smoothly). The arcade
   * plays the big celebration over the game, then REMOUNTS the game at the
   * next level — so a game never has to reset itself after a win.
   * keepPlaying: a small cheer with no remount (sandbox games, mid-game milestones).
   */
  onWin(stars: number, opts?: { keepPlaying?: boolean }): void;
  /** "That took a lot of tries." Never ends the game; three of these ease the level down. */
  onStruggle(): void;
  /** True while the celebration covers the game. Ignore input and hold timers. */
  paused: boolean;
}
