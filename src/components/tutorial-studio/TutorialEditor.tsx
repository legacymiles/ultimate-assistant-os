"use client";

// ---------------------------------------------------------------------------
// Editing one tutorial.
//
// The piece that matters is the target picker: it is a list of the buttons
// that were just read off the app's live screen, by the words printed on them.
// The owner picks "Approve", not `[data-tutorial="approve"]`. He is not a
// developer, and a studio that asks for a CSS selector is a studio that
// produces tutorials pointing at nothing.
//
// Typing a selector by hand is still allowed, under "something else", and it
// is marked against the last read so a typo shows up here rather than in front
// of a reader.
//
// Saving: text fields save when they lose focus; structural presses (add a
// step, move it, delete it) save any pending text first and then act. No
// debounce timers, so nothing is ever half-saved.
// ---------------------------------------------------------------------------

import { useEffect, useMemo, useState } from "react";
import { blankStep, nextStepId } from "@/lib/tutorial-studio/engine";
import { hookIdOf, fragileReason } from "@/lib/tutorial-studio/targets";
import { DEVICE_LABEL, DEVICES, SIDES, SOURCE_LABEL } from "@/lib/tutorial-studio/types";
import type { PageHook } from "@/lib/tutorial-studio/draft";
import type { Side, TutorialStep } from "@/lib/tutorial-studio/types";
import type { StudioTutorial, TutorialApp } from "./types";

const SCREEN = "__screen__";
const OTHER = "__other__";

// Sturdiest first, because that is the order the picker offers them in.
const KIND_LABEL: Record<PageHook["kind"], string> = {
  hook: "Built for tutorials — these hold",
  testid: "Test handle",
  id: "Named element",
  label: "Labelled control",
  text: "By the words on it",
};

export interface EditorProps {
  tutorial: StudioTutorial;
  app?: TutorialApp;
  /** The buttons read off the live page, if it has been read this session. */
  hooks: PageHook[];
  read: boolean;
  reading: boolean;
  busy: boolean;
  onReadPage: () => void;
  onSave: (patch: { title: string; summary: string; steps: TutorialStep[] }) => Promise<void>;
  onAct: (body: Record<string, unknown>) => Promise<void>;
  onPreview: () => void;
  onCheckHealth: () => void;
}

export function TutorialEditor(props: EditorProps) {
  const { tutorial, app, hooks, read, reading, busy } = props;
  const [title, setTitle] = useState(tutorial.title);
  const [summary, setSummary] = useState(tutorial.summary);
  const [steps, setSteps] = useState<TutorialStep[]>(tutorial.steps);
  const [dirty, setDirty] = useState(false);
  const [openStep, setOpenStep] = useState<string | null>(tutorial.steps[0]?.id ?? null);

  // A different tutorial, or the server's copy changed under us: take it. Never
  // while there are unsaved words, which would delete what is being typed.
  useEffect(() => {
    setTitle(tutorial.title);
    setSummary(tutorial.summary);
    setSteps(tutorial.steps);
    setDirty(false);
    setOpenStep((open) => (tutorial.steps.some((s) => s.id === open) ? open : (tutorial.steps[0]?.id ?? null)));
  }, [tutorial.id, tutorial.updatedAt, tutorial.title, tutorial.summary, tutorial.steps]);

  const onPage = useMemo(() => new Set(hooks.map((h) => h.selector)), [hooks]);

  const commit = async () => {
    if (!dirty) return;
    setDirty(false);
    await props.onSave({ title, summary, steps });
  };

  const act = async (body: Record<string, unknown>) => {
    await commit();
    await props.onAct(body);
  };

  const editStep = (id: string, patch: Partial<TutorialStep>) => {
    setSteps((list) => list.map((s) => (s.id === id ? { ...s, ...patch } : s)));
    setDirty(true);
  };

  const addStep = () => {
    const next = { ...blankStep(steps), id: nextStepId(steps), title: "A new step", body: "" };
    setSteps((list) => [...list, next]);
    setOpenStep(next.id);
    setDirty(true);
  };

  const dropStep = (id: string) => {
    setSteps((list) => list.filter((s) => s.id !== id));
    setDirty(true);
  };

  const shift = (id: string, by: -1 | 1) => {
    setSteps((list) => {
      const from = list.findIndex((s) => s.id === id);
      const to = from + by;
      if (from < 0 || to < 0 || to >= list.length) return list;
      const copy = [...list];
      const held = copy[to];
      copy[to] = copy[from];
      copy[from] = held;
      return copy;
    });
    setDirty(true);
  };

  /** What to say about one step's target, against the last read of the page. */
  const targetState = (step: TutorialStep): { tone: "ok" | "shaky" | "gone" | "screen" | "unknown"; say: string } => {
    if (step.image && !step.targets.length) return { tone: "screen", say: "A picture — no button needed." };
    if (!step.targets.length) return { tone: "screen", say: "A note about the whole screen." };
    if (!read) return { tone: "unknown", say: "Read the app's screen to check this." };
    const hit = step.targets.find((t) => onPage.has(t));
    if (!hit) return { tone: "gone", say: "Not on the screen that was read — this step would be skipped." };
    const why = fragileReason(hit);
    return why ? { tone: "shaky", say: why } : { tone: "ok", say: `Points at ${hooks.find((h) => h.selector === hit)?.label || hit}.` };
  };

  const health = tutorial.health;
  const check = tutorial.check;
  const approved = tutorial.status === "approved";

  return (
    <section className="ts-editor">
      <header className="ts-editor-head">
        <div className="ts-editor-headings">
          <input
            className="ts-title-input"
            value={title}
            aria-label="What this tutorial is called"
            onChange={(e) => {
              setTitle(e.target.value);
              setDirty(true);
            }}
            onBlur={() => void commit()}
            placeholder="How to use this app"
          />
          <input
            className="ts-summary-input"
            value={summary}
            aria-label="One line about this tutorial"
            onChange={(e) => {
              setSummary(e.target.value);
              setDirty(true);
            }}
            onBlur={() => void commit()}
            placeholder="One line: what someone will be able to do afterwards"
          />
        </div>
        <dl className="ts-facts">
          <div>
            <dt>App</dt>
            <dd>{app?.title ?? tutorial.slug}</dd>
          </div>
          <div>
            <dt>Written by</dt>
            <dd>{SOURCE_LABEL[tutorial.source]}</dd>
          </div>
          <div>
            <dt>State</dt>
            <dd data-state={tutorial.status}>{approved ? "Approved — readers see it" : "Draft — nobody else sees it"}</dd>
          </div>
          <div>
            <dt>Steps</dt>
            <dd>{steps.length}</dd>
          </div>
        </dl>
      </header>

      {tutorial.note ? <p className="ts-note">{tutorial.note}</p> : null}

      <div className="ts-bar">
        <button type="button" onClick={props.onReadPage} disabled={reading || busy}>
          {reading ? "Reading the screen…" : read ? `Read again (${hooks.length} found)` : "Read the app's screen"}
        </button>
        {/* Saved first: a preview of what is on screen, not of the last save. */}
        <button type="button" onClick={() => void commit().then(props.onPreview)} disabled={busy || !steps.length}>
          Preview it on the app
        </button>
        <button type="button" onClick={props.onCheckHealth} disabled={busy || reading || !steps.length}>
          Check every step
        </button>
        {approved ? (
          <button type="button" className="ts-pull" onClick={() => void act({ action: "unapprove", id: tutorial.id })} disabled={busy}>
            Take it back to a draft
          </button>
        ) : (
          <button
            type="button"
            className="ts-approve"
            onClick={() => void act({ action: "approve", id: tutorial.id })}
            disabled={busy || !check.canApprove}
            title={check.canApprove ? "" : check.problems[0]}
          >
            Approve it
          </button>
        )}
        <span className="ts-saved" data-dirty={dirty ? "" : undefined}>
          {dirty ? "Unsaved" : "Saved"}
        </span>
      </div>

      {check.problems.length || check.warnings.length || health ? (
        <div className="ts-checks">
          {check.problems.map((p) => (
            <p key={p} className="ts-check" data-tone="stop">
              {p}
            </p>
          ))}
          {check.warnings.map((w) => (
            <p key={w} className="ts-check" data-tone="warn">
              {w}
            </p>
          ))}
          {health ? (
            <p className="ts-check" data-tone={health.dead ? "stop" : health.shaky ? "warn" : "ok"}>
              Checked against {health.path}: {health.dead ? `${health.dead} step(s) would point at nothing` : "every step lands on something real"}
              {health.shaky ? `, ${health.shaky} shaky` : ""}.
            </p>
          ) : null}
        </div>
      ) : null}

      <ol className="ts-steps">
        {steps.map((step, i) => {
          const state = targetState(step);
          const open = openStep === step.id;
          return (
            <li key={step.id} className="ts-step" data-open={open ? "" : undefined}>
              <div className="ts-step-row">
                <button type="button" className="ts-step-open" onClick={() => setOpenStep(open ? null : step.id)} aria-expanded={open}>
                  <span className="ts-step-n">{i + 1}</span>
                  <span className="ts-step-title">{step.title || "(no title yet)"}</span>
                  <span className="ts-step-state" data-tone={state.tone}>
                    {state.tone === "ok" ? "real" : state.tone === "gone" ? "missing" : state.tone === "shaky" ? "shaky" : state.tone === "screen" ? "screen" : "unchecked"}
                  </span>
                </button>
                <div className="ts-step-moves">
                  <button type="button" onClick={() => shift(step.id, -1)} disabled={i === 0} aria-label={`Move step ${i + 1} up`}>
                    ↑
                  </button>
                  <button type="button" onClick={() => shift(step.id, 1)} disabled={i === steps.length - 1} aria-label={`Move step ${i + 1} down`}>
                    ↓
                  </button>
                  <button type="button" onClick={() => dropStep(step.id)} aria-label={`Delete step ${i + 1}`}>
                    ✕
                  </button>
                </div>
              </div>

              {open ? (
                <div className="ts-step-body">
                  <label>
                    <span>Heading</span>
                    <input
                      value={step.title}
                      onChange={(e) => editStep(step.id, { title: e.target.value })}
                      onBlur={() => void commit()}
                      placeholder="Press Approve"
                    />
                  </label>
                  <label>
                    <span>What to do</span>
                    <textarea
                      value={step.body}
                      rows={3}
                      onChange={(e) => editStep(step.id, { body: e.target.value })}
                      onBlur={() => void commit()}
                      placeholder="One or two plain sentences."
                    />
                  </label>

                  <label>
                    <span>Points at</span>
                    <select
                      value={step.targets[0] && onPage.has(step.targets[0]) ? step.targets[0] : step.targets[0] ? OTHER : SCREEN}
                      onChange={(e) => {
                        const value = e.target.value;
                        if (value === SCREEN) editStep(step.id, { targets: [] });
                        else if (value === OTHER) editStep(step.id, { targets: [step.targets[0] || ""] });
                        else editStep(step.id, { targets: [value] });
                        setDirty(true);
                        void commit();
                      }}
                    >
                      <option value={SCREEN}>Nothing — a note about the whole screen</option>
                      {(["hook", "testid", "id", "label", "text"] as const).map((kind) => {
                        const rows = hooks.filter((h) => h.kind === kind);
                        if (!rows.length) return null;
                        return (
                          <optgroup key={kind} label={KIND_LABEL[kind]}>
                            {rows.map((h) => (
                              <option key={h.selector} value={h.selector}>
                                {h.label || h.selector}
                                {hookIdOf(h.selector) ? "" : ` · ${h.selector}`}
                              </option>
                            ))}
                          </optgroup>
                        );
                      })}
                      <option value={OTHER}>Something else — type it myself</option>
                    </select>
                  </label>

                  {step.targets[0] !== undefined && !onPage.has(step.targets[0]) ? (
                    <label>
                      <span>Its selector</span>
                      <input
                        value={step.targets[0]}
                        onChange={(e) => editStep(step.id, { targets: e.target.value ? [e.target.value] : [] })}
                        onBlur={() => void commit()}
                        placeholder='[data-tutorial="send"]'
                        spellCheck={false}
                      />
                    </label>
                  ) : null}

                  <p className="ts-target-say" data-tone={state.tone}>
                    {state.say}
                  </p>

                  <div className="ts-step-grid">
                    <label>
                      <span>Popover sits</span>
                      <select value={step.side} onChange={(e) => { editStep(step.id, { side: e.target.value as Side }); void commit(); }}>
                        {SIDES.map((s) => (
                          <option key={s} value={s}>
                            {s === "over" ? "wherever it fits" : s}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      <span>Shown on</span>
                      <select value={step.device} onChange={(e) => { editStep(step.id, { device: e.target.value as TutorialStep["device"] }); void commit(); }}>
                        {DEVICES.map((d) => (
                          <option key={d} value={d}>
                            {DEVICE_LABEL[d]}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      <span>Picture (optional)</span>
                      <input
                        value={step.image ?? ""}
                        onChange={(e) => editStep(step.id, { image: e.target.value })}
                        onBlur={() => void commit()}
                        placeholder="/text-inbox/tutorial/step-1.png"
                        spellCheck={false}
                      />
                    </label>
                    <label>
                      <span>If it is not there, say</span>
                      <input
                        value={step.missingNote ?? ""}
                        onChange={(e) => editStep(step.id, { missingNote: e.target.value })}
                        onBlur={() => void commit()}
                        placeholder="Left blank, one is written for you."
                      />
                    </label>
                  </div>
                </div>
              ) : null}
            </li>
          );
        })}
      </ol>

      <div className="ts-editor-foot">
        <button type="button" onClick={addStep} disabled={busy || steps.length >= 24}>
          Add a step
        </button>
        <button
          type="button"
          className="ts-delete"
          onClick={() => {
            if (window.confirm(`Delete "${tutorial.title}"? This cannot be undone.`)) void props.onAct({ action: "remove", id: tutorial.id });
          }}
          disabled={busy}
        >
          Delete this tutorial
        </button>
      </div>
    </section>
  );
}
