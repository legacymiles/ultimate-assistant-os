#!/usr/bin/env node
// mockup-gate — the boards are ENFORCED, not requested.
//
// Why this exists, in the owner's words (2026-12-26): "i still am not getting
// mockups, and user page flows like im supposed to. they only come in sometimes."
//
// They were right, and the reason was measurable. On 2026-12-24 the rule went
// into the global CLAUDE.md, into four skills, and into `board.mjs --check`.
// The next day's builds produced ZERO boards. Meanwhile the build-checklist
// line appeared in every single turn -- because it is a hook. Prose asks the
// model to remember; a hook does not care whether it did.
//
// So this runs in two halves:
//
//   prompt  (UserPromptSubmit)  decides whether THIS request is a build or a
//                               visual edit, and arms the gate for the session.
//                               It also prints a line, so the gate is visible
//                               rather than silent.
//   tool    (PreToolUse Write|Edit)  blocks the first write to a page, screen,
//                               component or stylesheet until a board has
//                               really been delivered to the owner.
//
// Deliberately narrow, because a gate that blocks ordinary work gets switched
// off within a day:
//   - only arms on CREATION and LOOK words, never on "fix", "broken", "error"
//   - never blocks lib/, api/, tests, scripts, docs, migrations -- which is
//     also the correct build order: the data layer does not wait for a board
//   - never blocks the board's own files
//   - any internal error exits 0 and blocks nothing
//
// Escape hatch, with a reason written down:  board.mjs <dir> --skip "<why>"
// Turn it off:  remove its two lines from ~/.claude/settings.json.

import fs from "node:fs";
import path from "node:path";
import { homedir } from "node:os";

const STATE_DIR = process.env.MOCKUP_GATE_STATE || path.join(homedir(), ".claude", "state", "mockup-gate");
const DELIVERIES = path.join(STATE_DIR, "deliveries.jsonl");

const mode = ["tool", "skill"].includes(process.argv[2]) ? process.argv[2] : "prompt";
const BRIEFS = path.join(STATE_DIR, "briefs.jsonl");

/** Design skills that may LEAD a build (house-standard §1). Read from the grammar. */
function leadSkills() {
  try {
    const g = JSON.parse(fs.readFileSync(path.join(path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, "$1")), "grammar.json"), "utf8"));
    return Object.keys(g.leads);
  } catch {
    return ["interactive-web-studio", "awwwards", "hallmark", "taste-skill", "cinematic-ui", "soft-skill", "minimalist-skill", "brutalist-skill"];
  }
}

/** Nothing this file does is worth breaking a turn over. */
function bail() {
  process.exit(0);
}

let input = {};
try {
  let raw = "";
  for await (const chunk of process.stdin) raw += chunk;
  input = JSON.parse(raw || "{}");
} catch {
  bail();
}

const sessionId = String(input.session_id || input.sessionId || "unknown").replace(/[^A-Za-z0-9_-]/g, "");
const stateFile = path.join(STATE_DIR, `${sessionId}.json`);

function readState() {
  try {
    return JSON.parse(fs.readFileSync(stateFile, "utf8"));
  } catch {
    return null;
  }
}
function writeState(s) {
  try {
    fs.mkdirSync(STATE_DIR, { recursive: true });
    fs.writeFileSync(stateFile, JSON.stringify(s, null, 1));
  } catch {
    /* A gate that cannot save its state must not break the turn; it just
       stops gating, which is the same as not being installed. */
  }
}

// ---------------------------------------------------------------------------
// Half one: does this request need boards?
// ---------------------------------------------------------------------------

/** Words that mean "something new, or a new look" -- the only things gated. */
const BUILD = [
  /\b(build|make|create|design|redesign|rebuild|revamp|restyle|reskin|re-?skin)\b[^.!?]{0,60}\b(app|site|website|page|pages|screen|screens|game|tool|dashboard|widget|landing|portal|studio|shop|store|portfolio|blog)\b/i,
  /\b(make|build|create)\s+me\s+(a|an|the)\b/i,
  /\bnew\s+(look|design|style|theme|layout)\b/i,
  /\b(make|made)\s+it\s+look\b/i,
  /\blook\s+like\s+(this|that|https?:)/i,
  /\bchange\s+the\s+(look|design|style|theme|layout|colou?rs?|font|typography|hero|header|footer|spacing)\b/i,
  /\badd\s+(a|an|another)\s+(page|screen|tab|section|view)\b/i,
  /\b(mock\s?ups?|style\s+board|page\s+board|bake-?off)\b/i,
  /\bmake\s+it\s+(cooler|nicer|prettier|better\s+looking|less\s+boring|more\s+\w+)\b/i,
];

/** The owner saying "do not stop to design" -- always wins. */
const EXPLICIT_SKIP = /\b(no\s+mock\s?ups?|just\s+do\s+it|just\s+show\s+me|quick\s+(one|fix|change|edit|version)|rough\s+(draft|version|one)|hot\s?fix|one-?liner)\b/i;

/**
 * Words that mean a short message is a repair or a deploy, not a look. Only for SHORT messages:
 * until 2026-12-30 one "test" or "error" anywhere in a 400-word app idea switched the gate off,
 * which is one of the two reasons boards "only come in sometimes" (the other: see mine()).
 */
const SHORT = 45;
const SKIP = [
  /\b(quick|quickly|rough|scratch)\b/i,
  /\b(fix|broken|breaks|error|errors|crash|crashes|failing|fails|bug|regression|typo|does\s*n[o']t\s+work|doing\s+nothing)\b/i,
  /\b(push|deploy|commit|merge|rebase|verify|test|tests)\b/i,
];

// ---------------------------------------------------------------------------
// Half zero (PostToolUse Skill): remember which skills were REALLY invoked.
// The owner, 2026-12-26: "this has to use a design skills from now on as an
// enforeced rule. every single time." Naming a skill in prose is not using it.
// ---------------------------------------------------------------------------
if (mode === "skill") {
  const name = String(input.tool_input?.skill || input.tool_input?.name || "").trim();
  if (!name) bail();
  const prev = readState() || { armed: false };
  const skills = [...(prev.skills || []), { name, at: new Date().toISOString() }].slice(-60);
  writeState({ ...prev, skills });
  bail();
}

if (mode === "prompt") {
  const prompt = String(input.prompt || "");
  if (!prompt.trim()) bail();
  // A background task finishing is not the owner asking for a screen.
  if (/^\s*(\[SYSTEM NOTIFICATION|<task-notification>)/.test(prompt)) bail();

  const short = prompt.trim().split(/\s+/).length <= SHORT;
  const skipped = EXPLICIT_SKIP.test(prompt) || (short && SKIP.some((re) => re.test(prompt)));
  const matched = BUILD.find((re) => re.test(prompt));

  if (skipped || !matched) {
    // Disarm: a session that was armed by an earlier message should not keep
    // blocking a later bug fix or deploy.
    const prev = readState();
    if (prev?.armed) writeState({ ...prev, armed: false, disarmedAt: new Date().toISOString() });
    bail();
  }

  const prev = readState();
  // "go with Bold, build it" after the boards were shown is the SAME build:
  // re-arming would demand a second board. Twelve hours is one build.
  const releasedAgo = prev?.releasedAt ? Date.now() - Date.parse(prev.releasedAt) : Infinity;
  if (!prev?.armed && releasedAgo < 12 * 3600e3) bail();
  if (prev?.armed) bail(); // already armed: keep the original time, say nothing twice

  writeState({
    ...(prev || {}),
    armed: true,
    at: new Date().toISOString(),
    cwd: String(input.cwd || process.cwd()),
    matched: String(prompt.match(matched)?.[0] || "").slice(0, 120),
  });

  process.stdout.write(
    JSON.stringify({
      hookSpecificOutput: {
        hookEventName: "UserPromptSubmit",
        additionalContext:
          "[mockup-gate] This request has a screen in it. PURPOSE BEFORE LOOK, in this order: " +
          "(A) `node ~/.claude/tools/mockup-gate/brief.mjs --start \"<the owner's words>\" --dir <project>/design` " +
          "- one command that works out what KIND of site this is, photographs real sites of that kind at " +
          "once (about 30 s, 1 s when cached) and writes a half-filled brief: the job, the screens that " +
          "kind needs, layouts, components, pictures and video. (B) Read the contact.jpg it names and " +
          "INVOKE the lead skill with the Skill tool, in the same turn. (C) Fill every blank and \"?\" and " +
          "pass `brief.mjs <brief.json>`. A stranger must know what the site is for in five seconds; a prop " +
          "world (paper, wallets, islands, toys) is refused where people come to work - the owner calls it " +
          "childish. (D) Three style directions as coded HTML, ONE SUBAGENT EACH in one message, using " +
          "~/.claude/tools/mockup-kit/kit.js for behaviour and real pictures, never blank boxes; then, once " +
          "picked, every page a user walks through, 3-5 screens per subagent. A board counts only once it is ON " +
          "THEIR SCREEN (SendUserFile, or published with the link given); record it with " +
          "`node ~/.claude/tools/dev-team/board.mjs <dir> --shown \"how you delivered it\"`. " +
          "src/lib, src/app/api, migrations, tests and scripts are NOT gated - build the data layer while " +
          "they review. After it is live, queue its pictures and video: `node tools/site-media/site-media.mjs " +
          "plan <brief.json> --site <slug>` in the plugins app. If this genuinely has nothing visible, say so " +
          "and run `board.mjs <dir> --skip \"<why>\"`.",
      },
    }),
  );
  process.exit(0);
}

// ---------------------------------------------------------------------------
// Half two: block the first write to anything with a screen in it.
// ---------------------------------------------------------------------------

const state = readState();
if (!state?.armed) bail();

const file = String(input.tool_input?.file_path || input.tool_input?.notebook_path || "");
if (!file) bail();
const p = file.replace(/\\/g, "/");

/** The board's own files, and everything the gate must never touch. */
const EXEMPT = [
  /\/(mockups?|design|boards?)\//i, // the boards themselves
  /\/board\.html$/i,
  /\/screens\.json$/i,
  /\/shown\.json$/i,
  /\.test\.(ts|tsx|js|jsx)$/i,
  /\/(node_modules|\.next|\.git|dist|build|out)\//,
  /\/(scripts|supabase|docs|tools|claude-home|\.claude)\//i,
  /\/src\/lib\//i, // logic, schema, access rules: build these first
  /\/src\/app\/api\//i, // routes: same
];

/** What has a screen in it. */
const GATED = [
  /\/src\/app\/.*\/(page|layout|template|loading|error|not-found)\.(tsx|jsx)$/i,
  /\/src\/components\/.*\.(tsx|jsx)$/i,
  /\.(css|scss)$/i,
];

if (EXEMPT.some((re) => re.test(p))) bail();
if (!GATED.some((re) => re.test(p))) bail();

/**
 * Is this receipt from THIS session? Several sessions run at once here, and the ledger is shared, so
 * matching on time alone let any other session's board open this one's gate. Receipts written before
 * 2026-12-30, or from a shell with no session id, carry none and still count by time.
 */
const mine = (e) => !e.session || String(e.session).replace(/[^A-Za-z0-9_-]/g, "") === sessionId;

/** A delivery recorded by board.mjs --shown / --skip after the gate was armed. */
function deliveredSince(iso) {
  try {
    const lines = fs.readFileSync(DELIVERIES, "utf8").trim().split(/\r?\n/).slice(-200);
    const since = Date.parse(iso);
    for (const line of lines) {
      try {
        const d = JSON.parse(line);
        if (Date.parse(d.at) >= since && mine(d)) return d;
      } catch {
        // One malformed line must not hide the receipts after it.
      }
    }
  } catch {
    // No deliveries file at all means nothing has ever been shown.
  }
  return null;
}

/** The newest brief that passed brief.mjs after the gate was armed. */
function briefSince(iso) {
  try {
    const since = Date.parse(iso);
    const lines = fs.readFileSync(BRIEFS, "utf8").trim().split(/\r?\n/).slice(-100).reverse();
    for (const line of lines) {
      try {
        const b = JSON.parse(line);
        if (Date.parse(b.at) >= since && mine(b)) return b;
      } catch {
        // A malformed line must not hide the briefs after it.
      }
    }
  } catch {
    // No briefs file means no brief has ever passed.
  }
  return null;
}

const rel0 = p.split("/").slice(-3).join("/");
const deny = (why) => {
  process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: why } }));
  process.exit(0);
};

// A brief or a board recorded for a design-less change (--skip) releases everything.
const skippedAll = deliveredSince(state.at);
if (!skippedAll?.skipped) {
  const leads = leadSkills();
  // Plugin skills arrive as "plugin:name"; match either form.
  const invoked = (state.skills || []).filter((s) => Date.parse(s.at) >= Date.parse(state.at) - 30 * 60e3).map((s) => s.name);
  const usedLead = invoked.filter((n) => leads.includes(n) || leads.includes(n.split(":").pop()));
  if (!usedLead.length) {
    deny(
      `Blocked by the design gate: ${rel0} has a screen in it, and no design skill has been invoked for this build ("${state.matched}").\n\n` +
      `The owner, 2026-12-26: "this has to use a design skills from now on as an enforeced rule. every single time … it has to think of which design skills will be best for the users request." Naming a skill in a sentence does not count - invoke it with the Skill tool.\n\n` +
      `  1. node ~/.claude/tools/mockup-gate/brief.mjs --start "<request>" --dir <project>/design - what is this site FOR, and what do real ones look like?\n` +
      `  2. Pick the lead that fits (node ~/.claude/tools/mockup-gate/brief.mjs --grammar lists them with what each is for) and INVOKE it, plus its specialists (animate, scroll-craft, promo-poster, webgl-trail-reveal, dataviz…).\n` +
      `  3. Then the brief (brief.mjs), then the boards.\n\n` +
      `src/lib, src/app/api, migrations, tests and scripts are not gated.`,
    );
  }
  const brief = briefSince(state.at);
  if (!brief) {
    deny(
      `Blocked by the design gate: ${rel0} has a screen in it, and there is no design brief for this build yet. Lead skill invoked: ${usedLead.join(", ")}.\n\n` +
      `The owner, 2026-12-26: "they need personality … every website has the same boring look with big blocks and tiles … it shouldnt have the exact same layout as before just square boring blocks with a new background color."\n\n` +
      `  node ~/.claude/tools/mockup-gate/brief.mjs --start "<the owner's words>" --dir <project>/design   (then fill every blank and "?")\n` +
      `  node ~/.claude/tools/mockup-gate/brief.mjs <project>/design/brief.json\n\n` +
      `It checks: what the site is for and where each thing that kind of site needs lives, three real sites like it that were really photographed, the pictures and moving pieces planned, the lead skill and why, a layout archetype that is not a card/tile grid, three directions on three different layouts, a signature moment, four+ registry components including a control, and eight axes that differ from the last three builds in ~/.claude/aios/design-bank.md.`,
    );
  }
  const briefLead = String(brief.lead || "");
  if (!usedLead.some((n) => n === briefLead || n.split(":").pop() === briefLead.split(":").pop())) {
    deny(
      `Blocked by the design gate: the brief says lead "${briefLead}", but that skill was never invoked in this session (invoked: ${usedLead.join(", ") || "none"}). Invoke ${briefLead} with the Skill tool, or rewrite the brief around the skill you used.`,
    );
  }
}

const delivered = skippedAll || deliveredSince(state.at);
if (delivered) {
  writeState({ ...state, armed: false, releasedBy: delivered, releasedAt: new Date().toISOString() });
  bail();
}

const rel = p.split("/").slice(-3).join("/");
process.stdout.write(
  JSON.stringify({
    hookSpecificOutput: {
      hookEventName: "PreToolUse",
      permissionDecision: "deny",
      permissionDecisionReason:
        `Blocked by the mockup gate: ${rel} has a screen in it, and the owner has not been shown a board yet ` +
        `for this request ("${state.matched}").\n\n` +
        `They asked for this on 2026-12-24 and again on 2026-12-26 ("i still am not getting mockups"), so it ` +
        `is not optional. Do this instead, now:\n` +
        `  1. Three coded style directions (As asked / Polished / Bold), one HTML page each, written in ` +
        `parallel from one tokens.css. Never an image model.\n` +
        `  2. Deliver them: SendUserFile the board, or publish it and give the link. A board.html on disk is ` +
        `NOT shown.\n` +
        `  3. node ~/.claude/tools/dev-team/board.mjs <dir> --shown "how you delivered it"\n` +
        `  4. Once they pick, EVERY page a user walks through as its own screen, same board, same receipt.\n\n` +
        `Not idle while they review: src/lib, src/app/api, migrations, tests and scripts are not gated, and ` +
        `the data layer is first anyway.\n` +
        `If this change genuinely has nothing visible, say so to the owner and record why: ` +
        `board.mjs <dir> --skip "<why>".`,
    },
  }),
);
process.exit(0);
