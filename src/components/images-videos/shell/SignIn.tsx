"use client";

import { useState } from "react";
import { signInWithGoogle } from "@/lib/auth/google";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { useKitchen } from "./Kitchen";

export function SignIn({ next, primary = true }: { next: string; primary?: boolean }) {
  const { oops } = useKitchen();
  const [busy, setBusy] = useState(false);
  const go = async () => {
    const sb = getSupabaseBrowserClient();
    if (!sb) return window.location.assign(next); // sample mode has no accounts
    setBusy(true);
    try { await signInWithGoogle(sb, next); } catch (e) { setBusy(false); oops(e, () => void go()); }
  };
  return <button className="btn" data-primary={primary || undefined} disabled={busy} onClick={() => void go()}>{busy ? "Opening Google…" : "Sign in with Google"}</button>;
}
