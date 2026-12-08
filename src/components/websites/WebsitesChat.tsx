"use client";

// ---------------------------------------------------------------------------
// Ask Jarvis — the library's chat lane.
//
// One harness, one lane. The brain is reached the way every AI call in this
// repo reaches it, through `aiFetch` (src/lib/ai/provider.ts) on the server;
// this component holds no second loop and no second fallback ladder. Its LANE
// is the website library: that is what it reaches for first, and it says so
// rather than refusing anything else.
//
// Retrieval is two-sided on purpose. The shortlist is built HERE, on device,
// by the same ranking rule the search box uses, so the model is never asked
// about a site the owner could not have found; the server adds a pgvector pass
// over the mirrored rows, which is what answers "the one with cheap shipping"
// when no saved word matches. With no key the lane still answers — from the
// shortlist, and it says plainly that it is searching rather than thinking.
// ---------------------------------------------------------------------------

import { useEffect, useRef, useState } from "react";
import { Icon } from "../icons";
import { BorderBeam } from "../magicui/border-beam";
import { shortlistFor } from "@/lib/websites/rank";
import { faviconUrl } from "@/lib/websites/urlKey";
import type { Website } from "@/lib/websites/types";
import { uid } from "@/lib/utils";

const EXAMPLES = [
  "Find the website where I found wholesale picture frames",
  "Show me all the printing suppliers I've saved",
  "What have I saved for AI video generation?",
  "Find that site that had affordable shipping",
];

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

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [turns, busy]);

  async function send(question: string) {
    const q = question.trim();
    if (!q || busy) return;
    setDraft("");
    setTurns((t) => [...t, { id: uid("you"), role: "you", text: q }]);
    setBusy(true);

    const byKey = new Map(sites.map((s) => [s.key, s]));
    const shortlist = shortlistFor(sites, q, 14);

    try {
      const res = await fetch("/api/websites", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          stage: "ask",
          question: q,
          candidates: shortlist.map((s) => ({
            key: s.key,
            title: s.title,
            url: s.url,
            category: s.category,
            tags: s.allTags,
            summary: s.summary || s.description,
            purpose: s.purpose,
            products: s.products,
            places: [...new Set(s.sources.map((x) => x.label))],
          })),
        }),
      });
      const body = (await res.json()) as {
        reply?: { answer: string; matches: { key: string; why: string }[] } | null;
        semanticKeys?: string[];
        error?: string;
      };

      // The meaning search can surface a site the word search missed. It is
      // folded in rather than replacing the shortlist, so a site that matched
      // on an exact word is never pushed out by one that merely felt close.
      const extra = (body.semanticKeys ?? [])
        .map((k) => byKey.get(k))
        .filter((s): s is Website => Boolean(s) && !shortlist.some((x) => x.key === s!.key));

      if (body.reply?.answer) {
        const matches: Match[] = body.reply.matches
          .map((m) => {
            const site = byKey.get(m.key);
            return site ? { site, why: m.why } : null;
          })
          .filter((m): m is Match => m !== null);
        setTurns((t) => [
          ...t,
          { id: uid("j"), role: "jarvis", text: body.reply!.answer, matches, engine: "ai" },
        ]);
      } else {
        const found = [...shortlist, ...extra].slice(0, 8);
        setTurns((t) => [
          ...t,
          {
            id: uid("j"),
            role: "jarvis",
            text: found.length
              ? `AI is off, so this is a search of your library rather than an answer. ${found.length} site${found.length === 1 ? "" : "s"} look closest — set OPENROUTER_API_KEY in .env.local and I will explain why each one matches.`
              : sites.length
                ? "Nothing in your library matches that. Try a product, a domain, or the folder you think you saved it in."
                : "There is nothing in the library yet. Save a website anywhere in Jarvis and it will appear here by itself.",
            matches: found.map((site) => ({ site, why: "" })),
            engine: "search",
          },
        ]);
      }
    } catch {
      setTurns((t) => [
        ...t,
        {
          id: uid("j"),
          role: "jarvis",
          text: "I could not reach the server. Your library is still here — the search box above works offline.",
          engine: "search",
        },
      ]);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="relative overflow-hidden rounded-3xl border border-line bg-panel-2/60 backdrop-blur-xl">
      {busy && <BorderBeam size={120} duration={4} colorFrom="#6366f1" colorTo="#00cae0" borderWidth={2} />}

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
      </header>

      <div className="max-h-[52vh] space-y-4 overflow-y-auto px-5 py-4">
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
          </div>
        )}

        {turns.map((turn) =>
          turn.role === "you" ? (
            <p key={turn.id} className="ml-auto max-w-[85%] rounded-2xl rounded-br-md bg-brand px-4 py-2.5 text-[13px] text-white">
              {turn.text}
            </p>
          ) : (
            <div key={turn.id} className="max-w-[95%] space-y-2.5">
              <div className="rounded-2xl rounded-bl-md border border-line bg-panel px-4 py-3">
                <p className="whitespace-pre-wrap text-[13px] leading-relaxed text-ink">{turn.text}</p>
                {turn.engine === "search" && (
                  <p className="mt-2 flex items-center gap-1.5 text-[10.5px] uppercase tracking-wider text-amber-300/80">
                    <Icon.Search width={10} height={10} /> keyword search, not an answer
                  </p>
                )}
              </div>
              {turn.matches && turn.matches.length > 0 && (
                <ul className="space-y-1.5">
                  {turn.matches.map(({ site, why }) => (
                    <li
                      key={site.key}
                      className="flex items-start gap-3 rounded-xl border border-line bg-panel-2/70 px-3 py-2.5"
                    >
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
              )}
            </div>
          ),
        )}

        {busy && (
          <p className="flex items-center gap-2 text-[12.5px] text-ink-muted">
            <Icon.Sparkles width={13} height={13} className="animate-pulse text-brand" />
            Reading through your library…
          </p>
        )}
        <div ref={endRef} />
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void send(draft);
        }}
        className="flex items-center gap-2 border-t border-line-soft px-5 py-4"
      >
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Find the website where I…"
          className="min-w-0 flex-1 rounded-xl border border-line bg-canvas px-4 py-3 text-[13.5px] text-ink outline-none placeholder:text-ink-faint focus:border-brand"
        />
        <button
          type="submit"
          disabled={busy || !draft.trim()}
          className="flex shrink-0 items-center gap-2 rounded-xl bg-brand px-4 py-3 text-[13px] font-semibold text-white transition hover:bg-brand-2 disabled:opacity-50"
        >
          <Icon.Send width={14} height={14} />
          Ask
        </button>
      </form>
    </div>
  );
}
