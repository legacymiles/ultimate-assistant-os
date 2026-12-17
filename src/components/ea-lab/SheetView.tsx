"use client";

// One renderer for both sheets. The Sheet shape in src/lib/ea-lab/sheet.ts
// carries a sortable value and a display string per cell, so this file never
// formats anything — it only draws, and sorting is always on the value.

import { useMemo, useState } from "react";
import { sortSheet, filterSheet, toCsv, type Sheet, type Dir, type Tone } from "@/lib/ea-lab/sheet";

const TONE: Record<NonNullable<Tone>, string> = {
  good: "text-emerald-400",
  warn: "text-amber-400",
  bad: "text-rose-400",
  faint: "text-ink-faint",
};

export function SheetView({ sheet, selected, onSelect, empty }: {
  sheet: Sheet;
  selected?: string | null;
  onSelect?: (id: string) => void;
  empty?: React.ReactNode;
}) {
  const [sort, setSort] = useState<{ key: string; dir: Dir }>({ key: sheet.columns[0].key, dir: "asc" });
  const [query, setQuery] = useState("");

  const shown = useMemo(
    () => sortSheet(filterSheet(sheet, query), sort.key, sort.dir),
    [sheet, query, sort],
  );

  const download = () => {
    const blob = new Blob([toCsv(shown)], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `ea-lab-${sheet.id}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="ea-glass flex min-h-0 flex-1 flex-col overflow-hidden rounded-[18px]">
      <div className="flex shrink-0 items-center gap-3 border-b border-line-soft px-4 py-3">
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={`Search ${sheet.rows.length} ${sheet.title.toLowerCase()}`}
          className="min-w-0 flex-1 rounded-lg border border-line bg-black/30 px-3 py-2 text-[15px] text-ink outline-none placeholder:text-ink-faint focus:border-brand"
        />
        <span className="shrink-0 font-mono text-[15px] tabular-nums text-ink-faint">{shown.rows.length}</span>
        <button
          onClick={download}
          disabled={shown.rows.length === 0}
          className="shrink-0 rounded-lg border border-line px-3 py-2 text-[15px] text-ink-muted transition hover:bg-white/[0.07] hover:text-ink disabled:opacity-40"
        >
          Export CSV
        </button>
      </div>

      <div className="min-h-0 flex-1 overflow-auto">
        {shown.rows.length === 0 ? (
          <div className="p-8 text-center text-[15px] text-ink-muted">
            {query ? `Nothing matches “${query}”.` : empty ?? "Nothing here yet."}
          </div>
        ) : (
          <table className="w-full border-collapse text-[15px]">
            <thead>
              <tr>
                {sheet.columns.map((c) => {
                  const on = sort.key === c.key;
                  return (
                    <th
                      key={c.key}
                      title={c.hint}
                      className={`sticky top-0 z-10 whitespace-nowrap border-b border-line bg-[#1a1340] px-3 py-2 text-[15px] font-semibold uppercase tracking-[0.04em] text-ink-faint ${
                        c.align === "right" ? "text-right" : "text-left"
                      } ${c.priority >= 3 ? "hidden xl:table-cell" : c.priority === 2 ? "hidden lg:table-cell" : c.priority === 1 ? "hidden sm:table-cell" : ""}`}
                    >
                      <button
                        onClick={() => setSort((s) => ({ key: c.key, dir: s.key === c.key && s.dir === "desc" ? "asc" : "desc" }))}
                        className={`transition hover:text-ink ${on ? "text-ink" : ""}`}
                      >
                        {c.label}
                        {on && <span aria-hidden className="ml-1 text-[15px]">{sort.dir === "asc" ? "▲" : "▼"}</span>}
                        {c.hint && <span className="sr-only"> — {c.hint}</span>}
                      </button>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {shown.rows.map((r) => (
                <tr
                  key={r.id}
                  onClick={() => onSelect?.(r.id)}
                  className={`border-b border-line-soft transition ${onSelect ? "cursor-pointer" : ""} ${
                    selected === r.id ? "bg-brand/10 shadow-[inset_3px_0_0_var(--color-brand)]" : "hover:bg-white/[0.035]"
                  }`}
                >
                  {sheet.columns.map((c) => {
                    const cell = r.cells[c.key];
                    return (
                      <td
                        key={c.key}
                        className={`px-3 py-[7px] ${c.align === "right" ? "text-right tabular-nums" : ""} ${
                          c.key === sheet.columns[0]?.key ? "font-semibold text-ink " : ""
                        }${
                          cell?.tone ? TONE[cell.tone] : "text-ink"
                        } ${c.priority >= 3 ? "hidden xl:table-cell" : c.priority === 2 ? "hidden lg:table-cell" : c.priority === 1 ? "hidden sm:table-cell" : ""}`}
                      >
                        <span className="inline-flex items-center gap-2">
                          <span className="truncate">{cell?.d ?? "—"}</span>
                          {cell?.badge && (
                            <span className="shrink-0 rounded bg-white/10 px-1.5 font-mono text-[15px] uppercase tracking-wide text-ink-muted">
                              {cell.badge}
                            </span>
                          )}
                        </span>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
