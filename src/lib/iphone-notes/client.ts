"use client";

// ---------------------------------------------------------------------------
// iPhone Notes in the browser: the live view, and running an approved item.
//
// An item only runs from here, after the owner tapped Approve. It runs FIRST,
// and only once it worked is the yes recorded — so a to-do that failed to save
// never shows as done, and never teaches Jarvis that the guess was right.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useRef, useState } from "react";
import { listsApi } from "@/lib/recall/lists/client";
import { createEvent } from "@/lib/recall/calendar/store";
import { addBirthday } from "@/lib/birthdays/store";
import { createItem, ensureFolderPath } from "@/lib/recall/store";
import { askJarvis } from "@/lib/new-jarvis/askEvent";
import { INBOX } from "@/lib/new-jarvis/requests";
import { PROJECTS } from "@/lib/catalog";
import { MAX_BODY, matchApp, splitList } from "./engine";
import type { AppRef, Decision, NoteItem, NoteView } from "./engine";
import { CannotBuildHere, queueNoteBuild, startNoteBuild, type NoteBuildTarget } from "./build";
import type { Draft, DraftBuild } from "./draft";

/** The apps a note can name, for matching "the music studio" to a real one. */
const APP_REFS = PROJECTS.map((p) => ({ slug: p.slug, title: p.title }));

/**
 * Two shopping lines mean the same thing when they read the same: "Eggs",
 * "eggs" and "- eggs " are one item. Used only to avoid adding a duplicate,
 * never to change what gets written.
 */
function listKey(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

export interface NotesView {
  notes: NoteView[];
  /** Notes the phone no longer has — the trail, newest first. */
  removed: { id: string; title: string; at: string }[];
  learning: { decisions: number; accepted: number };
  push: string;
  pushError: string;
  lastPushAt: string | null;
  lastFail: { at: string; shape: string; reason: string } | null;
  ai: boolean;
  now: string;
}

const API = "/api/iphone-notes";
/** New notes show up by themselves (checklist A1). */
const POLL_MS = 20_000;

async function call(init?: RequestInit, query = ""): Promise<NotesView> {
  let res: Response;
  try {
    res = await fetch(`${API}${query}`, { cache: "no-store", ...init, headers: init?.body ? { "Content-Type": "application/json" } : undefined });
  } catch {
    throw new Error("No connection — check your internet and try again.");
  }
  const body = (await res.json().catch(() => ({}))) as NotesView & { error?: string };
  if (!res.ok) throw new Error(body.error || "Something went wrong. Try again.");
  return body;
}

const post = (body: Record<string, unknown>) => call({ method: "POST", body: JSON.stringify(body) });

export function useIphoneNotes() {
  const [view, setView] = useState<NotesView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const alive = useRef(true);

  const load = useCallback(async () => {
    try {
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || "";
      const v = await call(undefined, `?tz=${encodeURIComponent(tz)}`);
      if (alive.current) {
        setView(v);
        setError(null);
      }
    } catch (e) {
      if (alive.current) setError(e instanceof Error ? e.message : "Couldn't load your notes.");
    }
  }, []);

  useEffect(() => {
    alive.current = true;
    void load();
    const t = window.setInterval(() => document.visibilityState === "visible" && void load(), POLL_MS);
    window.addEventListener("focus", load);
    return () => {
      alive.current = false;
      window.clearInterval(t);
      window.removeEventListener("focus", load);
    };
  }, [load]);

  // Notes still being read come back in a few seconds; check sooner while any are.
  const reading = view?.notes.some((n) => n.status === "reading") ?? false;
  useEffect(() => {
    if (!reading) return;
    const t = window.setTimeout(() => void load(), 4000);
    return () => window.clearTimeout(t);
  }, [reading, view, load]);

  const act = useCallback(async (body: Record<string, unknown>) => {
    const v = await post(body);
    setView(v);
    return v;
  }, []);

  return { view, error, load, act, setError };
}

export function decideItem(act: (b: Record<string, unknown>) => Promise<NotesView>, d: Decision) {
  return act({ action: "decide", ...d });
}

// ---------------------------------------------------------------------------
// The draft: the two passes, the features, and the build
// ---------------------------------------------------------------------------

/**
 * Enhance, through the one enhancer the rest of Jarvis uses.
 *
 * Deliberately not a second copy on the notes route: ✦ Enhance above the chat,
 * Goal check, the board and this button should all produce the same prompt
 * from the same words, and two implementations drift within a month. The
 * route never fails — with no key it returns the offline Felix draft — so
 * `notice` is how the card says the answer was the plain one.
 */
export async function enhanceRequest(text: string): Promise<{ prompt: string; notice: string }> {
  const res = await fetch("/api/new-jarvis/enhance", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text }),
  });
  const body = (await res.json().catch(() => ({}))) as {
    brief?: { prompt?: string };
    notice?: string;
    error?: string;
  };
  if (!res.ok) throw new Error(body.error || "The enhancer didn't answer. Try again in a moment.");
  const prompt = body.brief?.prompt?.trim();
  if (!prompt) throw new Error("The enhancer came back empty, so nothing was changed.");
  return { prompt, notice: body.notice ?? "" };
}

/** Which app a buildable item is for, as the build and the brief need it. */
export function buildTargetFor(note: Pick<NoteView, "title">, item: Pick<NoteItem, "app">): NoteBuildTarget {
  const app = editTarget(item);
  return {
    noteTitle: note.title,
    ...(app ? { app: { slug: app.slug, title: app.title, path: `/apps/${app.slug}` } } : {}),
  };
}

export interface BuildOutcome {
  build: DraftBuild;
  /** What to tell the owner, in one line. */
  said: string;
  /** Why the PC couldn't do it, when it fell back to the queue. */
  fellBack: string;
}

/**
 * Build it. The PC first, In Queue only when the PC genuinely can't — and the
 * card is told which, so "filed it" is never passed off as "built it".
 *
 * Anything other than CannotBuildHere is a real failure (git refused, the
 * helper broke mid-start) and is thrown: falling back to a queue row there
 * would hide a bug behind a tidy message.
 */
export async function buildFromNote(target: NoteBuildTarget, draft: Draft): Promise<BuildOutcome> {
  try {
    const build = await startNoteBuild(target, draft);
    return {
      build,
      said: `Building on your PC${build.base ? ` from main at ${build.base}` : ""}.`,
      fellBack: "",
    };
  } catch (e) {
    if (!(e instanceof CannotBuildHere)) throw e;
    const build = await queueNoteBuild(target, draft, INBOX);
    return {
      build,
      said: target.app ? `Filed in ${target.app.title}'s task list.` : "Filed in In Queue's Inbox.",
      fellBack: e.message,
    };
  }
}

/**
 * Which app an "edit" item is for, resolved against the hub's own catalog.
 * Null when the note named none, or named something that is not an app — the
 * card says so rather than filing a change under a project it guessed.
 */
export function editTarget(i: Pick<NoteItem, "app">): AppRef | null {
  return i.app ? matchApp(i.app, APP_REFS) : null;
}

/** What Approve will do, in one line, for the button's label and the toast. */
export function actionLine(i: NoteItem): string {
  switch (i.action) {
    case "todo":
      return `Add to your to-do${i.date ? ` (due ${i.date})` : ""}`;
    case "buy": {
      // Read off the text, so an edit before approving changes the button too.
      const lines = splitList(i.text || i.label);
      return lines.length > 1 ? `Add ${lines.length} things to To-Buy` : `Add to To-Buy: ${lines[0] ?? i.label}`;
    }
    case "event":
      return `Add to your calendar on ${i.date}${i.time ? ` at ${i.time}` : ""}`;
    case "birthday":
      return `Add ${i.name}'s birthday (${i.when})`;
    case "memory":
      return "Save to Jarvis's memory";
    case "queue":
      return "Send to In Queue as a new idea";
    case "edit": {
      const app = editTarget(i);
      if (app) return `Send to ${app.title}'s task list`;
      return i.app
        ? `Send to In Queue — "${i.app}" isn't an app here, so pick the project first`
        : "Send to In Queue — no project named, so pick one first";
    }
    case "task":
      return "Have Jarvis do it in chat";
    case "save":
      return `Save to Folders › iPhone Notes${i.folder ? ` › ${i.folder}` : ""}`;
    case "ask":
      return "Answer to carry on";
    case "nothing":
      return "Mark as nothing to do";
  }
}

/**
 * Run an approved item for real. Throws a plain-English message when it
 * can't, so the page keeps the card waiting and says why.
 */
export async function runItem(note: Pick<NoteView, "title" | "body">, i: NoteItem, opts: { inJarvis: boolean }): Promise<string> {
  const source = `From your iPhone note "${note.title}"`;
  switch (i.action) {
    case "todo":
      await listsApi.addItem({ listId: "todo", text: i.text || i.label, dueDate: i.date ?? undefined, note: source });
      return `Added to your to-do: ${i.text || i.label}`;
    case "buy": {
      // `text` is the one source of truth: parseItems wrote the lines into it
      // newline-joined, so splitting it back gives the same list — and gives
      // the owner's list instead when they edited the text before approving.
      const lines = splitList(i.text || i.label);
      if (!lines.length) throw new Error("There's nothing on this list to add.");
      // What is already on the list is not added twice. A shopping note gets
      // re-sent every time the phone's automation runs, and a family board
      // with "eggs" on it four times is worse than one with none.
      const board = await listsApi.load();
      const already = new Set(
        board.items.filter((it) => it.listId === "buy" && !it.done).map((it) => listKey(it.text)),
      );
      const fresh = lines.filter((l) => {
        const k = listKey(l);
        if (!k || already.has(k)) return false;
        already.add(k);
        return true;
      });
      if (!fresh.length) {
        return lines.length > 1
          ? `All ${lines.length} were already on To-Buy — nothing added twice`
          : `"${lines[0]}" is already on To-Buy`;
      }
      for (const text of fresh) {
        await listsApi.addItem({ listId: "buy", text, dueDate: i.date ?? undefined, note: source });
      }
      const skipped = lines.length - fresh.length;
      return (
        `Added to To-Buy: ${fresh.join(", ")}` +
        (skipped ? ` (${skipped} already there)` : "")
      );
    }
    case "event": {
      if (!i.date) throw new Error("This event has no date — add one before approving.");
      createEvent({
        title: i.label || i.text,
        date: i.date,
        time: i.time ?? null,
        location: i.location,
        notes: `${source}.\n\n${note.body.slice(0, MAX_BODY)}`,
        reminders: i.time ? [1440, 60] : [1440],
        source: "agent",
      });
      return `On your calendar: ${i.label} — ${i.date}${i.time ? ` ${i.time}` : ""}`;
    }
    case "birthday": {
      const r = addBirthday({ name: i.name || i.label, relation: i.relation, date: i.when, notes: source });
      if ("error" in r) throw new Error(r.error);
      return `Birthday saved: ${i.name} (${i.when})`;
    }
    case "memory": {
      const res = await fetch("/api/jarvis/memory/save", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ memories: [{ source: "note", title: i.label || i.text.slice(0, 80), content: i.text, origin: "iphone-notes", tags: ["iphone-notes"] }] }),
      });
      const j = (await res.json().catch(() => ({}))) as { available?: boolean; error?: string; reason?: string };
      if (!res.ok) throw new Error(j.error || "Couldn't save it to memory.");
      if (j.available === false) throw new Error(j.reason || "Memory isn't set up on this account yet.");
      return "Saved to Jarvis's memory";
    }
    case "queue": {
      const res = await fetch("/api/new-jarvis/requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "add", text: `${i.text}\n\n(${source})` }),
      });
      if (!res.ok) throw new Error(((await res.json().catch(() => ({}))) as { error?: string }).error || "Couldn't add it to In Queue.");
      return "Sent to In Queue";
    }
    case "edit": {
      // A change to an app belongs in that app's own row of In Queue, which is
      // what `app:<slug>` is. The words the note used ("the music studio") are
      // resolved to a real slug, and anything unrecognised goes to the unfiled
      // Inbox instead — a change filed under a guessed project is worse than
      // one the owner still has to file.
      const app = editTarget(i);
      const folder = app ? `app:${app.slug}` : INBOX;
      const text = app
        ? `${app.title} (/apps/${app.slug}): ${i.text}\n\n(${source})`
        : `${i.app?.trim() || "App"}: ${i.text}\n\n(${source})`;
      const res = await fetch("/api/new-jarvis/requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "add", folder, text }),
      });
      if (!res.ok) throw new Error(((await res.json().catch(() => ({}))) as { error?: string }).error || "Couldn't file that change.");
      return app
        ? `Sent to ${app.title}'s task list`
        : "Sent to In Queue's Inbox — it isn't filed under a project yet";
    }
    case "task": {
      const text = `${i.text}\n\n(${source}: ${note.body.slice(0, MAX_BODY)})`;
      if (opts.inJarvis) {
        askJarvis({ text, send: true, mode: "do" });
        return "Jarvis is on it in chat";
      }
      // Outside Jarvis there is no chat to hand it to: it waits in In Queue instead.
      const res = await fetch("/api/new-jarvis/requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "add", text }),
      });
      if (!res.ok) throw new Error("Couldn't hand that job over.");
      return "Sent to In Queue — open Jarvis to run it";
    }
    case "save": {
      const path = ["iPhone Notes", ...(i.folder ? i.folder.split(/\s*›\s*/).filter(Boolean).slice(0, 2) : [])];
      const { folderId } = ensureFolderPath(path);
      createItem({ title: i.label || note.title, body: note.body, summary: i.text.slice(0, 280), kind: "note", source: "manual", folderId, tags: ["iphone-notes"] });
      return `Saved to Folders › ${path.join(" › ")}`;
    }
    case "ask":
      // Unreachable through the page, which shows a question an answer box
      // instead of an Approve button. Kept explicit so that if some other
      // caller ever approves one, nothing is written anywhere.
      throw new Error("Answer the question instead — there's nothing to run yet.");
    case "nothing":
      return "Marked as nothing to do";
  }
}
