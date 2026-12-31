"use client";

// Accounts: Google, or an email and password. Every answer is in plain words.

import type { AuthError } from "@supabase/supabase-js";
import { safeNext, signInWithGoogle } from "@/lib/auth/google";
import { BASE, to } from "@/lib/business-phone/brand";
import { reportCaught } from "@/lib/site-errors/client";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

export const emailOk = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.trim());
export const DOWN = "We can’t sign anyone in right now. Nothing is wrong with your account.";

/** Where to go after signing in: always a page of this site. */
export function nextPath(fallback = to("dashboard")): string {
  const next = safeNext(new URLSearchParams(location.search).get("next"));
  return next.startsWith(BASE) ? next : fallback;
}
/** What went wrong and which field it belongs under. "" is the whole form. */
export interface Problem { field: "email" | "password" | ""; words: string }
export type Outcome = "in" | "check-email" | Problem;

function explain(e: AuthError): Problem {
  const code = e.code ?? "";
  if (code === "invalid_credentials") return { field: "password", words: "That email and password do not match. Try again, or reset the password." };
  if (code === "email_not_confirmed") return { field: "email", words: "Open the link we emailed you first, then sign in." };
  if (code === "user_already_exists" || code === "email_exists") return { field: "email", words: "There is already an account with that email. Sign in instead." };
  if (code === "weak_password") return { field: "password", words: "Choose a longer password that is harder to guess." };
  if (code === "same_password") return { field: "password", words: "That is your current password. Choose a new one." };
  if (code === "email_address_invalid") return { field: "email", words: "That email address was not accepted. Check it for a typo." };
  if (/rate_limit/.test(code) || e.status === 429) return { field: "", words: "Too many tries in a row. Wait a minute, then try again." };
  reportCaught(e, "business-phone/sign-in");
  return { field: "", words: DOWN };
}
const down = (e: unknown): Problem => { reportCaught(e, "business-phone/sign-in"); return { field: "", words: DOWN }; };
const client = () => { const sb = getSupabaseBrowserClient(); if (!sb) throw new Error("Accounts are not connected (Supabase keys are missing)."); return sb; };
const back = (next: string) => `${location.origin}/auth/callback?next=${encodeURIComponent(next)}`;

export async function google(next: string): Promise<Problem | null> {
  try { await signInWithGoogle(client(), next); return null; } catch (e) { return down(e); }
}
export async function signIn(email: string, password: string): Promise<Outcome> {
  try { const { error } = await client().auth.signInWithPassword({ email: email.trim(), password }); return error ? explain(error) : "in"; } catch (e) { return down(e); }
}
export async function signUp(email: string, password: string, next: string): Promise<Outcome> {
  try {
    const { data, error } = await client().auth.signUp({ email: email.trim(), password, options: { emailRedirectTo: back(next) } });
    return error ? explain(error) : data.session ? "in" : "check-email";
  } catch (e) { return down(e); }
}
export async function sendReset(email: string): Promise<Problem | null> {
  try { const { error } = await client().auth.resetPasswordForEmail(email.trim(), { redirectTo: back(to("new-password")) }); return error ? explain(error) : null; } catch (e) { return down(e); }
}
export async function newPassword(password: string): Promise<Problem | null> {
  try {
    const { error } = await client().auth.updateUser({ password });
    return !error ? null : error.name === "AuthSessionMissingError" ? { field: "", words: "This link has been used or is too old. Ask for a new one." } : explain(error);
  } catch (e) { return down(e); }
}
