// ---------------------------------------------------------------------------
// The bot families.
//
// Filed by how they FAIL, not by what they read. This is the same taxonomy EA
// Lab uses to classify a tested .ex4, so a bot measured there and a bot filed
// here land in the same bucket.
//
// Each family carries four things, and the order is deliberate: how it makes
// money comes first because that is the sales pitch, how it dies comes second
// because that is the truth, and "what to steal" comes last because that is
// the only reason to keep a bot you would never run.
// ---------------------------------------------------------------------------

import type { StrategyId } from "./types";

export interface StrategyFamily {
  id: StrategyId;
  label: string;
  /** The one-line shape of it. */
  shape: string;
  /** How it makes money when it works. */
  earns: string;
  /** How it dies. Every one of these has killed accounts. */
  dies: string;
  /** How to recognise it in a backtest or an equity curve. */
  tell: string;
  /** What is worth lifting out of it even if the bot itself is unrunnable. */
  steal: string;
}

export const STRATEGY_FAMILIES: StrategyFamily[] = [
  {
    id: "trend",
    label: "Trend / breakout",
    shape: "Buys strength, sells weakness, holds while it runs.",
    earns:
      "A small number of large wins pay for a long tail of small losses. The edge is entirely in the "
      + "size of the winners, never in the hit rate — which is why a trend bot showing a 90% win rate "
      + "is not a trend bot, it is a bot with a hidden stop problem.",
    dies:
      "Range. Weeks of false breakouts, each one a small loss, while the equity curve bleeds at a "
      + "steady angle. It does not blow up; it grinds down, and most people switch it off three weeks "
      + "before the move it was built for.",
    tell:
      "Win rate 30–45%, average win several times the average loss, long flat-to-down stretches "
      + "between step-ups. If a trend bot's curve is smooth, it is curve-fitted.",
    steal:
      "Its structure filter — the test for whether there is room left to run before the next swing. "
      + "That one check improves entries in every other family.",
  },
  {
    id: "mean-reversion",
    label: "Mean reversion",
    shape: "Fades the move, expecting price to come back.",
    earns:
      "High hit rate, small consistent wins, a curve that looks like a pension fund's. Most of the "
      + "sellable backtests in the world are this family, for exactly that reason.",
    dies:
      "The one move that does not come back. The left tail is fat and arrives without warning: ten "
      + "months of 85% wins, then a single day that takes more than the ten months made.",
    tell:
      "Win rate above 75% with an average loss several times the average win. That ratio is the "
      + "signature, and it means the backtest has not yet met its own worst day.",
    steal:
      "Nothing about the entry. Steal its exit discipline — mean-reversion bots usually have the "
      + "best-written take-profit logic in the business, because it is the only part that ever fires.",
  },
  {
    id: "grid",
    label: "Grid",
    shape: "A ladder of orders either side of price, no stop, harvesting oscillation.",
    earns:
      "Range-bound noise, continuously. In a sideways market a grid prints money with no opinion "
      + "about direction at all, which is genuinely attractive and completely conditional.",
    dies:
      "A trend. Every rung on the wrong side stays open and the basket's loss grows without limit "
      + "while the EA keeps adding to it. Death is not a bad trade; it is a good month that never closes.",
    tell:
      "Flat, almost unnaturally regular profit, plus a floating drawdown figure that never appears in "
      + "the summary. Look at peak open exposure, not closed trades — EA Lab's NAKED column exists for "
      + "this family.",
    steal:
      "Its basket accounting: the weighted-average entry and single basket-level exit are the right "
      + "way to manage any stack of positions, including an honest one.",
  },
  {
    id: "martingale",
    label: "Martingale",
    shape: "Size increases after a loss until a win recovers the sequence.",
    earns:
      "Nothing, long-term. Short-term it recovers almost every drawdown, which is precisely what makes "
      + "it so convincing: the recovery works hundreds of times before it does not work once.",
    dies:
      "Once, completely. The sequence length that bankrupts the account is a fixed number, the market "
      + "reaches it eventually, and no amount of filtering changes the arithmetic — it only changes how "
      + "long you wait.",
    tell:
      "Lot sizes that step 0.01 → 0.02 → 0.04 after losing trades. One figure settles it: of the trades "
      + "opened right after a loss, the fraction that were larger than the trade that lost. Blind "
      + "martingale sits near 1.0.",
    steal:
      "The honest half of the idea, which is that recovery should be FUNDED. Fund the next position out "
      + "of profit already secured by the trailing stop, not out of the loss you are trying to undo. "
      + "That is the Profit-Funded Position Addition feature, and it is the same instinct with the "
      + "arithmetic the right way round.",
  },
  {
    id: "hedge-recovery",
    label: "Hedge recovery",
    shape: "Opens the opposite side to lock a loser, then works out of the lock.",
    earns:
      "Time. A hedged book stops moving, which converts an urgent loss into a position you can think "
      + "about — and sometimes the unwind really does come out ahead.",
    dies:
      "Holding naked size. The lock costs the spread and solves nothing on its own, so the EA must "
      + "eventually unhedge, and it unhedges into the same market that caused the problem. Accounts end "
      + "with a book that looks flat and is not.",
    tell:
      "Gross exposure enormous, net exposure near zero, and the gap between them swinging. Requires a "
      + "hedging, non-FIFO account; a bot in this family on a FIFO broker is silently a different bot.",
    steal:
      "The account-capability check at startup — detect netting or FIFO and stand down in words rather "
      + "than degrade into half a strategy. Every always-on EA needs that, whatever family it is in.",
  },
  {
    id: "scalper",
    label: "Scalper",
    shape: "Many tiny trades, held seconds to minutes, taking a few points each.",
    earns:
      "Volume. A small positive expectancy repeated thousands of times, which is a real edge when the "
      + "cost per trade stays low.",
    dies:
      "Cost. The edge is a handful of points and the spread is a handful of points, so a widened spread, "
      + "a slower fill or a broker's execution profile does not reduce the profit — it reverses the sign. "
      + "Most scalpers that work in the tester are testing against a spread the broker does not offer.",
    tell:
      "Thousands of trades, average win and loss both tiny, and a backtest that collapses when you "
      + "raise the modelled spread by two points. Run that test; it takes a minute and settles the bot.",
    steal:
      "Its execution hygiene: spread gate, freeze-level check and re-quote handling before every order "
      + "operation. A slow strategy with a scalper's execution discipline loses noticeably less.",
  },
  {
    id: "news",
    label: "News / event",
    shape: "Positions around a scheduled release and takes the resulting move.",
    earns:
      "The gap. Volatility is real and briefly directional, and a straddle placed properly captures it.",
    dies:
      "Slippage. The fill you get in the two seconds that matter is not the fill the tester gave you, "
      + "pending orders are frozen exactly when they would trigger, and the broker's stop level widens "
      + "at the same moment.",
    tell:
      "Backtest results that cluster on a few calendar dates. Check whether the tester modelled the "
      + "spread widening — almost none do.",
    steal:
      "Its calendar awareness as a FILTER rather than a trigger. Most strategies improve by standing "
      + "down through a release; very few improve by trading one.",
  },
  {
    id: "arbitrage",
    label: "Arbitrage / latency",
    shape: "Two venues, one price, trade the lag between them.",
    earns:
      "A genuine structural inefficiency, while it lasts.",
    dies:
      "The lag closing, or the broker noticing. Measured on this machine: a 16ms lead-lag between two "
      + "feeds is real and completely gone once fill delay reaches 30ms — and a retail fill is slower "
      + "than that. The edge exists and is not reachable from here.",
    tell:
      "Requires two connections and a measured latency figure. If nobody has measured the fill delay, "
      + "the strategy has not been evaluated, only described.",
    steal:
      "The habit of measuring the execution path before trusting a strategy that depends on it. Written "
      + "up in the Forex HFT measurement already done here.",
  },
  {
    id: "manual-tool",
    label: "Panel / tool",
    shape: "Not an autonomous strategy — a trade manager, dashboard or utility.",
    earns:
      "Nothing by itself, and it should not be rated as though it did.",
    dies:
      "Being filed as a strategy and compared against one. A trailing-stop manager with no entry logic "
      + "will show whatever the person clicking the buttons showed.",
    tell:
      "Buttons, or an input list that is all about managing positions and silent about opening them.",
    steal:
      "Most of this vault. Trade managers are where the best position-management code lives, precisely "
      + "because the entry argument was never in the way.",
  },
  {
    id: "unknown",
    label: "Unfiled",
    shape: "Not yet classified.",
    earns: "—",
    dies: "—",
    tell: "Open it, run it, or pull it apart. An unfiled bot is an unanswered question, not a category.",
    steal: "—",
  },
];

export const STRATEGY_LABEL: Record<StrategyId, string> = STRATEGY_FAMILIES.reduce(
  (acc, f) => ({ ...acc, [f.id]: f.label }),
  {} as Record<StrategyId, string>,
);

export function familyFor(id: StrategyId): StrategyFamily {
  return STRATEGY_FAMILIES.find((f) => f.id === id) ?? STRATEGY_FAMILIES[STRATEGY_FAMILIES.length - 1];
}
