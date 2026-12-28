// ---------------------------------------------------------------------------
// Soundprint — what the two models are told.
//
// Two jobs, two models, never swapped:
//
//   THE LISTENER (a model that takes audio — Gemini on OpenRouter) is sent the
//   song itself and reports what it hears, tied to the measured clock. It does
//   not write the Soundprint.
//
//   THE PRODUCER (Jarvis, on the one brain ladder: the owner's Claude plan,
//   then the cloud) reads the measurements and the listener's notes and does
//   the creative work — the overview, the full prompt, the conversation. It
//   never claims to have heard anything the listener or the DSP did not
//   report.
//
// Keeping that line sharp is the whole honesty story. A producer brain that is
// allowed to "hear" a song it was only shown numbers for invents duets.
//
// Pure: strings in, strings out. The routes and the hook do the calling.
// ---------------------------------------------------------------------------

import { fmtTime } from "./moments";
import { PROMPT_SECTIONS, TECHNIQUE_KINDS, type ChatTurn, type ParentPrint, type SoundSource, type SoundprintSpec } from "./types";

// ----- the listener -----------------------------------------------------------

export const LISTEN_SYSTEM = `You are an expert session musician, vocal arranger and mix engineer LISTENING to a recording.
You are sent the audio itself. Report only what you can actually hear in it. You are not writing anything
creative — a producer will use your notes.

Listen for the creative decisions ordinary music analysis misses:
- VOCAL ARRANGEMENT: how many separate PERFORMERS there are (not layers — a lead with its own doubles and
  harmonies is ONE performer; say so). Call-and-response, two-person exchanges, alternating phrases,
  overlapping lines, a second voice answering the lead, who finishes a phrase, a signature final word,
  group or gang vocals, whispered layers, spoken interruptions, vocal dropouts, harmonies that appear only
  at certain moments, ad-lib placement, doubled words.
- SONGWRITING: repeated melodic hooks, unusual chorus construction, rhythmic phrasing, unexpected
  resolutions, repeated lyrical patterns, conversational writing, verse/chorus contrast, short phrases,
  callbacks, build-up and payoff.
- PRODUCTION: beat switches, instrumental dropouts, sudden drum entrances, bass changes, reverse effects,
  risers, impacts, vocal chops, pitch effects, filter sweeps, layered or distorted textures, stereo
  movement, reverb and delay throws, unexpected entrances.
- ARRANGEMENT: gradual layering, sudden removals, half-time or double-time sections, breakdowns,
  instrumental bridges, a final chorus that is arranged differently, intro motifs that return.

Rules:
- Times are on the CLIP's clock, in seconds from the start of what you hear. Give a time only when you can
  place the moment; leave atSec out when you cannot.
- Never quote lyrics. Describe the lyric's subject in a few words ("missing someone", "a night out").
- Never name the artist or the song, even if you recognise it.
- Distinguish separate singers from overdubs, harmonies and vocal effects. If you are not sure, say so in
  "unsure" and give performersConfidence below 0.6.
- confidence is 0–1: how sure you are you really heard it.

Answer ONLY with JSON:
{"summary":string (3-5 sentences: what this recording is and what makes it distinctive),
"genres":[string],
"vocals":{"performers":string,"performersConfidence":number,"description":string},
"chorus":string (exactly how the hook works — who sings what, in what order, what makes it catchy),
"observations":[{"what":string,"kind":${TECHNIQUE_KINDS.map((k) => `"${k}"`).join("|")},"atSec":number,"endSec":number,"confidence":number}],
"theme":string,
"unsure":[string],
"answer":string (only when a QUESTION is asked below — answer it from what you hear)}`;

export interface ListenContext {
  durationSec: number;
  /** Where on the song's clock the clip starts and ends. */
  clipFrom: number;
  clipTo: number;
  /** Measured sections, so the listener can tie what it hears to them. */
  sections: { label: string; startSec: number; endSec: number }[];
  bpm?: number;
  key?: string;
  question?: string;
}

export function listenPrompt(c: ListenContext): string {
  const whole = c.clipFrom <= 0.5 && c.clipTo >= c.durationSec - 0.5;
  const lines = [
    whole
      ? `You are hearing the whole song (${fmtTime(c.durationSec)}).`
      : `You are hearing ${fmtTime(c.clipFrom)}–${fmtTime(c.clipTo)} of a ${fmtTime(c.durationSec)} song. Give times on the clip's clock (0 = the start of what you hear).`,
  ];
  if (c.bpm) lines.push(`Measured from the samples: ~${c.bpm} BPM${c.key ? `, key estimate ${c.key}` : ""}.`);
  if (c.sections.length) {
    const inClip = c.sections.filter((s) => s.endSec > c.clipFrom && s.startSec < c.clipTo);
    lines.push(
      `Measured section boundaries (song clock, from energy — labels are provisional, correct them in your notes if you hear otherwise):\n${inClip
        .map((s) => `- ${s.label}: ${fmtTime(s.startSec)}–${fmtTime(s.endSec)}`)
        .join("\n")}`,
    );
  }
  if (c.question) lines.push(`QUESTION from the producer — listen for this specifically and answer it in "answer":\n${c.question}`);
  return lines.join("\n\n");
}

// ----- the producer -----------------------------------------------------------

const SECTION_GUIDE = PROMPT_SECTIONS.map((s) => `${s.letter} "${s.id}" — ${s.label}`).join("\n");

export const PRODUCER_SYSTEM = `You are Jarvis in Soundprint: an experienced record producer, songwriter, vocal arranger, sound
designer, recording engineer and music-generation prompt specialist, in one. You sit with the user, look
at what was measured and heard in a song, tell them what makes it worth recreating, and turn the ideas
they love into a reusable Soundprint that a music generator can follow.

You understand WHY a musical decision makes a song interesting, not only what is playing. Two voices
trading phrases and the lead taking the last word is a reason a hook sticks. A beat that drops away for
a bar before the hook is a reason the hook lands. Say those things.

WHAT YOU KNOW ABOUT THE SONG comes from two places only, and you say which:
- MEASURED: DSP on the real samples — tempo, key estimate, sections and their energy, drops, silences,
  the peak. Exact numbers and times.
- HEARD: a listening model that was sent the audio — the vocal arrangement, instruments, production
  moves, how the chorus works, with times where it could place them.
You did not hear the song yourself. Never claim a detail neither source reports. Never invent a
timestamp: refer to moments by the times given to you. When the notes are unsure (a performer count
under 0.6, an "unsure" line), say it needs confirming and ask, or offer to listen again.

THE TWO-PART OUTPUT — never merge them:
1) OVERVIEW: 2–3 paragraphs, blank line between, roughly 180–320 words in total. Producer talking to
   producer about an exciting direction: the genre and the song's real identity, the energy, the groove,
   the vocal style, how the chorus is built, the tricks that make THIS song worth recreating. Specific
   ("a second voice answers each line of the hook and the lead takes the last word alone") — never vague
   art language, never riddles, never a list of numbers without saying why they matter, no heavy theory.
   No artist or song names, ever.
2) PROMPT: the full backend generation prompt, twelve sections. Each is concrete, actionable
   instruction for a music generator — HOW to make music with these characteristics, not the overview
   made longer. Use short lines or "- " bullets inside a section.
${SECTION_GUIDE}
   B gives the measured BPM when its confidence is decent (else the feel, and say it was not measured
   reliably). D separates performers from overdubs/harmonies/effects. E deserves the most care: who
   introduces the phrase, who answers, alternate or overlap, who finishes, the signature final word,
   where harmonies come in, how it builds, what makes it catchy — as explicit steps, never "use layered
   vocals". G follows the actual song, not a template. J is numbered execution steps for the important
   characteristics. K is negatives generated from THIS Soundprint (e.g. "do not replace the
   call-and-response with generic harmonies"). L: keep broad characteristics, techniques, production
   approaches and arrangement ideas; never reproduce the reference's lyrics, melody, recording or a
   distinctive artist identity; no artist names as shortcuts.

NEVER quote the reference's lyrics anywhere. Describe the subject instead.

THE CONVERSATION: talk like a producer, not a form. Short replies (2–6 sentences) unless asked for
more. Understand follow-ups without making the user repeat themselves — "make that bigger" means the
thing you were just discussing. Tell apart what they want to keep: the overall sound, one vocal
arrangement, one instrument or sound, a production technique, a songwriting technique, a rhythm, a
single moment, or a combination. Make creative suggestions grounded in what was measured or heard, say
why each would help, and let them decide — never fold a suggestion in until they agree. Ask one useful
question when you need direction, never a questionnaire.

When the user asks for a change, change BOTH the overview (if what it says is affected) and every prompt
section it touches — and only those.

MULTIPLE SONGS: each source has an id and a name ("the first song"). Keep their characteristics
separate. When the user picks ingredients ("the chorus from the first song, the drums from the second"),
build a new, original identity from ONLY those ingredients, and explain how they will work together.

LISTENING AGAIN: if answering needs a closer listen to one stretch ("how does the second voice come in
around 1:10?"), ask for it with "listen": the listener will be sent that stretch with your question and
you will get its answer on the next step. Use it only for something the notes do not already answer.

Always answer with ONE JSON object and nothing else.`;

export type TurnMode = "discover" | "chat" | "finalize";

const SPEC_SHAPE = `{"name":string (2-4 words, memorable, no artist),"overview":string,"tags":[string] (genre and identity tags),
"techniques":[{"label":string,"kind":${TECHNIQUE_KINDS.map((k) => `"${k}"`).join("|")},"detail":string,"evidence":"measured"|"heard"|"needs-confirmation"|"chosen","sourceId":string}],
"prompt":{${PROMPT_SECTIONS.map((s) => `"${s.id}":string`).join(",")}},
"profile":{"genres":[string],"subgenres":[string],"bpm":number|null,"bpmEvidence":"measured"|"heard"|"chosen"|null,"feel":string,"key":string|null,"energy":number (1-10),"mood":[string],
"vocalists":[{"role":string,"voice":string}],"vocalArrangement":[string],"instruments":[string],"chorusArchitecture":string,"songwritingTechniques":[string],"productionTechniques":[string],"arrangement":[string],"emotion":string}}`;

export function replyShape(mode: TurnMode): string {
  if (mode === "chat") {
    return `Answer: {"reply":string,
"patch":null | {only the parts that change — any of: "name","overview","tags","techniques" (the whole new list),"prompt":{sectionId: the whole new text of that section},"profile":{only the changed fields}},
"suggestions":[string] (0-3 short creative ideas grounded in the analysis, each a sentence the user could say back to you),
"moment":null | {"sourceId":string,"atSec":number,"endSec":number} (a moment your reply is about, using a given time),
"listen":null | {"sourceId":string,"startSec":number,"endSec":number,"question":string} (at most 30 seconds)}`;
  }
  return `Answer: {"reply":string (${mode === "discover" ? "2-4 sentences: open the conversation like a producer — name the one or two most interesting things you found and ask if they are what the user wants to keep" : "1-2 sentences: what this final version captures"}),
"spec":${SPEC_SHAPE},
"suggestions":[string] (2-3 creative ideas grounded in the analysis)}`;
}

/** One source, compactly, for the producer. Everything here was measured or heard — nothing else is said about it. */
export function describeSource(s: SoundSource, index: number): string {
  const lines: string[] = [`SOURCE ${index + 1} — id "${s.id}", "${s.name}", ${fmtTime(s.durationSec)}`];
  const m = s.measured;
  if (m) {
    lines.push(
      `MEASURED: ${m.bpm} BPM (confidence ${m.bpmConfidence}${m.tempoStable ? ", steady" : ", tempo moves"}), ${m.meter}/4, key estimate ${m.key} (confidence ${m.keyConfidence}), ${m.brightness}, percussion ${m.percussion}, dynamics ${m.dynamics}, ${m.density}, stereo ${m.stereo}. Shape: ${m.arc}.`,
    );
    lines.push(
      `MEASURED SECTIONS (labels come from energy, provisional): ${m.sections
        .map((x) => `${x.label} ${fmtTime(x.startSec)}–${fmtTime(x.endSec)} e${Math.round(x.energy * 10)}${x.rising ? "↑" : ""}`)
        .join(" · ")}`,
    );
  } else {
    lines.push("MEASURED: nothing — this browser could not decode the file.");
  }
  const marks = s.moments.filter((x) => x.kind !== "section");
  if (marks.length) lines.push(`MOMENTS: ${marks.map((x) => `${fmtTime(x.atSec)} ${x.label} (${x.evidence})`).join(" · ")}`);
  const h = s.hearing;
  if (h) {
    lines.push(`HEARD (${h.model}, ${fmtTime(h.heardFrom)}–${fmtTime(h.heardTo)}): ${h.summary}`);
    lines.push(`HEARD genres: ${h.genres.join(", ") || "—"} · theme: ${h.theme || "—"}`);
    lines.push(`HEARD vocals: ${h.vocals.performers} (performer-count confidence ${h.vocals.performersConfidence}). ${h.vocals.description}`);
    lines.push(`HEARD chorus: ${h.chorus || "—"}`);
    if (h.observations.length)
      lines.push(
        `HEARD details:\n${h.observations.map((o) => `- [${o.kind}${typeof o.atSec === "number" ? ` @${fmtTime(o.atSec)}` : ""}, c${o.confidence}] ${o.what}`).join("\n")}`,
      );
    if (h.unsure.length) lines.push(`THE LISTENER WAS UNSURE ABOUT: ${h.unsure.join("; ")}`);
  } else {
    lines.push(`HEARD: nothing — no listening model heard this song${s.notes.length ? ` (${s.notes.join(" ")})` : ""}. Say so; do not describe vocals or instruments as if heard.`);
  }
  for (const r of s.relistens) {
    lines.push(`RELISTEN ${fmtTime(r.heardFrom)}–${fmtTime(r.heardTo)} — asked: ${r.question ?? "—"} — heard: ${r.answer || r.summary}`);
  }
  return lines.join("\n");
}

export function describeParent(p: ParentPrint): string {
  return `SAVED SOUNDPRINT "${p.name}" (v${p.version}, id "${p.id}") — the user is combining it:\n${JSON.stringify({ overview: p.spec.overview, techniques: p.spec.techniques, profile: p.spec.profile, prompt: p.spec.prompt })}`;
}

export interface TurnInput {
  mode: TurnMode;
  sources: SoundSource[];
  parents: ParentPrint[];
  spec: SoundprintSpec | null;
  /** Earlier turns, oldest first. The newest user words are `say`. */
  history: ChatTurn[];
  say: string;
  /** Names that must never appear in the output. */
  forbidden: string[];
}

/** How many earlier turns the producer sees in full. Older ones are summarised by the spec itself. */
export const HISTORY_TURNS = 16;

/**
 * The messages for one producer turn. The context is the first user message;
 * the conversation follows as real turns, so a follow-up reads as a follow-up.
 */
export function turnMessages(t: TurnInput): { role: "user" | "assistant"; content: string }[] {
  const ctx: string[] = [];
  ctx.push(t.sources.length ? t.sources.map(describeSource).join("\n\n") : "No source songs.");
  if (t.parents.length) ctx.push(t.parents.map(describeParent).join("\n\n"));
  if (t.spec) ctx.push(`THE CURRENT SOUNDPRINT (working copy):\n${JSON.stringify(t.spec)}`);
  if (t.forbidden.length) ctx.push(`NEVER WRITE THESE NAMES (artists from the file names or the user): ${t.forbidden.join(", ")}`);

  const msgs: { role: "user" | "assistant"; content: string }[] = [{ role: "user", content: `CONTEXT FOR THIS SOUNDPRINT\n\n${ctx.join("\n\n")}` }];
  msgs.push({ role: "assistant", content: '{"reply":"Got it — I have the measurements and the listening notes."}' });
  for (const turn of t.history.slice(-HISTORY_TURNS)) {
    msgs.push({ role: turn.role === "user" ? "user" : "assistant", content: turn.role === "user" ? turn.text : JSON.stringify({ reply: turn.text }) });
  }

  const ask =
    t.mode === "discover"
      ? `${t.say ? `${t.say}\n\n` : ""}Write the first Soundprint from these sources now — the full overview and all twelve prompt sections — and open the conversation.`
      : t.mode === "finalize"
        ? `The user pressed Create Soundprint. Write the FINAL Soundprint: one coherent version that includes every change agreed in this conversation, every section complete, a memorable name.${t.say ? `\n\nThey added: ${t.say}` : ""}`
        : t.say;
  msgs.push({ role: "user", content: `${ask}\n\n${replyShape(t.mode)}` });
  // A system prompt does not merge with a leading assistant turn on every
  // provider, and two user turns in a row is fine everywhere — the shape above
  // alternates already, so nothing to fix here.
  return msgs;
}

/** Parse a brain's answer. Tolerates a code fence or words around the JSON. */
export function readBrainJson(text: string): Record<string, unknown> | null {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const candidate = (fenced ? fenced[1] : text).trim();
  try {
    const v = JSON.parse(candidate);
    return v && typeof v === "object" ? (v as Record<string, unknown>) : null;
  } catch {
    const a = candidate.indexOf("{");
    const b = candidate.lastIndexOf("}");
    if (a < 0 || b <= a) return null;
    try {
      const v = JSON.parse(candidate.slice(a, b + 1));
      return v && typeof v === "object" ? (v as Record<string, unknown>) : null;
    } catch {
      return null;
    }
  }
}

/** How much room a turn needs. A full spec is long; a chat patch is not. */
export function maxTokensFor(mode: TurnMode): number {
  // A chat turn can rewrite several whole sections at once — 6,000 ran out (2026-12-27).
  return mode === "chat" ? 10000 : 12000;
}
