"use client";

// Talk to the shoebox: type it or say it. It answers, goes to the page, or asks
// before it changes anything. The reading is done by src/lib/images-videos/agent.

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { understandWithHelp } from "@/lib/images-videos/agent/help";
import type { Around, Call } from "@/lib/images-videos/agent/understand";
import { api } from "@/lib/images-videos/client";
import type { AlbumView, DriveView, PileView } from "@/lib/images-videos/types";
import { useDictation } from "@/lib/images-videos/voice";
import { asFailure, useKitchen } from "../shell/Kitchen";
import "./ask.css";

interface Props {
  /** What is on this page, so "this one" and "keep the memes" mean something. */
  around?: Around;
  /** Something was changed: the page should look again. */
  onChanged?: () => void | Promise<void>;
  /** A face is being named: the page asks about remembering it. True = done, false = they backed out. */
  onName?: (pileId: string, name: string) => Promise<boolean>;
  placeholder?: string;
}
interface Said { text: string; href?: string }

export function AskBar({ around, onChanged, onName, placeholder = "Brandy at Christmas, or keep the memes" }: Props) {
  const { say, oops, sure, refreshMe } = useKitchen();
  const router = useRouter();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<Said | null>(null);
  const words = useRef("");
  words.current = text;
  const approval = useRef<string | undefined>(undefined);
  const mic = useDictation(() => words.current, setText);

  const listing = async <T,>(path: string): Promise<T | undefined> => {
    // Without a list it still answers, it just knows fewer names. asFailure logs why.
    try { return await api.get<T>(path); } catch (e) { asFailure(e, `images-videos/ask/${path}`); return undefined; }
  };
  const change = async (call: Call) => {
    const pile = /^piles\/([^/]+)$/.exec(call.path)?.[1];
    if (pile && typeof call.body.label === "string" && onName) {
      if (!(await onName(pile, call.body.label))) return setSaid({ text: "Okay, left it as it was." });
    } else {
      const out = await api[call.method]<{ approvalId?: string }>(call.path, call.body);
      const kept = /^piles\/[^/]+\/keep$/.test(call.path) ? out.approvalId : undefined;
      approval.current = kept;
      if (kept) say("It's in the drawer.", async () => { await api.post(`approvals/${kept}/undo`); approval.current = undefined; await onChanged?.(); });
    }
    setSaid({ text: "Done." });
    setText("");
    await Promise.all([onChanged?.(), refreshMe()]);
  };

  const ask = async (q = words.current.trim()) => {
    if (busy) return;
    if (!q) return setSaid({ text: "Ask me for a person, a day or a place. Or tell me what to do with a pile." });
    setBusy(true);
    setSaid(null);
    try {
      const [piles, albums, drives] = await Promise.all([around?.piles ?? listing<PileView[]>("piles"), around?.albums ?? listing<AlbumView[]>("albums"), around?.drives ?? listing<DriveView[]>("drives")]);
      const c = await understandWithHelp(q, { ...around, piles, albums, drives, approvalId: approval.current ?? around?.approvalId });
      if (c.do === "go") { setSaid({ text: c.say }); router.push(c.href); }
      else if (c.do === "confirm") {
        if (await sure({ title: c.say, text: `You said: "${q}"`, yes: c.yes })) await change(c.call);
        else setSaid({ text: "Okay, left it as it was." });
      } else setSaid({ text: c.say, href: c.do === "say" ? c.href : undefined });
    } catch (e) {
      oops(e, () => void ask(q));
    } finally {
      setBusy(false);
    }
  };
  const run = useRef(ask);
  run.current = ask;

  // Finished talking: what was heard is asked straight away. Changes still wait for a yes.
  const listening = useRef(false);
  useEffect(() => {
    if (listening.current && !mic.on && !mic.error && words.current.trim()) void run.current();
    listening.current = mic.on;
  }, [mic.on, mic.error]);

  return (
    <section className="askbar" aria-label="Ask Shoebox">
      <form onSubmit={(e: FormEvent) => { e.preventDefault(); if (mic.on) mic.stop(); else void ask(); }}>
        <label htmlFor="iv-ask">Ask Shoebox</label>
        <input id="iv-ask" className="field" value={text} onChange={(e) => setText(e.target.value)} placeholder={mic.on ? "I'm listening…" : placeholder} autoComplete="off" enterKeyHint="go" maxLength={500} />
        {mic.supported && <button type="button" className={`btn line${mic.on ? " live" : ""}`} aria-pressed={mic.on} onClick={mic.toggle}>{mic.on ? "Done talking" : "Talk"}</button>}
        <button className="btn" disabled={busy}>{busy ? "One moment…" : "Ask"}</button>
      </form>
      <div role="status">
        {mic.error && <p className="heard">{mic.error} You can type it instead.</p>}
        {said && <p className="heard">{said.text}{said.href && <> <Link href={said.href}>Take me there</Link></>}</p>}
      </div>
    </section>
  );
}
