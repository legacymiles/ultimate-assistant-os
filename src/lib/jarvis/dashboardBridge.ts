"use client";

// ---------------------------------------------------------------------------
// Jarvis ↔ the old Dashboard: what he can see, and the three things he can do.
//
// Folders, the Dashboard calendar and the family Lists moved into Jarvis, but
// their data did not move: folders and events live in this browser
// (localStorage, synced through app_state), Lists lives on the server. So:
//
//   · SEEING — `dashboardDigest()` summarises all three into the chat's
//     extra context, every question. Saved logins are never in it: the same
//     rule the folder assistant follows, a password never reaches a model.
//   · DOING — the agent may *propose* dashboard_add_note, dashboard_add_event
//     and lists_add_item. Like every other write they stop the loop and wait
//     for the owner's yes; on that yes, `runDashboardTool` performs them here,
//     in the browser, because that is where two of the three stores live.
// ---------------------------------------------------------------------------

import { createItem, ensureFolderPath, folderPathString, getData } from "@/lib/recall/store";
import { resolveDestination } from "@/lib/recall/rag";
import { createEvent, getEvents } from "@/lib/recall/calendar/store";
import { compareEvents, todayKey } from "@/lib/recall/calendar/types";
import { listsApi } from "@/lib/recall/lists/client";
import { getPhotos } from "@/lib/recall/photos/store";
import { ROLE_LABELS } from "@/lib/recall/photos/types";
import { identityDigest } from "@/lib/identity/registry";
import { identityCardsNow } from "@/lib/identity/sync";
import type { Folder } from "@/lib/recall/types";
import type { Priority } from "@/lib/recall/lists/types";

// record_set rides in this list because it is the same kind of thing: a write
// the agent may only propose, executed here in the browser because that is
// where the store lives. Its digest is NOT in dashboardDigest() — the Life
// Record belongs in the Chat tab's context, not in Studio's.
export const DASHBOARD_TOOL_NAMES = [
  "dashboard_add_note",
  "dashboard_add_event",
  "lists_add_item",
  "record_set",
  "folders_ask",
  // The Bills lane. These run here rather than on the PC agent because the
  // bills blob lives in this browser's localStorage: a tool that ran on the
  // PC would write a file nothing reads. runBillTool dispatches them.
  "bills_list",
  "bill_add",
  "bill_update",
  "bill_remove",
  "bill_mark_paid",
  "bill_set_payee",
];

/** "Trading > Gold Strategies", "Trading › Gold", "Trading / Gold" → ["Trading", "Gold …"]. */
export function splitFolderPath(raw: string): string[] {
  return raw
    .split(/\s*(?:>|›|\/|\\)\s*/)
    .map((s) => s.trim())
    .filter(Boolean);
}

export function isDashboardTool(name: string): boolean {
  return DASHBOARD_TOOL_NAMES.includes(name);
}

/** "Recipes / Desserts" — the path a person would say out loud. */
function pathOf(folders: Folder[], f: Folder): string {
  const parts = [f.name];
  let cur = f.parentId ? folders.find((x) => x.id === f.parentId) : undefined;
  for (let guard = 0; cur && guard < 12; guard += 1) {
    parts.unshift(cur.name);
    cur = cur.parentId ? folders.find((x) => x.id === cur!.parentId) : undefined;
  }
  return parts.join(" / ");
}

/** Case- and punctuation-blind match on a folder's name or full path. */
export function findFolder(folders: Folder[], name: string): Folder | undefined {
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9/]+/g, "");
  const want = norm(name);
  if (!want) return undefined;
  return (
    folders.find((f) => norm(pathOf(folders, f)) === want) ??
    folders.find((f) => norm(f.name) === want) ??
    folders.find((f) => norm(f.name).includes(want))
  );
}

/**
 * Everything Jarvis should know about the Dashboard side, in a few thousand
 * characters. Lists are fetched from the server, so this is async; a failed
 * fetch drops that section and says so rather than implying the lists are empty.
 */
export async function dashboardDigest(question = ""): Promise<string> {
  const out: string[] = [];
  const data = getData();
  const safe = data.items.filter((i) => i.kind !== "credential");

  // WHO THE PEOPLE ARE. Profiles is the one record of every person (see
  // lib/identity): name, nicknames, relationship, facts, and the same id
  // Camera Autopilot and the Images library use. People the message names lead
  // with their details; a word that fits two people is flagged so Jarvis asks.
  // Photos-tab people not yet in Profiles are listed after, so nobody the
  // owner named before this change goes missing.
  const photos = getPhotos();
  const cards = identityCardsNow();
  const people = identityDigest(cards, question);
  if (people) out.push(people);
  const counts = new Map<string, number>();
  for (const i of safe) for (const id of i.people ?? []) counts.set(id, (counts.get(id) ?? 0) + 1);
  // Only people Jarvis may see (hidden or archived profiles have no card).
  const visible = new Set(cards.map((c) => c.id));
  const looks = photos.people.filter((p) => p.identityId && visible.has(p.identityId) && p.sheet?.appearance);
  if (looks.length)
    out.push(
      "WHAT THEY LOOK LIKE (written from the reference photos authorized in each profile; @their-name in a Studio prompt means this person):\n" +
        looks.map((p) => `- ${p.name} [identity ${p.identityId}], ${counts.get(p.id) ?? 0} photos filed: ${p.sheet!.appearance}`).join("\n"),
    );
  const legacy = photos.people.filter((p) => !p.identityId);
  if (legacy.length) {
    const lines = legacy.map((p) => {
      const n = counts.get(p.id) ?? 0;
      return `- ${p.name} — ${ROLE_LABELS[p.role].toLowerCase()}, ${n ? `${n} photo${n === 1 ? "" : "s"} filed` : "no photos filed yet"}${p.notes ? `. Note: ${p.notes}` : ""}`;
    });
    out.push(`ALSO NAMED IN THE PHOTOS TAB (no profile yet, so not recognised by face):\n${lines.join("\n")}`);
  }

  const described = photos.categories.filter((c) => c.sheet?.appearance);
  if (described.length) {
    out.push(
      `PHOTO FOLDERS THE OWNER TAUGHT BY EXAMPLE (@-mentionable in Studio too):\n${described
        .map((c) => `- ${c.name}: ${c.sheet?.appearance}`)
        .join("\n")}`,
    );
  }

  if (data.folders.length) {
    const counts = new Map<string, number>();
    for (const i of safe) if (i.folderId) counts.set(i.folderId, (counts.get(i.folderId) ?? 0) + 1);
    const lines = data.folders
      .map((f) => `- ${pathOf(data.folders, f)} (${counts.get(f.id) ?? 0})`)
      .sort()
      .slice(0, 80);
    out.push(`DASHBOARD FOLDERS (path, item count):\n${lines.join("\n")}`);
  }

  if (safe.length) {
    const recent = [...safe]
      .sort((a, b) => (b.updatedAt ?? "").localeCompare(a.updatedAt ?? ""))
      .slice(0, 25)
      .map((i) => {
        const f = data.folders.find((x) => x.id === i.folderId);
        const gist = (i.summary || i.body || "").replace(/\s+/g, " ").slice(0, 110);
        return `- [${i.kind}] ${i.title}${f ? ` — in ${pathOf(data.folders, f)}` : ""}${gist ? `: ${gist}` : ""}`;
      });
    out.push(`MOST RECENT DASHBOARD ITEMS (saved logins are never shown to you):\n${recent.join("\n")}`);
  }

  // All of today, not upcoming(): that drops a 10:00 appointment at 11:00, and
  // "what's on today?" asked at lunch would then miss the morning.
  const today = todayKey();
  const events = getEvents()
    .filter((e) => e.date >= today)
    .sort(compareEvents)
    .slice(0, 15);
  if (events.length) {
    out.push(
      `EVENTS ON THE OWNER'S OWN CALENDAR, TODAY (${today}) ONWARD:\n${events
        .map((e) => `- ${e.date}${e.time ? ` ${e.time}` : ""} ${e.title}${e.location ? ` @ ${e.location}` : ""}`)
        .join("\n")}`,
    );
  }

  try {
    const board = await listsApi.load();
    const open = board.items.filter((i) => !i.done);
    const byList = board.lists
      .filter((l) => !l.hidden)
      .map((l) => {
        const rows = open.filter((i) => i.listId === l.id);
        if (!rows.length) return "";
        const who = (id: string) => board.members.find((m) => m.id === id)?.name ?? "someone";
        return `${l.name}: ${rows
          .slice(0, 15)
          .map((i) => `${i.text}${i.priority ? ` (${i.priority})` : ""}${i.dueDate ? ` due ${i.dueDate}` : ""} [${who(i.authorId)}${i.private ? ", private" : ""}]`)
          .join("; ")}`;
      })
      .filter(Boolean);
    out.push(
      `FAMILY LISTS (open items; list names: ${board.lists.filter((l) => !l.hidden).map((l) => l.name).join(", ")}):\n${
        byList.length ? byList.join("\n") : "(all lists are empty)"
      }`,
    );
  } catch {
    out.push("FAMILY LISTS: could not be read just now — do not assume they are empty.");
  }

  // 8000, up from 7000: the people block earns the extra room, and the chat
  // route still slices this whole context at 10000.
  return out.join("\n\n").slice(0, 8000);
}

function str(args: Record<string, unknown>, key: string): string {
  const v = args[key];
  return typeof v === "string" ? v.trim() : "";
}

/**
 * Carry out a confirmed dashboard action. Only ever called from a confirm
 * card's yes (chat or voice), never from the agent loop.
 */
export async function runDashboardTool(name: string, args: Record<string, unknown>): Promise<string> {
  if (name === "dashboard_add_note") {
    const data = getData();
    const folderName = str(args, "folder");
    const title = str(args, "title") || "Note from Jarvis";
    // New Jarvis's tool names the text `body`; the old Chat's names it
    // `content`. Reading only `content` saved every New Jarvis note EMPTY.
    const body = str(args, "content") || str(args, "body");
    // Nested paths: walk the real tree first ("trading > gold strategies"
    // lands on Trading › Gold Strategies), then a one-name match anywhere,
    // and only then create the missing steps — the owner saw this exact path
    // on the confirm card before this ran.
    const segs = splitFolderPath(folderName);
    let folderId: string | null = null;
    let created = 0;
    if (segs.length) {
      const steps = resolveDestination(segs, data.folders);
      const loose = segs.length === 1 ? findFolder(data.folders, segs[0]) : undefined;
      if (steps.length && steps.every((s) => s.exists)) folderId = steps[steps.length - 1].folderId;
      else if (loose) folderId = loose.id;
      else {
        created = steps.filter((s) => !s.exists).length;
        folderId = ensureFolderPath(segs, false).folderId;
      }
    }
    createItem({
      title,
      body,
      summary: body.slice(0, 200),
      kind: "note",
      source: "manual",
      folderId,
      tags: [],
    });
    const where = folderId ? folderPathString(getData().folders, folderId) : "Unfiled";
    return `Saved "${title}" to ${where}${created ? ` (created ${created} new folder${created === 1 ? "" : "s"})` : ""}.`;
  }

  if (name === "folders_ask") {
    // The Folders agent, asked by another Jarvis chat. Read-only here: any
    // change it proposes is reported back, never applied — saving goes
    // through dashboard_add_note and its confirm card.
    const { askAgent } = await import("@/lib/recall/agent");
    const data = getData();
    const r = await askAgent(str(args, "question"), data);
    const sources = r.citations
      .map((id) => data.items.find((i) => i.id === id))
      .filter((i): i is NonNullable<typeof i> => Boolean(i))
      .map((i) => `- ${i.title} — ${folderPathString(data.folders, i.folderId)}`);
    const proposed = r.actions
      .map((a) => (a.type === "create_note" ? `save "${a.title}" to ${a.path.join(" › ") || "Unfiled"}` : a.type.replace(/_/g, " ")))
      .slice(0, 4);
    return [
      r.answer,
      sources.length ? `Sources:\n${sources.join("\n")}` : "",
      proposed.length ? `Folders also suggested (not done): ${proposed.join("; ")}.` : "",
    ]
      .filter(Boolean)
      .join("\n\n");
  }

  if (name === "dashboard_add_event") {
    const date = str(args, "date");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error("That event has no valid date.");
    const time = str(args, "time");
    const remind = Number(args.reminder_minutes);
    createEvent({
      title: str(args, "title"),
      date,
      time: /^\d{2}:\d{2}$/.test(time) ? time : null,
      location: str(args, "location"),
      notes: str(args, "notes"),
      reminders: Number.isFinite(remind) && remind >= 0 ? [remind] : [1440],
      source: "agent",
    });
    return "Added to your calendar.";
  }

  if (name === "lists_add_item") {
    const board = await listsApi.load();
    const want = str(args, "list").toLowerCase().replace(/[^a-z]/g, "");
    const list =
      board.lists.find((l) => l.name.toLowerCase().replace(/[^a-z]/g, "") === want) ??
      board.lists.find((l) => want && l.name.toLowerCase().replace(/[^a-z]/g, "").includes(want)) ??
      board.lists.find((l) => l.id === "todo")!;
    const p = str(args, "priority");
    const priority: Priority = p === "urgent" || p === "low" || p === "wish" ? p : null;
    const due = str(args, "due_date");
    await listsApi.addItem({
      listId: list.id,
      text: str(args, "text"),
      priority,
      dueDate: /^\d{4}-\d{2}-\d{2}$/.test(due) ? due : undefined,
      private: args.private === true,
    });
    return `Added to ${list.name}${args.private === true ? " (private)" : ""}.`;
  }

  if (name === "record_set") {
    return runRecordSet(args);
  }

  if (name.startsWith("bill")) {
    return runBillTool(name, args);
  }

  throw new Error(`Unknown dashboard action ${name}.`);
}

/**
 * The Bills chat's six tools.
 *
 * Imported lazily for the same reason record_set is: the bills module pulls in
 * the Profiles tree and the finance date engine, and a chat that never asks
 * about money should not pay for them.
 */
async function runBillTool(name: string, args: Record<string, unknown>): Promise<string> {
  const chat = await import("@/lib/bills/chat");
  switch (name) {
    case "bills_list":
      return chat.billsListFromChat(args);
    case "bill_add":
      return chat.billAddFromChat(args);
    case "bill_update":
      return chat.billUpdateFromChat(args);
    case "bill_remove":
      return chat.billRemoveFromChat(args);
    case "bill_mark_paid":
      return chat.billMarkPaidFromChat(args);
    case "bill_set_payee":
      return chat.billSetPayeeFromChat(args);
    default:
      throw new Error(`Unknown bill action ${name}.`);
  }
}

/**
 * Write what the owner just confirmed into the Life Record.
 *
 * Sensitive keys are refused here even though they are also withheld from the
 * prompt. The prompt rule keeps Jarvis from KNOWING a Social Security number;
 * this one keeps him from writing one — and the two failures are different, so
 * they need two guards. A model that hallucinates an SSN into record_set must
 * bounce off something, not land in the store the owner trusts most.
 */
async function runRecordSet(args: Record<string, unknown>): Promise<string> {
  const { getRecord, saveRecord, setField, addEntry } = await import("./record/store");
  const { isSensitive, groupById } = await import("./record/types");

  let record = getRecord();
  const origin = str(args, "because") || "Jarvis, from your conversation";
  const wrote: string[] = [];
  const refused: string[] = [];

  const fields = args.fields && typeof args.fields === "object" ? (args.fields as Record<string, unknown>) : {};
  for (const [key, raw] of Object.entries(fields)) {
    const value = typeof raw === "string" ? raw.trim() : "";
    if (!value) continue;
    if (isSensitive(key)) {
      refused.push(key);
      continue;
    }
    const before = record;
    record = setField(record, key, value, "jarvis", origin);
    if (record !== before && record.fields[key]) wrote.push(key);
  }

  if (Array.isArray(args.entries)) {
    for (const item of args.entries.slice(0, 12)) {
      const e = (item ?? {}) as Record<string, unknown>;
      const groupId = typeof e.group === "string" ? e.group : "";
      const group = groupById(groupId);
      if (!group) continue;
      const values: Record<string, string> = {};
      if (e.values && typeof e.values === "object") {
        for (const [k, v] of Object.entries(e.values as Record<string, unknown>)) {
          if (typeof v !== "string" || !v.trim()) continue;
          if (isSensitive(k, groupId)) {
            refused.push(`${group.singular} ${k}`);
            continue;
          }
          values[k] = v.trim();
        }
      }
      if (!Object.keys(values).length) continue;
      record = addEntry(record, groupId, values, "jarvis", origin);
      wrote.push(`a ${group.singular}`);
    }
  }

  if (!wrote.length) {
    return refused.length
      ? `Nothing saved. ${refused.join(", ")} can only be entered by you, on the Record tab.`
      : "Nothing to save — none of those were record fields.";
  }

  saveRecord(record);
  const tail = refused.length
    ? ` ${refused.join(", ")} was left out — enter that yourself on the Record tab.`
    : "";
  return `Saved ${wrote.length} to your Life Record.${tail}`;
}
