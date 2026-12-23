// ---------------------------------------------------------------------------
// Keys become answers. This file runs in the owner's own tab and nowhere else.
//
// Matching produced keys. Resolving turns a key into a value by reading the
// Life Record and the Profile tree out of local storage — so the values exist
// only in the tab the owner is looking at, which is the same rule
// `record_fill` already established and the reason this is a separate file
// from `match.ts`. If you ever find yourself importing this on the server,
// something has gone wrong upstream.
//
// What it decides, besides the value:
//
//   STATUS      the six the owner asked for. `status.ts` holds the table; the
//               inputs are gathered here because this is where the evidence is.
//   CONFLICT    the Record and the Profile disagreeing is not an error to
//               resolve quietly — it is the most useful thing the panel can
//               tell you, so both are kept and neither is written over.
//   SENSITIVE   an SSN that IS on file still never becomes a value here. It
//               becomes `{{ssn}}`, and the tab substitutes it at fill time if
//               the owner says so. A proposal is what the panel renders, and a
//               screenshot of the panel should not be a leak.
//   FIT         a dropdown's answer has to be one of the page's own options. A
//               value that does not fit one is shown and NOT filled, because
//               typing "Married" into a box that only accepts "MARRIED_FILING"
//               fails silently and looks like success.
// ---------------------------------------------------------------------------

import {
  FIELD_BY_KEY,
  SOURCE_LABEL,
  groupById,
  groupField,
  isSensitive,
  labelForKey,
  parseKey,
  type LifeRecord,
} from "@/lib/jarvis/record/types";
import { keyIsSensitive } from "./keys";
import { isSecret } from "@/lib/profile/redact";
import { pathOf } from "@/lib/profile/model";
import type { Node } from "@/lib/profile/types";
import type { ProfilesData } from "@/lib/profiles/types";
import { normalise } from "./synonyms";
import type { Match } from "./match";
import { inScope } from "./scope";
import type { AnswerStatus, FormControl, Origin, Proposal } from "./types";

/** A value found somewhere, with where it was found. */
interface Found {
  value: string;
  origin: Origin;
  /** Owner-grounded: they typed it or it was read off their document. */
  grounded: boolean;
}

// --- the Life Record -------------------------------------------------------

/**
 * A key's value out of the Record, for either key shape.
 *
 * `jobs.employer` with no entry means the most recent job, which is entry 1 —
 * the order the Record stores them in. A form asking for a third employer when
 * two are on file gets nothing rather than the second one again.
 */
export function fromRecord(record: LifeRecord | null | undefined, key: string, entry?: number): Found | null {
  if (!record) return null;
  const parsed = parseKey(key);
  if (!parsed) return null;

  if (!parsed.groupId) {
    const fv = record.fields?.[parsed.field];
    const value = fv?.value?.trim();
    if (!value) return null;
    return {
      value,
      grounded: fv.source !== "jarvis",
      origin: {
        kind: "record",
        key,
        label: labelForKey(key) ?? key,
        source: fv.source,
        updatedAt: fv.updatedAt,
        ...(fv.origin ? { document: fv.origin } : {}),
      },
    };
  }

  const entries = record.groups?.[parsed.groupId] ?? [];
  const which = parsed.index ?? entry ?? 1;
  const row = entries[which - 1];
  const value = row?.values?.[parsed.field]?.trim();
  if (!value) return null;
  const qualified = `${parsed.groupId}.${which}.${parsed.field}`;
  return {
    value,
    grounded: row.source !== "jarvis",
    origin: {
      kind: "record",
      key: qualified,
      label: labelForKey(qualified) ?? key,
      source: row.source,
      updatedAt: row.updatedAt,
      ...(row.origin ? { document: row.origin } : {}),
    },
  };
}

// --- the Profile tree ------------------------------------------------------

/**
 * The same fact as the Profile knows it, found by label.
 *
 * Deliberately conservative: an exact normalised label match, or a label that
 * contains the whole of the one we are looking for. Fuzzy matching here would
 * pull "Spouse's email" into an Email box, and the Profile tree is full of
 * other people's folders.
 */
export function fromProfile(nodes: Node[] | null | undefined, key: string): Found[] {
  if (!nodes?.length) return [];
  const want = normalise(labelForKey(key) ?? key);
  const bare = normalise((FIELD_BY_KEY.get(key)?.field.label) ?? key.split(".").pop() ?? "");
  if (!want && !bare) return [];

  const out: Found[] = [];
  for (const node of nodes) {
    for (const f of node.fields) {
      if (isSecret(f.label, f.kind)) continue;
      const value = f.value?.trim();
      if (!value) continue;
      const label = normalise(f.label);
      const hit = label === want || (bare && label === bare);
      if (!hit) continue;
      out.push({
        value,
        grounded: f.source !== "ai" || f.confirmed,
        origin: {
          kind: "profile",
          nodeId: node.id,
          fieldId: f.id,
          path: pathOf(nodes, node.id),
          label: f.label,
          source: f.source,
          confirmed: f.confirmed,
          updatedAt: f.updatedAt,
        },
      });
    }
  }
  return out;
}

/**
 * A Profile field found by the box's OWN label, with no Record key involved.
 *
 * This pass exists because the Life Record is a fixed catalogue of the things
 * applications ask a person, and the Profile tree is unbounded — it holds the
 * business's legal name, its EIN, the equipment's serial numbers, the client's
 * account references. A business registration form asks for all of those and
 * the catalogue has a field for none of them, so without this pass the whole
 * Business Profile was unreachable and every box on such a form came back
 * "not known" while the answer sat two taps away in Profile.
 *
 * Conservative on purpose: an EXACT normalised label match, and nothing
 * fuzzier. The tree contains other people's folders, so a loose match here
 * would quietly put a child's school in a box asking for the owner's. The
 * control's own name is tried as well as its label, since `normalise` splits
 * camelCase and `legalBusinessName` reads as "legal business name".
 */
export function profileByLabel(control: FormControl, nodes: Node[] | null | undefined): Found[] {
  if (!nodes?.length) return [];
  const wanted = new Set([normalise(control.label), normalise(control.key)].filter(Boolean));
  if (!wanted.size) return [];

  const out: Found[] = [];
  for (const node of nodes) {
    for (const f of node.fields) {
      if (isSecret(f.label, f.kind)) continue;
      const value = f.value?.trim();
      if (!value) continue;
      if (!wanted.has(normalise(f.label))) continue;
      out.push({
        value,
        grounded: f.source !== "ai" || f.confirmed,
        origin: {
          kind: "profile",
          nodeId: node.id,
          fieldId: f.id,
          path: pathOf(nodes, node.id),
          label: f.label,
          source: f.source,
          confirmed: f.confirmed,
          updatedAt: f.updatedAt,
        },
      });
    }
  }
  // The owner's own confirmed facts first, so a conflict shows the stronger one.
  return out.sort((a, b) => Number(b.grounded) - Number(a.grounded));
}

// --- the Profiles board ----------------------------------------------------

/**
 * A row on somebody's — or some business's — profile, found by the box's own
 * label.
 *
 * The board is a SEPARATE store from the Profile tree, and it is where the
 * business details live: `capture` files anything belonging to a named person
 * or business here, so a company's trading name, registered address and own
 * phone number are on the board and nowhere else. Before this pass, a
 * business registration form could reach the owner's personal record and none
 * of the company's.
 *
 * Two safety rules, both learned from the tree pass above:
 *
 *   EXACT normalised label match, nothing fuzzier. The board holds other
 *   people's folders — a child's school, a client's account — and a loose
 *   match is how one of those lands in a box asking about the owner.
 *
 *   `secret` and `noAi` rows never leave. `noAi` in particular is the board's
 *   own marker for "never put this in any prompt", set on imported passwords
 *   and on anything the Life record called sensitive; a form filler is
 *   exactly the kind of thing it was set to stop.
 */
export function fromProfilesBoard(control: FormControl, board: ProfilesData | null | undefined): Found[] {
  const nodes = board?.nodes;
  if (!nodes) return [];
  const wanted = new Set([normalise(control.label), normalise(control.key)].filter(Boolean));
  if (!wanted.size) return [];

  const out: Found[] = [];
  for (const node of Object.values(nodes)) {
    // An archived or hidden profile is one the owner put away. Hidden in
    // particular means "Jarvis never searches or edits it".
    if (node.archived || node.hidden) continue;

    for (const section of node.sections) {
      for (const item of section.items) {
        if (item.secret || item.noAi) continue;
        const value = item.v?.trim();
        if (!value) continue;
        if (!wanted.has(normalise(item.k))) continue;

        out.push({
          // The owner typed everything on the board by hand or ticked it on a
          // capture card, so a row here is grounded by construction.
          value,
          grounded: true,
          origin: {
            kind: "profiles",
            nodeId: node.id,
            itemId: item.id,
            path: `${node.name} › ${section.title}`,
            label: item.k,
            profileName: node.name,
            profileKind: node.kind === "person" ? "person" : "business",
          },
        });
      }
    }
  }
  return out;
}

// --- fitting an answer to the control --------------------------------------

/**
 * Does `container` hold `contained` as a whole word or run of words?
 *
 * Padding both sides with spaces is the whole trick, and it is what makes
 * containment safe to use at all: " november " does not contain " no ",
 * while " married civil union " does contain " married ". A length threshold
 * was tried first and is not good enough — it gets "Ohio" vs "OH" right by
 * accident and "No" vs "November" wrong, because the risk is not how short
 * the string is, it is whether it lands on a word boundary.
 */
function holdsWords(container: string, contained: string): boolean {
  if (!container || !contained) return false;
  return ` ${container} `.includes(` ${contained} `);
}

/**
 * The page's own option that this value means, or null when none of them does.
 *
 * Narrowing, in order: identical; identical once normalised (which is how
 * "MARRIED_FILING" is found for "Married"); the option holding the value as
 * whole words; the value holding the option as whole words; and finally the
 * value's first word as a whole-word prefix.
 *
 * Null is a real answer and the common safe one. "Ohio" does not find "OH",
 * because expanding an abbreviation is guessing, and the panel showing the
 * value unfilled with one click to accept is better than a state picked from
 * a resemblance.
 */
export function fitOption(value: string, options: string[]): string | null {
  const v = normalise(value);
  if (!v) return null;

  const exact = options.find((o) => o === value);
  if (exact) return exact;

  const norm = options.find((o) => normalise(o) === v);
  if (norm) return norm;

  const inOption = options.find((o) => holdsWords(normalise(o), v));
  if (inOption) return inOption;

  const inValue = options.find((o) => holdsWords(v, normalise(o)));
  if (inValue) return inValue;

  const first = v.split(" ")[0];
  const starts = options.find((o) => {
    const n = normalise(o);
    return n === first || n.startsWith(`${first} `);
  });
  return starts ?? null;
}

/** A yes/no answer against a yes/no control. */
const YES = /^(yes|y|true|1)$/;
const NO = /^(no|n|false|0|none)$/;

export function fitCheckbox(value: string): boolean | null {
  const v = normalise(value);
  if (YES.test(v)) return true;
  if (NO.test(v)) return false;
  return null;
}

/**
 * The shape the control wants.
 *
 * A `date` input accepts only `YYYY-MM-DD` and silently rejects anything else,
 * which is a fill that reports success and leaves the box empty. A date typed
 * into a plain text box on a US form wants `MM/DD/YYYY`. Money loses its
 * currency symbol in a `number` box for the same reason.
 */
export function formatFor(control: FormControl, value: string): string {
  const iso = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (control.kind === "date") return iso ? value : value;
  if (iso && (control.kind === "text" || control.kind === "other")) {
    return `${iso[2]}/${iso[3]}/${iso[1]}`;
  }
  if (control.kind === "number") return value.replace(/[^0-9.\-]/g, "");
  if (control.kind === "tel") return value;
  return value;
}

// --- the decision ----------------------------------------------------------

export interface ResolveInput {
  control: FormControl;
  match: Match;
  record: LifeRecord | null;
  nodes: Node[] | null;
  /**
   * The Profiles board — people and businesses. Separate from `nodes`, and
   * the only place a business's own details live.
   */
  board?: ProfilesData | null;
  /** Values the owner pinned to this site before, by control key. */
  pinned?: Record<string, { value: string; label: string; updatedAt: string }>;
  /**
   * The profile ids this fill is scoped to, from the card the owner confirmed
   * before pressing fill (see `scope.ts`). Empty means no scope was chosen and
   * the whole board may answer.
   *
   * It is applied to board rows only, and by DROPPING them rather than ranking
   * them down: the wrong business's trading name in an amber row is still the
   * wrong answer sitting in the box, and one mis-scoped row teaches the owner
   * to stop reading the rows at all.
   */
  reach?: string[];
}

/** What `resolve` needs to know about status, kept with the status table. */
export interface Evidence {
  grounded: boolean;
  confidence: number;
  conflict: boolean;
  fits: boolean;
}

/**
 * The two things that can be uncertain are kept apart here, because conflating
 * them is a bug that reads as a feature.
 *
 *   `grounded`    is the VALUE trustworthy — did the owner type it, or was it
 *                 read off their document, or did Jarvis draft it?
 *   `confidence`  is the MATCH trustworthy — is this really the field this box
 *                 is asking for?
 *
 * A value Jarvis wrote itself needs confirming however certain the mapping is,
 * so `grounded` is checked before the score. Getting that the other way round
 * put an unconfirmed AI draft into a form as a "high-confidence match", which
 * is precisely the thing the owner's rule 5 forbids — not an invention at fill
 * time, but an invention from earlier, laundered by a confident mapping.
 */
function statusFrom(e: Evidence): AnswerStatus {
  if (e.conflict) return "conflict";
  if (!e.fits) return "confirm";
  if (!e.grounded) return "confirm";
  if (e.confidence >= 0.9) return "confirmed";
  if (e.confidence >= 0.7) return "likely";
  return "confirm";
}

/**
 * One row of the panel.
 *
 * Never throws and never returns null: every control the owner can see gets a
 * row, because a control that silently produced no row is a question nobody
 * knows was asked.
 */
export function resolve(input: ResolveInput): Proposal {
  const { control, match, record, nodes, board, pinned, reach } = input;
  const base = {
    ref: control.ref,
    controlKey: control.key,
    question: control.label || control.key,
    kind: control.kind,
    confidence: match.confidence,
    reused: match.how === "remembered" ? true : undefined,
    ...(match.key && !keyIsSensitive(match.key) ? { recordKey: match.key } : {}),
  };

  // A password, card or code box. Never filled, and said so plainly.
  if (match.how === "blocked") {
    return { ...base, status: "sensitive", origin: null, confidence: 1, why: match.why };
  }

  // Nothing in the catalogue placed it — but the Profile tree is not the
  // catalogue, and this is where a business's EIN or a client's account
  // reference is found.
  if (!match.key) {
    const direct = profileByLabel(control, nodes);
    if (direct.length) {
      return finish(base, control, direct, 0.9, `"${control.label || control.key}" matches a fact in your Profile.`);
    }
    // Then the board. This is where a business's trading name, registered
    // address and own phone number are, and the catalogue has no key for any
    // of them — so without this pass a business form came back "not known"
    // for every box while the answer sat one tap away in Profiles.
    const onBoard = fromProfilesBoard(control, board).filter((f) => inScope(f.origin, reach ?? []));
    if (onBoard.length) {
      const who = onBoard[0].origin.kind === "profiles" ? onBoard[0].origin.profileName : "a profile";
      return finish(base, control, onBoard, 0.85, `"${control.label || control.key}" matches a detail on ${who}'s profile.`);
    }
    return {
      ...base,
      status: "unknown",
      origin: null,
      why: match.why,
      missing: {
        what: control.label || control.key,
        wouldSaveTo: "a fact in your Profile, once you tell Jarvis the answer",
      },
    };
  }

  // On file, and never typed by Jarvis. The owner fills it or substitutes it.
  if (keyIsSensitive(match.key)) {
    const parsed = parseKey(match.key);
    const have = parsed ? Boolean(fromRecord(record, match.key, match.entry)) : false;
    return {
      ...base,
      status: "sensitive",
      token: `{{${match.key}}}`,
      origin: null,
      why: have
        ? `This is your ${labelForKey(match.key) ?? match.key}. It is on file but Jarvis never types it — fill it in yourself.`
        : `This asks for your ${labelForKey(match.key) ?? match.key}, which Jarvis never handles.`,
    };
  }

  // Composite: a single box wanting the whole name.
  if (match.compositeOf?.length) {
    const parts = match.compositeOf.map((k) => fromRecord(record, k));
    if (parts.every(Boolean)) {
      const found = parts as Found[];
      const value = found.map((p) => p.value).join(" ");
      return {
        ...base,
        status: statusFrom({ grounded: found.every((p) => p.grounded), confidence: match.confidence, conflict: false, fits: true }),
        value: formatFor(control, value),
        origin: found[0].origin,
        builtFrom: found.slice(1).map((p) => p.origin),
        why: `${match.why} Joined from your ${found.map((p) => p.origin.kind === "record" ? p.origin.label : "saved detail").join(" and ")}.`,
      };
    }
  }

  const label = labelForKey(match.key) ?? match.key;
  const candidates: Found[] = [];

  const rec = fromRecord(record, match.key, match.entry);
  if (rec) candidates.push(rec);
  candidates.push(...fromProfile(nodes, match.key));

  const pin = pinned?.[control.key];
  if (pin) {
    candidates.unshift({
      value: pin.value,
      grounded: true,
      origin: { kind: "prior", site: pin.label, label: pin.label, updatedAt: pin.updatedAt },
    });
  }

  if (!candidates.length) {
    // The catalogue named the field but it is empty. The Profile may still
    // hold the same fact under its own label.
    const direct = profileByLabel(control, nodes);
    if (direct.length) {
      return finish(base, control, direct, match.confidence, `"${control.label || control.key}" matches a fact in your Profile.`);
    }
    // And then the board, for the same reason it is consulted when the
    // catalogue places nothing. Leaving it out here was a real hole: a box
    // the catalogue DID name - "Full name", "Email address", "Home address" -
    // came back "nothing on file" while the answer sat on the profile card
    // the owner had just picked, because a named key never reached this pass.
    const onBoard = fromProfilesBoard(control, board).filter((f) => inScope(f.origin, reach ?? []));
    if (onBoard.length) {
      const who = onBoard[0].origin.kind === "profiles" ? onBoard[0].origin.profileName : "a profile";
      return finish(base, control, onBoard, 0.85, `"${control.label || control.key}" matches a detail on ${who}'s profile.`);
    }
    return {
      ...base,
      status: "unknown",
      origin: null,
      why: `This wants your ${label}, and there is nothing in that field yet.`,
      missing: { what: label, wouldSaveTo: label },
    };
  }

  return finish(base, control, candidates, match.confidence, match.why, label);
}

/** Pick between candidates, fit the answer to the box, and say where it came from. */
function finish(
  base: Omit<Proposal, "status" | "origin" | "why">,
  control: FormControl,
  candidates: Found[],
  confidence: number,
  why: string,
  label = control.label || control.key,
): Proposal {
  // Values that genuinely differ, not two spellings of the same thing.
  const distinct = [...new Map(candidates.map((c) => [normalise(c.value), c])).values()];
  const chosen = distinct.find((c) => c.grounded) ?? distinct[0];
  const conflict = distinct.length > 1;

  let value = formatFor(control, chosen.value);
  let fits = true;
  let fitNote = "";

  if (control.options?.length) {
    const option = fitOption(chosen.value, control.options);
    if (option) value = option;
    else {
      fits = false;
      fitNote = ` None of this box's choices matches your saved "${chosen.value}", so Jarvis left it for you.`;
    }
  } else if (control.kind === "checkbox") {
    const tick = fitCheckbox(chosen.value);
    if (tick === null) {
      fits = false;
      fitNote = ` "${chosen.value}" is not a yes or a no, so Jarvis left this box alone.`;
    } else value = tick ? "Yes" : "No";
  } else if (control.maxLength && value.length > control.maxLength) {
    fits = false;
    fitNote = ` Your ${label} is longer than this box allows (${control.maxLength} characters), and Jarvis will not shorten it for you.`;
  }

  return {
    ...base,
    confidence,
    status: statusFrom({ grounded: chosen.grounded, confidence, conflict, fits }),
    value,
    origin: chosen.origin,
    others: conflict
      ? distinct.filter((c) => c !== chosen).map((c) => ({ value: c.value, origin: c.origin }))
      : undefined,
    why: `${why} ${sourceLine(chosen)}${fitNote}`.trim(),
  };
}

/**
 * How sure Jarvis is about one answer, in words.
 *
 * The number was always computed and never shown, so the only way to tell a
 * near-certain answer from a coin-flip was to open "Why this answer" and read
 * a paragraph. That is exactly the hidden-feature problem: the thing you need
 * in order to decide whether to approve was behind a click.
 *
 * Words first, number second. "0.72" tells somebody nothing; "fairly sure"
 * tells them whether to read it before approving. The bands line up with
 * `statusFrom` above on purpose — a row marked "confirmed" must never carry a
 * badge saying Jarvis is guessing.
 */
export function sureness(confidence: number, grounded = true): { label: string; pct: number; why: string } {
  // A NaN confidence would render as "NaN" in the badge and as a bar of width
  // "NaN%", which is a broken-looking row rather than an honest one.
  const n = Number.isFinite(confidence) ? confidence : 0;
  const pct = Math.round(Math.max(0, Math.min(1, n)) * 100);
  if (!grounded) return { label: "Needs a look", pct, why: "This came from something not confirmed yet, so check it before you approve." };
  if (confidence >= 0.9) return { label: "Certain", pct, why: "An exact match to something you confirmed yourself." };
  if (confidence >= 0.7) return { label: "Fairly sure", pct, why: "A close match to something you confirmed. Worth a glance." };
  if (confidence >= 0.5) return { label: "A guess", pct, why: "The box and your record only roughly agree. Read it before approving." };
  return { label: "Barely a guess", pct, why: "Jarvis found something but does not think it belongs here. Check it." };
}

/** Where it came from, as one readable clause. */
export function sourceLine(found: Found): string {
  const o = found.origin;
  if (o.kind === "record") {
    const doc = o.document ? ` from ${o.document}` : "";
    return `${SOURCE_LABEL[o.source]}${doc}, ${when(o.updatedAt)}.`;
  }
  if (o.kind === "profile") {
    const state = o.confirmed ? "confirmed by you" : "drafted by Jarvis and not confirmed yet";
    return `From ${o.path} — ${state}, ${when(o.updatedAt)}.`;
  }
  if (o.kind === "profiles") {
    const what = o.profileKind === "business" ? "business profile" : "profile";
    return `From ${o.profileName}'s ${what} — ${o.path}.`;
  }
  if (o.kind === "prior") return `You pinned this answer to ${o.site}, ${when(o.updatedAt)}.`;
  return "You typed it just now.";
}

/** "on 3 Nov", or nothing when the date is missing or unreadable. */
export function when(iso: string): string {
  if (!iso) return "date unknown";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "date unknown";
  return `on ${d.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })}`;
}

/**
 * The value a fill step needs, read at the moment of filling.
 *
 * Read late on purpose: a proposal may have been sitting in the panel while
 * the owner edited their Record in another tab, and the value that goes into
 * the form should be the one on file now, not the one that was on file when
 * the form was scanned.
 */
export function valueForStep(
  step: { kind: string; key?: string; nodeId?: string; fieldId?: string; value?: string },
  record: LifeRecord | null,
  nodes: Node[] | null,
): string | null {
  if (step.kind === "record" && step.key) {
    if (keyIsSensitive(step.key)) return null;
    return fromRecord(record, step.key)?.value ?? null;
  }
  if (step.kind === "profile" && step.nodeId && step.fieldId) {
    const node = nodes?.find((n) => n.id === step.nodeId);
    const field = node?.fields.find((f) => f.id === step.fieldId);
    if (!field || isSecret(field.label, field.kind)) return null;
    return field.value?.trim() || null;
  }
  return step.value ?? null;
}

/** Every filled, non-sensitive key, for the matcher's offer list. */
export function filledKeys(record: LifeRecord | null | undefined): Set<string> {
  const out = new Set<string>();
  if (!record) return out;
  for (const [key, fv] of Object.entries(record.fields ?? {})) {
    if (!keyIsSensitive(key) && fv?.value?.trim() && FIELD_BY_KEY.has(key)) out.add(key);
  }
  for (const [groupId, entries] of Object.entries(record.groups ?? {})) {
    if (!groupById(groupId)) continue;
    for (const entry of entries ?? []) {
      for (const [field, value] of Object.entries(entry?.values ?? {})) {
        if (!groupField(groupId, field)) continue;
        if (isSensitive(field, groupId)) continue;
        if (String(value ?? "").trim()) out.add(`${groupId}.${field}`);
      }
    }
  }
  return out;
}

/** The offer list the matcher hands JEV: keys and labels, never values. */
export function offerList(record: LifeRecord | null | undefined): { key: string; label: string }[] {
  return [...filledKeys(record)].map((key) => ({ key, label: labelForKey(key) ?? key })).slice(0, 120);
}
