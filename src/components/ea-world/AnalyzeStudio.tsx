"use client";

// ---------------------------------------------------------------------------
// Analyze — bring an EA in and find out what you have.
//
// The page is laid out as the three questions, in the order anybody actually
// asks them, each one answerable without scrolling past the next:
//
//   WHAT IS IT     family, confidence, inputs, indicators
//   WHAT KILLS IT  risk score, and every tell quoted with its line number
//   WHAT TO STEAL  the mechanics found, ranked, each with the code pulled out
//
// Nothing is saved until the owner presses the button. The findings are a
// claim, and a page that filled the vault on its own would make them less
// trustworthy rather than more — you would stop reading them.
//
// Two ways in, and paste is not the lesser one. MetaEditor is open, the code
// is selected — saving it to disk first just to drag it back in is a step with
// no purpose, so the paste box sits beside the dropzone rather than behind a
// link, and reaches exactly the same analyzer.
//
// Everything runs here, in the browser. An EA is often the only copy of
// something somebody paid for, and uploading it to find out what it is would
// be a bad trade.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useRef, useState } from "react";
import { Icon } from "../icons";
import { CodeBlock } from "./CodeBlock";
import { CatIcon, Chip, Dash, Dots, DrawdownCell, Meter, NumCell, PfCell, StatTile, Steps } from "./Bits";
import {
  BAND_HUE,
  BAND_LABEL,
  RISK_HUE,
  RISK_LABEL,
  bandFor,
  categoryDef,
  hues,
} from "@/lib/ea-world/categories";
import { DETECTOR_COUNT, TELL_COUNT, type SourceAnalysis } from "@/lib/ea-world/analyze";
import { adopt, intake, intakeText, type IntakeItem, type ReportAnalysis } from "@/lib/ea-world/intake";
import { STRATEGY_LABEL, familyFor } from "@/lib/ea-world/strategies";
import type { EaWorldStore } from "@/lib/ea-world/types";
import type { StudioId } from "@/lib/ea-world/studios";
import { EA_WORLD_KEY, loadRaw, save, upsert } from "@/lib/ea-world/store";
import { reconcile } from "@/lib/sync/appState";

export function AnalyzeStudio({ onGo }: { onGo: (s: StudioId) => void }) {
  // The studio owns its own write, so the shell never touches the data model.
  const [store, setStore] = useState<EaWorldStore | null>(null);
  useEffect(() => {
    let alive = true;
    (async () => {
      await reconcile(EA_WORLD_KEY);
      if (alive) setStore(loadRaw());
    })();
    return () => {
      alive = false;
    };
  }, []);

  const [items, setItems] = useState<IntakeItem[]>([]);
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);
  const [keep, setKeep] = useState<Set<string>>(new Set());
  const [name, setName] = useState("");
  const [saved, setSaved] = useState<string | null>(null);
  const [paste, setPaste] = useState("");
  const [pasteOpen, setPasteOpen] = useState(false);
  const picker = useRef<HTMLInputElement | null>(null);

  const take = useCallback(async (files: FileList | File[]) => {
    setBusy(true);
    setSaved(null);
    try {
      const read = await Promise.all([...files].map(intake));
      setItems((prev) => [...prev, ...read]);
      // Everything worth 4+ is pre-selected: the page has an opinion, and the
      // owner overrules it rather than starting from nothing.
      setKeep((prev) => {
        const next = new Set(prev);
        for (const r of read) {
          if (r.kind !== "source") continue;
          for (const f of r.features) if (f.stealValue >= 4) next.add(f.id);
        }
        return next;
      });
    } finally {
      setBusy(false);
    }
  }, []);

  const source = items.find((i): i is SourceAnalysis => i.kind === "source");
  const report = items.find((i): i is ReportAnalysis => i.kind === "report");
  const binaries = items.filter((i) => i.kind === "binary");
  const rejected = items.filter((i) => i.kind === "unsupported");
  const hasFindings = Boolean(source || report);

  const band = bandFor(Math.max(source?.riskScore ?? 0, report?.riskScore ?? 0));
  const strategy = source?.strategy ?? report?.classification.strategy ?? "unknown";

  const commit = () => {
    if (!store) return;
    const { bot, features } = adopt(items, { name, keepFeatureIds: [...keep] });
    let next = upsert(store, "bots", bot);
    for (const f of features) next = upsert(next, "features", f);
    setStore(next);
    save(next);
    setSaved(bot.id);
  };

  const reset = () => {
    setItems([]);
    setKeep(new Set());
    setName("");
    setPaste("");
    setSaved(null);
  };

  /** Pasted code takes the same path a dropped file does. */
  const takePaste = () => {
    const text = paste.trim();
    if (!text) return;
    const item = intakeText(text);
    setItems((prev) => [...prev, item]);
    if (item.kind === "source") {
      setKeep((prev) => {
        const next = new Set(prev);
        for (const f of item.features) if (f.stealValue >= 4) next.add(f.id);
        return next;
      });
    }
    setPasteOpen(false);
  };

  return (
    <div className="min-h-0 flex-1 overflow-auto">
      {/* --- the dropzone ------------------------------------------------ */}
      <div className="p-3">
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setOver(true);
          }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setOver(false);
            if (e.dataTransfer.files.length) void take(e.dataTransfer.files);
          }}
          className={`eaw-drop relative flex flex-col items-center justify-center rounded-lg border-2 border-dashed px-4 text-center transition ${
            over ? "border-brand bg-brand/[0.07]" : "border-line hover:border-ink-faint"
          } ${hasFindings ? "py-5" : "py-12"}`}
        >
          <input
            ref={picker}
            type="file"
            multiple
            accept=".mq4,.mq5,.mqh,.ex4,.ex5,.htm,.html,.set"
            className="hidden"
            onChange={(e) => {
              if (e.target.files?.length) void take(e.target.files);
              e.target.value = "";
            }}
          />
          <Icon.Upload width={hasFindings ? 18 : 26} height={hasFindings ? 18 : 26} className="text-ink-faint" />
          <p className="mt-2 text-[13px] font-medium text-ink">
            {busy ? "Reading…" : "Drop your MT4 files here"}
          </p>
          {!hasFindings && (
            <>
              <p className="mt-1 max-w-[62ch] text-[12px] leading-relaxed text-ink-muted">
                <span className="font-mono text-ink">.mq4 / .mq5</span> source is read here and taken
                apart — family, risk tells, and every mechanic worth copying with its code.{" "}
                <span className="font-mono text-ink">.htm</span> Strategy Tester reports are parsed for
                the real numbers. <span className="font-mono text-ink">.ex4</span> is compiled, so it
                needs a real backtest instead.
              </p>
              <p className="mt-2 text-[11px] text-ink-faint">
                Nothing is uploaded. It is read in this browser and stays on this machine.
              </p>
            </>
          )}
          <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
            <button
              onClick={() => picker.current?.click()}
              className="rounded px-3 py-1.5 text-[12px] font-medium text-white transition"
              style={{ background: "var(--eaw-accent)" }}
            >
              Choose files
            </button>
            <span className="font-mono text-[10.5px] uppercase tracking-wide text-ink-faint">or</span>
            <button
              onClick={() => setPasteOpen((v) => !v)}
              className="rounded border border-line px-3 py-1.5 text-[12px] text-ink-muted transition hover:border-ink-faint hover:text-ink"
            >
              {pasteOpen ? "Hide the paste box" : "Paste the code"}
            </button>
          </div>
        </div>

        {/* --- paste -------------------------------------------------------
            Not a fallback. MetaEditor is open and the code is already
            selected; making someone save a file first to analyse it is a step
            that exists only because the dropzone was built first. */}
        {pasteOpen && (
          <div className="mt-2 rounded-lg border border-line bg-panel p-2.5">
            <div className="mb-1.5 flex flex-wrap items-center gap-2">
              <span className="text-[10.5px] font-medium uppercase tracking-wide text-ink-muted">
                Paste MQL source, or a tester report
              </span>
              <span className="font-mono text-[10px] tabular-nums text-ink-faint">
                {paste ? `${paste.split(/\r?\n/).length} lines` : "empty"}
              </span>
              <div className="ml-auto flex gap-2">
                {paste && (
                  <button
                    onClick={() => setPaste("")}
                    className="rounded border border-line px-2 py-0.5 font-mono text-[10px] uppercase tracking-wide text-ink-faint transition hover:text-ink"
                  >
                    Clear
                  </button>
                )}
                <button
                  onClick={takePaste}
                  disabled={!paste.trim()}
                  className="rounded px-2.5 py-0.5 text-[11.5px] font-medium text-white transition disabled:cursor-not-allowed disabled:opacity-40"
                  style={{ background: "var(--eaw-accent)" }}
                >
                  Analyze
                </button>
              </div>
            </div>
            <textarea
              value={paste}
              onChange={(e) => setPaste(e.target.value)}
              onKeyDown={(e) => {
                // The shortcut everyone tries in a box with one button.
                if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
                  e.preventDefault();
                  takePaste();
                }
              }}
              rows={10}
              spellCheck={false}
              autoFocus
              placeholder={`//+------------------------------------------------------------------+
//| Paste the whole EA here — Ctrl+V, then Ctrl+Enter.                |
//| MQL4 and MQL5 are told apart automatically.                       |
//+------------------------------------------------------------------+`}
              className="block w-full resize-y rounded-md border border-line bg-canvas px-3 py-2 font-mono text-[11.5px] leading-[1.65] text-ink outline-none placeholder:text-ink-faint focus:border-[color:var(--eaw-accent)]"
            />
          </div>
        )}

        {!hasFindings && !busy && (
          <p className="mt-2 text-center font-mono text-[10.5px] uppercase tracking-wide text-ink-faint">
            {DETECTOR_COUNT} mechanics · {TELL_COUNT} risk tells · all checked locally
          </p>
        )}
      </div>

      {/* --- files that went nowhere ------------------------------------- */}
      {(binaries.length > 0 || rejected.length > 0) && (
        <div className="space-y-1.5 px-3 pb-2">
          {binaries.map((b) => (
            <div key={b.fileName} className="rounded-md border border-amber-500/30 bg-amber-500/[0.06] px-3 py-2">
              <div className="flex flex-wrap items-center gap-2">
                <Chip hue={38}>compiled</Chip>
                <span className="font-mono text-[11.5px] text-ink">{b.fileName}</span>
                <span className="font-mono text-[10.5px] text-ink-faint">
                  {(b.bytes / 1024).toFixed(0)}KB
                </span>
              </div>
              <p className="mt-1 text-[12px] leading-relaxed text-ink-muted">
                An .ex4 is machine code — nothing can read what is inside it, and anything claiming
                otherwise is guessing. Two ways forward: drop the matching{" "}
                <span className="font-mono text-ink">.mq4</span> if you have it, or run it in the
                Strategy Tester and drop the saved <span className="font-mono text-ink">.htm</span>{" "}
                report here for the real numbers.{" "}
                <a href="/apps/ea-lab" target="_blank" rel="noreferrer" className="text-brand hover:underline">
                  EA Lab
                </a>{" "}
                does that part headless on this PC.
              </p>
            </div>
          ))}
          {rejected.map((r) => (
            <div key={r.fileName} className="rounded-md border border-line px-3 py-2">
              <div className="flex flex-wrap items-center gap-2">
                <Chip hue={220}>skipped</Chip>
                <span className="font-mono text-[11.5px] text-ink-muted">{r.fileName}</span>
              </div>
              <p className="mt-1 text-[12px] leading-relaxed text-ink-faint">
                {"why" in r ? r.why : ""}
              </p>
            </div>
          ))}
        </div>
      )}

      {hasFindings && (
        <>
          {/* --- the verdict strip ---------------------------------------- */}
          <div className="sticky top-0 z-10 border-y border-line bg-panel-2/95 px-3 py-2 backdrop-blur">
            <div className="flex flex-wrap items-center gap-2">
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={source?.declaredName ?? report?.report.ea ?? "Name this EA"}
                className="min-w-[160px] flex-1 rounded border border-line bg-canvas px-2 py-1 text-[13px] font-semibold text-ink outline-none placeholder:font-normal placeholder:text-ink-faint focus:border-brand"
              />
              {saved ? (
                <button
                  onClick={() => onGo("vault")}
                  className="rounded border border-green-500/50 bg-green-500/10 px-3 py-1.5 text-[12px] font-medium text-green-400 transition hover:border-green-400"
                >
                  Saved — open the record →
                </button>
              ) : (
                <button
                  onClick={commit}
                  className="rounded bg-brand px-3 py-1.5 text-[12px] font-medium text-white transition hover:bg-brand-2"
                >
                  Save bot + {keep.size} feature{keep.size === 1 ? "" : "s"}
                </button>
              )}
              <button
                onClick={reset}
                className="rounded border border-line px-2.5 py-1.5 text-[12px] text-ink-muted transition hover:text-ink"
              >
                Clear
              </button>
            </div>

            <div className="mt-2 flex flex-wrap gap-2">
              <StatTile
                label="Filed as"
                value={<span className="text-[13px]">{STRATEGY_LABEL[strategy]}</span>}
                sub={source ? `${Math.round(source.confidence * 100)}% confident` : "from the trade list"}
              />
              <StatTile
                label="Risk"
                value={<span className="text-[13px]">{BAND_LABEL[band]}</span>}
                hue={BAND_HUE[band]}
                alert={band === "high" || band === "extreme"}
                sub={source ? `${source.tells.length} tells found` : "from exposure"}
              />
              {report ? (
                <>
                  <StatTile
                    label="Max drawdown"
                    value={`${report.report.metrics.maxDrawdownPct.toFixed(1)}%`}
                    hue={report.report.metrics.maxDrawdownPct >= 25 ? 2 : 150}
                    sub={`${report.report.metrics.maxDrawdownDays} days under water`}
                  />
                  <StatTile
                    label="Profit factor"
                    value={report.report.metrics.profitFactor.toFixed(2)}
                    sub={`${report.report.metrics.trades} trades · ${(report.report.metrics.winRate * 100).toFixed(0)}% wins`}
                  />
                  <StatTile
                    label="Peak naked"
                    value={`${report.exposure.maxNakedLots.toFixed(2)}`}
                    hue={24}
                    sub={
                      report.exposure.baseLot > 0
                        ? `${(report.exposure.maxNakedLots / report.exposure.baseLot).toFixed(0)}× base lot`
                        : "lots unhedged"
                    }
                  />
                </>
              ) : (
                <StatTile
                  label="Measured"
                  value={<span className="text-[13px] text-ink-faint">Nothing yet</span>}
                  sub="Drop a tester .htm report for real numbers"
                />
              )}
              <StatTile
                label="Worth stealing"
                value={source ? source.features.filter((f) => f.stealValue >= 4).length : 0}
                sub={source ? `of ${source.features.length} mechanics found` : "needs the source"}
              />
            </div>
          </div>

          {/* --- what is it ------------------------------------------------ */}
          <Section title="What is it" n={1}>
            <p className="text-[12.5px] leading-relaxed text-ink">
              {source?.why ?? report?.classification.why}
            </p>
            <p className="mt-1.5 text-[12px] leading-relaxed text-ink-muted">
              <span className="text-ink-faint">How this family dies — </span>
              {familyFor(strategy).dies}
            </p>
            {source && (
              <div className="mt-3 grid gap-3 lg:grid-cols-2">
                <Panel title={`Inputs (${source.inputs.length})`}>
                  {source.inputs.length === 0 ? (
                    <p className="text-[12px] text-ink-faint">None found.</p>
                  ) : (
                    <ul className="max-h-[220px] space-y-px overflow-auto font-mono text-[11px]">
                      {source.inputs.map((i) => (
                        <li key={i.name} className="flex gap-2 border-b border-line-soft py-0.5">
                          <span className="min-w-0 flex-1 truncate text-ink-muted">{i.name}</span>
                          <span className="shrink-0 tabular-nums text-ink">{i.value}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </Panel>
                <Panel title="At a glance">
                  <dl className="space-y-1 text-[12px]">
                    <Fact k="File" v={<span className="font-mono text-[11px]">{source.fileName}</span>} />
                    <Fact k="Lines" v={<span className="font-mono tabular-nums">{source.lines}</span>} />
                    <Fact
                      k="Indicators"
                      v={
                        source.indicators.length ? (
                          <span className="flex flex-wrap gap-1">
                            {source.indicators.map((i) => (
                              <Chip key={i} hue={190}>{i}</Chip>
                            ))}
                          </span>
                        ) : (
                          <span className="text-ink-faint">None — price action only</span>
                        )
                      }
                    />
                    {source.notes.map((n) => (
                      <p key={n} className="pt-1 text-[11.5px] leading-relaxed text-amber-400">{n}</p>
                    ))}
                  </dl>
                </Panel>
              </div>
            )}
          </Section>

          {/* --- what kills it --------------------------------------------- */}
          {source && (
            <Section title="What will kill it" n={2}>
              <div className="mb-2 flex items-center gap-2">
                <Meter value={source.riskScore / 100} hue={BAND_HUE[band]} width={120} />
                <span className="font-mono text-[12px] tabular-nums" style={{ color: hues(BAND_HUE[band]).text }}>
                  {source.riskScore}/100
                </span>
                <span className="text-[11.5px] text-ink-faint">
                  from reading the source — an inspection, not a measurement
                </span>
              </div>
              {source.tells.length === 0 ? (
                <p className="rounded-md border border-green-500/30 bg-green-500/[0.06] px-3 py-3 text-[12px] leading-relaxed text-green-400">
                  No tells found. That means this file does the careful things — stops, ownership,
                  cost checks, error handling. It does not mean the strategy makes money.
                </p>
              ) : (
                <ul className="space-y-1.5">
                  {source.tells.map((t) => (
                    <li key={t.id} className="rounded-md border border-line bg-panel p-2.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <Chip hue={t.weight >= 25 ? 2 : t.weight >= 12 ? 24 : 50} solid>
                          +{t.weight}
                        </Chip>
                        <span className="text-[12.5px] font-medium text-ink">{t.label}</span>
                      </div>
                      <p className="mt-1 text-[12px] leading-relaxed text-ink-muted">{t.why}</p>
                      {t.evidence.length > 0 && (
                        <ul className="mt-1.5 space-y-px">
                          {t.evidence.map((e) => (
                            <li key={e.line} className="flex gap-2 font-mono text-[10.5px]">
                              <span className="shrink-0 tabular-nums text-ink-faint">{e.line}</span>
                              <span className="min-w-0 truncate text-ink-muted">{e.text}</span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </Section>
          )}

          {/* --- what to steal --------------------------------------------- */}
          {source && (
            <Section
              title="What is worth stealing"
              n={3}
              right={
                <div className="flex gap-2">
                  <button
                    onClick={() => setKeep(new Set(source.features.map((f) => f.id)))}
                    className="rounded border border-line px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-wide text-ink-faint transition hover:text-ink"
                  >
                    All
                  </button>
                  <button
                    onClick={() => setKeep(new Set())}
                    className="rounded border border-line px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-wide text-ink-faint transition hover:text-ink"
                  >
                    None
                  </button>
                </div>
              }
            >
              {source.features.length === 0 ? (
                <p className="px-3 py-6 text-center text-[12px] text-ink-muted">
                  Nothing recognised. Either it does something this page has not been taught to look
                  for — worth adding a detector — or there is less in the file than the sales page said.
                </p>
              ) : (
                <ul className="space-y-1.5">
                  {source.features.map((f) => (
                    <FoundFeature
                      key={f.id}
                      f={f}
                      on={keep.has(f.id)}
                      onToggle={() =>
                        setKeep((prev) => {
                          const next = new Set(prev);
                          if (next.has(f.id)) next.delete(f.id);
                          else next.add(f.id);
                          return next;
                        })
                      }
                    />
                  ))}
                </ul>
              )}
            </Section>
          )}

          {/* --- the measured half ----------------------------------------- */}
          {report && (
            <Section title="What it actually did" n={source ? 4 : 2}>
              <div className="grid gap-3 lg:grid-cols-2">
                <Panel title={`${report.report.symbol} ${report.report.period}`}>
                  <dl className="space-y-1 text-[12px]">
                    <Fact k="Net profit" v={<NumCell n={report.report.metrics.netProfit} digits={2} />} />
                    <Fact k="Profit factor" v={<PfCell pf={report.report.metrics.profitFactor} />} />
                    <Fact k="Max drawdown" v={<DrawdownCell pct={report.report.metrics.maxDrawdownPct} />} />
                    <Fact k="Trades" v={<NumCell n={report.report.metrics.trades} />} />
                    <Fact
                      k="Win rate"
                      v={<NumCell n={report.report.metrics.winRate * 100} digits={1} suffix="%" />}
                    />
                    <Fact
                      k="Worst losing run"
                      v={<NumCell n={report.report.metrics.maxConsecutiveLosses} />}
                    />
                    <Fact k="Modelling" v={<span className="text-[11.5px] text-ink-muted">{modelLabel(report)}</span>} />
                  </dl>
                </Panel>
                <Panel title="Exposure — what it really risked">
                  <dl className="space-y-1 text-[12px]">
                    <Fact k="Base lot" v={<NumCell n={report.exposure.baseLot} digits={2} />} />
                    <Fact k="Peak gross" v={<NumCell n={report.exposure.maxGrossLots} digits={2} />} />
                    <Fact
                      k="Peak NAKED"
                      v={
                        <span className="font-mono text-[11px] tabular-nums text-amber-400">
                          {report.exposure.maxNakedLots.toFixed(2)} lots
                        </span>
                      }
                    />
                    <Fact k="Sizing" v={<Chip hue={report.exposure.progression === "martingale" ? 2 : 150}>{report.exposure.progression}</Chip>} />
                    <Fact
                      k="Upsized after a loss"
                      v={<NumCell n={report.exposure.upsizeAfterLossRate * 100} digits={0} suffix="%" />}
                    />
                  </dl>
                  <p className="mt-2 text-[11.5px] leading-relaxed text-ink-faint">
                    Gross is what a hedged book shows off; naked is what the market can actually reach.
                    Only one of them belongs in a risk decision.
                  </p>
                </Panel>
              </div>
              {report.report.warnings.length > 0 && (
                <p className="mt-2 text-[11.5px] leading-relaxed text-amber-400">
                  {report.report.warnings.length} line{report.report.warnings.length === 1 ? "" : "s"} of
                  the report could not be turned into a number: {report.report.warnings.slice(0, 3).join("; ")}
                </p>
              )}
            </Section>
          )}
        </>
      )}
    </div>
  );
}

function modelLabel(r: ReportAnalysis): string {
  const m = r.report.model;
  if (m.kind === "real-ticks") return "Real ticks";
  if (m.kind === "unknown") return "Unknown";
  return `${m.kind.replace("-", " ")}, ${m.percent.toFixed(2)}%`;
}

function Section({
  title,
  n,
  right,
  children,
}: {
  title: string;
  n: number;
  right?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="border-t border-line px-3 py-3">
      <div className="mb-2 flex items-center gap-2">
        <span className="flex h-[18px] w-[18px] items-center justify-center rounded-full border border-line font-mono text-[10px] tabular-nums text-ink-faint">
          {n}
        </span>
        <h3 className="text-[11px] font-semibold uppercase tracking-[0.1em] text-ink-muted">{title}</h3>
        <div className="ml-auto">{right}</div>
      </div>
      {children}
    </section>
  );
}

function Panel({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-md border border-line bg-panel p-2.5">
      <div className="mb-1.5 font-mono text-[10px] uppercase tracking-wide text-ink-faint">{title}</div>
      {children}
    </div>
  );
}

function Fact({ k, v }: { k: string; v: React.ReactNode }) {
  return (
    <div className="flex items-center gap-2 border-b border-line-soft py-0.5 last:border-0">
      <dt className="min-w-0 flex-1 truncate text-ink-muted">{k}</dt>
      <dd className="shrink-0 text-right">{v}</dd>
    </div>
  );
}

function FoundFeature({
  f,
  on,
  onToggle,
}: {
  f: SourceAnalysis["features"][number];
  on: boolean;
  onToggle: () => void;
}) {
  const [open, setOpen] = useState(false);
  const cat = categoryDef(f.category);
  const h = hues(cat.hue);

  return (
    <li
      className="overflow-hidden rounded-md border bg-panel transition"
      style={{ borderColor: on ? h.edge : "var(--color-line)" }}
    >
      <div className="flex items-start gap-2.5 p-2.5">
        <button
          onClick={onToggle}
          aria-label={on ? `Do not keep ${f.title}` : `Keep ${f.title}`}
          className="mt-px flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded border font-mono text-[11px] leading-none transition"
          style={{
            borderColor: on ? h.edge : "var(--color-line)",
            background: on ? h.wash : "transparent",
            color: on ? h.text : "var(--color-ink-faint)",
          }}
        >
          {on ? "✓" : "+"}
        </button>
        <CatIcon icon={cat.icon} hue={cat.hue} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[12.5px] font-medium text-ink">{f.title}</span>
            <Chip hue={cat.hue}>{cat.label}</Chip>
            {f.risk !== "safe" && <Chip hue={RISK_HUE[f.risk]} solid>{RISK_LABEL[f.risk]}</Chip>}
          </div>
          <p className="mt-0.5 text-[12px] leading-relaxed text-ink-muted">{f.summary}</p>
          <div className="mt-1.5 flex flex-wrap items-center gap-3">
            <span className="flex items-center gap-1.5 text-[10.5px] uppercase tracking-wide text-ink-faint">
              Steal <Dots n={f.stealValue} hue={cat.hue} />
            </span>
            <span className="flex items-center gap-1.5 text-[10.5px] uppercase tracking-wide text-ink-faint">
              Work <Steps n={f.complexity} />
            </span>
            <button
              onClick={() => setOpen((v) => !v)}
              className="font-mono text-[10.5px] uppercase tracking-wide text-ink-faint transition hover:text-ink"
            >
              {open ? "Hide code" : `Code · line ${f.evidence[0]?.line ?? "?"}`}
            </button>
          </div>
        </div>
      </div>
      {open && (
        <div className="border-t border-line p-2">
          <CodeBlock code={f.code} lang="mql4" title={`${f.title} — as found`} maxHeight={320} />
        </div>
      )}
    </li>
  );
}
