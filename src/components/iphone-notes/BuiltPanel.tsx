"use client";

// ---------------------------------------------------------------------------
// One note's build, from Build it to live.
//
// Its own panel, not part of the draft: Build it records the owner's yes, the
// draft closes behind it, and this has to stay on the note until the change is
// live. The builder stops with nothing committed, so without Ship it here the
// work would sit on the PC and never reach the site.
// ---------------------------------------------------------------------------

import { useState } from "react";
import { Icon } from "../icons";
import { harnessHref } from "@/lib/new-jarvis/harness/link";
import { reportCaught } from "@/lib/site-errors/client";
import { buildFromNote, buildTargetFor, type NotesView } from "@/lib/iphone-notes/client";
import type { Draft, DraftBuild } from "@/lib/iphone-notes/draft";
import { useNoteBuild } from "@/lib/iphone-notes/useBuild";
import type { ItemView, NoteView } from "@/lib/iphone-notes/engine";

export function BuiltPanel({
  note,
  item,
  draft,
  built,
  act,
}: {
  note: NoteView;
  item: ItemView;
  draft: Draft;
  built: DraftBuild;
  act: (body: Record<string, unknown>) => Promise<NotesView>;
}) {
  const ids = { noteId: note.id, itemId: item.id };
  const target = buildTargetFor(note, item);
  const live = useNoteBuild(built, target, (links) => act({ action: "draft.build", ...ids, build: { ...built, ...links } }));
  const { progress, busy } = live;
  const [again, setAgain] = useState<{ busy: boolean; error: string }>({ busy: false, error: "" });

  const phase = progress?.phase;
  const over = phase === "lost" || phase === "stopped";
  const bad = again.error || live.error || (phase === "asking" ? `It needs your yes: ${progress?.gate}` : progress?.error);

  /** A build that stopped or was lost starts over from the same request. */
  const rebuild = async () => {
    setAgain({ busy: true, error: "" });
    try {
      const out = await buildFromNote(target, { ...draft, build: undefined });
      await act({ action: "draft.build", ...ids, build: out.build });
      setAgain({ busy: false, error: out.fellBack });
    } catch (e) {
      reportCaught(e, "iphone-notes/rebuild");
      setAgain({ busy: false, error: e instanceof Error ? e.message : "The build didn't start." });
    }
  };

  return (
    <div className="ipn-built" data-where={built.where} data-phase={phase}>
      <p className="ipn-built-line" role="status">
        {over ? <Icon.Close width={13} height={13} aria-hidden /> : <Icon.Check width={13} height={13} aria-hidden />}
        {built.where === "pc" ? progress?.line ?? "Building on your PC…" : "Waiting in In Queue"}
      </p>

      {built.where === "pc" && (built.model || built.base) && (
        <p className="ipn-faint ipn-mono ipn-built-sub">
          {[built.model, built.base && `from main at ${built.base}`].filter(Boolean).join(" · ")}
        </p>
      )}

      {phase === "ready" && progress?.what && <p className="ipn-draft-said">{progress.what}</p>}

      {/* The last few things it actually did — the difference between
          "it's running" and watching it run. */}
      {progress && progress.steps.length > 0 && (phase === "working" || phase === "asking") && (
        <ul className="ipn-steps-live">
          {progress.steps.map((st, n) => (
            <li key={`${n}-${st.tool}`} data-status={st.status}>
              <span className="ipn-step-tool">{st.tool}</span>
              <span className="ipn-step-title">{st.title}</span>
            </li>
          ))}
        </ul>
      )}

      {bad && (
        <p className="ipn-draft-said is-bad" role="alert">
          {bad}
        </p>
      )}

      <div className="ipn-built-actions">
        {phase === "ready" && progress && (
          <>
            {live.lookUrl ? (
              <a className="ipn-btn ipn-btn--big" href={live.lookUrl} target="_blank" rel="noreferrer">
                <Icon.Globe width={13} height={13} aria-hidden /> Open the preview
              </a>
            ) : (
              <button type="button" className="ipn-btn ipn-btn--big" disabled={Boolean(busy)} onClick={() => void live.look()}>
                <Icon.Globe width={13} height={13} aria-hidden /> {busy === "look" ? "Starting a preview…" : "Look at it first"}
              </button>
            )}
            <button type="button" className="ipn-btn ipn-btn--go ipn-btn--big" disabled={Boolean(busy)} onClick={() => void live.ship()}>
              <Icon.Launch width={13} height={13} aria-hidden />
              {busy === "ship" ? "Shipping…" : progress.held || progress.failing ? "Ship it anyway" : progress.tried ? "Try again" : "Ship it"}
            </button>
          </>
        )}
        {over && (
          <button type="button" className="ipn-btn ipn-btn--go ipn-btn--big" disabled={again.busy} onClick={() => void rebuild()}>
            <Icon.Play width={13} height={13} aria-hidden /> {again.busy ? "Starting…" : "Build it again"}
          </button>
        )}
        {built.where === "pc" && built.threadId && phase !== "lost" && phase !== "ended" && (
          <a className="ipn-btn ipn-btn--big" href={harnessHref(built.threadId)}>
            <Icon.Launch width={13} height={13} aria-hidden />
            {phase === "asking" ? "Answer it" : phase === "ready" ? "Change something" : "Watch it work"}
          </a>
        )}
        {progress?.pr && (
          <a className="ipn-btn" href={progress.pr} target="_blank" rel="noreferrer">
            <Icon.Link width={12} height={12} aria-hidden /> See it on GitHub
          </a>
        )}
        {progress?.preview && (
          <a className="ipn-btn ipn-btn--go ipn-btn--big" href={progress.preview} target="_blank" rel="noreferrer">
            <Icon.Globe width={13} height={13} aria-hidden /> Open it
          </a>
        )}
      </div>
    </div>
  );
}
