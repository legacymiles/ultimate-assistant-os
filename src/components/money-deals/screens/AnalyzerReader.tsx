"use client";

// The reading glass, the analyzer's standout: the pasted words under glass, a
// scan beam crossing them while the reader works, then every stated fact
// bracketed and numbered to its slot (cyan) and every warning word (amber).

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { markText } from "@/lib/money-deals/flipText";
import { hostOf } from "@/lib/money-deals/sources";
import type { ReadResult } from "./Analyzer";
import { reducedMotion } from "./DealFlipDigits";

export function AnalyzerReader({
  phase,
  result,
  pending,
  error,
  onRetry,
  onPasteText,
}: {
  phase: "empty" | "reading" | "result" | "error";
  result: ReadResult | null;
  pending: { url: string | null; text: string } | null;
  error: string | null;
  onRetry: () => void;
  onPasteText: () => void;
}) {
  const txt = useRef<HTMLDivElement>(null);
  const [metrics, setMetrics] = useState({ lines: 0, lh: 40, pt: 28 });
  const [lit, setLit] = useState(false);

  const shownText = phase === "reading" ? pending?.text ?? "" : phase === "result" ? result?.text ?? "" : "";
  const pieces = useMemo(() => (phase === "result" && result && result.text ? markText(result.text, result.listing) : null), [phase, result]);

  // Line numbers in the gutter follow the text's real height.
  useLayoutEffect(() => {
    const el = txt.current;
    if (!el) {
      setMetrics((m) => ({ ...m, lines: 0 }));
      return;
    }
    const count = () => {
      const cs = getComputedStyle(el);
      const lh = parseFloat(cs.lineHeight) || 40;
      const pt = parseFloat(cs.paddingTop) || 0;
      setMetrics({ lh, pt, lines: Math.max(1, Math.round((el.offsetHeight - pt - (parseFloat(cs.paddingBottom) || 0)) / lh)) });
    };
    count();
    const ro = new ResizeObserver(count);
    ro.observe(el);
    return () => ro.disconnect();
  }, [shownText, phase]);

  // Marks snap on one after another once the read is back.
  useEffect(() => {
    if (phase !== "result") {
      setLit(false);
      return;
    }
    if (reducedMotion()) {
      setLit(true);
      return;
    }
    const id = window.requestAnimationFrame(() => setLit(true));
    return () => window.cancelAnimationFrame(id);
  }, [phase, result]);

  const { lines, lh: lineH, pt: padTop } = metrics;

  let body: React.ReactNode;
  if (phase === "empty") {
    body = (
      <div className="dan-empty">
        <div>
          <b>Paste it. It gets read.</b>
          <p>Price, address, beds, baths and size, a stated value and where it came from, rent, and anything to check first — as-is, cash only, occupied, scam words. Then the right calculator runs.</p>
          <div className="sl" />
        </div>
      </div>
    );
  } else if (phase === "error") {
    body = (
      <div className="dan-empty">
        <div>
          <b>That did not read.</b>
          <p role="alert">{error}</p>
          <div className="dan-empty-acts">
            <button type="button" className="btn primary" onClick={onRetry}>
              Try again
            </button>
            <button type="button" className="btn" onClick={onPasteText}>
              Paste the text instead
            </button>
          </div>
        </div>
      </div>
    );
  } else if (!shownText) {
    // A link on its own: there are no pasted words to mark.
    const url = (phase === "reading" ? pending?.url : result?.url) ?? "";
    const thin = phase === "result" && !!result?.note && /paste/i.test(result.note);
    body = (
      <div className="dan-empty">
        <div>
          <b>{phase === "reading" ? `Opening ${hostOf(url)}…` : result?.page?.title || hostOf(url)}</b>
          <p className="dan-url">{url}</p>
          {phase === "result" && (
            <p>
              {result?.page ? `${result.page.words.toLocaleString("en-US")} words were read from the page. ` : ""}
              {thin ? result?.note : "The facts it found are on the right; paste the listing’s words below the link to see each one marked where it is written."}
            </p>
          )}
          {thin && (
            <div className="dan-empty-acts">
              <button type="button" className="btn primary" onClick={onPasteText}>
                Paste the listing text instead
              </button>
            </div>
          )}
          <div className="sl" />
        </div>
      </div>
    );
  } else {
    let flagN = 0;
    body = (
      <div className="txt" ref={txt}>
        {pieces
          ? pieces.map((p, i) => {
              if (!p.mark) return <span key={i}>{p.text}</span>;
              const delay = (p.mark.flag ? ++flagN + 6 : Number(p.mark.label)) * 110;
              return (
                <span key={i} className={`hit${p.mark.flag ? " flag" : ""}${lit ? " on" : ""}`} style={{ transitionDelay: `${delay}ms` }}>
                  <sup>{p.mark.label}</sup>
                  {p.text}
                </span>
              );
            })
          : shownText}
      </div>
    );
  }

  return (
    <div className="dan-reader" data-standout="reading-beam" data-phase={phase} aria-live="polite" aria-busy={phase === "reading" || undefined}>
      <div className="gut" aria-hidden="true">
        {shownText &&
          Array.from({ length: Math.min(lines, 80) }, (_, i) => (
            <span key={i} style={{ top: padTop + i * lineH + lineH / 2 - 7 }}>
              {String(i + 1).padStart(2, "0")}
            </span>
          ))}
      </div>
      {body}
      {(phase === "reading" || (phase === "result" && !!pieces)) && <div className={`beam${phase === "reading" ? " loop" : " once"}`} aria-hidden="true" />}
    </div>
  );
}
