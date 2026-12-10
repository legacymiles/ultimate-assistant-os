// ---------------------------------------------------------------------------
// "Is this one for a client?" — read off the owner's own words.
//
// The owner builds websites by describing them, in Jarvis chat, in Website
// Studio's box, or by telling Claude Code on the PC. Somewhere in that
// sentence they usually say who it is for. Before this file, nobody read that:
// the only way a website got filed under a client was the owner typing a name
// into a small box on the build panel, which is exactly the manual step they
// asked to stop doing.
//
// So this is the one recogniser, and it is PURE — no fetch, no store, no
// model. Every door (chat, Studio, the connector Claude Code calls) runs the
// same function on the same text, which is what makes Jarvis and Claude Code
// agree about what a client project is. A model that guesses on one side and
// a regex that guesses on the other is two answers to one question.
//
// Two rules decide the whole file:
//
//  1. A client project needs an EXPLICIT relationship word — client, customer,
//     another business, someone else's shop. "Build a site for Rosa's Bakery"
//     is not enough: the owner has businesses of their own, and guessing from
//     a capitalised name is how a personal build ends up in someone's folder.
//  2. When in doubt it is the owner's own. A personal project wrongly filed
//     under a client is noise in the one place they trust; a client project
//     missed is one sentence away from being filed right.
// ---------------------------------------------------------------------------

export interface ClientSignal {
  /** Is this a website or app being built for someone else? */
  forClient: boolean;
  /** The client, when the words named one. "" when they didn't. */
  name: string;
  /** The words that decided it, for the owner to read back. "" when none. */
  phrase: string;
  /**
   * `named`   — a client AND who they are.
   * `unnamed` — clearly a client, but nobody said which one: ask.
   * `mine`    — the owner's own, or nothing said either way.
   */
  kind: "named" | "unnamed" | "mine";
}

export const MINE: ClientSignal = { forClient: false, name: "", phrase: "", kind: "mine" };

/**
 * Phrases that are about a *software* client and never about a person. Checked
 * first and removed from the text, so "add a client-side cache" and "rotate the
 * client secret" cannot open a folder for a client called "side".
 */
const NOT_A_PERSON =
  /\b(client[-\s]?(side|component|library|id|ids|secret|secrets|token|tokens|credentials?|sdk|app\b|code\b|bundle))|(\b(api|http|https|rest|graphql|websocket|ws|smtp|email|mail|ftp|ssh|db|database|sql|supabase|oauth|thin|web|browser|desktop|native|test|mock|fake)\s+clients?\b)/gi;

/**
 * The owner saying, in so many words, that this one is theirs. Only these
 * cancel a client marker — "my client" contains "my", so a bare possessive
 * can never be the thing that decides it.
 */
const MINE_MARKERS = [
  /\bnot (?:for|a) (?:a )?client\b/i,
  /\bno client\b/i,
  /\bfor (?:me|myself|my ?self|us|our own)\b/i,
  /\bmy own (?:site|website|app|project|business|company|thing|use)\b/i,
  /\b(?:personal|private) (?:site|website|app|project)\b/i,
  /\bfor the hub\b/i,
  /\bfor my portfolio\b/i,
];

/** An explicit relationship word. Any one of these makes it a client project. */
const CLIENT_MARKERS = [
  /\bfor (?:a|an|my|the|our|this|another|one of my|a new|my new)\s+(?:new\s+)?(?:client|customer)s?\b/i,
  /\b(?:client|customer)(?:'s)? (?:project|website|site|app|build|job|work)\b/i,
  /\bthis (?:one )?is (?:for|a) (?:a |an |my |the )?(?:client|customer)\b/i,
  /\b(?:building|make|build|design|redesign|create)(?:ing)? (?:it |this |a site |a website )?for (?:a|my|another|someone else's)\s+(?:client|customer|business|company)\b/i,
  /\bfor (?:another|a different|someone else's|a local|a small)\s+(?:business|company|brand|shop|store|restaurant)\b/i,
  // "…for Dan's Garage, another business" — the apposition after a name is the
  // owner telling you whose it is, as plainly as "for a client" does.
  /,\s*(?:a|an|another|my|our)\s+(?:new\s+|different\s+|local\s+|small\s+)?(?:business|company|brand|client|customer)\b/i,
  /\bfor someone else\b/i,
  /\bfor a (?:friend|family member|colleague)(?:'s)? (?:business|company|shop|store|restaurant|brand)\b/i,
  /\b(?:my|our|a|the) client\b(?!\s*(?:side|component|library|id|secret))/i,
  /\bclient\s*(?:is|=|:)\s*\S/i,
  /\bon behalf of\b/i,
  /\bthey(?:'re| are) paying\b/i,
];

/**
 * Where a name sits next to the relationship word. Ordered: the most explicit
 * shape first, so "for my client Rosa's Bakery" is read as the business and
 * not as the word "Rosa".
 */
const NAME_PATTERNS: RegExp[] = [
  // "for my client, called Rosa's Bakery" · "for a client named Dan Ruiz"
  /\bfor (?:a|an|my|the|our|another|one of my)\s*(?:new\s+)?(?:client|customer)s?\s*(?:,\s*)?(?:called|named|:)\s+([^.,;!?\n]+)/i,
  // "client: Rosa's Bakery" · "client = Rosa's Bakery" · "client is Rosa's Bakery"
  /\b(?:client|customer)\s*(?:is|=|:)\s*([^.,;!?\n]+)/i,
  // "for my client Rosa's Bakery"
  /\bfor (?:a|an|my|the|our|another|one of my)\s*(?:new\s+)?(?:client|customer)s?\s+([A-Z][^.,;!?\n]*)/,
  // "for Rosa's Bakery, a client of mine" · "for Dan Ruiz — my new client"
  /\bfor\s+([A-Z][^.,;!?\n]*?)\s*(?:,|—|-|\()\s*(?:a|an|my|our)\s*(?:new\s+)?(?:client|customer)\b/,
  // "for Rosa's Bakery, another business" · "for Dan's Garage, a local business"
  /\bfor\s+([A-Z][^.,;!?\n]*?)\s*(?:,|—|-|\()\s*(?:a|an|another|my|our)\s*(?:different\s+|local\s+|small\s+)?(?:business|company|brand)\b/,
  // "a client website for Rosa's Bakery"
  /\b(?:client|customer)(?:'s)? (?:project|website|site|app|build|job|work)\s+for\s+([A-Z][^.,;!?\n]*)/,
  // "for another business called Rosa's Bakery"
  /\bfor (?:another|a different|a local|a small|someone else's)\s+(?:business|company|brand|shop|store|restaurant)\s*(?:,\s*)?(?:called|named|:)?\s*([A-Z][^.,;!?\n]*)/,
];

/**
 * Only when the caller has ALREADY said this is for a client: then a bare
 * "for <Name>" is the name, because the question this file guesses at has been
 * answered and all that is left is who. Never used on a plain guess — "build a
 * site for Rosa's Bakery" on its own stays the owner's own.
 */
const NAME_PATTERNS_TOLD: RegExp[] = [
  /\bfor\s+([A-Z][^.,;!?\n]*)/,
  /\b(?:it'?s|this is)\s+(?:for\s+)?([A-Z][^.,;!?\n]*)/,
];

/** Words that are never a client, however they were captured. */
const NOT_A_NAME = new Set([
  "a", "an", "the", "my", "me", "our", "us", "their", "them", "they", "this", "that", "these", "those",
  "new", "another", "someone", "somebody", "else", "client", "clients", "customer", "customers",
  "business", "company", "brand", "him", "her", "it", "mine", "yours", "one", "of",
]);

/** Noise an owner types around a name: "the website for", "a new site for". */
const NAME_LEAD = /^(?:the|a|an|their|his|her|its)\s+/i;
const NAME_TAIL =
  /\s+(?:please|now|today|asap|thanks|thank you|website|web site|site|app|project|build|rebuild|redesign|landing page|page)$/i;

/**
 * Read the owner's words. The only entry point — every door calls this one.
 *
 * `explicit` is for a caller that already knows (the owner typed a client into
 * the build panel, or Claude Code was told outright). A name given explicitly
 * is taken as said, and it makes it a client project on its own: a person
 * naming a client has already answered the question this file guesses at.
 */
export function detectClient(text: unknown, explicit?: { forClient?: boolean; name?: string }): ClientSignal {
  const given = cleanName(explicit?.name ?? "");
  if (given) return { forClient: true, name: given, phrase: "you said who it's for", kind: "named" };

  const raw = typeof text === "string" ? text : "";
  if (explicit?.forClient === false) return MINE;

  // Software "clients" are struck out before anything else reads the sentence.
  const words = raw.replace(NOT_A_PERSON, " ");
  if (!explicit?.forClient) {
    if (!words.trim()) return MINE;
    if (MINE_MARKERS.some((re) => re.test(words))) return MINE;
    const marker = CLIENT_MARKERS.find((re) => re.test(words));
    if (!marker) return MINE;
    const name = nameIn(words);
    return {
      forClient: true,
      name,
      phrase: (words.match(marker)?.[0] ?? "").trim().slice(0, 80),
      kind: name ? "named" : "unnamed",
    };
  }

  // The caller says it is a client project; we only have to find the name.
  const name = nameIn(words, true);
  return { forClient: true, name, phrase: "you said it's for a client", kind: name ? "named" : "unnamed" };
}

/**
 * The client's name in this text, or "".
 *
 * `told` widens it to a bare "for <Name>", and is only ever true when the
 * caller has already established that this is a client project.
 */
export function nameIn(text: string, told = false): string {
  for (const re of told ? [...NAME_PATTERNS, ...NAME_PATTERNS_TOLD] : NAME_PATTERNS) {
    const hit = text.match(re);
    const name = cleanName(hit?.[1] ?? "");
    if (name) return name;
  }
  return "";
}

/**
 * A captured phrase as a client name, or "" when it is not one.
 *
 * Deliberately strict. A bad name makes a folder nobody wants and a second
 * folder for the same client later, and both are worse than asking once.
 */
export function cleanName(raw: unknown): string {
  let s = (typeof raw === "string" ? raw : "").replace(/\s+/g, " ").trim();
  s = s.replace(/^["'“”‘’(]+|["'“”‘’),.;:!?]+$/g, "").trim();
  s = s.replace(NAME_LEAD, "").replace(NAME_TAIL, "").trim();
  // "Rosa's Bakery website redesign" → "Rosa's Bakery", "Harbour Dental with
  // online booking" → "Harbour Dental": stop at the first word that is plainly
  // about the job rather than about the client.
  const stop = s.search(
    /\b(?:website|web site|site|app|project|build|rebuild|redesign|landing|homepage|store|shop|with|that|which|who|featuring|including|plus|and it|so it|using|where)\b/i,
  );
  if (stop > 2) s = s.slice(0, stop).trim().replace(/[,\-—]+$/, "").trim();
  if (!s || s.length > 60) return "";
  const parts = s.split(" ");
  if (parts.length > 5) return "";
  if (parts.every((w) => NOT_A_NAME.has(w.toLowerCase().replace(/[^a-z']/g, "")))) return "";
  // At least one real word, and not a bare pronoun or article.
  if (!/[A-Za-z]{2}/.test(s)) return "";
  if (NOT_A_NAME.has(s.toLowerCase())) return "";
  return s;
}

// --- matching an existing client ------------------------------------------

const LEGAL = /\b(?:llc|l\.l\.c|inc|inc\.|incorporated|ltd|limited|co|corp|corporation|plc|gmbh|pty|the)\b/g;

/** One spelling of a client's name, for comparing two of them. */
export function normalizeClient(name: unknown): string {
  return (typeof name === "string" ? name : "")
    .toLowerCase()
    .replace(/['’]s\b/g, "s")
    .replace(/&/g, " and ")
    .replace(LEGAL, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/**
 * The client this name means, out of the ones that already exist.
 *
 * Returns the EXISTING spelling, never the new one: the owner has a folder
 * called "Rosa's Bakery" and typing "rosas bakery" must land in it rather
 * than open a second one beside it. That is the whole job here.
 */
export function matchClient(name: unknown, existing: readonly string[]): string {
  const want = normalizeClient(name);
  if (!want) return "";
  const seen = new Map<string, string>();
  for (const e of existing) {
    const key = normalizeClient(e);
    if (key && !seen.has(key)) seen.set(key, e);
  }
  const exact = seen.get(want);
  if (exact) return exact;
  // One contains the other, and the shorter one is a real word rather than an
  // initial: "Rosa" matches "Rosa's Bakery", "R" matches nothing.
  let best = "";
  for (const [key, original] of seen) {
    const short = key.length < want.length ? key : want;
    if (short.length < 4) continue;
    if (!(key.includes(want) || want.includes(key))) continue;
    if (!best || original.length < best.length) best = original;
  }
  return best;
}
