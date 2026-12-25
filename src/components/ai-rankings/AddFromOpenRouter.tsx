"use client";

// ---------------------------------------------------------------------------
// AI Rankings — Add a model, from OpenRouter.
//
// "I should be able to add models more quickly … I want to search and it shows
// it and I can just click it to add it to my chart."
//
// So: the whole OpenRouter catalogue is fetched once (about 490 models) and
// filtered in the browser. Every keystroke is instant because there is no round
// trip per keystroke — one request when the panel opens, and that is all.
//
// A clicked model arrives MEASURED, not blank: its price per million and its
// context window come straight from the catalogue and are marked as
// OpenRouter's, so the daily refresh may keep them current and a number the
// owner later types by hand is never overwritten by it.
//
// The text-only rule does NOT apply here. Search shows every model OpenRouter
// serves, image and video ones included, because this is the owner clicking —
// the rule only governs what gets added WITHOUT being asked.
// ---------------------------------------------------------------------------

import { reportCaught } from "@/lib/site-errors/client";
import { useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "@/components/icons";
import { searchOrModels, type OrModel } from "@/lib/ai-rankings/openrouter";
import { CATEGORIES } from "@/lib/ai-rankings/leaderboard";
import { SlideOver } from "./parts";

type Row = OrModel & { onBoard: boolean; textOnly: boolean };

type Only = "all" | "text" | "free" | "open" | "new";

const ONLY: { id: Only; label: string; hint: string }[] = [
  { id: "all", label: "All", hint: "every model OpenRouter serves" },
  { id: "text", label: "Language", hint: "text in, text out" },
  { id: "free", label: "Free", hint: "has a $0 endpoint" },
  { id: "open", label: "Open weights", hint: "you can download it" },
  { id: "new", label: "Not on my board", hint: "models you haven't added" },
];

function keep(m: Row, only: Only): boolean {
  if (only === "text") return m.textOnly;
  if (only === "free") return m.free;
  if (only === "open") return m.openWeights;
  if (only === "new") return !m.onBoard;
  return true;
}

const price = (v: number | null): string => {
  if (v === null) return "—";
  if (v === 0) return "$0";
  return v < 1 ? `$${v.toFixed(3).replace(/0+$/, "").replace(/\.$/, "")}` : `$${v.toFixed(2).replace(/\.00$/, "")}`;
};

const ctxOf = (n: number | null): string => {
  if (!n) return "—";
  return n >= 1_000_000 ? `${(n / 1_000_000).toFixed(n % 1_000_000 ? 1 : 0)}M` : `${Math.round(n / 1000)}k`;
};

export function AddFromOpenRouter({
  open,
  onClose,
  onAdded,
}: {
  open: boolean;
  onClose: () => void;
  onAdded?: () => void;
}) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [only, setOnly] = useState<Only>("new");
  const [category, setCategory] = useState("llm");
  const [busy, setBusy] = useState<string | null>(null);
  const [flash, setFlash] = useState("");
  const [justAdded, setJustAdded] = useState<Set<string>>(new Set());
  const [canEdit, setCanEdit] = useState(true);
  const box = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open || rows) return;
    let alive = true;
    void (async () => {
      try {
        const res = await fetch("/api/ai-rankings/openrouter", { cache: "no-store" });
        const json = (await res.json()) as { models?: Row[]; canEdit?: boolean; error?: string };
        if (!alive) return;
        if (!res.ok || json.error) throw new Error(json.error || "OpenRouter couldn't be read.");
        setRows(json.models ?? []);
        setCanEdit(json.canEdit !== false);
        setError("");
      } catch (err) {
        reportCaught(err, "ai-rankings/openrouter-list");
        if (alive) setError(err instanceof Error ? err.message : "OpenRouter couldn't be read.");
      }
    })();
    return () => {
      alive = false;
    };
  }, [open, rows]);

  useEffect(() => {
    if (open) setTimeout(() => box.current?.focus(), 60);
  }, [open]);

  const hits = useMemo(() => {
    if (!rows) return [];
    const pool = rows.filter((m) => keep(m, only));
    return searchOrModels(pool, query, 60) as Row[];
  }, [rows, query, only]);

  const add = async (m: Row) => {
    setBusy(m.id);
    setFlash("");
    try {
      const res = await fetch("/api/ai-rankings/openrouter", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ id: m.id, category }),
      });
      const json = (await res.json()) as { message?: string; error?: string };
      if (!res.ok || json.error) throw new Error(json.error || "That didn't work.");
      setFlash(json.message ?? `${m.name} added`);
      setJustAdded((prev) => new Set(prev).add(m.id));
      onAdded?.();
    } catch (err) {
      reportCaught(err, "ai-rankings/openrouter-add");
      setFlash(err instanceof Error ? err.message : "That didn't work.");
    } finally {
      setBusy(null);
    }
  };

  return (
    <SlideOver open={open} onClose={onClose} label="Add a model from OpenRouter" wide>
      <header className="shrink-0 border-b border-line px-5 py-4">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="text-[21px] font-bold leading-tight tracking-[-0.01em] text-ink">Add a model</h2>
            <p className="mt-1 text-[12.5px] leading-relaxed text-ink-muted">
              Search every model on OpenRouter — {rows ? rows.length : "…"} of them, live. Click one and it lands on your
              board with its real price and context window.
            </p>
          </div>
          <button
            onClick={onClose}
            aria-label="Close"
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-line text-ink-muted hover:text-ink"
          >
            <Icon.Close width={15} height={15} aria-hidden="true" />
          </button>
        </div>

        <div className="relative mt-4">
          <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-faint">
            <Icon.Search width={15} height={15} aria-hidden="true" />
          </span>
          <input
            ref={box}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Type a model… gemini, qwen, deepseek, free"
            aria-label="Search OpenRouter models"
            className="min-h-12 w-full rounded-[12px] border border-line bg-panel pl-10 pr-3 text-[15px] text-ink placeholder:text-ink-faint focus:border-brand focus:outline-none"
          />
        </div>

        <div className="mt-3 flex flex-wrap gap-1.5">
          {ONLY.map((o) => (
            <button
              key={o.id}
              onClick={() => setOnly(o.id)}
              aria-pressed={only === o.id}
              title={o.hint}
              className={`inline-flex min-h-9 items-center rounded-full border px-3 text-[12px] font-bold transition ${
                only === o.id ? "border-transparent bg-brand text-white" : "border-line bg-panel text-ink-muted hover:text-ink"
              }`}
            >
              {o.label}
            </button>
          ))}
        </div>

        <label className="mt-3 flex items-center gap-2 text-[12px] font-semibold text-ink-muted">
          File it under
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="min-h-9 rounded-md border border-line bg-panel px-2 text-[12.5px] text-ink focus:border-brand"
          >
            {CATEGORIES.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </select>
        </label>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {error && (
          <div className="px-5 py-8 text-center">
            <p className="text-[14px] text-ink">OpenRouter didn&apos;t answer</p>
            <p className="mx-auto mt-1 max-w-[42ch] text-[12.5px] text-ink-muted">{error}</p>
            <button
              onClick={() => setRows(null)}
              className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-full border border-brand/60 bg-brand/15 px-5 text-[13px] font-bold text-ink hover:bg-brand/25"
            >
              <Icon.Refresh width={13} height={13} aria-hidden="true" /> Try again
            </button>
          </div>
        )}

        {!error && !rows && (
          <p role="status" aria-busy="true" className="px-5 py-10 text-center text-[13px] text-ink-muted">
            Reading the OpenRouter catalogue…
          </p>
        )}

        {rows && hits.length === 0 && (
          <p className="px-5 py-10 text-center text-[13px] text-ink-muted">
            Nothing matches {query ? `“${query}”` : "that filter"} on OpenRouter.
          </p>
        )}

        <ul className="divide-y divide-line/60">
          {hits.map((m) => {
            const added = m.onBoard || justAdded.has(m.id);
            return (
              <li key={m.id} className="flex items-start gap-3 px-5 py-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="text-[14.5px] font-bold text-ink">{m.name}</span>
                    <span className="text-[11.5px] text-ink-muted">{m.vendor}</span>
                    {m.free && (
                      <span className="rounded-full border border-emerald-400/40 bg-emerald-400/12 px-1.5 py-px font-mono text-[9.5px] font-bold uppercase tracking-[0.1em] text-emerald-300">
                        free
                      </span>
                    )}
                    {m.openWeights && (
                      <span className="rounded-full border border-violet-400/40 bg-violet-400/12 px-1.5 py-px font-mono text-[9.5px] font-bold uppercase tracking-[0.1em] text-violet-300">
                        open
                      </span>
                    )}
                    {!m.textOnly && (
                      <span
                        title={`Outputs ${m.outputModalities.join(" + ") || "something not stated"} — never added automatically`}
                        className="rounded-full border border-amber-400/40 bg-amber-400/12 px-1.5 py-px font-mono text-[9.5px] font-bold uppercase tracking-[0.1em] text-amber-300"
                      >
                        {m.outputModalities.filter((x) => x !== "text").join("/") || "modality ?"}
                      </span>
                    )}
                  </div>
                  <p className="mt-1 font-mono text-[11px] tabular-nums text-ink-faint">
                    {price(m.pin)} in · {price(m.pout)} out per 1M · {ctxOf(m.contextLength)} context
                    {m.elo ? ` · ${m.elo} Elo` : ""}
                  </p>
                  <p className="mt-0.5 truncate font-mono text-[10.5px] text-ink-faint">{m.id}</p>
                </div>

                {added ? (
                  <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-emerald-400/40 bg-emerald-400/10 px-3 py-1.5 text-[11.5px] font-bold text-emerald-200">
                    <Icon.Check width={11} height={11} aria-hidden="true" /> On your board
                  </span>
                ) : canEdit ? (
                  <button
                    onClick={() => void add(m)}
                    disabled={busy === m.id}
                    className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border border-brand/60 bg-brand/15 px-4 text-[12.5px] font-bold text-ink transition hover:bg-brand/30 disabled:opacity-50"
                  >
                    <Icon.Plus width={12} height={12} aria-hidden="true" /> {busy === m.id ? "Adding…" : "Add"}
                  </button>
                ) : null}
              </li>
            );
          })}
        </ul>
      </div>

      <footer className="shrink-0 border-t border-line px-5 py-3">
        <p className="text-[12px] text-ink-muted">{flash || `${hits.length} shown · prices straight from OpenRouter`}</p>
      </footer>
    </SlideOver>
  );
}
