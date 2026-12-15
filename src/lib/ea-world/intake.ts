// ---------------------------------------------------------------------------
// Drop a file in and find out what you have.
//
// Three things can be dropped, and each answers a different question, which is
// why the page takes all three rather than insisting on one:
//
//   .mq4 / .mq5   the source. Read it and say what is INSIDE — the mechanics,
//                 the tells, the family. No numbers, but the reasons.
//   .htm / .html  a MetaTrader Strategy Tester report. Real measured numbers —
//                 drawdown, profit factor, the trade list — parsed by EA Lab's
//                 own parser so the two apps cannot disagree about what a
//                 report says.
//   .ex4 / .ex5   compiled. Nothing can read inside it. This needs a real
//                 backtest, which is EA Lab's runner on this PC, and the page
//                 says so plainly instead of pretending.
//
// Dropping a source AND a report for the same EA is the point: one says what
// it does, the other says what it did, and the bot record holds both.
//
// Everything here runs in the browser. An EA is often the only copy of
// something somebody paid for, and uploading it to find out what it is would
// be a bad trade.
// ---------------------------------------------------------------------------

import { analyzeExposure } from "@/lib/ea-lab/exposure";
import { classify } from "@/lib/ea-lab/classify";
import { decodeReport, parseMt4Report, type ParsedReport } from "@/lib/ea-lab/report";
import type { Classification } from "@/lib/ea-lab/classify";
import type { ExposureProfile } from "@/lib/ea-lab/types";
import { analyzeSource, type SourceAnalysis } from "./analyze";
import { bandFor, type RiskBand } from "./categories";
import { uid } from "./store";
import type { Bot, BotMetrics, Feature, SourceFile, StrategyId } from "./types";

export interface ReportAnalysis {
  kind: "report";
  fileName: string;
  report: ParsedReport;
  exposure: ExposureProfile;
  classification: Classification;
  /** 0-100, from the exposure detector — a measured figure, not an inspection. */
  riskScore: number;
}

export interface BinaryItem {
  kind: "binary";
  fileName: string;
  bytes: number;
}

export interface UnsupportedItem {
  kind: "unsupported";
  fileName: string;
  why: string;
}

export type IntakeItem = SourceAnalysis | ReportAnalysis | BinaryItem | UnsupportedItem;

const MAX_BYTES = 8 * 1024 * 1024;

/** Read one dropped file and work out what it is. Never throws. */
export async function intake(file: File): Promise<IntakeItem> {
  const name = file.name;
  const ext = (name.split(".").pop() ?? "").toLowerCase();

  if (file.size > MAX_BYTES) {
    return {
      kind: "unsupported",
      fileName: name,
      why: `${(file.size / 1024 / 1024).toFixed(1)}MB is larger than this page will read in the browser.`,
    };
  }

  try {
    if (ext === "mq4" || ext === "mq5" || ext === "mqh") {
      const text = decodeReport(new Uint8Array(await file.arrayBuffer()));
      return analyzeSource(name, text);
    }

    if (ext === "htm" || ext === "html") {
      const html = decodeReport(new Uint8Array(await file.arrayBuffer()));
      const report = parseMt4Report(html);
      const exposure = analyzeExposure(report.trades);
      return {
        kind: "report",
        fileName: name,
        report,
        exposure,
        classification: classify(report.trades, exposure),
        riskScore: exposure.riskScore,
      };
    }

    if (ext === "ex4" || ext === "ex5") {
      return { kind: "binary", fileName: name, bytes: file.size };
    }

    if (ext === "set") {
      return {
        kind: "unsupported",
        fileName: name,
        why: "A settings file. Useful next to an EA, but it says nothing about what the EA does — drop the .mq4 or a tester report.",
      };
    }

    return {
      kind: "unsupported",
      fileName: name,
      why: "Not something this page reads. It takes .mq4/.mq5 source, a MetaTrader .htm tester report, or an .ex4 to queue for testing.",
    };
  } catch (err) {
    return {
      kind: "unsupported",
      fileName: name,
      why: `Could not be read: ${err instanceof Error ? err.message : "unknown error"}.`,
    };
  }
}

/**
 * The same intake, for code that arrived as text rather than as a file.
 *
 * Pasting is how most people actually move an EA around: MetaEditor is open,
 * the code is selected, and saving it to disk first just to drag it back in is
 * a step with no purpose. So paste is a first-class path, not a convenience —
 * it reaches exactly the same analyzer.
 *
 * Two things are worked out rather than asked for. A pasted tester report is
 * still a report, so HTML routes to the report parser; and MQL5 is told apart
 * from MQL4 by what only MQL5 has, because the analyzer colours and parses the
 * two differently and asking "which dialect is this?" is a question nobody
 * pasting code wants to answer.
 */
export function intakeText(text: string, nameHint?: string): IntakeItem {
  const trimmed = text.trim();
  if (trimmed.length < 20) {
    return {
      kind: "unsupported",
      fileName: nameHint ?? "pasted",
      why: "Too short to be an EA. Paste the whole file — the analyzer reads inputs, functions and order calls, so a fragment tells it almost nothing.",
    };
  }

  try {
    // A pasted Strategy Tester report. People copy these out of the terminal
    // just as readily as they copy code.
    if (/<html[\s>]/i.test(trimmed.slice(0, 4000)) || /<table[\s>]/i.test(trimmed.slice(0, 4000))) {
      const report = parseMt4Report(trimmed);
      const exposure = analyzeExposure(report.trades);
      return {
        kind: "report",
        fileName: nameHint ?? "pasted report",
        report,
        exposure,
        classification: classify(report.trades, exposure),
        riskScore: exposure.riskScore,
      };
    }

    // MQL5 markers: the standard trade class, the typed handles and the event
    // signatures that MQL4 has no equivalent of.
    const isMql5 =
      /#include\s*<Trade\/Trade\.mqh>|\bCTrade\b|\bPositionsTotal\s*\(|\bOnTradeTransaction\s*\(|\bENUM_TIMEFRAMES\b|\bMqlTradeRequest\b/.test(
        trimmed,
      );
    const base = (nameHint ?? "pasted").replace(/\.[^.]+$/, "");
    return analyzeSource(`${base}.${isMql5 ? "mq5" : "mq4"}`, text);
  } catch (err) {
    return {
      kind: "unsupported",
      fileName: nameHint ?? "pasted",
      why: `Could not be read: ${err instanceof Error ? err.message : "unknown error"}.`,
    };
  }
}

// --- turning findings into records ------------------------------------------

/** EA Lab's strategy classes and this vault's are the same set, by design. */
function strategyOf(item: IntakeItem): StrategyId {
  if (item.kind === "source") return item.strategy;
  if (item.kind === "report") return item.classification.strategy;
  return "unknown";
}

export function metricsFrom(report: ParsedReport, exposure: ExposureProfile): BotMetrics {
  const m = report.metrics;
  return {
    netProfit: m.netProfit,
    profitFactor: m.profitFactor,
    winRatePct: m.winRate * 100,
    trades: m.trades,
    maxDrawdownPct: m.maxDrawdownPct,
    maxDrawdownDays: m.maxDrawdownDays,
    recoveryFactor: m.recoveryFactor,
    expectedPayoff: m.expectedPayoff,
    maxConsecutiveLosses: m.maxConsecutiveLosses,
    largestLoss: m.largestLoss,
    maxNakedLots: exposure.maxNakedLots,
    maxNakedMultiple: exposure.baseLot > 0 ? exposure.maxNakedLots / exposure.baseLot : undefined,
    progression: exposure.progression,
    symbol: report.symbol,
    period: report.period,
    modelQuality: modelText(report),
    testedAt: Date.now(),
  };
}

function modelText(report: ParsedReport): string {
  const m = report.model;
  switch (m.kind) {
    case "real-ticks":
      return "Real ticks";
    case "every-tick":
      return `Every tick, ${m.percent.toFixed(2)}%`;
    case "control-points":
      return `Control points, ${m.percent.toFixed(2)}%`;
    case "open-prices":
      return `Open prices only, ${m.percent.toFixed(2)}%`;
    default:
      return "Unknown";
  }
}

/**
 * The risk band for a bot, from whichever evidence exists.
 *
 * A measured exposure profile outranks a source inspection, because one is
 * what the EA DID and the other is what it looks like it might do. When both
 * exist the higher of the two wins: a clean-looking file that reached 231x its
 * base lot unhedged is not a clean bot.
 */
export function bandFrom(sourceScore?: number, measuredScore?: number): RiskBand {
  const scores = [sourceScore, measuredScore].filter((n): n is number => typeof n === "number");
  if (scores.length === 0) return "unknown";
  return bandFor(Math.max(...scores));
}

export interface Adoption {
  bot: Bot;
  features: Feature[];
}

/**
 * Build the records this intake would save, without saving them.
 *
 * Returned for review rather than written straight in: the point of the page
 * is that you look at what it found and choose, and an intake that silently
 * filled the vault would make the findings less trustworthy, not more.
 */
export function adopt(
  items: IntakeItem[],
  opts: { name?: string; keepFeatureIds?: string[]; existing?: Bot } = {},
): Adoption {
  const source = items.find((i): i is SourceAnalysis => i.kind === "source");
  const report = items.find((i): i is ReportAnalysis => i.kind === "report");
  const binary = items.find((i): i is BinaryItem => i.kind === "binary");
  const keep = opts.keepFeatureIds;

  const name =
    opts.name?.trim() ||
    opts.existing?.name ||
    source?.declaredName ||
    report?.report.ea ||
    binary?.fileName.replace(/\.[^.]+$/, "") ||
    "Untitled EA";

  const strategy = strategyOf(source ?? report ?? items[0]);
  const now = Date.now();

  const features: Feature[] = (source?.features ?? [])
    .filter((f) => !keep || keep.includes(f.id))
    .map((f) => ({
      id: uid("f"),
      title: f.title,
      summary: f.summary,
      kind: "code" as const,
      lang: source?.lang ?? "mql4",
      code: f.code,
      spec: `Lifted from ${name} by source analysis.\n\nEvidence:\n`
        + f.evidence.map((e) => `  line ${e.line}: ${e.text}`).join("\n"),
      takenFrom: `${name} (${source?.fileName ?? "source"})`,
      category: f.category,
      tags: f.tags,
      rating: f.stealValue,
      complexity: f.complexity,
      risk: f.risk,
      proven: report ? ("tested" as const) : ("unproven" as const),
      addedAt: now,
    }));

  const base: Bot = opts.existing ?? {
    id: uid("b"),
    name,
    platform: source?.lang === "mql5" ? "mt5" : "mt4",
    strategy,
    status: report ? "testing" : "reference",
    origin: "Dropped into Intake",
    how: "",
    weakness: "",
    requires: "",
    measured: "",
    binaryPath: "",
    tags: [],
    sources: [],
    featureIds: [],
    notes: "",
    addedAt: now,
  };

  const sources: SourceFile[] = base.sources.slice();
  if (source) {
    sources.unshift({
      id: uid("src"),
      name: source.fileName,
      lang: source.lang,
      code: "",
      note: `${source.lines} lines · analysed on intake`,
      updatedAt: now,
    });
  }

  const bot: Bot = {
    ...base,
    name,
    strategy: strategy === "unknown" ? base.strategy : strategy,
    status: report ? "testing" : base.status,
    how: base.how || (source ? source.why : report ? report.classification.why : ""),
    weakness:
      base.weakness
      || (source?.tells.length
        ? source.tells.map((t) => t.label).join("; ") + "."
        : report
          ? `Peak unhedged exposure ${report.exposure.maxNakedLots.toFixed(2)} lots; `
            + `worst drawdown ${report.report.metrics.maxDrawdownPct.toFixed(1)}%.`
          : ""),
    requires:
      base.requires
      || (source?.features.some((f) => f.id === "hedging")
        ? "Holds both sides — needs a hedging, non-FIFO account."
        : ""),
    measured: base.measured || (report ? summarise(report) : ""),
    metrics: report ? metricsFrom(report.report, report.exposure) : base.metrics,
    sourceRisk: source ? source.riskScore : base.sourceRisk,
    measuredRisk: report ? report.riskScore : base.measuredRisk,
    tells: source ? source.tells.map((t) => ({ label: t.label, why: t.why, weight: t.weight })) : base.tells,
    indicators: source ? source.indicators : base.indicators,
    inputCount: source ? source.inputs.length : base.inputCount,
    sources,
    featureIds: [...base.featureIds, ...features.map((f) => f.id)],
    binaryPath: binary ? binary.fileName : base.binaryPath,
    tags: [...new Set([...base.tags, ...(source?.indicators ?? []).slice(0, 3)])],
  };

  return { bot, features };
}

function summarise(r: ReportAnalysis): string {
  const m = r.report.metrics;
  return (
    `${m.trades} trades on ${r.report.symbol} ${r.report.period}: `
    + `PF ${m.profitFactor.toFixed(2)}, ${(m.winRate * 100).toFixed(1)}% wins, `
    + `max DD ${m.maxDrawdownPct.toFixed(1)}%, peak naked ${r.exposure.maxNakedLots.toFixed(2)} lots. `
    + `Modelling: ${modelText(r.report)}.`
  );
}
