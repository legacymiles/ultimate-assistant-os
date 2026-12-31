"use client";

// The call list, shared by Overview, Phone Numbers, Calls and Voicemail.

import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { safeToDial } from "@/lib/business-phone/phone";
import type { AssistantConfig, Call, Routing, TranscriptLine } from "@/lib/business-phone/types";
import { api, asError, useApi, type ApiError, type Load } from "./api";
import { useDash, type Contact } from "./Dash";
import { pretty } from "./format";
import { kindOf, type Kind } from "./icons";
import { useDo } from "./ui";

export interface CallRow {
  id: string; numberId: string | null; direction: Call["direction"]; from: string; to: string; status: Call["status"]; handledBy: Call["handled_by"];
  at: string; secs: number; aiSecs: number; summary: string; transcript: TranscriptLine[]; hasRecording: boolean; voicemail: boolean; heard: boolean; textBack: string;
}
type Told = Pick<CallRow, "direction" | "status" | "handledBy" | "voicemail"> & { textBack?: string };

export const otherEnd = (c: Pick<CallRow, "direction" | "from" | "to">) => (c.direction === "incoming" ? c.from : c.to);
/** Some callers hide their number. They cannot be called or texted back. */
export const reachable = (e164: string) => safeToDial(e164);
export const markOf = (c: Told): Kind => (c.direction === "outgoing" ? "call" : kindOf(c));

/** What happened on a call, in a few words. */
export function told(c: Told, ai: string): string {
  if (c.status === "ringing") return "Ringing now";
  if (c.status === "in_progress") return "On the call now";
  if (c.direction === "outgoing") return c.status === "completed" ? "You called" : "You called, not connected";
  if (c.voicemail || c.status === "voicemail") return "Left a voicemail";
  if (c.handledBy === "ai") return `${ai} answered`;
  if (c.status === "missed") return c.textBack === "sent" ? "Missed, text sent back" : "Missed, no message left";
  return c.status === "failed" ? "The call did not go through" : "Your team answered";
}

// ----- the receptionist on each number ------------------------------------------

export interface Receptionist { enabled: boolean; config: AssistantConfig; state: "draft" | "live" | "error"; problem: string | null }
export interface Desk { allowed: boolean; minutes: { used: number; included: number; whenOver: "stop" | "charge" }; numbers: { id: string; e164: string; label: string; routing: Routing; receptionist: Receptionist | null }[] }

/** Her name on a number, as the shop chose it. Plain words until it is known. */
export function useDesk() {
  const desk = useApi<Desk>("me/receptionist");
  const aiName = useCallback((numberId?: string | null) => {
    const list = desk.data?.numbers ?? [], own = list.find((n) => n.id === numberId)?.receptionist?.config.name, names = new Set(list.flatMap((n) => n.receptionist?.config.name || []));
    return own || (names.size === 1 ? [...names][0] : "Your receptionist");
  }, [desk.data]);
  return { desk, aiName };
}

// ----- the log --------------------------------------------------------------------

interface Page { calls: CallRow[]; more: boolean; cut: string }
const time = (s: string) => Date.parse(s);

/** The server searches numbers and summaries, not names, so a name is looked up here first. */
function termsFor(q: string, contacts: Contact[]): string[] {
  const s = q.trim();
  if (!s) return [""];
  const digits = s.replace(/\D/g, "").replace(/^1(?=\d{10}$)/, "");
  if (digits && !/\p{L}/u.test(s)) return [digits];
  return [s, ...contacts.filter((c) => c.name.toLowerCase().includes(s.toLowerCase())).slice(0, 6).map((c) => c.e164.slice(2))];
}

async function fetchPage(terms: string[], show: string, number: string, before = "", signal?: AbortSignal): Promise<Page> {
  const got = await Promise.all(terms.map((q) => {
    const p = new URLSearchParams(Object.entries({ show, number, q, before }).filter(([, v]) => v));
    return api<{ calls: CallRow[]; more: boolean }>(`me/calls?${p}`, "GET", undefined, signal);
  }));
  // Several searches at once are only complete back to where the shortest one stopped.
  const cut = got.filter((g) => g.more).map((g) => g.calls[g.calls.length - 1].at).sort((a, b) => time(b) - time(a))[0] ?? "";
  const all = new Map(got.flatMap((g) => g.calls).filter((c) => !cut || time(c.at) >= time(cut)).map((c) => [c.id, c]));
  // The server takes one filter at a time beside a number, so the rest is checked here.
  const fits = (c: CallRow) => (!number || c.numberId === number) && (show === "ai" ? c.handledBy === "ai" : show === "incoming" || show === "outgoing" ? c.direction === show : true);
  return { calls: [...all.values()].filter(fits).sort((a, b) => time(b.at) - time(a.at)), more: Boolean(cut), cut };
}

export interface CallLog extends Load<Page> { older: () => Promise<boolean>; olderBusy: boolean }

/** Calls, newest first. New ones appear by themselves; older pages are added below. */
export function useCallLog({ show = "", number = "", q = "" }: { show?: string; number?: string; q?: string }, everySecs = 20): CallLog {
  const { contacts } = useDash(), { busy, run } = useDo();
  const terms = JSON.stringify(termsFor(q, contacts.data?.contacts ?? [])), key = `${show}|${number}|${terms}`;
  const [state, put] = useState<{ key: string; data: Page | null; error: ApiError | null }>({ key: "", data: null, error: null });
  const now = useRef(key), edits = useRef(0);
  useEffect(() => { now.current = key; }, [key]);
  const load = useCallback(async (signal?: AbortSignal) => {
    const at = edits.current;
    try {
      const page = await fetchPage(JSON.parse(terms), show, number, "", signal);
      if (signal?.aborted || now.current !== key || edits.current !== at) return;
      put((was) => {
        const old = was.key === key ? was.data : null;
        if (!old || !page.more || !old.calls.some((c) => page.calls.some((x) => x.id === c.id))) return { key, data: page, error: null };
        const rest = old.calls.filter((c) => time(c.at) < time(page.cut)), deeper = !old.more || time(old.cut) < time(page.cut);
        return { key, data: { calls: [...page.calls, ...rest], more: deeper ? old.more : page.more, cut: deeper ? old.cut : page.cut }, error: null };
      });
    } catch (e) {
      if (signal?.aborted || now.current !== key) return;
      put((was) => ({ key, data: was.key === key ? was.data : null, error: asError(e) }));
    }
  }, [key, terms, show, number]);
  useEffect(() => {
    const stop = new AbortController(), again = () => { if (!document.hidden) void load(stop.signal); };
    void load(stop.signal);
    const timer = setInterval(again, everySecs * 1000);
    document.addEventListener("visibilitychange", again);
    return () => { stop.abort(); clearInterval(timer); document.removeEventListener("visibilitychange", again); };
  }, [load, everySecs]);
  const data = state.key === key ? state.data : null, cut = data?.cut ?? "";
  const older = useCallback(() => run(async () => {
    const page = await fetchPage(JSON.parse(terms), show, number, cut);
    if (now.current !== key) return;
    edits.current++;
    put((was) => { if (was.key !== key || !was.data) return was; const had = new Set(was.data.calls.map((c) => c.id)); return { ...was, data: { ...page, calls: [...was.data.calls, ...page.calls.filter((c) => !had.has(c.id))] } }; });
  }), [run, terms, show, number, cut, key]);
  const reload = useCallback(() => load(), [load]);
  const set = useCallback((change: (was: Page) => Page) => { edits.current++; put((was) => (was.data ? { ...was, data: change(was.data) } : was)); }, []);
  return { data, error: state.key === key ? state.error : null, loading: !data, reload, set, older, olderBusy: Boolean(busy) };
}

/** Ctrl K, or Command K, puts the cursor in the find box. */
export function useFindKey(box: RefObject<HTMLInputElement | null>) {
  useEffect(() => {
    const f = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k" && !document.querySelector("dialog[open]")) { e.preventDefault(); box.current?.focus(); box.current?.select(); } };
    addEventListener("keydown", f);
    return () => removeEventListener("keydown", f);
  }, [box]);
}

export function useWho() {
  const { nameOf } = useDash();
  return useMemo(() => (e164: string) => (/\d{7}/.test(e164) ? nameOf(e164) : "Hidden number"), [nameOf]);
}
export const shown = (e164: string) => (/\d{7}/.test(e164) ? pretty(e164) : "They hid their number");
