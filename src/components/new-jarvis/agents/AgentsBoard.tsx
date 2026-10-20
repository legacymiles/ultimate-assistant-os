"use client";

// The 24/7 Agents tab: mission control. A dense list of agents on the left
// (needs-you first, then interrupted, then working), the opened one on the
// right. The header is the worker's pulse — when the VPS is not calling in,
// the setup card takes over, because nothing here moves without it.

import { useEffect, useState } from "react";
import { Icon } from "../../icons";
import { PHASE_LABEL, fmtValue, phaseOf, scorePct, type Agent } from "@/lib/new-jarvis/agents";
import type { UseAgents } from "@/lib/new-jarvis/useAgents";
import { AgentCreate } from "./AgentCreate";
import { AgentDetail } from "./AgentDetail";
import { Orbit, ago, clock, toneOf } from "./Orbit";
import { WorkerSetup } from "./WorkerSetup";
import "./agents.css";

export function AgentsBoard({ api }: { api: UseAgents }) {
  const { agents, counts, doc, now, online, ready } = api;
  const [openId, setOpenId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [mobileDetail, setMobileDetail] = useState(false);

  // Something always open on a wide screen: what needs you, else the top row.
  useEffect(() => {
    if (!openId && agents.length && !creating) setOpenId(agents[0].id);
    if (openId && !agents.some((a) => a.id === openId)) setOpenId(agents[0]?.id ?? null);
  }, [agents, openId, creating]);

  const open = agents.find((a) => a.id === openId) ?? null;
  const showRight = creating || Boolean(open);

  return (
    <div className="ag flex h-full min-h-0 flex-col">
      {/* --- the pulse --------------------------------------------------------- */}
      <div className="ag-head flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2 px-3 py-2.5" data-online={online}>
        <span className="inline-flex items-center gap-2" data-tone={online ? "working" : "idle"}>
          <span className="ag-lamp" data-pulse={online} aria-hidden />
          <span className="text-[11.5px] font-semibold text-ink">{online ? doc.worker?.name ?? "Worker" : "Worker offline"}</span>
          <span className="font-mono text-[10px] text-ink-faint">
            {doc.worker ? `${online ? "online" : "last seen"} ${ago(doc.worker.at, now)}${doc.worker.os ? ` · ${doc.worker.os}` : ""}` : "not set up yet"}
          </span>
        </span>
        <span className="ag-stat" data-tone="working">
          <b>{counts.working}</b>
          <span>working</span>
        </span>
        <span className="ag-stat" data-tone={counts.needYou ? "need" : "idle"}>
          <b>{counts.needYou}</b>
          <span>need you</span>
        </span>
        {counts.interrupted > 0 && (
          <span className="ag-stat" data-tone="bad">
            <b>{counts.interrupted}</b>
            <span>interrupted</span>
          </span>
        )}
        <span className="ag-stat" data-tone="met">
          <b>{counts.met}</b>
          <span>past the bar</span>
        </span>
        <button
          type="button"
          className="ag-btn ag-btn--go ml-auto"
          onClick={() => {
            setCreating(true);
            setMobileDetail(true);
          }}
        >
          <Icon.Plus width={12} height={12} aria-hidden /> New agent
        </button>
      </div>

      {ready && !online && <WorkerSetup api={api} />}

      {!ready ? (
        <p className="p-6 text-center text-[11.5px] text-ink-faint">Reading your agents…</p>
      ) : agents.length === 0 && !creating ? (
        <Empty
          onNew={() => {
            setCreating(true);
            setMobileDetail(true);
          }}
        />
      ) : (
        <div className="flex min-h-0 flex-1">
          {/* --- the list --------------------------------------------------- */}
          <ul className={`${mobileDetail && showRight ? "hidden" : "block"} min-h-0 w-full shrink-0 overflow-y-auto border-r border-line md:block md:w-[340px]`}>
            {agents.map((a) => (
              <li key={a.id}>
                <Row
                  agent={a}
                  now={now}
                  current={!creating && a.id === openId}
                  onOpen={() => {
                    setCreating(false);
                    setOpenId(a.id);
                    setMobileDetail(true);
                  }}
                />
              </li>
            ))}
          </ul>

          {/* --- the opened one ------------------------------------------------ */}
          <div className={`${mobileDetail && showRight ? "flex" : "hidden"} min-h-0 min-w-0 flex-1 flex-col md:flex`}>
            {creating ? (
              <AgentCreate
                api={api}
                onCancel={() => {
                  setCreating(false);
                  setMobileDetail(false);
                }}
                onDone={(id) => {
                  setCreating(false);
                  setOpenId(id);
                }}
              />
            ) : open ? (
              <AgentDetail agent={open} api={api} onClose={() => setMobileDetail(false)} />
            ) : null}
          </div>
        </div>
      )}
      {api.error && ready && <p className="shrink-0 border-t border-line px-3 py-1.5 text-[11px] text-[var(--ag-bad)]">{api.error}</p>}
    </div>
  );
}

function Row({ agent, now, current, onOpen }: { agent: Agent; now: string; current: boolean; onOpen: () => void }) {
  const phase = phaseOf(agent, now);
  const tone = toneOf(phase);
  const pending = agent.approvals.filter((p) => p.status === "pending").length;
  const lead = agent.scorecard[0];
  const last = agent.live?.lines[agent.live.lines.length - 1];
  return (
    <button type="button" className="ag-row" data-tone={tone} aria-current={current} onClick={onOpen}>
      <Orbit agent={agent} now={now} size={40} />
      <span className="min-w-0">
        <span className="flex items-center gap-1.5">
          <span className="truncate text-[12.5px] font-semibold text-ink">{agent.name}</span>
          {agent.level > 0 && <span className="ag-level">L{agent.level}</span>}
        </span>
        <span className="mt-0.5 block truncate text-[11px] text-ink-muted">
          {phase === "working" && last
            ? last
            : pending
              ? `${pending} approval card${pending === 1 ? "" : "s"} waiting`
              : agent.status === "interrupted"
                ? agent.interrupted?.reason
                : agent.best?.text ?? agent.goal}
        </span>
        {lead && (
          <span className="mt-0.5 block truncate font-mono text-[9.5px] text-ink-faint" data-num>
            {lead.label}: {fmtValue(lead, lead.value)} · {scorePct(agent)}% · step {agent.steps}
          </span>
        )}
      </span>
      <span className="flex flex-col items-end gap-1">
        <span className="ag-chip" data-tone={tone}>
          {PHASE_LABEL[phase]}
        </span>
        {phase === "working" && agent.inFlight && (
          <span className="font-mono text-[9.5px] text-ink-faint" data-num>
            {clock(agent.inFlight.startedAt, now)}
          </span>
        )}
      </span>
    </button>
  );
}

function Empty({ onNew }: { onNew: () => void }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-4 px-6 py-12 text-center">
      <svg className="ag-empty-orbit" width="120" height="120" viewBox="0 0 120 120" aria-hidden data-tone="working">
        <defs>
          <radialGradient id="ag-core" cx="50%" cy="45%" r="50%">
            <stop offset="0%" stopColor="var(--ag-work)" stopOpacity="0.5" />
            <stop offset="100%" stopColor="var(--ag-work)" stopOpacity="0" />
          </radialGradient>
        </defs>
        <circle cx="60" cy="60" r="44" fill="none" stroke="var(--color-line)" strokeDasharray="2 5" />
        <circle cx="60" cy="60" r="30" fill="none" stroke="var(--color-line)" />
        <circle cx="60" cy="60" r="22" fill="url(#ag-core)" />
        <g className="ag-orbit" data-moving="true" data-tone="working">
          <g className="ag-orbit__comet" style={{ transformOrigin: "60px 60px", transformBox: "view-box" }}>
            <circle cx="60" cy="16" r="3.5" />
          </g>
        </g>
      </svg>
      <div>
        <h2 className="deck-display text-[20px] font-semibold text-ink">Agents that don&apos;t clock out</h2>
        <p className="mx-auto mt-1.5 max-w-[46ch] text-[12.5px] leading-relaxed text-ink-muted">
          Give one a goal and a scorecard. It works on your VPS step after step — measuring itself against the bar, asking before anything risky, and
          raising the bar once it beats it.
        </p>
      </div>
      <button type="button" className="ag-btn ag-btn--go" onClick={onNew}>
        <Icon.Plus width={12} height={12} aria-hidden /> Create your first agent
      </button>
    </div>
  );
}
