// ---------------------------------------------------------------------------
// Baby No Scroll — the shapes the lock and the stage agree on.
//
// Two of these are the whole app. A Target is what YouTube is pointed at; a
// Settings is every decision a parent made before handing the screen over.
// Both are plain data so they can be saved, synced and tested without a DOM.
// ---------------------------------------------------------------------------

/** Which corner the padlock rests in. */
export type Corner = "tl" | "tr" | "br" | "bl";

/**
 * What the screen is locked onto: one YouTube video/playlist, one game, or
 * the Kids Arcade (the age group's whole library, inside the lock).
 */
export type Mode = "youtube" | "games" | "arcade";

/** The games a baby can be locked into. */
export type GameId =
  | "balloons"
  | "music"
  | "bubbles"
  | "fireworks"
  | "jelly"
  | "aquarium"
  | "zoom"
  | "peekaboo"
  | "faces"
  | "sparkle"
  | "eggs";

/** How the locked screen opens: a parent's password, or the angled two-leg drag. */
export type UnlockMethod = "password" | "drag";

/**
 * What YouTube is pointed at. A watch link that carries BOTH a video and a
 * playlist keeps the list, because the thing that matters with a baby is that
 * it does not stop — but it starts on the video the parent actually picked.
 */
export type Target =
  | { kind: "video"; id: string; list?: string }
  | { kind: "playlist"; id: string };

/** A saved thing to put on, so a parent is not pasting links one-handed. */
export interface Show {
  id: string;
  /** What the parent calls it, not what YouTube calls it. */
  name: string;
  target: Target;
  /** ms since epoch, so the list can lead with what gets used. */
  usedAt: number;
}

export interface Settings {
  mode: Mode;
  /** The Kids Arcade's age group. Null until a parent picks one on the welcome screen. */
  age: "baby" | "toddler" | "kid" | null;
  /** The parent's lean on the adaptive difficulty. */
  difficulty: "easier" | "auto" | "harder";
  /** 0..1, every sound and the spoken voice. */
  volume: number;
  game: GameId;
  /** How the lock opens. Password by default; the angled drag stays for anyone who prefers it. */
  unlock: UnlockMethod;
  /** Salted hash of the parent's password (see password.ts). Never the digits. */
  passHash: string;
  passSalt: string;
  /** How many digits it has, so the keypad can check the moment the last one is in. */
  passLength: number;
  corner: Corner;
  /** The puck's diameter in px. Small hides better; big is easier one-handed. */
  lockSize: "small" | "large";
  /**
   * Whether reaching the far corner is enough, or whether the lock must then
   * be HELD there. Off by default since the unlock became an angle: turning a
   * corner is already something a thumb does not do by accident, and a parent
   * should get out of the room in one movement.
   */
  holdToConfirm: boolean;
  /**
   * Whether the parent has had a say about the hold since it stopped being on
   * by default. Without it, the old default is sitting in every saved blob and
   * would quietly make the new unlock harder than the one just asked for.
   */
  holdChosen: boolean;
  /** Ask for real fullscreen, which is what actually hides the browser's own UI. */
  fullscreen: boolean;
  /** Hold the screen awake with the Wake Lock API where it exists. */
  keepAwake: boolean;
  /** Loop a single video forever rather than letting YouTube pick what is next. */
  loop: boolean;
  shows: Show[];
}

export const DEFAULT_SETTINGS: Settings = {
  mode: "arcade",
  age: null,
  difficulty: "auto",
  volume: 0.8,
  game: "balloons",
  unlock: "password",
  passHash: "",
  passSalt: "",
  passLength: 0,
  corner: "br",
  lockSize: "large",
  holdToConfirm: false,
  holdChosen: true,
  fullscreen: true,
  keepAwake: true,
  loop: true,
  shows: [],
};
