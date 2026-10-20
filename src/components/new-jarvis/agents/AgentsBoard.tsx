"use client";

// ---------------------------------------------------------------------------
// The 24/7 Agents tab — a hangar, not a spreadsheet.
//
//   Needs you   anything waiting on the owner sits in one glowing strip at the
//               top, answerable right there: Approve / Decline without opening
//               the agent, Review for an interrupted step.
//   The bay     every agent is a big card: its orbit, what it is doing this
//               second, and its scorecard as bars. A "new agent" slot closes
//               the grid, so adding one is always where the eye ends.
//   Focus       tap a card and it opens full-screen over everything — the live
//               feed big on the left, the judge on the right.
//
// The worker's pulse is a small pill in the title row; the setup card only
// appears when the worker isn't calling in.
// ---------------------------------------------------------------------------

import { useEffect, useState } from "react";
import { Icon } from "../../icons";
import { PHASE_LABEL, RISK_LABEL, RUNNER_LABEL, fmtValue, meets, phaseOf, progress, type Agent } from "@/lib/new-jarvis/agents";
import type { UseAgents } from "@/lib/new-jarvis/useAgents";
import { AgentCreate } from "./AgentCreate";
import { AgentDetail } from "./AgentDetail";
import { Orbit, ago, clock, toneOf, until } from "./Orbit";
import { WorkerSetup } from "./WorkerSetup";
import "./agents.css";

export function AgentsBoard({ api }: { api: UseAgents }) {
  const { agents, counts, doc, now, online, ready } = api;
  const [openId, setOpenId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const open = agents.find((a) => a.id === openId) ?? null;
  const hasCloud = agents.some((a) => a.runner === "cloud");
  // The VPS card only matters once there's a VPS agent; website agents need nothing.
  const hasVps = agents.some((a) => a.runner === "vps");

  // An agent removed from inside its own focus view closes the view.
  useEffect(() => {
    if (openId && !agents.some((a) => a.id === openId)) setOpenId(null);
  }, [agents, openId]);

  return (
    <div className="ag ag-hangar relative flex h-full min-h-0 flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-[1400px] px-4 pb-28 pt-5 sm:px-6">
          {/* --- title row ---------------------------------------------------- */}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
            <div className="min-w-0">
              <h1 className="deck-display text-[26px] font-semibold leading-none tracking-tight text-ink sm:text-[30px]">24/7 Agents</h1>
              <p className="mt-1.5 text-[12.5px] text-ink-muted">
                {counts.total === 0
                  ? "Give an agent a goal. It keeps working while you sleep."
                  : `${counts.working} active${counts.needYou ? ` · ${counts.needYou} waiting on you` : ""}${counts.met ? ` · ${counts.met} past the bar` : ""}`}
              </p>
            </div>
            <span className="ml-auto flex flex-wrap items-center gap-2">
              {hasCloud && (
                <span
                  className="ag-pulse"
                  data-tone={doc.cloud?.note ? "need" : "working"}
                  title={doc.cloud?.note ?? (doc.cloud ? `Last step ${ago(doc.cloud.at, now)}${doc.cloud.model ? ` on ${doc.cloud.model}` : ""}` : "Runs every 15 minutes")}
                >
                  <span className="ag-lamp" data-pulse={!doc.cloud?.note} aria-hidden />
                  Website · free models
                </span>
              )}
              {hasVps && (
                <span className="ag-pulse" data-tone={online ? "working" : "idle"} title={doc.worker ? `Last call-in ${ago(doc.worker.at, now)}` : "No worker yet"}>
                  <span className="ag-lamp" data-pulse={online} aria-hidden />
                  {online ? `VPS ${doc.worker?.name ?? ""} online` : doc.worker ? "VPS offline" : "VPS not set up"}
                </span>
              )}
            </span>
            <button type="button" className="ag-btn ag-btn--go h-9 px-4" onClick={() => setCreating(true)}>
              <Icon.Plus width={13} height={13} aria-hidden /> New agent
            </button>
          </div>

          {doc.cloud?.note && hasCloud && (
            <p className="mt-4 rounded-xl border border-[color-mix(in_oklab,var(--ag-need)_40%,var(--color-line))] bg-[color-mix(in_oklab,var(--ag-need)_7%,var(--color-panel))] px-4 py-2.5 text-[12px] text-ink-muted">
              <span className="font-semibold text-[var(--ag-need)]">Website runner: </span>
              {doc.cloud.note}
            </p>
          )}

          {ready && hasVps && !online && (
            <div className="mt-4 overflow-hidden rounded-2xl border border-line">
              <WorkerSetup api={api} />
            </div>
          )}

          {!ready ? (
            <p className="py-16 text-center text-[12px] text-ink-faint">Reading your agents…</p>
          ) : agents.length === 0 ? (
            <Empty onNew={() => setCreating(true)} />
          ) : (
            <>
              <NeedsYou agents={agents} api={api} onOpen={setOpenId} />
              <div className="mt-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {agents.map((a, i) => (
                  <AgentCard key={a.id} agent={a} now={now} index={i} onOpen={() => setOpenId(a.id)} />
                ))}
                <button type="button" className="ag-slot" onClick={() => setCreating(true)}>
                  <span className="ag-slot__plus" aria-hidden>
                    <Icon.Plus width={20} height={20} />
                  </span>
                  <span className="text-[13px] font-semibold text-ink">New agent</span>
                  <span className="text-[11.5px] text-ink-faint">A goal, a scorecard, and it goes</span>
                </button>
              </div>
            </>
          )}
          {api.error && ready && <p className="mt-4 text-[11.5px] text-[var(--ag-bad)]">{api.error}</p>}
        </div>
      </div>

      {open && (
        <Focus onClose={() => setOpenId(null)} label={open.name}>
          <AgentDetail agent={open} api={api} onClose={() => setOpenId(null)} />
        </Focus>
      )}
      {creating && (
        <Focus onClose={() => setCreating(false)} label="New agent" narrow>
          <AgentCreate
            api={api}
            onCancel={() => setCreating(false)}
            onDone={(id) => {
              setCreating(false);
              setOpenId(id);
            }}
          />
        </Focus>
      )}
    </div>
  );
}

// --- the card ------------------------------------------------------------------------

function AgentCard({ agent, now, index, onOpen }: { agent: Agent; now: string; index: number; onOpen: () => void }) {
  const phase = phaseOf(agent, now);
  const tone = toneOf(phase);
  const pending = agent.approvals.find((p) => p.status === "pending");
  const lines = agent.live?.lines ?? [];
  const last = lines[lines.length - 1];

  const now_ =
    phase === "working"
      ? last ?? "Starting Claude Code…"
      : pending
        ? `Wants your OK: ${pending.action}`
        : phase === "interrupted"
          ? agent.interrupted?.reason ?? "A step was interrupted."
          : phase === "resting"
            ? `Next step ${until(agent.notBefore, now)}`
            : phase === "next"
              ? "Next in line for the worker"
              : phase === "budget"
                ? "Used today's steps — back tomorrow"
                : phase === "done"
                  ? agent.best?.text ?? "Goal met."
                  : phase === "paused"
                    ? "Paused"
                    : "Stopped";

  return (
    <button type="button" className="ag-card" data-tone={tone} onClick={onOpen} style={{ "--i": index } as React.CSSProperties}>
      <span className="ag-card__glow" aria-hidden />
      <span className="relative flex items-start gap-3">
        <Orbit agent={agent} now={now} size={64} />
        <span className="min-w-0 flex-1 pt-1">
          <span className="flex items-center gap-1.5">
            <span className="truncate text-[15px] font-semibold text-ink">{agent.name}</span>
            {agent.level > 0 && <span className="ag-level">L{agent.level}</span>}
          </span>
          <span className="mt-1 flex flex-wrap items-center gap-1.5">
            <span className="ag-chip" data-tone={tone}>
              {PHASE_LABEL[phase]}
              {phase === "working" && agent.inFlight && (
                <span className="font-mono font-normal" data-num>
                  · {clock(agent.inFlight.startedAt, now)}
                </span>
              )}
            </span>
            <span className="ag-where" data-runner={agent.runner}>
              {agent.runner === "cloud" ? <Icon.Globe width={10} height={10} aria-hidden /> : <Icon.Server width={10} height={10} aria-hidden />}
              {RUNNER_LABEL[agent.runner]}
            </span>
          </span>
        </span>
      </span>

      {/* what it's doing right now */}
      <span className="ag-card__now relative" data-tone={tone}>
        <span className="truncate">{now_}</span>
        {phase === "working" && <span className="ag-caret" aria-hidden />}
      </span>

      {/* the scorecard, as bars */}
      <span className="relative mt-3 grid gap-2">
        {agent.scorecard.slice(0, 4).map((c) => (
          <span key={c.id} className="grid gap-1" data-tone={meets(c, c.value) ? "met" : c.value === undefined ? "idle" : "working"}>
            <span className="flex items-baseline justify-between gap-2 text-[10.5px]">
              <span className="truncate text-ink-muted">{c.label}</span>
              <span className="shrink-0 font-mono text-ink" data-num>
                {fmtValue(c, c.value)}
              </span>
            </span>
            <span className="ag-bar ag-bar--thin">
              <i style={{ width: `${Math.round(progress(c) * 100)}%` }} />
            </span>
          </span>
        ))}
        {agent.scorecard.length > 4 && <span className="text-[10px] text-ink-faint">+{agent.scorecard.length - 4} more lines</span>}
      </span>

      <span className="relative mt-3 flex items-center gap-2 border-t border-line-soft pt-2.5 font-mono text-[10px] text-ink-faint" data-num>
        <span>step {agent.inFlight ? agent.inFlight.step : agent.steps}</span>
        <span>·</span>
        <span>
          {agent.stepsToday}/{agent.budget.stepsPerDay} today
        </span>
        <span className="ml-auto">{agent.lastStepAt ? ago(agent.lastStepAt, now) : "not started"}</span>
      </span>
    </button>
  );
}

// --- what needs the owner ---------------------------------------------------------------

function NeedsYou({ agents, api, onOpen }: { agents: Agent[]; api: UseAgents; onOpen: (id: string) => void }) {
  const asks = agents.flatMap((a) => a.approvals.filter((p) => p.status === "pending").map((p) => ({ agent: a, p })));
  const broken = agents.filter((a) => a.status === "interrupted");
  const [busy, setBusy] = useState<string | null>(null);
  if (!asks.length && !broken.length) return null;

  return (
    <section className="ag-needs mt-5" aria-label="Needs you">
      <p className="ag-needs__title">
        <span className="ag-lamp" data-tone="need" data-pulse="true" aria-hidden /> Needs you
      </p>
      <ul className="divide-y divide-[color-mix(in_oklab,var(--ag-need)_18%,var(--color-line))]">
        {asks.map(({ agent, p }) => (
          <li key={p.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3">
            <span className="min-w-0 flex-1 basis-[260px]">
              <span className="block text-[10.5px] font-semibold uppercase tracking-[0.06em] text-[var(--ag-need)]">
                {agent.name} · {RISK_LABEL[p.risk]}
              </span>
              <span className="mt-0.5 block text-[13.5px] font-medium text-ink">{p.action}</span>
              {p.why && <span className="mt-0.5 block truncate text-[11.5px] text-ink-muted">{p.why}</span>}
            </span>
            <span className="flex shrink-0 gap-1.5">
              <button
                type="button"
                className="ag-btn ag-btn--yes"
                disabled={busy === p.id}
                onClick={async () => {
                  setBusy(p.id);
                  await api.decide(agent.id, p.id, true);
                  setBusy(null);
                }}
              >
                <Icon.Check width={12} height={12} aria-hidden /> Approve
              </button>
              <button
                type="button"
                className="ag-btn ag-btn--warn"
                disabled={busy === p.id}
                onClick={async () => {
                  setBusy(p.id);
                  await api.decide(agent.id, p.id, false);
                  setBusy(null);
                }}
              >
                Decline
              </button>
              <button type="button" className="ag-btn" onClick={() => onOpen(agent.id)} title="Open it to add a condition first">
                Open
              </button>
            </span>
          </li>
        ))}
        {broken.map((a) => (
          <li key={a.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3" data-tone="bad">
            <span className="min-w-0 flex-1 basis-[260px]">
              <span className="block text-[10.5px] font-semibold uppercase tracking-[0.06em] text-[var(--ag-bad)]">
                {a.name} · step {a.interrupted?.step ?? a.steps} interrupted
              </span>
              <span className="mt-0.5 block truncate text-[12.5px] text-ink-muted">{a.interrupted?.reason}</span>
            </span>
            <button type="button" className="ag-btn ag-btn--go shrink-0" onClick={() => onOpen(a.id)}>
              Review
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

// --- full-screen focus --------------------------------------------------------------------

function Focus({ children, onClose, label, narrow }: { children: React.ReactNode; onClose: () => void; label: string; narrow?: boolean }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="ag ag-focus" role="dialog" aria-modal="true" aria-label={label} onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`ag-focus__panel ${narrow ? "max-w-3xl" : "max-w-6xl"}`}>{children}</div>
    </div>
  );
}

// --- nothing yet ------------------------------------------------------------------------------

function Empty({ onNew }: { onNew: () => void }) {
  return (
    <div className="flex flex-col items-center justify-center gap-5 py-20 text-center">
      <svg className="ag-empty-orbit" width="150" height="150" viewBox="0 0 120 120" aria-hidden data-tone="working">
        <defs>
          <radialGradient id="ag-core" cx="50%" cy="45%" r="50%">
            <stop offset="0%" stopColor="var(--ag-work)" stopOpacity="0.55" />
            <stop offset="100%" stopColor="var(--ag-work)" stopOpacity="0" />
          </radialGradient>
        </defs>
        <circle cx="60" cy="60" r="50" fill="none" stroke="var(--color-line)" strokeDasharray="2 6" />
        <circle cx="60" cy="60" r="34" fill="none" stroke="var(--color-line)" />
        <circle cx="60" cy="60" r="24" fill="url(#ag-core)" />
        <g className="ag-orbit" data-moving="true" data-tone="working">
          <g className="ag-orbit__comet" style={{ transformOrigin: "60px 60px", transformBox: "view-box" }}>
            <circle cx="60" cy="10" r="3.5" />
          </g>
        </g>
      </svg>
      <div>
        <h2 className="deck-display text-[22px] font-semibold text-ink">Agents that don&apos;t clock out</h2>
        <p className="mx-auto mt-2 max-w-[48ch] text-[13px] leading-relaxed text-ink-muted">
          Give one a goal and a scorecard. It keeps working around the clock — on your website for free, or on your VPS for code and MT4 — asks before anything risky, and raises the bar once it beats it.
        </p>
      </div>
      <button type="button" className="ag-btn ag-btn--go h-10 px-5 text-[13px]" onClick={onNew}>
        <Icon.Plus width={13} height={13} aria-hidden /> Create your first agent
      </button>
    </div>
  );
}
