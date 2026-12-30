// ---------------------------------------------------------------------------
// Email questions answered with no PC, no key and no network.
//
// The hub's rule is that a missing key degrades visibly and never kills a
// feature, so the desk's four everyday questions are arithmetic here rather
// than a model call:
//
//   "what email do I use for a supplier invoice?"  → routeFor, with the reason
//   "what are all my emails?"                      → the desk, grouped
//   "foodtv@gmail.com"                             → what it is, or file it
//   "which ones are drowning in spam?"             → the junk list
//
// Returns null when the question is not about email, so the ordinary offline
// reader carries on untouched.
// ---------------------------------------------------------------------------

import { addressesIn, dedupeKey, desk, findMail, guessPurpose, loadWord, mailIssues, ownerLabel, resolveMail, routeFor } from "./mail";
import { driveLine, storageDesk } from "./storage";
import { PURPOSE_BY_ID, type Mailbox } from "./types";
import type { AgentReply, ProfilesData } from "../types";

const MAIL_WORD = /\b(e-?mails?|inbox(es)?|addresse?s?|mailbox(es)?)\b/i;
const JUNK_WORD = /\b(spam|junk|unsubscribe|newsletters?|promos?)\b/i;
/** Unmistakably about the Drive storage emails — answered early. */
const DRIVE_Q = /\b(google drives?|overflow|(my|which|what|the|storage|next|full|other) drives?|last back ?up|backed up|back ?up date|(two|2|both|another|second) drives?)\b/i;
/** "storage" alone could be a storage unit in the record, so it waits for the late pass. */
const STORAGE_WORD = /\bstorage\b/i;

function reply(text: string, actions: AgentReply["actions"] = {}): AgentReply {
  return { text, actions, by: "offline" };
}

function nameFor(data: ProfilesData) {
  return (id: string) => data.nodes[id]?.name;
}

function describe(box: Mailbox, data: ProfilesData): string {
  const def = PURPOSE_BY_ID[box.purpose];
  const owner = ownerLabel(box, nameFor(data));
  const bits = [
    `${box.address} is your ${def.title.toLowerCase()} address`,
    owner ? `it belongs to ${owner}` : "nobody is recorded as owning it",
    box.takes.length ? `what goes there: ${box.takes.slice(0, 3).join("; ")}` : "nothing is listed as going there yet",
  ];
  if (box.status !== "active") bits.unshift(`it is ${box.status}`);
  const row = box.drive ? storageDesk([box]).rows[0] : undefined;
  return bits.join(". ") + "." + (row ? `\nIts drive: ${driveLine(row)}.` : "");
}

export interface MailOfflineOptions {
  /**
   * Answer the soft cases too.
   *
   * The desk is not the only place an address lives: a supplier's email is a
   * ROW inside their profile, and "what email do I use for my printing
   * suppliers?" is that row, not one of the owner's own fifteen. So the early
   * pass answers only what is unmistakably about the desk, the record search
   * gets its turn, and this flag is what the caller sets afterwards when the
   * search came back with nothing.
   */
  late?: boolean;
}

/** The desk's own answer, or null when the question is not about email. */
export function mailOffline(data: ProfilesData, input: string, opts: MailOfflineOptions = {}): AgentReply | null {
  const boxes = data.mail ?? [];
  const text = String(input ?? "").trim();
  if (!text) return null;
  const given = addressesIn(text);

  // --- they typed an address ------------------------------------------------
  if (given.length) {
    const known = given.map((a) => ({ a, box: findMail(boxes, a) }));
    const fresh = known.filter((k) => !k.box);
    if (!fresh.length) {
      const one = known[0].box as Mailbox;
      return known.length === 1
        ? reply(describe(one, data), { chips: ["What goes there?", "Who owns it?", "Mark it checked"] })
        : reply(
            known
              .map(({ box }) => `${box!.address} — ${PURPOSE_BY_ID[box!.purpose].title.toLowerCase()}${ownerLabel(box!, nameFor(data)) ? `, ${ownerLabel(box!, nameFor(data))}` : ""}`)
              .join("\n"),
          );
    }
    // Something new. Guess the job, never the owner — whose it is and what goes
    // there are exactly the two answers the desk exists to hold, so they are
    // asked for rather than invented.
    const changes = fresh.map((f, i) => {
      const purpose = guessPurpose(f.a);
      return { op: "add_mail" as const, ref: `new:m${i + 1}`, address: f.a, purpose, label: "" };
    });
    const guessed = changes.filter((c) => c.purpose !== "unsorted");
    const words =
      fresh.length === 1
        ? `I'll put ${fresh[0].a} on the desk${guessed.length ? ` as ${PURPOSE_BY_ID[guessed[0].purpose].title.toLowerCase()} — change that if it's wrong` : ", with no purpose yet"}.`
        : `I'll put ${fresh.length} addresses on the desk. ${guessed.length} of them I can guess the purpose of from the address itself; the rest need one.`;
    return reply(`${words}\n\nWhose ${fresh.length === 1 ? "is it" : "are they"}, and what should arrive there? Those two are what let me route anything to it later.`, {
      changes,
      chips: ["It's mine", "It's a channel", "Only signups go there"],
    });
  }

  // --- the storage drives ---------------------------------------------------
  if (DRIVE_Q.test(text) || (opts.late && STORAGE_WORD.test(text))) {
    const st = storageDesk(boxes);
    if (!st.rows.length)
      return reply(
        "No storage emails on the desk yet. Tell me the address, a name for its drive and what's in it — for example \"storagedump01@gmail.com is full of phone photos from 2019 to 2023\" — and I'll file it.",
        { chips: ["Add a storage email"] },
      );
    const lines = st.rows.map((r) => `${r.box.address} — ${driveLine(r)}${r.drive.holds.length ? `\n   holds ${r.drive.holds.join("; ")}` : ""}`);
    const filling = st.rows.find((r) => r.drive.state === "filling");
    const tail = [
      filling ? `New backups go to ${filling.drive.name} only. Anything already in another drive stays where it is and is not copied again.` : "No drive is marked as the one filling, so I can't say where the next backup should go — pick one.",
      st.issues.length ? `${st.issues.length} thing(s) to sort: ${st.issues.slice(0, 2).map((i) => i.issue.text).join(" ")}` : "",
    ].filter(Boolean);
    return reply(`${st.rows.length} storage email${st.rows.length === 1 ? "" : "s"}, in fill order:\n${lines.join("\n")}\n\n${tail.join("\n")}`, {
      chips: filling ? ["Which drive is next?", "Show copies in two drives"] : ["Make one the filling drive"],
      sources: st.rows.map((r) => r.box.id),
    });
  }

  if (!MAIL_WORD.test(text) && !JUNK_WORD.test(text)) return null;

  // --- the junk question ----------------------------------------------------
  if (JUNK_WORD.test(text) && /\b(which|what|where|worst|most|clean|sort|fix|drowning|buried)\b/i.test(text)) {
    const bad = boxes.filter((b) => b.spam.load === "drowning" || b.spam.load === "heavy").sort((a, b) => (a.spam.load === "drowning" ? -1 : 1) - (b.spam.load === "drowning" ? -1 : 1));
    if (!bad.length) return reply(boxes.length ? "None of your addresses are marked as buried in junk right now." : "There are no addresses on the desk yet.");
    const lines = bad.map((b) => `${b.address} — ${loadWord(b.spam.load)}${b.spam.unsubscribe.length ? `, ${b.spam.unsubscribe.length} sender(s) to unsubscribe from` : ", nothing listed to unsubscribe from yet"}`);
    return reply(`${bad.length} of your ${boxes.length} addresses are buried:\n${lines.join("\n")}`, { chips: ["List the worst senders", "Make a spam catcher"] });
  }

  // --- the whole desk -------------------------------------------------------
  if (/\b(all|every|list|how many|what are|show|overview|organi[sz]e)\b/i.test(text) && MAIL_WORD.test(text)) {
    if (!boxes.length) return reply("No email addresses on the desk yet. Paste them in — one a line is fine — and I'll file each one and ask what it's for.");
    const groups = desk(boxes);
    const lines = groups.map((g) => `${g.purpose.title}: ${g.boxes.map((b) => b.address).join(", ")}`);
    const risks = boxes.flatMap((b) => mailIssues(b, boxes)).filter((i) => i.level === "risk").length;
    const unsorted = boxes.filter((b) => b.purpose === "unsorted").length;
    const tail = [unsorted ? `${unsorted} still has no purpose` : "", risks ? `${risks} thing(s) worth fixing` : ""].filter(Boolean).join(", ");
    return reply(`${boxes.length} addresses across ${groups.length} purposes.\n${lines.join("\n")}${tail ? `\n\n${tail}.` : ""}`, {
      chips: unsorted ? ["Sort the unsorted ones"] : ["What's worth fixing?"],
    });
  }

  // --- "what email do I use for …" ------------------------------------------
  const forWhat = text
    .replace(/^.*?\b(e-?mails?|inbox|address(es)?|mailbox)\b/i, "")
    .replace(/^\s*(do|should|would)?\s*(i|we|you)?\s*(use|go|send|give|put|sign up with)?\s*(for|to|with|on)?\s*/i, "")
    .replace(/[?.!]+$/, "")
    .trim();
  if (forWhat.length > 2) {
    const named = resolveMail(boxes, forWhat);
    if (named) return reply(describe(named, data));
    // Routing is a SUGGESTION derived from rules; a row the owner actually
    // stored ("Suppliers: northside.supply@gmail.com" inside the printing
    // business) is a fact. Facts answer first, so this waits for the late pass.
    const hits = opts.late ? routeFor(boxes, forWhat) : [];
    if (hits.length) {
      const top = hits[0];
      const why = top.why.length ? ` — ${top.why[0].toLowerCase()}` : "";
      const also = hits.slice(1).map((h) => `${h.box.address} (${PURPOSE_BY_ID[h.box.purpose].title.toLowerCase()})`);
      return reply(
        `${top.box.address}${why}. That's your ${PURPOSE_BY_ID[top.box.purpose].title.toLowerCase()} address${ownerLabel(top.box, nameFor(data)) ? `, ${ownerLabel(top.box, nameFor(data))}` : ""}.${also.length ? `\n\nOther possibilities: ${also.join(", ")}.` : ""}`,
        { sources: [top.box.id] },
      );
    }
    if (boxes.length && opts.late)
      return reply(
        `Nothing on your desk says it takes "${forWhat}". Rather than guess and put it somewhere you'd regret, tell me which address should take it and I'll add the rule.`,
        { chips: boxes.slice(0, 3).map((b) => b.label.slice(0, 40)) },
      );
  }

  if (!boxes.length && opts.late && MAIL_WORD.test(text))
    return reply("There are no email addresses on the desk yet. Paste them in and I'll file each one — what it's for, whose it is, and what should arrive there.");
  return null;
}

/** True when two addresses reach the same inbox — exported for the page. */
export function sameInbox(a: string, b: string): boolean {
  return dedupeKey(a) === dedupeKey(b);
}
