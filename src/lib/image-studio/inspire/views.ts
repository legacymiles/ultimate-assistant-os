// Which screen a `?view=` points at.
//
// Pure and on its own, because the one rule that matters here is a rename:
// Reverse Prompt became Chat on 2 Dec 2026, and links to it live in saved
// prompts, the Library's empty state and whatever anyone bookmarked. A renamed
// view that silently falls through to Explore is how those links quietly stop
// working, so the old name stays an alias forever.
//
// The STORED names do not move: a prompt's `origin` and an image's `source` are
// still "reverse". They are saved data, not a label on a tab.

export type View = "explore" | "builder" | "chat" | "library" | "collections" | "moderation";

export const VIEWS: View[] = ["explore", "builder", "chat", "library", "collections", "moderation"];

/** Old `?view=` names that still have to open something. */
export const VIEW_ALIASES: Record<string, View> = { reverse: "chat" };

export function viewFromParam(raw: string | null | undefined): View {
  if (VIEWS.includes(raw as View)) return raw as View;
  return VIEW_ALIASES[raw ?? ""] ?? "explore";
}
