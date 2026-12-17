// ---------------------------------------------------------------------------
// Styleprint › which brain writes the picture.
//
// The owner's rule, 16 Dec 2026: "u are not supposed to spend any openroutter
// credits without asking … only use flux or free image models unless i tell u
// otherwise." A dropdown the person opens and picks from IS the asking — what
// is forbidden is a paid model chosen FOR them, silently, as the default. So:
//
//   * `DEFAULT_BRAIN` is free, always, and it is first in the list.
//   * Every entry says what it costs in the words a person uses, and `free` is
//     a field rather than something to infer from the label, because the UI
//     greys and warns off it.
//   * A paid entry is still listed. Hiding it would be the other failure —
//     "the model I wanted is missing" — and the picker already greys rather
//     than hides over in models.ts, so this matches.
//
// Nothing here fetches, and nothing here imports from src/lib/ai/models: that
// module is "server-only", this one is read by a client component, and the
// import crashed the page with "You're importing a component that needs
// server-only" the first time. So the free reader's id is written out below,
// and brains.test.ts imports the real constant and fails if the two ever
// disagree — the drift is caught by the gate instead of by a white screen.
// ---------------------------------------------------------------------------

/** Must equal src/lib/ai/models.ts VISION_MODEL. brains.test.ts enforces it. */
const FREE_READER = "nvidia/nemotron-3.5-super-vl:free";

export interface Brain {
  /** "" means let the hub's router choose, free rungs first. */
  id: string;
  label: string;
  /** What it costs, in plain words. Shown next to the label, never hidden. */
  cost: string;
  /** False = it can spend the owner's money. */
  free: boolean;
  /** True when it can look at a picture you attach. */
  sees: boolean;
  /** One line on when to reach for it. */
  why: string;
}

export const BRAINS: Brain[] = [
  {
    id: "",
    label: "Auto — free first",
    cost: "Free",
    free: true,
    sees: true,
    why: "Lets the hub pick, and the hub starts at the free rungs. The safe default.",
  },
  {
    id: FREE_READER,
    label: "Nemotron 3.5 Super VL",
    cost: "Free",
    free: true,
    sees: true,
    why: "Reads the pictures you attach and answers in JSON. What Styleprint runs on.",
  },
  {
    id: "deepseek/deepseek-v4.1-flash",
    label: "DeepSeek V4.1 Flash",
    cost: "Costs a little",
    free: false,
    sees: true,
    why: "Quicker and steadier on a long back-and-forth. Cheap, but not free.",
  },
  {
    id: "anthropic/claude-sonnet-5",
    label: "Claude Sonnet 5",
    cost: "Costs the most here",
    free: false,
    sees: true,
    why: "The best writer of the three. Reach for it when the subject has to be exactly right.",
  },
];

export const DEFAULT_BRAIN = BRAINS[0].id;

export function brainById(id: string | undefined): Brain | null {
  return BRAINS.find((b) => b.id === (id ?? "")) ?? null;
}

/**
 * The id to actually send, given what the person picked.
 *
 * An unknown id — a stale one in localStorage, a hand-edited request — falls
 * back to the free default rather than through to whatever the server's own
 * default is. That is the whole point: there is no path to a paid model that
 * does not go through someone choosing it.
 */
export function brainToSend(id: string | undefined): string {
  const b = brainById(id);
  return b ? b.id : DEFAULT_BRAIN;
}

/** True when this pick can spend money, so the screen can say so before it does. */
export function brainCosts(id: string | undefined): boolean {
  return brainById(id)?.free === false;
}
