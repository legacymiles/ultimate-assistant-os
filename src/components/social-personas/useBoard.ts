"use client";

// ---------------------------------------------------------------------------
// The persona board, live, for whichever studio is showing it.
//
// Personas Studio and Video Studio are two views of the same channels, so they
// run the same controller: one board in memory for the whole page, one save,
// one account sync, one queue poll. Held outside React so a change made through
// Jarvis's chat is on the planner the moment it lands.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useRef } from "react";
import { create } from "zustand";
import { useRemotePull } from "@/lib/sync/useSync";
import { KEY, loadBoard, saveBoard, upsertPersona } from "@/lib/social-personas/store";
import { localDay, mergePosts, uid } from "@/lib/social-personas/logic";
import { deriveLessons } from "@/lib/social-personas/learn";
import { withFollowerPoint, withResult } from "@/lib/social-personas/studio";
import { PLATFORM_NAME, type Board, type Persona, type Post } from "@/lib/social-personas/types";
import { api, type PublicJob } from "./api";

export type Mutate = (id: string, fn: (p: Persona) => Persona) => void;
export type Flash = (text: string, bad?: boolean) => void;

/** Connected accounts older than this re-sync by themselves when a studio opens. */
const STALE_MS = 3 * 3_600_000;
const POLL_MS = 60_000;

const useShared = create<{ board: Board; loaded: boolean }>(() => ({ board: { version: 1, personas: [] }, loaded: false }));

/** The board as of now, loading it on first use. */
export function boardNow(): Board {
  if (!useShared.getState().loaded) useShared.setState({ board: loadBoard(), loaded: true });
  return useShared.getState().board;
}

export function commitBoard(next: Board): void {
  useShared.setState({ board: next, loaded: true });
  saveBoard(next);
}

export function mutatePersona(id: string, fn: (p: Persona) => Persona): void {
  const b = boardNow();
  const p = b.personas.find((x) => x.id === id);
  if (p) commitBoard(upsertPersona(b, fn(p)));
}

/** A ref-shaped view of the board, so a callback always reads the latest. */
const boardRef = {
  get current(): Board {
    return boardNow();
  },
};
const commit = commitBoard;
const mutate: Mutate = mutatePersona;

/** Fold queue jobs into their drafts; a fresh post gets a row in Analytics straight away. */
export function applyJobsToBoard(jobs: PublicJob[], flash: Flash): void {
  let next = boardRef.current;
  let changed = false;
  for (const j of jobs) {
    const p = next.personas.find((x) => x.id === j.personaId);
    const d = p?.drafts.find((x) => x.id === j.draftId);
    if (!p || !d) continue;
    const prev = d.results.find((r) => r.accountId === j.accountId);
    if (j.status === "cancelled") {
      if (prev && (prev.status === "queued" || prev.status === "failed")) {
        next = upsertPersona(next, { ...p, drafts: p.drafts.map((x) => (x.id === d.id ? { ...x, results: x.results.filter((r) => r.accountId !== j.accountId) } : x)) });
        changed = true;
      }
      continue;
    }
    const status = j.status === "posted" ? "posted" : j.status === "inbox" ? "inbox" : j.status === "failed" ? "failed" : j.status === "publishing" ? "publishing" : "queued";
    if (prev && prev.status === status && prev.url === j.url && prev.error === (j.error ?? j.note)) continue;
    if (prev && (prev.status === "posted" || prev.status === "manual") && status !== "posted") continue;
    let persona: Persona = { ...p, drafts: p.drafts.map((x) => (x.id === d.id ? withResult(x, { accountId: j.accountId, status, url: j.url, error: j.error ?? j.note, at: j.updatedAt }) : x)) };
    if (status === "posted" && j.externalId && !p.posts.some((x) => x.externalId === j.externalId)) {
      const acc = p.accounts.find((a) => a.id === j.accountId);
      const post: Post = {
        id: uid("post_"),
        platform: acc?.platform ?? j.platform,
        url: j.url ?? "",
        externalId: j.externalId,
        caption: j.caption,
        title: d.title,
        hook: d.hook,
        postedAt: j.updatedAt,
        addedAt: j.updatedAt,
        stats: { views: 0, likes: 0, comments: 0 },
        source: "sync",
        draftId: d.id,
      };
      persona = { ...persona, posts: mergePosts(persona.posts, [post]) };
    }
    next = upsertPersona(next, persona);
    changed = true;
    if (status === "posted" && prev?.status !== "posted") flash(`Posted to ${PLATFORM_NAME[p.accounts.find((a) => a.id === j.accountId)?.platform ?? j.platform]}: “${d.title || "your post"}”`);
    if (status === "failed" && prev?.status !== "failed") flash(j.error ?? "A post didn't go through.", true);
  }
  if (changed) commitBoard(next);
}

export function useBoard(flash: Flash) {
  const { board, loaded } = useShared();
  const flashRef = useRef(flash);
  flashRef.current = flash;

  useEffect(() => {
    useShared.setState({ board: loadBoard(), loaded: true });
  }, []);
  useRemotePull(KEY, () => useShared.setState({ board: loadBoard(), loaded: true }));

  /**
   * Re-score the posts and write a new lesson set.
   *
   * Pure arithmetic, so it runs instantly and with no AI key — which is why it
   * can happen on open rather than behind a button the owner has to find.
   */
  const rederive = useCallback(
    (personaId: string) => {
      const p = boardRef.current.personas.find((x) => x.id === personaId);
      if (!p) return;
      const { set } = deriveLessons(p, localDay(), uid);
      mutate(personaId, (x) => ({ ...x, lessonLog: [set, ...(x.lessonLog ?? [])].slice(0, 40) }));
    },
    [],
  );

  // Every persona re-derives when the day turns or its post count moves — not
  // just the one being looked at, because the home screen shows each agent's
  // rule count, and an un-derived persona would sit there reporting zero,
  // which reads as "this one has learned nothing" rather than "nobody has
  // opened it today" (checklist A1).
  useEffect(() => {
    if (!loaded) return;
    const today = localDay();
    for (const p of boardRef.current.personas) {
      const head = p.lessonLog?.[0];
      if (!head || head.day !== today || head.postsConsidered !== p.posts.length) rederive(p.id);
    }
  }, [loaded, board.personas, rederive]);

  /** Pull an account's posts through its stored login, then refresh the brain. */
  const syncAccount = useCallback(
    async (personaId: string, accountId: string, quiet = false) => {
      const acc = boardRef.current.personas.find((p) => p.id === personaId)?.accounts.find((a) => a.id === accountId);
      if (!acc?.connectionId) return;
      const r = await api.sync(acc.connectionId);
      if (!r.ok) {
        if (!quiet || r.extra?.reconnect) flash(`${PLATFORM_NAME[acc.platform]}: ${r.error}`, true);
        if (r.extra?.reconnect) mutate(personaId, (p) => ({ ...p, accounts: p.accounts.map((a) => (a.id === accountId ? { ...a, connectionId: undefined } : a)) }));
        return;
      }
      const d = r.data;
      const at = new Date().toISOString();
      mutate(personaId, (p) => ({
        ...p,
        accounts: p.accounts.map((a) =>
          a.id === accountId
            ? withFollowerPoint({ ...a, handle: d.handle || a.handle, url: d.url || a.url, displayName: d.displayName, lastSyncAt: at }, d.followers, at)
            : a,
        ),
        posts: mergePosts(p.posts, d.posts.map((x) => ({ ...x, addedAt: at }))),
      }));
      if (!quiet) flash(`${PLATFORM_NAME[acc.platform]} synced — ${d.posts.length} posts read.`);
      const fresh = boardRef.current.personas.find((p) => p.id === personaId);
      if (fresh && !quiet) {
        const b = await api.brain(fresh);
        if (b.ok) mutate(personaId, (p) => ({ ...p, brain: b.data.brain }));
      }
    },
    [flash],
  );

  // Re-sync old connections once per visit, quietly, one at a time.
  const autoSynced = useRef(false);
  useEffect(() => {
    if (!loaded || autoSynced.current) return;
    autoSynced.current = true;
    void (async () => {
      for (const p of boardRef.current.personas) {
        for (const a of p.accounts) {
          if (a.connectionId && Date.now() - Date.parse(a.lastSyncAt ?? "1970") > STALE_MS) await syncAccount(p.id, a.id, true);
        }
      }
    })();
  }, [loaded, syncAccount]);

  const applyJobs = useCallback((jobs: PublicJob[]) => applyJobsToBoard(jobs, (t, bad) => flashRef.current(t, bad)), []);

  useEffect(() => {
    if (!loaded) return;
    let stop = false;
    const tick = async () => {
      // Only ask when something is waiting, so an idle Studio makes no calls.
      const waiting = boardRef.current.personas.some((p) => p.drafts.some((d) => d.results.some((r) => r.status === "queued" || r.status === "publishing")));
      if (!waiting) return;
      const r = await api.queue(true);
      if (stop || !r.ok) return;
      applyJobs(r.data.jobs);
      // A draft that thinks it's queued but has no job on the server (the job
      // was lost or pruned) drops that result, so Plan re-creates the job and
      // the post can never silently not go out.
      const live = new Set(r.data.jobs.map((j) => `${j.draftId}:${j.accountId}`));
      let next = boardRef.current;
      let changed = false;
      for (const p of next.personas) {
        let touched = false;
        const drafts = p.drafts.map((d) => {
          const results = d.results.filter((x) => !((x.status === "queued" || x.status === "publishing") && !live.has(`${d.id}:${x.accountId}`)));
          if (results.length === d.results.length) return d;
          touched = true;
          return { ...d, results };
        });
        if (touched) {
          next = upsertPersona(next, { ...p, drafts });
          changed = true;
        }
      }
      if (changed) commit(next);
    };
    void tick();
    const t = window.setInterval(() => void tick(), POLL_MS);
    const vis = () => document.visibilityState === "visible" && void tick();
    document.addEventListener("visibilitychange", vis);
    return () => {
      stop = true;
      window.clearInterval(t);
      document.removeEventListener("visibilitychange", vis);
    };
  }, [loaded, applyJobs]);

  return { board, loaded, boardRef, commit, mutate, rederive, syncAccount, applyJobs };
}

/** The board for a screen that only shows it; the controller above keeps it live. */
export function useBoardState(): { board: Board; loaded: boolean } {
  return useShared();
}
