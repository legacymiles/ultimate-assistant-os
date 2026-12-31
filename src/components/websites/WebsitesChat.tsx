"use client";

// ---------------------------------------------------------------------------
// Ask Jarvis — the library's chat lane.
//
// One harness, one lane. This pane does NOT think: it reaches a brain through
// the one door (src/lib/jarvis-brain) when it is alone on the page, and it
// BORROWS the one agent through askJarvis + liveChat when Jarvis is mounted
// around it. Either way it inherits the ladder, the step-down note, the step
// ledger and the gates instead of rebuilding them badly.
//
// It used to post straight to /api/websites, which called the AI provider
// itself. That was a second harness and it failed the way every second harness
// here has failed: one rung, no step-down, so a provider having a bad minute
// ended the turn with the owner's own Claude plan idle. It also meant a chat
// called "Ask Jarvis" could only ever read the library — ask it whether a
// saved shop still ships to Ohio and it had no way to go and look. Borrowing
// the agent is what fixes both. The words are in src/lib/websites/ask.ts.
//
// Retrieval is still two-sided, on purpose. The shortlist is built HERE, on
// device, by the same ranking rule the search box uses, so the model is never
// asked about a site the owner could not have found; the server adds a
// pgvector pass over the mirrored rows, which is what answers "the one with
// cheap shipping" when no saved word matches. That pass returns KEYS, never
// prose — retrieval is not a brain, so it is allowed to stay on the server.
//
// With no brain at all the lane still answers, from the shortlist, and says
// plainly that it is searching rather than thinking.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChatComposer } from "@/components/chat-shell/ChatComposer";
import { reportCaught } from "@/lib/site-errors/client";
import { useChatModel } from "@/lib/new-jarvis/useChatModel";
import { Icon } from "../icons";
import { BorderBeam } from "../magicui/border-beam";
import { AnimatedShinyText } from "../magicui/animated-shiny-text";
import { askJarvisText } from "@/lib/jarvis-brain";
import { askJarvis } from "@/lib/new-jarvis/askEvent";
import { mine, stepLine, subscribe, type LiveChat } from "@/lib/new-jarvis/liveChat";
import { laneChips, purposeById } from "@/lib/jarvis-chat/purposes";
import { useWake } from "@/lib/jarvis-chat/useWake";
import { wakeLine } from "@/lib/jarvis-chat/wake";
import {
  askPrompt,
  askSystem,
  borrowPrompt,
  candidateOf,
  parseAnswer,
  sitesMentionedIn,
} from "@/lib/websites/ask";
import { shortlistFor } from "@/lib/websites/rank";
import { faviconUrl } from "@/lib/websites/urlKey";
import type { Website } from "@/lib/websites/types";
import { uid } from "@/lib/utils";

const EXAMPLES = [
  "Find the website where I found wholesale picture frames",
  "Show me all the printing suppliers I've saved",
  "What have I saved for AI video generation?",
  "Check the frame supplier I saved is still trading",
];

const LANE = purposeById("library");

interface Match {
  site: Website;
  why: string;
}

interface Turn {
  id: string;
  role: "you" | "jarvis";
  text: string;
  matches?: Match[];
  engine?: "ai" | "search";
  /** The ladder's own line when the brain that answered was not the first one. */
  note?: string;
}

export function WebsitesChat({
  sites,
  onOpen,
  onShowInLibrary,
}: {
  sites: Website[];
  onOpen: (site: Website) => void;
  onShowInLibrary: (site: Website) => void;
}) {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);
  const wake = useWake();
  // The one router pick. Borrowed, the Jarvis agent already reads the same key;
  // alone, it goes to the door below.
  const { model, setModel } = useChatModel();

  // The one agent, if this page is inside Jarvis. Null means we are alone and
  // ask through the door ourselves.
  const [chat, setChat] = useState<LiveChat | null>(null);
  useEffect(() => subscribe(setChat), []);
  const borrowed = chat !== null;

  // The words this pane sent, so it can claim its own blocks out of the one
  // shared stack (liveChat.mine explains why text+time and not an id).
  const sentRef = useRef<{ text: string; at: number }[]>([]);
  const [sentN, setSentN] = useState(0);
  const blocks = useMemo(() => mine(chat?.blocks ?? [], sentRef.current), [chat, sentN]);
  const latest = blocks[blocks.length - 1];

  // Cards for a borrowed answer are matched off its prose, here, with no
  // second model — see sitesMentionedIn.
  const borrowedCards = useMemo(
    () => (latest?.answer ? sitesMentionedIn(latest.answer, sites) : []),
    [latest?.answer, sites],
  );

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [turns, busy, blocks]);

  /** The pgvector pass. Retrieval only: it takes a question, it hands back keys. */
  const semanticExtras = useCallback(
    async (question: string, shortlist: Website[]): Promise<Website[]> => {
      const byKey = new Map(sites.map((s) => [s.key, s]));
      try {
        const res = await fetch("/api/websites", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ stage: "ask", question }),
        });
        const body = (await res.json()) as { semanticKeys?: string[] };
        // Folded in rather than replacing the shortlist, so a site that matched
        // on an exact word is never pushed out by one that merely felt close.
        return (body.semanticKeys ?? [])
          .map((k) => byKey.get(k))
          .filter((s): s is Website => Boolean(s) && !shortlist.some((x) => x.key === s!.key));
      } catch (e) {
        // The on-device shortlist still answers; the log knows the pass failed.
        reportCaught(e, "websites/ask-semantic");
        return [];
      }
    },
    [sites],
  );

  async function send(question: string) {
    const q = question.trim();
    if (!q || busy) return;
    setDraft("");
    setTurns((t) => [...t, { id: uid("you"), role: "you", text: q }]);
    setBusy(true);

    const shortlist = shortlistFor(sites, q, 14);

    try {
      const extra = await semanticExtras(q, shortlist);
      const candidates = [...shortlist, ...extra].map(candidateOf);

      // --- the agent is on this page: borrow it ---------------------------
      // It has the web and the PC, so "is this shop still trading" becomes a
      // question it can actually answer. Its steps and gates render below.
      if (borrowed) {
        const text = borrowPrompt(q, candidates);
        sentRef.current.push({ text, at: Date.now() });
        setSentN((n) => n + 1);
        askJarvis({ text, send: true, mode: LANE.mode, purpose: LANE.id });
        return;
      }

      // --- alone: ask through the door ------------------------------------
      let note = "";
      const reply = await askJarvisText({
        system: askSystem(),
        prompt: askPrompt(q, candidates),
        model,
        planReachable: wake.plan,
        onNote: (n) => {
          note = n;
        },
      }).then(
        (r) => parseAnswer(r.text, candidates.map((c) => c.key)),
        // A brain that could not be reached at all is not an error to show
        // twice: fall through to the search listing, which says what it is.
        (e) => {
          reportCaught(e, "websites/ask");
          return null;
        },
      );

      if (reply) {
        const byKey = new Map(sites.map((s) => [s.key, s]));
        const matches: Match[] = reply.matches
          .map((m) => {
            const site = byKey.get(m.key);
            return site ? { site, why: m.why } : null;
          })
          .filter((m): m is Match => m !== null);
        setTurns((t) => [
          ...t,
          { id: uid("j"), role: "jarvis", text: reply.answer, matches, engine: "ai", ...(note ? { note } : {}) },
        ]);
        return;
      }

      const found = [...shortlist, ...extra].slice(0, 8);
      setTurns((t) => [
        ...t,
        {
          id: uid("j"),
          role: "jarvis",
          text: found.length
            ? `No brain could answer, so this is a search of your library rather than an answer. ${found.length} site${found.length === 1 ? "" : "s"} look closest — open Jarvis on this page, or set OPENROUTER_API_KEY, and I will explain why each one matches.`
            : sites.length
              ? "Nothing in your library matches that. Try a product, a domain, or the folder you think you saved it in."
              : "There is nothing in the library yet. Save a website anywhere in Jarvis and it will appear here by itself.",
          matches: found.map((site) => ({ site, why: "" })),
          engine: "search",
        },
      ]);
    } finally {
      setBusy(false);
    }
  }

  const running = blocks.find((b) => b.status === "running" || b.status === "waiting");
  const working = busy || Boolean(running);
  const asleep = borrowed ? "" : wakeLine(wake);

  const cards = (matches: Match[]) => (
    <ul className="space-y-1.5">
      {matches.map(({ site, why }) => (
        <li key={site.key} className="flex items-start gap-3 rounded-xl border border-line bg-panel-2/70 px-3 py-2.5">
          {/* eslint-disable-next-line @next/next/no-img-element -- third-party favicon service */}
          <img
            src={faviconUrl(site.url)}
            alt=""
            width={28}
            height={28}
            loading="lazy"
            className="h-7 w-7 shrink-0 rounded-md border border-line bg-elevated object-contain p-0.5"
          />
          <div className="min-w-0 flex-1">
            <p className="truncate text-[13px] font-semibold text-ink">{site.title}</p>
            <p className="truncate font-mono text-[10.5px] text-ink-faint">{site.domain}</p>
            {why && <p className="mt-1 text-[12px] leading-relaxed text-ink-muted">{why}</p>}
          </div>
          <div className="flex shrink-0 flex-col gap-1">
            <button
              onClick={() => onOpen(site)}
              className="flex items-center gap-1 rounded-lg bg-brand px-2.5 py-1.5 text-[11px] font-semibold text-white transition hover:bg-brand-2"
            >
              <Icon.Launch width={11} height={11} /> Open
            </button>
            <button
              onClick={() => onShowInLibrary(site)}
              className="flex items-center gap-1 rounded-lg border border-line px-2.5 py-1.5 text-[11px] text-ink-muted transition hover:text-ink"
            >
              <Icon.Search width={11} height={11} /> In library
            </button>
          </div>
        </li>
      ))}
    </ul>
  );

  return (
    <div className="relative overflow-hidden rounded-3xl border border-line bg-panel-2/60 backdrop-blur-xl">
      {working && <BorderBeam size={120} duration={4} colorFrom="#6366f1" colorTo="#00cae0" borderWidth={2} />}

      <header className="flex flex-wrap items-center gap-3 border-b border-line-soft px-5 py-4">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-brand/40 bg-brand/10 text-brand">
          <Icon.Bot width={18} height={18} />
        </span>
        <div className="min-w-0">
          <h2 className="text-[17px] font-semibold tracking-tight text-ink">Ask Jarvis</h2>
          <p className="text-[12px] text-ink-muted">
            Describe the site instead of naming it. {sites.length} website{sites.length === 1 ? "" : "s"} are searchable
            by what they sell, cover and are for.
          </p>
        </div>
        {/* Which brain answers here. Named, because "it didn't work" and "your
            PC is signed out" are different problems. */}
        <span
          className="ml-auto flex shrink-0 items-center gap-1.5 text-[11px] text-ink-muted"
          title="Which brain answers here"
        >
          <span
            aria-hidden
            className="size-1.5 rounded-full"
            style={{ background: borrowed || wake.plan || wake.cloud ? "var(--brand, #6366f1)" : "#6b7280" }}
          />
          {borrowed ? (
            "the Jarvis agent"
          ) : wake.probed ? (
            wake.plan ? "your Claude" : wake.cloud ? "cloud model" : "no brain"
          ) : (
            <AnimatedShinyText shimmerWidth={60}>waking…</AnimatedShinyText>
          )}
        </span>
      </header>

      <div className="max-h-[52vh] space-y-4 overflow-y-auto px-5 py-4">
        {asleep && (
          <p className="rounded-xl border border-line-soft bg-black/20 px-3.5 py-2.5 text-[12px] leading-snug text-ink-muted">
            {asleep}{" "}
            <button type="button" className="underline" onClick={wake.refresh}>
              Check again
            </button>
          </p>
        )}

        {turns.length === 0 && (
          <div className="space-y-3">
            <p className="text-[12.5px] text-ink-muted">Things that work well:</p>
            <div className="grid gap-2 sm:grid-cols-2">
              {EXAMPLES.map((ex) => (
                <button
                  key={ex}
                  onClick={() => void send(ex)}
                  className="rounded-xl border border-line bg-panel px-3.5 py-3 text-left text-[12.5px] leading-snug text-ink-muted transition hover:border-brand/50 hover:text-ink"
                >
                  “{ex}”
                </button>
              ))}
            </div>
            <ul className="flex flex-wrap gap-1.5">
              {laneChips(LANE).map((chip) => (
                <li key={chip} className="rounded-full border border-line-soft px-2.5 py-1 text-[11.5px] text-ink-muted">
                  {chip}
                </li>
              ))}
            </ul>
          </div>
        )}

        {turns.map((turn) =>
          turn.role === "you" ? (
            <p
              key={turn.id}
              className="ml-auto max-w-[85%] rounded-2xl rounded-br-md bg-brand px-4 py-2.5 text-[13px] text-white"
            >
              {turn.text}
            </p>
          ) : (
            <div key={turn.id} className="max-w-[95%] space-y-2.5">
              {turn.note && <p className="text-[11px] leading-snug text-ink-muted">{turn.note}</p>}
              <div className="rounded-2xl rounded-bl-md border border-line bg-panel px-4 py-3">
                <p className="whitespace-pre-wrap text-[13px] leading-relaxed text-ink">{turn.text}</p>
                {turn.engine === "search" && (
                  <p className="mt-2 flex items-center gap-1.5 text-[10.5px] uppercase tracking-wider text-amber-300/80">
                    <Icon.Search width={10} height={10} /> keyword search, not an answer
                  </p>
                )}
              </div>
              {turn.matches && turn.matches.length > 0 && cards(turn.matches)}
            </div>
          ),
        )}

        {/* The borrowed run: its ledger, its gate, its answer. */}
        {latest?.steps.length ? (
          <ul className="space-y-1.5">
            {latest.steps.map((s) => {
              const line = stepLine(s.tool, s.summary);
              return (
                <li
                  key={s.id}
                  className="flex items-baseline gap-2 rounded-xl border border-line-soft bg-black/20 px-3 py-2 text-[12px]"
                >
                  <span className="shrink-0 tabular-nums text-ink-faint">{s.n}</span>
                  <span className="shrink-0 font-semibold text-brand">{line.tool}</span>
                  <span className="min-w-0 flex-1 truncate text-ink-muted">{line.text}</span>
                  <span className="shrink-0 text-ink-faint">
                    {s.status === "ok"
                      ? "done"
                      : s.status === "failed"
                        ? "failed"
                        : s.status === "refused"
                          ? "no"
                          : s.status === "waiting"
                            ? "asking"
                            : "…"}
                  </span>
                </li>
              );
            })}
          </ul>
        ) : null}

        {latest?.gate && chat ? (
          <div className="rounded-xl border border-line-soft bg-black/30 p-3.5 text-[12.5px]">
            <p className="font-semibold text-ink">{latest.gate.summary}</p>
            {latest.gate.why && <p className="mt-0.5 text-ink-muted">{latest.gate.why}</p>}
            <div className="mt-2.5 flex gap-2">
              <button
                type="button"
                className="rounded-lg bg-brand px-3 py-1.5 font-semibold text-white"
                onClick={() => chat.answerGate(latest.id, true)}
              >
                Yes
              </button>
              {latest.gate.kind && (
                <button
                  type="button"
                  className="rounded-lg border border-line px-3 py-1.5 text-ink-muted"
                  onClick={() => chat.answerGate(latest.id, "always")}
                >
                  Always
                </button>
              )}
              <button
                type="button"
                className="rounded-lg border border-line px-3 py-1.5 text-ink-muted"
                onClick={() => chat.answerGate(latest.id, false)}
              >
                No
              </button>
            </div>
          </div>
        ) : null}

        {latest?.note && <p className="text-[11px] leading-snug text-ink-muted">{latest.note}</p>}
        {latest?.answer && (
          <div className="max-w-[95%] space-y-2.5">
            <div className="rounded-2xl rounded-bl-md border border-line bg-panel px-4 py-3">
              <p className="whitespace-pre-wrap text-[13px] leading-relaxed text-ink">{latest.answer}</p>
            </div>
            {borrowedCards.length > 0 && cards(borrowedCards.map((site) => ({ site, why: "" })))}
          </div>
        )}
        {latest?.error && <p className="text-[12px] leading-snug text-ink-muted">{latest.error}</p>}

        {working && (
          <p className="flex items-center gap-2 text-[12.5px] text-ink-muted">
            <Icon.Sparkles width={13} height={13} className="text-brand motion-safe:animate-pulse" />
            Reading through your library…
          </p>
        )}
        <div ref={endRef} />
      </div>

      <div className="px-3 pb-3">
        <ChatComposer
          value={draft}
          onChange={setDraft}
          onSend={() => void send(draft)}
          busy={working}
          onStop={running && chat ? () => chat.stop(running.id) : undefined}
          placeholder={LANE.placeholder}
          label="Ask Jarvis about your websites"
          model={{ value: model, onChange: setModel }}
          sendLabel="Ask"
        />
      </div>
    </div>
  );
}
