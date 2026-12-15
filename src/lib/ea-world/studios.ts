// ---------------------------------------------------------------------------
// Expert Advisor World — the studios, named once.
//
// This is a shell, the way Jarvis Audio Studio is a shell: the app is not one
// screen with tabs, it is several applications that share a front door, a
// palette and a vault. Adding the next one is adding an object here and a
// dynamic import in the shell — nothing else in the app has to know.
//
// Deliberately not inside the shell component. The page is a server component
// and has to validate `?studio=` before it renders anything, and a "use client"
// module's plain functions cannot be called from the server. No client marker
// here, so both sides read the same list.
// ---------------------------------------------------------------------------

export type StudioId = "analyze" | "vault" | "bench";

export interface StudioDef {
  id: StudioId;
  /** What the switcher says. */
  label: string;
  /** What this studio is for, shown beside the label where there is room. */
  hint: string;
  /** The sentence on the front door. */
  blurb: string;
  /** Key in the shared icon set. */
  icon: "Aperture" | "Database" | "Toolbox";
  /**
   * The studio's accent hue, 0-360. The shell's ambient light shifts to it, so
   * which application you are in is something you feel before you read it.
   */
  hue: number;
}

export const STUDIOS: StudioDef[] = [
  {
    id: "analyze",
    label: "Analyze",
    hint: "what have I got?",
    blurb:
      "Drop an EA in, or paste the code straight from MetaEditor. It is read here in the browser — "
      + "nothing uploaded — and comes back as the family it belongs to, every risk tell quoted at its "
      + "line number, and the mechanics worth copying with the code pulled out.",
    icon: "Aperture",
    hue: 198,
  },
  {
    id: "vault",
    label: "Vault",
    hint: "what do I know?",
    blurb:
      "Four ledgers: the features worth stealing with their code, the bots and how each one fails, the "
      + "strategy families filed by how they die, and the ideas not built yet.",
    icon: "Database",
    hue: 268,
  },
  {
    id: "bench",
    label: "Bench",
    hint: "what am I building?",
    blurb:
      "The assembly room. Draft features, bots and ideas onto it and it compiles one build prompt — "
      + "naming the contradictions between what you picked before any code gets written.",
    icon: "Toolbox",
    hue: 38,
  },
];

/** The studio a visitor lands in when nothing says otherwise. */
export const DEFAULT_STUDIO: StudioId = "vault";

export function isStudio(value: unknown): value is StudioId {
  return STUDIOS.some((s) => s.id === value);
}

export function studioDef(id: StudioId): StudioDef {
  return STUDIOS.find((s) => s.id === id) ?? STUDIOS[0];
}
