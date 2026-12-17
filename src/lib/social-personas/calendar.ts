// ---------------------------------------------------------------------------
// Month-grid maths.
//
// Its own module with its own tests because calendar boundaries are where
// off-by-one bugs live: the 1st falling on a Sunday, a 31-day month that needs
// a sixth row, February, and a leap February. A month view that silently drops
// the 31st is worse than no month view.
//
// Monday-first, matching weekDays() and the week view. Always six rows (42
// days) so the grid never changes height as the owner pages through months —
// a calendar that reflows under the cursor is a calendar that gets misclicked.
// ---------------------------------------------------------------------------

import { localDay } from "./logic";
import { addDays } from "./studio";

export interface MonthGrid {
  /** 42 local days, Monday-first, covering the month plus its edges. */
  days: string[];
  /** YYYY-MM of the month this grid is of. */
  month: string;
  label: string;
}

/** Monday = 0 … Sunday = 6, matching the week view's column order. */
const mondayIndex = (d: Date) => (d.getDay() + 6) % 7;

export function monthGrid(anchor: Date): MonthGrid {
  const first = new Date(anchor.getFullYear(), anchor.getMonth(), 1);
  const start = addDays(first, -mondayIndex(first));
  return {
    days: Array.from({ length: 42 }, (_, i) => localDay(addDays(start, i))),
    month: localDay(first).slice(0, 7),
    label: first.toLocaleDateString([], { month: "long", year: "numeric" }),
  };
}

/** The same grid a month earlier or later. Month arithmetic, not 30 days. */
export function shiftMonth(anchor: Date, by: number): Date {
  return new Date(anchor.getFullYear(), anchor.getMonth() + by, 1);
}

/** Is this day inside the grid's own month, rather than one of its edges? */
export const inMonth = (day: string, month: string) => day.startsWith(month);
