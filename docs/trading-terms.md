# Trading Library — the words we agree on

_Generated from `src/lib/trading-library/library.ts` — edit there, then run_
_`LIBRARY_WRITE=1 npx vitest run src/lib/trading-library/library.test.ts`. On screen: Trading Studio › Library._

When the owner uses one of these words in a request, it means what is written here. **Said** is the
owner's own definition, word for word. **Means** is how Claude builds it. A word marked **Broad**
has kinds to pick from: name the kind you are building, or ask, before writing code.
In the text, "you" is the owner and "I" is Claude.

## Websites

### Myfxbook — https://www.myfxbook.com

Verified track records and deep statistics for a real MT4/MT5 account.

- Prove a bot's results: connect the account with the investor (read-only) password and the record is verified.
- Read win rate, profit factor, expectancy, drawdown and the monthly growth curve without building them ourselves.
- Compare a bot with public systems, and check the economic calendar and the community outlook (who is long, who is short).

Shows: Win Rate, Profit Factor, Expectancy, Maximum Drawdown, Sharpe Ratio, Recovery Factor, Risk-to-Reward (R:R)

### FX Blue — https://www.fxblue.com

Free live statistics publisher and trading tools for MT4/MT5.

- Publish an account's live stats with the FX Blue Publisher EA — a second, independent view next to Myfxbook.
- Use their free tools: trade simulator, correlation matrix, market sentiment and the Personal Trading Toolkit.
- Break results down by symbol, hour and day to find where a bot really earns and where it bleeds.

Shows: Win Rate, Profit Factor, Expectancy, Maximum Drawdown, Risk-to-Reward (R:R), Hedging

### MQL5 — https://www.mql5.com

MetaQuotes' home for MT4/MT5: the code reference, Code Base, Market, Signals and Freelance.

- Look up the exact MQL4/MQL5 function when an EA is written or fixed (the documentation is the source of truth).
- Find free EAs and indicators in the Code Base to study, and paid ones in the Market to fingerprint.
- Signals: watch or copy other traders' accounts; Freelance: the place EA jobs are posted.

Shows: Bayesian Optimization, Walk-Forward Optimization, Out-of-Sample Testing, Hedging, Maximum Drawdown, Profit Factor

## Measuring a strategy

_The numbers that say whether a bot is any good._

### Win Rate

Also: win %, hit rate, strike rate, winrate

- **Said:** Percentage of trades that are profitable.
- **Means:** Closed winning trades ÷ all closed trades. On its own it says nothing — a 90% win rate with a few huge losers loses money. Always read it with Risk-to-Reward or Expectancy.
- **Worked out:** winning trades ÷ total trades × 100
- **Good reading:** Depends on R:R. 40% is fine at 1:2; 70% is needed near 1:0.5.
- **Goes with:** Risk-to-Reward (R:R), Expectancy, Profit Factor

### Profit Factor

Also: pf

- **Said:** Gross profits divided by gross losses.
- **Means:** The first number to check on any backtest or live record. Above 1 makes money, below 1 loses it. A very high PF on few trades usually means curve fitting.
- **Worked out:** sum of winning trades ÷ |sum of losing trades|
- **Good reading:** 1.3–2.0 is healthy for a live bot. Over 3 on a backtest: suspect overfitting.
- **Goes with:** Expectancy, Win Rate, Recovery Factor

### Expectancy

Also: expected value, ev, average trade

- **Said:** Average expected profit or loss per trade.
- **Means:** What one more trade is worth on average, in money or in R. If it is positive the edge is real (given enough trades); if it is negative no money management fixes it.
- **Worked out:** (win rate × average win) − (loss rate × average loss)
- **Good reading:** Positive, measured over 100+ trades. Quote it in R as well as dollars.
- **Goes with:** Win Rate, Risk-to-Reward (R:R), Edge

### Risk-to-Reward (R:R)

Also: r:r, rr, risk reward, risk to reward, reward to risk, 1r

- **Said:** How much you risk compared with potential profit.
- **Means:** Stop-loss distance vs take-profit distance on a trade (planned), or average loss vs average win across trades (actual). When you say "1:2", it means risk 1 to make 2.
- **Worked out:** distance to stop ÷ distance to target (planned) · average loss ÷ average win (actual)
- **Good reading:** Read it with win rate: the pair decides expectancy.
- **Goes with:** Win Rate, Expectancy

### Maximum Drawdown

Also: max dd, max drawdown, mdd, drawdown, dd

- **Said:** Largest decline in account equity.
- **Means:** The deepest fall from a peak to the lowest point after it, measured on EQUITY (open trades included), not balance. Balance drawdown hides a grid or martingale sitting in a hole — always ask for equity.
- **Worked out:** (peak equity − lowest equity after it) ÷ peak equity × 100
- **Good reading:** Under 20–25% for a bot run with real money; whatever it is, size so you can live through twice that.
- **Goes with:** Recovery Factor, Monte Carlo Simulation, Hedging

### Sharpe Ratio

Also: sharpe

- **Said:** Return relative to volatility.
- **Means:** How smooth the returns are for the profit they make. It punishes up-swings as much as down-swings, so a bot with big winning days scores lower than it deserves — read Sortino next to it.
- **Worked out:** (average return − risk-free rate) ÷ standard deviation of returns
- **Good reading:** Above 1 is good, above 2 is very good (annualised, on daily returns).
- **Goes with:** Sortino Ratio, Maximum Drawdown

### Sortino Ratio

Also: sortino

- **Said:** Return relative to downside volatility.
- **Means:** Sharpe, but only the losing swings count as risk. The fairer number for bots that make money in bursts.
- **Worked out:** (average return − target) ÷ standard deviation of the negative returns only
- **Good reading:** Above 2 is good. Should be higher than the Sharpe of the same bot.
- **Goes with:** Sharpe Ratio, Maximum Drawdown

### Recovery Factor

Also: recovery

- **Said:** How well profits compensate for drawdown.
- **Means:** Net profit ÷ maximum drawdown in money. How many times over the bot has paid back its worst hole. MT4/MT5 strategy tester reports it.
- **Worked out:** net profit ÷ maximum drawdown (money)
- **Good reading:** Above 3 over the test; higher over a longer test.
- **Goes with:** Maximum Drawdown, Profit Factor

### Edge

Also: statistical edge, trading edge

- **Said:** A statistical advantage over the market.
- **Means:** A repeatable reason the bot should win more than it loses after spread, commission and slippage. Proven by positive expectancy that survives out-of-sample and Monte Carlo — not by a good-looking backtest.
- **Goes with:** Expectancy, Out-of-Sample Testing, Monte Carlo Simulation

## Testing & optimising

_How to know the numbers will hold on money it has not seen._

### Monte Carlo Simulation

Also: monte carlo, mc, monte-carlo

- **Said:** Tests how a strategy might perform across many randomized trade sequences.
- **Means:** Take the bot's real trades and reshuffle (or resample, or skip some, or worsen spread) thousands of times. The spread of results gives the drawdown you should actually expect — usually worse than the one backtest showed.
- **Good reading:** Plan for the 95th-percentile drawdown, not the backtest's.
- **Goes with:** Maximum Drawdown, Edge, Walk-Forward Optimization

### Bayesian Optimization

Also: bayesian optimisation, bayes opt, bayesian

- **Said:** Searches for robust parameters.
- **Means:** A smarter way to search an EA's inputs than trying every combination: it learns from each test which settings look promising and tries those next. Aim it at robust plateaus — settings whose neighbours also work — not the single best peak.
- **Goes with:** Walk-Forward Optimization, Out-of-Sample Testing

### Walk-Forward Optimization

Also: walk forward, wfo, walk-forward analysis, wfa

- **Said:** Testing whether optimized strategies continue working on unseen data.
- **Means:** Optimise on a window (say 12 months), then trade the next window (3 months) with those settings untouched; slide forward and repeat. The stitched-together unseen windows are the honest result.
- **Good reading:** Walk-forward efficiency (unseen profit ÷ optimised profit) above 50%.
- **Goes with:** Out-of-Sample Testing, Bayesian Optimization, Monte Carlo Simulation

### Out-of-Sample Testing

Also: out of sample, oos, forward test, holdout

- **Said:** Testing a strategy on data it wasn't developed on.
- **Means:** Keep a slice of history the bot never saw while being built or tuned, and test on it once at the end. If it falls apart there, the bot was fitted to noise. MT5's tester calls this the Forward period.
- **Goes with:** Walk-Forward Optimization, Edge

## Reading the market

_What the market is doing and who is pushing it._

### Gamma Exposure (GEX)

Also: gex, gamma exposure, dealer gamma

- **Said:** Options-market positioning that can influence price behavior.
- **Means:** How options dealers must hedge as price moves. Positive GEX: dealers sell rallies and buy dips, so price tends to pin and range. Negative GEX: they chase moves, so price runs further. For gold, read it from GLD / COMEX options.
- **Goes with:** Market Regime Detection, Liquidity Sweeps

### Market Regime Detection

Also: regime detection, market regime, regime filter, regime

- **Said:** Identifying trending, ranging, volatile, or quiet markets.
- **Means:** A filter the bot checks before it trades: is the market trending, ranging, wild or asleep right now? Each strategy only runs in the regimes it was built for (e.g. ADX, ATR percentile, a hidden-Markov model).
- **Kinds:**
  - *Trending* — Price keeps making new highs or lows — trend and breakout ideas work.
  - *Ranging* — Price bounces between levels — mean reversion works.
  - *Volatile* — Big fast candles — widen stops, cut size, or stand aside.
  - *Quiet* — Tiny candles — spread eats the edge; most bots should sleep.
- **Goes with:** Adaptive Algorithmic Trading, Mean Reversion, Gamma Exposure (GEX)

### Order Flow Analysis

Also: order flow, orderflow, footprint, delta

- **Said:** Studying buying and selling pressure.
- **Means:** Reading who is hitting the bid vs lifting the offer (delta, footprint, DOM). Spot forex has no central tape, so it means tick volume or a futures feed (GC for gold) used as a stand-in.
- **Goes with:** Volume Profile, Liquidity Sweeps

### Liquidity Sweeps

Also: liquidity sweep, stop hunt, stop run, liquidity grab, sweep

- **Said:** Price moves through liquidity areas where orders and stops may sit.
- **Means:** A quick push through an obvious high/low (where stops cluster), then a snap back. As a signal: wait for the sweep and the reclaim, then trade the other way.
- **Goes with:** Order Flow Analysis, Volume Profile, Gamma Exposure (GEX)

### Volume Profile

Also: vp, vpoc, poc, value area

- **Said:** Identifying prices with significant trading activity.
- **Means:** Volume stacked by PRICE, not time. The point of control (POC) and the value area (VAH/VAL) are the levels price is drawn back to or rejected from.
- **Goes with:** Order Flow Analysis, Mean Reversion, Liquidity Sweeps

## Strategy styles

_Families of ideas a bot can be built on._

### Mean Reversion

Also: mean-reversion, reversion, fade

- **Said:** Trading the expectation that price returns toward its average.
- **Means:** Sell when price is stretched far above an average (MA, VWAP, Bollinger band) and buy when it is far below. Works in ranging regimes; dies in strong trends, so it needs a regime filter and a hard stop.
- **Goes with:** Market Regime Detection, Statistical Arbitrage, Volume Profile

### Statistical Arbitrage

Also: stat arb, statarb, pairs trading, pairs

- **Said:** Exploiting statistical pricing relationships.
- **Means:** Trade two or more instruments that normally move together (XAUUSD vs XAGUSD, EURUSD vs GBPUSD) when the gap between them stretches, betting it closes. Needs the pair to be cointegrated, not merely correlated.
- **Goes with:** Mean Reversion, Hedging

### Adaptive Algorithmic Trading

Also: adaptive trading, adaptive algo, adaptive ea, adaptive

- **Said:** Systems that adjust their behavior to changing market conditions.
- **Means:** A bot whose settings move with the market (stops by ATR, size by volatility, strategy switched by regime), with rules fixed in advance. Not a bot that re-optimises itself on last week's data — that is curve fitting with extra steps.
- **Goes with:** Market Regime Detection, Walk-Forward Optimization

## Risk & positions

_Protecting the account while a trade is open._

### Hedging

Also: hedge, hedged, lock, locking

- **Said:** Pretty broad in what it can do.
- **Means:** Opening a position that gains when another one loses, to cap the damage. It is broad, so when you ask for hedging I ask which kind below — or name the one I picked — before building.
- **Broad — kinds (pick one):**
  - *Direct hedge (lock)* — Opposite trade, same symbol, same size — a buy and a sell on XAUUSD at once. Freezes the P/L; needs a hedging-mode account, not netting.
  - *Partial hedge* — Opposite trade at a smaller size, to slow a loss without freezing it.
  - *Grid / recovery hedge* — Opposite orders added as price moves against the basket, closed together at a basket target — the multi-order calculator's world. Drawdown is the risk.
  - *Correlated-pair hedge* — Offset with a related symbol (long EURUSD, short GBPUSD). Leaves spread risk between the two.
  - *Portfolio hedge* — Several bots chosen so their losing periods don't overlap.
  - *Options hedge* — Buy a put/call against the position. Not on most MT4 brokers.
- **Goes with:** Maximum Drawdown, Statistical Arbitrage, Risk-to-Reward (R:R)
