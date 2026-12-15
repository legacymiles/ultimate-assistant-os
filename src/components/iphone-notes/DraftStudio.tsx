"use client";

// ---------------------------------------------------------------------------
// The draft studio: a half-written note turned into work that actually runs.
//
// This is what sits under an item that sends work somewhere (an app change, a
// new idea, a job for the agent). Everything above it in the card is Jarvis's
// READING of the note; everything here is the owner's say over what gets
// built, in four moves they can see without opening anything:
//
//   1. The request, in a box they can type in.
//   2. Reword & clarify · Prompt enhancer · Undo — the rail, always visible.
//   3. Features Jarvis proposes, each one In or No.
//   4. Build it — a real Claude Code thread on the PC, or In Queue if it can't.
//
// Obvious Features Law: every control is a labelled button at full size, the
// rail never collapses behind a menu, and the two passes say in words what
// they will do. Nothing here is an unlabelled icon.
// ---------------------------------------------------------------------------

import { useEffect, useRef, useState } from "react";
import { Icon } from "../icons";
import {
  canUndo,
  draftFor,
  featureTally,
  isBuildable,
  PASS_LABEL,
  readyToBuild,
  type Draft,
  type DraftFeature,
} from "@/lib/iphone-notes/draft";
import { buildFromNote, buildTargetFor, enhanceRequest, type NotesView } from "@/lib/iphone-notes/client";
import { copyWhole, type CopyResult } from "@/lib/iphone-notes/copy";
import { harnessHref } from "@/lib/new-jarvis/harness/link";
import { useNoteBuild } from "@/lib/iphone-notes/useBuild";
import type { ItemView, NoteView } from "@/lib/iphone-notes/engine";

type Job = "reword" | "enhance" | "features" | "build" | "save" | "revise" | null;

const IMPACT: Record<1 | 2 | 3, string> = { 3: "Makes it", 2: "Strong", 1: "Nice" };
const EFFORT: Record<DraftFeature["effort"], string> = { S: "Quick", M: "A day", L: "Bigger" };

export function DraftStudio({
  note,
  item,
  act,
  onBuilt,
  disabled,
}: {
  note: NoteView;
  item: ItemView;
  act: (body: Record<string, unknown>) => Promise<NotesView>;
  /** Record the yes once the work is genuinely under way. */
  onBuilt: () => void;
  disabled: boolean;
}) {
  // When this item is the only thing worth building out of the note, the note
  // itself is the request and its own words start the draft.
  const soleRequest = note.items.filter((i) => isBuildable(i.action)).length === 1;
  const draft: Draft = draftFor(item, note.body, soleRequest);
  const [job, setJob] = useState<Job>(null);
  const [error, setError] = useState("");
  const [said, setSaid] = useState("");
  const [typed, setTyped] = useState<string | null>(null);
  const [own, setOwn] = useState("");
  const [words, setWords] = useState("");
  /**
   * Features toggle one at a time, each on its own. They are instant and
   * reversible, so locking the other thirteen buttons for the round trip only
   * makes a list of seven decisions feel like wading.
   */
  const [pending, setPending] = useState<string[]>([]);
  // Set true on EVERY mount, not just the first. React's dev double-invoke
  // runs mount → cleanup → mount, so a ref only cleared in the cleanup stays
  // false for the rest of the session — and then every button sits on
  // "Changing…" forever while the work behind it has already finished.
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const ids = { noteId: note.id, itemId: item.id };
  const target = buildTargetFor(note, item);
  const tally = featureTally(draft);
  const shown = typed ?? draft.text;
  const [copied, setCopied] = useState<CopyResult | null>(null);
  const box = useRef<HTMLTextAreaElement | null>(null);

  /**
   * The whole request on the clipboard — never a slice, never only the part of
   * the box you can see. A copy that stops short is how a request reaches a
   * builder missing its last paragraph.
   */
  const copyAll = async () => {
    const how = await copyWhole(shown, box.current);
    setCopied(how);
    window.setTimeout(() => alive.current && setCopied(null), 2_400);
  };
  const dirty = typed !== null && typed.trim() !== draft.text.trim() && typed.trim().length > 0;
  const ready = readyToBuild(draft);
  const built = draft.build;
  /**
   * The thread, followed live. The links it ends on are written back onto the
   * note so a reload still has them — the card is where the owner looks, and
   * "building" that never becomes "done" is the thing they would stop trusting.
   */
  const progress = useNoteBuild(built, (links) => {
    void act({ action: "draft.build", ...ids, build: { ...built, ...links } }).catch(() => {});
  });

  /** One job at a time, with whatever went wrong kept in the owner's words. */
  const run = async (which: Job, work: () => Promise<string>) => {
    if (job || disabled) return;
    setJob(which);
    setError("");
    setSaid("");
    try {
      const line = await work();
      if (alive.current) setSaid(line);
    } catch (e) {
      if (alive.current) setError(e instanceof Error ? e.message : "That didn't work. Try again.");
    } finally {
      if (alive.current) setJob(null);
    }
  };

  const reword = () =>
    run("reword", async () => {
      await act({ action: "draft.reword", ...ids });
      setTyped(null);
      return "Reworded — same meaning, clearer words.";
    });

  const enhance = () =>
    run("enhance", async () => {
      const { prompt, notice } = await enhanceRequest(draft.text);
      await act({ action: "draft.set", ...ids, text: prompt, pass: "enhanced" });
      setTyped(null);
      return notice || "Enhanced into a full brief — goal, context and how it's judged.";
    });

  const features = () =>
    run("features", async () => {
      await act({ action: "draft.features", ...ids });
      return "Features proposed — put the ones you want in.";
    });

  const save = () =>
    run("save", async () => {
      await act({ action: "draft.set", ...ids, text: (typed ?? "").trim(), pass: "yours" });
      setTyped(null);
      return "Saved your wording.";
    });

  const revise = () =>
    run("revise", async () => {
      await act({ action: "draft.revise", ...ids, instruction: words.trim() });
      setWords("");
      setTyped(null);
      return "Changed it the way you said.";
    });

  const undo = () =>
    run("reword", async () => {
      await act({ action: "draft.undo", ...ids });
      setTyped(null);
      return "Stepped back one version.";
    });

  const decide = async (f: DraftFeature, state: DraftFeature["state"]) => {
    if (pending.includes(f.id) || disabled) return;
    setPending((p) => [...p, f.id]);
    setError("");
    try {
      await act({ action: "draft.feature", ...ids, featureId: f.id, state });
    } catch (e) {
      if (alive.current) setError(e instanceof Error ? e.message : "Couldn't save that choice.");
    } finally {
      if (alive.current) setPending((p) => p.filter((x) => x !== f.id));
    }
  };

  const addOwn = () =>
    run("features", async () => {
      await act({ action: "draft.feature", ...ids, add: own.trim() });
      setOwn("");
      return "";
    });

  const build = () =>
    run("build", async () => {
      const out = await buildFromNote(target, draft);
      await act({ action: "draft.build", ...ids, build: out.build });
      onBuilt();
      return out.fellBack ? `${out.said} ${out.fellBack}` : out.said;
    });

  return (
    <section className="ipn-draft" aria-label="What Jarvis will build">
      {/* 1 — the request itself ------------------------------------------- */}
      <header className="ipn-draft-head">
        <h4 className="ipn-draft-title">What Jarvis will build</h4>
        <span className="ipn-pass" data-pass={draft.pass}>
          {PASS_LABEL[draft.pass]}
        </span>
        {/* The count is the proof nothing was dropped: it matches the note. */}
        <span className="ipn-faint ipn-mono ipn-draft-count">{shown.length.toLocaleString()} characters</span>
        <button type="button" className="ipn-btn ipn-btn--copy" onClick={() => void copyAll()} disabled={!shown.trim()}>
          <Icon.Copy width={13} height={13} aria-hidden />
          {copied === "copied" ? "Copied in full" : copied === "selected" ? "Selected — press copy" : copied === "failed" ? "Couldn't copy" : "Copy all"}
        </button>
      </header>

      <textarea
        ref={box}
        className="ipn-draft-text"
        value={shown}
        /* Wrapped lines count too: on a phone a one-line note is three rows,
           and a box that shows half a sentence is a box nobody reads. */
        rows={Math.min(16, Math.max(4, shown.split("\n").reduce((n, l) => n + 1 + Math.floor(l.length / 42), 1)))}
        disabled={Boolean(job) || disabled || Boolean(built)}
        onChange={(e) => setTyped(e.target.value)}
        aria-label="The request, as it will be sent"
        spellCheck
      />

      {/* 2 — the rail. Always here, always labelled. ----------------------- */}
      {!built && (
        <div className="ipn-draft-rail" role="group" aria-label="Change the request">
          <button type="button" className="ipn-btn ipn-btn--big" onClick={() => void reword()} disabled={Boolean(job) || disabled}>
            <Icon.Brush width={14} height={14} aria-hidden />
            {job === "reword" ? "Rewording…" : "Reword & clarify"}
          </button>
          <button type="button" className="ipn-btn ipn-btn--big ipn-btn--accent" onClick={() => void enhance()} disabled={Boolean(job) || disabled}>
            <Icon.Sparkles width={14} height={14} aria-hidden />
            {job === "enhance" ? "Enhancing…" : "Prompt enhancer"}
          </button>
          {dirty && (
            <button type="button" className="ipn-btn ipn-btn--big ipn-btn--go" onClick={() => void save()} disabled={Boolean(job) || disabled}>
              <Icon.Check width={14} height={14} aria-hidden />
              {job === "save" ? "Saving…" : "Save my wording"}
            </button>
          )}
          <button
            type="button"
            className="ipn-btn ipn-btn--big"
            onClick={() => (typed === null ? void undo() : setTyped(null))}
            disabled={Boolean(job) || disabled || (!canUndo(draft) && typed === null)}
          >
            <Icon.Rewind width={14} height={14} aria-hidden />
            Undo
          </button>
        </div>
      )}

      {/*
        Arguing with the draft in words. The box above can be typed in, but
        "take the login bit out" is a thing you SAY, not a thing you edit —
        and getting the request wrong is exactly what the owner wanted a way
        to correct without starting the note over.
      */}
      {!built && (
        <form
          className="ipn-draft-say"
          onSubmit={(e) => {
            e.preventDefault();
            if (words.trim()) void revise();
          }}
        >
          <input
            className="ipn-input"
            value={words}
            onChange={(e) => setWords(e.target.value)}
            placeholder="Tell Jarvis what to change — “take the login bit out”"
            aria-label="Tell Jarvis what to change about this request"
            disabled={Boolean(job) || disabled}
          />
          <button type="submit" className="ipn-btn ipn-btn--big" disabled={!words.trim() || Boolean(job) || disabled}>
            <Icon.Chat width={13} height={13} aria-hidden />
            {job === "revise" ? "Changing…" : "Change it"}
          </button>
        </form>
      )}

      <p className="ipn-draft-hint">
        Reword keeps your meaning and adds nothing. The enhancer turns it into a full brief with a goal and how it&apos;s judged.
        Anything else, just say it above.
      </p>

      {/* 3 — features ------------------------------------------------------ */}
      {!built && (
        <div className="ipn-features">
          <div className="ipn-features-head">
            <h4 className="ipn-draft-title">Features to put in</h4>
            {draft.features.length > 0 && (
              <span className="ipn-faint ipn-mono">
                {tally.in} in · {tally.out} out{tally.offered ? ` · ${tally.offered} to decide` : ""}
              </span>
            )}
          </div>

          {draft.features.length === 0 ? (
            <>
              <p className="ipn-draft-hint">
                Jarvis knows your other apps. It can propose what this one should include, and you keep the ones you want.
              </p>
              <button type="button" className="ipn-btn ipn-btn--big ipn-btn--accent" onClick={() => void features()} disabled={Boolean(job) || disabled}>
                <Icon.ListChecks width={14} height={14} aria-hidden />
                {job === "features" ? "Thinking…" : draft.featuresAsked ? "Try again" : "Suggest features"}
              </button>
            </>
          ) : (
            <>
              <ul className="ipn-feature-list">
                {draft.features.map((f) => (
                  <li key={f.id} className="ipn-feature" data-state={f.state}>
                    <div className="ipn-feature-main">
                      <p className="ipn-feature-title">
                        {f.title}
                        <span className="ipn-tag" data-impact={f.impact}>
                          {IMPACT[f.impact]}
                        </span>
                        <span className="ipn-tag">{EFFORT[f.effort]}</span>
                        {f.source === "you" && <span className="ipn-tag">Yours</span>}
                      </p>
                      <p className="ipn-why">{f.why}</p>
                    </div>
                    <div className="ipn-feature-actions">
                      <button
                        type="button"
                        className={`ipn-btn ${f.state === "in" ? "ipn-btn--go" : ""}`}
                        onClick={() => void decide(f, f.state === "in" ? "offered" : "in")}
                        disabled={pending.includes(f.id) || disabled}
                        aria-pressed={f.state === "in"}
                      >
                        <Icon.Check width={12} height={12} aria-hidden />
                        {f.state === "in" ? "In" : "Put it in"}
                      </button>
                      <button
                        type="button"
                        className={`ipn-btn ${f.state === "out" ? "is-out" : ""}`}
                        onClick={() => void decide(f, f.state === "out" ? "offered" : "out")}
                        disabled={pending.includes(f.id) || disabled}
                        aria-pressed={f.state === "out"}
                      >
                        <Icon.Close width={11} height={11} aria-hidden />
                        {f.state === "out" ? "Left out" : "No"}
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
              <form
                className="ipn-feature-add"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (own.trim()) void addOwn();
                }}
              >
                <input
                  className="ipn-input"
                  value={own}
                  onChange={(e) => setOwn(e.target.value)}
                  placeholder="Add one of your own…"
                  aria-label="Add a feature of your own"
                  disabled={Boolean(job) || disabled}
                />
                <button type="submit" className="ipn-btn" disabled={!own.trim() || Boolean(job) || disabled}>
                  <Icon.Plus width={12} height={12} aria-hidden /> Add
                </button>
                <button type="button" className="ipn-btn" onClick={() => void features()} disabled={Boolean(job) || disabled}>
                  <Icon.Refresh width={12} height={12} aria-hidden />
                  {job === "features" ? "Thinking…" : "More ideas"}
                </button>
              </form>
            </>
          )}
        </div>
      )}

      {/* 4 — build --------------------------------------------------------- */}
      {built ? (
        <div className="ipn-built" data-where={built.where} data-phase={progress?.phase}>
          <p className="ipn-built-line">
            <Icon.Check width={13} height={13} aria-hidden />
            {built.where === "pc"
              ? progress?.line ?? "Building on your PC…"
              : "Waiting in In Queue for Claude Code"}
          </p>

          {built.where === "pc" && (built.model || built.base) && (
            <p className="ipn-faint ipn-mono ipn-built-sub">
              {[built.model, built.base && `from main at ${built.base}`].filter(Boolean).join(" · ")}
            </p>
          )}

          {/* The last few things it actually did — the difference between
              "it's running" and watching it run. */}
          {progress && progress.steps.length > 0 && progress.phase !== "ended" && (
            <ul className="ipn-steps-live">
              {progress.steps.map((st, n) => (
                <li key={`${n}-${st.tool}`} data-status={st.status}>
                  <span className="ipn-step-tool">{st.tool}</span>
                  <span className="ipn-step-title">{st.title}</span>
                </li>
              ))}
            </ul>
          )}

          {progress?.gate && <p className="ipn-draft-said is-bad">It needs your yes: {progress.gate}</p>}
          {progress?.error && <p className="ipn-draft-said is-bad">{progress.error}</p>}

          <div className="ipn-built-actions">
            {built.where === "pc" && built.threadId && (
              <a className="ipn-btn ipn-btn--big" href={harnessHref(built.threadId)}>
                <Icon.Launch width={13} height={13} aria-hidden />
                {progress?.phase === "asking" ? "Answer it" : "Watch it work"}
              </a>
            )}
            {(built.pr || progress?.pr) && (
              <a className="ipn-btn" href={built.pr || progress?.pr} target="_blank" rel="noreferrer">
                <Icon.Link width={12} height={12} aria-hidden /> Pull request
              </a>
            )}
            {(built.preview || progress?.preview) && (
              <a className="ipn-btn ipn-btn--go ipn-btn--big" href={built.preview || progress?.preview} target="_blank" rel="noreferrer">
                <Icon.Globe width={13} height={13} aria-hidden /> Open it
              </a>
            )}
          </div>
        </div>
      ) : (
        <div className="ipn-build-row">
          <button
            type="button"
            className="ipn-btn ipn-btn--big ipn-btn--build"
            onClick={() => void build()}
            disabled={Boolean(job) || disabled || !ready.ok}
            title={ready.ok ? undefined : ready.why}
          >
            <Icon.Play width={14} height={14} aria-hidden />
            {job === "build" ? "Starting…" : target.app ? `Build it — ${target.app.title}` : "Build it"}
          </button>
          <span className="ipn-faint ipn-mono">
            {target.app
              ? `Claude Code, in a worktree of this repo. ${tally.in ? `${tally.in} feature${tally.in === 1 ? "" : "s"} included.` : ""}`
              : "No app named yet — it goes to In Queue's Inbox."}
          </span>
        </div>
      )}

      {/* Once it is building, the panel above says everything; `ready.why`
          would only add "this one is already building" underneath it. */}
      {(error || said || draft.error || (!ready.ok && !built)) && (
        <p className={`ipn-draft-said ${error ? "is-bad" : ""}`} role="status">
          {error || said || draft.error || ready.why}
        </p>
      )}
    </section>
  );
}
