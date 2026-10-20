"use client";

// One agent, opened: what it is doing this second, the cards waiting on the
// owner, how close it is to the bar, and everything it has done.

import { useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "../../icons";
import {
  ALL_RISKS,
  PHASE_LABEL,
  RISK_LABEL,
  RUNNER_LABEL,
  fmtTarget,
  fmtValue,
  meets,
  phaseOf,
  progress,
  scorePct,
  type Agent,
  type LogKind,
} from "@/lib/new-jarvis/agents";
import type { UseAgents } from "@/lib/new-jarvis/useAgents";
import { Orbit, ago, clock, toneOf, until } from "./Orbit";

const LOG_ICON: Record<LogKind, string> = {
  plan: "◇",
  step: "▸",
  score: "≡",
  best: "★",
  ask: "?",
  decision: "✓",
  you: "›",
  error: "!",
  system: "·",
};

export function AgentDetail({ agent, api, onClose }: { agent: Agent; api: UseAgents; onClose?: () => void }) {
  const now = api.now;
  const phase = phaseOf(agent, now);
  const tone = toneOf(phase);
  const pending = agent.approvals.filter((p) => p.status === "pending");
  const [busy, setBusy] = useState(false);

  const act = async (fn: () => Promise<boolean>) => {
    setBusy(true);
    await fn();
    setBusy(false);
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col" data-tone={tone}>
      {/* --- the hero: the orbit big, the name, what it's doing ------------- */}
      <header className="ag-focus__hero relative flex shrink-0 flex-wrap items-center gap-4 px-5 pb-4 pt-5" data-tone={tone}>
        <Orbit agent={agent} now={now} size={84} />
        <div className="min-w-[200px] flex-1 basis-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="deck-display truncate text-[22px] font-semibold leading-tight text-ink">{agent.name}</h2>
            {agent.level > 0 && <span className="ag-level" title={`The bar has been raised ${agent.level} time${agent.level === 1 ? "" : "s"}`}>LEVEL {agent.level}</span>}
          </div>
          <p className="mt-1 flex flex-wrap items-center gap-2">
            <span className="ag-chip" data-tone={tone}>
              {PHASE_LABEL[phase]}
              {phase === "working" && agent.inFlight && <span className="font-mono font-normal" data-num>· {clock(agent.inFlight.startedAt, now)}</span>}
              {phase === "resting" && <span className="font-normal">· next step {until(agent.notBefore, now)}</span>}
            </span>
            <span className="font-mono text-[10.5px] text-ink-faint" data-num>
              {RUNNER_LABEL[agent.runner]} · {agent.workspace} · step {agent.inFlight ? agent.inFlight.step : agent.steps} · {agent.stepsToday}/{agent.budget.stepsPerDay} today
            </span>
          </p>
          <p className="mt-1.5 line-clamp-2 max-w-[90ch] text-[12.5px] leading-relaxed text-ink-muted" title={agent.goal}>
            {agent.goal}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {(agent.status === "running" || agent.status === "waiting") && (
            <button type="button" className="ag-btn" disabled={busy} onClick={() => act(() => api.control(agent.id, "pause"))}>
              <Icon.Pause width={12} height={12} aria-hidden /> Pause
            </button>
          )}
          {(agent.status === "paused" || agent.status === "done" || agent.status === "stopped") && (
            <button type="button" className="ag-btn ag-btn--go" disabled={busy} onClick={() => act(() => api.control(agent.id, "resume"))}>
              <Icon.Play width={12} height={12} aria-hidden /> {agent.status === "done" ? "Keep going" : "Resume"}
            </button>
          )}
          {agent.status !== "stopped" && (
            <button type="button" className="ag-btn" disabled={busy} onClick={() => act(() => api.control(agent.id, "stop"))} title="Stop it (you can resume later)">
              <Icon.Square width={11} height={11} aria-hidden /> Stop
            </button>
          )}
          {onClose && (
            <button type="button" className="ag-btn" onClick={onClose} aria-label="Close">
              <Icon.Close width={12} height={12} />
            </button>
          )}
        </div>
      </header>

      {/* --- body: the work on the left, the judge on the right ------------- */}
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="grid gap-4 px-5 pb-24 pt-1 lg:grid-cols-[minmax(0,1fr)_330px]">
          <div className="min-w-0 space-y-3">
            {pending.map((p) => (
              <ApprovalCard key={p.id} agentId={agent.id} approval={p} api={api} />
            ))}

            {agent.status === "interrupted" && agent.interrupted && (
              <section className="ag-broken p-3.5" data-tone="bad">
                <div className="flex items-start gap-2.5">
                  <span className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full bg-[color-mix(in_oklab,var(--ag-bad)_18%,transparent)] font-mono text-[12px] font-bold text-[var(--ag-bad)]">!</span>
                  <div className="min-w-0 flex-1">
                    <h3 className="text-[13.5px] font-semibold text-ink">Step {agent.interrupted.step} was interrupted</h3>
                    <p className="mt-0.5 text-[12px] text-ink-muted">{agent.interrupted.reason}</p>
                    <p className="mt-1.5 text-[11px] leading-relaxed text-ink-faint">
                      Part of that step may already have happened, so it won&apos;t restart on its own. Look at what it got through below, then
                      retry — it&apos;s told to check the current state before redoing anything.
                    </p>
                    <div className="mt-2.5 flex flex-wrap gap-1.5">
                      <button type="button" className="ag-btn ag-btn--go" disabled={busy} onClick={() => act(() => api.control(agent.id, "retry"))}>
                        <Icon.Refresh width={12} height={12} aria-hidden /> Retry after review
                      </button>
                      <button type="button" className="ag-btn" disabled={busy} onClick={() => act(() => api.control(agent.id, "stop"))}>
                        Stop it
                      </button>
                    </div>
                  </div>
                </div>
              </section>
            )}

            <LiveView agent={agent} now={now} />
            <TalkBox agent={agent} api={api} />
            <Activity agent={agent} now={now} />
          </div>

          <aside className="min-w-0 space-y-3">
            <Scorecard agent={agent} />
            {agent.best && (
              <div className="rounded-xl border border-line bg-panel p-3" data-tone="met">
                <p className="text-[10px] font-semibold uppercase tracking-wide text-[var(--ag-met)]">★ Best so far · step {agent.best.step}</p>
                <p className="mt-1 text-[12px] leading-relaxed text-ink">{agent.best.text}</p>
                <p className="mt-1 text-[10px] text-ink-faint">{ago(agent.best.at, now)}</p>
              </div>
            )}
            {agent.next && (
              <div className="rounded-xl border border-line bg-panel p-3">
                <p className="text-[10px] font-semibold uppercase tracking-wide text-ink-muted">Next, it plans to</p>
                <p className="mt-1 text-[12px] leading-relaxed text-ink">{agent.next}</p>
              </div>
            )}
            {agent.runner === "cloud" && agent.pad && (
              <details className="rounded-xl border border-line bg-panel">
                <summary className="cursor-pointer px-3 py-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-ink">Its notebook</summary>
                <pre className="max-h-72 overflow-y-auto whitespace-pre-wrap border-t border-line-soft px-3 py-2 font-mono text-[11px] leading-relaxed text-ink-muted">
                  {agent.pad}
                </pre>
              </details>
            )}
            <Settings agent={agent} api={api} />
          </aside>
        </div>
      </div>
    </div>
  );
}

// --- approval card ---------------------------------------------------------------

export function ApprovalCard({ agentId, approval, api }: { agentId: string; approval: Agent["approvals"][number]; api: UseAgents }) {
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const go = async (yes: boolean) => {
    setBusy(true);
    await api.decide(agentId, approval.id, yes, note);
    setBusy(false);
  };
  return (
    <section className="ag-ask p-3.5 pl-4" data-tone="need" aria-label="Needs your approval">
      <p className="text-[10px] font-semibold uppercase tracking-[0.08em] text-[var(--ag-need)]">
        Needs your OK · {RISK_LABEL[approval.risk]} · step {approval.step}
      </p>
      <h3 className="mt-1 text-[14px] font-semibold leading-snug text-ink">{approval.action}</h3>
      {approval.why && <p className="mt-1 text-[12px] leading-relaxed text-ink-muted">{approval.why}</p>}
      <input
        value={note}
        onChange={(e) => setNote(e.target.value)}
        placeholder="Add a condition (optional) — e.g. demo account only, max $20"
        className="ag-input mt-2.5"
        maxLength={600}
      />
      <div className="mt-2.5 flex flex-wrap gap-1.5">
        <button type="button" className="ag-btn ag-btn--yes" disabled={busy} onClick={() => go(true)}>
          <Icon.Check width={12} height={12} aria-hidden /> Approve
        </button>
        <button type="button" className="ag-btn ag-btn--warn" disabled={busy} onClick={() => go(false)}>
          <Icon.Close width={11} height={11} aria-hidden /> Decline
        </button>
        <span className="self-center text-[10.5px] text-ink-faint">The agent waits here until you answer.</span>
      </div>
    </section>
  );
}

// --- the live view -------------------------------------------------------------------

function LiveView({ agent, now }: { agent: Agent; now: string }) {
  const phase = phaseOf(agent, now);
  const working = phase === "working";
  const tone = toneOf(phase);
  const lines = agent.live?.lines ?? [];
  const box = useRef<HTMLDivElement>(null);
  const stick = useRef(true);

  useEffect(() => {
    const el = box.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [lines.length]);

  return (
    <section className="ag-live" data-tone={tone} aria-live="polite">
      <header className="flex items-center gap-2 border-b border-[color-mix(in_oklab,var(--tone)_18%,var(--color-line))] px-3 py-1.5">
        <span className="ag-lamp" data-pulse={working} data-tone={tone} aria-hidden />
        <span className="text-[10.5px] font-semibold uppercase tracking-[0.08em] text-ink">
          {working ? "Live" : agent.live ? `Last step · ${agent.live.step}` : "Live view"}
        </span>
        {working && agent.inFlight && (
          <span className="font-mono text-[10px] text-ink-faint" data-num>
            step {agent.inFlight.step} · {clock(agent.inFlight.startedAt, now)} · on {agent.inFlight.worker}
          </span>
        )}
        {!working && agent.live && <span className="font-mono text-[10px] text-ink-faint">{ago(agent.live.at, now)}</span>}
      </header>
      <div
        ref={box}
        className="ag-live__lines"
        onScroll={(e) => {
          const el = e.currentTarget;
          stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 24;
        }}
      >
        {lines.length === 0 ? (
          <p className="text-ink-faint">
            {working
              ? "Starting Claude Code on the worker…"
              : agent.status === "running"
                ? agent.runner === "cloud"
                  ? "Waiting for its next turn — every 15 minutes, or sooner while this page is open."
                  : "Waiting for the VPS worker to pick up its next step."
                : "Nothing running. What it does shows here, line by line, while a step runs."}
            {working && <span className="ag-caret" aria-hidden />}
          </p>
        ) : (
          lines.map((l, i) => (
            <div key={`${agent.live?.step}-${i}`} className="ag-live__line" data-tool={l.startsWith("→")} data-err={/^stderr:|error/i.test(l)}>
              {l}
              {working && i === lines.length - 1 && <span className="ag-caret" aria-hidden />}
            </div>
          ))
        )}
      </div>
    </section>
  );
}

// --- the scorecard ------------------------------------------------------------------------

function Scorecard({ agent }: { agent: Agent }) {
  const pct = scorePct(agent);
  return (
    <section className="rounded-xl border border-line bg-panel">
      <header className="flex items-center gap-2 border-b border-line-soft px-3 py-2">
        <h3 className="shrink-0 text-[11px] font-semibold uppercase tracking-[0.08em] text-ink">Scorecard</h3>
        <span className="min-w-0 truncate text-[10.5px] text-ink-faint">measured, never self-graded</span>
        <span className="ml-auto font-mono text-[12px] font-semibold text-ink" data-num>
          {pct}%
        </span>
      </header>
      <ul className="divide-y divide-line-soft">
        {agent.scorecard.map((c) => {
          const ok = meets(c, c.value);
          const p = progress(c);
          const bestP = c.best === undefined ? null : progress({ ...c, value: c.best });
          return (
            <li key={c.id} className="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1.5 px-3 py-2" data-tone={ok ? "met" : c.value === undefined ? "idle" : "working"}>
              <span className="min-w-0 truncate text-[12px] text-ink" title={c.label}>
                {ok && <span className="mr-1 text-[var(--ag-met)]">✓</span>}
                {c.label}
              </span>
              <span className="font-mono text-[11px] text-ink-muted" data-num>
                <b className="font-semibold text-ink">{fmtValue(c, c.value)}</b>
                <span className="text-ink-faint"> / {fmtTarget(c)}</span>
              </span>
              <div className="ag-bar col-span-2" role="img" aria-label={`${Math.round(p * 100)}% of the bar`}>
                <i style={{ width: `${Math.round(p * 100)}%` }} />
                {bestP !== null && c.best !== c.value && <b style={{ left: `calc(${Math.round(bestP * 100)}% - 1px)` }} title={`Best ${fmtValue(c, c.best)}`} />}
              </div>
              {c.target !== c.start && (
                <span className="col-span-2 font-mono text-[9.5px] text-ink-faint">
                  started at {fmtTarget({ ...c, target: c.start })} · raised since
                </span>
              )}
            </li>
          );
        })}
      </ul>
      <p className="border-t border-line-soft px-3 py-1.5 text-[10.5px] text-ink-faint">
        {agent.overachieve
          ? "Over-achieve is on: when every line passes, every bar moves 10% further and it keeps going."
          : "When every line passes, the agent stops — goal met."}
      </p>
    </section>
  );
}

// --- talk to it ------------------------------------------------------------------------------

function TalkBox({ agent, api }: { agent: Agent; api: UseAgents }) {
  const [text, setText] = useState("");
  const [sent, setSent] = useState(false);
  const send = async () => {
    if (!text.trim()) return;
    if (await api.say(agent.id, text)) {
      setText("");
      setSent(true);
      window.setTimeout(() => setSent(false), 2500);
    }
  };
  return (
    <form
      className="flex items-center gap-1.5 rounded-xl border border-line bg-panel p-1.5 focus-within:border-[color-mix(in_oklab,var(--ag-work)_55%,var(--color-line))]"
      onSubmit={(e) => {
        e.preventDefault();
        void send();
      }}
    >
      <span className="pl-1.5 font-mono text-[12px] text-[var(--ag-work)]" aria-hidden>
        ›
      </span>
      <input
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={sent ? "Sent — it reads this at its next step." : `Tell ${agent.name} something — redirect it, add a rule, give it a hint`}
        className="min-w-0 flex-1 bg-transparent py-1.5 text-[12.5px] text-ink placeholder:text-ink-faint focus:outline-none"
        maxLength={2000}
      />
      <button type="submit" className="ag-btn" disabled={!text.trim()}>
        <Icon.Send width={12} height={12} aria-hidden /> Send
      </button>
    </form>
  );
}

// --- the activity log ---------------------------------------------------------------------------

function Activity({ agent, now }: { agent: Agent; now: string }) {
  const [all, setAll] = useState(false);
  const rows = useMemo(() => {
    const list = [...agent.log].reverse();
    return all ? list : list.filter((l) => l.kind !== "score" && l.kind !== "system").slice(0, 30);
  }, [agent.log, all]);
  return (
    <section className="rounded-xl border border-line bg-panel">
      <header className="flex items-center gap-2 border-b border-line-soft px-3 py-2">
        <h3 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-ink">Activity</h3>
        <span className="text-[10.5px] text-ink-faint">newest first</span>
        <button type="button" onClick={() => setAll((v) => !v)} className="ag-pick ml-auto" aria-pressed={all}>
          Everything
        </button>
      </header>
      {rows.length === 0 ? (
        <p className="px-3 py-4 text-center text-[11.5px] text-ink-faint">Nothing yet — its first step will show here.</p>
      ) : (
        <ol className="max-h-[360px] overflow-y-auto">
          {rows.map((l) => (
            <li
              key={l.id}
              className="grid grid-cols-[18px_1fr_auto] gap-2 border-b border-line-soft px-3 py-1.5 last:border-0"
              data-tone={l.kind === "error" ? "bad" : l.kind === "ask" ? "need" : l.kind === "best" || l.kind === "decision" ? "met" : l.kind === "you" ? "working" : "idle"}
            >
              <span className="pt-0.5 text-center font-mono text-[11px] text-[var(--tone)]" aria-hidden>
                {LOG_ICON[l.kind]}
              </span>
              <span className="min-w-0 whitespace-pre-wrap break-words text-[11.5px] leading-relaxed text-ink-muted">
                {l.kind === "you" && <span className="font-semibold text-ink">You: </span>}
                {l.text}
              </span>
              <span className="whitespace-nowrap pt-0.5 font-mono text-[9.5px] text-ink-faint" data-num>
                {l.step ? `#${l.step} · ` : ""}
                {ago(l.at, now)}
              </span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

// --- settings: brief, ask-before, budget ----------------------------------------------------------

function Settings({ agent, api }: { agent: Agent; api: UseAgents }) {
  const [open, setOpen] = useState(false);
  const [mission, setMission] = useState(agent.mission);
  const [budget, setBudget] = useState(agent.budget);
  useEffect(() => setMission(agent.mission), [agent.mission]);
  useEffect(() => setBudget(agent.budget), [agent.budget]);
  const [confirmRemove, setConfirmRemove] = useState(false);

  return (
    <section className="rounded-xl border border-line bg-panel">
      <button type="button" onClick={() => setOpen((v) => !v)} className="flex w-full items-center gap-2 px-3 py-2 text-left" aria-expanded={open}>
        <Icon.Settings width={12} height={12} className="text-ink-faint" aria-hidden />
        <span className="shrink-0 whitespace-nowrap text-[11px] font-semibold uppercase tracking-[0.08em] text-ink">Brief & rules</span>
        <span className="truncate text-[10.5px] text-ink-faint">
          asks before {agent.askBefore.length ? agent.askBefore.map((r) => RISK_LABEL[r].toLowerCase()).join(", ") : "nothing"}
        </span>
        <Icon.Chevron width={12} height={12} className={`ml-auto text-ink-faint transition ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <div className="space-y-3 border-t border-line-soft px-3 py-3">
          <div>
            <span className="text-[11px] text-ink-muted">Runs on</span>
            <div className="mt-1 flex flex-wrap gap-1">
              {(["cloud", "vps"] as const).map((r) => (
                <button
                  key={r}
                  type="button"
                  className="ag-pick"
                  aria-pressed={agent.runner === r}
                  disabled={Boolean(agent.inFlight)}
                  onClick={() => agent.runner !== r && void api.edit(agent.id, { runner: r })}
                >
                  {r === "cloud" ? "Website — free models" : "VPS — Claude Code"}
                </button>
              ))}
            </div>
          </div>
          <label className="block">
            <span className="text-[11px] text-ink-muted">The brief every step reads (Felix + prompt enhancer)</span>
            <textarea value={mission} onChange={(e) => setMission(e.target.value)} rows={9} className="ag-input mt-1 font-mono text-[11px] leading-relaxed" />
          </label>
          <div>
            <span className="text-[11px] text-ink-muted">Ask me before</span>
            <div className="mt-1 flex flex-wrap gap-1">
              {ALL_RISKS.map((r) => {
                const on = agent.askBefore.includes(r);
                return (
                  <button
                    key={r}
                    type="button"
                    className="ag-pick"
                    aria-pressed={on}
                    onClick={() => void api.edit(agent.id, { askBefore: on ? agent.askBefore.filter((x) => x !== r) : [...agent.askBefore, r] })}
                  >
                    {RISK_LABEL[r]}
                  </button>
                );
              })}
            </div>
          </div>
          <div className="grid grid-cols-3 gap-2">
            <Num label="Steps a day" value={budget.stepsPerDay} onChange={(v) => setBudget((b) => ({ ...b, stepsPerDay: v }))} />
            <Num label="Minutes a step" value={budget.stepMinutes} onChange={(v) => setBudget((b) => ({ ...b, stepMinutes: v }))} />
            <Num label="Rest between (min)" value={budget.restMinutes} onChange={(v) => setBudget((b) => ({ ...b, restMinutes: v }))} />
          </div>
          <label className="flex items-center gap-2 text-[12px] text-ink">
            <input type="checkbox" checked={agent.overachieve} onChange={(e) => void api.edit(agent.id, { overachieve: e.target.checked })} />
            Over-achieve — keep raising the bar after the scorecard passes
          </label>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              className="ag-btn ag-btn--go"
              disabled={mission === agent.mission && JSON.stringify(budget) === JSON.stringify(agent.budget)}
              onClick={() => void api.edit(agent.id, { mission, budget })}
            >
              Save changes
            </button>
            {confirmRemove ? (
              <>
                <button type="button" className="ag-btn ag-btn--warn" onClick={() => void api.control(agent.id, "remove")}>
                  Yes, remove {agent.name}
                </button>
                <button type="button" className="ag-btn" onClick={() => setConfirmRemove(false)}>
                  Keep it
                </button>
              </>
            ) : (
              <button type="button" className="ag-btn ml-auto" onClick={() => setConfirmRemove(true)}>
                <Icon.Trash width={12} height={12} aria-hidden /> Remove
              </button>
            )}
          </div>
        </div>
      )}
    </section>
  );
}

function Num({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  return (
    <label className="block">
      <span className="text-[10.5px] text-ink-muted">{label}</span>
      <input type="number" min={0} value={value} onChange={(e) => onChange(Number(e.target.value))} className="ag-input mt-1 font-mono" />
    </label>
  );
}
