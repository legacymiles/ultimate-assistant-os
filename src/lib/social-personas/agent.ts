// ---------------------------------------------------------------------------
// The studio's own agent: words in, the board really changed.
//
// The owner, 2026-12-29: "make suree the jarvis chat harness is connected in
// this content creator app so i can talk to the chat harness and tell it what
// to do in my website, planning ideas and posting schedules, what to change,
// what to post etc."
//
// The harness WAS mounted (JarvisChatDock, purpose "content") — but on the
// studio's own page there is no Jarvis agent to borrow, so the pane said, in
// its own system note, "you cannot run tools this turn". It could talk about a
// plan and not make one. This module is the missing half.
//
// The split, and why it is this way round:
//
//   * the MODEL picks the tool — here, on the server, where the key is;
//   * the BROWSER runs it — through runPersonaTool, the same functions the
//     buttons call, against the board that lives in the browser.
//
// So a channel started by chat is indistinguishable from one started by hand,
// and nothing new owns a second copy of the board.
//
// Two things it can never do, by construction and not by instruction:
//   * POST. There is no publishing tool in this list. A plan lands as an
//     unapproved idea on the calendar and the owner's Approve is a button.
//   * change the app. "move the calendar above the pipeline" is work for Claude
//     Code, so it is FILED in In Queue — app_change below is the only tool that
//     does not touch the board.
//
// Pure: no React, no fetch, no board. Tested in agent.test.ts.
// ---------------------------------------------------------------------------

import { modeOf } from "./approval";
import { PERSONA_TOOLS } from "./jarvisTools";
import { PLATFORM_NAME } from "./types";
import type { Board, Persona } from "./types";

/** The one tool here that is not a change to the board. */
export const APP_CHANGE = "app_change";

export interface ToolCall {
  name: string;
  args: Record<string, unknown>;
}

/** Every tool this chat may pick, in the shape the model's API wants. */
export function openAiTools(): Array<Record<string, unknown>> {
  const specs = [
    ...PERSONA_TOOLS,
    {
      name: APP_CHANGE,
      description:
        "The owner wants Content Creator Studio ITSELF changed — a screen, a button, a column, something broken, something missing. Not a change to a channel. This files the request for Claude Code on their PC; it does not change anything by itself, so say it has been filed and never that it is done.",
      parameters: {
        type: "object",
        properties: {
          change: { type: "string", description: "What to change, in the owner's own words, as a complete sentence." },
        },
        required: ["change"],
      },
    },
  ];
  return specs.map((t) => ({ type: "function", function: { name: t.name, description: t.description, parameters: t.parameters } }));
}

const PLAIN = (s: string, max = 90) => (s.length > max ? `${s.slice(0, max - 1)}…` : s);

/**
 * One line per channel: who it is, what is on its calendar, and — the question
 * that brings the owner to this chat — whether anything can actually go out.
 *
 * Deliberately short. The whole board is megabytes of posts and drafts; what a
 * model needs to pick a tool is the names, the gaps and the blockers.
 */
export function personaLine(p: Persona): string {
  const scheduled = p.drafts.filter((d) => d.scheduledAt).length;
  const waiting = p.drafts.filter((d) => d.scheduledAt && !d.approvedAt).length;
  const accounts = p.accounts.length
    ? p.accounts
        .map((a) => {
          const name = PLATFORM_NAME[a.platform] ?? a.platform;
          if (!a.connectionId) return `${name} (not connected)`;
          return `${name} (connected${a.canPost ? ", auto-posts" : ", sync only — no posting permission"})`;
        })
        .join(", ")
    : "no accounts yet";
  const gaps = [!p.overview && !p.niche && "no purpose", !p.audience && "no audience", !p.tone && "no voice", !p.pillars?.length && "no pillars"].filter(
    Boolean,
  );
  return [
    `• ${p.name}${p.username ? ` (@${p.username})` : ""} — ${PLAIN(p.niche || p.overview || "nothing written about it yet")}`,
    `  accounts: ${accounts}`,
    `  calendar: ${scheduled} scheduled${waiting ? `, ${waiting} still needing approval` : ""}; approval mode: ${modeOf(p)}`,
    gaps.length ? `  blank: ${gaps.join(", ")}` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

/** The board as the model is told it. */
export function boardNote(board: Board): string {
  if (!board.personas.length) return "There are no channels yet. The first thing to do is start one.";
  return `The channels right now:\n${board.personas.map(personaLine).join("\n")}`;
}

/**
 * What this chat is, told to the model.
 *
 * The last paragraph is load-bearing: this pane used to answer "I can't run
 * tools", and a model that believes it cannot act describes the work instead
 * of doing it.
 */
export function systemNote(state: string, owner = "the owner"): string {
  return [
    "You are the producer inside Content Creator Studio — the hub's content studio. You run the owner's channels: starting one, giving it a purpose, an audience and a voice, setting its pillars, writing in its voice, and planning what it posts and when.",
    "YOU HAVE REAL HANDS. Every tool here really changes the studio the moment you call it. Call them — do not describe what you would do, do not promise to do it later, and never ask for permission to make a change the owner has just asked for.",
    "What you cannot do, and must say plainly rather than fake: you cannot POST or publish. Planning puts a post on the calendar as an unapproved idea; the owner's Approve is a button on the post, and auto-posting needs the account connected with posting permission. If they ask why nothing went out, read the state below and name the actual blocker — no account connected, no posting permission, or a post waiting on approval.",
    `Never invent facts about ${owner}'s business to fill a profile field in. Ask, or leave it blank.`,
    // Measured live, 2026-12-30: asked to plan a week, it answered "I can't
    // plan for it yet — it has no pillars" and then quietly rewrote the
    // profile it had just written. A thin profile is a note to add, never a
    // reason to refuse: planning works with or without pillars.
    "DO NOT REFUSE WORK YOU HAVE A TOOL FOR. A channel with no pillars, or with a thin profile, can still be planned and still gets written posts — plan it, then say in one line what would make the next batch sharper. The only true blockers are the ones named above, and they are about posting, not about planning.",
    "The 'blank:' line under a channel is what is still empty, for your information. Do not re-write a field that is already filled in unless the owner asked you to change it.",
    "Be brief. One or two sentences, then the change.",
    "",
    state,
  ].join("\n");
}

// --- the no-key reader ------------------------------------------------------
//
// Every app here works with no keys (checklist R4). With no AI the sentence is
// read on the spot: fewer shapes than a model, but the plain ones land, and an
// unread sentence says so rather than silently doing nothing.

const NAMED = /(?:called|named|for)\s+["“']?([^"”'.,!?:]{2,60})/i;

/**
 * The channel this sentence names, as the BOARD spells it.
 *
 * "plan next week for barry" must come back as "Barry": the runner matches
 * case-insensitively either way, but the sentence shown to the owner afterwards
 * is written from these args, and their channel is not called "barry".
 */
function named(board: Board, text: string): string | null {
  const raw = NAMED.exec(text)?.[1]?.trim();
  if (!raw) return null;
  const hit = board.personas.find((p) => p.name.toLowerCase() === raw.toLowerCase());
  return hit?.name ?? raw;
}

/** A tool read straight out of the owner's words, or null when nothing matched. */
export function offlineRead(board: Board, text: string): ToolCall | null {
  const t = text.trim();
  const low = t.toLowerCase();

  // "start a channel called Barry" / "make me a new persona for my barber shop"
  if (/\b(start|make|create|add|set up)\b[^.]*\b(channel|persona|account|page)\b/i.test(low)) {
    const name = named(board, t);
    if (name) return { name: "persona_create", args: { name } };
  }

  // "plan next week for Barry" / "plan 10 posts for Barry"
  if (/\bplan\b/i.test(low)) {
    const who = named(board, t) ?? matchPersona(board, low);
    if (who) {
      const n = /(\d{1,2})\s*(?:posts?|videos?|ideas?)/i.exec(t);
      const count = n ? Number(n[1]) : /\bmonth\b/i.test(low) ? 30 : 7;
      return { name: "persona_plan", args: { persona: who, count } };
    }
  }

  // "pillars for Barry: teach, show, sell"
  const pillars = /\bpillars?\b[^:]*:\s*(.+)$/i.exec(t);
  if (pillars) {
    const who = named(board, t) ?? matchPersona(board, low);
    const names = pillars[1]
      .split(/[,;]|\band\b/i)
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 8);
    if (who && names.length) return { name: "persona_pillars_set", args: { persona: who, pillars: names.map((n) => ({ name: n })) } };
  }

  return null;
}

/** The channel this sentence is about, when it names one of theirs. */
function matchPersona(board: Board, low: string): string | null {
  const hit = board.personas.find((p) => p.name && low.includes(p.name.toLowerCase()));
  return hit?.name ?? null;
}

/** What to say when nothing was read and there is no model to read it. */
export function offlineHelp(board: Board): string {
  return board.personas.length
    ? `No AI key is set on this host, so I'm reading your words myself and only the plain ones land. Try: "plan next week for ${board.personas[0].name}", "pillars for ${board.personas[0].name}: teach, show, sell", or "start a channel called …". Anything else — press the buttons, or ask again once a key is set.`
    : 'No AI key is set on this host, so I\'m reading your words myself. Start with: "start a channel called Barry".';
}
