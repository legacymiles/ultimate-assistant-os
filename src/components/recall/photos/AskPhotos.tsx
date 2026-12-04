"use client";

// ---------------------------------------------------------------------------
// "Show me Thanksgiving pictures with my son."
//
// The one surface where the tags pay for themselves. Two decisions shape it:
//
//   IT SHOWS ITS WORKING. Every result carries the terms that put it there,
//   and the terms are live: hover a result and the reason that matched it
//   lights up; hover a reason and the photos it brought in lift. A list of
//   pictures with no reasoning is indistinguishable from a list of the WRONG
//   pictures — and these are the answers Jarvis repeats out loud.
//
//   IT ADMITS WHAT IT DID NOT UNDERSTAND. A word that is not a person and not
//   an occasion is named back ("I don't know `skiing` yet") with the offer to
//   make it a tag, instead of being quietly dropped — which is what turns a
//   vocabulary that is wrong about somebody's life into one that grows.
//
// No model is called. The words that matter are a closed set, so matching them
// is a loop: instant, free, and identical on a device with no keys set.
// ---------------------------------------------------------------------------

import { useMemo, useState } from "react";
import { Icon } from "../../icons";
import type { Item } from "@/lib/recall/types";
import { ask, saidBack, type Answer, type AskPerson, type Term } from "@/lib/recall/photos/ask";
import { vocabulary } from "@/lib/recall/photos/occasions";

const EXAMPLES = ["thanksgiving", "birthday with my son", "basketball", "beach vacation"];

export function AskPhotos({
  items,
  people,
  onOpenItem,
}: {
  items: Item[];
  people: AskPerson[];
  onOpenItem: (item: Item) => void;
}) {
  const [q, setQ] = useState("");
  const [lit, setLit] = useState<string | null>(null);

  const vocab = useMemo(() => {
    const used = new Set<string>();
    for (const it of items) for (const t of it.tags ?? []) used.add(t);
    return vocabulary([...used]);
  }, [items]);

  const result = useMemo(() => (q.trim() ? ask(q, items, people, vocab) : null), [q, items, people, vocab]);
  const shown = result ? (result.hits.length ? result.hits : result.near) : [];
  const termKey = (t: Term) => `${t.kind}:${t.key}`;

  return (
    <section className="mb-2.5" data-standout="ask-photos">
      <div className="flex items-center gap-2 rounded-xl border border-line bg-canvas px-2.5 py-2">
        <Icon.Search width={14} height={14} className="shrink-0 text-ink-faint" />
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Ask your photos — thanksgiving with my son…"
          aria-label="Ask your photos a question"
          className="min-w-0 flex-1 bg-transparent text-[12.5px] text-ink outline-none placeholder:text-ink-faint"
        />
        {q && (
          <button onClick={() => setQ("")} className="shrink-0 text-[11px] text-ink-faint transition hover:text-ink">
            Clear
          </button>
        )}
      </div>

      {!q && (
        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] text-ink-faint">Try</span>
          {EXAMPLES.map((e) => (
            <button
              key={e}
              onClick={() => setQ(e)}
              className="rounded-full border border-line px-1.5 py-0.5 text-[10.5px] text-ink-muted transition hover:border-brand/50 hover:text-ink"
            >
              {e}
            </button>
          ))}
        </div>
      )}

      {result && (
        <div className="mt-2 rounded-xl border border-line bg-canvas p-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="min-w-0 flex-1 text-[12px] font-semibold text-ink">{saidBack(result)}</span>
            {/* The "because" row: the whole question, as the parts it matched on. */}
            <span className="flex flex-wrap gap-1">
              {result.question.terms.map((t) => (
                <button
                  key={termKey(t)}
                  onMouseEnter={() => setLit(termKey(t))}
                  onMouseLeave={() => setLit(null)}
                  onFocus={() => setLit(termKey(t))}
                  onBlur={() => setLit(null)}
                  title={t.kind === "person" ? `Photos of ${t.label}` : `Photos tagged ${t.label}`}
                  className={
                    "rounded-full border px-1.5 py-0.5 text-[10.5px] font-semibold transition " +
                    (t.kind === "person"
                      ? "border-brand/50 bg-brand/15 text-ink"
                      : "border-amber-400/50 bg-amber-400/15 text-amber-100")
                  }
                >
                  {t.label}
                </button>
              ))}
            </span>
          </div>

          {result.question.unknown.length > 0 && (
            <p className="mt-1.5 text-[11px] leading-relaxed text-ink-faint">
              I don&apos;t know{" "}
              {result.question.unknown.map((w, i) => (
                <span key={w}>
                  {i > 0 && ", "}
                  <span className="text-ink-muted">&ldquo;{w}&rdquo;</span>
                </span>
              ))}{" "}
              yet — tag a photo with it once and I will from then on.
            </p>
          )}

          {!result.hits.length && result.near.length > 0 && (
            <p className="mt-1.5 text-[11px] text-ink-faint">
              Nothing matched all of it, so these matched part of it.
            </p>
          )}

          {shown.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-2">
              {shown.slice(0, 48).map((a) => (
                <Hit key={a.item.id} answer={a} lit={lit} termKey={termKey} onOpen={() => onOpenItem(a.item)} />
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}

function Hit({
  answer,
  lit,
  termKey,
  onOpen,
}: {
  answer: Answer;
  lit: string | null;
  termKey: (t: Term) => string;
  onOpen: () => void;
}) {
  const { item, because } = answer;
  // Lifted when the reason being hovered is one of this photo's own reasons.
  const raised = lit !== null && because.some((t) => termKey(t) === lit);
  const dimmed = lit !== null && !raised;

  return (
    <button
      onClick={onOpen}
      title={`${item.title} — ${because.map((t) => t.label).join(" + ")}`}
      className={
        "w-[86px] text-left transition duration-150 " +
        (raised ? "-translate-y-1" : "") +
        (dimmed ? " opacity-40" : "")
      }
    >
      <span
        className={
          "block overflow-hidden rounded-lg border transition " +
          (raised ? "border-brand/70" : "border-line")
        }
      >
        {item.attachment?.url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={item.attachment.url} alt="" loading="lazy" className="aspect-square w-full object-cover" />
        ) : (
          <span className="flex aspect-square w-full items-center justify-center bg-panel-2 text-ink-faint">
            <Icon.Image width={16} height={16} />
          </span>
        )}
      </span>
      <span className="mt-1 block truncate text-[10px] leading-tight text-ink-faint">
        {because.map((t) => t.label).join(" · ")}
      </span>
    </button>
  );
}
