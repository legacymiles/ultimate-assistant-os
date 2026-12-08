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
//
// TWO PROVIDERS, and the reason is practical rather than architectural: the
// Plaid Production request has sat unanswered since October 2025, so Plaid here
// can only reach its sandbox — a test bank. SimpleFIN Bridge needs no
// application, covers the owner's actual banks (PNC, Navy Federal, U.S. Bank),
// and is read-only by construction. It is therefore offered FIRST, and the
// Plaid button says out loud that it is a test bank rather than looking like
// the real one.
//
// SimpleFIN is linked by pasting a one-time setup token rather than by an
// iframe, so the consent ask differs and gets its own wording. It costs $15 a
// year, paid to SimpleFIN, and that is stated before anyone connects: a cost
// discovered afterwards is a cost nobody agreed to.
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

interface ProviderStatus {
  id: string;
  label: string;
  ok: boolean;
  reason: string;
}

interface LinkState {
  available: boolean;
  reason: string;
  plaid: { ok: boolean; reason?: string; env?: string };
  providers?: ProviderStatus[];
  connections: Connection[];
}

const BRIDGE_URL = "https://beta-bridge.simplefin.org/";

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
  const [sfAsking, setSfAsking] = useState(false);
  const [sfToken, setSfToken] = useState("");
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
        providers: [],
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

  /**
   * Hand the pasted setup token to the server.
   *
   * The token is single-use, so a failed claim means the owner needs a fresh
   * one — which the message says, rather than leaving them re-pasting a spent
   * token. The box is only cleared on success.
   */
  const connectSimpleFin = async () => {
    const token = sfToken.trim();
    if (!token) {
      setSaid("Paste the setup token from SimpleFIN first.");
      return;
    }
    setBusy("simplefin");
    setSaid("");
    try {
      const res = await fetch("/api/finance/link", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "simplefin", setupToken: token }),
      });
      const j = (await res.json()) as { ok?: boolean; reason?: string };
      if (!j.ok) {
        setSaid(j.reason ?? "SimpleFIN would not accept that token.");
        return;
      }
      setSfToken("");
      setSfAsking(false);
      setSaid("Connected. Press “Check for payments” to read it for the first time.");
      await load();
    } catch {
      setSaid("Couldn't reach the server.");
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
  const simplefin = state.providers?.find((p) => p.id === "simplefin");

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
          {/* SimpleFIN first: it is the one that reaches the owner's real banks. */}
          <button
            className={`${btn} ${simplefin?.ok ? "border-ink-faint text-ink" : ""}`}
            onClick={() => setSfAsking(true)}
            disabled={!simplefin?.ok || busy !== "" || !state.available}
            title={
              simplefin?.ok
                ? "Connect your real banks through SimpleFIN, read-only"
                : simplefin?.reason || "SimpleFIN is not configured on this deployment."
            }
          >
            <Icon.Link width={13} height={13} />{" "}
            {live.length ? "Connect another bank" : "Connect your bank"}
          </button>
          <button
            className={btn}
            onClick={() => setAsking(true)}
            disabled={!state.plaid.ok || busy !== "" || !state.available}
            title={
              state.plaid.ok
                ? "Connect Plaid's test bank, read-only"
                : state.plaid.reason || "Plaid is not configured on this deployment."
            }
          >
            Plaid test bank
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
      {state.available && simplefin && !simplefin.ok && (
        <p className="mb-2 text-[11px] text-amber-300/90">{simplefin.reason}</p>
      )}
      {state.available && state.plaid.ok && state.plaid.env === "sandbox" && (
        <p className="mb-2 text-[11px] text-ink-faint">
          The Plaid button connects their <b className="text-ink-muted">test bank</b>, with made-up
          data — useful for checking the plumbing, not for your money. Plaid has not approved
          production access for this app, so use{" "}
          <b className="text-ink-muted">Connect your bank</b> for real accounts.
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
        The SimpleFIN ask. Shown BEFORE anyone opens the Bridge, for the same
        reason as Plaid's: and with the PRICE in it, because a subscription
        discovered after linking a bank is one nobody agreed to.
      */}
      {sfAsking && (
        <div className="mt-2 rounded-xl border border-line bg-panel-2 p-3.5">
          <p className="text-sm font-semibold text-ink">Connect your bank through SimpleFIN</p>
          <ul className="mt-2 space-y-1 text-[11px] text-ink-muted">
            <li>· You sign in on your bank&apos;s own screen, at SimpleFIN. Jarvis never sees your password.</li>
            <li>· It can read your balances and your transactions. That is all — it cannot move money, pay anything, or change your account.</li>
            <li>· It is used for one job: matching a charge to a bill so the bill can show as paid.</li>
            <li>· No bill closes itself until you say so, bill by bill.</li>
            <li>· You can disconnect it here at any time.</li>
            <li className="text-amber-300/90">
              · SimpleFIN charges <b>$15 a year</b> for this, paid to them, not to Jarvis. Your banks
              — PNC, Navy Federal and U.S. Bank — are all on their supported list.
            </li>
          </ul>

          <ol className="mt-2.5 space-y-1 text-[11px] text-ink-muted">
            <li>
              <b className="text-ink">1.</b> Open{" "}
              <a
                className="text-ink underline decoration-dotted hover:text-sky-300"
                href={BRIDGE_URL}
                target="_blank"
                rel="noreferrer noopener"
              >
                the SimpleFIN Bridge
              </a>{" "}
              and make an account.
            </li>
            <li><b className="text-ink">2.</b> Add your banks there and sign in to each one.</li>
            <li><b className="text-ink">3.</b> Generate a <b>setup token</b>.</li>
            <li><b className="text-ink">4.</b> Paste it below. It only works once.</li>
          </ol>

          <label className="mt-2.5 block text-[11px] font-medium text-ink-muted" htmlFor="sf-token">
            Setup token
          </label>
          <textarea
            id="sf-token"
            className="mt-1 h-20 w-full resize-y rounded-lg border border-line bg-panel px-2.5 py-2 font-mono text-[11px] text-ink outline-none placeholder:text-ink-faint focus:border-ink-faint"
            placeholder="Paste the whole token — it is a long line of letters and numbers"
            value={sfToken}
            onChange={(e) => setSfToken(e.target.value)}
            spellCheck={false}
            autoComplete="off"
          />

          <div className="mt-2.5 flex gap-2">
            <button
              className={`${btn} border-ink-faint text-ink`}
              onClick={() => void connectSimpleFin()}
              disabled={busy !== "" || sfToken.trim() === ""}
            >
              {busy === "simplefin" ? "Connecting…" : "Connect it"}
            </button>
            <button
              className={btn}
              onClick={() => {
                setSfAsking(false);
                setSfToken("");
              }}
            >
              Not now
            </button>
          </div>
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
