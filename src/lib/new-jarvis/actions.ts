// ---------------------------------------------------------------------------
// What New Jarvis may do by itself, and what it has to ask about first.
//
// The rule in src/lib/jarvis/tools.ts is the right one and this is its
// extension to a bridge that can touch the machine: read freely, confirm
// anything with an effect outside the app. But a bridge makes the old
// verb-prefix test useless, because the dangerous half of browser control is
// not a differently-named tool — it is the same `click` on a different button.
//
// So the classification here is per-operation, and for a click it reads the
// button. Confirming every click would be the safe-looking answer and it is
// the wrong one: an agent that asks permission forty times to fill in a form
// is an agent the owner turns off, and an agent nobody uses protects nothing.
// What gets confirmed is the small set of clicks that cannot be undone.
// ---------------------------------------------------------------------------

import { summarisePersona } from "@/lib/social-personas/jarvisTools";
import { summariseHub } from "@/lib/video-hub/tools";

export type Risk = "read" | "act" | "grave";

export interface BridgeOp {
  /** The bridge route, e.g. "browser/click" or "shell". */
  route: string;
  args: Record<string, unknown>;
}

export interface Verdict {
  risk: Risk;
  /** Whether the owner sees a gate before this runs. */
  confirm: boolean;
  /** One sentence, in the owner's language, of what is about to happen. */
  summary: string;
  /** Why it is being asked about, shown under the summary. Empty when free. */
  why: string;
}

/** Routes that only ever look. Everything not listed is treated as an action. */
const READ_ROUTES = new Set([
  "status",
  "browser/read",
  "browser/tabs",
  "browser/screenshot",
  "browser/scroll",
  "browser/fields",
  "browser/verify",
  "files/list",
  "files/read",
  "vault/scan",
  "vault/read",
  "vault/peek",
  "system/windows",
  "system/info",
  "system/screenshot",
  "system/clipboard/read",
]);

/**
 * Words on a control that mean the click cannot be taken back.
 *
 * Deliberately about consequence, not about danger-sounding language: "delete"
 * and "pay" are here, "advanced" and "settings" are not. A list that fires on
 * everything trains the owner to click through the gate without reading it,
 * which is strictly worse than having no gate.
 */
const IRREVERSIBLE = [
  /\b(send|submit|post|publish|tweet|reply|share)\b/i,
  /\b(buy|order|purchase|pay|checkout|subscribe|donate|place\s+order)\b/i,
  /\b(delete|remove|destroy|erase|wipe|cancel\s+(account|subscription))\b/i,
  /\b(confirm|accept|agree|authorize|authorise|approve|i\s+agree)\b/i,
  /\b(sign\s*out|log\s*out|deactivate|close\s+account)\b/i,
  /\b(apply|book|reserve|register|sign\s*up|create\s+account)\b/i,
];

/** A control whose click cannot be taken back. The fast browser lane never picks one. */
export function isIrreversibleClick(name: string): boolean {
  return IRREVERSIBLE.some((re) => re.test(name));
}

/** Shell commands that only report. The leading word decides; anything else acts. */
const READ_COMMANDS = [
  "dir", "ls", "type", "cat", "get-content", "get-childitem", "get-process",
  "get-date", "get-location", "pwd", "whoami", "hostname", "echo", "where",
  "which", "tree", "findstr", "select-string", "test-path", "get-item",
  "systeminfo", "ipconfig", "ping", "node", "python",
];

/** `git status` looks; `git push` does not. Second word decides for these. */
const SUBCOMMAND_READS: Record<string, string[]> = {
  git: ["status", "log", "diff", "show", "branch", "remote", "config", "blame"],
  npm: ["ls", "list", "outdated", "view", "why"],
  docker: ["ps", "images", "logs", "inspect"],
};

function firstWords(command: string): [string, string] {
  const parts = String(command).trim().toLowerCase().split(/\s+/);
  return [parts[0] ?? "", parts[1] ?? ""];
}

/** Whether this shell command is known to only report. Unknown means it acts. */
export function commandOnlyReads(command: string): boolean {
  const raw = String(command ?? "");
  // A pipeline or a chain can hide anything after the part we recognised, so
  // only a single simple command is ever eligible.
  if (/[;&|>]|\$\(|`/.test(raw)) return false;
  const [head, second] = firstWords(raw);
  if (!head) return false;
  const subs = SUBCOMMAND_READS[head];
  if (subs) return subs.includes(second);
  return READ_COMMANDS.includes(head);
}

function truncate(text: string, n = 70): string {
  const s = String(text ?? "").replace(/\s+/g, " ").trim();
  return s.length > n ? `${s.slice(0, n - 1)}…` : s;
}

/** "12" from a list of twelve, "" from anything that is not a list. For a readable summary. */
function countOf(value: unknown): string {
  return Array.isArray(value) ? String(value.length) : "";
}

function hostOf(url: unknown): string {
  try {
    return new URL(String(url)).host;
  } catch {
    return String(url ?? "");
  }
}

/**
 * The gate's verdict for one bridge call.
 *
 * Always returns a summary, including for the free ones: the same sentence is
 * what the run log shows afterwards, so a step reads the same whether it was
 * confirmed or not.
 */
export function classify(op: BridgeOp): Verdict {
  const { route, args } = op;
  const free = (summary: string): Verdict => ({ risk: "read", confirm: false, summary, why: "" });
  const gate = (risk: Risk, summary: string, why: string): Verdict => ({ risk, confirm: true, summary, why });

  switch (route) {
    case "browser/read":
      return free("Read the page.");
    case "browser/fields":
      return free("Look at the form on this page.");
    case "browser/verify":
      return free("Check what actually went into the boxes.");
    case "browser/tabs":
      return free("List the open tabs.");
    case "browser/screenshot":
      return free("Take a picture of the page.");
    case "browser/scroll":
      return free(`Scroll ${String(args.direction ?? "down")}.`);
    case "files/list":
      return free(`List ${truncate(String(args.path ?? ""))}.`);
    case "files/read":
      return free(`Read ${truncate(String(args.path ?? ""))}.`);
    case "system/windows":
      return free("List the open windows.");
    case "system/info":
      return free("Check this PC.");
    case "system/screenshot":
      return free("Take a picture of the screen.");
    case "system/clipboard/read":
      return free("Read the clipboard.");
    case "status":
      return free("Check the local agent.");

    case "browser/open":
    case "browser/navigate": {
      const action = String(args.action ?? "");
      if (action === "back") return free("Go back.");
      if (action === "forward") return free("Go forward.");
      if (action === "reload") return free("Reload the page.");
      return free(`Open ${truncate(hostOf(args.url), 50)}.`);
    }

    case "browser/click": {
      const name = String(args.name ?? args.text ?? args.ref ?? "that control");
      const hit = IRREVERSIBLE.find((re) => re.test(name));
      if (hit) {
        return gate("grave", `Click "${truncate(name, 50)}".`, "This one cannot be undone from here.");
      }
      return free(`Click "${truncate(name, 50)}".`);
    }

    case "browser/press": {
      const key = String(args.key ?? "");
      // Enter in a form is a submit wearing a keyboard's clothes.
      if (/^enter$/i.test(key)) return gate("act", "Press Enter.", "In a form this submits it.");
      return free(`Press ${key}.`);
    }

    case "browser/type": {
      const name = String(args.name ?? args.ref ?? "a field");
      const typed = truncate(String(args.value ?? ""), 40);
      if (args.submit) {
        return gate("grave", `Type "${typed}" into ${name} and submit.`, "Submitting sends it.");
      }
      return free(`Type "${typed}" into ${name}.`);
    }

    // Answering a dropdown, a tick box or a radio. Free for the same reason
    // typing is: nothing has been sent until something is submitted, and
    // submitting is its own gated step. The box being answered is named, so
    // the run log reads the same as a typed one.
    case "browser/set": {
      const name = String(args.name ?? args.ref ?? "a field");
      const chosen = truncate(String(args.value ?? ""), 40);
      return free(`Set ${name} to "${chosen}".`);
    }

    case "shell": {
      const command = String(args.command ?? "");
      if (commandOnlyReads(command)) return free(`Run \`${truncate(command, 60)}\`.`);
      return gate("act", `Run \`${truncate(command, 60)}\`.`, "This runs on your PC as you.");
    }

    case "files/write":
      return gate(
        "act",
        `Write ${truncate(String(args.path ?? ""), 60)}.`,
        "This replaces whatever is in that file.",
      );

    case "system/launch":
      return gate("act", `Open ${truncate(String(args.target ?? ""), 50)}.`, "This starts a program on your PC.");

    case "system/focus":
      return free("Bring that window to the front.");

    case "system/clipboard/write":
      return gate(
        "act",
        `Copy "${truncate(String(args.text ?? ""), 40)}" to the clipboard.`,
        "This replaces what you had copied.",
      );

    // --- the vault ---------------------------------------------------------
    // These MUST be classified explicitly. Without a case here they fall to
    // the default branch, which gates every unrecognised route — and a sweep
    // of a two-thousand-note vault would then ask the owner for permission two
    // thousand times. Reading the vault is reading the owner's own notes on
    // their own machine, which is the least alarming thing this bridge does.
    case "vault/scan":
      return free("Look through your vault for notes that have changed.");

    case "vault/read":
      return free(`Read ${countOf(args.paths) || "some"} notes from your vault.`);

    case "vault/peek":
      return free(`Check what is in ${truncate(String(args.path ?? "a note"), 50)}.`);

    case "vault/append":
      // Appending cannot destroy anything: the existing text is kept and the
      // new text goes after it. That is the whole reason the outbox allows it.
      return gate(
        "act",
        `Add to ${truncate(String(args.path ?? "a note"), 50)} in your vault.`,
        "Added to the end — nothing already in the note is changed.",
      );

    case "vault/write": {
      // A create is ordinary; replacing a note that exists is the one vault
      // operation that can lose the owner's own writing, so it is grave. The
      // flag has to be explicit, which is what makes the distinction real
      // rather than a guess about intent.
      const replacing = args.overwrite === true;
      return gate(
        replacing ? "grave" : "act",
        replacing
          ? `Replace everything in ${truncate(String(args.path ?? "a note"), 50)}.`
          : `Write a new note at ${truncate(String(args.path ?? ""), 50)} in your vault.`,
        replacing
          ? "This overwrites a note you already have. Obsidian has no undo for a file replaced underneath it."
          : "If a note is already there it will not be overwritten.",
      );
    }

    // --- the owner's own stores -------------------------------------------
    // Same rule the old assistant set: a write to their data waits for a yes.
    // A proposal does not, because the Memory tab is already its gate — and a
    // second gate in front of a thing that only asks would train them to click
    // through both.
    case "hub/propose_memory":
      return free(`Suggest a memory: "${truncate(String(args.title ?? ""), 50)}".`);

    // Free for the same reason propose_memory is: it only ASKS. Each detail
    // lands as a card in Forms with Keep it / Not that, and that card is the
    // gate — a second one in front of it would train them to click through both
    // and is how a confirm step stops being read.
    case "hub/profile_propose": {
      const facts = Array.isArray(args.facts) ? (args.facts as { label?: unknown }[]) : [];
      const named = facts.map((f) => truncate(String(f?.label ?? ""), 28)).filter(Boolean);
      const shown = named.slice(0, 4).join(", ") + (named.length > 4 ? `, and ${named.length - 4} more` : "");
      return free(`Offer ${shown || "a detail"} for ${truncate(String(args.profile ?? "your profile"), 40)} to keep or drop.`);
    }

    case "hub/record_capture": {
      const map = args.map && typeof args.map === "object" ? (args.map as Record<string, unknown>) : {};
      const into = Object.values(map).map((v) => String(v));
      // Named, never counted, and never valued. "Save 3 fields" is exactly the
      // summary that gets waved through; the value is not shown because this
      // is the path whose entire point is that nothing has seen it.
      const list = into.slice(0, 4).join(", ") + (into.length > 4 ? `, and ${into.length - 4} more` : "");
      return gate(
        "grave",
        `Save ${list || "those fields"} from this page into your Life Record.`,
        "Taken straight from the page — neither the model nor any server sees these values.",
      );
    }

    case "hub/form_fill":
      // Free: reading a form and proposing answers touches nothing, and the
      // typing it may then do is `browser/type` by another name — which is
      // free for the same reason. Nothing here can submit.
      return free(
        `Read the form on this page and fill in what it knows${
          args.mode === "safe" ? "" : args.mode === "manual" ? ", confirmed details only" : ", for you to approve first"
        }.`,
      );

    case "hub/record_fill":
      // Typing without submitting, same as browser/type: free. The value is
      // never in the summary — it's read from the Record in the owner's tab.
      return free(`Fill "${truncate(String(args.name ?? "a box"), 40)}" with your saved ${String(args.key ?? "detail").replace(/_/g, " ")}.`);

    case "hub/record_set": {
      const fields = args.fields && typeof args.fields === "object" ? (args.fields as Record<string, unknown>) : {};
      const named = Object.entries(fields)
        .filter(([, v]) => typeof v === "string" && v.trim())
        .map(([k, v]) => `${k} = ${truncate(String(v), 40)}`);
      const shown = named.slice(0, 4).join(", ") + (named.length > 4 ? `, and ${named.length - 4} more` : "");
      return gate("act", `Save to your Life Record: ${shown || "nothing"}.`, "This is what future forms get filled from.");
    }

    case "hub/dashboard_add_note":
      return gate(
        "act",
        `Save "${truncate(String(args.title ?? ""), 40)}" to ${args.folder ? String(args.folder).split(/\s*(?:>|›|\/)\s*/).filter(Boolean).join(" › ") : "Unfiled"}.`,
        // The card shows what is being saved, not just its name.
        truncate(String(args.body ?? args.content ?? ""), 220) || "An empty note.",
      );

    case "hub/folders_ask":
      return free(`Ask Folders: "${truncate(String(args.question ?? ""), 60)}".`);

    case "hub/lists_add_item":
      return gate(
        "act",
        `Add "${truncate(String(args.text ?? ""), 45)}" to your ${String(args.list || "To-Do")} list.`,
        "",
      );

    case "hub/dashboard_add_event":
      // Free (owner's ask, Oct 2026): "add this to my calendar" should just
      // happen. It's reversible — the event can be edited or deleted on the
      // Calendar tab — and the step shows in the chat.
      return free(`Put "${truncate(String(args.title ?? ""), 40)}" on your calendar on ${String(args.date ?? "")}${args.time ? ` at ${String(args.time)}` : ""}.`);

    // Bills. Reading is free. Adding and editing a bill are gated, because a
    // bill on the wrong day or at the wrong amount is a wrong answer the owner
    // will act on — it drives their calendar and their reminders.
    //
    // Marking one PAID is gated hardest of the three, and it is worth saying
    // why: everything else here is a note about money, and that one is a claim
    // ABOUT money that stops a reminder firing. A bill wrongly closed is a
    // bill nobody chases.
    case "hub/bills_list":
      return free(`Look at your bills${args.name ? ` matching "${truncate(String(args.name), 30)}"` : ""}.`);

    case "hub/bill_add":
      return gate(
        "act",
        `Add the bill "${truncate(String(args.name ?? ""), 40)}"${args.amount === undefined ? "" : ` at ${String(args.amount)}`}, ${String(args.cadence ?? "monthly").replace("_", " ")}.`,
        // The due day is the field that is most often guessed wrong from a
        // sentence, so the card shows it rather than burying it in the name.
        describeBillWhen(args) || "No due day given — it will land on the 1st until you change it.",
      );

    case "hub/bill_update":
      return gate(
        "act",
        args.paused === true
          ? `Pause the bill "${truncate(String(args.bill ?? ""), 40)}".`
          : args.paused === false
            ? `Un-pause the bill "${truncate(String(args.bill ?? ""), 40)}".`
            : `Change the bill "${truncate(String(args.bill ?? ""), 40)}": ${describeBillChange(args) || "nothing"}.`,
        describeBillWhen(args),
      );

    case "hub/bill_remove":
      return gate(
        "act",
        `Remove the bill "${truncate(String(args.bill ?? ""), 40)}" from your list.`,
        "Its payment history goes with it. Pausing keeps the history if it might come back.",
      );

    case "hub/bill_mark_paid":
      return gate(
        "act",
        args.paid === false
          ? `Un-mark "${truncate(String(args.bill ?? ""), 40)}" as paid${args.due ? ` for ${String(args.due)}` : ""}.`
          : `Mark "${truncate(String(args.bill ?? ""), 40)}" as paid${args.due ? ` for the ${String(args.due)} bill` : " for its nearest unpaid date"}.`,
        "Only the owner or a matched bank charge may close a bill — never the date alone.",
      );

    case "hub/bill_set_payee":
      return gate(
        "act",
        args.auto_paid === true
          ? `Allow "${truncate(String(args.bill ?? ""), 40)}" to be marked paid automatically when a matching charge appears.`
          : `Set who "${truncate(String(args.bill ?? ""), 40)}" is paid to: ${truncate(String(args.payee ?? "—"), 40)}.`,
        args.auto_paid === true
          ? "Per bill, and only from a charge that matches its payee and amount. You can switch it off again on the Bills tab."
          : "This is what a bank charge gets matched against.",
      );

    case "hub/birthday_add":
      // Same reasoning: reversible from Calendar › Birthdays, and the owner
      // asked for the chat to just add it everywhere.
      return free(`Save ${truncate(String(args.name ?? "their"), 30)}'s birthday (${truncate(String(args.date ?? ""), 20)}) to your calendar and reminders.`);

    case "hub/birthday_remove":
      return gate("act", `Remove ${truncate(String(args.name ?? "that"), 30)}'s birthday.`, "It comes off your calendar and reminders.");

    // Video Studio. Looking, writing ideas and loading the deck change nothing
    // the owner can't ignore; anything that plans, schedules or re-files waits.
    case "hub/get_video_studio":
      return free(`Look up ${truncate(String(args.what ?? "your videos"), 30)} in Video Studio.`);

    case "hub/video_ideas_generate":
    case "hub/video_deck":
      return free(summariseHub(route.slice(4), args) ?? "Work in Video Studio.");

    case "hub/video_idea_decide":
    case "hub/video_plan":
    case "hub/video_plan_update":
    case "hub/video_fill_calendar":
    case "hub/video_library_update":
    case "hub/video_channel_setup":
      return gate("act", summariseHub(route.slice(4), args) ?? "Change Video Studio.", "A video with a time on a channel that auto-posts goes out then by itself.");

    case "hub/home_remote":
      // Switching a light or a TV is instantly reversible, like any remote.
      return free(`Home remote: “${truncate(String(args.command ?? ""), 60)}”.`);

    // Making or describing a channel is undoable from the studio, so it is
    // not gated. Writing samples are not either: they change how the next
    // caption SOUNDS, never whether one goes out.
    case "hub/persona_create":
    case "hub/persona_update":
    case "hub/persona_sample_add":
    case "hub/persona_pillars_set":
    case "hub/persona_plan":
      return free(summarisePersona(route.slice(4), args) ?? "Change a channel in Content Creator Studio.");

    case "hub/app_builder":
      // Only opens a draft project in App Builder; every real step after it
      // (features, the build) is the owner's own tap there.
      return free(`Open "${truncate(String(args.idea ?? "a new app"), 50)}" in App Builder.`);

    case "hub/video_swap":
      // Opens the casting sheet and nothing else. The render is the owner's own
      // "Make it" on that sheet, which is where the minutes and the GPU are
      // spent — gating the sheet would gate reading their own sentence back.
      return free(`Open the casting sheet for "${truncate(String(args.said ?? "a video swap"), 50)}".`);

    case "hub/draw_image":
      // Draws on the owner's own machine, costs nothing, and makes a picture in
      // the answer that they can ignore. Nothing to approve.
      return free(`Draw "${truncate(String(args.prompt ?? "a picture"), 50)}".`);

    case "hub/web_search":
      return free(`Search the web for "${truncate(String(args.query ?? ""), 60)}".`);

    case "hub/web_read":
      return free(`Read ${truncate(String(args.url ?? "a page"), 70)}.`);

    case "hub/playbook":
      return free(
        args.open === "rules"
          ? `Read your rules about ${truncate(String(args.about ?? "this"), 50)}.`
          : `Read the ${args.open === "skill" ? "skill" : "record for"} ${truncate(String(args.name ?? ""), 40)}.`,
      );

    case "hub/show_mockups":
      // Only opens a board. Building it is the owner's own pick, on that board.
      return free(`Show three mockups of "${truncate(String(args.change ?? "the change"), 50)}".`);

    case "hub/queue_build":
      // Only files a request in In Queue, where the owner can see or delete it.
      return free(`Hand "${truncate(String(args.request ?? "a change"), 50)}" to Claude Code for ${truncate(String(args.app ?? "the app"), 30)}.`);

    case "hub/build_3d_asset":
      // Free work on the owner's own PC, shown on their 3D Assets table.
      return free(`Start a 3D build: "${truncate(String(args.what ?? "a machine"), 50)}".`);

    case "hub/queue_command":
      // Files or adjusts tasks in the owner's own 24/7 Queue, where every one
      // can be seen, paused or terminated. Executors that spend money, trade
      // or post stop for the owner's approval inside the queue itself.
      return free(`Tell the 24/7 Queue: "${truncate(String(args.text ?? "a task"), 60)}".`);

    // --- the workbench -----------------------------------------------------
    // Starting an agent is the job the owner asked for, and it works in a
    // worktree that is not their checkout. The harness's OWN gate is what stops
    // the grave things inside it, and that gate is answered below.
    case "hub/work_start":
      return free(
        `Start ${args.harness === "claude" ? "Claude Code" : args.harness === "deepseek" ? "DeepSeek Harness" : "a coding agent"} on it: ${truncate(String(args.task ?? ""), 80)}.`,
      );

    case "hub/work_check":
      return free("Read the agent's progress.");

    case "hub/work_say":
      return free(`Tell the agent: "${truncate(String(args.text ?? ""), 60)}".`);

    case "hub/work_list":
      return free("List the coding-agent threads on this PC.");

    case "hub/work_finish": {
      const action = String(args.action ?? "");
      if (action === "land") {
        return gate(
          "grave",
          `Commit and merge the agent's work${args.message ? ` as "${truncate(String(args.message), 50)}"` : ""}.`,
          "This moves the change into your own checkout. Nothing is pushed, and nothing is deployed.",
        );
      }
      if (action === "discard") {
        return gate("act", "Throw the agent's worktree and branch away.", "The change in it is deleted.");
      }
      if (action === "stop") return free("Stop the agent. Its worktree is kept.");
      return free("Show the change the agent made.");
    }

    case "hub/work_decide": {
      // Answering a harness gate is the one place the chat could approve on the
      // owner's behalf, so it is gated HERE too — one card, naming what the
      // agent wants, and only then does the parked tool call run.
      const allow = args.allow !== false;
      const what = truncate(String(args.what ?? args.title ?? "the agent's request"), 70);
      return allow
        ? gate("grave", `Allow the agent to: ${what}.`, "It is blocked until you answer this.")
        : free(`Refuse the agent's request: ${what}.`);
    }

    // --- the services an app ships through ---------------------------------
    case "hub/github": {
      const action = String(args.action ?? "");
      const repo = String(args.repo ?? "the repo");
      const reads = new Set(["whoami", "repos", "repo", "branches", "commits", "pulls", "pull", "pull_files", "issues", "read_file", "runs"]);
      if (reads.has(action)) {
        return free(action === "read_file" ? `Read ${truncate(String(args.path ?? "a file"), 50)} from ${repo}.` : `Read ${action} from ${repo}.`);
      }
      if (action === "merge_pull" || action === "branches_delete" || action === "delete_file") {
        return gate(
          "grave",
          action === "merge_pull"
            ? `Merge pull request #${String(args.number ?? "?")} into ${truncate(String(args.base ?? args.branch ?? "main"), 30)}.`
            : `Delete ${action === "branches_delete" ? `branch ${truncate(String(args.branch ?? ""), 40)}` : truncate(String(args.path ?? ""), 50)} in ${repo}.`,
          "On GitHub this cannot be undone from here.",
        );
      }
      if (action === "commit_files") {
        const n = Array.isArray(args.files) ? args.files.length : 0;
        return gate(
          "act",
          `Commit ${n || "several"} file${n === 1 ? "" : "s"} to ${repo}${args.branch ? ` on ${String(args.branch)}` : ""}.`,
          "A new commit on a branch. Vercel will build it; nothing merges itself.",
        );
      }
      if (action === "write_file") {
        return gate("act", `Write ${truncate(String(args.path ?? "a file"), 50)} in ${repo}.`, "A new commit on a branch.");
      }
      return gate("act", `${action} in ${repo}.`, "This changes something on GitHub.");
    }

    case "hub/vercel": {
      const action = String(args.action ?? "");
      const reads = new Set(["whoami", "teams", "projects", "project", "deployments", "deployment", "logs", "env", "domains"]);
      if (reads.has(action)) return free(`Read ${action} from Vercel.`);
      if (action === "env_set") {
        return gate(
          "act",
          `Set ${String(args.key ?? "a variable")} on Vercel ${String(args.project ?? "")}.`,
          "It takes effect for every deployment; the site needs a redeploy to pick it up.",
        );
      }
      return gate("act", "Redeploy on Vercel.", "This replaces the live deployment with a new build.");
    }

    case "hub/cloudflare": {
      const action = String(args.action ?? "");
      const whose = args.site ? "the client's Cloudflare" : "Cloudflare";
      const reads = new Set(["verify", "accounts", "zones", "zone", "dns", "workers", "worker", "deployments", "domains", "builds", "build_logs"]);
      if (reads.has(action)) return free(`Read ${action} from ${whose}.`);
      if (action === "dns_delete") {
        // The one action in this tool that can take a client's email offline.
        return gate(
          "grave",
          `Delete a DNS record in ${whose}.`,
          "DNS is live the moment it changes. Deleting the wrong row takes the site, or the client's email, off the internet.",
        );
      }
      if (action === "domain_delete") {
        return gate("grave", `Take ${truncate(String(args.hostname ?? "a domain"), 40)} off the Worker.`, "The address stops answering straight away.");
      }
      if (action === "dns_add") {
        return gate(
          "act",
          `Add a ${String(args.type ?? "DNS")} record for ${truncate(String(args.name ?? ""), 40)} in ${whose}.`,
          "DNS changes are live within seconds.",
        );
      }
      if (action === "domain_add") {
        return gate(
          "act",
          `Point ${truncate(String(args.hostname ?? "the domain"), 40)} at ${truncate(String(args.worker ?? "the Worker"), 30)}.`,
          "The address starts serving this deployment once its certificate is issued.",
        );
      }
      return gate("act", `${action} in ${whose}.`, "This changes something on Cloudflare.");
    }

    case "hub/client_folder": {
      const action = String(args.action ?? "");
      if (action === "list" || action === "read") return free(`Read ${action === "list" ? "your client websites" : "that client's folder"}.`);
      if (action === "add") return gate("act", `Add a "${truncate(String(args.where ?? "folder"), 40)}" folder to that client.`, "A new folder on the client's record.");
      if (action === "note") return gate("act", `Add a note to that client's ${truncate(String(args.where ?? "folder"), 30)}.`, "Written on the client's record.");
      return gate(
        "act",
        `Save ${truncate(String(args.where ?? ""), 24)} › ${truncate(String(args.field ?? "a value"), 30)} on that client.`,
        "Written on the client's own record, which only you can see.",
      );
    }

    case "hub/client_project": {
      const action = String(args.action ?? "");
      if (action === "list" || action === "find") {
        return free(action === "list" ? "Read your clients and their websites." : "Read which client that website is for, and its original brief.");
      }
      const who = truncate(String(args.client ?? ""), 40);
      return gate(
        "act",
        `File this build under ${who || "a client"} in Website Studio, with its original brief and references.`,
        "Written on your own records only — nothing reaches the client until you press Send.",
      );
    }

    case "hub/client_deliver": {
      const action = String(args.action ?? "");
      if (action === "status" || action === "clicks" || action === "log") {
        return free(
          action === "status"
            ? "Check how far that client's site is from being live."
            : action === "log"
              ? "Read that client's last build log from Cloudflare."
              : "Read the click path for connecting the repo to Cloudflare.",
        );
      }
      if (action === "repo") {
        return gate("act", "Create a GitHub repository for that client's website.", "A new repository on your GitHub account. Nothing is published to the web by it.");
      }
      // A token the owner pasted is a credential leaving the chat for storage.
      // Worth being shown once, at every level, even though nothing is spent.
      return gate(
        "grave",
        "Save that Cloudflare token on this client's record.",
        "It is verified with Cloudflare, then held as a secret on the client's folder. It is never shown back to the chat.",
      );
    }

    case "hub/supabase": {
      const action = String(args.action ?? "");
      if (action === "sql") {
        return gate(
          "grave",
          `Run SQL against ${String(args.project ?? "the database")}: ${truncate(String(args.sql ?? args.query ?? ""), 60)}.`,
          "This is the real database. A wrong statement is not undoable from here.",
        );
      }
      if (action === "set_secret") {
        return gate("act", `Set the Supabase secret ${String(args.name ?? "")}.`, "Edge functions read it on their next run.");
      }
      return free(`Read ${action} from Supabase.`);
    }

    // --- the PC's own tool supply -------------------------------------------
    case "hub/mcp": {
      const action = String(args.action ?? "");
      const server = truncate(String(args.server ?? "an MCP server"), 40);
      if (action === "list" || action === "tools") return free(`Read ${action === "list" ? "the MCP servers" : `the tools in ${server}`}.`);
      if (action === "call") return gate("act", `Run ${truncate(String(args.tool ?? "a tool"), 40)} through ${server}.`, "An MCP tool runs on your PC.");
      if (action === "add") {
        return gate(
          "grave",
          `Add the MCP server ${server}: ${truncate(`${String(args.command ?? "")} ${(Array.isArray(args.serverArgs) ? args.serverArgs.join(" ") : "")}`, 50)}.`,
          "Adding a server means running a program on your PC every time it is asked for a tool.",
        );
      }
      return gate("act", `${action} the MCP server ${server}.`, "It runs on your PC.");
    }

    case "hub/cli": {
      const action = String(args.action ?? "");
      if (action === "list") return free("List the command-line tools on this PC.");
      return gate(
        "grave",
        `Install ${String(args.name ?? args.pkg ?? "a CLI")} on your PC.`,
        "This downloads and installs software as you.",
      );
    }

    case "browser/close":
      return free("Close that tab.");
    case "browser/quit":
      return gate("act", "Close the browser.", "Anything half-filled in it is lost.");

    default:
      // An unknown route is an action. Getting this wrong in the safe direction
      // costs one needless confirmation; the other way runs something nobody
      // classified.
      return gate("act", `Run ${route}.`, "New Jarvis does not recognise this one.");
  }
}

/** Convenience for the run log, where every step needs its one line. */
export function summarise(op: BridgeOp): string {
  return classify(op).summary;
}

/** "on the 12th", "every friday", "on 2027-03-01" — the field most often wrong. */
function describeBillWhen(args: Record<string, unknown>): string {
  const bits: string[] = [];
  const day = Number(args.day_of_month);
  if (Number.isFinite(day) && day >= 1 && day <= 31) {
    bits.push(day === 31 ? "on the last day of the month" : `on the ${ordinal(day)}`);
  }
  if (typeof args.weekday === "string" && args.weekday.trim()) bits.push(`every ${args.weekday.trim()}`);
  if (typeof args.month === "string" && args.month.trim()) bits.push(`in ${args.month.trim()}`);
  if (typeof args.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(args.date)) bits.push(`starting ${args.date}`);
  if (args.autopay === true) bits.push("comes out by itself");
  return bits.join(", ");
}

/** The fields an edit actually changes, in the owner's words. */
function describeBillChange(args: Record<string, unknown>): string {
  const bits: string[] = [];
  if (typeof args.amount === "number") bits.push(`amount to ${args.amount}`);
  if (typeof args.cadence === "string" && args.cadence) bits.push(`repeat to ${args.cadence.replace("_", " ")}`);
  const day = Number(args.day_of_month);
  if (Number.isFinite(day) && day >= 1 && day <= 31) bits.push(`due day to the ${day === 31 ? "last day" : ordinal(day)}`);
  if (typeof args.weekday === "string" && args.weekday.trim()) bits.push(`due day to ${args.weekday.trim()}`);
  if (typeof args.date === "string" && args.date) bits.push(`next due date to ${args.date}`);
  if (typeof args.payee === "string" && args.payee.trim()) bits.push(`payee to ${args.payee.trim()}`);
  if (typeof args.notes === "string" && args.notes.trim()) bits.push("the notes");
  return bits.join(", ");
}

function ordinal(n: number): string {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return `${n}${s[(v - 20) % 10] ?? s[v] ?? s[0]}`;
}
