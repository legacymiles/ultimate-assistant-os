"use client";

// ---------------------------------------------------------------------------
// The one line a chat adds to get the casting sheet.
//
// Mounted in the main chat, the Video Studio chat, Content Creator Studio and
// Custom Video Swap itself. It listens for the event any of them fires
// (src/lib/studio/video-swap/openEvent.ts) and lays the sheet over the page.
//
// Loaded lazily on purpose: the sheet pulls in the swap engine, the filmstrip
// and a chat pane, and most sessions never cast anybody. Nothing of it reaches
// the page until a sentence asks for it.
// ---------------------------------------------------------------------------

import "./casting.css";
import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { onCasting, type CastRequest } from "@/lib/studio/video-swap/openEvent";
import { castingPersonas } from "@/lib/studio/video-swap/chatRead";
import type { CastingPersona } from "@/lib/studio/video-swap/casting";

// `loading` is not decoration: the chunk carries the swap engine, the filmstrip
// and a chat pane, and measured in dev it took seconds on first use — a dimmed
// screen with nothing on it is a dead end for as long as it lasts.
const CastingSheet = dynamic(() => import("./CastingSheet").then((m) => m.CastingSheet), {
  ssr: false,
  loading: () => (
    <p className="cs-loading" role="status">
      Opening the casting sheet&hellip;
    </p>
  ),
});

// A page can hold more than one of these — the Video Studio chat lives INSIDE
// the main Jarvis page, so both its host and the page's host are mounted at
// once. Measured live on 2026-12-29: one sentence in the Video Studio chat
// opened TWO stacked sheets. So the hosts agree among themselves that the
// first one mounted answers, and the rest stand down until it leaves.
const mounted: symbol[] = [];

export function CastingHost({ queueFolder }: { queueFolder?: string }) {
  const [req, setReq] = useState<CastRequest | null>(null);
  const [personas, setPersonas] = useState<CastingPersona[]>([]);
  const [answers, setAnswers] = useState(false);

  useEffect(() => {
    const me = Symbol("casting-host");
    mounted.push(me);
    setAnswers(mounted[0] === me);
    return () => {
      const at = mounted.indexOf(me);
      if (at >= 0) mounted.splice(at, 1);
    };
  }, []);

  useEffect(() => {
    if (!answers) return undefined;
    return onCasting((r) => {
      setPersonas(castingPersonas());
      setReq(r);
    });
  }, [answers]);

  // Esc closes it, and the page behind does not scroll under it on a phone.
  useEffect(() => {
    if (!req) return;
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") setReq(null);
    };
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", key);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", key);
    };
  }, [req]);

  if (!req) return null;

  return (
    <div className="cs-over" role="presentation" onPointerDown={(e) => e.target === e.currentTarget && setReq(null)}>
      <CastingSheet
        key={req.n}
        ask={req.ask}
        files={req.files}
        personas={personas}
        queueFolder={queueFolder}
        onClose={() => setReq(null)}
      />
    </div>
  );
}
