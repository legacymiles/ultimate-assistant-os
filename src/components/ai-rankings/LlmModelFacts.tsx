"use client";

// ---------------------------------------------------------------------------
// One model, everything OpenRouter knows about it.
//
// This is what a dot opens into, and the owner's ask decides its running
// order: "when i click it i can see the date it was released on openrouter".
// So the listing date is the FIRST block, before price and before scores —
// along with the caveat that it is OpenRouter's listing date and not the
// maker's announcement, because those differ by days and printing one as the
// other would be inventing a fact on a sheet whose whole claim is that
// nothing on it was invented.
// ---------------------------------------------------------------------------

import type { ReactNode } from "react";
import { Icon } from "../icons";
import { FREE_INK, PAID_INK, listedOn, money, tokens } from "./LlmScatter";
import { METRICS, metricOf } from "@/lib/llm-graph/metrics";
import { FRESH_DAYS, OUTPUT_SHARE } from "@/lib/llm-graph/normalize";
import type { LlmPoint } from "@/lib/llm-graph/types";

const IN_PCT = Math.round((1 - OUTPUT_SHARE) * 100);
const OUT_PCT = Math.round(OUTPUT_SHARE * 100);

function Head({ children }: { children: ReactNode }) {
  return (
    <h3 className="mt-7 text-[15px] font-semibold uppercase tracking-wider text-ink-faint">{children}</h3>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-b border-white/5 py-2.5">
      <dt className="text-[15px] text-ink-muted">{label}</dt>
      <dd className="text-right text-[15px] font-medium text-ink">{children}</dd>
    </div>
  );
}

export function LlmModelFacts({
  p,
  metric,
  best,
}: {
  p: LlmPoint;
  metric: string;
  best: boolean;
}) {
  const m = metricOf(metric);
  const ink = p.tier === "free" ? FREE_INK : PAID_INK;
  const scored = METRICS.filter((x) => p.metrics[x.id] !== undefined);

  return (
    <div className="px-5 pb-12 pt-2">
      <p className="text-[15px] font-medium" style={{ color: ink }}>
        {p.tier === "free" ? "Free to use" : "Paid"}
        <span className="text-ink-muted">
          {[p.openWeights && "Open weights", p.ageDays <= FRESH_DAYS && "New", best && "Best value"]
            .filter(Boolean)
            .map((f) => ` · ${f}`)
            .join("")}
        </span>
      </p>
      <h2 className="mt-1.5 text-[clamp(1.75rem,3vw,2.5rem)] font-light leading-tight tracking-[-0.02em] text-ink">
        {p.name}
      </h2>
      <p className="mt-1 font-mono text-[15px] text-ink-faint">{p.id}</p>
      {p.blurb && <p className="mt-4 text-[17px] leading-relaxed text-ink-muted">{p.blurb}</p>}

      <Head>Listed on OpenRouter</Head>
      <dl className="mt-1">
        <Row label="Date it appeared">
          <span className="tabular-nums">{listedOn(p.listedAt)}</span>
        </Row>
        <Row label="That was">
          {p.ageDays === 0 ? "today" : `${p.ageDays} ${p.ageDays === 1 ? "day" : "days"} ago`}
        </Row>
        {p.cutoff && <Row label="Training cutoff">{p.cutoff}</Row>}
      </dl>
      <p className="mt-2 text-[15px] leading-snug text-ink-faint">
        This is the day OpenRouter began serving it — the date OpenRouter publishes. A maker&apos;s own
        announcement is usually a little earlier, and this sheet does not print a date it has not got.
      </p>

      <Head>Price</Head>
      <dl className="mt-1">
        <Row label="Input, per million tokens">
          <span className="tabular-nums" style={{ color: ink }}>
            {money(p.priceIn)}
          </span>
        </Row>
        <Row label="Output, per million tokens">
          <span className="tabular-nums" style={{ color: ink }}>
            {money(p.priceOut)}
          </span>
        </Row>
        <Row label={`Blended ${IN_PCT}:${OUT_PCT} — where the graph puts it`}>
          <span className="tabular-nums">{money(p.blended)}</span>
        </Row>
      </dl>

      <Head>Scores</Head>
      {scored.length ? (
        <dl className="mt-1">
          {scored.map((x) => (
            <Row key={x.id} label={`${x.short} — ${x.source}`}>
              <span className={x.id === metric ? "tabular-nums text-ink" : "tabular-nums text-ink-muted"}>
                {p.metrics[x.id]}
                <span className="text-ink-faint">{x.unit === "elo" ? " Elo" : " /100"}</span>
              </span>
            </Row>
          ))}
        </dl>
      ) : (
        <p className="mt-1 text-[15px] leading-relaxed text-ink-muted">
          Nobody has published a score for this one yet. That is why it is off the graph rather than at
          the bottom of it — unmeasured is not the same as bad.
        </p>
      )}

      {p.arenas.length > 0 && (
        <>
          <Head>Design Arena, by what it was asked for</Head>
          <dl className="mt-1">
            {p.arenas.slice(0, 10).map((a) => (
              <Row key={`${a.arena}-${a.category}`} label={`${a.category} · ${a.arena}`}>
                <span className="tabular-nums">
                  {a.elo} Elo
                  {a.rank !== null && <span className="text-ink-muted"> · #{a.rank}</span>}
                  {a.winRate !== null && <span className="text-ink-faint"> · {a.winRate}% wins</span>}
                </span>
              </Row>
            ))}
          </dl>
          {p.arenas.length > 10 && (
            <p className="mt-2 text-[15px] text-ink-faint">and {p.arenas.length - 10} more categories</p>
          )}
        </>
      )}

      <Head>What it is</Head>
      <dl className="mt-1">
        <Row label="Maker">{p.vendor}</Row>
        <Row label="Context window">
          <span className="tabular-nums">{tokens(p.context)} tokens</span>
        </Row>
        {p.maxOutput !== null && (
          <Row label="Most it will write back">
            <span className="tabular-nums">{tokens(p.maxOutput)} tokens</span>
          </Row>
        )}
        <Row label="Reads">{p.inputs.join(", ") || "text"}</Row>
        <Row label="Thinks before answering">
          {p.reasoning === "always" ? "Always" : p.reasoning === "optional" ? "Optional" : "No"}
        </Row>
        <Row label="Weights published">{p.openWeights ? "Yes" : "No"}</Row>
        <Row label="Prompts filtered">{p.moderated ? "Yes, by the top provider" : "No"}</Row>
        {p.variant !== "standard" && (
          <Row label="This listing">
            {p.variant === "free"
              ? "The free tier of this model"
              : p.variant === "batch"
                ? "Batch pricing — the same weights, cheaper and slower"
                : "A routing variant"}
          </Row>
        )}
      </dl>

      <div className="mt-7 flex flex-wrap gap-2.5">
        <a
          href={p.url}
          target="_blank"
          rel="noreferrer"
          data-primary
          className="inline-flex min-h-14 min-w-[180px] items-center justify-center gap-2 rounded-[12px] bg-brand-2 px-6 text-[17px] font-semibold text-white transition hover:bg-brand-press active:scale-[0.98]"
        >
          Open on OpenRouter
          <Icon.Launch width={16} height={16} aria-hidden="true" />
        </a>
        {p.huggingFace && (
          <a
            href={`https://huggingface.co/${p.huggingFace}`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex min-h-14 items-center justify-center gap-2 rounded-[12px] border border-white/10 px-5 text-[17px] text-ink transition hover:bg-white/[0.075]"
          >
            Weights on Hugging Face
            <Icon.Launch width={16} height={16} aria-hidden="true" />
          </a>
        )}
      </div>
      <p className="mt-3 text-[15px] leading-snug text-ink-faint">
        Both open in a new tab. Every number on this sheet is published by OpenRouter or {m.source};
        none of it was typed in by hand, and none of it is stored here.
      </p>
    </div>
  );
}
