"use client";

// ---------------------------------------------------------------------------
// Pasting a SimpleFIN setup token — the one place that markup lives.
//
// It is needed in TWO screens, and that is the whole reason this file exists:
//
//   · Bills › Your bank, where someone is already looking at a bill and wants
//     the bank that confirms it.
//   · Profile › Connections, next to every other key, because that is where
//     the owner looks when they are handed a credential and want to put it
//     somewhere. "Where do I paste this" should have one answer per thing, and
//     Connections is the answer for keys.
//
// Copying the consent copy into both would mean two prices, two descriptions
// of what is read, and eventually two that disagree — and the one that is
// wrong is the one somebody acts on. So the panel is written once here and
// mounted twice.
//
// The token itself never passes through an AI, a log line or a URL: it goes
// from this box to /api/finance/link, which claims it at SimpleFIN and stores
// only the resulting access URL, encrypted. The box is cleared on success and
// kept on failure, because the token is single-use — a spent one needs
// replacing, not re-pasting, and the message says so.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useState } from "react";
import { Icon } from "../icons";

export const SIMPLEFIN_BRIDGE_URL = "https://beta-bridge.simplefin.org/";

const btn =
  "inline-flex items-center gap-1.5 rounded-lg border border-line px-2.5 py-1.5 text-xs font-medium text-ink-muted transition hover:bg-panel-2 hover:text-ink disabled:opacity-50";

/**
 * The consent, the price, the four steps and the box.
 *
 * Presentational on purpose: Bills already holds the link state and the busy
 * flag for its own buttons, so it keeps owning them and passes them in. The
 * one thing this must never become is a second place that decides whether a
 * connection is allowed.
 */
export function SimpleFinPanel({
  token,
  setToken,
  busy,
  onConnect,
  onCancel,
}: {
  token: string;
  setToken: (v: string) => void;
  /** True while this panel's own claim is in flight. */
  busy: boolean;
  onConnect: () => void;
  onCancel: () => void;
}) {
  return (
    <div className="rounded-xl border border-line bg-panel-2 p-3.5">
      <p className="text-sm font-semibold text-ink">Connect your bank through SimpleFIN</p>
      <ul className="mt-2 space-y-1 text-[11px] text-ink-muted">
        <li>· You sign in on your bank&apos;s own screen, at SimpleFIN. Jarvis never sees your password.</li>
        <li>· It can read your balances and your transactions. That is all — it cannot move money, pay anything, or change your account.</li>
        <li>· It is used for one job: matching a charge to a bill so the bill can show as paid.</li>
        <li>· No bill closes itself until you say so, bill by bill.</li>
        <li>· You can disconnect it in Bills › Your bank at any time, and that deletes what was read.</li>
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
            href={SIMPLEFIN_BRIDGE_URL}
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
        value={token}
        onChange={(e) => setToken(e.target.value)}
        spellCheck={false}
        autoComplete="off"
      />

      <div className="mt-2.5 flex gap-2">
        <button
          className={`${btn} border-ink-faint text-ink`}
          onClick={onConnect}
          disabled={busy || token.trim() === ""}
        >
          {busy ? "Connecting…" : "Connect it"}
        </button>
        <button className={btn} onClick={onCancel}>
          Not now
        </button>
      </div>
    </div>
  );
}

interface LinkPeek {
  available: boolean;
  reason: string;
  providers?: { id: string; label: string; ok: boolean; reason: string }[];
  connections?: { provider: string; status: string; institutionName: string }[];
}

/**
 * The whole row, for Connections — it reads its own state, because Connections
 * knows about env keys and this credential is not one. SimpleFIN's token is
 * claimed at their server and stored per account, so there is nothing to put
 * in .env.local and nothing for the keys endpoint to report.
 */
export function SimpleFinConnect({ onConnected }: { onConnected?: () => void }) {
  const [peek, setPeek] = useState<LinkPeek | null>(null);
  const [asking, setAsking] = useState(false);
  const [token, setToken] = useState("");
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState("");

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/finance/link");
      setPeek((await res.json()) as LinkPeek);
    } catch {
      setPeek({ available: false, reason: "Couldn't reach the server." });
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const connect = async () => {
    const value = token.trim();
    if (!value) {
      setSaid("Paste the setup token from SimpleFIN first.");
      return;
    }
    setBusy(true);
    setSaid("");
    try {
      const res = await fetch("/api/finance/link", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "simplefin", setupToken: value }),
      });
      const j = (await res.json()) as { ok?: boolean; reason?: string };
      if (!j.ok) {
        setSaid(j.reason ?? "SimpleFIN would not accept that token.");
        return;
      }
      setToken("");
      setAsking(false);
      setSaid("Connected. Open Bills and press “Check for payments” to read it for the first time.");
      await load();
      onConnected?.();
    } catch {
      setSaid("Couldn't reach the server.");
    } finally {
      setBusy(false);
    }
  };

  const provider = peek?.providers?.find((p) => p.id === "simplefin");
  const linked = (peek?.connections ?? []).filter((c) => c.provider === "simplefin" && c.status !== "revoked");
  const ready = Boolean(peek?.available && provider?.ok);
  // Why it cannot be used, in the order the owner would hit it.
  const blocked = !peek ? "" : !peek.available ? peek.reason : provider?.ok ? "" : provider?.reason || "SimpleFIN is not configured on this deployment.";

  return (
    <li className="p-3" id="conn-simplefin">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[12px] font-semibold text-ink">Your bank — SimpleFIN</span>
        <span className="text-[11px] text-ink-faint">
          {linked.length
            ? `${linked.length} connected: ${linked.map((c) => c.institutionName).filter(Boolean).join(", ") || "bank linked"}`
            : "Paste a setup token to let Bills see real charges."}
        </span>
        <button
          type="button"
          className={`${btn} ml-auto ${ready ? "border-ink-faint text-ink" : ""}`}
          onClick={() => setAsking((v) => !v)}
          disabled={!ready}
          title={ready ? "Paste a SimpleFIN setup token" : blocked}
        >
          <Icon.Link width={13} height={13} />
          {asking ? "Close" : linked.length ? "Add another bank" : "Paste a setup token"}
        </button>
      </div>

      {!peek && <p className="mt-1 text-[11px] text-ink-faint">Checking…</p>}
      {blocked && <p className="mt-1 text-[11px] text-amber-300/90">{blocked}</p>}
      {said && <p className="mt-1 text-[11px] text-ink-muted">{said}</p>}

      {asking && (
        <div className="mt-2">
          <SimpleFinPanel
            token={token}
            setToken={setToken}
            busy={busy}
            onConnect={() => void connect()}
            onCancel={() => {
              setAsking(false);
              setToken("");
            }}
          />
        </div>
      )}
    </li>
  );
}
