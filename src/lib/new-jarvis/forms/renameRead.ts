// ---------------------------------------------------------------------------
// What the owner actually asked for, before any brain is involved.
//
// The bug this exists for, measured live on 2026-12-27: the owner asked the
// Profiles chat to change the name of a profile to another name. Nothing was
// renamed, and he could not tell what had become of the words. Running the
// offline reader against the seed showed two different wrong answers to the
// same request:
//
//   "rename Leo to Leonard"                 → "Here's My Son."  · 0 changes
//   "change the name of Leo to Leonard"     → set_item son-i24 v="Leonard"
//
// The first did nothing at all. The second silently rewrote the *row* called
// "Full name" — turning "Leo Marquez" into "Leonard" — because the generic
// `change <thing> to <value>` branch searched for a ROW and the word "name"
// matched one. The profile itself was never touched. That is exactly "it did
// not do it, idk what it did with the info".
//
// So the reading of a profile-level instruction stops being something each
// brain re-derives. This module is the one reader, pure and tested, and it is
// used three ways:
//
//   1. the offline reader calls it first, so it can rename with no PC and no key;
//   2. the prompt teaches the harness and the cloud model the same distinction,
//      so all three brains answer a rename the same way (ONE harness, as the
//      owner asked);
//   3. whatever a brain proposes, `headline` turns the change set into the one
//      record line the popup reads back — so the owner sees the profile being
//      written to and the exact before/after before anything is saved.
//
// The rule that stops the silent misroute: when a sentence names the PROFILE,
// never edit a row; when it names a NAMED FIELD ("full name", "legal name",
// "nickname"), never rename the profile. When either reading is possible, the
// other one is offered as `instead` rather than guessed at. When the profile
// cannot be pinned down, `pick` carries the real candidates so the owner picks
// instead of rephrasing.
// ---------------------------------------------------------------------------

import { ROOT } from "@/lib/profiles/seed";
import { live, resolveNode, search, whereLabel } from "@/lib/profiles/tree";
import type { Change, Item, ProfileNode, ProfilesData } from "@/lib/profiles/types";

/** One reading of one sentence, ready for the card. */
export interface Understood {
  /** The one record line the popup types back: "RENAME · My Son → Leonard". */
  readback: string;
  /** What Jarvis says in words, above the slip. */
  text: string;
  /** What will be written, if the owner says yes. */
  changes: Change[];
  /** The profile every change in this reading lands on. */
  target?: string;
  /** The other honest reading of the same words, offered as a button. */
  instead?: { label: string; text: string; changes: Change[]; target?: string };
  /** Chips to answer with. */
  chips?: string[];
  /** When the profile could not be pinned down: the real candidates. */
  pick?: { want: string; verb: "rename"; to: string; candidates: string[] };
}

/**
 * Field names that mean a ROW inside a profile, never the profile's own name.
 *
 * "Change his full name to Leonard Marquez" is a row edit; "change his profile
 * name to Leonard" is a rename. Without this list the word "name" matches both
 * and the reader guesses — which is how a surname got deleted.
 */
const NAMED_FIELD = /\b(full|legal|first|given|last|sur|middle|maiden|birth|real|display|user|screen|pet|nick)[\s-]?names?\b|\bnicknames?\b|\bhandles?\b|\busernames?\b/i;

/** Words that say the owner means the card itself. */
const MEANS_PROFILE = /\b(profile|folder|card|page|tab|entry)\b/i;

/** "the name of", "its name", "their name" — the thing being changed is a name. */
const MEANS_NAME = /\bnames?\b/i;

const PRONOUN = /^(it|its|it's|this|that|his|her|their|hers|theirs|my|mine|him|them|the)$/i;

/** Strip the scaffolding off "the name of my son's profile". */
function subjectOf(phrase: string): string {
  return phrase
    .replace(/\bthe\s+name\s+of\b/gi, " ")
    .replace(/\bnames?\b/gi, " ")
    .replace(/\b(profile|folder|card|page|tab|entry)s?\b/gi, " ")
    .replace(/['’]s\b/gi, " ")
    .replace(/\b(the|my|his|her|their|its|this|that|a|an|of|for|on)\b/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Trim the quotes and trailing punctuation a model or a person leaves on a new name. */
function cleanName(raw: string): string {
  return raw
    .trim()
    .replace(/^["'“”‘’]+|["'“”‘’]+$/g, "")
    .replace(/[.!?,;]+$/, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 80);
}

/**
 * Every way the owner says "give this profile a different name".
 *
 * Deliberately broad — the measured failure was a sentence the reader did not
 * recognise at all, so the only safe direction to be wrong in is recognising
 * one too many and showing a slip the owner can reject in one tap.
 */
interface Shape {
  re: RegExp;
  /**
   * True when the shape can mean nothing else. "rename X to Y" is a rename
   * whatever words follow; "call X Y" is not — "call the vendor tomorrow about
   * the film order" is a reminder, so that shape still has to see the word
   * "name" or "profile" before it counts.
   */
  explicit: boolean;
}

const RENAME_SHAPES: Shape[] = [
  // rename X to Y
  { re: /^(?:please\s+)?rename\s+(?<who>.+?)\s+(?:to|as|into)\s+(?<to>.+)$/i, explicit: true },
  // X is now called Y · X should be called Y · X got renamed Y
  { re: /^(?<who>.+?)\s+(?:is|should\s+be|needs?\s+to\s+be|has\s+to\s+be|got|was)\s+(?:now\s+)?(?:called|named|renamed)\s+(?<to>.+)$/i, explicit: true },
  // change|update|set|edit [the] name of X to Y
  { re: /^(?:please\s+)?(?:change|update|set|edit|fix|correct|make)\s+(?:the\s+)?names?\s+of\s+(?<who>.+?)\s+(?:to|into)\s+(?<to>.+)$/i, explicit: true },
  // change X's name to Y · change the X profile name to Y · change his full name to Y
  { re: /^(?:please\s+)?(?:change|update|set|edit|fix|correct|make)\s+(?<who>.+?)\s+names?\s+(?:to|into)\s+(?<to>.+)$/i, explicit: true },
  // call X Y · name it Y
  { re: /^(?:please\s+)?(?:call|name)\s+(?<who>.+?)\s+(?<to>.+)$/i, explicit: false },
];

/** The row that holds a person's written-out name, when the profile has one. */
function nameRow(node: ProfileNode): { item: Item; section: string } | null {
  for (const s of node.sections) {
    for (const i of s.items) if (NAMED_FIELD.test(i.k)) return { item: i, section: s.title };
  }
  return null;
}

function at(data: ProfilesData, id: string): string {
  return id === ROOT ? "Profiles" : whereLabel(data, id, false);
}

/**
 * Read a sentence as "rename this profile", or as the row edit it really is.
 *
 * Returns null when the sentence is not about a name at all, so the caller
 * carries on with search, filing and everything else unchanged.
 */
export function readRename(data: ProfilesData, input: string, here: string = ROOT): Understood | null {
  const text = input.trim().replace(/\s+/g, " ").replace(/[.!]+$/, "");
  if (!text) return null;

  let who = "";
  let to = "";
  let explicit = false;
  for (const shape of RENAME_SHAPES) {
    const m = shape.re.exec(text);
    if (!m?.groups) continue;
    const g = m.groups as { who?: string; to?: string };
    const candidate = cleanName(g.to ?? "");
    // A name is a few words, not a sentence. Anything longer is a note.
    if (!candidate || candidate.split(" ").length > 6) continue;
    who = (g.who ?? "").trim();
    to = candidate;
    explicit = shape.explicit;
    break;
  }
  if (!to) return null;

  // A shape that could mean something else has to see the word "name" or
  // "profile" before it counts as a rename.
  const saysProfile = MEANS_PROFILE.test(text);
  if (!explicit && !saysProfile && !MEANS_NAME.test(text)) return null;

  // Profile or row? Decided on everything said BEFORE the new name, so
  // "change my son's full name to Leonard Marquez" is read as the row even
  // though the shape that matched swallowed the word "name" into `who`.
  const cut = text.toLowerCase().lastIndexOf(to.toLowerCase());
  const head = cut > 0 ? text.slice(0, cut) : text;
  const saysField = NAMED_FIELD.test(head);

  // --- which profile ------------------------------------------------------
  const subject = subjectOf(who);
  const bare = !subject || PRONOUN.test(subject);
  const node = bare ? live(data, here) : resolveNode(data, subject, here);

  if (!node || node.id === ROOT) {
    // Not pinned down. Offer the profiles the words do point at, so the answer
    // is a pick rather than a retype. Never guess — a rename lands on one card.
    const candidates = search(data, subject || who)
      .filter((h) => h.node.id !== ROOT && !h.node.archived)
      .map((h) => h.node.id)
      .filter((id, i, a) => a.indexOf(id) === i)
      .slice(0, 6);
    const want = subject || who || "that profile";
    return {
      readback: `RENAME · ? → ${to}`,
      text: candidates.length
        ? `I can rename a profile to “${to}” — I just need to know which one. Which of these did you mean?`
        : `I couldn't find a profile called “${want}”. Which one did you mean? Open it and say it again, or use the name as it appears on its card.`,
      changes: [],
      pick: { want, verb: "rename", to, candidates },
      chips: candidates.slice(0, 3).map((id) => data.nodes[id]?.name ?? id),
    };
  }

  const renameChange: Change[] = [{ op: "rename_node", node: node.id, name: to }];
  const row = nameRow(node);

  // --- they named a field: edit the row, offer the rename -----------------
  if (saysField && row) {
    const which = row.item.k.toLowerCase();
    return {
      readback: `SET · ${row.item.k} · ${row.item.v} → ${to}`,
      text: `I'll change ${node.name}'s ${which} to ${to}. The profile stays called “${node.name}”.`,
      changes: [{ op: "set_item", item: row.item.id, v: to }],
      target: node.id,
      instead: { label: `Rename the profile instead`, text: `I'll rename the profile ${node.name} to ${to}.`, changes: renameChange, target: node.id },
      chips: ["Rename the profile too", "That's right"],
    };
  }
  if (saysField && !row) {
    return {
      readback: `RENAME · ${node.name} → ${to}`,
      text: `${node.name} has no written-out name row yet, so I'll rename the profile itself to ${to}. Say the word and I'll add a Full name row instead.`,
      changes: renameChange,
      target: node.id,
      instead: {
        label: "Add a Full name row instead",
        text: `I'll add a Full name of ${to} to ${node.name} and leave the profile called “${node.name}”.`,
        changes: [{ op: "add_item", node: node.id, section: node.sections[0]?.title ?? "Personal information", k: "Full name", v: to }],
        target: node.id,
      },
      chips: ["Add the row instead", "That's right"],
    };
  }

  // --- the profile itself -------------------------------------------------
  return {
    readback: `RENAME · ${node.name} → ${to}`,
    text: `I'll rename the profile ${node.name} to ${to}, in ${at(data, node.id)}. Everything inside it stays exactly where it is.`,
    changes: renameChange,
    target: node.id,
    instead: row
      ? {
          label: `Change ${row.item.k.toLowerCase()} instead`,
          text: `I'll change ${node.name}'s ${row.item.k.toLowerCase()} to ${to} and leave the profile called “${node.name}”.`,
          changes: [{ op: "set_item", item: row.item.id, v: to }],
          target: node.id,
        }
      : undefined,
    chips: row ? [`No — the ${row.item.k.toLowerCase()}`, "That's right"] : ["That's right", "Somewhere else"],
  };
}

/**
 * The one record line the popup reads back, for ANY change set — including one
 * a cloud model or the PC harness proposed.
 *
 * The owner's words: "it should show the profile it is being saved to and the
 * information being saved to it". A list of rows does not say that in one
 * glance; this does, and it is derived from the changes themselves so a brain
 * cannot claim one thing and write another.
 */
export function headline(data: ProfilesData, changes: Change[]): string {
  if (!changes.length) return "";
  const names: Record<string, string> = {};
  for (const c of changes) if (c.op === "add_node" && c.ref) names[c.ref] = c.name;
  const nameOf = (id: string) => names[id] ?? data.nodes[id]?.name ?? id;
  const c = changes[0];
  const more = changes.length > 1 ? ` · +${changes.length - 1} more` : "";
  switch (c.op) {
    case "rename_node":
      return `RENAME · ${nameOf(c.node)} → ${c.name ?? "(same name)"}${more}`;
    case "add_node":
      return `NEW PROFILE · ${c.name} in ${nameOf(c.parent)}${more}`;
    case "move_node":
      return `MOVE · ${nameOf(c.node)} → ${nameOf(c.parent)}${more}`;
    case "archive_node":
      return `ARCHIVE · ${nameOf(c.node)}${more}`;
    case "link_node":
      return `LINK · ${nameOf(c.node)} also in ${nameOf(c.into)}${more}`;
    case "set_item": {
      const f = findRow(data, c.item);
      return `SET · ${f ? f.item.k : "row"} · ${f?.item.secret ? "••••" : (f?.item.v ?? "")} → ${f?.item.secret ? "••••" : c.v}${more}`;
    }
    case "remove_item": {
      const f = findRow(data, c.item);
      return `REMOVE · ${f ? `${f.item.k} from ${f.node.name}` : "a row"}${more}`;
    }
    case "add_item":
      return `ADD · ${c.k} · ${c.secret ? "••••" : c.v} to ${nameOf(c.node)}${more}`;
    case "add_media":
      return `PHOTOS · ${c.media.length} to ${nameOf(c.node)}${more}`;
    case "remember":
      return `REMEMBER · ${c.k}: ${c.v}${more}`;
    default:
      return `${changes.length} ${changes.length === 1 ? "change" : "changes"}`;
  }
}

function findRow(data: ProfilesData, id: string): { node: ProfileNode; item: Item } | null {
  for (const node of Object.values(data.nodes)) {
    for (const s of node.sections) {
      const item = s.items.find((i) => i.id === id);
      if (item) return { node, item };
    }
  }
  return null;
}

/**
 * The profile a change set lands on, without applying it.
 *
 * `applyChanges` already reports a focus, but the card needs the target BEFORE
 * anything is applied — that is the whole point of showing it first.
 */
export function targetOf(data: ProfilesData, changes: Change[]): string | undefined {
  for (const c of changes) {
    switch (c.op) {
      case "rename_node":
      case "archive_node":
      case "move_node":
        if (data.nodes[c.node]) return c.node;
        break;
      case "add_node":
        return c.parent;
      case "add_item":
      case "add_media":
        if (data.nodes[c.node]) return c.node;
        break;
      case "remember":
        if (data.nodes[c.about]) return c.about;
        break;
      case "set_item":
      case "remove_item": {
        const f = findRow(data, c.item);
        if (f) return f.node.id;
        break;
      }
      default:
        break;
    }
  }
  return undefined;
}

/** What the prompt tells every brain, so all three read a rename the same way. */
export function renamePromptBlock(): string {
  return [
    "THE PROFILE'S NAME IS NOT A ROW INSIDE IT",
    '- "rename X to Y", "change the name of X to Y", "X is now called Y", "call X Y" all mean the PROFILE: use rename_node. Never set_item.',
    '- Only a NAMED FIELD — full name, legal name, first/last name, nickname, username, handle — means a row: use set_item on that row and say the profile keeps its name.',
    "- If both readings are honest, propose the one they said and offer the other in ONE chip. Never silently pick.",
    "- If you cannot tell WHICH profile, propose nothing, name the 2-3 real candidates from the outline, and ask. A rename lands on one card.",
    "- Open your reply with one line that repeats the change back in their own terms, then say which profile it writes to.",
  ].join("\n");
}

/**
 * The same read-back, split so the card can strike the old value through and
 * weight the new one. `headline` stays the plain string: the voice reads it,
 * and the tests hold it to the exact wording.
 */
export interface HeadlineParts {
  /** RENAME, SET, ADD... */
  op: string;
  /** What it says between the verb and the values, e.g. the row's label. */
  of?: string;
  /** The value being replaced, struck through. */
  was?: string;
  /** The value being written. */
  now?: string;
  /** "+2 more". */
  more?: string;
}

export function headlineParts(data: ProfilesData, changes: Change[]): HeadlineParts | null {
  return splitHeadline(headline(data, changes));
}

/**
 * The same split, from a line that was written earlier.
 *
 * A saved slip must keep the words it was signed with. Re-deriving them from
 * the data afterwards reads "RENAME \u00b7 Leonard \u2192 Leonard", because by then the
 * rename has happened \u2014 measured live on 2026-12-27, right after the first
 * real save.
 */
export function splitHeadline(line: string): HeadlineParts | null {
  if (!line) return null;
  const [body, more] = line.split(/ \u00b7 (\+\d+ more)$/);
  const bits = (body ?? line).split(" \u00b7 ");
  const op = bits.shift() ?? "";
  const rest = bits.join(" \u00b7 ");
  const arrow = rest.split(" \u2192 ");
  if (arrow.length === 2) {
    // "Full name \u00b7 Leo Marquez" \u2192 "Leonard Marquez"
    const left = arrow[0].split(" \u00b7 ");
    const was = left.pop() ?? "";
    return { op, of: left.join(" \u00b7 ") || undefined, was, now: arrow[1], more };
  }
  return { op, of: rest || undefined, more };
}
