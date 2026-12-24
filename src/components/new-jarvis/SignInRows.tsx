"use client";

// ---------------------------------------------------------------------------
// Profile › Connections › "Signed in elsewhere" — the standing view of the two
// sessions Jarvis borrows from other websites.
//
// Every other row on that page is a KEY: paste it once and it is done. These
// two are sessions on somebody else's website, and they lapse. That is a
// different kind of thing and it gets its own heading, because putting it in
// the key list would make "paste the key here" a lie about both of them.
//
// Why it exists at all: a sign-in that can only be found by failing a job is a
// sign-in nobody can check. The owner asked for this not to be a surprise, so
// here it is in plain sight, with the state, what it costs while it is out, and
// the button that opens the real login screen — before anything breaks rather
// than after.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useState } from "react";

import { Icon } from "../icons";
import { CONNECTIONS, CONNECTION_IDS, type ConnectionId, type SignInState, badgeFor } from "@/lib/signin/connections";
import { askSignIn } from "@/lib/signin/raise";
import { probeConnection } from "@/lib/signin/client";

const TONE: Record<string, string> = {
  ok: "text-emerald-300 border-emerald-400/35 bg-emerald-400/10",
  warn: "text-amber-300 border-amber-400/35 bg-amber-400/10",
  wait: "text-cyan-300 border-cyan-400/35 bg-cyan-400/10",
  off: "text-ink-faint border-line bg-transparent",
};

export function SignInRows() {
  const [states, setStates] = useState<Record<ConnectionId, { state: SignInState; why: string }>>({
    claude: { state: "unknown", why: "" },
    gflow: { state: "unknown", why: "" },
  });
  const [checking, setChecking] = useState(false);

  const check = useCallback(async () => {
    setChecking(true);
    const [claude, gflow] = await Promise.all([probeConnection("claude"), probeConnection("gflow")]);
    setStates({ claude: { state: claude.state, why: claude.why }, gflow: { state: gflow.state, why: gflow.why } });
    setChecking(false);
  }, []);

  useEffect(() => {
    void check();
  }, [check]);

  return (
    <section aria-label="Signed in elsewhere">
      <div className="mb-1.5 flex items-center gap-2">
        <h3 className="font-mono text-[10px] uppercase tracking-[0.14em] text-ink-faint">Signed in elsewhere</h3>
        <button type="button" className="deck-btn" onClick={() => void check()} disabled={checking}>
          <Icon.Refresh width={11} height={11} className="mr-1 inline" aria-hidden />
          {checking ? "Checking…" : "Check now"}
        </button>
      </div>
      <ul className="divide-y divide-line-soft rounded-lg border border-line bg-[color-mix(in_oklab,var(--color-panel)_70%,transparent)]">
        {CONNECTION_IDS.map((id) => {
          const c = CONNECTIONS[id];
          const s = states[id];
          const badge = badgeFor(s.state);
          return (
            <li key={id} className="flex flex-wrap items-center gap-2 p-3">
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13px] font-semibold text-ink">{c.title}</p>
                <p className="mt-0.5 text-[11px] text-ink-muted">
                  {c.site} · {c.stakes}
                </p>
                {s.state === "out" && (
                  <p className="mt-1 max-w-[60ch] text-[11px] text-amber-200/85">{s.why || c.fallback}</p>
                )}
              </div>
              <span className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${TONE[badge.tone]}`}>
                {badge.label}
              </span>
              {s.state !== "in" && (
                <button
                  type="button"
                  className="deck-btn deck-btn--go shrink-0"
                  onClick={() => askSignIn(id, s.why)}
                >
                  {c.action}
                </button>
              )}
            </li>
          );
        })}
      </ul>
      <p className="mt-1.5 max-w-[70ch] text-[11px] text-ink-faint">
        These are sessions on other people&apos;s websites, so they run out eventually. Jarvis checks them by itself and
        asks you with the real login screen when one does — and whatever you were doing carries on meanwhile.
      </p>
    </section>
  );
}
