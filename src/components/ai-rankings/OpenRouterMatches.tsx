"use client";

// ---------------------------------------------------------------------------
// AI Rankings — what the OWNER'S OWN SEARCH BOX finds on OpenRouter.
//
// The owner typed "qwen3.5" into the search box at the top of the page, got
// nothing, and concluded the site was not connected to OpenRouter. It was:
// the catalogue, the matching and the one-click add all worked — behind a
// button they never found, while the box they DID use searched only the
// models already on the board.
//
// So the search box reaches both. Board hits stay where they were; anything
// OpenRouter serves that is not on the board yet appears right underneath,
// with the price and the context window already measured and one button to
// put it on the chart. That is the ask, in the owner's words: "i want to
// search and it shows it and i can just click it to add it to my chart."
//
// The catalogue is fetched once, the first time a query is typed, and then
// filtered in the browser — so every later keystroke is instant.
// ---------------------------------------------------------------------------

import { useEffect, useMemo, useState } from "react";
import { reportCaught } from "@/lib/site-errors/client";
import { Icon } from "@/components/icons";
import { categoryForOrModel, searchOrModels, type OrModel } from "@/lib/ai-rankings/openrouter";
import { CATEGORIES } from "@/lib/ai-rankings/leaderboard";

type Row = OrModel & { onBoard: boolean; textOnly: boolean };

const SHOWN = 6;

const price = (v: number | null): string => {
  if (v === null) return "—";
  if (v === 0) return "$0";
  return v < 1 ? `$${v.toFixed(3)}` : `$${v.toFixed(2)}`;
};

const ctxOf = (n: number | null): string => {
  if (!n) return "—";
  return n >= 1_000_000 ? `${(n / 1_000_000).toFixed(n % 1_000_000 ? 1 : 0)}M` : `${Math.round(n / 1000)}k`;
};

const labelOf = (id: string): string => CATEGORIES.find((c) => c.id === id)?.label ?? id;

export function OpenRouterMatches({
  query,
  onAdded,
  onSeeAll,
}: {
  query: string;
  onAdded: () => void;
  onSeeAll: () => void;
}) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [flash, setFlash] = useState("");
  const [added, setAdded] = useState<Set<string>>(new Set());
  const [all, setAll] = useState(false);

  const q = query.trim();

  // One fetch, the first time the owner types. Not on mount: a visitor who
  // never searches should not pay for 490 models they will not see.
  useEffect(() => {
    if (q.length < 2 || rows || error) return;
    let alive = true;
    void (async () => {
      try {
        const res = await fetch("/api/ai-rankings/openrouter", { cache: "no-store" });
        const json = (await res.json()) as { models?: Row[]; error?: string };
        if (!alive) return;
        if (!res.ok || json.error) throw new Error(json.error || "OpenRouter couldn't be read.");
        setRows(json.models ?? []);
      } catch (err) {
        reportCaught(err, "ai-rankings/openrouter-inline");
        if (alive) setError("OpenRouter couldn't be reached just now.");
      }
    })();
    return () => {
      alive = false;
    };
  }, [q, rows, error]);

  const hits = useMemo(() => {
    if (!rows || q.length < 2) return [];
    return searchOrModels(rows.filter((m) => !m.onBoard && !added.has(m.id)), q, 60) as Row[];
  }, [rows, q, added]);

  const add = async (m: Row) => {
    setBusy(m.id);
    setFlash("");
    const category = categoryForOrModel(m);
    try {
      const res = await fetch("/api/ai-rankings/openrouter", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ id: m.id, category }),
      });
      const json = (await res.json()) as { message?: string; error?: string };
      if (!res.ok || json.error) throw new Error(json.error || "That didn't work.");
      setFlash(`${m.name} added to ${labelOf(category)}`);
      setAdded((prev) => new Set(prev).add(m.id));
      onAdded();
    } catch (err) {
      reportCaught(err, "ai-rankings/openrouter-inline-add");
      setFlash(err instanceof Error ? err.message : "That didn't work.");
    } finally {
      setBusy(null);
    }
  };

  if (q.length < 2) return null;

  // A failure here never blocks the board: it says so quietly and offers the
  // full panel, which fetches again.
  if (error) {
    return (
      <section className="mb-6 rounded-[12px] border border-line bg-panel px-4 py-3">
        <p className="text-[13px] text-ink">{error}</p>
        <button onClick={onSeeAll} className="mt-2 min-h-11 rounded-md border border-line px-3 text-[13px] text-ink transition hover:border-ink-faint">
          Open the full OpenRouter search
        </button>
      </section>
    );
  }

  if (!rows) {
    return (
      <section className="mb-6 rounded-[12px] border border-line bg-panel px-4 py-3">
        <p className="text-[13px] text-ink-muted">Looking on OpenRouter for &ldquo;{q}&rdquo;&hellip;</p>
      </section>
    );
  }

  if (hits.length === 0 && added.size === 0) return null;

  const shown = all ? hits.slice(0, 40) : hits.slice(0, SHOWN);

  return (
    <section
      data-component="openrouter-inline-search"
      aria-label="Models found on OpenRouter"
      className="mb-6 overflow-hidden rounded-[12px] border border-brand/40 bg-brand/[0.06]"
    >
      <header className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-brand/25 px-4 py-3">
        <h2 className="text-[15px] font-semibold text-ink">
          Not on your board yet — {hits.length} on OpenRouter
        </h2>
        <p className="text-[13px] text-ink-muted">
          Live from openrouter.ai. Press Add and it lands on the chart with its real price and context window.
        </p>
      </header>

      {flash && (
        <p role="status" className="border-b border-brand/20 bg-brand/10 px-4 py-2 text-[13px] text-ink">{flash}</p>
      )}

      <ul className="divide-y divide-line">
        {shown.map((m) => {
          const cat = categoryForOrModel(m);
          return (
            <li key={m.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
              <div className="min-w-0 flex-1">
                <p className="truncate text-[15px] font-medium text-ink">{m.name}</p>
                <p className="truncate text-[13px] text-ink-muted">
                  {m.vendor} · {m.id}
                </p>
              </div>
              <dl className="flex shrink-0 items-center gap-4 font-mono text-[13px] tabular-nums text-ink-muted">
                <div>
                  <dt className="sr-only">Input price per million tokens</dt>
                  <dd>
                    {price(m.pin)}
                    <span className="text-ink-muted">/M in</span>
                  </dd>
                </div>
                <div>
                  <dt className="sr-only">Context window</dt>
                  <dd>{ctxOf(m.contextLength)}</dd>
                </div>
              </dl>
              <span className="shrink-0 rounded-full border border-line px-2 py-0.5 text-[12px] text-ink-muted">
                {labelOf(cat)}
              </span>
              <button
                onClick={() => void add(m)}
                disabled={busy === m.id}
                className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-md bg-brand-2 px-4 text-[14px] font-semibold text-white transition hover:bg-brand-press active:scale-[0.98] disabled:opacity-60"
              >
                <Icon.Plus width={13} height={13} aria-hidden="true" />
                {busy === m.id ? "Adding…" : "Add to rankings"}
              </button>
            </li>
          );
        })}
      </ul>

      <footer className="flex flex-wrap items-center gap-3 border-t border-brand/25 px-4 py-3">
        {hits.length > shown.length && (
          <button onClick={() => setAll(true)} className="min-h-11 rounded-md border border-line px-3 text-[13px] text-ink transition hover:border-ink-faint">
            Show all {hits.length}
          </button>
        )}
        <button onClick={onSeeAll} className="min-h-11 rounded-md border border-line px-3 text-[13px] text-ink-muted transition hover:border-ink-faint hover:text-ink">
          Full OpenRouter search, with filters
        </button>
      </footer>
    </section>
  );
}
