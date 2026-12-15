"use client";

// The Build Lab's chat. Every turn goes through the harness door in useLab
// (askBrain, lane "build-lab"), on the lab's own model pick — GLM 5.3 free
// unless the owner picks another.

import { useEffect, useRef, useState } from "react";
import { ModelPicker } from "../new-jarvis/ModelPicker";
import { GLM_FREE, modelLabel } from "@/lib/new-jarvis/chatModels";
import { purposeById } from "@/lib/jarvis-chat/purposes";
import { findFeature, plainReply } from "@/lib/timeline/lab/engine";
import type { LabView } from "./LabViews";
import type { LabApi } from "@/lib/timeline/lab/useLab";

const LANE = purposeById("build-lab");

const STARTERS = [
  { label: "Suggest features", text: "Look at this product as a senior product manager and suggest the features that would make it significantly better, grouped by importance." },
  { label: "Build the prototype", text: "Build a clickable HTML prototype of the main screens so I can see it." },
  { label: "Fill in the prompt", text: "Write every empty or thin section of the Master Remake Prompt from what you know about this product, and tell me what you still need from me." },
];

export function LabChat({ api, onShowRules, onOpen }: { api: LabApi; onShowRules: () => void; onOpen: (view: LabView) => void }) {
  const { lab, busy, stepNote, model, setModel, send, stop } = api;
  const [draft, setDraft] = useState("");
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [lab.messages.length, busy]);

  const submit = () => {
    const q = draft.trim();
    if (!q || busy) return;
    setDraft("");
    void send(q);
  };

  return (
    <section className="blab-chat blab-glass" aria-label="Build Lab chat">
      <header className="blab-chat-head">
        <div>
          <h2>Jarvis · {LANE.title}</h2>
          <p className="blab-muted">{LANE.tagline}</p>
        </div>
        <div className="blab-row">
          <ModelPicker value={model} onChange={setModel} triggerLabel={model === GLM_FREE ? "GLM 5.3 · free" : undefined} className="blab-btn is-accent" />
          {model !== GLM_FREE && (
            <button type="button" className="blab-btn" onClick={() => setModel(GLM_FREE)}>
              Use GLM 5.3 free
            </button>
          )}
          <button type="button" className="blab-btn" onClick={onShowRules}>
            Lab rules
          </button>
        </div>
      </header>

      <div className="blab-msgs" aria-live="polite">
        {lab.unfolded.length > 0 && (
          <div className="blab-prop" style={{ borderColor: "rgba(99,102,241,.5)" }}>
            <b>{lab.unfolded.length} approved, not yet written into the prompt</b>
            <p>{lab.unfolded.join(", ")} — Jarvis rewrites every section they touch.</p>
            <button type="button" className="blab-btn is-accent" disabled={busy} onClick={api.foldIn}>
              Fold them into the prompt
            </button>
          </div>
        )}

        {lab.messages.length === 0 && (
          <div className="blab-empty">
            <h3>Design {lab.name} here before any code is written.</h3>
            <p className="blab-muted">
              Talk it through with Jarvis. It suggests features you approve or reject, builds a clickable prototype, and keeps one Master Remake Prompt rewritten whole after every change — ready to hand to Claude Code.
            </p>
            <div className="blab-starters">
              {STARTERS.map((s) => (
                <button key={s.label} type="button" className="blab-btn" disabled={busy} onClick={() => void send(s.text)}>
                  {s.label}
                </button>
              ))}
              <button type="button" className="blab-btn" onClick={() => onOpen("start")}>
                Start from an existing app
              </button>
              <button type="button" className="blab-btn" onClick={() => onOpen("references")}>
                Add references
              </button>
            </div>
          </div>
        )}

        {lab.messages.map((m) =>
          m.role === "you" ? (
            <div key={m.id} className="blab-me">
              {m.text}
            </div>
          ) : (
            <div key={m.id} className={`blab-ai${m.error ? " is-err" : ""}`}>
              {plainReply(m.text)}
              {m.proposed?.map((name) => {
                const f = findFeature(lab, name);
                if (!f) return null;
                const open = f.status === "proposed";
                return (
                  <div key={name} className="blab-prop">
                    <div>
                      <b>{f.name}</b>
                      {f.priority && <span className="blab-muted"> · {f.priority}{f.when ? `, ${f.when}` : ""}</span>}
                    </div>
                    {(f.why || f.detail) && <p>{f.why || f.detail}</p>}
                    {open ? (
                      <div className="blab-row">
                        <button type="button" className="blab-btn is-ok" onClick={() => api.approve(f.name)}>
                          Approve
                        </button>
                        <button type="button" className="blab-btn" onClick={() => api.reject(f.name)}>
                          Reject
                        </button>
                      </div>
                    ) : (
                      <p>Now {f.status.replace("-", " ")}.</p>
                    )}
                  </div>
                );
              })}
              {m.changes?.length ? (
                <div className="blab-done">
                  {m.changes.map((c) => (
                    <span key={c}>✓ {c}</span>
                  ))}
                </div>
              ) : null}
              {m.note && <p className="blab-note">{m.note}</p>}
              {m.model && <p className="blab-ai-meta">Answered by {modelLabel(m.model) || m.model}</p>}
            </div>
          ),
        )}

        {busy && (
          <div className="blab-thinking">
            <span className="blab-dot" />
            {stepNote || `Jarvis is working on ${model === GLM_FREE ? "GLM 5.3 (free)" : modelLabel(model) || "your model"} — a whole prototype can take a minute.`}
          </div>
        )}
        <div ref={end} />
      </div>

      <div className="blab-comp">
        <textarea
          className="blab-input"
          value={draft}
          placeholder={LANE.placeholder}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              submit();
            }
          }}
          aria-label="Message Jarvis"
          rows={2}
        />
        <div className="blab-row" style={{ justifyContent: "space-between" }}>
          <span className="blab-muted">Enter sends · Shift+Enter for a new line</span>
          {busy ? (
            <button type="button" className="blab-btn is-bad" onClick={stop}>
              Stop
            </button>
          ) : (
            <button type="button" className="blab-primary" data-primary onClick={submit} disabled={!draft.trim()}>
              Send to Jarvis
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
