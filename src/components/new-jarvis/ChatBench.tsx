"use client";

// ---------------------------------------------------------------------------
// The bench: the page being made, beside the conversation that asked for it.
//
// The owner's pick of 2026-12-28 ("2 polished"), drawn state by state in
// docs/mockups/jarvis-chat-pages. It shows one of two things:
//
//   a board   mockups to tap, or App Builder. The frame itself belongs to
//             AppBuilderSheet, which lays it over `stage` so moving it here,
//             to full screen or to a pill never reloads what is in it.
//   a build   the thread this chat started on the PC: what it is doing, the
//             one question it has, then the changed page running.
//
// Nothing here goes live without the owner pressing it twice: Put it live,
// then yes.
// ---------------------------------------------------------------------------

import { useEffect, useMemo, useRef, useState } from "react";
import { APP_MAP, resolveApp } from "@/lib/new-jarvis/brain/map";
import { benchState, benchSteps, type BenchBuild } from "@/lib/new-jarvis/bench";
import { BridgeError, call } from "@/lib/new-jarvis/bridge";
import { useBuild } from "@/lib/app-builder/useBuild";
import { finishOf } from "@/lib/client-review/liveBuild";
import { reportCaught } from "@/lib/site-errors/client";
import "./chat-bench.css";

/** Clear of Website Studio's 3290-3293 and the bake-off's 3311 up. */
const PREVIEW_PORT = 3296;

export interface BenchBoard {
  name: string;
  /** "Mockups" or "App Builder". */
  kind: string;
}

export function ChatBench({
  board,
  stage,
  onFull,
  onCloseBoard,
  build: from,
  paired,
  onChange,
  onShown,
}: {
  board: BenchBoard | null;
  /** Where the board's frame is laid. */
  stage: (el: HTMLDivElement | null) => void;
  onFull: () => void;
  onCloseBoard: () => void;
  build: BenchBuild | null;
  paired: boolean;
  /** Puts the cursor in the chat box, to say what else should change. */
  onChange: () => void;
  onShown: (shown: boolean) => void;
}) {
  const build = useBuild(from?.threadId, paired);
  const app = useMemo(() => (from?.app ? resolveApp(from.app, APP_MAP) : null), [from?.app]);
  const state = benchState(build.phase, finishOf(build.phase, build.view), Boolean(build.gate), build.summary ?? undefined);
  // A thread the PC no longer has (an old chat) is not worth a panel.
  const watching = Boolean(from && build.summary);
  const shown = Boolean(board) || watching;
  useEffect(() => {
    onShown(shown);
    return () => onShown(false);
  }, [shown, onShown]);

  const [preview, setPreview] = useState<{ id: string; url: string; error: string; loading: boolean } | null>(null);
  const [sure, setSure] = useState(false);
  const threadId = from?.threadId ?? "";
  const route = app ? app.route || `/apps/${app.slug}` : "";

  const showPage = async () => {
    setPreview({ id: threadId, url: "", error: "", loading: true });
    for (let i = 0; i < 4; i++) {
      try {
        const res = await call<{ url: string }>("harness/preview", { id: threadId, port: PREVIEW_PORT + i });
        setPreview({ id: threadId, url: `${res.url}${route}`, error: "", loading: false });
        return;
      } catch (e) {
        // That port is taken by something else: the next one along.
        if (e instanceof BridgeError && e.status === 409 && i < 3) continue;
        reportCaught(e, "jarvis/bench-preview");
        setPreview({ id: threadId, url: "", error: e instanceof Error ? e.message : "The page didn’t start.", loading: false });
        return;
      }
    }
  };

  // It finished while they were watching: open the page by itself. An old chat
  // opened later waits for the button, so reading it never starts a server.
  const saw = useRef("");
  useEffect(() => {
    if (state.kind === "building" && build.summary) saw.current = threadId;
    if (state.kind === "ready" && saw.current === threadId && preview?.id !== threadId) void showPage();
    // showPage reads only what is listed here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.kind, threadId, preview?.id, build.summary]);
  useEffect(() => setSure(false), [threadId, state.kind]);

  const [refused, setRefused] = useState("");
  useEffect(() => setRefused(""), [threadId, state.kind]);
  const putLive = async (second = false) => {
    setSure(false);
    setRefused("");
    try {
      await call("harness/publish", {
        id: threadId,
        title: app?.title ?? "",
        what: state.kind === "ready" ? state.what : "",
        url: route ? `${window.location.origin}${route}` : "",
        sure: second,
      });
      setPreview(null);
      build.refresh();
    } catch (e) {
      reportCaught(e, "jarvis/bench-publish");
      setRefused(e instanceof BridgeError && e.status === 404 ? "Jarvis on your PC needs a restart before it can put things live." : e instanceof Error ? e.message : "Your PC didn’t answer.");
    }
  };

  if (!shown) return null;

  if (board) {
    return (
      <section className="njb" aria-label={board.kind}>
        <header className="njb__head">
          <h2>{board.name}</h2>
          <p>{board.kind === "Mockups" ? "Pick one" : board.kind}</p>
          <button type="button" className="njc-btn" onClick={onFull}>Full screen</button>
          <button type="button" className="njc-btn" onClick={onCloseBoard}>Close</button>
        </header>
        <div className="njb__stage" ref={stage} />
      </section>
    );
  }

  const name = app?.title ?? build.summary?.title ?? "Your build";
  const steps = benchSteps(build.view);
  const live = state.kind === "building" || state.kind === "publishing";
  const page = state.kind === "live" ? state.url : state.kind !== "publishing" && preview?.id === threadId ? preview.url : "";

  return (
    <section className="njb" aria-label={`Building ${name}`} data-state={state.kind} data-standout="bench">
      <header className="njb__head">
        <h2>{name}</h2>
        <p aria-live="polite">{state.word}</p>
      </header>
      <div className="njb__bar" data-live={live || undefined} aria-hidden><i /></div>

      <div className="njb__stage">
        {page ? (
          <iframe key={page} src={page} title={`${name}, with the change`} className="njb__page" />
        ) : (
          <div className="njb__work">
            {from?.picture && <img src={from.picture} alt="The mockup you picked" className="njb__picked" />}
            <ol className="njb__steps">
              {steps.map((s) => (
                <li key={s.id} data-step={s.state}>{s.text}</li>
              ))}
              {steps.length === 0 && <li data-step="now">Opening its own copy of your apps</li>}
            </ol>
          </div>
        )}
      </div>

      <footer className="njb__foot">
        {state.kind === "asking" && build.gate && (
          <>
            <h3>{build.gate.title || build.gate.name}</h3>
            {build.gate.why && <p>{build.gate.why}</p>}
            {(build.gate.command || build.gate.patch) && <pre>{build.gate.command || build.gate.patch}</pre>}
            <div className="njb__acts">
              <button type="button" className="njc-btn njc-btn--go" onClick={() => void build.decide(build.gate!.gateId, true)}>Yes, go ahead</button>
              <button type="button" className="njc-btn" onClick={() => void build.decide(build.gate!.gateId, false)}>No</button>
            </div>
          </>
        )}
        {state.kind === "building" && (
          <div className="njb__acts">
            <button type="button" className="njc-btn" onClick={() => void build.stop()}>Stop</button>
          </div>
        )}
        {state.kind === "ready" && !sure && (
          <>
            {state.what && <h3>{state.what}</h3>}
            {!state.checked && <p>This one hasn’t been checked yet. Your PC checks it, then you can put it live.</p>}
            {preview?.loading && <p>Starting the page. The first time takes a minute or two.</p>}
            {preview?.error && <p>The page didn’t open: {preview.error}</p>}
            <div className="njb__acts">
              {state.checked ? (
                <button type="button" className="njc-btn njc-btn--go" onClick={() => setSure(true)}>Put it live</button>
              ) : (
                <button type="button" className="njc-btn njc-btn--go" onClick={() => void build.checkAgain()}>Check it</button>
              )}
              {!page && !preview?.loading && (
                <button type="button" className="njc-btn" onClick={() => void showPage()}>{preview?.error ? "Try again" : "Show me the page"}</button>
              )}
              {page && <a className="njc-btn" href={page} target="_blank" rel="noreferrer">Open the page</a>}
              <button type="button" className="njc-btn" onClick={onChange}>Change something</button>
            </div>
          </>
        )}
        {state.kind === "ready" && sure && (
          <>
            <h3>Put this on your live site?</h3>
            <p>Everyone who opens {name} gets the change.</p>
            <div className="njb__acts">
              <button
                type="button"
                className="njc-btn njc-btn--go"
                onClick={() => void putLive()}
              >
                Yes, put it live
              </button>
              <button type="button" className="njc-btn" onClick={() => setSure(false)}>Not yet</button>
            </div>
          </>
        )}
        {state.kind === "publishing" && (
          <div aria-live="polite">
            <h3>{state.step}</h3>
            <p>Your PC is doing this. You can close this page.</p>
          </div>
        )}
        {state.kind === "unpublished" && (
          <>
            <h3>{state.held ? "One thing before it goes live" : "It didn’t go live"}</h3>
            <p>{state.why}</p>
            <div className="njb__acts">
              <button type="button" className="njc-btn njc-btn--go" onClick={() => void putLive(state.held)}>{state.held ? "Put it live anyway" : "Try again"}</button>
              <button type="button" className="njc-btn" onClick={onChange}>Change something</button>
            </div>
          </>
        )}
        {state.kind === "live" && (
          <>
            {state.why && <p>{state.why}</p>}
            <div className="njb__acts">
              {state.url && <a className="njc-btn njc-btn--go" href={state.url} target="_blank" rel="noreferrer">Open the page</a>}
              <button type="button" className="njc-btn" onClick={onChange}>Change something</button>
            </div>
          </>
        )}
        {state.kind === "ended" && (
          <>
            <p>{state.why}</p>
            <div className="njb__acts">
              <button type="button" className="njc-btn njc-btn--go" onClick={() => void build.say("Carry on from where you stopped and finish what was asked.")}>Carry on</button>
              <button type="button" className="njc-btn" onClick={onChange}>Change something</button>
            </div>
          </>
        )}
        {(refused || build.error) && <p role="alert">{refused || build.error}</p>}
      </footer>
    </section>
  );
}
