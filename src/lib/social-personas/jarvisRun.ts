"use client";

// ---------------------------------------------------------------------------
// Jarvis's hands on a persona: the confirmed half of jarvisTools.ts.
//
// Runs in the owner's browser for the same reason Video Studio's do: the board
// lives here. Every one of these goes through the SAME functions the buttons
// call — newPersona, upsertPersona, mutatePersona on the shared controller — so
// a channel started by chat is indistinguishable from one started by hand, and
// it lands in the same synced blob with the same normalisation.
//
// Writing samples are the exception: they are rows in persona_samples, not part
// of the blob, so that one goes through the same API the profile screen uses.
// ---------------------------------------------------------------------------

import { boardNow, commitBoard, mutatePersona } from "@/components/social-personas/useBoard";
import { api } from "@/components/social-personas/api";
import { fileRequest } from "@/lib/studio-home/fileRequest";
import { APP_CHANGE, boardNote, offlineRead } from "./agent";
import { localDay, newPersona } from "./logic";
import { normalizeShares } from "./pillars";
import { planBatch } from "./weekPlan";
import { upsertPersona } from "./store";
import type { Persona } from "./types";

const s = (a: Record<string, unknown>, k: string) => (typeof a[k] === "string" ? (a[k] as string).trim() : "");

function list(a: Record<string, unknown>, k: string): string[] | undefined {
  const v = a[k];
  if (!Array.isArray(v)) return undefined;
  const out = v.filter((x): x is string => typeof x === "string" && x.trim() !== "").map((x) => x.trim());
  return out.length ? out : undefined;
}

/**
 * Find a persona the way a person would name one: by id, then exact name, then
 * handle, then a partial name.
 *
 * It throws with the names that DO exist rather than a bare "not found" — the
 * model's next turn is then a correction instead of a second failed guess.
 */
function find(name: string): Persona {
  const personas = boardNow().personas;
  const want = name.trim().toLowerCase();
  const hit =
    personas.find((p) => p.id === name) ??
    personas.find((p) => p.name.toLowerCase() === want) ??
    personas.find((p) => p.username.toLowerCase() === want.replace(/^@/, "")) ??
    personas.find((p) => p.name.toLowerCase().includes(want));
  if (!hit) {
    const have = personas.map((p) => p.name).join(", ");
    throw new Error(have ? `There's no channel called "${name}". There is: ${have}.` : `There are no channels yet. Make one first.`);
  }
  return hit;
}

/** The profile fields a tool call carried, as a patch. Absent ≠ empty. */
function patch(a: Record<string, unknown>): Partial<Persona> {
  const out: Partial<Persona> = {};
  const map: Array<[string, keyof Persona]> = [
    ["handle", "username"],
    ["shelf", "nickname"],
    ["purpose", "overview"],
    ["niche", "niche"],
    ["audience", "audience"],
    ["voice", "tone"],
    ["goals", "goals"],
    ["never", "avoid"],
  ];
  for (const [from, to] of map) {
    if (typeof a[from] === "string") {
      const v = s(a, from);
      // An empty string is how the owner CLEARS a field, so it is kept — but a
      // field the model simply did not mention never appears here at all.
      (out as Record<string, unknown>)[to] = from === "handle" ? v.replace(/^@/, "") : v;
    }
  }
  const types = list(a, "content_types");
  if (types) out.contentTypes = types;
  return out;
}

export async function runPersonaTool(name: string, a: Record<string, unknown>): Promise<string> {
  switch (name) {
    case "persona_create": {
      const title = s(a, "name");
      if (!title) throw new Error("A channel needs a name.");
      const already = boardNow().personas.find((p) => p.name.toLowerCase() === title.toLowerCase());
      // D5: the same channel twice is the bug, not two channels with one name.
      if (already) throw new Error(`There's already a channel called "${already.name}". Update that one instead.`);

      const persona = newPersona({ name: title, ...patch(a) });
      commitBoard(upsertPersona(boardNow(), persona));

      const missing = [
        !persona.overview && !persona.niche ? "what it is for" : "",
        !persona.audience ? "who it is for" : "",
        !persona.tone ? "how it talks" : "",
        !persona.avoid ? "what it must never do" : "",
      ].filter(Boolean);
      return [
        `${persona.name} is now a channel in Content Creator Studio.`,
        missing.length ? `Still blank: ${missing.join(", ")} — captions get sharper once those are filled in.` : "",
      ]
        .filter(Boolean)
        .join(" ");
    }

    case "persona_update": {
      const persona = find(s(a, "persona"));
      const next = patch(a);
      const renamed = s(a, "name");
      if (renamed) next.name = renamed;
      if (!Object.keys(next).length) throw new Error("That didn't say what to change.");
      mutatePersona(persona.id, (p) => ({ ...p, ...next }));
      return `${renamed || persona.name} updated: ${Object.keys(next).join(", ")}.`;
    }

    case "persona_sample_add": {
      const persona = find(s(a, "persona"));
      const text = s(a, "text");
      if (!text) throw new Error("There was nothing in that sample to save.");
      const label = s(a, "label") === "off" ? "off" : "on";
      const res = await fetch("/api/social-personas/profile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ persona: persona.id, sample: { text, label, source: "pasted" } }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        throw new Error(typeof body?.error === "string" ? body.error : "Couldn't save that sample.");
      }
      return label === "on"
        ? `Saved as an example of how ${persona.name} sounds.`
        : `Saved as an example of how ${persona.name} must NOT sound.`;
    }

    case "persona_pillars_set": {
      const persona = find(s(a, "persona"));
      const raw = Array.isArray(a.pillars) ? (a.pillars as Array<Record<string, unknown>>) : [];
      const pillars = normalizeShares(
        raw
          .map((p, i) => ({
            id: `p_${Date.now().toString(36)}${i}`,
            name: typeof p.name === "string" ? p.name.trim() : "",
            why: typeof p.why === "string" ? p.why.trim() : "",
            share: typeof p.share === "number" ? p.share : 0,
          }))
          .filter((p) => p.name)
          .slice(0, 8),
      );
      if (!pillars.length) throw new Error("That didn't name any pillars.");
      // A series whose pillar is gone is an orphan, so the set is replaced whole.
      mutatePersona(persona.id, (p) => ({ ...p, pillars, series: [] }));
      return `${persona.name} now posts ${pillars.map((p) => `${p.share}% ${p.name}`).join(", ")}.`;
    }

    case "persona_plan": {
      const persona = find(s(a, "persona"));
      const count = Math.max(1, Math.min(30, Math.floor(Number(a.count) || 7)));
      // The same writer the Ideas tab and the Plan button use, so a planned
      // post reads the same whoever asked for it. No key → its heuristic.
      const written = await api.ideas(persona, { day: localDay(), count });
      const words = written.ok ? written.data.ideas.map((i) => ({ title: i.title, hook: i.hook, caption: i.caption, outline: i.outline })) : [];
      const { drafts, reading } = planBatch(persona, { count, written: words });
      mutatePersona(persona.id, (p) => ({ ...p, drafts: [...drafts, ...p.drafts] }));
      return written.ok ? reading : `${reading} (The words are still to write: ${written.error})`;
    }

    default:
      throw new Error(`There is no persona tool called ${name}.`);
  }
}

// ---------------------------------------------------------------------------
// One turn of the studio's OWN chat (the dock on /apps/personas-studio, where
// there is no Jarvis agent to borrow).
//
// Inside Jarvis this is never reached: the pane hands the turn to the one
// agent, which calls runPersonaTool above through its own tool list. Here the
// model picks on the server (/api/social-personas/agent) and the calls are run
// against the board in this browser — the same functions, the same board, the
// same normalisation.
//
// Three rules it keeps:
//   * a tool that throws does not lose the ones that worked. Each call is
//     reported on its own line, in the order it ran.
//   * a change to the APP is filed in In Queue, never pretended to be done.
//   * nothing here posts. Planning fills the calendar with unapproved ideas.
// ---------------------------------------------------------------------------

export const STUDIO_QUEUE_FOLDER = "app:personas-studio";

export async function runStudioTurn(
  text: string,
  history: { role: "user" | "assistant"; content: string }[] = [],
): Promise<string | null> {
  const res = await api.agent({ text, state: boardNote(boardNow()), history });

  // No key, no model, or a model that answered with nothing: read the sentence
  // here instead. An unreadable one falls through to the pane's own brain
  // rather than ending in a shrug.
  const calls = res.ok && !res.data.offline ? res.data.calls : [offlineRead(boardNow(), text)].filter((c): c is NonNullable<typeof c> => c !== null);
  const say = res.ok && !res.data.offline ? res.data.say : "";
  if (!calls.length) return say || null;

  const lines: string[] = [];
  for (const call of calls) {
    if (call.name === APP_CHANGE) {
      const change = typeof call.args.change === "string" && call.args.change.trim() ? (call.args.change as string).trim() : text;
      try {
        const state = await fileRequest(STUDIO_QUEUE_FOLDER, `Content Creator Studio: ${change}`);
        lines.push(state === "filed" ? `Filed for your PC in In Queue (${STUDIO_QUEUE_FOLDER}): “${change}”. Claude Code picks it up — it isn't changed yet.` : `That change is already waiting in In Queue (${STUDIO_QUEUE_FOLDER}).`);
      } catch (e) {
        lines.push(e instanceof Error ? e.message : "In Queue didn't take that change.");
      }
      continue;
    }
    try {
      lines.push(await runPersonaTool(call.name, call.args));
    } catch (e) {
      // The model's own correction loop: the message names what exists.
      lines.push(e instanceof Error ? e.message : `${call.name} didn't run.`);
    }
  }
  return [say, ...lines].filter(Boolean).join("\n\n");
}
