"use client";

// ---------------------------------------------------------------------------
// Connecting a bank, and what that does and does not permit.
//
// Two consents, deliberately separate, because conflating them is how a
// finance app ends up closing bills nobody told it to close:
//
//   1. CONNECT — "you may read my transactions." Asked here, before Plaid's
//      iframe opens, in plain words, naming what is read and what is not.
//   2. AUTO-CLOSE — "you may mark THIS bill paid when you see a matching
//      charge." Asked per bill, on the bill, and off by default.
//
// Claude's own Personal Finance feature and ChatGPT's both run on Plaid, and
// neither exposes a developer API for a user's linked accounts, so this is the
// same plumbing reached directly. The thing it buys over either of those: a
// server-side cron can read it, which is what lets a bill mark itself paid and
// land on a calendar. A read-only chat cannot do that.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useState } from "react";
import { Icon } from "../icons";
import { connectBank } from "@/lib/bills/plaidLink";

const btn =
  "inline-flex items-center gap-1.5 rounded-lg border border-line px-2.5 py-1.5 text-xs font-medium text-ink-muted transition hover:bg-panel-2 hover:text-ink disabled:opacity-50";

interface Connection {
  id: string;
  provider: string;
  institutionName: string;
  status: string;
  statusDetail: string;
  lastSyncedAt: string | null;
}

interface LinkState {
  available: boolean;
  reason: string;
  plaid: { ok: boolean; reason?: string; env?: string };
  connections: Connection[];
}

interface SyncReport {
  transactions: number;
  findings: number;
  autoPaid: { marked: number; awaitingConsent: string[]; reason?: string };
}

/** The sentence under each connection, saying what state it is really in. */
function statusLine(c: Connection): string {
  if (c.status === "needs_reauth") return "Needs signing in again — the bank ended the session.";
  if (c.status === "error") return c.statusDetail || "Last sync failed.";
  if (c.status === "revoked") return "Disconnected.";
  if (!c.lastSyncedAt) return "Connected, not synced yet.";
  const when = new Date(c.lastSyncedAt);
  return `Last read ${when.toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}.`;
}

export function BillsConnect({ onPaidChanged }: { onPaidChanged: () => void }) {
  const [state, setState] = useState<LinkState | null>(null);
  const [busy, setBusy] = useState("");
  const [said, setSaid] = useState("");
  const [asking, setAsking] = useState(false);
  const [report, setReport] = useState<SyncReport | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/finance/link");
      setState((await res.json()) as LinkState);
    } catch {
      setState({
        available: false,
        reason: "Couldn't reach the server.",
        plaid: { ok: false },
        connections: [],
      });
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const connect = async () => {
    setAsking(false);
    setBusy("connect");
    setSaid("");
    try {
      const r = await connectBank();
      setSaid(r.message);
      if (r.ok) await load();
    } catch (e) {
      setSaid(e instanceof Error ? e.message : "The bank connection failed.");
    } finally {
      setBusy("");
    }
  };

  const sync = async () => {
    setBusy("sync");
    setSaid("");
    setReport(null);
    try {
      const res = await fetch("/api/finance/sync", { method: "POST" });
      const j = (await res.json()) as { ok?: boolean; reason?: string } & SyncReport;
      if (!j.ok) {
        setSaid(j.reason ?? "The sync failed.");
        return;
      }
      setReport({ transactions: j.transactions, findings: j.findings, autoPaid: j.autoPaid });
      // Payments may have been written, so the ledger the tab is showing is
      // now stale.
      onPaidChanged();
      await load();
    } catch {
      setSaid("Couldn't reach the server.");
    } finally {
      setBusy("");
    }
  };

  if (!state) {
    return <p className="text-[11px] text-ink-faint">Checking what&apos;s connected…</p>;
  }

  const live = state.connections.filter((c) => c.status !== "revoked");

  return (
    <div className="rounded-xl border border-line bg-panel p-3">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <h3 className="text-xs font-semibold text-ink">Your bank</h3>
        <span className="text-[11px] text-ink-faint">
          {live.length
            ? `${live.length} connected — Jarvis can see charges and match them to bills`
            : "Not connected. Bills still work; nothing can confirm itself paid."}
        </span>
        <span className="ml-auto flex gap-2">
          <button
            className={btn}
            onClick={() => setAsking(true)}
            disabled={!state.plaid.ok || busy !== "" || !state.available}
            title={
              state.plaid.ok
                ? "Connect a bank through Plaid, read-only"
                : state.plaid.reason || "Plaid is not configured on this deployment."
            }
          >
            <Icon.Link width={13} height={13} /> {live.length ? "Connect another" : "Connect a bank"}
          </button>
          {live.length > 0 && (
            <button className={btn} onClick={() => void sync()} disabled={busy !== ""}>
              <Icon.Refresh width={13} height={13} /> {busy === "sync" ? "Reading…" : "Check for payments"}
            </button>
          )}
        </span>
      </div>

      {/* Why it cannot connect, said plainly rather than as a dead button. */}
      {!state.available && <p className="mb-2 text-[11px] text-amber-300/90">{state.reason}</p>}
      {state.available && !state.plaid.ok && (
        <p className="mb-2 text-[11px] text-ink-muted">
          {state.plaid.reason || "Plaid is not set up on this deployment yet."}
        </p>
      )}
      {state.available && state.plaid.ok && state.plaid.env === "sandbox" && (
        <p className="mb-2 text-[11px] text-ink-faint">
          Running against Plaid&apos;s <b className="text-ink-muted">sandbox</b>, so this connects to
          their test bank with test data. Everything else is real — switching to live banks is one
          environment variable once Plaid approves production access.
        </p>
      )}

      {live.length > 0 && (
        <ul className="mb-2 space-y-1.5">
          {live.map((c) => (
            <li key={c.id} className="flex items-start gap-2 text-xs">
              <span
                className={`mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full ${
                  c.status === "active" ? "bg-emerald-400" : "bg-amber-400"
                }`}
              />
              <span className="min-w-0 flex-1">
                <span className="block text-ink">{c.institutionName || "A bank"}</span>
                <span className="block text-[10px] text-ink-faint">{statusLine(c)}</span>
              </span>
              {c.status === "needs_reauth" && (
                <button className={btn} onClick={() => setAsking(true)} disabled={busy !== ""}>
                  Sign in again
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      {said && <p className="text-[11px] text-ink-muted">{said}</p>}

      {report && (
        <div className="mt-2 rounded-lg border border-line-soft bg-panel-2 p-2 text-[11px] text-ink-muted">
          <p>
            Read {report.transactions} transaction{report.transactions === 1 ? "" : "s"}.{" "}
            {report.autoPaid.marked > 0
              ? `${report.autoPaid.marked} bill${report.autoPaid.marked === 1 ? "" : "s"} marked paid from a matching charge.`
              : "Nothing matched a bill closely enough to mark it paid."}
          </p>
          {report.autoPaid.awaitingConsent.length > 0 && (
            <p className="mt-1 text-amber-300/90">
              A charge matched {report.autoPaid.awaitingConsent.join(", ")}, but{" "}
              {report.autoPaid.awaitingConsent.length === 1 ? "it has" : "they have"} not been
              allowed to close {report.autoPaid.awaitingConsent.length === 1 ? "itself" : "themselves"} yet
              — turn that on, on the bill.
            </p>
          )}
          {report.autoPaid.reason && (
            <p className="mt-1 text-amber-300/90">Bills were not updated: {report.autoPaid.reason}</p>
          )}
        </div>
      )}

      {/*
        The ask. Shown BEFORE Plaid's iframe, because once that opens the owner
        is typing a bank password and "what did I just agree to" is too late.
      */}
      {asking && (
        <div className="mt-2 rounded-lg border border-line bg-panel-2 p-3">
          <p className="text-xs font-semibold text-ink">May Jarvis read this bank account?</p>
          <ul className="mt-1.5 space-y-1 text-[11px] text-ink-muted">
            <li>· You sign in on your bank&apos;s own screen, inside Plaid. Jarvis never sees your password.</li>
            <li>· It can read your balances and your transactions. That is all it can do — it cannot move money, pay anything, or change your account.</li>
            <li>· It uses them for one job: matching a charge to a bill so the bill can show as paid.</li>
            <li>· No bill closes itself until you say so, bill by bill.</li>
            <li>· You can disconnect it here at any time.</li>
          </ul>
          <div className="mt-2.5 flex gap-2">
            <button
              className={`${btn} border-ink-faint text-ink`}
              onClick={() => void connect()}
              disabled={busy !== ""}
            >
              {busy === "connect" ? "Opening your bank…" : "Yes, connect it"}
            </button>
            <button className={btn} onClick={() => setAsking(false)}>
              Not now
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
