// ---------------------------------------------------------------------------
// What is being made right now, so a finished clip files itself.
//
// The command deck sets this when Start is pressed; the gallery stamps it on
// every render that finishes until the next Start. It is why a clip made for a
// channel's idea turns up in the library under that channel without anyone
// typing it in. Kept in localStorage because a render outlives the screen that
// started it.
// ---------------------------------------------------------------------------

export interface Production {
  recipe?: { workflow?: string; style?: string; skills: string[] };
  channelId?: string | null;
  draftId?: string;
  ideaId?: string;
  source?: "studio" | "upload" | "test";
}

const KEY = "jarvis.studio.production.v1";

export function setProduction(p: Production | null): void {
  try {
    if (p) localStorage.setItem(KEY, JSON.stringify(p));
    else localStorage.removeItem(KEY);
  } catch {
    // Blocked storage: clips still save, they just file as unsorted.
  }
}

export function getProduction(): Production | null {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "null");
    return raw && typeof raw === "object" ? (raw as Production) : null;
  } catch {
    return null;
  }
}
