"use client";

// ---------------------------------------------------------------------------
// The Bench — in two pieces, because it does two jobs.
//
// BenchDock is the thin strip along the bottom of the Vault. Drafting has to
// be possible without leaving what you are reading, so the dock is a counter
// and a warning light and nothing else. The warning light is what earns it:
// it counts the CONTRADICTIONS between what has been drafted, which is the
// mistake that actually happens. Nobody forgets a feature; people combine a
// drawdown ceiling with a loss-doubling sizer and find out in live trading.
//
// BenchStudio is the room. It used to be a sheet that unfolded over the table,
// which made the one place you assemble a bot feel like a drawer. Composing is
// the whole point of keeping any of this, so it gets its own studio.
// ---------------------------------------------------------------------------

import { useMemo, useState } from "react";
import { detectConflicts } from "@/lib/ea-world/conflicts";
import { buildPrompt } from "@/lib/ea-world/buildPrompt";
import { STRATEGY_LABEL } from "@/lib/ea-world/strategies";
import { categoryDef, hues, RISK_HUE } from "@/lib/ea-world/categories";
import type { Bot, Draft, Feature, Idea } from "@/lib/ea-world/types";
import { CodeBlock, CopyButton } from "./CodeBlock";
import { CatIcon, Chip, Dots, StatTile } from "./Bits";

/** Resolve the drafted ids against the vault, dropping anything deleted. */
function usePicked(draft: Draft, features: Feature[], bots: Bot[], ideas: Idea[]) {
  return useMemo(
    () => ({
      features: draft.featureIds
        .map((id) => features.find((f) => f.id === id))
        .filter((x): x is Feature => Boolean(x)),
      bots: draft.botIds.map((id) => bots.find((b) => b.id === id)).filter((x): x is Bot => Boolean(x)),
      ideas: draft.ideaIds.map((id) => ideas.find((i) => i.id === id)).filter((x): x is Idea => Boolean(x)),
    }),
    [draft, features, bots, ideas],
  );
}

// --- the dock ---------------------------------------------------------------

export function BenchDock({
  draft,
  features,
  onOpen,
  onClear,
}: {
  draft: Draft;
  features: Feature[];
  onOpen: () => void;
  onClear: () => void;
}) {
  const picked = draft.featureIds
    .map((id) => features.find((f) => f.id === id))
    .filter((x): x is Feature => Boolean(x));
  const total = draft.featureIds.length + draft.botIds.length + draft.ideaIds.length;
  const conflicts = useMemo(() => detectConflicts(picked), [picked]);

  return (
    <div className="eaw-bench flex shrink-0 items-center gap-3 border-t border-line px-3 py-2">
      <button
        onClick={onOpen}
        className="flex items-center gap-2 text-[12px] font-semibold text-ink transition hover:text-[color:var(--eaw-accent)]"
      >
        <span>Build bench</span>
        {/* The key remounts the number, which replays the pulse — the dock is
            at the bottom and a silent change here is a change nobody sees. */}
        <span
          key={total}
          className="eaw-pop rounded bg-elevated px-1.5 py-px font-mono text-[11px] tabular-nums text-ink"
        >
          {total}
        </span>
      </button>

      <span className="hidden font-mono text-[11px] tabular-nums text-ink-faint sm:inline">
        {draft.featureIds.length}F · {draft.botIds.length}B · {draft.ideaIds.length}I
      </span>

      {conflicts.length > 0 && (
        <button
          onClick={onOpen}
          className="flex items-center gap-1.5 rounded border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 font-mono text-[10.5px] uppercase tracking-wide text-amber-400 transition hover:border-amber-400"
        >
          <span className="h-[6px] w-[6px] rounded-full bg-amber-400" aria-hidden />
          {conflicts.length} contradiction{conflicts.length === 1 ? "" : "s"}
        </button>
      )}

      <div className="ml-auto flex items-center gap-2">
        {total > 0 && (
          <button
            onClick={onClear}
            className="text-[11px] text-ink-faint underline-offset-2 transition hover:text-red-400 hover:underline"
          >
            Clear
          </button>
        )}
        <button
          onClick={onOpen}
          className="rounded border border-line px-2 py-0.5 font-mono text-[10px] uppercase tracking-wide text-ink-faint transition hover:border-ink-faint hover:text-ink"
        >
          Open bench →
        </button>
      </div>
    </div>
  );
}

// --- the room ---------------------------------------------------------------

export function BenchStudio({
  draft,
  features,
  bots,
  ideas,
  onGoal,
  onDrop,
  onClear,
  onGoVault,
}: {
  draft: Draft;
  features: Feature[];
  bots: Bot[];
  ideas: Idea[];
  onGoal: (goal: string) => void;
  onDrop: (kind: "featureIds" | "botIds" | "ideaIds", id: string) => void;
  onClear: () => void;
  onGoVault: () => void;
}) {
  const picked = usePicked(draft, features, bots, ideas);
  const total = picked.features.length + picked.bots.length + picked.ideas.length;
  const conflicts = useMemo(() => detectConflicts(picked.features), [picked.features]);
  const prompt = useMemo(
    () => buildPrompt({ goal: draft.goal, features: picked.features, bots: picked.bots, ideas: picked.ideas }),
    [draft.goal, picked],
  );

  const hazards = picked.features.filter((f) => f.risk === "hazard").length;
  const withCode = picked.features.filter((f) => f.kind === "code").length;

  const download = () => {
    const blob = new Blob([prompt], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "ea-build-prompt.md";
    a.click();
    URL.revokeObjectURL(url);
  };

  if (total === 0) {
    return (
      <div className="flex min-h-0 flex-1 items-center justify-center p-6">
        <div className="max-w-[46ch] text-center">
          <div className="eaw-empty-mark mx-auto mb-3" aria-hidden />
          <h2 className="text-[15px] font-semibold text-ink">The bench is empty</h2>
          <p className="mt-1.5 text-[12.5px] leading-relaxed text-ink-muted">
            Go to the Vault and hit <span className="font-mono text-ink">+</span> on any feature, bot or
            idea. They land here, and the bench checks what you have picked against itself before any
            code gets written.
          </p>
          <button
            onClick={onGoVault}
            className="mt-4 rounded px-3 py-1.5 text-[12px] font-medium text-white transition"
            style={{ background: "var(--eaw-accent)" }}
          >
            Open the Vault →
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-0 flex-1 overflow-auto">
      <div className="flex gap-2 overflow-x-auto px-3 py-2">
        <StatTile label="Drafted" value={total} sub={`${picked.features.length} features`} />
        <StatTile label="With code" value={withCode} sub={`${picked.features.length - withCode} spec only`} />
        <StatTile
          label="Contradictions"
          value={conflicts.length}
          hue={38}
          alert={conflicts.length > 0}
          sub={conflicts.length ? "resolve before building" : "nothing fighting"}
        />
        <StatTile label="Hazards" value={hazards} hue={2} alert={hazards > 0} sub="features that add risk" />
        <StatTile label="Prompt" value={`${(prompt.length / 1000).toFixed(1)}k`} sub="characters out" />
      </div>

      <div className="grid gap-4 px-3 pb-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
        {/* left: what is drafted */}
        <div className="min-w-0">
          <label className="block">
            <span className="mb-1 block text-[10.5px] font-medium uppercase tracking-wide text-ink-muted">
              The bot being built
            </span>
            <textarea
              value={draft.goal}
              onChange={(e) => onGoal(e.target.value)}
              rows={3}
              placeholder="XAUUSD, 0.02 fixed lot, hedging account, left running — lower drawdown first, profit second."
              className="w-full resize-y rounded-md border border-line bg-canvas px-2.5 py-2 text-[12.5px] leading-relaxed text-ink outline-none placeholder:text-ink-faint focus:border-[color:var(--eaw-accent)]"
            />
          </label>

          {conflicts.length > 0 && (
            <div className="mt-4 space-y-2">
              <div className="flex items-center gap-2">
                <span className="text-[10.5px] font-medium uppercase tracking-wide text-amber-400">
                  Resolve before writing code
                </span>
                <span className="font-mono text-[10px] tabular-nums text-ink-faint">{conflicts.length}</span>
              </div>
              {conflicts.map((c) => (
                <div key={c.rule.id} className="rounded-md border border-amber-500/30 bg-amber-500/[0.06] p-2.5">
                  <div className="font-mono text-[11px] uppercase tracking-wide text-amber-400">
                    {c.rule.a} vs {c.rule.b}
                  </div>
                  <div className="mt-1 font-mono text-[10.5px] text-ink-faint">
                    {c.left.map((f) => f.title).join(", ")} — against — {c.right.map((f) => f.title).join(", ")}
                  </div>
                  <p className="mt-1.5 text-[12px] leading-relaxed text-ink-muted">{c.rule.why}</p>
                  <p className="mt-1.5 text-[12px] leading-relaxed text-ink">
                    <span className="text-ink-faint">The reconciling move — </span>
                    {c.rule.resolve}
                  </p>
                </div>
              ))}
            </div>
          )}

          <div className="mt-4 space-y-3">
            <FeatureList rows={picked.features} onDrop={(id) => onDrop("featureIds", id)} />
            <PlainList
              label="Reference bots"
              rows={picked.bots.map((b) => ({ id: b.id, text: b.name, note: STRATEGY_LABEL[b.strategy] }))}
              onDrop={(id) => onDrop("botIds", id)}
            />
            <PlainList
              label="Open ideas"
              rows={picked.ideas.map((i) => ({ id: i.id, text: i.title, note: i.stage }))}
              onDrop={(id) => onDrop("ideaIds", id)}
            />
            <div className="flex gap-3">
              <button
                onClick={onGoVault}
                className="text-[11.5px] text-ink-muted underline-offset-2 transition hover:text-ink hover:underline"
              >
                Add more from the Vault
              </button>
              <button
                onClick={onClear}
                className="text-[11.5px] text-ink-faint underline-offset-2 transition hover:text-red-400 hover:underline"
              >
                Clear the bench
              </button>
            </div>
          </div>
        </div>

        {/* right: what comes out */}
        <div className="min-w-0">
          <div className="mb-1 flex items-center gap-2">
            <span className="text-[10.5px] font-medium uppercase tracking-wide text-ink-muted">
              The build prompt
            </span>
            <div className="ml-auto flex gap-2">
              <CopyButton text={prompt} />
              <button
                onClick={download}
                className="rounded border border-line px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-wide text-ink-faint transition hover:border-ink-faint hover:text-ink"
              >
                .md
              </button>
            </div>
          </div>
          <CodeBlock code={prompt} lang="text" title="ea-build-prompt.md" maxHeight={620} />
          <p className="mt-1.5 text-[11px] leading-relaxed text-ink-faint">
            Governing rules first, risk floor second, entries third, management last — the order is the
            instruction. Contradictions are printed at the top so they get resolved on purpose rather
            than by whichever check happens to run second.
          </p>
        </div>
      </div>
    </div>
  );
}

/** Drafted features, carrying the category colour they wear in the Vault. */
function FeatureList({ rows, onDrop }: { rows: Feature[]; onDrop: (id: string) => void }) {
  if (rows.length === 0) return null;
  return (
    <div>
      <div className="mb-1 text-[10.5px] font-medium uppercase tracking-wide text-ink-muted">
        Features <span className="font-mono tabular-nums text-ink-faint">{rows.length}</span>
      </div>
      <ul className="divide-y divide-line-soft overflow-hidden rounded-md border border-line">
        {rows.map((f) => {
          const cat = categoryDef(f.category);
          return (
            <li key={f.id} className="flex items-center gap-2 px-2 py-1.5" style={{ boxShadow: `inset 2px 0 0 0 ${hues(cat.hue).edge}` }}>
              <CatIcon icon={cat.icon} hue={cat.hue} size={16} />
              <span className="min-w-0 flex-1 truncate text-[12px] text-ink">{f.title}</span>
              <Dots n={f.rating} hue={cat.hue} />
              {f.risk !== "safe" && <Chip hue={RISK_HUE[f.risk]}>{f.risk}</Chip>}
              <button
                onClick={() => onDrop(f.id)}
                aria-label={`Remove ${f.title} from the bench`}
                className="shrink-0 rounded px-1 font-mono text-[12px] text-ink-faint transition hover:bg-elevated hover:text-red-400"
              >
                ×
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function PlainList({
  label,
  rows,
  onDrop,
}: {
  label: string;
  rows: { id: string; text: string; note: string }[];
  onDrop: (id: string) => void;
}) {
  if (rows.length === 0) return null;
  return (
    <div>
      <div className="mb-1 text-[10.5px] font-medium uppercase tracking-wide text-ink-muted">
        {label} <span className="font-mono tabular-nums text-ink-faint">{rows.length}</span>
      </div>
      <ul className="divide-y divide-line-soft rounded-md border border-line">
        {rows.map((r) => (
          <li key={r.id} className="flex items-center gap-2 px-2 py-1.5">
            <span className="min-w-0 flex-1 truncate text-[12px] text-ink">{r.text}</span>
            <span className="shrink-0 font-mono text-[10px] uppercase tracking-wide text-ink-faint">
              {r.note}
            </span>
            <button
              onClick={() => onDrop(r.id)}
              aria-label={`Remove ${r.text} from the bench`}
              className="shrink-0 rounded px-1 font-mono text-[12px] text-ink-faint transition hover:bg-elevated hover:text-red-400"
            >
              ×
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Kept for the unused-export check: the dock is the only other entry point. */
export type { Draft };
