// ---------------------------------------------------------------------------
// The Pipeline screen's pure half: where a deal sits on the track, what its
// money cell says, the sold-deal bars and the sale maths. Everything here is
// derived from the board — nothing is stored, so nothing can drift.
// ---------------------------------------------------------------------------

import {
  DEAL_STAGES,
  realProfit,
  type Deal,
  type DealKind,
  type DealStage,
} from "./board";

export const STAGE_IDS: DealStage[] = DEAL_STAGES.map((s) => s.id);

export function stageIndex(stage: DealStage): number {
  const i = STAGE_IDS.indexOf(stage);
  return i < 0 ? 0 : i;
}

export function stageLabel(stage: DealStage): string {
  return DEAL_STAGES.find((s) => s.id === stage)?.label ?? stage;
}

/** How one station on a deal's line is drawn. "passed" is the siding at index 5. */
export interface StationLook {
  here: boolean;
  /** A station the deal has already gone through. */
  done: boolean;
  /** The line out of this station is lit all the way (deal is further on). */
  lit: boolean;
  /** The line out of this station is lit up to the station only (deal sits here). */
  half: boolean;
  passed: boolean;
}

export function stationLook(
  dealStage: DealStage,
  station: number,
): StationLook {
  const at = stageIndex(dealStage);
  const onTrack = at < 5;
  return {
    here: station === at,
    done: onTrack && station < at,
    lit: onTrack && station < 4 && station < at,
    half: onTrack && station === at && station < 4,
    passed: station === 5,
  };
}

export type PipelineFilter = "all" | DealKind;

/** The deals the track shows: furthest-back stage first, most recently moved first inside a stage. */
export function trackRows(deals: Deal[], filter: PipelineFilter): Deal[] {
  return deals
    .filter((d) => filter === "all" || d.kind === filter)
    .slice()
    .sort(
      (a, b) =>
        stageIndex(a.stage) - stageIndex(b.stage) ||
        b.movedAt.localeCompare(a.movedAt),
    );
}

export function stageCounts(deals: Deal[]): Record<DealStage, number> {
  const out = Object.fromEntries(STAGE_IDS.map((s) => [s, 0])) as Record<
    DealStage,
    number
  >;
  for (const d of deals) out[d.stage] = (out[d.stage] ?? 0) + 1;
  return out;
}

export type MoneyCell =
  | { kind: "real"; amount: number; soldFor: number }
  | { kind: "real-missing" }
  | { kind: "tied"; amount: number }
  | { kind: "paper"; amount: number }
  | { kind: "no-value" }
  | { kind: "passed" };

/** What the money column says for a deal — real money only at Sold. */
export function moneyCell(d: Deal): MoneyCell {
  if (d.stage === "sold") {
    const p = realProfit(d);
    return p == null || d.soldFor == null
      ? { kind: "real-missing" }
      : { kind: "real", amount: p, soldFor: d.soldFor };
  }
  if (d.stage === "won") return { kind: "tied", amount: d.paid ?? d.price };
  if (d.stage === "passed") return { kind: "passed" };
  if (d.value == null) return { kind: "no-value" };
  return { kind: "paper", amount: d.value - d.price };
}

export interface SoldSummary {
  count: number;
  /** All-in cost of the deals that sold. */
  bought: number;
  soldFor: number;
  profit: number;
  /** One bar per sold deal with both numbers in: paid line + profit on top, as fractions of the largest sale. */
  bars: {
    id: string;
    title: string;
    profit: number;
    paidAt: number;
    profitWidth: number;
  }[];
}

export function soldSummary(deals: Deal[]): SoldSummary {
  const sold = deals.filter((d) => d.stage === "sold");
  const done = sold.filter((d) => d.paid != null && d.soldFor != null);
  const max = Math.max(
    1,
    ...done.map((d) => Math.max(d.soldFor ?? 0, d.paid ?? 0)),
  );
  let bought = 0;
  let soldFor = 0;
  for (const d of done) {
    bought += d.paid ?? 0;
    soldFor += d.soldFor ?? 0;
  }
  return {
    count: sold.length,
    bought,
    soldFor,
    profit: soldFor - bought,
    bars: done
      .slice()
      .sort((a, b) => (b.movedAt ?? "").localeCompare(a.movedAt ?? ""))
      .map((d) => {
        const paid = d.paid ?? 0;
        const sale = d.soldFor ?? 0;
        const lo = Math.min(paid, sale);
        return {
          id: d.id,
          title: d.title,
          profit: sale - paid,
          paidAt: lo / max,
          profitWidth: Math.abs(sale - paid) / max,
        };
      }),
  };
}

/** The last move on each deal, newest first — the board keeps one move time per deal, so that is what is shown. */
export function lastMoves(
  deals: Deal[],
  limit = 12,
): {
  id: string;
  title: string;
  stage: DealStage;
  at: string;
  soldFor: number | null;
  paid: number | null;
}[] {
  return deals
    .slice()
    .sort((a, b) => b.movedAt.localeCompare(a.movedAt))
    .slice(0, limit)
    .map((d) => ({
      id: d.id,
      title: d.title,
      stage: d.stage,
      at: d.movedAt,
      soldFor: d.stage === "sold" ? d.soldFor : null,
      paid: d.stage === "won" ? d.paid : null,
    }));
}

/** A dollar amount typed by a person ("$6,300", "6300.50", "6.3k"); null when it is not a number. */
export function parseMoney(text: string): number | null {
  const t = text
    .trim()
    .toLowerCase()
    .replace(/[$,\s]/g, "");
  if (!t) return null;
  const m = t.match(/^(\d+(?:\.\d+)?)(k)?$/);
  if (!m) return null;
  const n = Number(m[1]) * (m[2] ? 1000 : 1);
  return Number.isFinite(n) ? Math.round(n) : null;
}

export interface SaleCheck {
  /** Price paid plus every cost — what goes in `paid`. */
  allIn: number | null;
  profit: number | null;
  problems: { field: "paid" | "costs" | "sold"; text: string }[];
}

/** The sale drawer's maths and its plain-word problems. Costs may be blank (= 0). */
export function checkSale(
  paidText: string,
  costsText: string,
  soldText: string,
): SaleCheck {
  const problems: SaleCheck["problems"] = [];
  const paid = parseMoney(paidText);
  const costs = costsText.trim() ? parseMoney(costsText) : 0;
  const sold = parseMoney(soldText);
  if (paid == null)
    problems.push({
      field: "paid",
      text: "Type what you paid, in dollars — like 6300.",
    });
  if (costs == null)
    problems.push({
      field: "costs",
      text: "Costs must be a dollar amount, or leave it blank.",
    });
  if (sold == null)
    problems.push({
      field: "sold",
      text: "Type what it sold for, in dollars.",
    });
  const allIn = paid != null && costs != null ? paid + costs : null;
  return {
    allIn,
    profit: allIn != null && sold != null ? sold - allIn : null,
    problems,
  };
}

/** "Dec 27 · 9:12 AM" for a move time; "" for a time that does not parse. */
export function moveTime(iso: string, now = new Date()): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const day = d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    ...(d.getFullYear() !== now.getFullYear() ? { year: "numeric" } : {}),
  });
  const time = d.toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
  });
  return `${day} · ${time}`;
}
