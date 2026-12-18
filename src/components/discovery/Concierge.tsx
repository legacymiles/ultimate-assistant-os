"use client";

// ---------------------------------------------------------------------------
// The local concierge.
//
// It goes through the ONE Jarvis brain door (src/lib/jarvis-brain) on the
// "discovery" lane — never a second chat loop, never a hand-rolled fallback.
// That is the house rule and scripts/check-chats.mjs enforces it.
//
// What makes it a concierge rather than a chatbot: every turn carries the rows
// currently on screen (src/lib/discovery/concierge.ts) and a system note whose
// first rule is to answer from them or admit it does not have the answer. A
// model left to its own memory of a town invents restaurants, and this app
// spends its whole surface area refusing to present unverified things as
// facts.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useRef, useState } from "react";

import { askJarvisText } from "@/lib/jarvis-brain";
import { purposeById, purposeNote } from "@/lib/jarvis-chat/purposes";
import { conciergeSystem, starters, type ConciergeFacts } from "@/lib/discovery/concierge";
import { get, type BirthdayResponse } from "@/lib/discovery/client";
import { LOCATION_SCOPES } from "@/lib/discovery/scope";
import type { Discovery } from "@/lib/discovery/useDiscovery";
import { Icon, Note, Reveal } from "./parts";
import { AnimatedShinyText } from "@/components/magicui/animated-shiny-text";

interface Turn {
  id: number;
  mine: boolean;
  text: string;
  /** Which brain answered, shown so "it felt slow" has an explanation. */
  note?: string;
}

const PURPOSE = purposeById("discovery");

export function Concierge({ d, ask }: { d: Discovery; ask?: { text: string; at: number } }) {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [text, setText] = useState("");
  const [thinking, setThinking] = useState(false);
  const [problem, setProblem] = useState("");
  const [urgent, setUrgent] = useState<{ merchant: string; whatYouGet: string; note: string }[]>([]);
  const nextId = useRef(1);
  const log = useRef<HTMLDivElement>(null);

  // A question the map or the feed handed over. Filled in the box, never sent
  // for them — the same rule the shared chat pane follows.
  useEffect(() => {
    if (ask?.text) setText(ask.text);
  }, [ask]);

  // The birthday offers that need acting on are the one fact worth a second
  // request: they are the answer to "anything I should do today?" and the feed
  // does not carry them.
  useEffect(() => {
    if (!d.feed?.signedIn) return;
    void get<BirthdayResponse>("/api/discovery/birthday?filter=all")
      .then((res) =>
        setUrgent(
          res.offers
            .filter((o) => o.status.state === "signup-now" || o.status.state === "claimable")
            .slice(0, 6)
            .map((o) => ({ merchant: o.offer.merchant, whatYouGet: o.offer.whatYouGet, note: o.status.note })),
        ),
      )
      .catch(() => setUrgent([]));
  }, [d.feed?.signedIn]);

  const facts = useCallback((): ConciergeFacts => {
    const scope = LOCATION_SCOPES.find((s) => s.id === d.scope);
    return {
      where: d.where.coords ? d.where.label || "a point they shared" : "",
      scopeLabel: scope?.label ?? "Near me",
      shelves: d.feed?.shelves ?? [],
      collections: d.feed?.collections ?? [],
      birthday:
        d.feed?.profile?.birthMonth && d.feed?.profile?.birthDay
          ? { month: d.feed.profile.birthMonth, day: d.feed.profile.birthDay }
          : undefined,
      urgentOffers: urgent,
      interests: d.feed?.profile?.interests,
    };
  }, [d.feed, d.scope, d.where.coords, d.where.label]);

  const sendText = useCallback(
    async (question: string) => {
      const q = question.trim();
      if (!q || thinking) return;
      setText("");
      setProblem("");
      const mine: Turn = { id: nextId.current++, mine: true, text: q };
      setTurns((t) => [...t, mine]);
      setThinking(true);
      try {
        const f = facts();
        const answer = await askJarvisText({
          prompt: q,
          // The lane note and the grounding, in that order: what this chat is,
          // then what it is allowed to know.
          system: `${purposeNote(PURPOSE)}\n\n${conciergeSystem(f)}`,
        });
        setTurns((t) => [
          ...t,
          { id: nextId.current++, mine: false, text: answer.text || "I didn't get an answer back. Try asking again.", note: answer.note },
        ]);
      } catch (e) {
        // Honest about which half failed. "Something went wrong" sends people
        // to refresh a page that was never the problem.
        setProblem(
          e instanceof Error
            ? `${e.message} Your listings are still here — the map and the feed don't need the assistant.`
            : "No brain answered just now. Everything else on this page still works.",
        );
      } finally {
        setThinking(false);
      }
    },
    [facts, thinking],
  );

  // Follow the conversation down as it grows.
  useEffect(() => {
    log.current?.scrollTo({ top: log.current.scrollHeight, behavior: "smooth" });
  }, [turns, thinking]);

  const loaded = (d.feed?.shelves ?? []).reduce((n, s) => n + s.items.length, 0);

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4">
      <Reveal>
        <header className="dsc-glass p-6 sm:p-8" data-standout="concierge-header">
          <p className="text-[12px] font-bold uppercase tracking-[0.14em]" style={{ color: "var(--dsc-accent)" }}>
            {PURPOSE.title}
          </p>
          <h1 className="dsc-h1 mt-2">
            <AnimatedShinyText data-component="magicui/animated-shiny-text">Ask me what&apos;s good</AnimatedShinyText>
          </h1>
          <p className="dsc-lede mt-3">
            I answer from the {loaded} listing{loaded === 1 ? "" : "s"} loaded for {d.where.label || "your area"} — not
            from what I think I know about the place. If something isn&apos;t in there, I&apos;ll say so.
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            {PURPOSE.lane.map((job) => (
              <span key={job} className="dsc-chip" aria-hidden>
                {job}
              </span>
            ))}
          </div>
        </header>
      </Reveal>

      {problem ? <Note tone="bad">{problem}</Note> : null}

      {turns.length === 0 ? (
        <div className="grid gap-2 sm:grid-cols-2">
          {starters(facts()).map((s) => (
            <button key={s} className="dsc-card p-4 text-left text-[14.5px] font-semibold" onClick={() => void sendText(s)}>
              <span className="mb-1 flex items-center gap-2 text-[12px] font-bold uppercase tracking-[0.08em]" style={{ color: "var(--dsc-accent)" }}>
                <Icon name="spark" size={14} />
                Ask
              </span>
              {s}
            </button>
          ))}
        </div>
      ) : (
        <div ref={log} className="dsc-glass flex min-h-[280px] flex-1 flex-col gap-3 overflow-y-auto p-4 sm:p-5">
          {turns.map((t) => (
            <div
              key={t.id}
              className="max-w-[88%] rounded-2xl px-4 py-3 text-[14.5px] leading-relaxed"
              style={
                t.mine
                  ? { alignSelf: "flex-end", background: "color-mix(in oklab, var(--dsc-accent) 18%, transparent)" }
                  : { alignSelf: "flex-start", background: "var(--dsc-raise)", border: "1px solid var(--dsc-edge)" }
              }
            >
              <p className="whitespace-pre-wrap">{t.text}</p>
              {t.note ? (
                <p className="mt-2 text-[11.5px]" style={{ color: "var(--dsc-dim)" }}>
                  {t.note}
                </p>
              ) : null}
            </div>
          ))}
          {thinking ? (
            <p className="self-start px-4 py-3 text-[14px]" style={{ color: "var(--dsc-dim)" }}>
              Reading what&apos;s around you…
            </p>
          ) : null}
        </div>
      )}

      <div className="dsc-glass flex items-end gap-2 p-3">
        <textarea
          className="dsc-input resize-none border-0 bg-transparent"
          rows={1}
          placeholder={PURPOSE.placeholder}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              void sendText(text);
            }
          }}
          aria-label="Ask the concierge"
        />
        <button className="dsc-btn" onClick={() => void sendText(text)} disabled={thinking || !text.trim()}>
          {thinking ? "Thinking…" : "Ask"}
        </button>
      </div>

      <p className="px-1 text-[12px]" style={{ color: "var(--dsc-dim)" }}>
        It can&apos;t save, book or buy anything — the Save button on each card does that. Nothing you ask here is shared
        with anybody.
      </p>
    </div>
  );
}
