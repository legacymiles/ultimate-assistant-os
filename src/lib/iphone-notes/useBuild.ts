"use client";

// ---------------------------------------------------------------------------
// Following one note's build, from the card it started on.
//
// The thread lives in the bridge on the PC, not in this tab, so this is a
// poll: one `harness/events` call every few seconds, folded by `digest` into
// the handful of facts a card can show. `checkWork` with `waitMs: 0` is that
// single call — the same reader the chat's workbench uses, so the card and
// the console can never disagree about what a thread is doing.
//
// It stops polling the moment the thread ends, and writes the PR and preview
// links back onto the note so a reload still shows them. That write happens
// ONCE: `saved` guards it, because a card left open would otherwise post the
// same two links every few seconds for as long as the sheet is up.
// ---------------------------------------------------------------------------

import { useEffect, useRef, useState } from "react";
import { call } from "@/lib/new-jarvis/bridge";
import { checkWork, type WorkDigest } from "@/lib/new-jarvis/workbench";
import { readProgress, stillRunning, type BuildProgress } from "./progress";
import type { DraftBuild } from "./draft";

/** How often a running build is asked about. Slow enough to be free. */
const POLL_MS = 4_000;

export function useNoteBuild(
  build: DraftBuild | undefined,
  onLinks: (links: { pr: string; preview: string }) => void,
): BuildProgress | null {
  const [digest, setDigest] = useState<WorkDigest | null>(null);
  const saved = useRef(false);
  const since = useRef(0);
  const linksRef = useRef(onLinks);
  linksRef.current = onLinks;

  const threadId = build?.where === "pc" ? build.threadId : "";

  useEffect(() => {
    if (!threadId) return;
    let alive = true;
    saved.current = false;
    since.current = 0;

    const tick = async () => {
      try {
        const d = await checkWork({ call }, { threadId, since: since.current, waitMs: 0 });
        if (!alive) return;
        since.current = d.cursor;
        setDigest(d);
        const p = readProgress(d);
        // Only once, and only when it actually left something to link to.
        if (p.phase === "ended" && !saved.current && (p.pr || p.preview)) {
          saved.current = true;
          linksRef.current({ pr: p.pr, preview: p.preview });
        }
        return p;
      } catch {
        // The PC being asleep is not an error worth shouting about: the next
        // tick picks it up, and the card goes on showing what it last knew.
        return null;
      }
    };

    let timer = 0;
    const loop = async () => {
      const p = await tick();
      if (!alive) return;
      if (p && !stillRunning(p)) return;
      timer = window.setTimeout(() => void loop(), POLL_MS);
    };
    void loop();

    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [threadId]);

  if (!threadId) return null;
  return readProgress(digest);
}
