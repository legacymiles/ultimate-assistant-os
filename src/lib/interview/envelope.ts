// ---------------------------------------------------------------------------
// One reply, two ways a model can mangle it.
//
// The interview asks for a JSON envelope: { say, topic, chips, facts,
// satisfied }. Models mostly oblige. The failure this module exists for was
// measured on production, not imagined:
//
//   {"say":"Nice to meet you, Josh. Nights are a tough schedule. What do you
//    drive?\",\"topic\":\"vehicle\",\"chips\":[],\"facts\":[ ...three real
//    facts... ],\"satisfied\":false"}
//
// The model wrote the whole envelope but escaped every quote after the first
// field, so the object parses PERFECTLY - as a single `say` string with the
// rest of the envelope inside it, and no `facts` key at all. Nothing throws.
// `parsed.facts` is undefined, which reads as "this answer contained no
// facts", and three things the owner had just said - his job, his cat's age,
// where the cat came from - were dropped in silence.
//
// Trimming the tail off the visible text (`cleanSay`) makes the bubble read
// correctly and makes the loss invisible, which is worse: the owner asked a
// question, answered it, and watched nothing happen, with no sign of why.
//
// So: recover the tail instead of cutting it. The words are the words, and
// the facts are the facts the owner actually said.
//
// Pure: no React, no storage, no model, no `server-only` import.
// ---------------------------------------------------------------------------

/** Where prose stops being prose and starts being the next field's key. */
const TAIL = /"?\s*,\s*"(?:topic|facts|chips|satisfied)"\s*:/;

export interface Envelope {
  say: string;
  topic?: string;
  chips?: string[];
  facts?: unknown;
  satisfied?: boolean;
  /** True when the envelope had to be rebuilt out of its own `say` string. */
  recovered?: boolean;
}

/** The words alone, with any escaped envelope tail cut off the end. */
export function cleanSay(say: string): string {
  const t = String(say ?? "");
  const m = t.match(TAIL);
  const cut = m ? t.slice(0, m.index) : t;
  return cut.replace(/["{\s]+$/, "").trim();
}

/**
 * Rebuild the envelope a model escaped into its own `say` field.
 *
 * `say` holds `TEXT","topic":"vehicle",...,"satisfied":false`. The quote that
 * closed `say` is the first character of the match, so everything from the
 * comma onward is the rest of the object, intact - it only ever needed its
 * braces back.
 *
 * Returns null when there is no tail, or when the tail is itself truncated
 * (a model that ran out of tokens mid-object). A failed recovery must leave
 * the caller exactly where it was, never worse.
 */
export function recoverTail(say: string): Record<string, unknown> | null {
  const t = String(say ?? "");
  const m = t.match(TAIL);
  if (!m || m.index === undefined) return null;

  const words = cleanSay(t);
  // Step past the quote that closed `say`, landing on the comma.
  const rest = t.slice(m.index + (m[0].startsWith('"') ? 1 : 0));
  try {
    const rebuilt = JSON.parse(`{"say":${JSON.stringify(words)}${rest}}`) as Record<string, unknown>;
    return rebuilt;
  } catch {
    return null;
  }
}

/**
 * Read one model reply, however it arrived: a bare object, a ```json fence,
 * plain words, or an envelope escaped into its own `say`.
 */
export function parseEnvelope(content: string): Envelope {
  const t = String(content ?? "").trim();
  if (!t) return { say: "" };

  const fenced = t.match(/```(?:json)?\s*([\s\S]*?)```/);
  const body = (fenced ? fenced[1] : t).trim();

  if (body.startsWith("{")) {
    try {
      const parsed = JSON.parse(body) as Record<string, unknown>;
      const rawSay = typeof parsed.say === "string" ? parsed.say : "";
      const recovered = parsed.facts === undefined ? recoverTail(rawSay) : null;
      const src = recovered ?? parsed;

      const chips = Array.isArray(src.chips)
        ? src.chips.filter((c): c is string => typeof c === "string" && c.trim().length > 0).slice(0, 6)
        : undefined;

      return {
        say: cleanSay(typeof src.say === "string" ? src.say : ""),
        ...(typeof src.topic === "string" && src.topic ? { topic: src.topic } : {}),
        ...(chips && chips.length ? { chips } : {}),
        ...(src.facts !== undefined ? { facts: src.facts } : {}),
        ...(typeof src.satisfied === "boolean" ? { satisfied: src.satisfied } : {}),
        ...(recovered ? { recovered: true } : {}),
      };
    } catch {
      // Not JSON after all. Treat it as words.
    }
  }
  return { say: cleanSay(t) };
}
