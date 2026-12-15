// ---------------------------------------------------------------------------
// The bench's output: one build prompt.
//
// A vault whose only verb is "search" is a filing cabinet. The reason to keep
// features at all is to assemble them, so the draft compiles to a single
// document that can be handed to a build agent and acted on without anything
// else open.
//
// Two decisions make it worth reading rather than just long:
//
//   1. ORDER. Governing rules first, risk floor second, entries third,
//      management last. A build agent handed the entry logic before the
//      charter writes an EA whose risk rules are a filter on a decision
//      already made, rather than something that outranks it.
//
//   2. CONTRADICTIONS, printed at the top, in words, before any code. A
//      conflict discovered at line 400 gets resolved by whichever check runs
//      second. A conflict stated on page one gets resolved on purpose.
// ---------------------------------------------------------------------------

import { detectConflicts } from "./conflicts";
import { STRATEGY_LABEL } from "./strategies";
import { PLATFORM_LABEL, type Bot, type Feature, type Idea } from "./types";

/**
 * Priority bands. A feature lands in the first band one of its tags matches,
 * so the ordering comes from what a feature IS rather than from a hand-kept
 * list that goes stale the moment a feature is added.
 */
const BANDS: { label: string; tags: string[] }[] = [
  {
    label: "Governing rules — these outrank everything below them",
    tags: ["Always-On", "Broker Requirements", "Hedging", "Dual-Objective"],
  },
  {
    label: "The risk floor — checked before any decision, not after",
    tags: ["Drawdown Control", "Known Worst Case", "Risk Control", "Basket Exposure"],
  },
  { label: "Execution", tags: ["Execution", "Spread Sensitive", "Restart Safe"] },
  { label: "Entries", tags: ["Entry Logic", "Pending Orders"] },
  {
    label: "Position management",
    tags: ["Position Management", "Trailing Stop", "Lot Sizing", "Virtual Stop"],
  },
];

const norm = (s: string) => s.trim().toLowerCase();

function bandOf(f: Feature): number {
  for (let i = 0; i < BANDS.length; i++) {
    if (f.tags.some((t) => BANDS[i].tags.some((b) => norm(b) === norm(t)))) return i;
  }
  return BANDS.length; // everything unmatched goes last, together
}

/** Drafted features in build order, grouped under their band heading. */
export function orderFeatures(features: Feature[]): { label: string; items: Feature[] }[] {
  const groups = [...BANDS.map((b) => b.label), "Everything else"].map((label) => ({
    label,
    items: [] as Feature[],
  }));
  for (const f of features) groups[bandOf(f)].items.push(f);
  for (const g of groups) {
    // Within a band: the ones rated highest, then the ones with working code,
    // because a build agent should meet the strongest, most concrete first.
    g.items.sort((a, b) => b.rating - a.rating || (a.kind === "code" ? -1 : 1));
  }
  return groups.filter((g) => g.items.length > 0);
}

export interface BuildInput {
  goal: string;
  features: Feature[];
  bots: Bot[];
  ideas: Idea[];
}

const fence = (lang: string, code: string) => "```" + lang + "\n" + code.trim() + "\n```";

export function buildPrompt({ goal, features, bots, ideas }: BuildInput): string {
  const out: string[] = [];
  const conflicts = detectConflicts(features);

  out.push("# Expert Advisor build");
  out.push("");
  out.push(
    goal.trim()
      ? goal.trim()
      : "Build one MetaTrader Expert Advisor from the features below. They were taken out of working "
        + "bots and kept because each one earns its place; the job is to combine them without any of "
        + "them quietly overriding another.",
  );
  out.push("");
  out.push(
    "Assembled in Expert Advisor World. "
      + `${features.length} feature${features.length === 1 ? "" : "s"}`
      + (bots.length ? `, ${bots.length} reference bot${bots.length === 1 ? "" : "s"}` : "")
      + (ideas.length ? `, ${ideas.length} open idea${ideas.length === 1 ? "" : "s"}` : "")
      + ".",
  );

  // --- contradictions, first and in words ---------------------------------
  if (conflicts.length > 0) {
    out.push("");
    out.push("## Resolve these before writing any code");
    out.push("");
    out.push(
      `${conflicts.length} contradiction${conflicts.length === 1 ? "" : "s"} between the drafted `
        + "features. Each one is a rule that will be implemented twice and obeyed once. Decide which "
        + "way it goes, in the spec, before a line is written.",
    );
    conflicts.forEach((c, i) => {
      out.push("");
      out.push(`### ${i + 1}. ${c.rule.a} vs ${c.rule.b}`);
      out.push("");
      out.push(`**Carried by:** ${c.left.map((f) => f.title).join(", ")} — against — `
        + `${c.right.map((f) => f.title).join(", ")}`);
      out.push("");
      out.push(c.rule.why);
      out.push("");
      out.push(`**The reconciling move:** ${c.rule.resolve}`);
    });
  }

  // --- reference bots ------------------------------------------------------
  if (bots.length > 0) {
    out.push("");
    out.push("## Reference bots");
    out.push("");
    out.push("Where this material came from, and what each one got wrong — carried along so the same "
      + "mistake is not rebuilt.");
    for (const b of bots) {
      out.push("");
      out.push(`### ${b.name} — ${STRATEGY_LABEL[b.strategy]} (${PLATFORM_LABEL[b.platform]})`);
      out.push("");
      out.push(`**What it does:** ${b.how}`);
      if (b.weakness) out.push(`\n**How it fails:** ${b.weakness}`);
      if (b.requires) out.push(`\n**Requires:** ${b.requires}`);
      if (b.measured) out.push(`\n**Measured:** ${b.measured}`);
    }
  }

  // --- the features themselves --------------------------------------------
  out.push("");
  out.push("## Features, in build order");
  out.push("");
  out.push(
    "The order is the instruction. Governing rules are implemented first and are not filters applied "
      + "to a decision already taken; the risk floor is checked before a signal is evaluated, not after.",
  );

  for (const group of orderFeatures(features)) {
    out.push("");
    out.push(`### ${group.label}`);
    for (const f of group.items) {
      out.push("");
      out.push(`#### ${f.title}`);
      out.push("");
      out.push(f.summary);
      if (f.takenFrom) {
        out.push("");
        out.push(`*Taken from: ${f.takenFrom}*`);
      }
      if (f.spec.trim()) {
        out.push("");
        out.push(f.spec.trim());
      }
      if (f.kind === "code" && f.code.trim()) {
        out.push("");
        out.push("Reference implementation — correct on a live server, including the stop and freeze "
          + "level handling. Adapt the names, keep the guards:");
        out.push("");
        out.push(fence(f.lang, f.code));
      }
    }
  }

  // --- open questions ------------------------------------------------------
  if (ideas.length > 0) {
    out.push("");
    out.push("## Open questions");
    out.push("");
    out.push("Not specified yet. Do not invent answers to these — flag them and carry on.");
    for (const i of ideas) {
      out.push("");
      out.push(`### ${i.title}`);
      out.push("");
      out.push(i.body);
    }
  }

  out.push("");
  out.push("---");
  out.push("");
  out.push(
    "Every position must have, at the moment it opens, a known worst case in account currency. If the "
      + "EA cannot state what a position costs when it is wrong, it does not open it.",
  );
  out.push("");

  return out.join("\n");
}
