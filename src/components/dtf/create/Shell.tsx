"use client";

// ---------------------------------------------------------------------------
// The frame every new DTF Studio page shares — Create, Explore, My designs —
// in the owner's pick of 29 Dec 2026 (direction 1, "As asked"): the dark top
// dock with the italic DTF wordmark, four tabs (the fourth is the existing
// garment Studio, untouched), and the bag the Studio already keeps. Also the
// toast and the sign-in banner, so every page fails the same plain way.
// ---------------------------------------------------------------------------

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { api, loadBag, type Capabilities } from "@/lib/dtf/client";
import { reportCaught } from "@/lib/site-errors/client";
import "./create.css";

type Tab = "create" | "explore" | "designs";
type Tone = "ok" | "err";
interface Toast {
  id: number;
  text: string;
  tone: Tone;
  action?: { label: string; run: () => void };
}

const ShellCtx = createContext<{
  toast: (text: string, tone?: Tone, action?: Toast["action"]) => void;
  caps: Capabilities | null;
} | null>(null);

export function useShell() {
  const c = useContext(ShellCtx);
  if (!c) throw new Error("useShell outside <Shell>");
  return c;
}

/** How many lines sit in the Studio's bag — read through the Studio's own loader. */
function bagCount(): number {
  return loadBag().length;
}

export function Shell({ tab, children }: { tab: Tab; children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [caps, setCaps] = useState<Capabilities | null>(null);
  const [bag, setBag] = useState(0);

  useEffect(() => {
    setBag(bagCount());
    api
      .capabilities()
      .then(setCaps)
      .catch((err) => reportCaught(err, "dtf-create/capabilities"));
  }, []);

  const toast = useCallback((text: string, tone: Tone = "ok", action?: Toast["action"]) => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t.slice(-2), { id, text, tone, action }]);
    window.setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), action ? 9000 : 5000);
  }, []);

  const signedOut = caps && !caps.signedIn;
  const here = tab === "create" ? "create" : tab === "explore" ? "explore" : "designs";

  return (
    <ShellCtx.Provider value={{ toast, caps }}>
      <div className="dtfc">
        <header className="top">
          <a className="wm" href="/apps/dtf-studio" aria-label="DTF Studio — the garment editor">
            <span className="dtf">DTF</span>
            <span className="st">STUDIO</span>
          </a>
          <nav className="tabs" aria-label="DTF Studio">
            <a className="tab" href="/apps/dtf-studio/create" aria-current={tab === "create" ? "page" : undefined}>
              Create
            </a>
            <a className="tab" href="/apps/dtf-studio/explore" aria-current={tab === "explore" ? "page" : undefined}>
              Explore
            </a>
            <a className="tab" href="/apps/dtf-studio/designs" aria-current={tab === "designs" ? "page" : undefined}>
              My designs
            </a>
            <a className="tab" href="/apps/dtf-studio">
              Studio
            </a>
          </nav>
          <a className="bag" href="/apps/dtf-studio?sheet=bag" aria-label={`Bag, ${bag} item${bag === 1 ? "" : "s"}`}>
            Bag <b>{bag}</b>
          </a>
        </header>
        {signedOut && (
          <div style={{ maxWidth: 1440, margin: "0 auto", padding: "0 24px" }}>
            <div className="banner warn" role="status">
              <p>Sign in to talk to the artist and keep your designs and styles — they're saved to your account, on every device.</p>
              <a className="cbtn go sm" href={`/login?next=/apps/dtf-studio/${here}`}>
                Sign in
              </a>
            </div>
          </div>
        )}
        {children}
        <div aria-live="polite">
          {toasts.map((t) => (
            <div key={t.id} className={`toast ${t.tone === "err" ? "err" : ""}`} role={t.tone === "err" ? "alert" : "status"}>
              <span>{t.text}</span>
              {t.action && (
                <button
                  className="cbtn xs"
                  onClick={() => {
                    t.action!.run();
                    setToasts((x) => x.filter((y) => y.id !== t.id));
                  }}
                >
                  {t.action.label}
                </button>
              )}
            </div>
          ))}
        </div>
      </div>
    </ShellCtx.Provider>
  );
}
