"use client";

// ---------------------------------------------------------------------------
// The 24/7 Agents app — what used to be just "In Queue", now two tabs:
//
//   24/7 Agents   agents handed a goal that keep working on it on the VPS
//   In Queue      the ledger of everything built + the request folders
//
// Both hooks are owned by the Jarvis shell (so the rail, the dock and the
// dashboard widget all count the same things); this only switches between
// the two boards.
// ---------------------------------------------------------------------------

import { useEffect, useState } from "react";
import { Icon } from "../../icons";
import type { UseAgents } from "@/lib/new-jarvis/useAgents";
import type { UseQueue } from "@/lib/new-jarvis/useQueue";
import { QueueBoard } from "../QueueBoard";
import { AgentsBoard } from "./AgentsBoard";
import "./agents.css";

export type AgentsTab = "agents" | "queue";

const KEY = "nj.agents-tab.v1";

function readTab(): AgentsTab {
  try {
    return window.localStorage.getItem(KEY) === "queue" ? "queue" : "agents";
  } catch {
    return "agents";
  }
}

export function AgentsApp({ agents, queue, initial }: { agents: UseAgents; queue: UseQueue; initial?: AgentsTab }) {
  const [tab, setTab] = useState<AgentsTab>(initial ?? "agents");
  useEffect(() => {
    if (!initial) setTab(readTab());
  }, [initial]);
  const choose = (t: AgentsTab) => {
    setTab(t);
    try {
      window.localStorage.setItem(KEY, t);
    } catch {
      /* a remembered tab is a convenience */
    }
  };

  const needYou = agents.counts.needYou + agents.counts.interrupted;

  return (
    <div className="ag flex h-full min-h-0 flex-col">
      <div className="flex shrink-0 items-center gap-3 border-b border-line bg-canvas px-3 py-2">
        <div className="ag-tabs" role="tablist" aria-label="24/7 Agents">
          <button type="button" role="tab" className="ag-tab" aria-selected={tab === "agents"} onClick={() => choose("agents")}>
            <Icon.Bot width={13} height={13} aria-hidden /> 24/7 Agents
            {agents.counts.total > 0 && (
              <em data-tone={needYou ? "need" : "working"} data-num>
                {needYou || agents.counts.working}
              </em>
            )}
          </button>
          <button type="button" role="tab" className="ag-tab" aria-selected={tab === "queue"} onClick={() => choose("queue")}>
            <Icon.ListChecks width={13} height={13} aria-hidden /> In Queue
            {queue.counts.wip > 0 && (
              <em data-tone="need" data-num>
                {queue.counts.wip}
              </em>
            )}
          </button>
        </div>
        <span className="hidden truncate text-[11px] text-ink-faint sm:inline">
          {tab === "agents" ? "Goals that keep getting worked on, around the clock" : "Everything you've built, and what you've asked for next"}
        </span>
      </div>
      <div className="min-h-0 flex-1" role="tabpanel">
        {tab === "agents" ? <AgentsBoard api={agents} /> : <QueueBoard queue={queue} />}
      </div>
    </div>
  );
}
