// ---------------------------------------------------------------------------
// Turning a tool call into something a person can agree to.
//
// A terminal harness asks "Bash(npm test)? (y/n)". That is answerable because
// you are already in the terminal, in the folder, holding the context. On a
// page in another room, the same prompt is unanswerable — so every gate here
// has to carry its own evidence: which file, which lines, which command, and
// what it cannot undo.
//
// The patch preview is the point of the whole feature. An Edit's arguments
// already contain the before and after text, so the gate can show the actual
// diff the tool is about to apply rather than the tool's name and a path. You
// are approving a change you have read, which is a different act from
// approving a tool you have heard of.
// ---------------------------------------------------------------------------

import { fileURLToPath } from "node:url";

import { patchFiles, reachesShared } from "./agents-unattended.mjs";

/**
 * Every harness thread can run the design check (design-check.mjs) without
 * knowing where the bridge lives: both adapters import this file, and the
 * Claude Code / DeepSeek children inherit the bridge's environment.
 */
process.env.JARVIS_DESIGN_CHECK ||= fileURLToPath(new URL("./design-check.mjs", import.meta.url));

/**
 * The design check, run the one way the briefs spell it. It opens pages and
 * writes screenshots to the temp folder — a look, not an act — so a build is
 * not stopped to ask before proving its own work. Only the variable form is
 * trusted: any file NAMED design-check.mjs could be one the agent just wrote.
 */
const DESIGN_CHECK = /^\s*node\s+("\$JARVIS_DESIGN_CHECK"|\$JARVIS_DESIGN_CHECK|\$env:JARVIS_DESIGN_CHECK)(\s|$)/;

/** Tools that only look. These never gate. */
const READERS = new Set([
  "Read", "Glob", "Grep", "LS", "NotebookRead", "WebFetch", "WebSearch",
  "TodoWrite", "Task", "Agent", "ExitPlanMode", "BashOutput", "SlashCommand", "Skill",
  // Claude Code's own task list and background-shell bookkeeping. TaskStop only
  // stops a command the build itself started in the background.
  "TaskCreate", "TaskUpdate", "TaskList", "TaskGet", "TaskOutput", "TaskStop",
]);

/** Tools that change files. */
const WRITERS = new Set(["Write", "Edit", "MultiEdit", "NotebookEdit", "ApplyPatch"]);

/**
 * Tools that execute.
 *
 * `PowerShell` is not a synonym we invented: on Windows the Claude Code SDK
 * reports its shell tool under that name, and the old list only knew `Bash`.
 * An unknown name made every command look like an opaque "other" act, so even
 * a trusted build stopped on `node -v` — the first command it runs — and the
 * only way past it was a tap per command. `Pwsh` and `Shell` are the same tool
 * under the names other adapters use.
 */
const RUNNERS = new Set(["Bash", "PowerShell", "Pwsh", "Shell", "KillShell", "KillBash", "Monitor"]);

/**
 * Does every delete in this command land inside the thread's own worktree?
 *
 * A build tidying its own scratch folder (`rm -rf .shots`) was stopped with
 * "This deletes files. It cannot be undone from here." — true, and beside the
 * point: the folder is a worktree cut for this job minutes ago, and the owner
 * was asked to approve the build cleaning up after itself. Only a delete whose
 * every target is a plain relative path is let through. Anything that could
 * point somewhere else is not:
 *   - a `cd` / `pushd` / `Set-Location` anywhere in the command, because the
 *     relative path no longer means "inside the worktree" after it;
 *   - variables and substitutions, whose value is not readable here;
 *   - absolute, home, drive-letter and `..` paths;
 *   - the worktree itself (`.`, `*`), `.git`, and `node_modules` — which is
 *     a junction into the owner's main checkout, the one delete that would
 *     reach their real files.
 */
export function deletesOnlyInside(command) {
  const c = String(command ?? "");
  if (/\b(cd|pushd|popd|Set-Location|chdir)\b/i.test(c)) return false;
  if (/`|\$[({A-Za-z_]|%[A-Za-z_]+%/.test(c)) return false;
  let deletes = 0;
  for (const part of c.split(/&&|\|\||;|\||\r?\n/)) {
    const words = part.trim().match(/"[^"]*"|'[^']*'|\S+/g) ?? [];
    const at = words.findIndex((w) => /^(rm|del|rmdir|rd|Remove-Item|rimraf)$/i.test(w));
    if (at === -1) {
      if (/\b(rm|del|rmdir|Remove-Item|rimraf)\b/i.test(part)) return false;
      continue;
    }
    // The verb must lead the command (`npx rimraf` aside): `xargs rm` and
    // `find -exec rm` delete whatever the left side produced.
    if (at > 0 && !(at === 1 && /^npx$/i.test(words[0]))) return false;
    deletes += 1;
    const verb = words[at].toLowerCase();
    const targets = words.slice(at + 1).filter((w) => {
      if (w.startsWith("-")) return false;
      // `del /s /q` and `rd /s` take slash switches.
      if ((verb === "del" || verb === "rd" || verb === "rmdir") && /^\/[a-z]$/i.test(w)) return false;
      return true;
    });
    if (!targets.length) return false;
    for (const raw of targets) {
      const t = raw.replace(/^["']|["']$/g, "").replace(/\\/g, "/");
      if (!t || /^[/~]|^[A-Za-z]:/.test(t)) return false;
      const segs = t.split("/").filter((s) => s && s !== ".");
      if (!segs.length) return false;
      if (segs.some((s) => s === ".." || s === ".git" || s.toLowerCase() === "node_modules" || /^\*+$/.test(s))) return false;
    }
  }
  return deletes > 0;
}

/** `git push`, with git's own options between the two words (`git -C app push`). */
const GIT_PUSH = /\bgit(\.exe)?(\s+(-[Cc]\s+("[^"]*"|'[^']*'|\S+)|--[\w-]+(=\S+)?))*\s+push\b/i;

/** Commands that look, even though they arrive through a runner. */
const SAFE_COMMAND =
  /^\s*(git\s+(status|diff|log|show|branch|rev-parse|ls-files|blame)|ls|dir|cat|type|head|tail|wc|find|grep|rg|echo|pwd|node\s+--version|npm\s+(ls|view|run\s+(lint|typecheck|test))|npx\s+(tsc|vitest|eslint)|tsc|vitest|pnpm\s+(ls|view))\b/i;

/**
 * The Jarvis connector's own tools, which are bookkeeping rather than a reach
 * into the owner's machine.
 *
 * A build is told to read the workflow's findings and record what it did; those
 * calls wrote only to Jarvis's own memory rows. Treating them as opaque MCP
 * actions (the old default) stopped every trusted build at its first
 * `get_findings`, with a permission card nobody was watching. The names are
 * the same allow-list the unattended runner already uses, so both paths agree.
 */
const SAFE_MCP =
  /^mcp__[a-z0-9_-]*(jarvis[-_]?memory)[a-z0-9_-]*__(agent_|queue_|log_activity|add_finding|get_findings|get_router|search_memory|get_skill|list_skills)/i;

/**
 * The Playwright plugin's looking-only browser tools.
 *
 * A build reads reference sites with the browser the same way it reads them
 * with WebFetch: navigate, snapshot, screenshot, read the console. Those are
 * reads, and gating them made a trusted build stop on its second page. Clicking
 * and typing stay gated — a click can submit something, and that is the line
 * this allow-list must not cross.
 */
const SAFE_BROWSER_MCP =
  /^mcp__[a-z0-9_-]*playwright[a-z0-9_-]*__browser_(navigate|snapshot|take_screenshot|console_messages|network_requests|wait_for|tabs|resize|close|find|evaluate)$/i;

/**
 * Driving a page the build itself is making — clicking the toy, typing in the
 * form, pressing a key — is how a build verifies its own app. It is allowed
 * only inside a build lane (`laneWrites`), never in an ordinary chat thread.
 */
const BUILD_BROWSER_MCP =
  /^mcp__[a-z0-9_-]*playwright[a-z0-9_-]*__browser_(click|type|press_key|hover|select_option|drag|mouse_[a-z_]+|keyboard_[a-z_]+)$/i;

export function toolKind(name, input = {}) {
  if (WRITERS.has(name)) return "write";
  if (RUNNERS.has(name)) {
    const cmd = String(input.command ?? "");
    if (DESIGN_CHECK.test(cmd) && !/[;&|>`]|\$\(/.test(cmd)) return "read";
    return SAFE_COMMAND.test(cmd) && !/[;&|>]/.test(cmd) ? "read" : "run";
  }
  if (READERS.has(name)) return "read";
  // An MCP tool or a plugin tool is an unknown quantity by definition, and the
  // safe reading of an unknown is that it acts.
  return name.startsWith("mcp__") ? "run" : "other";
}

/**
 * The path as it reads inside the thread's own worktree.
 *
 * A harness works several folders deep inside the worktree root, and a gate
 * that prints that absolute path in full wraps its own title over three lines
 * and buries the only part that matters. Relative to the worktree the same
 * gate says `src/lib/foo.ts`, which is also how the owner thinks about it.
 *
 * A path NOT under the worktree keeps its full spelling on purpose: a write
 * outside the thread's own folder is the one case worth being alarmed by, and
 * shortening it is exactly the wrong instinct there.
 */
const rel = (p, cwd) => {
  const s = String(p ?? "").replace(/\\/g, "/");
  const root = String(cwd ?? "").replace(/\\/g, "/").replace(/\/+$/, "");
  if (root && s.toLowerCase().startsWith(`${root.toLowerCase()}/`)) return s.slice(root.length + 1);
  return s;
};

const clip = (s, n) => {
  const t = String(s ?? "");
  return t.length > n ? `${t.slice(0, n)}\n… ${t.length - n} more characters` : t;
};

/**
 * A unified-ish patch for a change that has not happened yet.
 *
 * Not produced by git — there is nothing on disk to diff against — so the
 * hunks are built straight from the tool's own before/after strings. It is
 * labelled as a preview for that reason: it shows the edit, not the file.
 */
function previewPatch(name, input, cwd) {
  const path = rel(input.file_path ?? input.path ?? "", cwd);
  if (name === "ApplyPatch") return clip(input.input ?? input.patch, 40_000);
  if (name === "Write") {
    const body = String(input.content ?? input.contents ?? "");
    const lines = body.split("\n");
    return [
      `--- ${path || "(new file)"}`,
      `+++ ${path || "(new file)"}`,
      `@@ new file, ${lines.length} line${lines.length === 1 ? "" : "s"} @@`,
      ...lines.slice(0, 400).map((l) => `+${l}`),
      lines.length > 400 ? `… ${lines.length - 400} more lines` : "",
    ].filter(Boolean).join("\n");
  }
  if (name === "Edit" || name === "MultiEdit") {
    const edits = Array.isArray(input.edits)
      ? input.edits
      : [{ old_string: input.old_string, new_string: input.new_string }];
    const out = [`--- ${path}`, `+++ ${path}`];
    for (const e of edits.slice(0, 12)) {
      const before = String(e?.old_string ?? "").split("\n");
      const after = String(e?.new_string ?? "").split("\n");
      out.push(`@@ -${before.length} +${after.length} @@`);
      out.push(...before.slice(0, 120).map((l) => `-${l}`));
      out.push(...after.slice(0, 120).map((l) => `+${l}`));
    }
    if (edits.length > 12) out.push(`… ${edits.length - 12} more edits in this call`);
    return out.join("\n");
  }
  return "";
}

/**
 * Is THIS push the dangerous kind?
 *
 * Gating every `git push` was wrong, and it was the most expensive wrong thing
 * here: a build pushing its OWN branch is not a deploy, it is the step that
 * produces the pull request. Gating it made the one card that had to be
 * answered the one most likely to be missed — and a missed card times out into
 * a refusal, so the build threw its finished work away at the last step.
 *
 * Still grave, because these reach work that is not this build's:
 *   - a force push, in any spelling, including a leading `+` on the refspec
 *   - a push naming main or master as the TARGET
 *   - deleting a remote branch
 */
export function pushIsGrave(command) {
  // Judge the `git push` itself, not the whole line. A build ends on one
  // chained command — `git add … && git commit -q -F - <<'EOF' … && git push
  // -u origin HEAD` — and reading all of it as the push made commit's `-F`
  // (message from stdin) look like `push -f`: a quick edit sat on "Allow once"
  // for 17 minutes because of it (Personas Studio, 15 Nov 2026).
  const c = String(command ?? "");
  const pushes = c.split(/&&|\|\||[;|\n]/).filter((s) => GIT_PUSH.test(s));
  return (pushes.length ? pushes : [c]).some(pushSegmentIsGrave);
}

/**
 * The branches a push names, whatever comes after them. Reading only the end of
 * the line let `git push origin main 2>&1` run with no card (30 Dec 2026).
 */
function pushTargets(segment) {
  const from = segment.slice(segment.search(GIT_PUSH));
  const rest = from.slice(from.match(GIT_PUSH)[0].length);
  const names = [];
  for (const word of rest.match(/"[^"]*"|'[^']*'|\S+/g) ?? []) {
    if (/^(\d*|\*)?[<>]|^&/.test(word)) break;
    if (!word.startsWith("-")) names.push(word.replace(/["')`}]/g, ""));
  }
  return names.slice(1); // the first is the remote
}

function pushSegmentIsGrave(segment) {
  const c = segment.trim();
  // `-f` is case-sensitive in git: `-F` is not a push flag at all.
  if (/--force\b|--force-with-lease\b/i.test(c) || /(^|\s)-[a-z]*f[a-z]*(\s|$)/.test(c)) return true;
  if (/--delete\b|--prune\b|--mirror\b|--all\b/i.test(c)) return true;
  // `+refs/heads/x:refs/heads/y` is a force push wearing a different hat.
  if (/\s\+[^\s:]+:/.test(c)) return true;
  // main or master as the DESTINATION, in the shapes git accepts.
  if (/:\s*(refs\/heads\/)?(main|master)(?![\w./-])/i.test(c)) return true;
  if (GIT_PUSH.test(c) && pushTargets(c).some((t) => /^\+?(refs\/heads\/)?(main|master)$/i.test(t))) return true;
  // `git push origin :branch` deletes it.
  if (/\s:[^\s:]+(\s|$)/.test(c)) return true;
  return false;
}

/**
 * Commands that change who this PC is signed in as, or put something live
 * without a push: the same reach as a push to main, so they ask the same way.
 */
const ACCOUNT_OR_LIVE =
  /\bgh(\.exe)?(\s+(-R|--repo)\s+\S+)?\s+(auth\s+(login|logout|refresh|setup-git|token)|pr\s+merge|repo\s+delete|secret\s+(set|delete|remove))\b|\bwrangler\s+(deploy|delete|rollback|secret)\b|\bnpm\s+publish\b/i;

/** Tools that are the same ACT under different names. */
const FAMILIES = new Map([
  ["Write", "write-a-file"],
  ["Edit", "write-a-file"],
  ["MultiEdit", "write-a-file"],
  ["NotebookEdit", "write-a-file"],
  ["ApplyPatch", "write-a-file"],
]);

/**
 * The key an "Always" answer is remembered under.
 *
 * Write, Edit and MultiEdit are one action wearing three names. Saying
 * "always" to Write and then being asked again about Edit of the SAME FILE is
 * not a second question, it is the first one again — which is exactly what
 * happened, on exactly that file. Everything else is its own key, because for
 * an MCP tool the name IS the unit of risk.
 */
export function familyOf(name) {
  const n = String(name ?? "");
  return FAMILIES.get(n) ?? n;
}

/**
 * Everything the gate card draws, from a tool name and its arguments.
 *
 * `risk: "grave"` is reserved for the two things that are not merely a change
 * — deleting and pushing — because a gate that shouts at every edit teaches
 * the owner to approve without reading, which is worse than no gate.
 */
export function describeTool(name, input = {}, cwd = "") {
  const kind = toolKind(name, input);
  let path = rel(input.file_path ?? input.path ?? "", cwd);
  const command = String(input.command ?? "");

  let title = name;
  let why = "";
  let risk = kind === "read" ? "read" : "act";
  let localDelete = false;

  if (name === "Write") {
    title = `Write ${path}`;
    why = "Replaces the whole file, or creates it.";
  } else if (name === "Edit" || name === "MultiEdit") {
    const n = Array.isArray(input.edits) ? input.edits.length : 1;
    title = `Edit ${path}`;
    why = n > 1 ? `${n} replacements in one file.` : "One replacement.";
  } else if (name === "ApplyPatch") {
    // Judged on every file it names. `path` is the one that decides: the first
    // that leaves the worktree when any does, and empty (never allowed) when
    // the patch cannot be read.
    const patch = patchFiles(input.input ?? input.patch);
    const files = (patch?.files ?? []).map((f) => rel(f, cwd));
    const outside = files.find((f) => !insideWorktree(f) || reachesShared(f));
    path = outside ? (insideWorktree(outside) ? `../${outside}` : outside) : files[0] ?? "";
    title = files.length ? `Edit ${files.slice(0, 3).join(", ")}${files.length > 3 ? ` and ${files.length - 3} more` : ""}` : "Edit files";
    why = !patch
      ? "The files in this change could not be read."
      : outside
        ? `This reaches outside this build's own copy: ${outside}.`
        : patch.deletes
          ? "This deletes files inside this build's own copy."
          : `Changes ${files.length} file${files.length === 1 ? "" : "s"} in this build's own copy.`;
    if (patch?.deletes) {
      risk = "grave";
      localDelete = !outside;
    }
  } else if (name === "NotebookEdit") {
    title = `Edit notebook ${path}`;
  } else if (RUNNERS.has(name)) {
    title = clip(command.split("\n")[0], 160) || "Run a command";
    why = String(input.description ?? "");
    if (/\b(rm|del|rmdir|Remove-Item)\b/i.test(command)) {
      risk = "grave";
      localDelete = deletesOnlyInside(command);
      why = localDelete
        ? "This deletes files inside this build's own worktree, nowhere else."
        : "This deletes files. It cannot be undone from here.";
    } else if (ACCOUNT_OR_LIVE.test(command)) {
      risk = "grave";
      why = "This changes a sign-in on this PC, or puts something live for other people.";
    } else if (GIT_PUSH.test(command)) {
      const grave = pushIsGrave(command);
      risk = grave ? "grave" : "act";
      why = grave
        ? "This pushes to a protected branch or forces history, which reaches work that is not this build's."
        : "This pushes the thread's own branch, which is what opens the pull request. It does not deploy.";
    } else if (/\bgit\s+(commit|merge|reset|checkout|rebase)\b/i.test(command)) {
      why = why || "This moves git history in the thread's worktree.";
    } else if (/\bnpm\s+(install|i|uninstall|update)\b|\bpnpm\s+(add|remove)\b/i.test(command)) {
      why = why || "This changes installed packages — and node_modules is shared with your main checkout.";
      risk = "grave";
    }
  } else if (name.startsWith("mcp__")) {
    title = `${name.split("__").slice(1).join(" › ")}`;
    why = "A tool from an MCP server. What it touches is not something this gate can read.";
  }

  return {
    kind,
    title,
    why,
    risk,
    // A grave delete whose every target is inside the worktree. autoAllow lets
    // it through on a build lane only.
    localDelete,
    path,
    command,
    // An MCP server's tool is the one thing here whose reach cannot be read
    // off its arguments, so the policy below treats it as its own category
    // rather than as an ordinary command. Jarvis's own connector has a named,
    // bookkeeping-only allow-list (SAFE_MCP) instead.
    mcp: name.startsWith("mcp__"),
    mcpSafe: SAFE_MCP.test(name) || SAFE_BROWSER_MCP.test(name),
    mcpBuildSafe: BUILD_BROWSER_MCP.test(name),
    patch: previewPatch(name, input, cwd),
  };
}

/**
 * Whether `path` — already relative-ised by `describeTool` — stays inside the
 * thread's worktree.
 *
 * `rel()` above shortens a path under the worktree and leaves every other path
 * at its full spelling, so "inside" is readable off the result: a bare relative
 * path is inside, and anything absolute is not. The `..` test is the one that
 * matters, because `src/../../../.env.local` is relative, is inside by the
 * naive reading, and is the owner's real env file.
 *
 * Empty is NOT inside. A write whose path the gate could not find is a write
 * nobody can vouch for.
 */
export function insideWorktree(path) {
  const p = String(path ?? "").replace(/\\/g, "/").trim();
  if (!p) return false;
  if (p.startsWith("/") || /^[a-z]:/i.test(p)) return false;
  return !p.split("/").includes("..");
}

/**
 * Can this call be allowed without asking?
 *
 * Both adapters ask this, so the policy is stated once. Three rules, in order:
 *
 *   `strict` gates everything, including reads. It is the mode for watching a
 *   thread you do not trust yet.
 *
 *   Reads pass. Gating them is one tap per file the model opens, which trains
 *   the owner to stop reading the gates that matter.
 *
 *   `laneWrites` additionally passes a WRITE whose path is inside the thread's
 *   own worktree. It exists for the Redesigner's bake-off, where three threads
 *   build a whole app at once and the alternative is several hundred taps — at
 *   which point nobody reads the patches and the gate is decoration. It is off
 *   by default and never inferred: a caller has to ask for it.
 *
 * What `laneWrites` deliberately does NOT pass: anything that RUNS (a shell
 * command can write wherever it likes, and `npm install` reaches the junctioned
 * node_modules the main checkout shares), anything an MCP server does, and any
 * write that resolves outside the worktree — which is the exact event the
 * worktree exists to catch.
 *
 * `trust` is the fourth rule and the one a thread actually sets, because the
 * three above left an ordinary job — write a file, run the build, commit —
 * asking for permission at every single step, and a gate that fires forty
 * times in a row is not read by the time it matters. It widens what passes;
 * it never widens it past these two, at any level:
 *
 *   a grave act (deleting, pushing, changing installed packages) always asks;
 *   a write outside the worktree always asks.
 *
 * Deliberately defaulted to "ask" HERE, so the policy on its own is the strict
 * one and a caller that forgets to pass anything gets the careful answer.
 * startThread() is where a thread's default of "trusted" lives.
 */
export function autoAllow(described, { strict = false, laneWrites = false, trust = "ask", project = false } = {}) {
  // The owner's explicit "do the work, do not ask" switch. The bridge's
  // catastrophic-command refusal is still enforced at the shell boundary.
  if (trust === "full") return true;
  if (strict) return false;
  if (described.kind === "read") return true;
  if (described.risk === "grave") {
    // Installing a brand-new project's own dependencies is the build, not a
    // change to the owner's checkout. A worktree's install reaches the shared
    // node_modules through the junction, so that one keeps asking.
    if (project && described.kind === "run" && /\bnpm\s+(install|i|ci)\b/i.test(described.command)) return true;
    // A build cleaning up its own scratch files, inside the worktree cut for
    // it. Only on a build lane: an ordinary chat thread keeps asking.
    if (described.localDelete && (laneWrites || project) && (trust === "trusted" || trust === "auto")) return true;
    return false;
  }

  if (described.kind === "write") {
    if (!insideWorktree(described.path)) return false;
    return laneWrites || trust === "trusted" || trust === "auto";
  }

  if (described.kind === "run") {
    // An MCP tool's reach is not readable from here, so it is the one acting
    // category that stays behind a gate until the owner says Auto — except
    // Jarvis's own bookkeeping connector, which writes only memory/queue rows
    // and is what every build is told to use, and the page interactions a
    // build uses to verify its own preview.
    if (described.mcp) {
      if (described.mcpSafe) return true;
      if (described.mcpBuildSafe && (project || laneWrites)) return true;
      return trust === "auto";
    }
    return trust === "trusted" || trust === "auto";
  }

  return trust === "auto";
}

/**
 * The sentence on a refusal, phrased so the model does something useful next.
 *
 * A timeout is told apart from a no on purpose. They are opposite facts — one
 * is a decision, the other is nobody being there — and a build that reports
 * "the owner refused" when nobody ever saw the card is lying about its own
 * failure. That is how twenty minutes of silence became a finished build with
 * no pull request and no explanation.
 */
export function denialMessage(title, how = "owner") {
  if (how === "timeout") {
    return (
      `Nobody answered the permission card for this within the time limit, so it was refused automatically: ${title}. ` +
      `This is NOT a decision against it — nobody saw it. Do not carry on as though it had been declined: ` +
      `say plainly in your final message that this step never ran because the card went unanswered, and name the step.`
    );
  }
  return (
    `The owner refused this: ${title}. Do not retry it or work around it. ` +
    `Say what you would have done and ask for a different approach.`
  );
}
