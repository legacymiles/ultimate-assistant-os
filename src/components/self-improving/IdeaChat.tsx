"use client";

// ---------------------------------------------------------------------------
// Where the owner adds an idea of their own.
//
// The important property: typing a sentence makes a real, acceptable card
// before any model is involved. The card carries their words verbatim —
// nothing rewrites what they asked for. A model is then asked what the idea
// NEEDS alongside it, and whatever it says arrives as ordinary cards in
// To decide, where they can deny it like anything else.
//
// Naming an app in the sentence files it against that app. If an app is
// already selected on the Apps board, "add a rematch button" means that app.
// ---------------------------------------------------------------------------

import { useEffect, useRef, useState } from "react";
import { Icon } from "../icons";
import type { ChatTurn } from "@/lib/self-improving/types";

const EXAMPLES = [
  "Cook Connect should remember my last bid between hands",
  "Jarvis's queue needs a button to run everything in one folder",
  "Every app's settings page should look the same",
];

export function IdeaChat({
  turns,
  openApp,
  openAppName,
  thinking,
  busy,
  onSay,
}: {
  turns: ChatTurn[];
  openApp: string;
  openAppName: string;
  thinking: boolean;
  busy: boolean;
  onSay: (text: string) => void;
}) {
  const [text, setText] = useState("");
  const box = useRef<HTMLTextAreaElement>(null);
  const tail = useRef<HTMLDivElement>(null);

  useEffect(() => {
    tail.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [turns.length, thinking]);

  const send = () => {
    const words = text.trim();
    if (!words || busy) return;
    onSay(words);
    setText("");
    box.current?.focus();
  };

  return (
    <section aria-label="Add an improvement idea" className="flex min-h-[540px] flex-col gap-4">
      <div className="sia-glass flex min-h-[320px] flex-1 flex-col gap-4 p-5 sm:p-6">
        {turns.length === 0 ? (
          <div className="m-auto max-w-[56ch] text-center">
            <h2 className="text-[22px] font-semibold tracking-[-0.02em]">Tell it what to improve</h2>
            <p className="mt-2 text-[15px] leading-relaxed text-[var(--sia-muted)]">
              Say what should change in your own words. It becomes a card you can accept straight away — no model
              needed. Name an app and it files against that app.
            </p>
            <div className="mt-5 grid gap-2">
              {EXAMPLES.map((e) => (
                <button
                  key={e}
                  className="sia-btn w-full justify-start text-left"
                  data-kind="quiet"
                  data-size="sm"
                  onClick={() => {
                    setText(e);
                    box.current?.focus();
                  }}
                >
                  {e}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-3 overflow-y-auto pr-1">
            {turns.map((t) => (
              <div key={t.id} className="sia-turn" data-role={t.role}>
                {t.text}
                {t.made.length > 0 && (
                  <p className="mt-2 text-[15px] text-[var(--sia-faint)]">
                    {t.made.length === 1 ? "1 card added to To decide" : `${t.made.length} cards added to To decide`}
                  </p>
                )}
              </div>
            ))}
            {thinking && (
              <div className="sia-turn sia-think" data-role="jarvis" aria-live="polite">
                <i />
                <i />
                <i />
                <span className="ml-2 align-middle text-[15px]">Reading the app to see what else it needs…</span>
              </div>
            )}
            <div ref={tail} />
          </div>
        )}
      </div>

      <div className="sia-glass p-4 sm:p-5">
        <textarea
          ref={box}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              send();
            }
          }}
          rows={2}
          placeholder={
            openApp
              ? `What should change about ${openAppName}?`
              : "What should change? Name the app, or pick one on the Apps board first."
          }
          aria-label="Your improvement idea"
          className="sia-input"
        />
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <button className="sia-btn" data-kind="yes" disabled={!text.trim() || busy} onClick={send}>
            <Icon.Send width={16} height={16} />
            {busy ? "Filing…" : "Make it a card"}
          </button>
          <p className="text-[15px] text-[var(--sia-faint)]">
            {openApp ? (
              <>
                Filing against <span className="text-[var(--sia-muted)]">{openAppName}</span> · Enter to send
              </>
            ) : (
              "Enter to send, Shift+Enter for a new line"
            )}
          </p>
        </div>
      </div>
    </section>
  );
}
