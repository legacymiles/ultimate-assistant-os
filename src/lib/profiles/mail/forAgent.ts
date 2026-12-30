// ---------------------------------------------------------------------------
// The mail desk as an AGENT reads it.
//
// The owner's whole reason for the feature: "it needs to be organized so my
// claude and agents md knows what the email is used for and who it belongs to
// and what should be going there."
//
// So this file has one job and three readers, and all three get the SAME text:
//
//   the chat in the app      — ../agent.ts puts mailBlock() in the prompt
//   the memory connector     — get_profile carries it to every Claude Code session
//   AGENTS.md / CLAUDE.md    — mailMarkdown() is a section the owner can paste,
//                              or an agent can write into a repo, verbatim
//
// A block is never written as prose. Every line is one address with its job,
// its owner and its rules, because an agent about to send something needs to
// answer "which address?" from a table, not from a paragraph.
// ---------------------------------------------------------------------------

import { desk, loadWord, mailIssues, ownerLabel, providerOf } from "./mail";
import { storageBlock, storageDesk, storageMarkdown, type StorageDesk } from "./storage";
import { PURPOSE_BY_ID, type Mailbox } from "./types";

export interface MailViewOptions {
  /** Resolve a profile id to the name on its card. */
  nameOf?: (id: string) => string | undefined;
  /** Include retired and compromised boxes. On by default: knowing one is dead matters. */
  withRetired?: boolean;
  /** The storage drives with the website backup's live numbers; built from the drive cards alone when absent. */
  storage?: StorageDesk;
}

function who(box: Mailbox, opts: MailViewOptions): string {
  const name = ownerLabel(box, opts.nameOf);
  return name || "nobody said";
}

/**
 * One line per address: id, address, job, owner, state.
 *
 * `~id` so an agent can name a box in a change without colliding with the
 * record's own `#profile` and `@row` prefixes.
 */
export function mailLines(boxes: Mailbox[], opts: MailViewOptions = {}): string[] {
  const lines: string[] = [];
  for (const g of desk(boxes)) {
    const shown = opts.withRetired === false ? g.boxes.filter((b) => b.status === "active") : g.boxes;
    if (!shown.length) continue;
    lines.push(`[${g.purpose.title}] ${g.purpose.blurb}`);
    for (const b of shown) {
      const bits = [
        `~${b.id} ${b.address}`,
        `"${b.label}"`,
        `belongs to: ${who(b, opts)}`,
        b.role !== "primary" ? b.role : "",
        b.status !== "active" ? `STATUS: ${b.status.toUpperCase()}` : "",
        `junk: ${loadWord(b.spam.load)}`,
      ].filter(Boolean);
      lines.push(`  ${bits.join(" · ")}`);
      if (b.takes.length) lines.push(`    goes here: ${b.takes.join("; ")}`);
      if (b.avoid.length) lines.push(`    NEVER here: ${b.avoid.join("; ")}`);
      if (b.logins.length) lines.push(`    signed in with it: ${b.logins.map((l) => l.service + (l.critical ? " (critical)" : "")).join(", ")}`);
      if (b.forwardsTo) {
        const to = boxes.find((x) => x.id === b.forwardsTo);
        if (to) lines.push(`    forwards into: ${to.address}`);
      }
      if (b.note) lines.push(`    note: ${b.note}`);
    }
  }
  return lines;
}

/**
 * The block every brain is handed. Ends with the rules, because an agent that
 * can read the desk is about to use an address and needs telling which one.
 */
export function mailBlock(boxes: Mailbox[], opts: MailViewOptions = {}): string {
  if (!boxes.length) {
    return [
      "EMAIL DESK",
      "The owner has not filed any email addresses yet.",
      "If they give you one, propose add_mail with the purpose you think it is for and ASK who it belongs to — never assume.",
    ].join("\n");
  }
  const unsorted = boxes.filter((b) => b.purpose === "unsorted");
  const risks = boxes.flatMap((b) => mailIssues(b, boxes).filter((i) => i.level === "risk").map((i) => `${b.label}: ${i.text}`));
  return [
    `EMAIL DESK (~id = an address). ${boxes.length} addresses on file.`,
    ...mailLines(boxes, opts),
    "",
    "USING THESE",
    "- Before you send anything, sign anything up, or tell them which address to use, pick the box whose \"goes here\" covers it. Say the address and why that one.",
    "- \"NEVER here\" is the owner's own rule. Breaking it is worse than asking: if nothing fits, say so and ask, rather than using their personal or banking address.",
    "- Never put an address on a form, a signup or a public page unless they asked for that address by name.",
    "- A box marked COMPROMISED gets nothing new. A RETIRED one is history: say it is retired rather than using it.",
    unsorted.length ? `- ${unsorted.length} address(es) still have no job: ${unsorted.map((b) => b.address).join(", ")}. Ask what each is for, one at a time.` : "",
    risks.length ? `- Open risks on the desk: ${risks.slice(0, 4).join(" | ")}` : "",
    storageBlock(opts.storage ?? storageDesk(boxes)),
  ]
    .filter(Boolean)
    .join("\n");
}

/** The change ops the chat may propose, written for a prompt. */
export function mailOpsBlock(): string {
  return [
    "Email ops (name a box by its ~id without the ~, or by its address):",
    '{"op":"add_mail","ref":"new:m1","address":"…@…","label":"Food channel email","purpose":"personal|business|banking|trading|channel|storage|shopping|logins|social|legal|dev|spam|unsorted","ownerId":"<profile id>","ownerName":"Food channel","role":"primary|alias|retired","takes":["what goes here"],"avoid":["what never goes here"]}',
    '{"op":"set_mail","mail":"<id>","purpose":"…","label":"…","ownerId":"<profile id>","ownerName":"…","role":"…","status":"active|retired|compromised","spamLoad":"clean|some|heavy|drowning","note":"…","forwardsTo":"<id>","checkedAt":"YYYY-MM-DD"}',
    '{"op":"mail_rule","mail":"<id>","list":"takes|avoid|unsubscribe|allow|filters","add":["…"],"remove":["…"]}',
    '{"op":"mail_login","mail":"<id>","add":[{"service":"Chase","critical":true}],"remove":["Old tool"]}',
    '{"op":"remove_mail","mail":"<id>"}',
    '{"op":"set_drive","mail":"<id>","drive":{"name":"Overflow 02 · Videos","category":"photos|videos|files|documents|mixed|backups|channel","state":"filling|full|standby|archive","order":2,"holds":["food channel raw footage"],"usedGb":14.2,"limitGb":15,"lastBackupAt":"YYYY-MM-DD","site":true}}  — or {"op":"set_drive","mail":"<id>","clear":true}',
    "Storage rules: an address kept for its Google Drive gets a drive card (set_drive). Only ONE drive is filling at a time — marking one filling marks the old one full. Never type space or dates you were not told: the website's backup fills those in when the account is connected.",
    "Filing rules: one card per inbox — if the address is already on the desk, use set_mail, never add_mail. Put a channel's or a business's address under that profile with ownerId when it exists; otherwise set ownerName and offer to make the profile. Never write a password anywhere: mail_login takes the SERVICE name only.",
  ].join("\n");
}

/**
 * The desk as a markdown section for AGENTS.md / CLAUDE.md.
 *
 * Deliberately a TABLE plus the rules: a file an agent greps has to answer
 * "which address" in one row, and the owner has to be able to read the same
 * file and see that it is right.
 */
export function mailMarkdown(boxes: Mailbox[], opts: MailViewOptions = {}): string {
  const live = boxes.filter((b) => b.status === "active");
  const dead = boxes.filter((b) => b.status !== "active");
  const out: string[] = [
    "## The owner's email addresses",
    "",
    "One address, one job. Before sending anything, signing anything up, or telling them which",
    "address to use, find the row whose **What goes here** covers it. **Never here** is a hard rule:",
    "if nothing fits, ask — do not fall back to their personal or banking address.",
    "",
  ];
  if (!live.length) {
    out.push("_No addresses filed yet. They are kept in Profiles › Email desk._");
    return out.join("\n");
  }
  out.push("| Address | For | Belongs to | What goes here | Never here |", "| --- | --- | --- | --- | --- |");
  for (const g of desk(live)) {
    for (const b of g.boxes) {
      out.push(
        `| \`${b.address}\` | ${g.purpose.title}${b.role === "alias" ? " (alias)" : ""} | ${who(b, opts)} | ${b.takes.join("; ") || "—"} | ${b.avoid.join("; ") || "—"} |`,
      );
    }
  }
  const critical = live.filter((b) => PURPOSE_BY_ID[b.purpose].critical);
  if (critical.length) {
    out.push(
      "",
      "**Treat as critical** — money or identity, so no signups, no newsletters, nothing public:",
      critical.map((b) => `\`${b.address}\``).join(", ") + ".",
    );
  }
  const logins = live.filter((b) => b.logins.length);
  if (logins.length) {
    out.push("", "**Which address an account is on** (names only — passwords are in the vault):", "");
    for (const b of logins) out.push(`- \`${b.address}\` — ${b.logins.map((l) => l.service).join(", ")}`);
  }
  if (dead.length) {
    out.push("", "**Do not use:**", "");
    for (const b of dead) out.push(`- \`${b.address}\` — ${b.status}${b.note ? ` (${b.note})` : ""}`);
  }
  const store = storageMarkdown(opts.storage ?? storageDesk(boxes));
  if (store) out.push(store);
  out.push("", `_Written from Profiles › Email desk. ${live.length} live address${live.length === 1 ? "" : "es"}, ${providerCount(live)}._`);
  return out.join("\n");
}

function providerCount(boxes: Mailbox[]): string {
  const by = new Map<string, number>();
  for (const b of boxes) {
    const p = providerOf(b.address) || "unknown";
    by.set(p, (by.get(p) ?? 0) + 1);
  }
  return [...by.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([p, n]) => `${n} on ${p}`)
    .join(", ");
}
