"use client";

// ---------------------------------------------------------------------------
// The "24/7 Agents" Deck widget (it was "In Queue").
//
// At a glance: is the worker alive, what each agent is doing, and anything
// that needs the owner — an approval card or an interrupted step — lights the
// widget's edge. The In Queue count rides along underneath, because the queue
// is now the app's second tab. Tap anywhere for the whole app in a sheet.
// ---------------------------------------------------------------------------

import { Icon } from "../../icons";
import { PHASE_LABEL, phaseOf } from "@/lib/new-jarvis/agents";
import type { UseAgents } from "@/lib/new-jarvis/useAgents";
import type { UseQueue } from "@/lib/new-jarvis/useQueue";
import { Widget, WidgetSheet } from "../Widgets";
import { AgentsApp } from "./AgentsApp";
import { Orbit, toneOf } from "./Orbit";
import "./agents.css";

const SHOWN = 4;

export function AgentsWidget({ agents, queue, onExpand }: { agents: UseAgents; queue: UseQueue; onExpand: () => void }) {
  const { counts, online, now, ready } = agents;
  const needs = counts.needYou + counts.interrupted;
  const vps = agents.agents.some((a) => a.runner === "vps");
  return (
    <Widget
      title="24/7 Agents"
      icon="Bot"
      count={needs || counts.working}
      live={needs > 0}
      onExpand={onExpand}
      status={
        needs > 0
          ? `${needs} need${needs === 1 ? "s" : ""} you — tap to answer`
          : agents.agents.length > SHOWN
            ? `+${agents.agents.length - SHOWN} more agents`
            : undefined
      }
    >
      <div className="ag">
        <p className="flex items-center gap-1.5 text-[10.5px]" data-tone={vps && !online ? "idle" : "working"}>
          <span className="ag-lamp" data-pulse={!vps || online} aria-hidden />
          <span className="text-ink-muted">
            {vps ? (online ? `VPS ${agents.doc.worker?.name ?? ""} online` : agents.doc.worker ? "VPS offline" : "VPS not set up") : "Website · free models"}
          </span>
          <span className="ml-auto font-mono text-ink-faint" data-num>
            {counts.working} working
          </span>
        </p>

        {!ready ? (
          <p className="py-5 text-center text-[11.5px] text-ink-faint">Reading your agents…</p>
        ) : agents.agents.length === 0 ? (
          <p className="py-5 text-center text-[11.5px] text-ink-faint">No agents yet — tap to give one a goal.</p>
        ) : (
          <ul className="mt-1.5 space-y-0.5">
            {agents.agents.slice(0, SHOWN).map((a) => {
              const phase = phaseOf(a, now);
              return (
                <li key={a.id} className="flex items-center gap-2">
                  <Orbit agent={a} now={now} size={26} />
                  <span className="min-w-0 flex-1 truncate text-[12px] text-ink">{a.name}</span>
                  <span className="ag-chip" data-tone={toneOf(phase)}>
                    {PHASE_LABEL[phase]}
                  </span>
                </li>
              );
            })}
          </ul>
        )}

        <p className="mt-2 flex items-center gap-1.5 border-t border-line-soft pt-1.5 text-[10.5px] text-ink-faint">
          <Icon.ListChecks width={11} height={11} aria-hidden />
          In Queue
          <span className="ml-auto font-mono" data-num>
            {queue.counts.wip} unfinished{queue.requests.total ? ` · ${queue.requests.total} requested` : ""}
          </span>
        </p>
      </div>
    </Widget>
  );
}

export function AgentsExpanded({ agents, queue, go, onClose }: { agents: UseAgents; queue: UseQueue; go: (tab: string) => void; onClose: () => void }) {
  return (
    <WidgetSheet
      title="24/7 Agents"
      kicker={`${agents.counts.working} working · ${agents.counts.needYou} need you · ${queue.counts.wip} in queue`}
      onClose={onClose}
      actions={
        <button
          type="button"
          className="deck-btn inline-flex items-center gap-1"
          onClick={() => {
            onClose();
            go("queue");
          }}
        >
          <Icon.Launch width={11} height={11} aria-hidden /> Open full app
        </button>
      }
    >
      <div className="h-full min-h-[60dvh]">
        <AgentsApp agents={agents} queue={queue} />
      </div>
    </WidgetSheet>
  );
}
