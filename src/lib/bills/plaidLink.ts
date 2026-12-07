"use client";

// ---------------------------------------------------------------------------
// Opening Plaid Link, without a dependency.
//
// Plaid ships `react-plaid-link`, and it is a wrapper around one global script
// that exposes one function. Loading the script directly instead means: no new
// package in a repo that already builds slowly, no version of a wrapper to
// keep in step with Plaid's own, and — the real reason — the script is loaded
// only when the owner actually clicks "connect a bank", rather than shipped to
// everyone who opens the calendar.
//
// What never happens here: a bank credential. Plaid's own iframe takes the
// sign-in; this file only ever sees the short-lived public token Plaid hands
// back, which is immediately traded server-side for an access token that is
// encrypted at rest and never returned to a browser again.
// ---------------------------------------------------------------------------

const SCRIPT_SRC = "https://cdn.plaid.com/link/v2/stable/link-initialize.js";
const SCRIPT_ID = "plaid-link-script";

interface PlaidHandler {
  open: () => void;
  exit: (opts?: { force?: boolean }) => void;
  destroy: () => void;
}

interface PlaidMetadata {
  institution?: { name?: string; institution_id?: string } | null;
}

interface PlaidGlobal {
  create: (config: {
    token: string;
    onSuccess: (publicToken: string, metadata: PlaidMetadata) => void;
    onExit: (error: { display_message?: string; error_message?: string } | null) => void;
  }) => PlaidHandler;
}

declare global {
  interface Window {
    Plaid?: PlaidGlobal;
  }
}

let loading: Promise<PlaidGlobal> | null = null;

/** Load Plaid's script once per tab. Repeat calls share the one promise. */
export function loadPlaid(): Promise<PlaidGlobal> {
  if (typeof window === "undefined") return Promise.reject(new Error("Not in a browser."));
  if (window.Plaid) return Promise.resolve(window.Plaid);
  if (loading) return loading;

  loading = new Promise<PlaidGlobal>((resolve, reject) => {
    const done = () => {
      if (window.Plaid) resolve(window.Plaid);
      else reject(new Error("Plaid's script loaded but did not start."));
    };
    const existing = document.getElementById(SCRIPT_ID) as HTMLScriptElement | null;
    if (existing) {
      existing.addEventListener("load", done, { once: true });
      existing.addEventListener("error", () => reject(new Error("Could not reach Plaid.")), { once: true });
      return;
    }
    const el = document.createElement("script");
    el.id = SCRIPT_ID;
    el.src = SCRIPT_SRC;
    el.async = true;
    el.addEventListener("load", done, { once: true });
    el.addEventListener("error", () => {
      // A failed load must not poison the next attempt — the owner may simply
      // have been offline.
      loading = null;
      reject(new Error("Could not reach Plaid. Check the connection and try again."));
    });
    document.head.appendChild(el);
  });
  return loading;
}

export interface ConnectResult {
  ok: boolean;
  /** What to tell the owner. Never a token, never an error code. */
  message: string;
  institution?: string;
}

/**
 * The whole connect flow: mint a token, open Plaid's picker, store the result.
 *
 * `onExit` with no error is the owner changing their mind, which is an
 * ordinary outcome and is reported as such rather than as a failure.
 */
export async function connectBank(): Promise<ConnectResult> {
  const tokenRes = await fetch("/api/finance/link", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "token" }),
  });
  const token = (await tokenRes.json()) as { ok?: boolean; linkToken?: string; reason?: string };
  if (!token.ok || !token.linkToken) {
    return { ok: false, message: token.reason ?? "Could not start the bank connection." };
  }
  // Held in its own const: TypeScript drops a property's narrowing inside a
  // callback, and this one is read from inside the promise below.
  const linkToken = token.linkToken;

  const plaid = await loadPlaid();

  return new Promise<ConnectResult>((resolve) => {
    let settled = false;
    const finish = (r: ConnectResult) => {
      if (settled) return;
      settled = true;
      resolve(r);
    };

    const handler = plaid.create({
      token: linkToken,
      onSuccess: (publicToken, metadata) => {
        const institution = metadata?.institution?.name ?? "";
        void fetch("/api/finance/link", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "exchange", publicToken, institutionName: institution }),
        })
          .then((r) => r.json())
          .then((j: { ok?: boolean; reason?: string }) => {
            finish(
              j.ok
                ? {
                    ok: true,
                    institution,
                    message: `${institution || "Your bank"} is connected, read-only. Nothing is marked paid until you say which bills may close themselves.`,
                  }
                : { ok: false, message: j.reason ?? "The bank connected but could not be saved." },
            );
          })
          .catch(() => finish({ ok: false, message: "The bank connected but could not be saved." }))
          .finally(() => handler.destroy());
      },
      onExit: (error) => {
        handler.destroy();
        finish({
          ok: false,
          message: error
            ? error.display_message || error.error_message || "The bank connection did not finish."
            : "Cancelled — nothing was connected.",
        });
      },
    });

    handler.open();
  });
}
