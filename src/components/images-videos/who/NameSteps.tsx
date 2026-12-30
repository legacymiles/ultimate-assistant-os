"use client";

// Naming somebody, one short question at a time: which Brandy, may I remember
// her, and for a child, are you the parent. Used on the table, on one pile and
// on "Who is this?".

import { useCallback, useEffect, useRef, useState } from "react";
import type { ApiFailure } from "@/lib/images-videos/client";
import { nameFace, type NameResult } from "@/lib/images-videos/people";
import { asFailure, useKitchen } from "../shell/Kitchen";
import { Switch } from "../shell/parts";
import "./who.css";

export type Named = Extract<NameResult, { status: "named" }>;
type Step =
  | { at: "looking" | "remember" | "guardian" | "saving" }
  | { at: "which"; candidates: { identityId: string; name: string; about: string }[] }
  | { at: "stuck"; error: ApiFailure; retry: () => void };

export function NameSteps({ pileId, name, primary = false, onDone, onCancel }: { pileId: string; name: string; primary?: boolean; onDone: (r: Named) => void; onCancel: () => void }) {
  const { me, refreshMe } = useKitchen();
  const grouping = !!me?.settings?.faceGrouping;
  const [step, setStep] = useState<Step>({ at: "looking" });
  const [child, setChild] = useState(false);
  const who = useRef<string | undefined>(undefined);
  const box = useRef<HTMLDivElement>(null);
  const main = { "data-primary": primary || undefined };

  const save = useCallback(async (remember: boolean, minor: boolean, guardianConfirmed?: boolean) => {
    setStep({ at: "saving" });
    try {
      const r = await nameFace({ pileId, name, minor, remember, guardianConfirmed, identityId: who.current ?? "new" });
      if (r.status === "named") {
        if (minor && guardianConfirmed) void refreshMe();
        onDone(r);
      } else if (r.status === "needs_guardian") setStep({ at: "guardian" });
      else setStep({ at: "which", candidates: r.candidates });
    } catch (e) {
      setStep({ at: "stuck", error: asFailure(e, "images-videos/who/name"), retry: () => void save(remember, minor, guardianConfirmed) });
    }
  }, [name, onDone, pileId, refreshMe]);

  const settled = useCallback((id: string) => {
    who.current = id;
    // Faces switched off: there is nothing to remember, so do not ask.
    if (grouping) setStep({ at: "remember" });
    else void save(false, false);
  }, [grouping, save]);

  const look = useCallback(async () => {
    setStep({ at: "looking" });
    try {
      // Asked as if for a child with no guardian yet, which never saves anything:
      // it only tells us whether this name is somebody we already know.
      const r = await nameFace({ pileId, name, minor: true, remember: true });
      if (r.status === "which") setStep({ at: "which", candidates: r.candidates });
      else settled("new");
    } catch (e) {
      setStep({ at: "stuck", error: asFailure(e, "images-videos/who/look"), retry: () => void look() });
    }
  }, [name, pileId, settled]);

  const begun = useRef(false);
  useEffect(() => { if (!begun.current) { begun.current = true; void look(); } }, [look]);
  // Each new question takes the keyboard to its first answer.
  useEffect(() => { box.current?.querySelector<HTMLButtonElement>("[data-first]")?.focus(); }, [step.at]);

  return (
    <div className="ask" ref={box} aria-live="polite">
      {(step.at === "looking" || step.at === "saving") && <h2>{step.at === "looking" ? `Do I know a ${name}?` : `Writing ${name} on the back…`}</h2>}
      {step.at === "which" && (
        <>
          <h2>{step.candidates.length > 1 ? `Which ${name}?` : `The ${name} you already have?`}</h2>
          <div className="row">
            {step.candidates.map((c, i) => <button key={c.identityId} type="button" className="btn" {...(i ? {} : main)} data-first={i ? undefined : ""} onClick={() => settled(c.identityId)}>Yes, {c.name}{step.candidates.length > 1 && c.about ? ` (${c.about})` : ""}</button>)}
            <button type="button" className="btn line" onClick={() => settled("new")}>No, a new person</button>
          </div>
        </>
      )}
      {step.at === "remember" && (
        <>
          <h2>May I remember {name}&apos;s face?</h2>
          <p>Then new photos of {name} find this pile by themselves. I keep a few numbers, locked in your account, and Settings can wipe them any time.</p>
          <p className="child"><Switch on={child} label={`${name} is a child`} onChange={setChild} /><b>{name} is a child</b></p>
          <div className="row">
            <button type="button" className="btn" {...main} data-first="" onClick={() => void save(true, child)}>Yes, remember {name}</button>
            <button type="button" className="btn line" onClick={() => void save(false, child)}>Just the name</button>
          </div>
        </>
      )}
      {step.at === "guardian" && (
        <>
          <h2>Are you {name}&apos;s parent or guardian?</h2>
          <p>Only a parent or guardian can say yes to remembering a child&apos;s face. Either way, the name stays on these photos.</p>
          <div className="row">
            <button type="button" className="btn" {...main} data-first="" onClick={() => void save(true, true, true)}>Yes, I am</button>
            <button type="button" className="btn line" onClick={() => void save(true, true, false)}>No, just keep the name</button>
          </div>
        </>
      )}
      {step.at === "stuck" && (
        <div role="alert">
          <h2>That name didn&apos;t stick</h2>
          <p>{step.error.message}</p>
          <div className="row"><button type="button" className="btn" {...main} data-first="" onClick={step.retry}>Try again</button></div>
        </div>
      )}
      {step.at !== "saving" && <button type="button" className="back plain" onClick={onCancel}>Change the name</button>}
    </div>
  );
}

/** The same questions in a dialog. `ask` answers null when the person backs out. */
export function useNameDialog() {
  const [q, setQ] = useState<{ pileId: string; name: string; done: (r: Named | null) => void } | null>(null);
  const dlg = useRef<HTMLDialogElement>(null);
  useEffect(() => { if (q && !dlg.current?.open) dlg.current?.showModal(); }, [q]);
  const ask = useCallback((pileId: string, name: string) => new Promise<Named | null>((done) => setQ({ pileId, name, done })), []);
  const end = useCallback((r: Named | null) => setQ((now) => { now?.done(r); dlg.current?.close(); return null; }), []);
  const node = (
    <dialog ref={dlg} className="dlg" aria-label="Naming somebody" onCancel={(e) => { e.preventDefault(); end(null); }}>
      {q && <NameSteps pileId={q.pileId} name={q.name} onDone={end} onCancel={() => end(null)} />}
    </dialog>
  );
  return { ask, node };
}
