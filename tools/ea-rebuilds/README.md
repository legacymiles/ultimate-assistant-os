# EA rebuilds

Clean-room `.mq4` rebuilds of EAs that only exist as `.ex4`. Nothing here is decompiled:
each EA was run as a black box in the MT4 tester on the spare rig (`C:\coin demo 2`), and
its rules were measured from what it did. Working files (tick stream, logs, analysis
scripts) are in `C:\EA-Lab\re\`.

## TPS_Hedging_Rebuild.mq4 — "TPS Hedging Power EA 3.0"

Compiles with 0 errors and 0 warnings. Input names and defaults match the original, so its `.set` files load unchanged.

### The strategy

Two independent baskets, one buy and one sell, both always running.

| Rule | Measured |
|---|---|
| Lots | `min_lots × seq(progression, k)`; 0 flat, 1 linear, 2 doubling, 3 fibonacci (1,1,2,3,5,8) |
| Grid | next order when price is `grid_size × seq(gs_progression, k)` points against the newest ticket |
| Depth | `max_positions` per side, and no stop-loss |
| Money | all profit is account money including commission and swap. The "2-point offset" seen at first was the account's $2/lot commission |
| Grid trigger | the newest order alone is down `grid_size × seq` points in money |
| Exit | the lock arms once peak > `take_profit` × the newest order's lots (the panel's "Profit goal": $0.40/$0.60/$1.00/$1.60). The side then closes when profit < `profit_lock` × peak; both comparisons are strict |
| `account_risk` | if drawdown ≥ this fraction of balance, close everything and stop for good |
| `unbalance_control` | a new basket's base lot = other side's lots × seq(n−2)/sum(n) |
| `max_spread` | no new orders above this spread (30 with a 40 spread: 0 trades) |
| `equity_warning` | display only; 0.01 changed no trade |

With the default `grid_size=20`, the first two grid steps are smaller than the spread. That is why each basket opens three orders at once.

### How close the rebuild is (v2)

- The close rule reproduces **748 of 772 baskets tick-exact (97%)** across 11 input variants.

| Same tester run | Operations identical, in order | Trades | Max DD (orig / rebuild) |
|---|---|---|---|
| August month | 1,373 / 1,442 (95%) | 721 / 721 | 3.80% / 2.91% |
| Linear lots, grid 40 | 546 / 616 | 308 / 308 | 7.25% / 7.26% |
| `account_risk` 0.1 | 486 / 494 | 247 / 246 | 2.83% / 2.83% |

- The original fires the kill switch one tick later than the rebuild.
- Least certain: whether `unbalance_control` uses `max_positions` or a fixed 6.

### Visual layer

Copied from captures of the original running in visual mode:
- **Badge:** an MT4 button in the top-left corner. Green (0,128,0) with white text while trading; gold (255,215,0) with grey text once a side reaches max positions.
- **Panel:** a `Comment()` with the same sections, labels and number formats as the original (BUY/SELL blocks, the status code, equity and drawdown, settings, the GlobalVariable ID).
- **Margin-call line:** a dashed horizontal line from `show_forecast`. The formula fits the original's printed price to within $2 on three frames.

The rebuild labels itself "TPS Hedging Rebuild" rather than using the original's name. Two things are my own guesses, because they never appeared in any capture: the green-state status text ("Code GREEN: Trading") and the red state, which is assumed to fire on `equity_warning` or the kill switch.

### The risk number that matters

This strategy is chaotic. Over the same August, changing **only the tester spread**
moved the **original** EA's max drawdown like this:

| Spread (points) | Max DD |
|---|---|
| 18 | 5.5% |
| 20 | 3.8% |
| 21 | 4.1% |
| 25 | 27.1% |

One basket closing a few ticks differently decides which side is stuck when a trend starts. A stuck 6-level basket with no stop sinks the whole way: the rebuild's path reached 38.5% the same month.

Read any single backtest of this EA as one draw, not as its risk. `account_risk` is the only real brake, and the default of 1 (100%) means it is off.

## Trailing Entry EA — not rebuilt yet

The password (12345678) is already its default input. It trades live: on the demo account it opened a buy 0.01 at 4135.45 with take-profit +30 points. In the tester it never trades on any timeframe or filter setting, so it is blocking backtests on purpose. It has to be decoded from live trading on the `C:\coin demo 3` demo.

Its inputs suggest a delayed trailing pending entry (`Dist`, `DelayOP`) feeding a martingale grid (`Multiple=1.3`, `PipStep`/`Level` bands, `MaxLevel=99`), with trailing and break-even. They are not enough to rebuild it.

A rebuild needs it to trade: the password, or its trade history from an account where it ran.
