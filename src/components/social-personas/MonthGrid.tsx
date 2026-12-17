"use client";

// ---------------------------------------------------------------------------
// A month at a glance.
//
// The week view is for working a week; this is for seeing the shape of a month
// — where the gaps are, where three posts pile onto one Tuesday, and which
// pillar a stretch is missing. Same drag, same drop, same rules: the handlers
// come from PlanTab so there is ONE scheduling path, not a second one that
// drifts.
//
// Six fixed rows (src/lib/social-personas/calendar.ts) so paging months never
// reflows the grid under the cursor. Days outside the month are dimmed but
// still droppable — dragging into the first days of next month is a normal
// thing to want, and refusing it would be a puzzle, not a safeguard.
// ---------------------------------------------------------------------------

import { inMonth, type MonthGrid as Grid } from "@/lib/social-personas/calendar";
import { draftsOn } from "@/lib/social-personas/studio";
import type { Draft, Persona } from "@/lib/social-personas/types";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export function MonthGrid({
  grid,
  persona,
  today,
  dragId,
  over,
  setOver,
  onDrop,
  onOpen,
  onCreate,
  onDragStart,
  focusedPillar,
}: {
  grid: Grid;
  persona: Persona;
  today: string;
  dragId: string | null;
  over: string | null;
  setOver: (day: string | null) => void;
  onDrop: (day: string) => void;
  onOpen: (id: string) => void;
  onCreate: (day: string) => void;
  onDragStart: (id: string) => void;
  focusedPillar: string | null;
}) {
  return (
    <div>
      <div className="mb-1 hidden grid-cols-7 gap-1.5 sm:grid" aria-hidden="true">
        {WEEKDAYS.map((d) => (
          <div key={d} className="px-1 text-[10.5px] font-medium uppercase tracking-wide text-ink-faint">
            {d}
          </div>
        ))}
      </div>

      <div className="grid grid-cols-7 gap-1.5">
        {grid.days.map((day) => {
          const items = draftsOn(persona.drafts, day);
          const isPast = day < today;
          const own = inMonth(day, grid.month);
          return (
            <div
              key={day}
              onDragOver={(e) => {
                if (!dragId || isPast) return;
                e.preventDefault();
                setOver(day);
              }}
              onDragLeave={() => setOver(over === day ? null : over)}
              onDrop={(e) => {
                e.preventDefault();
                if (!isPast) onDrop(day);
              }}
              className={
                "flex min-h-[62px] flex-col rounded-lg border p-1 transition sm:min-h-[88px] " +
                (over === day ? "border-brand bg-elevated/60 " : day === today ? "border-[hsl(var(--ps-hue)_70%_55%/0.6)] " : "border-line-soft ") +
                (own ? "" : "opacity-45 ") +
                (isPast ? "opacity-60" : "")
              }
            >
              <div className="flex items-center justify-between gap-1 px-0.5">
                <span className={"text-[11px] tabular-nums " + (day === today ? "font-semibold text-ink" : "text-ink-faint")}>
                  {Number(day.slice(8))}
                </span>
                {!isPast && (
                  <button
                    type="button"
                    aria-label={`New post on ${day}`}
                    onClick={() => onCreate(day)}
                    className="rounded px-1 text-[13px] leading-none text-ink-faint hover:bg-panel-2 hover:text-ink"
                  >
                    +
                  </button>
                )}
              </div>

              <ul className="mt-0.5 flex min-h-0 flex-col gap-0.5">
                {items.slice(0, 3).map((d) => (
                  <li key={d.id}>
                    <button
                      type="button"
                      draggable
                      onDragStart={() => onDragStart(d.id)}
                      onClick={() => onOpen(d.id)}
                      title={d.title || "Untitled"}
                      className={
                        "w-full truncate rounded px-1 py-0.5 text-left text-[10.5px] transition " +
                        (dimmed(d, focusedPillar) ? "opacity-30 " : "") +
                        (d.stage === "posted" ? "bg-ink/10 text-ink-muted" : "bg-elevated text-ink hover:bg-elevated/80")
                      }
                    >
                      {d.title || "Untitled"}
                    </button>
                  </li>
                ))}
                {items.length > 3 && (
                  <li>
                    <button
                      type="button"
                      onClick={() => onOpen(items[3].id)}
                      className="w-full rounded px-1 text-left text-[10px] text-ink-faint hover:text-ink"
                    >
                      +{items.length - 3} more
                    </button>
                  </li>
                )}
              </ul>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** Focusing a pillar fades the rest rather than hiding them — a month with half
 *  its posts removed reads as an empty month, which is a different fact. */
function dimmed(d: Draft, focusedPillar: string | null): boolean {
  return Boolean(focusedPillar) && d.pillarId !== focusedPillar;
}
