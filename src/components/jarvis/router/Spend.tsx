"use client";

// ---------------------------------------------------------------------------
// Router › Spend — what the paid models have cost, and which rungs are refusing.
//
// Lifted out of the old single-page Router with its logic intact, because the
// logic was right: every number waits for the ledger rather than showing a
// confident zero, and a rung that is being skipped says so, since "free is
// cheap" and "free is not answering today" look identical otherwise.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useState } from "react";

import { shortModel } from "@/lib/ai/trouble";
import { localDay, money, type SpendCall, type SpendFeed } from "@/lib/jarvis/updates";

interface Report extends SpendFeed {
  countedEver: number;
  note: string;
}

export interface RouterSettings {
  model: string | null;
  router: boolean;
  fallbackModels: string[];
}

export function useRouterSpend() {
  const [report, setReport] = useState<Report | null>(null);
  const [settings, setSettings] = useState<RouterSettings | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(() => {
    fetch("/api/ai/spend", { cache: "no-store" })
      .then((r) => (r.ok ? (r.json() as Promise<Report>) : Promise.reject(new Error(`The ledger answered ${r.status}.`))))
      .then((r) => {
        setReport(r);
        setError("");
      })
      .catch((e: unknown) => setError(e instanceof Error ? e.message : "The ledger could not be read."));
    fetch("/api/ai/status", { cache: "no-store" })
      .then((r) => (r.ok ? (r.json() as Promise<{ settings: RouterSettings }>) : null))
      .then((s) => setSettings(s?.settings ?? null))
      .catch(() => setSettings(null));
  }, []);

  useEffect(load, [load]);

  return { report, settings, setSettings, error, setError, load };
}

export function Spend({
  report,
  settings,
  error,
  onSetRouter,
  saving,
}: {
  report: Report | null;
  settings: RouterSettings | null;
  error: string;
  onSetRouter: (on: boolean) => void;
  saving: boolean;
}) {
  const [showAll, setShowAll] = useState(false);

  const calls = report?.recent ?? [];
  const today = localDay(new Date().toISOString());
  const todays = calls.filter((c) => localDay(c.at) === today);
  const spentToday = todays.reduce((sum, c) => sum + c.cost, 0);
  const freeToday = todays.filter((c) => c.cost === 0 && !c.failed).length;
  const failedToday = todays.filter((c) => c.failed).length;
  const loaded = report !== null;
  const left = report?.account?.remaining;
  const dry = left !== undefined && left <= 0;
  const low = left !== undefined && left > 0 && left <= 2;

  // Which rungs are actually refusing, derived from the calls themselves rather
  // than from a cooldown map this route cannot see. Newest reason wins.
  const benched = new Map<string, { why: string; times: number }>();
  for (const call of calls) {
    for (const s of call.skipped ?? []) {
      const seen = benched.get(s.model);
      benched.set(s.model, { why: s.why, times: (seen?.times ?? 0) + 1 });
    }
  }

  const byModel = new Map<string, { calls: number; cost: number; failed: number }>();
  for (const c of todays) {
    const row = byModel.get(c.model) ?? { calls: 0, cost: 0, failed: 0 };
    row.calls += 1;
    row.cost += c.cost;
    if (c.failed) row.failed += 1;
    byModel.set(c.model, row);
  }
  const models = [...byModel.entries()].sort((a, b) => b[1].cost - a[1].cost || b[1].calls - a[1].calls);
  const shown = showAll ? [...calls].reverse() : [...calls].reverse().slice(0, 12);

  return (
    <>
      <dl className="rt-facts">
        <div className="rt-fact">
          <dt>Spent today</dt>
          <dd>{loaded ? money(spentToday) : <small>—</small>}</dd>
        </div>
        <div className="rt-fact">
          <dt>Calls today</dt>
          <dd>
            {loaded ? (
              <>
                {todays.length}
                <small>
                  {" "}
                  · {freeToday} free{failedToday > 0 ? ` · ${failedToday} failed` : ""}
                </small>
              </>
            ) : (
              <small>—</small>
            )}
          </dd>
        </div>
        <div className="rt-fact">
          <dt>OpenRouter left</dt>
          <dd style={dry ? { color: "oklch(0.78 0.16 25)" } : low ? { color: "oklch(0.86 0.13 85)" } : undefined}>
            {!loaded ? <small>—</small> : left === undefined ? <small>not reported</small> : money(left)}
          </dd>
        </div>
        <div className="rt-fact">
          <dt>Counted here, ever</dt>
          <dd>{loaded ? money(report?.countedEver ?? 0) : <small>—</small>}</dd>
        </div>
      </dl>

      {error && (
        <p className="rt-note" role="status">
          {error}
        </p>
      )}

      {(dry || low) && (
        <p className="rt-note" data-tone="moved" role="status">
          {dry ? (
            <>
              OpenRouter credit has run out, so every paid rung will refuse. The free rungs still answer, which is most
              of the hub&apos;s work — top up at{" "}
              <a className="underline decoration-dotted" href="https://openrouter.ai/credits" target="_blank" rel="noreferrer">
                openrouter.ai/credits
              </a>{" "}
              to get the rest back.
            </>
          ) : (
            <>Only {money(left ?? 0)} of OpenRouter credit left. The paid rungs stop when it reaches zero.</>
          )}
        </p>
      )}

      <section className="rt-panel">
        <div className="rt-panelhead">
          <h3>How a call is decided</h3>
          <p>
            {settings === null
              ? "Reading which model these calls are going to…"
              : settings.model
                ? `A model is picked by hand — ${settings.model} — and that overrules the ladder for every app.`
                : settings.router
                  ? "The ladder picks per call, by what the call carries. Strict JSON skips both free rungs, which is why so much lands on DeepSeek."
                  : "Routing is off, so every general call goes to one cheap default and its fallbacks."}
          </p>
        </div>
        <div className="rt-row">
          <div className="rt-name">Smart routing</div>
          <div className="rt-what">
            On, a call goes to the cheapest model that can read it. Off, everything goes to one default.
          </div>
          <div />
          <div className="flex items-center gap-2">
            {([["Routing on", true], ["One model", false]] as const).map(([text, on]) => (
              <button
                key={text}
                type="button"
                className="rt-btn"
                disabled={saving || settings === null}
                aria-pressed={settings !== null && settings.router === on}
                onClick={() => onSetRouter(on)}
              >
                {text}
              </button>
            ))}
          </div>
        </div>
      </section>

      {benched.size > 0 && (
        <section className="rt-panel">
          <div className="rt-panelhead">
            <h3>Rungs that are refusing</h3>
            <p>Skipped silently by the router. Shown here so a free model being down does not read as a free model being cheap.</p>
          </div>
          {[...benched.entries()].map(([model, b], i) => (
            <div className="rt-row" key={model} style={{ "--i": i } as React.CSSProperties}>
              <div className="rt-name">{shortModel(model)}</div>
              <div className="rt-what">{b.why}</div>
              <div className="rt-size">
                <span className="rt-pill" data-tone="off">
                  refused {b.times}×
                </span>
              </div>
              <div />
            </div>
          ))}
        </section>
      )}

      {models.length > 0 && (
        <section className="rt-panel">
          <div className="rt-panelhead">
            <h3>Today, by model</h3>
            <p>Which models actually did today&apos;s work.</p>
          </div>
          {models.map(([id, row], i) => (
            <div className="rt-row" key={id} style={{ "--i": i } as React.CSSProperties}>
              <div className="rt-name">{shortModel(id)}</div>
              <div className="rt-what">
                {row.calls} {row.calls === 1 ? "call" : "calls"}
                {row.failed > 0 ? ` · ${row.failed} failed` : ""}
              </div>
              <div className="rt-size">{money(row.cost)}</div>
              <div />
            </div>
          ))}
        </section>
      )}

      <section className="rt-panel">
        <div className="rt-panelhead">
          <h3>Recent calls</h3>
          <p>Every AI call the hub makes lands here with what it cost.</p>
          {calls.length > 12 && (
            <button type="button" className="rt-btn" onClick={() => setShowAll((v) => !v)}>
              {showAll ? "Show the last 12" : `Show all ${calls.length}`}
            </button>
          )}
        </div>
        {shown.map((c, i) => (
          <CallRow key={`${c.at}-${c.model}-${i}`} call={c} index={i} />
        ))}
        {calls.length === 0 && (
          <div className="rt-empty">
            <b>Nothing counted yet</b>
            <p>
              {error
                ? "The ledger could not be read, so nothing is counted here yet."
                : "Every AI call the hub makes lands here with its model, its rung and what it cost."}
            </p>
          </div>
        )}
        {calls.length > 0 && (
          <p className="rt-file" style={{ padding: "0.5rem 1.125rem 0.75rem" }}>
            {report?.note ?? "Counted from the calls this hub makes."} A cost marked est. was priced from the catalogue
            because the provider reported none.
          </p>
        )}
      </section>
    </>
  );
}

function CallRow({ call, index }: { call: SpendCall; index: number }) {
  const when = new Date(call.at);
  const time = Number.isNaN(when.getTime())
    ? "—"
    : when.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
  const day =
    Number.isNaN(when.getTime()) || localDay(call.at) === localDay(new Date().toISOString())
      ? ""
      : `${when.getDate()}/${when.getMonth() + 1} `;

  return (
    <div className="rt-row" style={{ "--i": index } as React.CSSProperties}>
      <div className="rt-name">{shortModel(call.model)}</div>
      <div className="rt-what">
        {call.app ?? "—"}
        <span style={{ display: "block", color: "var(--color-ink-muted)" }}>
          {day}
          {time} · {call.tier ?? "picked"}
          {call.failed ? (
            " · failed"
          ) : call.promptTokens || call.completionTokens ? (
            ` · ${(call.promptTokens ?? 0).toLocaleString()} in / ${(call.completionTokens ?? 0).toLocaleString()} out`
          ) : (
            ""
          )}
        </span>
      </div>
      <div className="rt-size">
        {money(call.cost)}
        {call.estimated && <small> est.</small>}
      </div>
      <div className="rt-meta">
        {call.premium && (
          <span className="rt-pill" data-tone="paid">
            premium
          </span>
        )}
      </div>
    </div>
  );
}
