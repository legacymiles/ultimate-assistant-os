"use client";

import type { TranscriptLine } from "@/lib/business-phone/types";
import { reachable } from "./callLog";
import { useDash } from "./Dash";
import "./css/call-bits.css";

/** The conversation, written out. */
export const Words = ({ lines, ai, caller }: { lines: TranscriptLine[]; ai: string; caller: string }) => <ol className="words" aria-label="What was said">{lines.map((l, i) => <li key={i} className={l.role === "caller" ? "k" : "r"}><b>{l.role === "caller" ? caller : ai}</b><span>{l.text}</span></li>)}</ol>;

/** Call and text the person back, from the number they used. */
export function Back({ who, from, first = "btn teal small" }: { who: string; from: string | null; first?: string }) {
  const { call, text, stopped } = useDash();
  if (!reachable(who)) return <p className="hid">This caller hid their number, so you cannot call or text back.</p>;
  return <><button type="button" className={first} onClick={() => call(who, from ?? undefined)}>Call back</button><button type="button" className="btn line small" onClick={() => text(who, from ?? undefined)}>{stopped(who) ? "Why can’t I text?" : "Text back"}</button></>;
}
