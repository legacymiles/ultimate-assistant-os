// ---------------------------------------------------------------------------
// The record as an agent OUTSIDE the browser may read it.
//
// Jarvis's own brain reads `agent.ts` `outline`, which runs in the owner's
// browser and shows `secret` values because the owner is right there looking at
// the page. A Claude Code session on a VPS is not the owner looking at the
// page, so this renderer is stricter in exactly two ways:
//
//   `noAi` rows are left out entirely, as everywhere else.
//   `secret` rows are MASKED: the agent learns that a gas code exists and what
//   it is called, never the digits. That is the difference between "I know
//   there is an account number on file" and having it.
//
// Everything else is the same web, so an agent reading this and an agent
// reading the page are looking at one record, which is the whole point of
// requirement 6: tell Claude Code something and Jarvis knows it; ask Claude
// Code something and it already knows what Jarvis knows.
// ---------------------------------------------------------------------------

import { mailBlock } from "./mail/forAgent";
import type { ProfileNode, ProfilesData } from "./types";
import { hasStyle, styleBlock } from "./style";
import { ROOT } from "./seed";
import { childrenOf } from "./tree";

/** Stand-in for a value an outside agent may not have. */
export const MASKED = "[hidden \u2014 ask the owner]";

/** Left out of everything an agent sees. */
function skip(n: ProfileNode, withExamples: boolean): boolean {
  return Boolean(n.hidden || n.archived || (n.example && !withExamples));
}

export interface AgentViewOptions {
  /** Include the seeded examples. Off by default: they are not facts. */
  withExamples?: boolean;
}

/**
 * The outline. Ids are included so a later write can name a row, and the
 * masking is applied here rather than left to the caller.
 */
export function agentOutline(data: ProfilesData, opts: AgentViewOptions = {}): string {
  const lines: string[] = [];
  const seen = new Set<string>();
  const walk = (id: string, depth: number) => {
    for (const n of childrenOf(data, id)) {
      if (seen.has(n.id)) continue;
      seen.add(n.id);
      if (skip(n, opts.withExamples === true)) continue;
      const pad = "  ".repeat(depth);
      const aka = n.aliases?.length ? ` aka ${n.aliases.slice(0, 4).join("/")}` : "";
      lines.push(`${pad}#${n.id} "${n.name}" ${n.kind} \u00b7 ${n.label}${n.sub ? ` \u00b7 ${n.sub}` : ""}${aka}`);
      for (const s of n.sections) {
        const rows = s.items
          .filter((i) => !i.noAi)
          .map((i) => `@${i.id} ${i.k}=${i.secret ? MASKED : i.v}${i.date ? ` (${i.date})` : ""}`)
          .join(" | ");
        if (rows) lines.push(`${pad}  [${s.title}] ${rows}`);
      }
      if (hasStyle(n)) lines.push(`${pad}  [Voice and writing] ${[n.writing?.read?.line && `writes: ${n.writing.read.line}`, n.voice?.read?.line && `speaks: ${n.voice.read.line}`].filter(Boolean).join(" | ")}`);
      walk(n.id, depth + 1);
    }
  };
  walk(ROOT, 0);
  return lines.join("\n");
}

/** One line per profile, so an agent can choose a destination before it writes. */
export function destinations(data: ProfilesData, opts: AgentViewOptions = {}): string[] {
  return Object.values(data.nodes)
    .filter((n) => n.id !== ROOT && !skip(n, opts.withExamples === true))
    .map((n) => `#${n.id} ${n.name} (${n.kind === "person" ? "person" : n.label || "thing"})`);
}

/** How many real facts are on file — the honest answer to "is this populated?". */
export function factCount(data: ProfilesData, opts: AgentViewOptions = {}): number {
  return Object.values(data.nodes)
    .filter((n) => n.id !== ROOT && !skip(n, opts.withExamples === true))
    .reduce((sum, n) => sum + n.sections.reduce((s, sec) => s + sec.items.length, 0), 0);
}

/**
 * The whole thing an outside agent is handed. Ends with the rules, because an
 * agent that can read a record needs telling what it may do with it: propose,
 * never assume, and never put a masked value anywhere.
 */
export function agentView(data: ProfilesData, opts: AgentViewOptions = {}): string {
  const out = agentOutline(data, opts);
  const styles = Object.values(data.nodes)
    .filter((n) => n.id !== ROOT && !skip(n, opts.withExamples === true) && hasStyle(n))
    .map((n) => styleBlock(n))
    .filter(Boolean);

  const mail = data.mail ?? [];
  // An owner can have filed fifteen addresses and no profiles yet, so the desk
  // is printed whether or not the web above it has anything in it.
  const desk = mail.length ? ["", mailBlock(mail, { nameOf: (id) => data.nodes[id]?.name })] : [];

  if (!out) {
    return [
      "The owner's record is empty. Nothing has been confirmed yet.",
      ...desk,
      "",
      "Do not invent anything to fill it. If something they say would belong here, offer to save it and let them choose where.",
    ].join("\n");
  }

  return [
    `THE OWNER'S RECORD \u2014 ${factCount(data, opts)} facts across ${destinations(data, opts).length} profiles.`,
    "",
    out,
    ...(styles.length ? ["", "HOW THEY WRITE AND SPEAK", ...styles] : []),
    ...desk,
    "",
    "HOW TO USE THIS",
    `\u00b7 These are facts the owner confirmed. Use them instead of asking again.`,
    `\u00b7 "${MASKED}" means a private value exists and you were not given it. Never guess one, and never write a placeholder in its place \u2014 ask the owner.`,
    "\u00b7 A fact that is not here is not known. Say so rather than filling the gap.",
    "\u00b7 To add something, propose it and let the owner confirm it in Jarvis. You cannot write here.",
    ...(mail.length
      ? [
          "\u00b7 THE EMAIL DESK is the owner's own filing of their addresses. Before you send anything, sign anything up, publish an address, or tell them which to use, pick the box whose \"goes here\" covers it and say why. \"NEVER here\" is a hard rule \u2014 if nothing fits, ask.",
        ]
      : []),
  ].join("\n");
}
