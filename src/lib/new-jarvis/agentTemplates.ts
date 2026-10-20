// ---------------------------------------------------------------------------
// Starting points for a 24/7 agent, and Felix's intake for one.
//
// Creating an agent is a Felix intake, not a form: end goal first, then where
// it works, then how an outside judge will know it worked (the scorecard),
// then whether it should keep raising the bar, then what it must ask before
// doing. `draftMission` turns those answers into the brief every step reads —
// with no AI at all, so it works offline — and the prompt enhancer
// (/api/new-jarvis/enhance) sharpens it when a model is configured.
// ---------------------------------------------------------------------------

import type { Criterion, RiskKind, Runner } from "./agents";
import { ALL_RISKS, RISK_LABEL } from "./agents";

export type DraftCriterion = Partial<Criterion> & { label: string };

export interface AgentTemplate {
  id: string;
  name: string;
  /** One line on the card. */
  blurb: string;
  glyph: string;
  goal: string;
  workspace: string;
  scorecard: DraftCriterion[];
  askBefore: RiskKind[];
  /** Where it runs best: website (free, research/writing) or the VPS (code, MT4). */
  runner: Runner;
  /** Said on the template card when a goal the owner might type is unsafe as typed. */
  caution?: string;
}

export const WORKSPACES = [
  "EA World (MT4 bots)",
  "Jarvis hub repo",
  "A client website",
  "The web (research)",
] as const;

export const AGENT_TEMPLATES: AgentTemplate[] = [
  {
    id: "ea-hft-hunter",
    name: "HFT Hunter",
    glyph: "◆",
    blurb: "Finds, rebuilds and backtests HFT / scalping EAs in EA World, then forward-tests the survivors on demo.",
    goal:
      "Use my EA World app to find and backtest HFT / scalping Expert Advisors (starting with my HFT Secret rebuilds), tune them on realistic spreads and slippage, and keep only the ones that survive data they were not tuned on. Forward-test survivors on a demo account during New York hours and rank them by return against drawdown.",
    workspace: "EA World (MT4 bots)",
    scorecard: [
      { label: "Monthly return, out-of-sample", target: 5, better: "higher", unit: "%" },
      { label: "Max drawdown", target: 15, better: "lower", unit: "%" },
      { label: "Profit factor, out-of-sample", target: 1.5, better: "higher", unit: "" },
      { label: "Trades in the test", target: 300, better: "higher", unit: "trades" },
      { label: "Demo forward-test days", target: 10, better: "higher", unit: "days" },
    ],
    askBefore: ["money", "accounts", "live-trading", "delete"],
    runner: "vps",
    caution:
      "Targets like 10% a day compound to billions in a year — an agent told to hit that will overfit a backtest to get there. This scorecard is ambitious but survivable, and over-achieve keeps raising it.",
  },
  {
    id: "jarvis-self-improve",
    name: "Jarvis Improver",
    glyph: "✦",
    blurb: "Works your Improvements and site errors through super-board: one card, one fix, tests green, you approve the merge.",
    goal:
      "Make Jarvis crash-free and easier for users. Work the logged site errors and the Improvements list one at a time through super-board (software-factory), with a test for every fix. Never merge without my approval.",
    workspace: "Jarvis hub repo",
    scorecard: [
      { label: "Logged crashes in the last 7 days", target: 0, better: "lower", unit: "crashes" },
      { label: "Test suite passing", target: 1, better: "higher", unit: "check" },
      { label: "Fixes ready for your review", target: 3, better: "higher", unit: "PRs" },
    ],
    askBefore: ["publish", "delete", "money"],
    runner: "vps",
  },
  {
    id: "client-site-growth",
    name: "Site Grower",
    glyph: "▲",
    blurb: "Takes one client site and pushes its speed, SEO and conversions up, measured every step.",
    goal:
      "Improve one of my client websites: faster on phones, ranking for local searches, and more calls or bookings. Measure every change with Lighthouse and the site's own numbers; stage changes for my approval before anything goes live.",
    workspace: "A client website",
    scorecard: [
      { label: "Lighthouse performance (mobile)", target: 90, better: "higher", unit: "" },
      { label: "Lighthouse SEO", target: 95, better: "higher", unit: "" },
      { label: "Largest contentful paint", target: 2.5, better: "lower", unit: "s" },
    ],
    askBefore: ["publish", "money", "accounts", "delete"],
    runner: "vps",
  },
  {
    id: "research-scout",
    name: "Research Scout",
    glyph: "◎",
    blurb: "Keeps digging on one question and writes up only what it can cite.",
    goal: "Research one question for me continuously and keep a cited write-up current: new sources, what changed, what it means for me.",
    workspace: "The web (research)",
    scorecard: [
      { label: "Distinct cited sources", target: 15, better: "higher", unit: "sources" },
      { label: "Claims without a source", target: 0, better: "lower", unit: "claims" },
    ],
    askBefore: ["money", "accounts", "publish"],
    runner: "cloud",
  },
  {
    id: "lead-finder",
    name: "Lead Finder",
    glyph: "✚",
    blurb: "Finds local businesses that need a better website, with why and how to reach them. Runs free on your website.",
    goal:
      "Find small businesses around Columbus, Ohio whose websites are outdated, slow or missing, and build a list I can pitch: business name, what is wrong with their site, and their public contact page. Only public information.",
    workspace: "The web (research)",
    scorecard: [
      { label: "Qualified leads with a reason", target: 20, better: "higher", unit: "leads" },
      { label: "Leads without a source link", target: 0, better: "lower", unit: "leads" },
    ],
    askBefore: ["money", "accounts", "publish"],
    runner: "cloud",
  },
];

/** The intake, in Felix's order. Every question is optional except the goal. */
export const AGENT_QUESTIONS = {
  beyond: {
    label: "The goal beyond the goal",
    hint: "If this works, what does it change for you?",
    options: ["Income while I sleep", "Saves me hours every week", "Better product for my users", "I learn what actually works"],
  },
  judge: {
    label: "Who decides it worked",
    hint: "Felix rule 5 — never the agent grading itself.",
    options: ["Backtests & reports it runs", "Tests and logged errors", "Lighthouse / analytics numbers", "Sources it can cite"],
  },
} as const;

export interface MissionAnswers {
  goal: string;
  workspace: string;
  beyond?: string;
  judge?: string;
  scorecard: DraftCriterion[];
  overachieve: boolean;
  askBefore: RiskKind[];
}

/**
 * The brief every step reads, built from the answers with no model.
 * Structured the way the prompt enhancer writes them (XML parts, goal and the
 * why first, success criteria last), so the enhanced version is a refinement
 * of this, not a different document.
 */
export function draftMission(a: MissionAnswers): string {
  const bar = a.scorecard
    .filter((c) => c.label.trim())
    .map((c) => {
      const unit = c.unit === "check" ? "" : c.unit ? ` ${c.unit}` : "";
      const dir = c.unit === "check" ? "must be yes" : `${c.better === "lower" ? "at most" : "at least"} ${c.target ?? 0}${unit}`;
      return `- ${c.label}: ${dir}`;
    })
    .join("\n");
  const asks = ALL_RISKS.filter((r) => a.askBefore.includes(r)).map((r) => RISK_LABEL[r].toLowerCase());
  return [
    "<goal>",
    a.goal.trim(),
    a.beyond ? `Why it matters: ${a.beyond}.` : null,
    "</goal>",
    "",
    "<context>",
    `You work in: ${a.workspace}. You run as a 24/7 agent on the owner's VPS through Claude Code, one step at a time, with your notes carried between steps. The owner checks in from Jarvis on their phone.`,
    "</context>",
    "",
    "<standard>",
    "Work like a top commercial team would: plan with the felix skill (end goal first, raise the bar), write any hand-off prompt with prompt-enhancer, and run every code change through software-factory (super-board) with tests. Better, not bigger — every step should move a scorecard line.",
    "</standard>",
    "",
    "<constraints>",
    asks.length ? `Ask the owner before ${asks.join(", ")}.` : "Act freely; nothing needs approval.",
    "Never fake a measurement. If something you need is missing (data, access, a tool), say exactly what and what it would unlock.",
    "</constraints>",
    "",
    "<success_criteria>",
    a.judge ? `Judged by: ${a.judge}.` : null,
    bar,
    a.overachieve
      ? "When every line passes, the bar rises 10% and you keep going — treat each new bar as reachable."
      : "When every line passes, the job is done.",
    "Report honestly against these with real numbers every step.",
    "</success_criteria>",
  ]
    .filter((l): l is string => l !== null)
    .join("\n")
    .trim();
}

/**
 * Turn the enhancer's acceptance lines into extra yes/no scorecard lines,
 * skipping any that just restate a line already there.
 */
export function checksFrom(acceptance: string[], existing: DraftCriterion[]): DraftCriterion[] {
  const have = existing.map((c) => c.label.toLowerCase());
  return acceptance
    .map((s) => s.trim().replace(/\.$/, ""))
    .filter((s) => s.length > 6 && s.length <= 120)
    .filter((s) => !have.some((h) => h && (s.toLowerCase().includes(h) || h.includes(s.toLowerCase()))))
    .slice(0, 3)
    .map((label) => ({ label, target: 1, better: "higher" as const, unit: "check" }));
}
