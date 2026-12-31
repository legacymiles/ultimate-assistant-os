"use client";

// Pieces used by Messages, Contacts, AI Receptionist, Settings, Billing and Support.

import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { to } from "@/lib/business-phone/brand";
import type { TranscriptLine } from "@/lib/business-phone/types";
import Link from "next/link";
import { api, ApiError, asError } from "./api";
import { Icon, type Kind } from "./icons";
import { Empty, Sheet } from "./ui";

/** The phone company's name never reaches a customer, whatever the server passed along. */
export const plain = (words: string) => words.replace(/telnyx/gi, "Phone service");
export async function ask<T = unknown>(path: string, method = "GET", body?: unknown): Promise<T> {
  try { return await api<T>(path, method, body); }
  catch (e) { const x = asError(e); throw new ApiError(plain(x.message), x.status, x.code); }
}

/** One value kept in the address, so a link opens the same thing and Back works. */
export function useParam(name: string): [string, (value: string, replace?: boolean) => void] {
  const now = useSearchParams().get(name) ?? "";
  const set = useCallback((value: string, replace = false) => {
    const u = new URL(location.href);
    if (value) u.searchParams.set(name, value); else u.searchParams.delete(name);
    window.history[replace ? "replaceState" : "pushState"](null, "", u);
  }, [name]);
  return [now, set];
}

/** True from 1001px up, where the list and the open item sit side by side. */
export function useWide() {
  const [wide, set] = useState(false);
  useEffect(() => { const m = matchMedia("(min-width:1001px)"), f = () => set(m.matches); f(); m.addEventListener("change", f); return () => m.removeEventListener("change", f); }, []);
  return wide;
}

/** Redraws a still picture when the page or its size changes. */
export function useStill(draw: (cv: HTMLCanvasElement) => void) {
  const ref = useRef<HTMLCanvasElement>(null), now = useRef(draw);
  useEffect(() => { now.current = draw; if (ref.current) draw(ref.current); });
  useEffect(() => { const el = ref.current; if (!el) return; const o = new ResizeObserver(() => now.current(el)); o.observe(el); return () => o.disconnect(); }, []);
  return ref;
}

/** The search box. Ctrl K reaches it from anywhere on the page. */
export function Seek({ label, placeholder, value, set }: { label: string; placeholder: string; value: string; set: (v: string) => void }) {
  const box = useRef<HTMLInputElement>(null);
  useEffect(() => { const f = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k" && !document.querySelector("dialog[open]")) { e.preventDefault(); box.current?.focus(); box.current?.select(); } }; addEventListener("keydown", f); return () => removeEventListener("keydown", f); }, []);
  return <label className="seek"><Icon n="seek" /><input ref={box} placeholder={placeholder} aria-label={label} value={value} onChange={(e) => set(e.target.value)} onKeyDown={(e) => { if (e.key === "Escape" && value) { e.preventDefault(); set(""); } }} /><kbd aria-hidden="true">Ctrl K</kbd></label>;
}

/** Asks before a link or a closed tab throws away what was typed. Render what it returns. */
export function useLeaveGuard(dirty: boolean) {
  const [next, setNext] = useState(""), router = useRouter();
  useEffect(() => {
    if (!dirty) return;
    const unload = (e: BeforeUnloadEvent) => e.preventDefault();
    const click = (e: MouseEvent) => {
      if (e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest<HTMLAnchorElement>("a[href]");
      if (!a || a.target === "_blank" || a.origin !== location.origin || a.pathname === location.pathname) return;
      e.preventDefault(); e.stopPropagation(); setNext(a.pathname + a.search + a.hash);
    };
    addEventListener("beforeunload", unload); addEventListener("click", click, true);
    return () => { removeEventListener("beforeunload", unload); removeEventListener("click", click, true); };
  }, [dirty]);
  return next ? <Sheet title="Leave without saving?" onClose={() => setNext("")}><p>What you changed here is not saved yet.</p><div className="acts"><button type="button" className="btn teal" onClick={() => setNext("")}>Stay here</button><button type="button" className="btn line" onClick={() => router.push(next)}>Leave without saving</button></div></Sheet> : null;
}

/** What someone sees when their login may not open or change this. */
export const NotYours = ({ title, children }: { title: string; children: ReactNode }) => <div className="box"><Empty title={title} actions={<><Link className="btn teal" href={to("dashboard")}>Back to Overview</Link><Link className="btn line" href={to("dashboard/support")}>Ask support</Link></>}><p>{children}</p></Empty></div>;

export interface Storefront { extraNumberCents: number; overage: { call: number; text: number; ai: number }; plans: import("@/lib/business-phone/types").Plan[] }
/** An account the platform owner runs for free has no ceiling. */
export const endless = (n: number) => n >= 1e8;

// ----- calls, as the calls route returns them ----------------------------------

export interface CallRow {
  id: string; numberId: string | null; direction: "incoming" | "outgoing"; from: string; to: string; status: string; handledBy: "" | "ai" | "person"; at: string; secs: number;
  summary: string; transcript: TranscriptLine[] | null; hasRecording: boolean; voicemail: boolean; heard: boolean;
}
export interface CallPage { calls: CallRow[]; more: boolean }
export const theirs = (c: CallRow) => (c.direction === "incoming" ? c.from : c.to);
export const callKind = (c: Pick<CallRow, "voicemail" | "status" | "handledBy">): Kind => (c.voicemail || c.status === "voicemail" ? "voicemail" : c.handledBy === "ai" ? "ai" : c.status === "missed" ? "miss" : "call");
export function callWords(c: Pick<CallRow, "voicemail" | "status" | "handledBy" | "direction">): string {
  if (c.direction === "outgoing") return c.status === "ringing" || c.status === "in_progress" ? "You are calling" : c.status === "completed" ? "You called" : "You called, not connected";
  const k = callKind(c);
  return k === "voicemail" ? "Left a voicemail" : k === "ai" ? "Your receptionist took this call" : k === "miss" ? "Missed call" : c.status === "completed" ? "Call answered" : c.status === "failed" ? "Call did not connect" : "Call in progress";
}
/** The call as a line: who really spoke and for how long when we have the words, else its kind. */
export function callLine(c: CallRow): string {
  const k = callKind(c), put = (w: string, a: number, b: number) => `${w}:${a.toFixed(3)}-${b.toFixed(3)}`;
  if (c.status === "missed" || c.status === "failed" || c.status === "ringing") return "x:.05-.3 x:.4-.65";
  if (k === "voicemail") return "k:.08-.34 k:.38-.62 k:.67-.86";
  const lines = c.transcript?.slice(0, 12) ?? [];
  if (!lines.length) return c.direction === "outgoing" ? "p:.03-.3 k:.33-.6 p:.63-.8 k:.83-.97" : "k:.03-.24 p:.28-.55 k:.6-.78 p:.82-.97";
  const total = lines.reduce((n, l) => n + l.text.length + 14, 0); let at = 0;
  return lines.map((l) => { const a = at / total; at += l.text.length + 14; return put(l.role === "caller" ? "k" : "r", 0.02 + a * 0.96 + 0.008, 0.02 + (at / total) * 0.96 - 0.008); }).join(" ");
}
