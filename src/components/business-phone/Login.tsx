"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { cancelOneTap, oneTapAvailable, startOneTap } from "@/lib/auth/google";
import { to } from "@/lib/business-phone/brand";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { api, type ApiError } from "./api";
import { DOWN, emailOk, google, newPassword, nextPath, sendReset, signIn, type Problem } from "./auth";
import type { Me } from "./Dash";
import { burst, calm, CORAL, INK, TEAL } from "./line";
import { Go, Sheet, useSay } from "./ui";
import { useTrace } from "./Voice";
import "./css/login.css";

export const GoogleMark = () => <svg viewBox="0 0 24 24" aria-hidden="true"><path fill="#4285f4" d="M23 12.300c0-.8-.1-1.600-.2-2.300H12v4.400h6.200a5.300 5.300 0 0 1-2.300 3.500v2.900h3.700c2.200-2 3.400-5 3.400-8.500z" /><path fill="#34a853" d="M12 23.500c3.100 0 5.700-1 7.600-2.800l-3.700-2.900c-1 .7-2.300 1.100-3.900 1.100-3 0-5.500-2-6.400-4.700H1.800v3A11.500 11.500 0 0 0 12 23.500z" /><path fill="#fbbc05" d="M5.600 14.200a6.900 6.900 0 0 1 0-4.400v-3H1.800a11.500 11.500 0 0 0 0 10.400z" /><path fill="#ea4335" d="M12 5.100c1.700 0 3.200.6 4.400 1.700L19.700 3.500A11.500 11.500 0 0 0 1.800 6.800l3.800 3C6.500 7.100 9 5.100 12 5.100z" /></svg>;

/** A password box with Show and Hide. */
export function Password({ label = "Password", value, set, error, fresh, onBlur }: { label?: string; value: string; set: (v: string) => void; error?: string; fresh?: boolean; onBlur?: () => void }) {
  const [on, setOn] = useState(false), box = useRef<HTMLInputElement>(null);
  return <><div className="pw"><label className="f">{label}<input ref={box} name="password" type={on ? "text" : "password"} autoComplete={fresh ? "new-password" : "current-password"} value={value} aria-invalid={Boolean(error)} aria-describedby="pwE" onChange={(e) => set(e.target.value)} onBlur={onBlur} /></label>
    <button type="button" aria-pressed={on} aria-label={on ? "Hide password" : "Show password"} onClick={() => { setOn(!on); box.current?.focus(); }}>{on ? "Hide" : "Show"}</button></div><p className="err" id="pwE" role="alert">{error}</p></>;
}

const UNFINISHED = "That email looks unfinished. It needs a name, an @ and a site.";

/** The line speaks what you type: email in ink, password in coral, then teal once you are through. */
function Wire({ email, password, bad, through }: { email: number; password: number; bad: boolean; through: boolean }) {
  const start = useRef(0);
  const { ref, wake } = useTrace({
    at: (u, w) => {
      const small = w < 761, a0 = small ? 0.05 : 0.04, span = small ? 0.42 : 0.4, b0 = a0 + span + 0.02;
      if (through) { const p = calm() ? 1 : Math.min(1, (performance.now() - start.current) / 1100); return u <= p ? { a: burst(u % 0.12, 0.012, 0.112) * 0.9, c: TEAL } : { a: 0, c: INK }; }
      const one = (s: number, n: number, max: number) => (n && u >= s && u <= s + span ? burst(u, s + 0.01, s + 0.01 + (span - 0.02) * Math.max(0.02, Math.min(1, n / max))) : 0);
      if (bad && u > b0) return { a: 0, c: CORAL };
      if (!email && !password) return { a: Math.max(burst(u, 0.06, 0.13), burst(u, 0.17, 0.24)) * 0.5, q: true, c: u < 0.26 && u > 0.05 ? CORAL : INK };
      const p = one(b0, password, 18);
      return p ? { a: p, c: CORAL } : { a: one(a0, email, 26), c: INK };
    },
  });
  useEffect(() => { if (through) { start.current = performance.now(); wake(3000); } }, [through, wake]);
  return <div className="wire" data-standout="line-you-type" data-component="animated-beam"><canvas ref={ref} aria-hidden="true" /></div>;
}

export function Login() {
  const [email, setEmail] = useState(""), [password, setPassword] = useState(""), [bad, setBad] = useState<Problem | null>(null), [busy, setBusy] = useState(""), [through, setThrough] = useState(false), [reset, setReset] = useState(false);
  const [signup, setSignup] = useState(to("get-started"));
  const form = useRef<HTMLFormElement>(null);
  const enter = () => { setThrough(true); setTimeout(() => location.assign(nextPath()), calm() ? 0 : 900); };
  useEffect(() => {
    const next = nextPath("");
    if (next) setSignup(`${to("get-started")}?next=${encodeURIComponent(next)}`);
    if (new URLSearchParams(location.search).get("trouble")) setBad({ field: "", words: "That sign-in did not finish. Try again." });
    api<Me>("me").then((m) => { if (m.signedIn) location.replace(nextPath()); }).catch((e: ApiError) => setBad((was) => was ?? { field: "", words: e.message }));
    const sb = getSupabaseBrowserClient();
    if (!sb || !oneTapAvailable()) return;
    void startOneTap(sb, enter, () => setBad({ field: "", words: DOWN }));
    return cancelOneTap;
  }, []);
  const wrong = (p: Problem) => { setBad(p); if (p.field) form.current?.querySelector<HTMLInputElement>(`[name=${p.field}]`)?.focus(); };
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!emailOk(email)) return wrong({ field: "email", words: email ? UNFINISHED : "Type the email you signed up with." });
    if (!password) return wrong({ field: "password", words: "Type your password." });
    setBad(null); setBusy("go");
    const r = await signIn(email, password);
    setBusy("");
    if (typeof r === "object") wrong(r); else enter();
  };
  const err = (f: string) => (bad?.field === f ? bad.words : "");
  return <div className="pg-login"><section className="in1"><div className="in">
    <div><h1>Pick up where you left off.</h1><p className="lead new">No number yet? <Link href={signup}>Get Started</Link></p></div>
    <form className="sign" id="sign" ref={form} noValidate aria-label="Sign in" onSubmit={submit}>
      {bad && !bad.field && <p className="tell bad" role="alert"><span>{bad.words}</span></p>}
      <Go type="button" className="btn goog" busy={busy === "google"} disabled={Boolean(busy) || through} onClick={async () => { setBad(null); setBusy("google"); const p = await google(nextPath()); if (p) { setBad(p); setBusy(""); } }}><GoogleMark /><span>{busy === "google" ? "Opening Google" : "Sign in with Google"}</span></Go>
      <p className="or">or</p>
      <div className="fg"><label className="f">Email<input name="email" type="email" autoComplete="username" value={email} aria-invalid={Boolean(err("email"))} aria-describedby="emE" onChange={(e) => { setEmail(e.target.value); setBad(null); }} onBlur={() => { if (email && !emailOk(email)) setBad({ field: "email", words: UNFINISHED }); }} /></label><p className="err" id="emE" role="alert">{err("email")}</p>
        <Password value={password} set={(v) => { setPassword(v); setBad(null); }} error={err("password")} /></div>
      <Go className="btn fill go" busy={busy === "go" || through} disabled={Boolean(busy)}><span>{busy === "go" || through ? "Signing you in" : "Sign in"}</span></Go>
      <button type="button" className="fgt" onClick={() => setReset(true)}>Forgot your password?</button>
    </form></div>
    <Wire email={email.length} password={password.length} bad={err("password") !== ""} through={through} />
  </section>{reset && <Reset email={emailOk(email) ? email : ""} onClose={() => setReset(false)} />}</div>;
}

function Reset({ email, onClose }: { email: string; onClose: () => void }) {
  const [v, setV] = useState(email), [bad, setBad] = useState(""), [busy, setBusy] = useState(false), [sent, setSent] = useState(false);
  if (sent) return <Sheet key="sent" title="Check your email" onClose={onClose}><div className="sent"><p className="big">{v}</p><p>If there is an account with that email, the link is on its way. It can take a few minutes. Look in spam too.</p><div className="acts" style={{ marginTop: 8 }}><button type="button" className="btn fill" onClick={onClose}>Back to sign in</button><button type="button" className="btn line" onClick={() => { setSent(false); setV(""); }}>Use another email</button></div></div></Sheet>;
  const go = async (e: FormEvent) => {
    e.preventDefault();
    if (!emailOk(v)) return setBad("Type the email you signed up with.");
    setBusy(true); const p = await sendReset(v); setBusy(false);
    if (p) setBad(p.words); else setSent(true);
  };
  return <Sheet key="ask" title="Reset your password" onClose={onClose}><form noValidate onSubmit={go}><p>We will email you a link to choose a new one.</p><label className="f" style={{ marginTop: 20 }}>Email<input type="email" autoComplete="email" autoFocus value={v} aria-invalid={Boolean(bad)} aria-describedby="reE" onChange={(e) => { setV(e.target.value); setBad(""); }} /></label><p className="err" id="reE" role="alert">{bad}</p><div className="acts" style={{ marginTop: 12 }}><Go className="btn fill" busy={busy}>Email me the link</Go></div></form></Sheet>;
}

/** Where the emailed link lands. */
export function NewPassword() {
  const [password, setPassword] = useState(""), [bad, setBad] = useState<Problem | null>(null), [busy, setBusy] = useState(false), [through, setThrough] = useState(false), { toast } = useSay();
  const go = async (e: FormEvent) => {
    e.preventDefault();
    if (password.length < 8) return setBad({ field: "password", words: "Use at least 8 characters." });
    setBusy(true); const p = await newPassword(password); setBusy(false);
    if (p) return setBad(p);
    toast("Password changed."); setThrough(true); setTimeout(() => location.assign(to("dashboard")), 1200);
  };
  return <div className="pg-login"><section className="in1"><div className="in">
    <div><h1>Choose a new password.</h1><p className="lead new">Link not working? <Link href={to("login")}>Ask for another</Link></p></div>
    <form className="sign" noValidate aria-label="Choose a new password" onSubmit={go}>
      {bad && !bad.field && <p className="tell bad" role="alert"><span>{bad.words}</span></p>}
      <div className="fg"><Password label="New password" fresh value={password} set={(v) => { setPassword(v); setBad(null); }} error={bad?.field === "password" ? bad.words : ""} /></div>
      <Go className="btn fill go" busy={busy || through}><span>Save and sign in</span></Go>
    </form></div><Wire email={0} password={password.length} bad={Boolean(bad)} through={through} /></section></div>;
}
