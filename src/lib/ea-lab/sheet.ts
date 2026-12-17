// ---------------------------------------------------------------------------
// EA Lab — the sheet.
//
// The owner has kept their trading accounts and their bot results in a Google
// spreadsheet with the passwords typed into column E. This replaces it. Two
// sheets, one shape, so a single renderer draws both and a single writer
// exports either: Accounts (what you can sign in to) and Bots (what has been
// measured).
//
// Every cell carries BOTH a sortable value and the string to show, because the
// two are never the same thing — "231×" sorts as 231, "—" sorts as nothing at
// all, and a sheet that sorts on its own display text puts "9" after "10".
//
// Pure. No fetch, no React, no Date.now() unless it is handed in.
// ---------------------------------------------------------------------------

import type { TradingAccount, AccountState } from "./accounts";
import { openProfit, sortAccounts } from "./accounts";
import { dayChange, type AccountSample } from "./live";

export type Tone = "good" | "warn" | "bad" | "faint" | undefined;

export interface Cell {
  /** What this cell sorts and exports as. Null sorts last in both directions. */
  v: number | string | null;
  /** What the screen shows. */
  d: string;
  tone?: Tone;
  /** A short uppercase tag drawn as a chip rather than text, e.g. "MT4", "DEMO". */
  badge?: string;
}

export type Align = "left" | "right";

export interface Column {
  key: string;
  label: string;
  align: Align;
  /** Hidden first when the screen is narrow. Lower survives longer. */
  priority: number;
  /** A column the owner can edit in place, on the Accounts sheet. */
  editable?: boolean;
  hint?: string;
}

export interface Row {
  id: string;
  cells: Record<string, Cell>;
}

export interface Sheet {
  id: "accounts" | "bots";
  title: string;
  columns: Column[];
  rows: Row[];
}

// --- formatting --------------------------------------------------------------

const DASH = "—";

export const text = (s: string | null | undefined, tone?: Tone): Cell =>
  s ? { v: s, d: s, tone } : { v: null, d: DASH, tone: "faint" };

export function money(n: number | null | undefined, currency = "USD", tone?: Tone): Cell {
  if (n === null || n === undefined || !Number.isFinite(n)) return { v: null, d: DASH, tone: "faint" };
  const sign = n < 0 ? "-" : "";
  const body = Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const symbol = currency === "USD" ? "$" : currency === "EUR" ? "€" : currency === "GBP" ? "£" : "";
  return { v: n, d: symbol ? `${sign}${symbol}${body}` : `${sign}${body} ${currency}`, tone };
}

/** A signed figure, where the sign is the point: open P/L, forward return. */
export function signed(n: number | null | undefined, suffix = "", tone?: Tone): Cell {
  if (n === null || n === undefined || !Number.isFinite(n)) return { v: null, d: DASH, tone: "faint" };
  const t = tone ?? (n > 0 ? "good" : n < 0 ? "bad" : undefined);
  return { v: n, d: `${n > 0 ? "+" : ""}${n.toFixed(2)}${suffix}`, tone: t };
}

export function percent(n: number | null | undefined, tone?: Tone): Cell {
  if (n === null || n === undefined || !Number.isFinite(n)) return { v: null, d: DASH, tone: "faint" };
  return { v: n, d: `${n.toFixed(1)}%`, tone };
}

/**
 * The naked-exposure column: a multiple of the base lot, and the one number on
 * this sheet that is allowed to shout. The thresholds are not arbitrary — past
 * about 4× the base lot a losing run stops being a drawdown and starts being
 * an account, which is why 4 and 10 are where the colour changes.
 */
export function multiple(n: number | null | undefined): Cell {
  if (n === null || n === undefined || !Number.isFinite(n) || n <= 0) return { v: null, d: DASH, tone: "faint" };
  const tone: Tone = n >= 10 ? "bad" : n >= 4 ? "warn" : undefined;
  return { v: n, d: `${n >= 100 ? Math.round(n) : n.toFixed(1)}×`, tone };
}

export function whole(n: number | null | undefined, tone?: Tone): Cell {
  if (n === null || n === undefined || !Number.isFinite(n)) return { v: null, d: DASH, tone: "faint" };
  return { v: n, d: n.toLocaleString("en-US"), tone };
}

/** "3 min ago", "2 days ago" — a sheet that says "never" is clearer than a blank. */
export function when(at: number | null | undefined, now: number): Cell {
  if (!at) return { v: null, d: "never", tone: "faint" };
  const s = Math.max(0, Math.round((now - at) / 1000));
  const d =
    s < 60 ? "just now"
    : s < 3600 ? `${Math.floor(s / 60)} min ago`
    : s < 86_400 ? `${Math.floor(s / 3600)} h ago`
    : `${Math.floor(s / 86_400)} d ago`;
  return { v: at, d, tone: now - at > 86_400_000 ? "faint" : undefined };
}

// --- the accounts sheet ------------------------------------------------------

const KIND_TONE: Record<string, Tone> = { demo: "good", real: "bad", prop: "warn" };

export const ACCOUNT_COLUMNS: Column[] = [
  { key: "label", label: "Label", align: "left", priority: 0, editable: true },
  { key: "platform", label: "Platform", align: "left", priority: 2 },
  { key: "broker", label: "Broker", align: "left", priority: 1, editable: true },
  { key: "login", label: "Login", align: "left", priority: 0, editable: true },
  { key: "password", label: "Password", align: "left", priority: 2, hint: "Held on your PC only. The website never receives it." },
  { key: "server", label: "Server", align: "left", priority: 1, editable: true },
  { key: "balance", label: "Balance", align: "right", priority: 0 },
  { key: "equity", label: "Equity", align: "right", priority: 1 },
  { key: "open", label: "Open P/L", align: "right", priority: 2 },
  { key: "today", label: "Today", align: "right", priority: 1, hint: "Equity now against the last reading before midnight, in your own timezone." },
  { key: "running", label: "Running", align: "left", priority: 1 },
  { key: "seen", label: "Last seen", align: "left", priority: 3 },
  { key: "notes", label: "Notes", align: "left", priority: 3, editable: true },
];

export function accountsSheet(
  accounts: readonly TradingAccount[],
  states: ReadonlyMap<string, AccountState>,
  now: number,
  /** Per account, the readings the runner has recorded. Absent = no history yet. */
  samples: ReadonlyMap<string, AccountSample[]> = new Map(),
  tzOffsetMinutes = 0,
): Sheet {
  const rows = sortAccounts(accounts).map((a): Row => {
    const s = states.get(a.id);
    const running = s?.running ?? [];
    return {
      id: a.id,
      cells: {
        label: text(a.label),
        platform: { v: a.platform, d: a.platform.toUpperCase(), badge: a.platform.toUpperCase() },
        broker: a.kind === "demo" || a.kind === "prop"
          ? { v: a.broker, d: a.broker || DASH, badge: a.kind.toUpperCase(), tone: KIND_TONE[a.kind] }
          : text(a.broker),
        login: { v: a.login, d: a.login },
        // The whole point of the design, stated in the cell itself.
        password: a.hasPassword
          ? { v: 1, d: "••••••••  sealed", tone: "good" }
          : { v: 0, d: "not saved", tone: "faint" },
        server: text(a.server),
        balance: money(s?.balance, a.currency),
        equity: money(s?.equity, a.currency),
        open: signed(openProfit(s)),
        today: (() => {
          const c = dayChange(samples.get(a.id) ?? [], s, now, tzOffsetMinutes);
          // No history reaching back past midnight is not "flat today".
          if (!c) return { v: null, d: DASH, tone: "faint" as Tone };
          const tone: Tone = c.amount > 0 ? "good" : c.amount < 0 ? "bad" : undefined;
          const pct = c.pct === null ? "" : ` (${c.pct > 0 ? "+" : ""}${c.pct.toFixed(2)}%)`;
          return { v: c.amount, d: `${money(c.amount, a.currency).d}${pct}`, tone };
        })(),
        running: running.length
          ? { v: running.join(", "), d: running.join(", "), tone: "good" }
          : { v: null, d: DASH, tone: "faint" },
        seen: s?.error ? { v: s.at, d: s.error, tone: "bad" } : when(s?.at, now),
        notes: text(a.notes),
      },
    };
  });
  return { id: "accounts", title: "Accounts", columns: ACCOUNT_COLUMNS, rows };
}

// --- the bots sheet ----------------------------------------------------------

/**
 * What the bots sheet needs from a measured EA. Declared structurally rather
 * than importing the client's EaView, so this file stays pure and a test can
 * build one by hand.
 */
export interface BotFacts {
  id: string;
  name: string;
  platform: string;
  strategy: string | null;
  /** Null when nothing trustworthy has been measured. */
  score: number | null;
  blocked?: string;
  maxDrawdownPct: number | null;
  profitFactor: number | null;
  maxNakedLots: number | null;
  /** maxNakedLots expressed as a multiple of the base lot — the shouting column. */
  nakedMultiple: number | null;
  riskScore: number | null;
  trades: number | null;
  quality: string | null;
  /** Live forward test, when one is running. */
  forward?: { days: number; returnPct: number; accountLabel: string } | null;
  lastRun: number | null;
}

export const BOT_COLUMNS: Column[] = [
  { key: "name", label: "Expert Advisor", align: "left", priority: 0 },
  { key: "strategy", label: "Strategy", align: "left", priority: 1 },
  { key: "score", label: "Rating", align: "right", priority: 0 },
  { key: "pf", label: "Profit factor", align: "right", priority: 2 },
  { key: "dd", label: "Max DD", align: "right", priority: 1 },
  { key: "naked", label: "Naked", align: "right", priority: 0, hint: "Peak UNHEDGED exposure as a multiple of base lot. No MetaTrader report prints this." },
  { key: "risk", label: "Risk", align: "right", priority: 2 },
  { key: "trades", label: "Trades", align: "right", priority: 2 },
  { key: "quality", label: "Quality", align: "left", priority: 1 },
  { key: "forward", label: "Forward", align: "left", priority: 0 },
  { key: "ran", label: "Last run", align: "left", priority: 3 },
];

const QUALITY_TONE = (q: string | null): Tone => {
  if (!q) return "faint";
  if (/real/i.test(q)) return "good";
  if (/control|open/i.test(q)) return "bad";
  return "warn";
};

export function botsSheet(bots: readonly BotFacts[], now: number): Sheet {
  const rows = bots.map((b): Row => ({
    id: b.id,
    cells: {
      name: { v: b.name, d: b.name, badge: b.platform.toUpperCase() },
      strategy: text(b.strategy),
      score: b.blocked
        ? { v: null, d: "blocked", tone: "faint" }
        : b.score === null
          ? { v: null, d: "not rated", tone: "faint" }
          : { v: b.score, d: String(Math.round(b.score)), tone: b.score >= 60 ? "good" : b.score >= 40 ? "warn" : "bad" },
      pf: b.profitFactor === null || !Number.isFinite(b.profitFactor)
        ? { v: null, d: DASH, tone: "faint" }
        : { v: b.profitFactor, d: b.profitFactor.toFixed(2), tone: b.profitFactor >= 1.3 ? "good" : b.profitFactor < 1 ? "bad" : undefined },
      dd: percent(b.maxDrawdownPct, b.maxDrawdownPct !== null && b.maxDrawdownPct >= 40 ? "bad" : undefined),
      naked: multiple(b.nakedMultiple),
      risk: b.riskScore === null
        ? { v: null, d: DASH, tone: "faint" }
        : { v: b.riskScore, d: String(Math.round(b.riskScore)), tone: b.riskScore >= 70 ? "bad" : b.riskScore >= 40 ? "warn" : undefined },
      trades: whole(b.trades),
      quality: text(b.quality, QUALITY_TONE(b.quality)),
      forward: b.forward
        ? {
            v: b.forward.returnPct,
            d: `day ${b.forward.days} · ${b.forward.returnPct > 0 ? "+" : ""}${b.forward.returnPct.toFixed(1)}% · ${b.forward.accountLabel}`,
            tone: b.forward.returnPct >= 0 ? "good" : "bad",
          }
        : { v: null, d: DASH, tone: "faint" },
      ran: when(b.lastRun, now),
    },
  }));
  return { id: "bots", title: "Bots", columns: BOT_COLUMNS, rows };
}

// --- sorting and export ------------------------------------------------------

export type Dir = "asc" | "desc";

/**
 * Sort on a cell's value, never its display string. Nulls always sink, in both
 * directions — an unmeasured bot is not "the best" just because the column is
 * reversed.
 */
export function sortSheet(sheet: Sheet, key: string, dir: Dir): Sheet {
  const rows = [...sheet.rows].sort((a, b) => {
    const av = a.cells[key]?.v ?? null;
    const bv = b.cells[key]?.v ?? null;
    if (av === null && bv === null) return 0;
    if (av === null) return 1;
    if (bv === null) return -1;
    const cmp = typeof av === "number" && typeof bv === "number"
      ? av - bv
      : String(av).localeCompare(String(bv), undefined, { numeric: true });
    return dir === "asc" ? cmp : -cmp;
  });
  return { ...sheet, rows };
}

export function filterSheet(sheet: Sheet, query: string): Sheet {
  const q = query.trim().toLowerCase();
  if (!q) return sheet;
  const rows = sheet.rows.filter((r) =>
    Object.values(r.cells).some((c) => c.d.toLowerCase().includes(q)),
  );
  return { ...sheet, rows };
}

const csvCell = (s: string) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);

/**
 * Export what is on screen. The password column exports as its display string
 * — "sealed" — and never as a secret, because the most likely destination of a
 * CSV is the spreadsheet this app replaced.
 */
export function toCsv(sheet: Sheet): string {
  const head = sheet.columns.map((c) => csvCell(c.label)).join(",");
  const body = sheet.rows.map((r) =>
    sheet.columns.map((c) => csvCell(r.cells[c.key]?.d ?? "")).join(","),
  );
  return [head, ...body].join("\r\n");
}
