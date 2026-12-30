"use client";

// The shop's sign-in. On legacymileshop.com every "Sign in" link (`/login`) is
// served by this page instead of the hub's, so a customer never sees the hub's
// name or is sent anywhere but back into the shop. Same Google account flow as
// the hub (lib/auth/google.ts), so sign-in, saved designs and orders all work.

import { useEffect, useState } from "react";
import { ArrowLeft, Loader2 } from "lucide-react";
import { cancelOneTap, oneTapAvailable, safeNext, signInWithGoogle, startOneTap } from "@/lib/auth/google";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { reportCaught } from "@/lib/site-errors/client";
import { SHOP_HOME } from "@/lib/shop/site";
import { useDtfBrand } from "./brand";

function GoogleMark() {
  return (
    <svg width={18} height={18} viewBox="0 0 18 18" aria-hidden focusable="false">
      <path fill="#4285F4" d="M17.64 9.2c0-.64-.06-1.25-.16-1.84H9v3.48h4.84a4.14 4.14 0 0 1-1.8 2.72v2.26h2.92c1.7-1.57 2.68-3.88 2.68-6.62Z" />
      <path fill="#34A853" d="M9 18c2.43 0 4.47-.8 5.96-2.18l-2.92-2.26c-.81.54-1.84.86-3.04.86-2.34 0-4.32-1.58-5.03-3.7H.96v2.33A9 9 0 0 0 9 18Z" />
      <path fill="#FBBC05" d="M3.97 10.72a5.41 5.41 0 0 1 0-3.44V4.95H.96a9 9 0 0 0 0 8.1l3.01-2.33Z" />
      <path fill="#EA4335" d="M9 3.58c1.32 0 2.5.46 3.44 1.35l2.58-2.58C13.46.9 11.43 0 9 0A9 9 0 0 0 .96 4.95l3.01 2.33C4.68 5.16 6.66 3.58 9 3.58Z" />
    </svg>
  );
}

/** Where to land after signing in — always somewhere in the shop. */
function nextPath(): string {
  if (typeof window === "undefined") return SHOP_HOME;
  const next = safeNext(new URLSearchParams(window.location.search).get("next"));
  return next === "/" ? SHOP_HOME : next;
}

export default function ShopSignIn() {
  const brand = useDtfBrand();
  const configured = isSupabaseConfigured();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Already signed in: nothing to do here, carry on to the page they wanted.
  useEffect(() => {
    const supabase = configured ? getSupabaseBrowserClient() : null;
    if (!supabase) return;
    supabase.auth
      .getUser()
      .then(({ data }) => {
        if (data.user) window.location.replace(nextPath());
      })
      .catch((e) => reportCaught(e, "dtf-shop/sign-in-check"));
  }, [configured]);

  useEffect(() => {
    if (!configured || !oneTapAvailable()) return;
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;
    void startOneTap(supabase, () => window.location.assign(nextPath()), setError);
    return cancelOneTap;
  }, [configured]);

  const google = async () => {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;
    setBusy(true);
    setError(null);
    try {
      await signInWithGoogle(supabase, nextPath());
    } catch (e) {
      reportCaught(e, "dtf-shop/sign-in");
      setError("Google sign-in didn't start. Check your connection and try again.");
      setBusy(false);
    }
  };

  return (
    <main className="dtf dtf-stage grid min-h-[100dvh] place-items-center px-5 py-10">
      <div className="w-full max-w-[420px]">
        <a href={SHOP_HOME} className="mb-8 flex items-baseline justify-center gap-2 text-white" aria-label={`${brand.name} home`}>
          <span className="serif whitespace-nowrap text-[40px] italic leading-none">{brand.mark}</span>
          <span className="text-[12px] font-bold uppercase tracking-[0.26em] text-[var(--text-2)]">{brand.sub}</span>
        </a>
        <div className="dtf-glass rounded-[22px] p-7">
          <h1 className="text-[24px] font-semibold leading-tight text-white">Sign in to save your designs</h1>
          <p className="mt-2 text-[15px] leading-relaxed text-[var(--text-2)]">
            Keep your designs on every device, talk to the artist, and order your shirts. First time? The same button
            makes your account.
          </p>
          {configured ? (
            <button
              type="button"
              onClick={() => void google()}
              disabled={busy}
              className="mt-6 flex h-[54px] w-full items-center justify-center gap-3 rounded-[14px] bg-white text-[16px] font-semibold text-[#1f1f1f] transition hover:bg-[#eef1f4] active:scale-[0.99] disabled:opacity-60"
            >
              {busy ? <Loader2 className="h-5 w-5 animate-spin text-[#5f6368]" /> : <GoogleMark />}
              {busy ? "Taking you to Google…" : "Continue with Google"}
            </button>
          ) : (
            <p className="mt-6 rounded-[12px] border border-[var(--line)] p-4 text-[14px] text-[var(--text-2)]">
              Sign-in isn&apos;t switched on here yet. You can still design — your work is kept on this device.
            </p>
          )}
          {error && (
            <div role="alert" className="mt-4 rounded-[12px] border border-amber-400/30 bg-amber-400/[0.08] p-3 text-[14px] text-amber-100">
              <p>{error}</p>
              <button type="button" className="mt-2 font-semibold underline underline-offset-4" onClick={() => void google()}>
                Try again
              </button>
            </div>
          )}
        </div>
        <a href={SHOP_HOME} className="dtf-btn ghost mx-auto mt-6 flex w-fit items-center gap-2">
          <ArrowLeft className="h-4 w-4" /> Keep designing without signing in
        </a>
      </div>
    </main>
  );
}
