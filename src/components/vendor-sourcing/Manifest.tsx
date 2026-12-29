"use client";

// ---------------------------------------------------------------------------
// The index: every saved product, one row each, scored and ranked by lane.
//
// Layout archetype is index-list-first, which the owner picked on 2026-12-27:
// the index IS the page and a row EXPANDS IN PLACE into its dossier. Not a card
// grid, not a modal - because the decision a buyer makes is a comparison, and a
// modal hides the row you were comparing against.
//
// The lane changes the ORDER ONLY. Every row still carries all eleven figures,
// which is the whole reason three lanes beat one sort: you read the cheap one
// and the good one on the same screen.
// ---------------------------------------------------------------------------

import { useState } from "react";
import { Loupe, Weave } from "./Weave";
import {
  LANES,
  SAMPLE_LADDER,
  categoryLabel,
  freightOf,
  marketLabel,
  money,
  type Lane,
  type Row,
  type Sample,
  type SampleStatus,
} from "@/lib/vendor-sourcing/engine";

export interface ManifestProps {
  rows: Row[];
  lane: Lane;
  samples: Sample[];
  busy: boolean;
  onLane: (lane: Lane) => void;
  onRun: (tool: string, args: Record<string, unknown>) => Promise<boolean>;
  /** Ask the chat something, with the sentence already written for the owner. */
  onAsk: (text: string) => void;
}

const HEADS = ["Supplier & product", "Market", "Unit", "MOQ", "GSM", "Fabric", "Ship/pc", "Landed/pc", "Reliability", "Your rating", "Margin"];

function LaneStamp({ wins }: { wins: Lane[] }) {
  if (!wins.length) return null;
  const order: Lane[] = ["value", "quality", "cheapest"];
  const lane = order.find((l) => wins.includes(l))!;
  const label = lane === "value" ? "Best value" : lane === "quality" ? "Best quality" : "Cheapest";
  return (
    <span className="vs-stamp" data-lane={lane}>
      {label}
    </span>
  );
}

export function Manifest({ rows, lane, samples, busy, onLane, onRun, onAsk }: ManifestProps) {
  const [open, setOpen] = useState<string | null>(null);
  // Until the owner opens or closes something themselves, the top row is open:
  // the dossier and the loupe are the point of this layout, and a page of shut
  // rows asks them to discover that rows open at all.
  const [touched, setTouched] = useState(false);
  const shown = touched ? open : rows[0]?.product.id ?? null;

  return (
    <>
      {/* The lane selector. Three labelled tabs, each saying what it means -
          never three bare words the owner has to remember the difference between. */}
      <div
        className="vs-lanes"
        role="tablist"
        aria-label="How to rank the index"
        style={{ marginBottom: 28 }}
      >
        {LANES.map((l) => (
          <button
            key={l.id}
            type="button"
            role="tab"
            className="vs-lane"
            aria-selected={lane === l.id}
            onClick={() => onLane(l.id)}
          >
            <span className="vs-lane-name">{l.label}</span>
            <span className="vs-lane-line">{l.line}</span>
          </button>
        ))}
      </div>

      <div className="vs-index">
        <div className="vs-index-head" aria-hidden="true">
          {HEADS.map((h, i) => (
            <span key={h} className={i > 1 ? "vs-num" : undefined}>
              {h}
            </span>
          ))}
        </div>

        {rows.map((row) => {
          const p = row.product;
          const isOpen = shown === p.id;
          const mine = samples.filter((s) => s.productId === p.id);
          return (
            <div className="vs-row" key={p.id} data-open={isOpen}>
              <button
                type="button"
                className="vs-row-grid"
                aria-expanded={isOpen}
                onClick={() => {
                  setTouched(true);
                  setOpen(isOpen ? null : p.id);
                }}
              >
                <span className="vs-vendor">
                  <span className="vs-vendor-name">{row.vendor?.name ?? "Supplier missing"}</span>
                  <span className="vs-vendor-sub">
                    {p.name}
                    <span className="vs-badge" data-maker={row.vendor?.maker}>
                      {row.vendor?.maker === "factory" ? "Factory direct" : row.vendor?.maker === "trading" ? "Middleman" : "Maker unknown"}
                    </span>
                    <LaneStamp wins={row.wins} />
                  </span>
                </span>

                <span className="vs-cell-fig" data-k="Market">
                  <span className="vs-badge">{marketLabel(row.vendor?.market ?? "other")}</span>
                </span>
                <span className="vs-cell-fig" data-k="Unit">{money(p.unitCents)}</span>
                <span className="vs-cell-fig" data-k="MOQ">
                  {p.moq}
                  {row.landed.underMoq ? <span style={{ color: "var(--vs-warn)", display: "block", fontSize: 15 }}>over yours</span> : null}
                </span>
                <span className="vs-cell-fig" data-k="GSM">{p.gsm ?? "—"}</span>
                <span className="vs-cell-sub" data-k="Fabric" style={{ textAlign: "left" }}>
                  {p.fabric ?? "not stated"}
                </span>
                <span className="vs-cell-fig" data-k="Ship/pc">
                  {money(row.landed.shipCents)}
                  {row.landed.shipEstimated ? <span style={{ display: "block", fontSize: 15, color: "var(--vs-ink-4)" }}>est.</span> : null}
                </span>
                <span data-k="Landed/pc">
                  <span className="vs-cell-landed">{money(row.landed.landedCents)}</span>
                  <span className="vs-cell-sub">at {row.landed.qty}</span>
                </span>
                <span className="vs-meter" data-k="Reliability">
                  <span className="vs-cell-fig">{row.reliability.score}</span>
                  <span className="vs-meter-bar" data-low={row.reliability.score < 55}>
                    <i style={{ width: `${row.reliability.score}%` }} />
                  </span>
                </span>
                <span className="vs-cell-fig" data-k="Your rating">
                  {typeof p.myRating === "number" ? `${p.myRating}/10` : "—"}
                  {p.reorder === true ? <span style={{ display: "block", fontSize: 15, color: "var(--vs-down)" }}>reorder</span> : null}
                  {p.reorder === false ? <span style={{ display: "block", fontSize: 15, color: "var(--vs-up)" }}>never again</span> : null}
                </span>
                <span className="vs-cell-fig" data-k="Margin">
                  {row.margin.marginPct}%
                  <span style={{ display: "block", fontSize: 15, color: "var(--vs-ink-4)" }}>at {money(row.margin.retailCents)}</span>
                </span>
              </button>

              {/* What the low price costs you, said on the row rather than in a
                  footnote. This is the line that stops "cheapest" reading as "best". */}
              {row.quality.caveats[0] && !isOpen ? (
                <p className="vs-caveat">
                  <strong style={{ fontWeight: 650 }}>Catch:</strong> {row.quality.caveats[0]}
                </p>
              ) : null}

              {isOpen ? (
                <div className="vs-dossier">
                  <Loupe fabric={p.fabric} gsm={p.gsm} note={p.notes} />

                  <div className="vs-pane">
                    <h4>What it really costs</h4>
                    <dl className="vs-dl">
                      <dt>Unit price</dt>
                      <dd>{money(row.landed.unitCents)}</dd>
                      <dt>Freight ({freightOf(row.landed.shipEstimated ? "sea" : "sea").label.toLowerCase()})</dt>
                      <dd>{money(row.landed.shipCents)}{row.landed.shipEstimated ? " est." : ""}</dd>
                      <dt>Duty</dt>
                      <dd>{money(row.landed.dutyCents)}</dd>
                      <dt>Fees</dt>
                      <dd>{money(row.landed.feesCents)}</dd>
                      <dt>Order costs ÷ {row.landed.qty}</dt>
                      <dd>{money(row.landed.overheadCents)}</dd>
                      <dt style={{ fontWeight: 650, color: "var(--vs-ink)" }}>Landed per piece</dt>
                      <dd style={{ fontWeight: 650 }}>{money(row.landed.landedCents)}</dd>
                      <dt>Whole order ({row.landed.qty})</dt>
                      <dd>{money(row.landed.orderCents)}</dd>
                      <dt>Profit a piece</dt>
                      <dd style={{ color: row.margin.profitCents > 0 ? "var(--vs-down)" : "var(--vs-up)" }}>
                        {money(row.margin.profitCents)} ({row.margin.multiple}×)
                      </dd>
                    </dl>
                  </div>

                  <div className="vs-pane">
                    <h4>Can you trust them</h4>
                    <p className="vs-note" style={{ margin: 0 }}>
                      {row.reliability.score}/100
                      {row.reliability.proven ? " — and you have bought from them." : " — nothing you have ordered backs this up yet."}
                    </p>
                    {row.reliability.reasons.length ? (
                      <ul style={{ margin: 0, paddingLeft: 20, display: "grid", gap: 6 }}>
                        {row.reliability.reasons.slice(0, 4).map((r) => (
                          <li key={r} className="vs-note">{r}</li>
                        ))}
                      </ul>
                    ) : (
                      <p className="vs-note" style={{ margin: 0 }}>Nothing is working against them.</p>
                    )}
                    <dl className="vs-dl">
                      <dt>Years on the market</dt>
                      <dd>{row.vendor?.yearsActive ?? "—"}</dd>
                      <dt>Answers</dt>
                      <dd>{row.vendor?.responseRate ? `${row.vendor.responseRate}%` : "—"}</dd>
                      <dt>Marketplace stars</dt>
                      <dd>{row.vendor?.reviewScore ? `${row.vendor.reviewScore} / ${row.vendor.reviewCount ?? 0}` : "—"}</dd>
                      <dt>Trade assurance</dt>
                      <dd>{row.vendor?.tradeAssurance ? "Yes" : "No"}</dd>
                    </dl>
                    {row.vendor?.url ? (
                      <a className="vs-btn" href={row.vendor.url} target="_blank" rel="noopener noreferrer">
                        Open their shop
                      </a>
                    ) : null}
                  </div>

                  <div className="vs-pane">
                    <h4>Your verdict — 1 to 10</h4>
                    <p className="vs-note" style={{ margin: 0 }}>
                      This outranks every marketplace star in all three lanes, because you held it and they did not.
                    </p>
                    <div className="vs-rating">
                      {Array.from({ length: 10 }, (_, i) => i + 1).map((v) => (
                        <button
                          key={v}
                          type="button"
                          aria-pressed={p.myRating === v}
                          aria-label={`Rate ${p.name} ${v} out of 10`}
                          disabled={busy}
                          onClick={() => void onRun("rate_product", { product: p.id, rating: v })}
                        >
                          {v}
                        </button>
                      ))}
                    </div>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
                      <button
                        type="button"
                        className="vs-btn"
                        disabled={busy}
                        aria-pressed={p.reorder === true}
                        onClick={() => void onRun("rate_product", { product: p.id, reorder: true })}
                      >
                        Would order again
                      </button>
                      <button
                        type="button"
                        className="vs-btn vs-btn-danger"
                        disabled={busy}
                        aria-pressed={p.reorder === false}
                        onClick={() => void onRun("rate_product", { product: p.id, reorder: false })}
                      >
                        Never again
                      </button>
                    </div>
                  </div>

                  <div className="vs-pane">
                    <h4>Samples</h4>
                    {mine.length ? (
                      mine.map((s) => (
                        <div key={s.id} style={{ display: "grid", gap: 10 }}>
                          <div className="vs-ladder">
                            {SAMPLE_LADDER.map((step) => {
                              const at = SAMPLE_LADDER.indexOf(s.status);
                              const here = SAMPLE_LADDER.indexOf(step);
                              return (
                                <button
                                  key={step}
                                  type="button"
                                  className="vs-step"
                                  data-done={here < at}
                                  aria-current={here === at ? "step" : undefined}
                                  disabled={busy}
                                  onClick={() => void onRun("log_sample", { product: p.id, status: step })}
                                >
                                  {step[0].toUpperCase() + step.slice(1)}
                                </button>
                              );
                            })}
                          </div>
                          <p className="vs-note" style={{ margin: 0 }}>
                            {s.costCents ? `${money(s.costCents)} · ` : ""}
                            {s.tracking ? `tracking ${s.tracking} · ` : ""}
                            requested {new Date(s.requestedAt).toLocaleDateString()}
                          </p>
                        </div>
                      ))
                    ) : (
                      <>
                        <p className="vs-note" style={{ margin: 0 }}>
                          No sample of this yet. Order one before a bulk run — it is the cheapest way to find out the GSM was a lie.
                        </p>
                        <button
                          type="button"
                          className="vs-btn vs-btn-lg"
                          disabled={busy}
                          onClick={() => void onRun("log_sample", { product: p.id, status: "requested" })}
                        >
                          Start a sample
                        </button>
                      </>
                    )}
                  </div>

                  <div className="vs-pane">
                    <h4>Do something with it</h4>
                    <button type="button" className="vs-btn vs-btn-lg" disabled={busy} onClick={() => void onRun("compare", { products: [p.id] })}>
                      Pin to compare
                    </button>
                    <button
                      type="button"
                      className="vs-btn vs-btn-lg"
                      onClick={() => onAsk(`Write the negotiation for ${row.vendor?.name ?? p.name} on ${p.name} — push for a lower price`)}
                    >
                      Write the negotiation
                    </button>
                    <button
                      type="button"
                      className="vs-btn vs-btn-lg"
                      onClick={() => onAsk(`Log a message to ${row.vendor?.name ?? "them"}: `)}
                    >
                      Log a message
                    </button>
                    <button
                      type="button"
                      className="vs-btn vs-btn-lg vs-btn-danger"
                      disabled={busy}
                      onClick={() => {
                        if (window.confirm(`Delete ${p.name} from ${row.vendor?.name ?? "this supplier"}? Its samples and orders go with it, and that cannot be undone.`)) {
                          void onRun("remove", { product: p.id });
                        }
                      }}
                    >
                      Delete this product
                    </button>
                    <p className="vs-note" style={{ margin: 0, color: "var(--vs-ink-4)" }}>
                      Deleting takes its samples and orders too. It cannot be undone.
                    </p>
                  </div>

                  {row.quality.caveats.length ? (
                    <div className="vs-pane" style={{ gridColumn: "1 / -1" }}>
                      <h4>What you give up at this price</h4>
                      <ul style={{ margin: 0, paddingLeft: 20, display: "grid", gap: 8 }}>
                        {row.quality.caveats.map((c) => (
                          <li key={c} style={{ fontSize: 17, lineHeight: 1.5 }}>{c}</li>
                        ))}
                      </ul>
                    </div>
                  ) : null}
                </div>
              ) : null}
            </div>
          );
        })}
      </div>

      <p className="vs-note" style={{ marginTop: 16 }}>
        {rows.length} {rows.length === 1 ? "product" : "products"} shown, ranked by{" "}
        {LANES.find((l) => l.id === lane)?.label.toLowerCase()}. Press a row to open its dossier.
      </p>
    </>
  );
}

export { Weave };
export type { SampleStatus };
