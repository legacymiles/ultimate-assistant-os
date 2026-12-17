// ---------------------------------------------------------------------------
// The persona AS A PROFILE.
//
// The brief: "the personas need to be like profiles with their information so
// it's easy for the AI to know what their purpose is, how they look, sound etc
// quickly." Before this, those facts existed but were scattered down a
// definition list of eight fields, and nothing assembled them into one thing a
// model could be handed.
//
// So this module does two jobs, and both are pure:
//
//   voiceCard()    — the compact block that goes IN FRONT of every generation.
//   profileScore() — what is still missing, as something the screen can show.
//
// Pure matters here for a specific reason: the card is the single highest-
// leverage string in the app. Every caption, idea and script is written
// downstream of it. A function that builds it from nothing but its arguments is
// one whose output can be asserted character for character in a test, which is
// the only way a change to it stays honest.
// ---------------------------------------------------------------------------

import type { AssetRole, Persona, PersonaAsset, WritingSample } from "./types";

/** Hard ceiling on the card, in characters. */
const CARD_LIMIT = 2600;
/** Hard ceiling on one quoted sample inside the card. */
const SAMPLE_LIMIT = 320;

function clip(text: string, max: number): string {
  const t = text.trim().replace(/\s+/g, " ");
  if (t.length <= max) return t;
  // Cut at a word so a sample never ends mid-word, which reads to a model as a
  // truncated instruction rather than an example.
  const cut = t.slice(0, max);
  const space = cut.lastIndexOf(" ");
  return (space > max * 0.6 ? cut.slice(0, space) : cut).trimEnd() + "…";
}

/**
 * Cut a multi-line block to a ceiling WITHOUT collapsing it to one line.
 *
 * `clip` flattens whitespace, which is right for a single field and wrong for
 * the finished card: running it over the whole thing ran every label together
 * onto one line, which a model reads as prose rather than as a spec.
 */
function trimTo(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  // Prefer losing a whole line to leaving half a label behind.
  const nl = cut.lastIndexOf("\n");
  if (nl > max * 0.5) return cut.slice(0, nl).trimEnd();
  const space = cut.lastIndexOf(" ");
  return (space > max * 0.6 ? cut.slice(0, space) : cut).trimEnd() + "…";
}

// --- which samples a prompt gets --------------------------------------------

export interface PickSamplesOptions {
  /** How many on-brand samples to take. Default 3. */
  limit?: number;
  /** Include the off-brand ones as counter-examples. Default false. */
  includeOff?: boolean;
}

/**
 * The few samples worth spending prompt budget on.
 *
 * Newest first, then best scoring — a voice changes, so the most recent
 * examples describe it better than the best-performing ones ever will, but a
 * post that actually worked is evidence the recent ones are not. Taking some of
 * each is why this is not just `slice(0, 3)`.
 */
export function pickSamples(samples: WritingSample[], opts: PickSamplesOptions = {}): WritingSample[] {
  const limit = Math.max(0, opts.limit ?? 3);
  if (!limit) return [];
  const usable = samples.filter((s) => s.text.trim() && (opts.includeOff || s.label === "on"));

  const byNewest = [...usable].sort((a, b) => (a.addedAt < b.addedAt ? 1 : a.addedAt > b.addedAt ? -1 : 0));
  const scored = usable
    .filter((s) => typeof s.score === "number")
    .sort((a, b) => (b.score ?? 0) - (a.score ?? 0));

  const out: WritingSample[] = [];
  const seen = new Set<string>();
  const take = (s: WritingSample | undefined) => {
    if (!s || seen.has(s.id) || out.length >= limit) return;
    seen.add(s.id);
    out.push(s);
  };

  // Recent first, because that is what the voice is NOW; one proven performer
  // behind it, when there is one.
  take(byNewest[0]);
  if (limit > 2) take(scored[0]);
  for (const s of byNewest) take(s);
  return out;
}

// --- what the AI is handed --------------------------------------------------

export interface VoiceCardInput {
  persona: Persona;
  samples?: WritingSample[];
  assets?: PersonaAsset[];
}

/**
 * Everything a model needs to be this persona, in reading order, under a fixed
 * character ceiling.
 *
 * Order is deliberate: who → purpose → who it is for → how it sounds → what it
 * never does. A model that reads "NEVER" last keeps it closest to hand when it
 * starts writing. Empty fields are omitted rather than written as "Audience:
 * (not set)", because a blank label reads as permission to invent one.
 *
 * This never includes the character document. That is injected verbatim and
 * whole by the caller; summarising it here would paraphrase the one text in the
 * app that must not be paraphrased.
 */
export function voiceCard({ persona, samples = [], assets = [] }: VoiceCardInput): string {
  const p = persona;
  const lines: string[] = [];

  const handle = p.username ? ` (@${p.username})` : "";
  const job = p.nickname ? ` — ${p.nickname}` : "";
  lines.push(`PERSONA: ${p.name || "Untitled"}${handle}${job}`);

  if (p.niche) lines.push(`MAKES: ${clip(p.niche, 160)}`);
  if (p.contentTypes.length) lines.push(`FORMATS: ${p.contentTypes.join(", ")}`);
  if (p.overview) lines.push(`PURPOSE: ${clip(p.overview, 420)}`);
  if (p.audience) lines.push(`AUDIENCE: ${clip(p.audience, 240)}`);
  if (p.goals) lines.push(`GOAL: ${clip(p.goals, 240)}`);
  if (p.tone) lines.push(`VOICE: ${clip(p.tone, 240)}`);

  const look = describeLook(assets);
  if (look) lines.push(`LOOKS LIKE: ${look}`);
  const voice = describeVoice(assets);
  if (voice) lines.push(`VOICE ON FILE: ${voice}`);

  // The examples sit in their own list because they are the first thing to go
  // when the card is over budget: an example is evidence, but the guardrail
  // below is a rule, and a truncated rule is worse than a missing example.
  const examples: string[] = [];
  const on = pickSamples(samples, { limit: 3 });
  if (on.length) {
    examples.push("SOUNDS LIKE — real examples, match this rhythm, not these words:");
    on.forEach((s, i) => examples.push(`  ${i + 1}. "${clip(s.text, SAMPLE_LIMIT)}"`));
  }

  const off = samples.filter((s) => s.label === "off" && s.text.trim()).slice(0, 2);
  if (off.length) {
    examples.push("NEVER SOUNDS LIKE — these are wrong:");
    off.forEach((s, i) => examples.push(`  ${i + 1}. "${clip(s.text, SAMPLE_LIMIT)}"`));
  }

  // Last, and therefore closest to hand when the model starts writing. Never
  // dropped and never cut: it is the line the persona is held to when it posts
  // unattended, so the budget comes out of the examples instead.
  const never = p.avoid ? `NEVER: ${clip(p.avoid, 320)}` : "";
  const reserve = never ? never.length + 1 : 0;

  const body = [...lines, ...examples];
  while (body.length > lines.length && body.join("\n").length + reserve > CARD_LIMIT) body.pop();
  let text = body.join("\n");
  if (text.length + reserve > CARD_LIMIT) text = trimTo(text, Math.max(0, CARD_LIMIT - reserve));
  return never ? (text ? `${text}\n${never}` : never) : text;
}

function plural(n: number, one: string, many = one + "s"): string {
  return `${n} ${n === 1 ? one : many}`;
}

/** "4 pictures and 1 clip (style, character)" — or "" when there is nothing. */
export function describeLook(assets: PersonaAsset[]): string {
  const pics = assets.filter((a) => a.kind === "image").length;
  const clips = assets.filter((a) => a.kind === "video").length;
  if (!pics && !clips) return "";
  const parts: string[] = [];
  if (pics) parts.push(plural(pics, "picture"));
  if (clips) parts.push(plural(clips, "clip"));
  const roles = [...new Set(assets.filter((a) => a.kind === "image" || a.kind === "video").map((a) => a.role))]
    .filter((r) => r !== "ask")
    .sort();
  return parts.join(" and ") + (roles.length ? ` (${roles.join(", ")})` : "");
}

/** "2 voice notes, 1 cloned voice" — or "" when there is nothing. */
export function describeVoice(assets: PersonaAsset[]): string {
  const notes = assets.filter((a) => a.kind === "voice" && a.use !== "clone").length;
  const clones = assets.filter((a) => a.kind === "voice" && a.use === "clone").length;
  if (!notes && !clones) return "";
  const parts: string[] = [];
  if (notes) parts.push(plural(notes, "voice note"));
  if (clones) parts.push(plural(clones, "cloned voice"));
  return parts.join(", ");
}

// --- what is still missing --------------------------------------------------

export interface ProfileGap {
  /** What the owner sees. */
  label: string;
  /** Which block of the profile card it belongs to, so the screen can jump there. */
  block: "identity" | "purpose" | "audience" | "voice" | "look" | "never";
  /** Why it matters, in one plain line — never "required". */
  why: string;
}

export interface ProfileScore {
  done: number;
  total: number;
  /** 0–100, for the ring on the card. */
  percent: number;
  missing: ProfileGap[];
}

/**
 * How complete this profile is, and what is missing.
 *
 * Every gap carries WHY it matters rather than a bare "required", because the
 * screen's job is to make someone want to fill it in — a checklist that only
 * says "Audience: missing" gets ignored, and then every caption the app writes
 * is aimed at nobody.
 */
export function profileScore(persona: Persona, samples: WritingSample[] = [], assets: PersonaAsset[] = []): ProfileScore {
  const checks: Array<{ ok: boolean } & ProfileGap> = [
    {
      ok: Boolean(persona.name.trim()),
      label: "Name it",
      block: "identity",
      why: "It is what every screen and every post is filed under.",
    },
    {
      ok: Boolean(persona.avatar),
      label: "Add a profile picture",
      block: "identity",
      why: "The picture is how you pick it out of a shelf of personas at a glance.",
    },
    {
      ok: Boolean(persona.overview.trim() || persona.niche.trim()),
      label: "Say what it is for",
      block: "purpose",
      why: "Every idea and caption is written from this. Without it the AI guesses.",
    },
    {
      ok: Boolean(persona.audience.trim()),
      label: "Say who it is for",
      block: "audience",
      why: "A post aimed at nobody in particular reads like it.",
    },
    {
      ok: Boolean(persona.tone.trim() || persona.aboutMe.trim()),
      label: "Describe how it talks",
      block: "voice",
      why: "The one thing that makes two personas in the same niche different.",
    },
    {
      ok: samples.some((s) => s.label === "on" && s.text.trim()),
      label: "Paste one thing it has written",
      block: "voice",
      why: "One real example teaches the voice better than a paragraph describing it.",
    },
    {
      ok: assets.some((a) => a.kind === "image" || a.kind === "video"),
      label: "Add a look-book picture",
      block: "look",
      why: "What it looks like, so videos made for it match.",
    },
    {
      ok: Boolean(persona.avoid.trim()),
      label: "Say what it must never do",
      block: "never",
      why: "The guardrail the AI is held to when it writes unattended.",
    },
  ];

  const done = checks.filter((c) => c.ok).length;
  return {
    done,
    total: checks.length,
    percent: Math.round((done / checks.length) * 100),
    missing: checks.filter((c) => !c.ok).map(({ label, block, why }) => ({ label, block, why })),
  };
}

/** The look book, grouped the way it is shown: by role, each newest first. */
export function assetsByRole<T extends PersonaAsset>(assets: T[]): Array<{ role: AssetRole; items: T[] }> {
  const groups = new Map<AssetRole, T[]>();
  for (const a of assets) {
    if (a.kind !== "image" && a.kind !== "video") continue;
    const list = groups.get(a.role) ?? [];
    list.push(a);
    groups.set(a.role, list);
  }
  return [...groups.entries()]
    .map(([role, items]) => ({
      role,
      items: items.sort((x, y) => (x.addedAt < y.addedAt ? 1 : x.addedAt > y.addedAt ? -1 : 0)),
    }))
    .sort((a, b) => a.role.localeCompare(b.role));
}
