// ---------------------------------------------------------------------------
// Websites ← Personas.
//
// Each persona's account on each platform is a page the owner goes to, so it
// belongs in the library beside their folders and logins.
//
// Posts are deliberately NOT read. A persona accumulates thousands of them,
// every one a URL, and a library holding all of them would answer "where is
// that site I saved" with a wall of TikToks. An account is a place; a post is
// a thing that happened at it.
// ---------------------------------------------------------------------------

import { loadLocal } from "@/lib/sync/appState";
import { KEY as PERSONAS_KEY } from "@/lib/social-personas/store";
import type { Board } from "@/lib/social-personas/types";
import type { PersonaSourceItem } from "./collect";

/** Pure: every account of every persona, as library sources. */
export function personaSourcesFrom(board: Board | null | undefined): PersonaSourceItem[] {
  const out: PersonaSourceItem[] = [];
  for (const p of board?.personas ?? []) {
    for (const a of p.accounts ?? []) {
      if (!a?.url) continue;
      out.push({
        id: `${p.id}:${a.id}`,
        url: a.url,
        persona: p.name || p.username || "A persona",
        platform: a.platform,
        handle: a.handle ? (a.handle.startsWith("@") ? a.handle : `@${a.handle}`) : null,
        at: a.lastSyncAt,
      });
    }
  }
  return out;
}

/** The same, read off this browser's store. Safe before hydration. */
export function personaSources(): PersonaSourceItem[] {
  if (typeof window === "undefined") return [];
  try {
    return personaSourcesFrom(loadLocal<Board | null>(PERSONAS_KEY, null));
  } catch {
    return [];
  }
}
