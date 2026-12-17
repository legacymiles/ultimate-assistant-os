"use client";

import { useEffect, useState } from "react";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { gaDisplay, gaHeavy, gaMono } from "@/lib/fonts";

// Sign in to keep Faith, unlocks and friends on every device. Playing never
// needs it: "Play as a guest" goes straight back to the game.
export default function LoginPage() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [next, setNext] = useState("/");

  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const n = q.get("next") ?? "/";
    setNext(n.startsWith("/") && !n.startsWith("//") ? n : "/");
    if (q.get("error")) setError("That sign-in didn't finish. Try again.");
  }, []);

  async function google() {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) {
      setError("Sign-in isn't set up on this copy of the game yet. You can still play as a guest.");
      return;
    }
    setBusy(true);
    setError("");
    const { error: e } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}` },
    });
    if (e) {
      setBusy(false);
      setError(e.message);
    }
  }

  return (
    <main
      className={`${gaDisplay.variable} ${gaHeavy.variable} ${gaMono.variable}`}
      style={{
        minHeight: "100vh",
        display: "grid",
        placeItems: "center",
        padding: 24,
        background:
          "radial-gradient(1200px 600px at 50% -10%, rgba(255,210,94,0.18), transparent 60%), radial-gradient(900px 500px at 50% 110%, rgba(220,40,40,0.16), transparent 60%), #05060a",
        fontFamily: "var(--font-ga-display), system-ui, sans-serif",
      }}
    >
      <div
        style={{
          width: "min(460px, 100%)",
          padding: "40px 32px",
          borderRadius: 24,
          border: "1px solid rgba(255,255,255,0.12)",
          background: "rgba(14,16,24,0.6)",
          backdropFilter: "blur(18px)",
          textAlign: "center",
        }}
      >
        <p style={{ margin: 0, letterSpacing: "0.3em", fontSize: 13, color: "#ffd25e" }}>SON OF THE HIGHEST</p>
        <h1 style={{ margin: "10px 0 8px", fontFamily: "var(--font-ga-heavy), sans-serif", fontSize: 44, lineHeight: 1 }}>
          GOD&apos;S ARMY
        </h1>
        <p style={{ margin: "0 0 28px", fontSize: 17, opacity: 0.8 }}>
          Sign in to keep your Faith, unlocks and squad on every device.
        </p>
        <button
          onClick={google}
          disabled={busy}
          style={{
            width: "100%",
            padding: "18px 20px",
            fontSize: 18,
            fontWeight: 700,
            borderRadius: 14,
            border: 0,
            cursor: busy ? "wait" : "pointer",
            background: "#ffd25e",
            color: "#120d02",
          }}
        >
          {busy ? "Opening Google…" : "Continue with Google"}
        </button>
        <a
          href={next}
          style={{ display: "block", marginTop: 16, padding: "14px 0", fontSize: 16, color: "#f3efe6", opacity: 0.85 }}
        >
          Play as a guest
        </a>
        {error ? (
          <p role="alert" style={{ marginTop: 16, color: "#ff8a7a", fontSize: 15 }}>
            {error}
          </p>
        ) : null}
      </div>
    </main>
  );
}
