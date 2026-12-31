"use client";

// ---------------------------------------------------------------------------
// Self-Improving Apps, in the browser.
//
// The scan is local and free, so it reruns on a timer rather than on a button:
// every minute the page re-reads the signals it can reach and recomputes the
// board. That is what "always looking" means here — not a background job
// somebody has to keep alive, but a measurement cheap enough to simply repeat.
//
// Every signal is optional. A crash log that 401s or a 24/7 queue with no
// database means fewer pieces of evidence, never a broken page: the record
// and edit-log half is bundled with the app and always there.
//
// The owner's buttons are optimistic — the same pure functions the route uses
// patch the stored doc on screen first, and the server's answer replaces it
// (or the old doc is put back and the server's sentence shown).
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  accept as acceptPure,
  addChat,
  addOwnIdeas,
  board as buildBoard,
  deny as denyPure,
  markShipped as shipPure,
  undecide as undecidePure,
  type Board,
  type BoardQuery,
} from "./decide";
import { allFacts, appRefs, crashFactsBySlug, crashesBySlug, editLinesFor, queueOpenBySlug, queueStuckBySlug, recordBySlug, tilesFrom, type AppTile, type Counts } from "./facts";
import type { ErrorEntry } from "../site-errors/log";
import { scan, summarize, type AppFacts, type ScanSummary } from "./scan";
import { buildDeepenDigest, draftFromChat, offlineReply, MIN_IDEA_CHARS } from "./chat";
import { coerceDoc, emptyDoc, type ImproveDoc, type Improvement } from "./types";
import { readChatModel } from "@/lib/new-jarvis/useChatModel";
import { reportCaught } from "@/lib/site-errors/client";

/** How often the page re-reads its signals. Cheap: four small GETs. */
export const RESCAN_MS = 60_000;

export type Phase = "loading" | "ready" | "signed-out" | "error";

export interface UseSelfImproving {
  phase: Phase;
  /** One sentence when something went wrong, else "". */
  problem: string;
  /** What the owner has decided, as stored. */
  doc: ImproveDoc;
  /** Every app, strongest need first. */
  tiles: AppTile[];
  facts: AppFacts[];
  /** The board for the current query. */
  board: Board;
  summary: ScanSummary;
  /** ISO of the last scan, for the "looking" line. */
  scannedAt: string;
  /** True while a scan is running, so the pulse can show it. */
  scanning: boolean;
  /** True while a decision is in flight. */
  busy: string | null;
  /** Which signals the scan could actually read this time. */
  reached: { records: boolean; crashes: boolean; queue: boolean; tasks: boolean };

  rescan: () => void;
  acceptIdea: (idea: Improvement) => Promise<void>;
  denyIdea: (idea: Improvement, note?: string) => Promise<void>;
  shipIdea: (idea: Improvement) => Promise<void>;
  reopenIdea: (idea: Improvement) => Promise<void>;
  /** Type an idea. Makes the card offline first, then asks for extras. */
  say: (text: string, openSlug?: string) => Promise<void>;
  /** Ask a model to look harder at one app. */
  deepen: (slug: string) => Promise<void>;
  thinking: boolean;
}

async function getJson<T>(url: string): Promise<T | null> {
  try {
    const res = await fetch(url, { cache: "no-store" });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

export function useSelfImproving(query: BoardQuery = {}): UseSelfImproving {
  const [phase, setPhase] = useState<Phase>("loading");
  const [problem, setProblem] = useState("");
  const [doc, setDoc] = useState<ImproveDoc>(emptyDoc);
  const [counts, setCounts] = useState<Counts>({});
  const [reached, setReached] = useState({ records: true, crashes: false, queue: false, tasks: false });
  const [scannedAt, setScannedAt] = useState("");
  const [scanning, setScanning] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [thinking, setThinking] = useState(false);
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  /** Re-read every signal. Never throws: a signal that refuses is simply absent. */
  const rescan = useCallback(async () => {
    setScanning(true);
    const [errors, queue, tasks] = await Promise.all([
      getJson<{ open?: ErrorEntry[] }>("/api/site-errors"),
      getJson<{ doc?: { requests?: { folder?: string }[] } }>("/api/new-jarvis/requests"),
      getJson<{ tasks?: { app?: string; status?: string }[] }>("/api/queue247/tasks"),
    ]);
    if (!alive.current) return;
    setCounts({
      crashes: errors?.open ? crashesBySlug(errors.open) : {},
      // The same crashes weighed, so an improvement can say which one to start
      // with and whether this deploy caused it.
      crashFacts: errors?.open ? crashFactsBySlug(errors.open, new Date(), process.env.NEXT_PUBLIC_RELEASE) : {},
      queueOpen: queue?.doc?.requests ? queueOpenBySlug(queue.doc.requests) : {},
      queueStuck: tasks?.tasks ? queueStuckBySlug(tasks.tasks) : {},
    });
    setReached({ records: true, crashes: !!errors?.open, queue: !!queue?.doc, tasks: !!tasks?.tasks });
    setScannedAt(new Date().toISOString());
    setScanning(false);
  }, []);

  // First load: the stored decisions, then a scan.
  useEffect(() => {
    let gone = false;
    (async () => {
      try {
        const res = await fetch("/api/self-improving", { cache: "no-store" });
        if (gone) return;
        if (res.status === 401) {
          setPhase("signed-out");
          setProblem("Sign in to see your apps' improvements.");
          return;
        }
        if (!res.ok) {
          const j = (await res.json().catch(() => null)) as { error?: string } | null;
          setPhase("error");
          setProblem(j?.error ?? "Couldn't read your decisions.");
          return;
        }
        const j = (await res.json()) as { doc?: unknown };
        setDoc(coerceDoc(j.doc));
        setPhase("ready");
      } catch {
        if (!gone) {
          setPhase("error");
          setProblem("Couldn't reach the server — check your connection.");
        }
      }
      if (!gone) void rescan();
    })();
    return () => {
      gone = true;
    };
  }, [rescan]);

  // Always looking: a rescan a minute, paused while the tab is hidden so a
  // page left open overnight is not quietly polling.
  useEffect(() => {
    if (phase !== "ready") return;
    const tick = () => {
      if (document.visibilityState === "visible") void rescan();
    };
    const id = window.setInterval(tick, RESCAN_MS);
    document.addEventListener("visibilitychange", tick);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [phase, rescan]);

  const facts = useMemo(() => allFacts(counts), [counts]);
  const found = useMemo(() => scan({ apps: facts, now: new Date(scannedAt || Date.now()) }), [facts, scannedAt]);
  const board = useMemo(
    () => buildBoard(found, doc, new Date(scannedAt || Date.now()), query),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [found, doc, scannedAt, query.view, query.slug, query.kind, query.search],
  );
  const openByApp = useMemo(
    () => buildBoard(found, doc, new Date(scannedAt || Date.now()), { view: "open" }).byApp,
    [found, doc, scannedAt],
  );
  const tiles = useMemo(() => tilesFrom(facts, openByApp), [facts, openByApp]);
  const summary = useMemo(() => summarize(facts, found), [facts, found]);

  /** One POST, with the doc patched first and put back if the server refuses. */
  const send = useCallback(
    async (body: Record<string, unknown>, optimistic: (d: ImproveDoc) => ImproveDoc, key: string) => {
      const before = doc;
      setBusy(key);
      setProblem("");
      setDoc(optimistic(before));
      try {
        const res = await fetch("/api/self-improving", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(body),
        });
        const j = (await res.json().catch(() => null)) as { doc?: unknown; error?: string } | null;
        if (!res.ok) {
          setDoc(before);
          setProblem(j?.error ?? "That didn't go through.");
          // Logged as well as shown: a decision that silently failed to save
          // is exactly the kind of thing nobody reports and everybody hits.
          reportCaught(j?.error ?? `HTTP ${res.status}`, `self-improving/${String(body.action)}`);
          return;
        }
        if (j?.doc) setDoc(coerceDoc(j.doc));
      } catch (err) {
        setDoc(before);
        setProblem("Couldn't reach the server — check your connection.");
        reportCaught(err, `self-improving/${String(body.action)}`);
      } finally {
        if (alive.current) setBusy(null);
      }
    },
    [doc],
  );

  const acceptIdea = useCallback(
    async (idea: Improvement) => {
      await send({ action: "accept", improvement: idea }, (d) => acceptPure(d, idea.id, new Date()), idea.id);
      void rescan();
    },
    [send, rescan],
  );

  const denyIdea = useCallback(
    (idea: Improvement, note?: string) =>
      send({ action: "deny", id: idea.id, note }, (d) => denyPure(d, idea.id, new Date(), note), idea.id),
    [send],
  );

  const shipIdea = useCallback(
    (idea: Improvement) => send({ action: "shipped", id: idea.id }, (d) => shipPure(d, idea.id, new Date()), idea.id),
    [send],
  );

  const reopenIdea = useCallback(
    (idea: Improvement) => send({ action: "undecide", id: idea.id }, (d) => undecidePure(d, idea.id), idea.id),
    [send],
  );

  /**
   * The owner types an idea.
   *
   * The card is made here, with no model: their sentence becomes a real,
   * acceptable card before anything is sent. The model is then asked what
   * their idea needs alongside it, and whatever it proposes lands in
   * To decide like any other suggestion.
   */
  const say = useCallback(
    async (text: string, openSlug?: string) => {
      const now = new Date();
      const idea = draftFromChat({ text, apps: appRefs(), open: openSlug, now });
      if (!idea) {
        setProblem(
          text.trim().length < MIN_IDEA_CHARS
            ? "That was too short to file — give me a sentence."
            : "I couldn't read that as an idea. Try saying what should change.",
        );
        return;
      }
      await send(
        { action: "idea", improvement: idea, said: text, reply: offlineReply(idea, text) },
        (d) => addChat(addOwnIdeas(d, [idea]), "you", text, [idea.id], now),
        idea.id,
      );

      // Then ask what it needs alongside it. Failure here changes nothing:
      // their card is already saved and acceptable.
      setThinking(true);
      try {
        const record = idea.slug ? recordBySlug(idea.slug) : null;
        const digest = buildDeepenDigest({
          app: {
            slug: idea.slug,
            title: idea.app,
            whatItDoes: record?.whatItDoes ?? "",
            features: record?.features ?? [],
            mustKeep: record?.mustKeep ?? [],
            requested: record?.requested ?? [],
          },
          edits: idea.slug ? editLinesFor(idea.slug) : [],
          known: found.filter((f) => f.slug === idea.slug).map((f) => f.title),
          denied: Object.keys(doc.decisions)
            .filter((id) => doc.decisions[id].status === "denied")
            .map((id) => id.split(":").slice(2).join(" ")),
        });
        const res = await fetch("/api/self-improving/chat", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ mode: "chat", said: text, digest, model: readChatModel() }),
        });
        const j = (await res.json().catch(() => null)) as
          | { reply?: string; improvements?: unknown[]; notice?: string }
          | null;
        if (!alive.current || !j) return;
        const extra = (j.improvements ?? []) as Improvement[];
        const line = j.reply || j.notice || "";
        if (!line && !extra.length) return;
        await send(
          { action: "idea", improvement: extra[0] ?? idea, reply: line },
          (d) => addChat(addOwnIdeas(d, extra), "jarvis", line || "Added what it needs alongside it.", extra.map((e) => e.id), new Date()),
          idea.id,
        );
        // Extras past the first are saved one at a time: the route takes one
        // card a call, and a half-saved batch would show cards that vanish on
        // reload.
        for (const e of extra.slice(1)) {
          await fetch("/api/self-improving", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ action: "idea", improvement: e }),
          });
        }
        if (extra.length > 1) {
          const fresh = await getJson<{ doc?: unknown }>("/api/self-improving");
          if (fresh?.doc && alive.current) setDoc(coerceDoc(fresh.doc));
        }
      } catch (err) {
        // Their card is saved; the extras are a bonus. Still logged, because a
        // chat that quietly stops adding anything looks like a dead feature.
        reportCaught(err, "self-improving/chat");
      } finally {
        if (alive.current) setThinking(false);
      }
    },
    [send, found, doc],
  );

  /** A closer look at one app than the rules can manage. */
  const deepen = useCallback(
    async (slug: string) => {
      const record = recordBySlug(slug);
      if (!record) {
        setProblem("That app has no record yet, so there is nothing to read. Run npm run apps:records first.");
        return;
      }
      setThinking(true);
      setProblem("");
      try {
        const digest = buildDeepenDigest({
          app: {
            slug: record.slug,
            title: record.title,
            whatItDoes: record.whatItDoes,
            features: record.features,
            mustKeep: record.mustKeep,
            requested: record.requested,
          },
          edits: editLinesFor(slug),
          known: found.filter((f) => f.slug === slug).map((f) => f.title),
          denied: Object.keys(doc.decisions)
            .filter((id) => doc.decisions[id].status === "denied")
            .map((id) => id.split(":").slice(2).join(" ")),
        });
        const res = await fetch("/api/self-improving/chat", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ mode: "deepen", digest }),
        });
        const j = (await res.json().catch(() => null)) as { improvements?: unknown[]; notice?: string } | null;
        const extra = ((j?.improvements ?? []) as Improvement[]).filter((e) => e.slug === slug || !e.slug);
        if (!extra.length) {
          setProblem(j?.notice ?? "Nothing new stood out beyond the scan.");
          return;
        }
        for (const e of extra) {
          await fetch("/api/self-improving", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ action: "idea", improvement: { ...e, slug: e.slug || slug, app: record.title } }),
          });
        }
        const fresh = await getJson<{ doc?: unknown }>("/api/self-improving");
        if (fresh?.doc && alive.current) setDoc(coerceDoc(fresh.doc));
      } catch (err) {
        setProblem("Couldn't reach the AI just now — the scan above is still live.");
        reportCaught(err, "self-improving/deepen");
      } finally {
        if (alive.current) setThinking(false);
      }
    },
    [found, doc],
  );

  return {
    phase,
    problem,
    doc,
    tiles,
    facts,
    board,
    summary,
    scannedAt,
    scanning,
    busy,
    reached,
    rescan: () => void rescan(),
    acceptIdea,
    denyIdea,
    shipIdea,
    reopenIdea,
    say,
    deepen,
    thinking,
  };
}
