// ---------------------------------------------------------------------------
// The personas a clip can belong to, read from the Personas Studio board.
//
// Personas Swap does NOT keep its own list of personas: the studio's board
// (`social-personas:v1`) is the one place they live, and a second copy would
// drift the first time the owner renames one. This module turns that board
// into the few fields a picker needs, and nothing else.
//
// Pure on purpose — the hook that loads the board is next door.
// ---------------------------------------------------------------------------

/** The slice of the studio's board this picker reads. Deliberately loose:
 *  a board saved by an older build must not crash the widget. */
export interface PersonaBoardLike {
  personas?: {
    id?: unknown;
    name?: unknown;
    nickname?: unknown;
    username?: unknown;
    avatar?: unknown;
  }[];
}

export interface PersonaChoice {
  id: string;
  /** What to call them in the picker. */
  name: string;
  /** The handle without the @, when they have one. */
  handle: string;
  /** The job they do — the studio's own grouping. */
  group: string;
  avatar: string | null;
}

const text = (v: unknown): string => (typeof v === "string" ? v.trim() : "");

/**
 * Every persona on the board, in the order the studio keeps them.
 *
 * A persona with no usable id or name is skipped rather than shown as a blank
 * row: an unnamed choice in a picker is a choice nobody can make.
 */
export function personaChoices(board: PersonaBoardLike | null | undefined): PersonaChoice[] {
  const list = Array.isArray(board?.personas) ? board!.personas! : [];
  const out: PersonaChoice[] = [];
  const seen = new Set<string>();
  for (const p of list) {
    const id = text(p?.id);
    const name = text(p?.name) || text(p?.username);
    if (!id || !name || seen.has(id)) continue;
    seen.add(id);
    out.push({
      id,
      name,
      handle: text(p?.username).replace(/^@/, ""),
      group: text(p?.nickname),
      avatar: typeof p?.avatar === "string" && p.avatar ? p.avatar : null,
    });
  }
  return out;
}

/** The one named in a clip, if they are still on the board. */
export function findChoice(choices: PersonaChoice[], id: string | undefined): PersonaChoice | null {
  if (!id) return null;
  return choices.find((c) => c.id === id) ?? null;
}

/**
 * What to show for the persona a clip is filed under.
 *
 * A clip keeps the NAME it was filed with as well as the id, so a persona
 * deleted in the studio still reads as a name here instead of vanishing — the
 * owner filed it for a reason, and silently unfiling it is a lie.
 */
export function personaLabel(
  choices: PersonaChoice[],
  clip: { personaId?: string; personaName?: string },
): string {
  const found = findChoice(choices, clip.personaId);
  if (found) return found.name;
  if (clip.personaName) return clip.personaName;
  return "";
}

/** Where "Open in Personas Studio" goes: straight to that persona when known. */
export function studioLink(personaId?: string): string {
  return personaId ? `/apps/personas-studio?persona=${encodeURIComponent(personaId)}` : "/apps/personas-studio";
}
