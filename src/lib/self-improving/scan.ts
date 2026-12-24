// ---------------------------------------------------------------------------
// The scanner — the part that is always looking.
//
// Pure. No network, no clock of its own, no model. It takes facts that are
// already in the repo and in the owner's account, and it returns the
// improvements those facts imply. That is what makes "always looking" true
// rather than a promise: every page load rescans for free, so an improvement
// the code has since fixed disappears without anyone marking it done, and a
// new crash shows up as a card the moment it is logged.
//
// A model is never needed to find these. `deepen` (the AI pass) adds ideas on
// top; it is not the floor.
//
// Every rule below answers three questions, or it does not belong here:
//   - what exactly was measured?           (evidence)
//   - how sure are we it is real?          (confidence)
//   - what would the first move be?        (firstStep)
// ---------------------------------------------------------------------------

import { improvementId, type Improvement, type ImproveKind } from "./types";

/**
 * Everything the scanner knows about one app, boiled down from its record
 * (docs/apps/<slug>.md → app-records.json), the shipped-edit log, the crash
 * log and the two queues. Built by `facts.ts` so the rules stay testable.
 */
export interface AppFacts {
  slug: string;
  title: string;
  category: string;
  /** YYYY-MM-DD the record was last checked against the app, or null. */
  reviewed: string | null;
  /** Things the owner wrote down as wanted, from the record's Requested list. */
  requested: string[];
  features: string[];
  mustKeep: string[];
  /** Counted from the record's generated "From the code" half. */
  tests: number;
  api: number;
  /** Routes that hold data: a table or a server document. */
  tables: number;
  policies: number;
  signIn: number;
  /** How many changes have ever shipped to this app. */
  editCount: number;
  /** YYYY-MM-DD of the newest shipped change, or null. */
  lastEdit: string | null;
  /** Changes shipped after the record was last reviewed. */
  editsSinceReview: number;
  /** Unresolved entries in the crash log whose pages belong to this app. */
  crashes: number;
  /** The same crashes weighed — see `crashFactsBySlug`. Absent on old callers. */
  crashUrgent?: number;
  crashFresh?: number;
  deadControls?: number;
  worstCrash?: { id: string; message: string; kind: string; count: number; why: string[]; isNew: boolean };
  /** Rows sitting in this app's In Queue folder. */
  queueOpen: number;
  /** 24/7 tasks for this app that failed or are stuck waiting on the owner. */
  queueStuck: number;
}

export interface ScanInput {
  apps: AppFacts[];
  /** Today, so "90 days quiet" is measured and not guessed. */
  now: Date;
}

const day = 86_400_000;

/** Whole days between two YYYY-MM-DD dates (or null when either is missing). */
export function daysSince(date: string | null, now: Date): number | null {
  if (!date) return null;
  const then = Date.parse(`${date}T12:00:00.000Z`);
  if (Number.isNaN(then)) return null;
  return Math.max(0, Math.floor((now.getTime() - then) / day));
}

/** An app is "quiet" once this long has passed with nothing shipped. */
export const QUIET_DAYS = 90;
/** A record is "behind" once this many changes shipped after its review date. */
export const BEHIND_EDITS = 5;

function make(
  app: AppFacts,
  kind: ImproveKind,
  title: string,
  parts: {
    why: string;
    firstStep: string;
    effort: Improvement["effort"];
    confidence: number;
    evidence: string[];
    prompt: string;
  },
  now: Date,
): Improvement {
  return {
    id: improvementId(kind, app.slug, title),
    slug: app.slug,
    app: app.title,
    kind,
    title,
    why: parts.why,
    firstStep: parts.firstStep,
    effort: parts.effort,
    confidence: parts.confidence,
    evidence: parts.evidence,
    prompt: parts.prompt,
    source: "scan",
    at: now.toISOString(),
  };
}

// --- the rules ---------------------------------------------------------------

/**
 * One app's improvements.
 *
 * Ordered inside the app by how much the owner would care: things they
 * already asked for, then things that are broken, then things that are
 * risky, then housekeeping.
 */
export function scanApp(app: AppFacts, now: Date): Improvement[] {
  const out: Improvement[] = [];
  const quiet = daysSince(app.lastEdit, now);

  // 1. The owner wrote it down and it is still not built. Nothing beats this.
  for (const want of app.requested.slice(0, 8)) {
    const line = want.replace(/\s+/g, " ").trim();
    if (line.length < 4) continue;
    out.push(
      make(
        app,
        "requested",
        line.length > 110 ? `${line.slice(0, 107)}…` : line,
        {
          why: `You wrote this down for ${app.title} and it has not shipped yet. It is the only kind of idea here you have already approved once.`,
          firstStep: `Open docs/apps/${app.slug}.md, read the Requested list, and build this one.`,
          effort: line.length > 90 ? "a session" : "hours",
          confidence: 95,
          evidence: [`docs/apps/${app.slug}.md › Requested: "${line.slice(0, 180)}"`],
          prompt: `${app.title}: ${line}\n\nThis is from the app record's Requested list. Build it, then move the line out of Requested into Features and set "Record reviewed:" to today.`,
        },
        now,
      ),
    );
  }

  // 2. It is crashing and the log has been sitting there. The weighed facts
  //    say WHICH one to start with and why, so this is a fix list and not a
  //    count (owner, 2026-12-24: "things need to be identified and fixed
  //    quickly"). Old callers that pass only `crashes` still get the count.
  if (app.crashes > 0) {
    const worst = app.worstCrash;
    const fresh = app.crashFresh ?? 0;
    const urgent = app.crashUrgent ?? 0;
    out.push(
      make(
        app,
        "crash",
        fresh > 0
          ? `Fix what this deploy broke in ${app.title}`
          : `Fix the ${app.crashes} unfixed crash${app.crashes === 1 ? "" : "es"} in ${app.title}`,
        {
          why: [
            `The crash log is holding ${app.crashes} error${app.crashes === 1 ? "" : "s"} from this app that nobody has marked fixed.`,
            fresh > 0 ? `${fresh} of them arrived with the deploy that is live right now, so a single commit caused them.` : "",
            urgent > 0 && fresh === 0 ? `${urgent} ${urgent === 1 ? "is" : "are"} hitting people today.` : "",
            worst ? `The worst is: ${worst.message.slice(0, 160)}` : "Every one of them is something a real visit hit.",
          ]
            .filter(Boolean)
            .join(" "),
          firstStep: worst
            ? `Start with "${worst.message.slice(0, 80)}" — ${worst.why.join(", ")}. Reproduce it, fix the cause, mark it resolved.`
            : "Read the entries in Jarvis › Site errors, reproduce the top one, fix it, then mark it resolved.",
          effort: app.crashes > 3 ? "a session" : "hours",
          confidence: fresh > 0 ? 97 : 90,
          evidence: [
            `Site errors: ${app.crashes} unresolved entr${app.crashes === 1 ? "y" : "ies"} on this app's pages`,
            worst ? `Worst (${worst.kind}, ${worst.count}×): ${worst.message.slice(0, 180)}` : "",
            fresh > 0 ? `${fresh} first seen on the live deploy` : "",
          ].filter(Boolean),
          prompt: `${app.title}: fix the crashes in the site-error log.\n\nRead them with the site_errors connector tool first — do not ask me what broke. They are ranked: take the worst one first${worst ? ` (${worst.message.slice(0, 120)})` : ""}.${fresh > 0 ? " At least one is NEW since the live deploy — find the commit that brought it and start there." : ""} Fix the root cause of each, add the test that would have caught it, then mark the entries resolved.`,
        },
        now,
      ),
    );
  }

  // 2b. Controls that were pressed and did nothing. No crash, no 500 — the
  //     failure the owner could never report, now logged by itself.
  if ((app.deadControls ?? 0) > 0) {
    const n = app.deadControls!;
    out.push(
      make(
        app,
        "crash",
        `${n} control${n === 1 ? "" : "s"} in ${app.title} do${n === 1 ? "es" : ""} nothing when pressed`,
        {
          why: `Someone pressed ${n === 1 ? "a button" : "these"} and the page did not navigate, draw anything, start a request or say a word. Nothing threw, so this would never have shown up as a crash.`,
          firstStep: "Open the entries in Jarvis › Site errors — each names the words on the control and the page it is on — press it yourself, and wire it up or take it away.",
          effort: n > 2 ? "a session" : "hours",
          confidence: 85,
          evidence: [`Site errors: ${n} "dead control" entr${n === 1 ? "y" : "ies"} on this app's pages`],
          prompt: `${app.title}: ${n} control${n === 1 ? "" : "s"} do nothing when pressed.\n\nCall the site_errors connector tool and read the entries of kind "dead" — each one names the words on the control and the page. Press each one on the live site, then either make it do the obvious thing or remove it. A control that cannot work yet must say so on screen, never stay silent.`,
        },
        now,
      ),
    );
  }

  // 3. Data with nothing guarding it.
  if (app.tables > 0 && app.policies === 0) {
    out.push(
      make(
        app,
        "security",
        `Put row-level security on ${app.title}'s ${app.tables} table${app.tables === 1 ? "" : "s"}`,
        {
          why: "Its tables have no row-level policy, so whether one account can read another's rows depends entirely on the route code being right every single time.",
          firstStep: "Add an RLS policy per table keyed on the owner's user id, then re-run the app's own tests.",
          effort: "hours",
          confidence: 80,
          evidence: [`${app.slug} record › From the code: ${app.tables} table${app.tables === 1 ? "" : "s"}, 0 policies`],
          prompt: `${app.title}: its tables have no row-level security policies. Add one per table keyed on the account, check every route still works, and update the app record.`,
        },
        now,
      ),
    );
  }
  if (app.api > 0 && app.signIn === 0 && (app.tables > 0 || app.policies > 0)) {
    out.push(
      make(
        app,
        "security",
        `Check who can call ${app.title}'s ${app.api} route${app.api === 1 ? "" : "s"}`,
        {
          why: "It has routes that touch stored data and the record found no sign-in check in any of them. Either one is missing or the record cannot see it — both are worth five minutes.",
          firstStep: "Read each route and confirm it resolves an account before it touches data.",
          effort: "minutes",
          confidence: 65,
          evidence: [`${app.slug} record › From the code: ${app.api} route${app.api === 1 ? "" : "s"}, 0 sign-in checks, ${app.tables} table${app.tables === 1 ? "" : "s"}`],
          prompt: `${app.title}: the app record shows routes that touch data with no sign-in check found. Audit each route, add the check where it is missing, and update the record.`,
        },
        now,
      ),
    );
  }

  // 4. Server routes with no test at all.
  if (app.tests === 0 && app.api > 0) {
    out.push(
      make(
        app,
        "tests",
        `Write the first test for ${app.title}`,
        {
          why: `It ships ${app.api} server route${app.api === 1 ? "" : "s"} and has no test file, so every change to it is checked by hand or not at all.`,
          firstStep: "Pull the route's decision-making into a pure function and test that, the way the other apps here do.",
          effort: "hours",
          confidence: 85,
          evidence: [`${app.slug} record › From the code: ${app.api} route${app.api === 1 ? "" : "s"}, 0 tests`],
          prompt: `${app.title}: it has no tests. Move its logic into pure functions under src/lib/, write a *.test.ts next to them covering the real decisions, and make sure npm run verify stays green.`,
        },
        now,
      ),
    );
  }

  // 5. The record no longer describes the app.
  if (app.editsSinceReview >= BEHIND_EDITS) {
    out.push(
      make(
        app,
        "record",
        `Catch ${app.title}'s record up on ${app.editsSinceReview} changes`,
        {
          why: "Its record is what the next session reads before touching the app. Once it is this far behind, that session starts from a description of an app that no longer exists.",
          firstStep: `npm run change-it -- ${app.slug} "review the record" and work through the edits since the review date.`,
          effort: "minutes",
          confidence: 90,
          evidence: [
            app.reviewed
              ? `Record reviewed ${app.reviewed}; ${app.editsSinceReview} changes shipped since`
              : `Record has never been reviewed; ${app.editsSinceReview} changes shipped`,
          ],
          prompt: `${app.title}: the app record is ${app.editsSinceReview} edits behind. Read the edits since the review date, fold them into Features and Must keep working, set "Record reviewed:" to today, then npm run apps:records.`,
        },
        now,
      ),
    );
  }

  // 6. Open work, nothing shipped for a season.
  if (quiet !== null && quiet >= QUIET_DAYS && (app.requested.length > 0 || app.queueOpen > 0)) {
    out.push(
      make(
        app,
        "quiet",
        `Pick ${app.title} back up — ${quiet} days quiet with work still open`,
        {
          why: `Nothing has shipped to it since ${app.lastEdit}, but ${app.requested.length ? `${app.requested.length} request${app.requested.length === 1 ? " is" : "s are"} written down` : ""}${app.requested.length && app.queueOpen ? " and " : ""}${app.queueOpen ? `${app.queueOpen} row${app.queueOpen === 1 ? " sits" : "s sit"} in its queue` : ""}. It was not finished, it was paused.`,
          firstStep: "Read the app's record, pick the smallest open item, and ship that one.",
          effort: "a session",
          confidence: 70,
          evidence: [
            `Last shipped change: ${app.lastEdit} (${quiet} days ago)`,
            app.requested.length ? `${app.requested.length} item${app.requested.length === 1 ? "" : "s"} in Requested` : `${app.queueOpen} row${app.queueOpen === 1 ? "" : "s"} in In Queue`,
          ],
          prompt: `${app.title} has had nothing shipped for ${quiet} days while work is still open. Read its record, choose the highest-value open item, build it, and update the record.`,
        },
        now,
      ),
    );
  }

  // 7. A 24/7 task for it is stuck.
  if (app.queueStuck > 0) {
    out.push(
      make(
        app,
        "queue",
        `Clear ${app.queueStuck} stuck 24/7 task${app.queueStuck === 1 ? "" : "s"} on ${app.title}`,
        {
          why: "A task that failed or is waiting on you is not working for you. Until it moves, whatever it was meant to keep watch on is unwatched.",
          firstStep: "Open the 24/7 Queue below, read the error or the question, and answer or retry it.",
          effort: "minutes",
          confidence: 95,
          evidence: [`24/7 Queue: ${app.queueStuck} task${app.queueStuck === 1 ? "" : "s"} failed or waiting on you`],
          prompt: `${app.title}: ${app.queueStuck} of its 24/7 tasks failed or are waiting. Read the last error, fix the cause rather than just retrying, and get them running again.`,
        },
        now,
      ),
    );
  }

  return out;
}

const KIND_RANK: Record<ImproveKind, number> = {
  requested: 0,
  crash: 1,
  queue: 2,
  security: 3,
  tests: 4,
  record: 5,
  quiet: 6,
  owner: 7,
  jarvis: 8,
};

/**
 * Every app scanned, strongest first.
 *
 * Confidence leads, because a page that asks for a yes/no should put the
 * things it is sure about where the owner's eyes already are.
 */
export function scan(input: ScanInput): Improvement[] {
  const out: Improvement[] = [];
  for (const app of input.apps) out.push(...scanApp(app, input.now));
  return sortImprovements(out);
}

export function sortImprovements(list: Improvement[]): Improvement[] {
  return [...list].sort(
    (a, b) =>
      b.confidence - a.confidence ||
      KIND_RANK[a.kind] - KIND_RANK[b.kind] ||
      a.app.localeCompare(b.app) ||
      a.title.localeCompare(b.title),
  );
}

// --- what the page says it is doing -------------------------------------------

export interface ScanSummary {
  /** Apps looked at. */
  apps: number;
  /** Improvements found, before the owner's decisions are applied. */
  found: number;
  /** Signals the scan actually had to read. */
  signals: { label: string; n: number }[];
}

export function summarize(apps: AppFacts[], found: Improvement[]): ScanSummary {
  const sum = (pick: (a: AppFacts) => number) => apps.reduce((n, a) => n + pick(a), 0);
  return {
    apps: apps.length,
    found: found.length,
    signals: [
      { label: "shipped changes", n: sum((a) => a.editCount) },
      { label: "written-down requests", n: sum((a) => a.requested.length) },
      { label: "unfixed crashes", n: sum((a) => a.crashes) },
      { label: "queue rows", n: sum((a) => a.queueOpen + a.queueStuck) },
    ].filter((s) => s.n > 0),
  };
}
