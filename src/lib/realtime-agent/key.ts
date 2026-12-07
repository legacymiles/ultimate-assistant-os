// ---------------------------------------------------------------------------
// The Anam key, pasted into the page instead of a hosting dashboard.
//
// Personas Studio already proved this is the kinder way round (see
// social-personas/server/platformKeys.ts): the owner pastes a key once, inside
// the app, and it works on the next press. No environment variable, no
// redeploy, no second place to remember. Env vars still win when set, so a
// host that already has ANAM_API_KEY is unaffected.
//
// Everything here is pure, so the forgiving part — what counts as a key when
// somebody pastes a whole line out of a .env file — is tested without a key.
// ---------------------------------------------------------------------------

/**
 * What a paste actually meant. People paste the line, not the value: a copied
 * `ANAM_API_KEY="abc"`, a stray newline off the end of a dashboard copy, smart
 * quotes from a notes app. Refusing those teaches nothing; reading them is one
 * regex and the difference between working first time and not.
 */
export function cleanKey(raw: string): string {
  let s = (raw ?? "").trim();
  // A whole env line, with or without `export`.
  s = s.replace(/^export\s+/i, "").replace(/^ANAM_API_KEY\s*[=:]\s*/i, "");
  // Quotes of every kind a copy can pick up.
  s = s.replace(/^["'‘’“”]+|["'‘’“”]+$/g, "");
  return s.trim();
}

/** Why this paste is not a key, in words that say what to do. Null when it is one. */
export function checkKey(raw: string): string | null {
  const key = cleanKey(raw);
  if (!key) return "Paste the key first.";
  if (/^https?:\/\//i.test(key)) return "That's a web address, not the key. The key is on the API keys page in Anam Lab.";
  if (/\s/.test(key)) return "A key has no spaces in it — check nothing extra was copied with it.";
  if (key.length < 20) return "That looks too short for an Anam key. Copy the whole thing from Anam Lab.";
  if (key.length > 400) return "That's longer than a key — it looks like more than one thing was copied.";
  return null;
}

/**
 * The only part of a key allowed back out of the server: enough to tell which
 * key is in use, never enough to use it.
 */
export function keyTail(key: string): string {
  const k = cleanKey(key);
  return k.length <= 4 ? "" : k.slice(-4);
}

/** Where the key in use came from, so the page can say so plainly. */
export type KeySource = "env" | "saved" | null;

export function keyLine(source: KeySource, tail: string): string {
  if (source === "env") return "The key is set on the host, so there's nothing to paste.";
  if (source === "saved") return tail ? `Saved — the key ending ${tail}.` : "Saved.";
  return "No key yet.";
}
