// ---------------------------------------------------------------------------
// Read an Expert Advisor and say what is in it.
//
// This is static analysis of MQL source, and it runs entirely in the browser:
// no key, no server, no upload. That matters more than it sounds — an EA is
// often the only copy of something someone paid for, and "drop it in and it
// goes somewhere" is not a thing to ask of anybody.
//
// What it answers, in the order a person actually asks:
//
//   1. What IS this? — a strategy family, with the lines that prove it.
//   2. What will kill it? — risk tells, each scored and each quoted.
//   3. What is worth stealing? — detected mechanics, ranked, with the actual
//      code pulled out of the file ready to become a Feature.
//
// Every finding carries EVIDENCE: the line number and the line. A detector
// that says "martingale" without showing you the multiplication is an opinion,
// and the whole point of this page is to replace opinions with quotes.
//
// Limits, stated rather than hidden: this reads source. A compiled .ex4 is
// machine code and nothing here can see inside it — that path goes to a real
// backtest instead (an MT4 report, or EA Lab's runner).
// ---------------------------------------------------------------------------

import type { FeatureCategory, FeatureRisk } from "./categories";
import type { Lang, StrategyId } from "./types";

export interface Evidence {
  /** 1-indexed line number in the source. */
  line: number;
  text: string;
}

export interface DetectedFeature {
  id: string;
  title: string;
  category: FeatureCategory;
  /** What it does, written for someone deciding whether to copy it. */
  summary: string;
  /** 1-5. How much this is worth lifting into another EA. */
  stealValue: number;
  /** 1-5. How much work adopting it is. */
  complexity: number;
  risk: FeatureRisk;
  evidence: Evidence[];
  /** The lines around the evidence, pulled out ready to become a Feature. */
  code: string;
  tags: string[];
}

export interface RiskTell {
  id: string;
  label: string;
  /** Why this ends accounts, in one sentence. */
  why: string;
  /** Added to the bot's risk score, 0-100. */
  weight: number;
  evidence: Evidence[];
}

export interface SourceAnalysis {
  kind: "source";
  fileName: string;
  lang: Lang;
  lines: number;
  /** The EA's own name, from #property or the file header, when it gives one. */
  declaredName: string;
  inputs: { name: string; value: string }[];
  strategy: StrategyId;
  /** 0-1. Under 0.5 the owner should treat the family as a guess. */
  confidence: number;
  /** The measured reason for the family, in one sentence. */
  why: string;
  features: DetectedFeature[];
  tells: RiskTell[];
  /** 0-100, summed from the tells and capped. */
  riskScore: number;
  indicators: string[];
  /** Things worth saying that are not tells, e.g. "no inputs found". */
  notes: string[];
}

// --- the scanner ------------------------------------------------------------

/** Source with comments and string literals blanked, so patterns cannot match prose. */
function stripNoise(src: string): string {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " "))
    .replace(/\/\/[^\n]*/g, (m) => " ".repeat(m.length))
    .replace(/"(?:[^"\\\n]|\\.)*"/g, (m) => " ".repeat(m.length));
}

/** Every line matching `re`, as evidence, from the de-noised source. */
function find(clean: string, raw: string[], re: RegExp, limit = 4): Evidence[] {
  const out: Evidence[] = [];
  const cleanLines = clean.split("\n");
  for (let i = 0; i < cleanLines.length && out.length < limit; i++) {
    if (re.test(cleanLines[i])) out.push({ line: i + 1, text: raw[i].trim().slice(0, 200) });
    re.lastIndex = 0;
  }
  return out;
}

const hit = (clean: string, re: RegExp) => re.test(clean);

/**
 * The block of code around a piece of evidence.
 *
 * Walks outward to the enclosing function when there is one, so what lands in
 * the Features ledger is something that compiles rather than three lines that
 * need rewriting before they are any use.
 */
function extractBlock(raw: string[], line: number, maxLines = 60): string {
  const i = line - 1;
  // Back up to a plausible function signature: a line at column 0 ending in ')'
  // or '{' that is not a control keyword.
  let start = i;
  for (let j = i; j >= 0 && i - j < 80; j--) {
    const t = raw[j];
    if (/^[A-Za-z_][\w\s*&]*\s+[A-Za-z_]\w*\s*\([^;]*$/.test(t) || /^[A-Za-z_][\w\s*&]*\s+[A-Za-z_]\w*\s*\(.*\)\s*$/.test(t)) {
      if (!/^\s*(if|for|while|switch|return|else)\b/.test(t)) {
        start = j;
        break;
      }
    }
    if (j === 0) start = Math.max(0, i - 6);
  }

  // Forward to the matching close brace, counting depth.
  let depth = 0;
  let seen = false;
  let end = Math.min(raw.length - 1, start + maxLines);
  for (let j = start; j < raw.length && j - start < maxLines; j++) {
    for (const ch of raw[j]) {
      if (ch === "{") {
        depth++;
        seen = true;
      } else if (ch === "}") depth--;
    }
    if (seen && depth <= 0) {
      end = j;
      break;
    }
  }
  return raw.slice(start, end + 1).join("\n").trimEnd();
}

// --- detectors --------------------------------------------------------------
// Each one is a question with a pattern behind it. Kept as data rather than a
// chain of ifs so adding a detector is adding an object, and so the same list
// can be shown to the owner as "what this page knows how to look for".

interface Detector {
  id: string;
  title: string;
  category: FeatureCategory;
  summary: string;
  stealValue: number;
  complexity: number;
  risk: FeatureRisk;
  tags: string[];
  /** Must match for the feature to be reported. */
  re: RegExp;
  /** All of these must also be present somewhere in the file. */
  needs?: RegExp[];
  /** None of these may be present. */
  not?: RegExp[];
}

const DETECTORS: Detector[] = [
  {
    id: "trailing-stop",
    title: "Trailing stop",
    category: "exit",
    summary:
      "Moves the stop along behind price as the trade works, converting an open gain into one the "
      + "market can no longer take back.",
    stealValue: 4,
    complexity: 2,
    risk: "safe",
    tags: ["Trailing Stop", "Position Management"],
    re: /OrderModify\s*\(/,
    needs: [/(Bid|Ask)\s*[-+]\s*(\w+\s*\*\s*Point|Point\s*\*)/],
  },
  {
    id: "trailing-entry",
    title: "Moving pending order",
    category: "entry",
    summary:
      "Trails the ENTRY price of a pending order behind the market, so a breakout level that takes an "
      + "hour to fire is still entered at a sensible distance rather than from where price used to be.",
    stealValue: 5,
    complexity: 3,
    risk: "safe",
    tags: ["Entry Logic", "Pending Orders"],
    re: /OrderModify\s*\(/,
    needs: [/OP_(BUY|SELL)(STOP|LIMIT)/],
  },
  {
    id: "break-even",
    title: "Break-even / profit lock",
    category: "exit",
    summary:
      "Jumps the stop to entry (or entry plus a few points) once the trade is far enough ahead. From "
      + "that moment the ticket can only be closed for a gain.",
    stealValue: 4,
    complexity: 1,
    risk: "safe",
    tags: ["Trailing Stop", "Risk Control"],
    re: /OrderOpenPrice\s*\(\s*\)\s*[-+]\s*\w*\s*\*?\s*Point|BreakEven|Breakeven|BE_?Points/i,
  },
  {
    id: "martingale",
    title: "Loss-recovery lot progression (martingale)",
    category: "sizing",
    summary:
      "Position size increases after a loss so one win recovers the sequence. Works hundreds of times "
      + "and then does not work once; the sequence length that ends the account is a fixed number.",
    stealValue: 2,
    complexity: 2,
    risk: "hazard",
    tags: ["Martingale", "Lot Sizing", "Recovery"],
    // Three shapes, because real code writes this three ways: compounding the
    // lot in place; multiplying ANYTHING by a multiplier-named input, since
    // the common form is `lot = last * Multiplier` with the lot not on the
    // left; and a function whose name admits what it is.
    re: /(Lots?|Volume)\w*\s*\*=|\*\s*(Multiplier|Martingale|LotFactor|LotExponent|Coef|Koef)\b|\b(NextLot|IncreaseLot|RecoveryLot|MartingaleLot)\s*\(/i,
  },
  {
    id: "lot-multiplier-input",
    title: "Lot multiplier input",
    category: "sizing",
    summary:
      "An input whose name is the strategy: a multiplier applied to lot size between legs. Read the "
      + "default — at 2.0 from 0.02 the tenth leg is 10.24 lots.",
    stealValue: 1,
    complexity: 1,
    risk: "hazard",
    tags: ["Martingale", "Lot Sizing"],
    re: /\b(input|extern)\s+double\s+\w*(Multiplier|Martingale|LotFactor|LotExponent)\w*/i,
  },
  {
    id: "risk-percent-sizing",
    title: "Risk-percent position sizing",
    category: "sizing",
    summary:
      "Lot size derived from account equity and the stop distance, so every trade risks the same "
      + "fraction of the account instead of the same number of lots.",
    stealValue: 5,
    complexity: 3,
    risk: "safe",
    tags: ["Lot Sizing", "Risk Control", "Known Worst Case"],
    re: /Account(Equity|Balance|FreeMargin)\s*\(\s*\)\s*\*\s*\w*(Risk|Percent)/i,
  },
  {
    id: "grid",
    title: "Grid ladder",
    category: "structure",
    summary:
      "A ladder of orders at fixed spacing either side of price. Prints money in a range and dies in "
      + "a trend, because every rung on the wrong side stays open.",
    stealValue: 2,
    complexity: 3,
    risk: "hazard",
    tags: ["Grid", "Basket Exposure", "Structure"],
    re: /\b(input|extern)\s+\w+\s+\w*(GridStep|GridSize|GridDistance|StepPips|PipStep|Distance)\w*/i,
  },
  {
    id: "hedging",
    title: "Simultaneous both-side book",
    category: "structure",
    summary:
      "Holds buys and sells at the same time on purpose. Requires a hedging, non-FIFO account — on a "
      + "netting broker this is silently a different strategy.",
    stealValue: 3,
    complexity: 3,
    risk: "caution",
    tags: ["Hedging", "Broker Requirements", "Basket Exposure"],
    re: /OP_BUY\b/,
    // Both order types are not enough on their own — nearly every EA mentions
    // both. The second condition is evidence of the book being held as TWO
    // sides: a hedge/lock call (anywhere in the name, because real code writes
    // `OpenHedge()`, not `Hedge()`), or per-side state tracked separately.
    needs: [
      /OP_SELL\b/,
      /\w*(Hedge|hedge)\w*\s*\(|\w*(Lock|lock)\w*\s*\(|OppositeType|ReverseType|g_(long|short)\b|(long|short)(Lots|Count|Side)\b/,
    ],
  },
  {
    id: "basket-close",
    title: "Basket close on total profit",
    category: "exit",
    summary:
      "Closes every open position together once the BOOK is worth a target, rather than judging each "
      + "ticket on its own. The right way to manage any stack of positions.",
    stealValue: 5,
    complexity: 2,
    risk: "safe",
    tags: ["Basket Exposure", "Position Management", "Profit Taking"],
    re: /(Total|Basket|Sum|Floating)\w*(Profit|PL|Pnl)\b|OrderProfit\s*\(\s*\)\s*\+\s*OrderSwap/i,
  },
  {
    id: "weighted-average-entry",
    title: "Weighted-average basket entry",
    category: "structure",
    summary:
      "Computes the volume-weighted entry of a stack, which is the only entry price a basket really "
      + "has. Everything else about managing multiple positions depends on getting this right.",
    stealValue: 5,
    complexity: 2,
    risk: "safe",
    tags: ["Basket Exposure", "Position Management"],
    re: /OrderOpenPrice\s*\(\s*\)\s*\*\s*OrderLots\s*\(\s*\)|avgPrice|AveragePrice|weightedAvg/i,
  },
  {
    id: "drawdown-guard",
    title: "Equity drawdown guard",
    category: "risk",
    summary:
      "Measures equity against a peak or the balance and acts when the gap opens too far. The one "
      + "control a strategy having a good idea is not allowed to argue with.",
    stealValue: 5,
    complexity: 2,
    risk: "safe",
    tags: ["Drawdown Control", "Risk Control", "Always-On"],
    re: /AccountEquity\s*\(\s*\)/,
    needs: [/(peak|Peak|maxEquity|MaxEquity|AccountBalance\s*\(\s*\))/, /(DrawDown|Drawdown|DD)\w*/i],
  },
  {
    id: "stop-level-clamp",
    title: "Broker stop-level clamp",
    category: "execution",
    summary:
      "Asks the server what it will accept before sending a stop, instead of discovering it in the "
      + "error log. Removes most of the order errors an EA logs in a week.",
    stealValue: 5,
    complexity: 1,
    risk: "safe",
    tags: ["Execution", "Risk Control"],
    re: /MODE_STOPLEVEL/,
  },
  {
    id: "freeze-level",
    title: "Freeze-level handling",
    category: "execution",
    summary:
      "Checks the band inside which the server refuses to modify an order at all. Rare, and the "
      + "difference between a trailing routine that works and one that logs errors near the trigger.",
    stealValue: 5,
    complexity: 1,
    risk: "safe",
    tags: ["Execution"],
    re: /MODE_FREEZELEVEL/,
  },
  {
    id: "spread-filter",
    title: "Spread gate",
    category: "filter",
    summary:
      "Refuses to trade when the live spread is wider than the edge. For anything short-term this is "
      + "not a filter, it is the difference between a positive and a negative expectancy.",
    stealValue: 4,
    complexity: 1,
    risk: "safe",
    tags: ["Execution", "Spread Sensitive", "Filters"],
    re: /MODE_SPREAD|\(\s*Ask\s*-\s*Bid\s*\)\s*\/\s*Point|MaxSpread/i,
  },
  {
    id: "time-filter",
    title: "Session / time filter",
    category: "filter",
    summary:
      "Stands the EA down outside chosen hours or days. Most strategies improve more by not trading "
      + "at the wrong time than by entering better at the right one.",
    stealValue: 4,
    complexity: 1,
    risk: "safe",
    tags: ["Filters", "Always-On"],
    re: /\b(input|extern)\s+\w+\s+\w*(StartHour|EndHour|TradeFrom|TradeTo|SessionStart|StopHour|GMTOffset)\w*/i,
  },
  {
    id: "news-filter",
    title: "News blackout",
    category: "filter",
    summary:
      "Stops opening risk around scheduled releases. Worth lifting as a stand-down rule even into "
      + "strategies that have nothing to do with news.",
    stealValue: 4,
    complexity: 4,
    risk: "safe",
    tags: ["Filters", "News"],
    re: /\bNews\w*(Filter|Stop|Avoid|Minutes|Calendar)|calendar\.|ffcal/i,
  },
  {
    id: "magic-number",
    title: "Magic-number ownership",
    category: "infra",
    summary:
      "Claims only its own positions, by magic number and symbol. Without it an EA will manage — and "
      + "close — trades belonging to you or to another EA on the same account.",
    stealValue: 5,
    complexity: 1,
    risk: "safe",
    tags: ["Restart Safe", "Position Management"],
    re: /OrderMagicNumber\s*\(\s*\)\s*(==|!=)/,
  },
  {
    id: "book-rescan",
    title: "Per-tick book rescan",
    category: "infra",
    summary:
      "Rebuilds its state from the broker's book every tick instead of remembering it, so a restart, "
      + "a disconnect or a broker-side close leaves it holding the truth.",
    stealValue: 5,
    complexity: 2,
    risk: "safe",
    tags: ["Restart Safe", "Always-On", "Position Management"],
    re: /for\s*\([^)]*OrdersTotal\s*\(\s*\)/,
  },
  {
    id: "persisted-state",
    title: "State that survives a restart",
    category: "infra",
    summary:
      "Keeps figures a restart must not reset — a peak equity, a lock flag — in global variables or a "
      + "file. Without it a restart hands the EA a clean sheet it has not earned.",
    stealValue: 4,
    complexity: 2,
    risk: "safe",
    tags: ["Restart Safe", "Always-On"],
    re: /GlobalVariable(Set|Get|Check)|FileWrite|FileOpen/,
  },
  {
    id: "partial-close",
    title: "Partial close / scale out",
    category: "exit",
    summary:
      "Closes part of a position at a target and runs the rest. Banks something while keeping a trade "
      + "alive for the move that pays for the month.",
    stealValue: 4,
    complexity: 2,
    risk: "safe",
    tags: ["Position Management", "Profit Taking"],
    re: /OrderClose\s*\([^,]+,\s*OrderLots\s*\(\s*\)\s*(\*|\/)|PartialClose|ClosePercent/i,
  },
  {
    id: "max-orders-cap",
    title: "Maximum open orders cap",
    category: "risk",
    summary:
      "A hard ceiling on how many positions may be open at once — the one guard a ladder or recovery "
      + "sequence has, and the number that really decides its worst case.",
    stealValue: 4,
    complexity: 1,
    risk: "safe",
    tags: ["Risk Control", "Basket Exposure", "Known Worst Case"],
    re: /\b(input|extern)\s+int\s+\w*(MaxOrders|MaxTrades|MaxPositions|MaxLevels|MaxSequence)\w*/i,
  },
  {
    id: "virtual-stop",
    title: "Virtual (hidden) stop",
    category: "risk",
    summary:
      "Stops held in the EA rather than on the server. Real technique with one fatal flaw: when the "
      + "terminal is closed the stop does not exist and the position does.",
    stealValue: 3,
    complexity: 2,
    risk: "caution",
    tags: ["Virtual Stop", "Risk Control"],
    re: /\b(Virtual|Hidden|Invisible)(Stop|SL|TP)\w*/i,
  },
  {
    id: "atr-sizing",
    title: "Volatility-scaled distances",
    category: "sizing",
    summary:
      "Stops, targets or spacing scaled by ATR instead of fixed points, so the same settings behave "
      + "the same way on a quiet day and a violent one.",
    stealValue: 5,
    complexity: 2,
    risk: "safe",
    tags: ["Risk Control", "Market Structure"],
    re: /iATR\s*\(/,
  },
  {
    id: "multi-timeframe",
    title: "Multi-timeframe context",
    category: "entry",
    summary:
      "Reads a higher timeframe for direction and a lower one for the trigger, so entries are taken "
      + "with the bigger move rather than against it.",
    stealValue: 4,
    complexity: 3,
    risk: "safe",
    tags: ["Entry Logic", "Market Structure"],
    re: /PERIOD_(M5|M15|M30|H1|H4|D1|W1|MN1)/,
  },
  {
    id: "one-per-bar",
    title: "One signal per bar",
    category: "filter",
    summary:
      "Remembers the bar it last acted on, so a condition true for a whole candle opens one position "
      + "and not forty. The cheapest bug fix in trading code.",
    stealValue: 4,
    complexity: 1,
    risk: "safe",
    tags: ["Filters", "Entry Logic"],
    re: /lastBar|LastBarTime|prevTime\s*==\s*Time\[0\]|Time\[0\]\s*==\s*\w*(last|prev)/i,
  },
  {
    id: "retry-on-error",
    title: "Order retry and error handling",
    category: "execution",
    summary:
      "Reads GetLastError and responds to requotes and busy contexts instead of dropping the order "
      + "and carrying on as though it had been placed.",
    stealValue: 4,
    complexity: 2,
    risk: "safe",
    tags: ["Execution"],
    re: /GetLastError\s*\(\s*\)/,
    needs: [/(RefreshRates|IsTradeContextBusy|Sleep\s*\()/],
  },
  {
    id: "dashboard",
    title: "On-chart dashboard",
    category: "diagnostics",
    summary:
      "Draws its state on the chart. Worth having in anything left running: an EA you cannot see the "
      + "reasoning of is one you will switch off at the worst moment.",
    stealValue: 3,
    complexity: 2,
    risk: "safe",
    tags: ["Diagnostics"],
    re: /ObjectCreate\s*\(|Comment\s*\(/,
  },
  {
    id: "logging",
    title: "Decision logging",
    category: "diagnostics",
    summary:
      "Prints what it decided and why. The difference between an EA you can debug after a bad week "
      + "and one you can only guess about.",
    stealValue: 3,
    complexity: 1,
    risk: "safe",
    tags: ["Diagnostics"],
    re: /Print\s*\(|PrintFormat\s*\(/,
  },
];

// --- risk tells -------------------------------------------------------------

interface TellDef {
  id: string;
  label: string;
  why: string;
  weight: number;
  /** Fires when this matches… */
  re?: RegExp;
  /** …or, for an absence tell, when this does NOT match. */
  missing?: RegExp;
}

const TELLS: TellDef[] = [
  {
    id: "no-stop-loss",
    label: "No stop loss anywhere",
    why:
      "Nothing in this file sets a stop. A position with no stop has no knowable worst case, and one "
      + "trade like that pays for a month of good ones.",
    weight: 35,
    missing: /OrderStopLoss\s*\(\s*\)|OrderSend\s*\([^)]*,\s*(?!0\s*,)\s*\w+\s*,[^)]*\)|StopLoss/i,
  },
  {
    id: "martingale-sizing",
    label: "Size grows after a loss",
    why:
      "The sequence length that bankrupts the account is a fixed number, the market reaches it "
      + "eventually, and no entry filter changes that — it only changes how long you wait.",
    weight: 30,
    re: /(Lots?|Volume)\w*\s*\*=|\*\s*(Multiplier|Martingale|LotFactor|LotExponent|Coef|Koef)\b|\b(NextLot|IncreaseLot|RecoveryLot|MartingaleLot)\s*\(/i,
  },
  {
    id: "unbounded-ladder",
    label: "Ladder with no order cap",
    why:
      "Grid spacing is configured but nothing limits how many rungs can be open. The worst case is "
      + "then bounded only by the account balance.",
    weight: 20,
    re: /\b(input|extern)\s+\w+\s+\w*(GridStep|PipStep|StepPips|GridDistance)\w*/i,
  },
  {
    id: "no-magic",
    label: "No magic-number ownership check",
    why:
      "It does not distinguish its own positions from anyone else's, so it will manage and close "
      + "trades you opened by hand or that belong to another EA on the account.",
    weight: 12,
    missing: /OrderMagicNumber\s*\(\s*\)\s*(==|!=)/,
  },
  {
    id: "no-spread-check",
    label: "No spread check before trading",
    why:
      "Cost is never consulted. In the tester the spread is whatever was modelled; live, it widens "
      + "exactly when the EA most wants to act.",
    weight: 8,
    missing: /MODE_SPREAD|\(\s*Ask\s*-\s*Bid\s*\)|MaxSpread/i,
  },
  {
    id: "no-stoplevel",
    label: "Stops sent without asking the server",
    why:
      "No MODE_STOPLEVEL check. Stops too close to price are rejected, and an EA that does not notice "
      + "believes it is protected when it is not.",
    weight: 10,
    missing: /MODE_STOPLEVEL/,
  },
  {
    id: "hedging-unchecked",
    label: "Holds both sides without checking the account can",
    why:
      "On a netting or FIFO account the opposing leg is refused and the strategy silently becomes a "
      + "different one, with none of the risk properties it was built with.",
    weight: 10,
    re: /OP_BUY\b[\s\S]*OP_SELL\b/,
  },
  {
    id: "no-error-check",
    label: "Order results not checked",
    why:
      "Nothing reads GetLastError. A rejected order leaves the EA believing it has a position it does "
      + "not have, which is how a hedged book becomes a naked one.",
    weight: 14,
    missing: /GetLastError\s*\(\s*\)/,
  },
];

// --- the main entry point ---------------------------------------------------

const INDICATORS = [
  "iMA", "iRSI", "iATR", "iMACD", "iStochastic", "iBands", "iCCI", "iADX",
  "iFractals", "iIchimoku", "iMomentum", "iSAR", "iAO", "iWPR", "iEnvelopes",
];

export function analyzeSource(fileName: string, src: string): SourceAnalysis {
  const raw = src.split("\n");
  const clean = stripNoise(src);
  const lang: Lang = /\.mq5$/i.test(fileName) ? "mql5" : "mql4";

  // The EA's own name. `#property description` is the only one worth reading:
  // `copyright` is almost always a notice rather than a name, and taking it
  // offers "Copyright 2026" as the title of the record. A description that is
  // itself a copyright notice is rejected for the same reason, and then the
  // filename — which the owner chose — is the better answer.
  const prop = src.match(/#property\s+description\s+"([^"]{3,80})"/);
  const described = prop?.[1]?.trim();
  const looksLikeNotice = described ? /^(copyright|©|\(c\)|all rights)/i.test(described) : false;
  const declaredName =
    described && !looksLikeNotice ? described : fileName.replace(/\.[^.]+$/, "").trim();

  const inputs: { name: string; value: string }[] = [];
  const inputRe = /^\s*(?:input|extern)\s+\w+\s+(\w+)\s*=\s*([^;/]+)/gm;
  let m: RegExpExecArray | null;
  while ((m = inputRe.exec(clean)) !== null && inputs.length < 80) {
    inputs.push({ name: m[1], value: m[2].trim() });
  }

  // Features.
  const features: DetectedFeature[] = [];
  for (const d of DETECTORS) {
    if (d.needs && !d.needs.every((r) => hit(clean, r))) continue;
    if (d.not && d.not.some((r) => hit(clean, r))) continue;
    const evidence = find(clean, raw, d.re);
    if (evidence.length === 0) continue;
    features.push({
      id: d.id,
      title: d.title,
      category: d.category,
      summary: d.summary,
      stealValue: d.stealValue,
      complexity: d.complexity,
      risk: d.risk,
      evidence,
      code: extractBlock(raw, evidence[0].line),
      tags: d.tags,
    });
  }
  features.sort((a, b) => b.stealValue - a.stealValue || a.complexity - b.complexity);

  // Does this file open risk at all? Everything about the risk score depends
  // on the answer.
  const opensRisk = /OrderSend\s*\(|trade\.(Buy|Sell)\s*\(/.test(clean);

  // Tells.
  //
  // The absence tells — no stop, no magic number, no spread check — are only
  // meaningful for something that TRADES. A panel, an include, or a fragment
  // trips every one of them by not doing things it never needed to do, and a
  // 21-line calculator scoring "Extreme" is how a risk score stops being read.
  // Positive tells still fire either way: finding a lot multiplier in a file
  // is worth saying whoever calls it.
  const tells: RiskTell[] = [];
  for (const t of TELLS) {
    if (t.re) {
      const ev = find(clean, raw, t.re, 3);
      if (ev.length > 0) tells.push({ id: t.id, label: t.label, why: t.why, weight: t.weight, evidence: ev });
    } else if (t.missing && opensRisk && !hit(clean, t.missing)) {
      tells.push({ id: t.id, label: t.label, why: t.why, weight: t.weight, evidence: [] });
    }
  }
  const riskScore = Math.min(100, tells.reduce((n, t) => n + t.weight, 0));

  const indicators = INDICATORS.filter((i) => hit(clean, new RegExp(`\\b${i}\\s*\\(`)));

  const { strategy, confidence, why } = classifySource(clean, features);

  const notes: string[] = [];
  if (inputs.length === 0) notes.push("No inputs found — this may be a library or include file rather than an EA.");
  if (!/OrderSend\s*\(|trade\.(Buy|Sell)\s*\(/.test(clean))
    notes.push("Nothing here sends an order. It is a panel, an indicator or a helper, not an autonomous strategy.");
  if (raw.length < 40) notes.push("Very short file — likely a fragment rather than a complete EA.");

  return {
    kind: "source",
    fileName,
    lang,
    lines: raw.length,
    declaredName,
    inputs,
    strategy,
    confidence,
    why,
    features,
    tells,
    riskScore,
    indicators,
    notes,
  };
}

/**
 * Which family this is, from what was detected.
 *
 * Ordered by how decisive the evidence is rather than by how common the family
 * is: a martingale that also reads a moving average is a martingale, and
 * filing it under "trend" because of the moving average is exactly the mistake
 * the how-it-fails taxonomy exists to prevent.
 */
function classifySource(
  clean: string,
  features: DetectedFeature[],
): { strategy: StrategyId; confidence: number; why: string } {
  const has = (id: string) => features.some((f) => f.id === id);

  if (!/OrderSend\s*\(|trade\.(Buy|Sell)\s*\(/.test(clean))
    return { strategy: "manual-tool", confidence: 0.9, why: "Nothing in the file sends an order — a panel or helper, not a strategy." };

  if (has("martingale") || has("lot-multiplier-input"))
    return { strategy: "martingale", confidence: 0.85, why: "Lot size is multiplied between legs; everything else is subordinate to that." };

  if (has("grid"))
    return { strategy: "grid", confidence: 0.75, why: "Fixed spacing between orders is configured as an input — a ladder, not a signal." };

  if (has("hedging"))
    return { strategy: "hedge-recovery", confidence: 0.7, why: "Opens the opposing side deliberately, so it is managing a lock rather than a direction." };

  if (/iRSI|iStochastic|iCCI|iWPR/.test(clean) && /(Oversold|Overbought|< *30|> *70)/i.test(clean))
    return { strategy: "mean-reversion", confidence: 0.55, why: "Oscillator thresholds used as the trigger — it fades moves rather than following them." };

  if (/iMA\s*\(|iADX|Highest\s*\(|Lowest\s*\(|iFractals/.test(clean))
    return { strategy: "trend", confidence: 0.5, why: "Trend or breakout references (moving averages, range extremes) drive entry." };

  if (/PERIOD_M1\b/.test(clean) || /TakeProfit\s*=\s*[1-9]\b|TakeProfit\s*=\s*1[0-5]\b/.test(clean))
    return { strategy: "scalper", confidence: 0.45, why: "Very small targets or an M1 context — the edge is a few points, so cost decides it." };

  return { strategy: "unknown", confidence: 0.2, why: "Nothing decisive found. Open it, or run a backtest and let the trades answer." };
}

/** What the analyzer knows how to look for — shown to the owner on the page. */
export const DETECTOR_COUNT = DETECTORS.length;
export const TELL_COUNT = TELLS.length;
export const DETECTOR_LIST = DETECTORS.map((d) => ({ title: d.title, category: d.category }));
