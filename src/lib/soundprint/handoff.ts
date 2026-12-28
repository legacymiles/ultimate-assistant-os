// Soundprint → Create Music, inside Jarvis Audio Studio.
//
// Classify and Create are two studios behind one switcher, and only one is
// mounted at a time. "Use in Create Music" therefore leaves a note (which
// Soundprint, which saved version) and asks the shell to switch; Create reads
// the note once when it mounts and opens Song Creator with it picked.
// Nothing here carries the prompt itself — the produce route loads it from the
// owner's library by id and version, so the browser can't put words in it.

export interface SoundprintPick {
  id: string;
  version: number;
  name: string;
}

export const HANDOFF_KEY = "soundprint:handoff";
export const GO_EVENT = "jarvis-audio-studio:go";

export function sendToCreateMusic(pick: SoundprintPick): boolean {
  try {
    window.localStorage.setItem(HANDOFF_KEY, JSON.stringify({ ...pick, at: Date.now() }));
  } catch {
    return false;
  }
  window.dispatchEvent(new CustomEvent(GO_EVENT, { detail: "create" }));
  return true;
}

/** Read and clear the note. A note older than ten minutes is stale and ignored. */
export function takeHandoff(): SoundprintPick | null {
  try {
    const raw = window.localStorage.getItem(HANDOFF_KEY);
    if (!raw) return null;
    window.localStorage.removeItem(HANDOFF_KEY);
    const v = JSON.parse(raw) as Partial<SoundprintPick> & { at?: number };
    if (!v.id || typeof v.version !== "number" || !v.name) return null;
    if (v.at && Date.now() - v.at > 10 * 60_000) return null;
    return { id: v.id, version: v.version, name: v.name };
  } catch {
    return null;
  }
}
