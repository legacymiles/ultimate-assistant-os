"use client";

// ---------------------------------------------------------------------------
// 24/7 Agents in the browser.
//
// The server document is the truth: the VPS worker writes to it every few
// seconds while a step runs. So the hook re-reads it on a short beat while
// something is working (that is what makes the live view live) and a slow one
// otherwise, and straight away when the page comes back into view.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  EMPTY_AGENTS,
  countAgents,
  nextUp,
  normalizeAgents,
  sortAgents,
  workerOnline,
  type Agent,
  type AgentCounts,
  type AgentEdit,
  type AgentInput,
  type AgentsDoc,
  type OwnerAction,
} from "./agents";

const FAST_MS = 3_000;
const SLOW_MS = 15_000;

export interface UseAgents {
  doc: AgentsDoc;
  agents: Agent[];
  counts: AgentCounts;
  /** The server's clock at the last read, so "resting for 2 min" is right on any device. */
  now: string;
  online: boolean;
  ready: boolean;
  error: string | null;
  create: (agent: AgentInput) => Promise<string | null>;
  edit: (id: string, edit: AgentEdit) => Promise<boolean>;
  control: (id: string, action: OwnerAction | "remove") => Promise<boolean>;
  decide: (id: string, approval: string, yes: boolean, note?: string) => Promise<boolean>;
  say: (id: string, text: string) => Promise<boolean>;
  refresh: () => void;
}

export function useAgents(): UseAgents {
  const [doc, setDoc] = useState<AgentsDoc>(EMPTY_AGENTS);
  const [now, setNow] = useState(() => new Date().toISOString());
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const skew = useRef(0);

  const take = useCallback((data: { doc?: unknown; now?: string }) => {
    if (data.doc) setDoc(normalizeAgents(data.doc));
    if (data.now) {
      skew.current = new Date(data.now).getTime() - Date.now();
      setNow(data.now);
    }
  }, []);

  const pull = useCallback(async () => {
    try {
      const res = await fetch("/api/new-jarvis/agents", { cache: "no-store" });
      const data = (await res.json().catch(() => ({}))) as { doc?: unknown; now?: string; error?: string };
      if (!res.ok) throw new Error(data.error || "Couldn't reach your agents.");
      take(data);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't reach your agents.");
    } finally {
      setReady(true);
    }
  }, [take]);

  const busy = doc.agents.some((a) => a.status === "running" || a.inFlight);

  useEffect(() => {
    void pull();
    const ms = busy ? FAST_MS : SLOW_MS;
    const t = window.setInterval(() => {
      if (document.visibilityState === "visible") void pull();
    }, ms);
    const onVis = () => document.visibilityState === "visible" && void pull();
    document.addEventListener("visibilitychange", onVis);
    return () => {
      window.clearInterval(t);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [pull, busy]);

  // While the page is open, nudge website agents that are due instead of
  // waiting for the 15-minute tick — once a minute at most, one at a time.
  const nudging = useRef(false);
  const lastNudge = useRef(0);
  useEffect(() => {
    if (nudging.current || document.visibilityState !== "visible") return;
    if (Date.now() - lastNudge.current < 60_000) return;
    if (!nextUp(doc, now, "cloud")) return;
    nudging.current = true;
    lastNudge.current = Date.now();
    void fetch("/api/new-jarvis/agents", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "tick" }),
    })
      .then((r) => r.json())
      .then((data: { doc?: unknown; now?: string }) => take(data))
      .catch(() => {})
      .finally(() => {
        nudging.current = false;
      });
  }, [doc, now, take]);

  // A one-second clock for timers ("working 1:42"), kept on the server's time.
  useEffect(() => {
    const t = window.setInterval(() => setNow(new Date(Date.now() + skew.current).toISOString()), 1_000);
    return () => window.clearInterval(t);
  }, []);

  const post = useCallback(
    async (body: Record<string, unknown>): Promise<{ ok: boolean; id?: string }> => {
      try {
        const res = await fetch("/api/new-jarvis/agents", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
        const data = (await res.json().catch(() => ({}))) as { doc?: unknown; now?: string; id?: string; error?: string };
        if (!res.ok) throw new Error(data.error || "Couldn't save that.");
        take(data);
        setError(null);
        return { ok: true, id: data.id };
      } catch (e) {
        setError(e instanceof Error ? e.message : "Couldn't save that.");
        return { ok: false };
      }
    },
    [take],
  );

  const agents = useMemo(() => sortAgents(doc.agents), [doc.agents]);
  const counts = useMemo(() => countAgents(doc), [doc]);

  return {
    doc,
    agents,
    counts,
    now,
    online: workerOnline(doc, now),
    ready,
    error,
    create: async (agent) => (await post({ action: "create", agent })).id ?? null,
    edit: async (id, edit) => (await post({ action: "edit", id, edit })).ok,
    control: async (id, action) => (await post({ action, id })).ok,
    decide: async (id, approval, yes, note) => (await post({ action: "decide", id, approval, yes, note })).ok,
    say: async (id, text) => (await post({ action: "say", id, text })).ok,
    refresh: () => void pull(),
  };
}
