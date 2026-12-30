"use client";

// ---------------------------------------------------------------------------
// Following one note's build, from the card it started on, and putting it live.
//
// The thread lives in the bridge on the PC, not in this tab. The watching is
// App Builder's `useBuild`, the one reader every build on the hub shares: it
// keeps the whole thread, so the builder's last words are still there on the
// next poll, and it knows a restart from a build that died.
//
// Once a build is live its links are written back onto the note, ONCE, and the
// card stops asking the PC about it.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useRef, useState } from "react";
import { useBuild } from "@/lib/app-builder/useBuild";
import { HUB_ORIGIN } from "@/lib/client-review/apps";
import { shipChange } from "@/lib/client-review/autoBuild";
import { openChange } from "@/lib/client-review/changePreview";
import { reportCaught } from "@/lib/site-errors/client";
import type { NoteBuildTarget } from "./build";
import type { DraftBuild } from "./draft";
import { isOver, NO_PROGRESS, readProgress, type BuildProgress } from "./progress";

export interface NoteBuildView {
  /** Null when there is no build on the PC to follow. */
  progress: BuildProgress | null;
  /** Ship it: the PC commits, merges and waits for the site. */
  ship: () => Promise<void>;
  /** Run the change on this PC, to look at before it is live. */
  look: () => Promise<void>;
  /** The running preview's address, once `look` has one. */
  lookUrl: string;
  busy: "" | "ship" | "look";
  /** Why the last press didn't work, in plain words. */
  error: string;
}

const saidBy = (e: unknown) => (e instanceof Error ? e.message : "Your PC didn't answer.");

export function useNoteBuild(
  build: DraftBuild | undefined,
  target: NoteBuildTarget,
  onLinks: (links: { pr: string; preview: string }) => Promise<unknown>,
): NoteBuildView {
  const id = build?.where === "pc" ? build.threadId : "";
  const saved = Boolean(build?.pr || build?.preview);
  /** The last reading of a build that will not change again, so polling stops. */
  const [over, setOver] = useState<{ id: string; progress: BuildProgress } | null>(null);
  const done = over?.id === id ? over.progress : null;

  const live = useBuild(id && !saved && !done ? id : undefined, true);
  const progress: BuildProgress | null = !id
    ? null
    : saved
      ? { ...NO_PROGRESS, phase: "ended", line: "Done. It's live.", pr: build?.pr ?? "", preview: build?.preview ?? "" }
      : done ?? readProgress(live.phase, live.view, live.summary);

  const linksRef = useRef(onLinks);
  linksRef.current = onLinks;
  const finished = progress && !saved && !done && isOver(progress) ? progress : null;
  useEffect(() => {
    if (!finished) return;
    setOver({ id, progress: finished });
    if (finished.phase !== "ended") return;
    // The card shows the links either way; this is what a reload finds.
    linksRef.current({ pr: finished.pr, preview: finished.preview }).catch((e) => reportCaught(e, "iphone-notes/save-links"));
    // `finished` is a new object on every render; its phase is the event.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [finished?.phase, id]);

  const [busy, setBusy] = useState<NoteBuildView["busy"]>("");
  const [error, setError] = useState("");
  const [lookUrl, setLookUrl] = useState("");
  useEffect(() => {
    setError("");
    setLookUrl("");
  }, [id]);

  const path = target.app?.path ?? "";
  const name = target.app?.title ?? "Jarvis";
  const { what = "", failing = false, held = false } = progress ?? {};
  const { refresh } = live;

  const press = useCallback(async (which: "ship" | "look", work: () => Promise<void>) => {
    setBusy(which);
    setError("");
    try {
      await work();
    } catch (e) {
      reportCaught(e, `iphone-notes/${which}`);
      setError(which === "look" ? `The preview didn't start: ${saidBy(e)}` : saidBy(e));
    } finally {
      setBusy("");
    }
  }, []);

  return {
    progress,
    busy,
    error,
    lookUrl,
    ship: () =>
      press("ship", async () => {
        await shipChange({ threadId: id, name, what, url: `${HUB_ORIGIN}${path}`, sure: held, accept: failing });
        refresh();
      }),
    look: () => press("look", async () => setLookUrl(await openChange(id, path))),
  };
}
