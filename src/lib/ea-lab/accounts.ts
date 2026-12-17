// ---------------------------------------------------------------------------
// EA Lab — the trading accounts the bench can reach.
//
// This file exists because of one rule, and the rule is the whole design: the
// PASSWORD NEVER LEAVES THE PC. The hub is on Cloudflare; it stores what a
// spreadsheet row needs to be useful — label, broker, server, login number,
// what kind of money is behind it, what is running on it — and nothing that
// could be used to sign in. The secret half lives in the runner's own store on
// the machine with MetaTrader on it, because the runner is the only thing that
// ever needs it: it hands it to terminal.exe on the command line and forgets.
//
// So `TradingAccount` below has no password field at all. Not an optional one,
// not a masked one — none. A shape that cannot carry a secret cannot leak one
// by being logged, synced or serialised into somebody's browser cache.
// ---------------------------------------------------------------------------

export type Platform = "mt4" | "mt5";

/**
 * What kind of money is behind the account. This is not a label for tidiness —
 * `canForwardTest` reads it, and it is the thing standing between an untested
 * bot and real money.
 */
export type AccountKind = "demo" | "real" | "prop";

export interface TradingAccount {
  id: string;
  /** The owner's own name for it: "coin 3 god", "fbs US 1". */
  label: string;
  platform: Platform;
  broker: string;
  /** MetaTrader's server name, e.g. "Coinexx-Live". Results are not portable across these. */
  server: string;
  /** The account number. Useless on its own — the password is what signs in. */
  login: string;
  kind: AccountKind;
  currency: string;
  notes: string;
  /** True when the runner holds a password for this account. Set by the runner, never by the browser. */
  hasPassword: boolean;
  /**
   * Set by the owner, deliberately, to allow forward tests on a REAL account.
   * Expires: a timestamp, not a boolean, so arming is something you do today
   * and not something that quietly stays true for a year.
   */
  armedUntil?: number;
  addedAt: number;
}

/** What the terminal reported last time the runner looked. */
export interface AccountState {
  accountId: string;
  balance: number;
  equity: number;
  /** Open positions right now. */
  openPositions: number;
  /** Lots open right now, net of nothing — gross. */
  openLots: number;
  /** EA names seen attached to charts, from the reporter. */
  running: string[];
  /** When the runner last heard from this account's terminal. */
  at: number;
  /** Set when the last login attempt failed, in the owner's words. */
  error?: string;
}

const KIND_WORDS: { re: RegExp; kind: AccountKind }[] = [
  { re: /\bdemo\b|\bpractice\b|\btrial\b/i, kind: "demo" },
  { re: /\bfxify\b|\bftmo\b|\bprop\b|\bchallenge\b|\balchemy\b|\bfunded\b/i, kind: "prop" },
  { re: /\blive\b|\breal\b/i, kind: "real" },
];

/**
 * Guess the kind from the server and broker, for the moment an account is
 * first typed in. A guess only — the owner can always say otherwise, and
 * `canForwardTest` trusts the stored `kind`, never this.
 *
 * Defaults to "real". Guessing "demo" and being wrong puts a bot on live money;
 * guessing "real" and being wrong costs one extra click.
 */
export function guessKind(server: string, broker = ""): AccountKind {
  const hay = `${server} ${broker}`;
  for (const { re, kind } of KIND_WORDS) if (re.test(hay)) return kind;
  return "real";
}

export function normalizeAccount(raw: Partial<TradingAccount>, now = Date.now()): TradingAccount | null {
  const login = String(raw.login ?? "").trim();
  const server = String(raw.server ?? "").trim();
  // Without these two a row cannot identify an account, so it is not one.
  if (!login || !server) return null;
  const broker = String(raw.broker ?? "").trim();
  const platform: Platform = raw.platform === "mt5" ? "mt5" : "mt4";
  return {
    id: String(raw.id ?? "").trim() || `acct_${login}_${platform}`,
    label: String(raw.label ?? "").trim() || `${broker || server} ${login}`,
    platform,
    broker,
    server,
    login,
    kind: raw.kind === "demo" || raw.kind === "real" || raw.kind === "prop" ? raw.kind : guessKind(server, broker),
    currency: String(raw.currency ?? "USD").trim().toUpperCase() || "USD",
    notes: String(raw.notes ?? ""),
    hasPassword: raw.hasPassword === true,
    armedUntil: typeof raw.armedUntil === "number" && raw.armedUntil > now ? raw.armedUntil : undefined,
    addedAt: typeof raw.addedAt === "number" ? raw.addedAt : now,
  };
}

/** How long an "arm this real account" decision lasts. Deliberately short. */
export const ARM_WINDOW_MS = 60 * 60 * 1000;

export type ForwardVerdict = { ok: true } | { ok: false; reason: string };

/**
 * May this account be used for a forward test right now?
 *
 * Demo accounts: always. That is what they are for.
 *
 * Prop accounts: never. A prop account has rules the bench cannot see — daily
 * loss limits, news windows — and breaching one does not cost a drawdown, it
 * costs the account. The bench refuses rather than guesses.
 *
 * Real accounts: only inside a window the owner opened by hand, and only for a
 * bot that has actually been measured. An unrated bot on real money is the
 * exact accident this whole app exists to prevent.
 */
export function canForwardTest(
  account: TradingAccount,
  opts: { rated: boolean; now?: number; paper?: { ok: boolean; reason?: string } } = { rated: false },
): ForwardVerdict {
  const now = opts.now ?? Date.now();
  if (!account.hasPassword) {
    return { ok: false, reason: "No password is saved for this account on your PC, so the bench cannot sign in to it." };
  }
  if (account.kind === "demo") return { ok: true };
  if (account.kind === "prop") {
    return {
      ok: false,
      reason:
        "This is a prop account. Its rules — daily loss limits, news windows — are not visible to the bench, " +
        "and breaking one costs the account rather than a drawdown. Forward test on a demo of the same broker instead.",
    };
  }
  if (!opts.rated) {
    return {
      ok: false,
      reason: "This bot has no out-of-sample result yet. Measure it first; a real account is not the place to find out.",
    };
  }
  // Paper first. A good out-of-sample rating is a statement about the past;
  // two weeks on a live demo feed is the only thing that has met a real
  // spread, a real fill and a real weekend gap. Checked BEFORE the arm so the
  // owner is not invited to arm an account for a bot that cannot use it.
  if (opts.paper && !opts.paper.ok) {
    return {
      ok: false,
      reason: opts.paper.reason
        ?? "It has not completed a paper trade on a demo account yet, so it does not go near real money.",
    };
  }
  if (!account.armedUntil || account.armedUntil <= now) {
    return {
      ok: false,
      reason: "This is a real-money account. Arm it first — the arm lasts an hour and then closes by itself.",
    };
  }
  return { ok: true };
}

/** Arm a real account for the window above. Demo accounts never need it. */
export function arm(account: TradingAccount, now = Date.now()): TradingAccount {
  return { ...account, armedUntil: now + ARM_WINDOW_MS };
}

export function disarm(account: TradingAccount): TradingAccount {
  const { armedUntil: _dropped, ...rest } = account;
  return rest;
}

/**
 * Accounts in the order the owner thinks about them: the ones with money at
 * risk first, then the practice ones, then by name.
 */
const KIND_ORDER: Record<AccountKind, number> = { real: 0, prop: 1, demo: 2 };

export function sortAccounts(accounts: readonly TradingAccount[]): TradingAccount[] {
  return [...accounts].sort(
    (a, b) => KIND_ORDER[a.kind] - KIND_ORDER[b.kind] || a.label.localeCompare(b.label),
  );
}

export interface AccountTotals {
  accounts: number;
  byKind: Record<AccountKind, number>;
  /** Summed per currency, because adding USD to EUR would be a lie. */
  balance: Record<string, number>;
  equity: Record<string, number>;
  /** Accounts the runner has not heard from in over a day. */
  stale: number;
  running: number;
}

const DAY = 86_400_000;

export function totals(
  accounts: readonly TradingAccount[],
  states: ReadonlyMap<string, AccountState>,
  now = Date.now(),
): AccountTotals {
  const out: AccountTotals = {
    accounts: accounts.length,
    byKind: { demo: 0, real: 0, prop: 0 },
    balance: {},
    equity: {},
    stale: 0,
    running: 0,
  };
  for (const a of accounts) {
    out.byKind[a.kind]++;
    const s = states.get(a.id);
    if (!s) continue;
    if (now - s.at > DAY) out.stale++;
    out.running += s.running.length;
    out.balance[a.currency] = (out.balance[a.currency] ?? 0) + s.balance;
    out.equity[a.currency] = (out.equity[a.currency] ?? 0) + s.equity;
  }
  return out;
}

/**
 * Open profit as the terminal sees it: equity minus balance. Positive means
 * the open book is in front. Null when the runner has never reported.
 */
export function openProfit(state: AccountState | undefined): number | null {
  return state ? state.equity - state.balance : null;
}
