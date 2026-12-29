"use client";

// ---------------------------------------------------------------------------
// Deal Scout › Pipeline — the flight track (approved mockup pipeline.html).
// Every deal on the board is one line running Watching → Contacted → Offer in
// → Bought → Sold, with Passed as a siding. Real profit (sold minus all-in
// cost) is the one big number; every move and removal can be undone.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  DEAL_STAGES,
  moveDeal,
  removeDeal,
  totals,
  updateDeal,
  type Deal,
  type DealStage,
} from "@/lib/money-deals/board";
import { usd } from "@/lib/money-deals/math";
import {
  lastMoves,
  moveTime,
  soldSummary,
  stageCounts,
  stageLabel,
  trackRows,
  type PipelineFilter,
} from "@/lib/money-deals/pipelineView";
import { useScout } from "../scout";
import { PipelineDrawer, type DrawerMode } from "./PipelineDrawer";
import { PipelineRow } from "./PipelineRow";
import "./Pipeline.css";

/** The real-profit readout resolves digit by digit when it changes (off under reduced motion). */
function useResolved(text: string): string {
  const [shown, setShown] = useState(text);
  const last = useRef<string | null>(null);
  useEffect(() => {
    const reduce = window.matchMedia?.(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    if (reduce || last.current === text) {
      last.current = text;
      setShown(text);
      return;
    }
    last.current = text;
    let n = 0;
    const steps = 14;
    const iv = window.setInterval(() => {
      n++;
      const settled = Math.floor((text.length * n) / steps);
      setShown(
        text
          .split("")
          .map((c, j) =>
            j < settled || !/\d/.test(c)
              ? c
              : String(Math.floor(Math.random() * 10)),
          )
          .join(""),
      );
      if (n >= steps) {
        window.clearInterval(iv);
        setShown(text);
      }
    }, 34);
    return () => window.clearInterval(iv);
  }, [text]);
  return shown;
}

const FILTERS: { id: PipelineFilter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "property", label: "Houses" },
  { id: "thing", label: "Things" },
];

export function Pipeline() {
  const s = useScout();
  const { board, change, say, go } = s;
  const [filter, setFilter] = useState<PipelineFilter>("all");
  const [openId, setOpenId] = useState<string | null>(s.focusId);
  const [flashId, setFlashId] = useState<string | null>(null);
  const [drawer, setDrawer] = useState<{ id: string; mode: DrawerMode } | null>(
    null,
  );
  const undos = useRef<{ label: string; run: () => void }[]>([]);
  const [undoCount, setUndoCount] = useState(0);

  const t = useMemo(() => totals(board), [board]);
  const sold = useMemo(() => soldSummary(board.deals), [board.deals]);
  const rows = useMemo(
    () => trackRows(board.deals, filter),
    [board.deals, filter],
  );
  const counts = useMemo(() => stageCounts(rows), [rows]);
  const kindCount = useMemo(
    () => ({
      all: board.deals.length,
      property: board.deals.filter((d) => d.kind === "property").length,
      thing: board.deals.filter((d) => d.kind === "thing").length,
    }),
    [board.deals],
  );
  const moves = useMemo(() => lastMoves(board.deals), [board.deals]);
  const boughtCount = board.deals.filter((d) => d.stage === "won").length;
  const realText = usd(t.realProfit);
  const realShown = useResolved(realText);

  const flash = useCallback((id: string) => {
    setFlashId(id);
    window.setTimeout(() => setFlashId((x) => (x === id ? null : x)), 1200);
  }, []);

  const remember = useCallback((label: string, run: () => void) => {
    undos.current.push({ label, run });
    if (undos.current.length > 30) undos.current.shift();
    setUndoCount(undos.current.length);
  }, []);

  const undoLast = useCallback(() => {
    const u = undos.current.pop();
    setUndoCount(undos.current.length);
    if (!u) {
      say("Nothing to undo on the pipeline yet.");
      return;
    }
    u.run();
    say(`Undone — ${u.label}`);
  }, [say]);

  /**
   * Apply a change to one deal, keep its undo on the stack and on the toast.
   * The undo puts back only that deal as it was (not the whole board), so undoing
   * an older move never throws away a later one.
   */
  const commit = useCallback(
    (
      label: string,
      d: Deal,
      fn: Parameters<typeof change>[0],
      message: string,
      flashIt = true,
    ) => {
      const before = d;
      const at = board.deals.findIndex((x) => x.id === d.id);
      change(fn);
      let used = false;
      const run = () => {
        if (used) return;
        used = true;
        change((b) => {
          if (b.deals.some((x) => x.id === before.id))
            return {
              ...b,
              deals: b.deals.map((x) => (x.id === before.id ? before : x)),
            };
          const deals = b.deals.slice();
          deals.splice(Math.max(0, Math.min(at, deals.length)), 0, before);
          return { ...b, deals };
        });
        flash(before.id);
      };
      remember(label, run);
      say(message, {
        action: {
          label: "Undo",
          run: () => {
            run();
            undos.current = undos.current.filter((u) => u.run !== run);
            setUndoCount(undos.current.length);
          },
        },
      });
      if (flashIt) flash(d.id);
    },
    [board.deals, change, remember, say, flash],
  );

  const onMove = useCallback(
    (d: Deal, station: number) => {
      const to = DEAL_STAGES[station].id as DealStage;
      if (d.stage === to) {
        say(`${d.title} is already at ${stageLabel(to)}.`);
        return;
      }
      if (to === "won") return setDrawer({ id: d.id, mode: "bought" });
      if (to === "sold") return setDrawer({ id: d.id, mode: "sold" });
      const from = stageLabel(d.stage);
      commit(
        `${d.title} back to ${from}.`,
        d,
        (b) => moveDeal(b, d.id, to),
        `${d.title}: ${from} → ${stageLabel(to)}.`,
      );
    },
    [commit, say],
  );

  const onOpen = useCallback(
    (d: Deal) => go(d.kind === "property" ? "dossier" : "flip", d.id),
    [go],
  );
  const onToggle = useCallback(
    (id: string) => setOpenId((x) => (x === id ? null : id)),
    [],
  );
  const onNote = useCallback(
    (d: Deal, note: string) =>
      commit(
        `the note on ${d.title} put back.`,
        d,
        (b) => updateDeal(b, d.id, { note }),
        note ? `Note saved on ${d.title}.` : `Note cleared on ${d.title}.`,
        false,
      ),
    [commit],
  );
  const onRemove = useCallback(
    (d: Deal) => {
      setOpenId(null);
      commit(
        `${d.title} is back on the track.`,
        d,
        (b) => removeDeal(b, d.id),
        `Removed from your pipeline: ${d.title}.`,
        false,
      );
    },
    [commit],
  );
  const onLogSale = useCallback(
    (d: Deal) => setDrawer({ id: d.id, mode: "sold" }),
    [],
  );
  const onPaid = useCallback(
    (d: Deal) => setDrawer({ id: d.id, mode: "bought" }),
    [],
  );
  const closeDrawer = useCallback(() => setDrawer(null), []);

  // Undo with Ctrl/Cmd+Z when nothing is being typed.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== "z" || drawer)
        return;
      const el = document.activeElement;
      if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement)
        return;
      if (!undos.current.length) return;
      e.preventDefault();
      undoLast();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [drawer, undoLast]);

  // A deal opened from elsewhere (?deal=) scrolls into view, open.
  useEffect(() => {
    if (!s.focusId) return;
    setOpenId(s.focusId);
    const t = window.setTimeout(
      () =>
        document
          .getElementById(`pl-r-${s.focusId}`)
          ?.scrollIntoView({ block: "center" }),
      80,
    );
    return () => window.clearTimeout(t);
  }, [s.focusId]);

  const drawerDeal = drawer
    ? (board.deals.find((d) => d.id === drawer.id) ?? null)
    : null;
  const empty = board.deals.length === 0;

  return (
    <>
      <div className="pl-wrap">
        <div className="pl-main">
          {/* SUMMARY */}
          <section className="pl-sum glass brk" aria-label="Totals">
            <div className="pl-real" data-standout="real-profit">
              <span className="mono">Real profit · sold minus paid</span>
              <b
                className={`pl-n num${t.realProfit < 0 ? " neg" : ""}`}
                aria-label={`Real profit ${realText}`}
              >
                {realShown}
              </b>
              <p>
                {sold.count ? (
                  <>
                    Bought <b>{usd(sold.bought)}</b> with costs · sold{" "}
                    <b>{usd(sold.soldFor)}</b> · {t.soldCount} deal
                    {t.soldCount === 1 ? "" : "s"}
                  </>
                ) : (
                  "Nothing sold yet — profit shows the day a deal lands on Sold."
                )}
              </p>
            </div>
            <div className="pl-kpi">
              <span className="mono">Tied up</span>
              <b className="num">{usd(t.tiedUp)}</b>
              <p>
                in {boughtCount} deal{boughtCount === 1 ? "" : "s"} bought, not
                sold yet
              </p>
            </div>
            <div className="pl-kpi">
              <span className="mono">On paper</span>
              <b className="num">{usd(t.paperSpread)}</b>
              <p>price vs value on deals still in play — not money yet</p>
            </div>
            <div className="pl-kpi">
              <span className="mono">In play</span>
              <b className="num">{t.watching + t.working}</b>
              <p>
                {t.watching} watching · {t.working} working (contacted or offer in)
              </p>
            </div>
            <div className="pl-ctl">
              <div
                className="pl-tabs"
                role="tablist"
                aria-label="Show deals"
                data-component="tabs"
              >
                {FILTERS.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    role="tab"
                    aria-selected={filter === f.id}
                    onClick={() => setFilter(f.id)}
                  >
                    {f.label}
                    <span className="num">{kindCount[f.id]}</span>
                  </button>
                ))}
              </div>
              <button
                type="button"
                className="btn"
                onClick={undoLast}
                aria-disabled={undoCount === 0}
              >
                Undo last move{undoCount ? ` (${undoCount})` : ""}
              </button>
            </div>
          </section>

          {/* TRACK */}
          <section
            className="pl-track glass brk pl-grid"
            aria-label="Deal track"
          >
            {empty ? (
              <div className="pl-empty">
                <svg
                  width="120"
                  height="28"
                  viewBox="0 0 120 28"
                  aria-hidden="true"
                >
                  <path d="M6 14h108" stroke="currentColor" strokeWidth="1" />
                  {[6, 32, 58, 84, 110].map((x) => (
                    <rect
                      key={x}
                      x={x - 4}
                      y={10}
                      width="8"
                      height="8"
                      transform={`rotate(45 ${x} 14)`}
                      fill="currentColor"
                    />
                  ))}
                </svg>
                <h3>Your pipeline is empty</h3>
                <p>
                  Save a house or a thing to flip from a scan and it lands here
                  on <b>Watching</b>. Move it down the line as you call, bid,
                  buy and sell — real profit is counted the day it sells.
                </p>
                <div className="pl-acts">
                  <button
                    type="button"
                    className="btn primary"
                    onClick={() => go("property")}
                  >
                    Scan property
                  </button>
                  <button
                    type="button"
                    className="btn"
                    onClick={() => go("deals")}
                  >
                    Find flips
                  </button>
                  <button
                    type="button"
                    className="btn"
                    onClick={() => go("analyzer")}
                  >
                    Analyze a listing
                  </button>
                </div>
              </div>
            ) : (
              <>
                <div className="pl-hd" aria-hidden="true">
                  <div className="pl-first">
                    <span className="mono">Deal · {rows.length}</span>
                  </div>
                  {DEAL_STAGES.slice(0, 5).map((st) => (
                    <div key={st.id} className="pl-st">
                      <b>{st.label}</b>
                      <span>{st.hint}</span>
                      <em className="num">{counts[st.id] || ""}</em>
                    </div>
                  ))}
                  <div className="pl-gap" />
                  <div className="pl-st pl-pass">
                    <b>{DEAL_STAGES[5].label}</b>
                    <span>{DEAL_STAGES[5].hint}</span>
                    <em className="num">{counts.passed || ""}</em>
                  </div>
                  <div className="pl-r">
                    <span className="mono">Money</span>
                  </div>
                </div>
                {rows.length ? (
                  <ol className="pl-rows">
                    {rows.map((d) => (
                      <PipelineRow
                        key={d.id}
                        deal={d}
                        flash={flashId === d.id}
                        open={openId === d.id}
                        onToggle={onToggle}
                        onMove={onMove}
                        onOpen={onOpen}
                        onNote={onNote}
                        onRemove={onRemove}
                        onLogSale={onLogSale}
                        onPaid={onPaid}
                      />
                    ))}
                  </ol>
                ) : (
                  <div className="pl-empty">
                    <h3>
                      No {filter === "property" ? "houses" : "things"} on the
                      track
                    </h3>
                    <p>
                      {filter === "property"
                        ? "Every deal here is a thing to flip. Scan property to add a house."
                        : "Every deal here is a house. Find flips to add a thing to resell."}
                    </p>
                    <div className="pl-acts">
                      <button
                        type="button"
                        className="btn primary"
                        onClick={() =>
                          go(filter === "property" ? "property" : "deals")
                        }
                      >
                        {filter === "property" ? "Scan property" : "Find flips"}
                      </button>
                      <button
                        type="button"
                        className="btn"
                        onClick={() => setFilter("all")}
                      >
                        Show all deals
                      </button>
                    </div>
                  </div>
                )}
                <div className="pl-foot">
                  <span>
                    Click any station on a deal&apos;s line to move it there.{" "}
                    <b>Bought</b> asks what you paid; <b>Sold</b> asks what it
                    cost all-in and sold for. Click a deal&apos;s name for
                    notes.
                  </span>
                  <span className="k">Synced · phone + laptop</span>
                </div>
              </>
            )}
          </section>

          {/* LOG */}
          <aside className="pl-log glass brk" aria-label="Profit and moves">
            <div className="phead">
              <h2>
                <i>02</i>Profit by deal
              </h2>
              <span className="mono">{sold.count} sold</span>
            </div>
            <div className="pl-bars">
              {sold.bars.length ? (
                <>
                  {sold.bars.map((b) => (
                    <div className="pl-bar" key={b.id}>
                      <div className="l">
                        <span>{b.title}</span>
                        <b className="num">
                          {b.profit >= 0 ? `+${usd(b.profit)}` : usd(b.profit)}
                        </b>
                      </div>
                      <div
                        className="tr"
                        title={
                          b.profit >= 0
                            ? "Line = what you paid · cyan = profit on top"
                            : "Line = what you paid · amber = the loss"
                        }
                      >
                        <i
                          className={b.profit < 0 ? "loss" : undefined}
                          style={{
                            left: `${(b.paidAt * 100).toFixed(1)}%`,
                            width: `${(b.profitWidth * 100).toFixed(1)}%`,
                          }}
                        />
                        <u
                          style={{
                            left: `${(b.profit >= 0 ? b.paidAt : b.paidAt + b.profitWidth) * 100}%`,
                          }}
                        />
                      </div>
                    </div>
                  ))}
                  <p className="mono" style={{ letterSpacing: ".08em" }}>
                    Line = what you paid · cyan = profit on top
                  </p>
                </>
              ) : (
                <p>
                  Nothing sold yet — profit shows the day a deal lands on Sold.
                </p>
              )}
            </div>
            <div
              className="phead"
              style={{ borderTop: "1px solid var(--hair-2)" }}
            >
              <h2>
                <i>03</i>Moves
              </h2>
              <span className="mono">per deal</span>
            </div>
            {moves.length ? (
              <ol className="pl-events">
                {moves.map((m, i) => (
                  <li key={m.id} className={i === 0 ? "new" : undefined}>
                    <button
                      type="button"
                      onClick={() => {
                        setFilter("all");
                        setOpenId(m.id);
                        window.setTimeout(
                          () =>
                            document
                              .getElementById(`pl-r-${m.id}`)
                              ?.scrollIntoView({
                                block: "center",
                                behavior: "smooth",
                              }),
                          40,
                        );
                        flash(m.id);
                      }}
                    >
                      <div>
                        <b>{m.title}</b> → {stageLabel(m.stage)}
                        {m.soldFor != null
                          ? ` for ${usd(m.soldFor)}`
                          : m.paid != null
                            ? ` for ${usd(m.paid)}`
                            : ""}
                        <span>{moveTime(m.at)}</span>
                      </div>
                    </button>
                  </li>
                ))}
              </ol>
            ) : (
              <p>Moves show here as you work deals down the line.</p>
            )}
          </aside>
        </div>
      </div>

      {drawer && drawerDeal && (
        <PipelineDrawer
          key={`${drawer.id}-${drawer.mode}`}
          deal={drawerDeal}
          mode={drawer.mode}
          onClose={closeDrawer}
          onBought={(paid) => {
            const d = drawerDeal;
            setDrawer(null);
            if (d.stage === "won") {
              commit(
                `what you paid for ${d.title} put back.`,
                d,
                (b) => updateDeal(b, d.id, { paid }),
                `${d.title}: paid ${usd(paid)}.`,
              );
            } else {
              const from = stageLabel(d.stage);
              commit(
                `${d.title} back to ${from}.`,
                d,
                (b) => moveDeal(updateDeal(b, d.id, { paid }), d.id, "won"),
                `${d.title}: ${from} → Bought for ${usd(paid)}.`,
              );
            }
          }}
          onSold={(allIn, soldFor) => {
            const d = drawerDeal;
            setDrawer(null);
            const profit = soldFor - allIn;
            if (d.stage === "sold") {
              commit(
                `the sale on ${d.title} put back.`,
                d,
                (b) => updateDeal(b, d.id, { paid: allIn, soldFor }),
                `${d.title}: sale updated · real profit ${usd(profit)}.`,
              );
            } else {
              const from = stageLabel(d.stage);
              commit(
                `${d.title} back to ${from}.`,
                d,
                (b) =>
                  moveDeal(
                    updateDeal(b, d.id, { paid: allIn, soldFor }),
                    d.id,
                    "sold",
                  ),
                `${d.title}: ${from} → Sold · real profit ${usd(profit)}.`,
              );
            }
          }}
        />
      )}
    </>
  );
}
