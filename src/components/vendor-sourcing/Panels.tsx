"use client";

// ---------------------------------------------------------------------------
// The four panels either side of the index: the landed-cost desk, the
// side-by-side, the sample pipeline and the supplier threads - plus the plain
// form for adding a supplier by hand.
//
// The form exists even though the owner said they would add vendors with the
// chat, for one reason: a host with no AI key, or a model having a bad minute,
// must never be the reason a supplier cannot be saved. It writes through the
// same tools the chat does, so there is exactly one path into the database.
// ---------------------------------------------------------------------------

import { useState } from "react";
import { NumberTicker } from "@/components/magicui/number-ticker";
import {
  CATEGORIES,
  FREIGHT,
  MARKETS,
  marketLabel,
  money,
  type Costing,
  type Message,
  type Row,
  type Sample,
  type Vendor,
} from "@/lib/vendor-sourcing/engine";

type Run = (tool: string, args: Record<string, unknown>) => Promise<boolean>;

/** A figure that rolls to its new value, so a re-price is felt and not just read. */
function Dollars({ cents, accent = false }: { cents: number; accent?: boolean }) {
  return (
    <strong style={accent ? { color: "var(--vs-accent-deep)" } : undefined}>
      $<NumberTicker value={cents / 100} decimalPlaces={2} />
    </strong>
  );
}

// --- The landed-cost desk ---------------------------------------------------

export function CostingPanel({ costing, row, busy, onRun }: { costing: Costing; row: Row | null; busy: boolean; onRun: Run }) {
  const set = (patch: Record<string, unknown>) => void onRun("set_costing", patch);
  return (
    <div className="vs-panel" data-component="@magicui/number-ticker">
      <div>
        <h3>What a piece really costs</h3>
        <p className="vs-note" style={{ marginTop: 8 }}>
          Change any of these and every row on the board re-prices. These are your terms, not a guess.
        </p>
      </div>

      <div className="vs-grid-2">
        <div className="vs-field">
          <label className="vs-label" htmlFor="vs-freight">Freight</label>
          <select
            id="vs-freight"
            className="vs-select"
            value={costing.freight}
            disabled={busy}
            onChange={(e) => set({ freight: e.target.value })}
          >
            {FREIGHT.map((f) => (
              <option key={f.id} value={f.id}>
                {f.label} — {f.days}, ${(f.perKgCents / 100).toFixed(2)}/kg
              </option>
            ))}
          </select>
        </div>
        <div className="vs-field">
          <label className="vs-label" htmlFor="vs-qty">Pieces you plan to buy</label>
          <input
            id="vs-qty"
            className="vs-input"
            type="number"
            min={1}
            value={costing.qty}
            disabled={busy}
            onChange={(e) => set({ qty: Number(e.target.value) || 1 })}
          />
        </div>
        <div className="vs-field">
          <label className="vs-label" htmlFor="vs-duty">Import duty %</label>
          <input
            id="vs-duty"
            className="vs-input"
            type="number"
            min={0}
            max={100}
            step={0.5}
            value={costing.dutyPct}
            disabled={busy}
            onChange={(e) => set({ dutyPct: Number(e.target.value) || 0 })}
          />
        </div>
        <div className="vs-field">
          <label className="vs-label" htmlFor="vs-fees">Payment &amp; platform fees %</label>
          <input
            id="vs-fees"
            className="vs-input"
            type="number"
            min={0}
            max={100}
            step={0.5}
            value={costing.feesPct}
            disabled={busy}
            onChange={(e) => set({ feesPct: Number(e.target.value) || 0 })}
          />
        </div>
        <div className="vs-field">
          <label className="vs-label" htmlFor="vs-perorder">Fixed cost per order ($)</label>
          <input
            id="vs-perorder"
            className="vs-input"
            type="number"
            min={0}
            step={5}
            value={(costing.perOrderCents / 100).toFixed(2)}
            disabled={busy}
            onChange={(e) => set({ perOrder: Number(e.target.value) || 0 })}
          />
          <span className="vs-note">Customs broker, inspection — spread over the order.</span>
        </div>
      </div>

      {row ? (
        <>
          <p className="vs-label" style={{ marginBottom: -8 }}>
            Worked out on your best-value row — {row.vendor?.name ?? "—"}, {row.product.name}
          </p>
          <div className="vs-readout" data-accent="true">
            <div>
              <span>Unit price</span>
              <Dollars cents={row.landed.unitCents} />
            </div>
            <div>
              <span>Freight a piece{row.landed.shipEstimated ? " (est.)" : ""}</span>
              <Dollars cents={row.landed.shipCents} />
            </div>
            <div>
              <span>Duty + fees</span>
              <Dollars cents={row.landed.dutyCents + row.landed.feesCents} />
            </div>
            <div>
              <span>Landed per piece</span>
              <Dollars cents={row.landed.landedCents} accent />
            </div>
            <div>
              <span>Sells at</span>
              <Dollars cents={row.margin.retailCents} />
            </div>
            <div>
              <span>Profit a piece</span>
              <Dollars cents={row.margin.profitCents} />
            </div>
            <div>
              <span>Margin</span>
              <strong>
                <NumberTicker value={row.margin.marginPct} />%
              </strong>
            </div>
            <div>
              <span>Whole order ({row.landed.qty})</span>
              <Dollars cents={row.landed.orderCents} />
            </div>
          </div>
          {row.landed.underMoq ? (
            <p className="vs-caveat" style={{ margin: 0 }}>
              <strong style={{ fontWeight: 650 }}>Heads up:</strong> their minimum is {row.product.moq} pieces, above the {costing.qty} you
              planned — the figures above are for {row.landed.qty}, because that is the smallest order they will actually take.
            </p>
          ) : null}
        </>
      ) : (
        <p className="vs-note" style={{ margin: 0 }}>
          Save a product with a price and this works out its real cost per piece and your margin.
        </p>
      )}
    </div>
  );
}

// --- Side by side -----------------------------------------------------------

export function ComparePanel({ rows, busy, onRun }: { rows: Row[]; busy: boolean; onRun: Run }) {
  if (!rows.length) {
    return (
      <div className="vs-empty">
        <h3>Nothing pinned yet</h3>
        <p>
          Pin two to four products and every figure that decides it — price, MOQ, GSM, fabric, shipping, landed cost, reliability and your own
          rating — lines up in one column each. Open any row in the index and press <strong>Pin to compare</strong>, or tell the chat
          “compare the Hongtu hoodie and the Luoqi one”.
        </p>
      </div>
    );
  }

  const best = {
    landed: Math.min(...rows.map((r) => r.landed.landedCents)),
    quality: Math.max(...rows.map((r) => r.quality.score)),
    value: Math.max(...rows.map((r) => r.valueScore)),
    reliability: Math.max(...rows.map((r) => r.reliability.score)),
    margin: Math.max(...rows.map((r) => r.margin.marginPct)),
    moq: Math.min(...rows.map((r) => r.product.moq)),
  };

  return (
    <div style={{ display: "grid", gap: 16 }}>
      <div className="vs-compare">
        <table>
          <thead>
            <tr>
              <th scope="col">Weighing up</th>
              {rows.map((r) => (
                <th key={r.product.id} scope="col">
                  {r.vendor?.name ?? "—"}
                  <span style={{ display: "block", fontFamily: "var(--vs-text)", fontSize: 15, color: "var(--vs-ink-3)" }}>{r.product.name}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            <tr>
              <th scope="row">Market</th>
              {rows.map((r) => <td key={r.product.id}>{marketLabel(r.vendor?.market ?? "other")}</td>)}
            </tr>
            <tr>
              <th scope="row">Factory or middleman</th>
              {rows.map((r) => (
                <td key={r.product.id} style={r.vendor?.maker === "trading" ? { color: "var(--vs-warn)" } : undefined}>
                  {r.vendor?.maker === "factory" ? "Factory direct" : r.vendor?.maker === "trading" ? "Middleman" : "Unknown"}
                </td>
              ))}
            </tr>
            <tr>
              <th scope="row">Unit price</th>
              {rows.map((r) => <td key={r.product.id}>{money(r.landed.unitCents)}</td>)}
            </tr>
            <tr>
              <th scope="row">MOQ</th>
              {rows.map((r) => <td key={r.product.id} data-best={r.product.moq === best.moq}>{r.product.moq}</td>)}
            </tr>
            <tr>
              <th scope="row">GSM</th>
              {rows.map((r) => <td key={r.product.id}>{r.product.gsm ?? "not stated"}</td>)}
            </tr>
            <tr>
              <th scope="row">Fabric</th>
              {rows.map((r) => <td key={r.product.id}>{r.product.fabric ?? "not stated"}</td>)}
            </tr>
            <tr>
              <th scope="row">Shipping a piece</th>
              {rows.map((r) => <td key={r.product.id}>{money(r.landed.shipCents)}{r.landed.shipEstimated ? " est." : ""}</td>)}
            </tr>
            <tr>
              <th scope="row">Landed a piece</th>
              {rows.map((r) => <td key={r.product.id} data-best={r.landed.landedCents === best.landed}>{money(r.landed.landedCents)}</td>)}
            </tr>
            <tr>
              <th scope="row">Quality score</th>
              {rows.map((r) => <td key={r.product.id} data-best={r.quality.score === best.quality}>{r.quality.score}/100</td>)}
            </tr>
            <tr>
              <th scope="row">Value score</th>
              {rows.map((r) => <td key={r.product.id} data-best={r.valueScore === best.value}>{r.valueScore}/100</td>)}
            </tr>
            <tr>
              <th scope="row">Reliability</th>
              {rows.map((r) => <td key={r.product.id} data-best={r.reliability.score === best.reliability}>{r.reliability.score}/100</td>)}
            </tr>
            <tr>
              <th scope="row">Your rating</th>
              {rows.map((r) => (
                <td key={r.product.id}>
                  {typeof r.product.myRating === "number" ? `${r.product.myRating}/10` : "never tested"}
                  {r.product.reorder === false ? " · would not reorder" : r.product.reorder === true ? " · would reorder" : ""}
                </td>
              ))}
            </tr>
            <tr>
              <th scope="row">Margin</th>
              {rows.map((r) => <td key={r.product.id} data-best={r.margin.marginPct === best.margin}>{r.margin.marginPct}% at {money(r.margin.retailCents)}</td>)}
            </tr>
            <tr>
              <th scope="row">The catch</th>
              {rows.map((r) => (
                <td key={r.product.id} style={{ color: r.quality.caveats[0] ? "var(--vs-warn)" : "var(--vs-ink-3)" }}>
                  {r.quality.caveats[0] ?? "nothing obvious"}
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>
      <button type="button" className="vs-btn vs-btn-lg vs-btn-commit" disabled={busy} onClick={() => void onRun("compare", { products: [] })}>
        Clear the comparison
      </button>
    </div>
  );
}

// --- Samples ----------------------------------------------------------------

export function SamplesPanel({ samples, rows, busy, onRun }: { samples: Sample[]; rows: Row[]; busy: boolean; onRun: Run }) {
  const open = samples.filter((s) => s.status !== "judged" && s.status !== "cancelled");
  const nameOf = (id: string) => {
    const row = rows.find((r) => r.product.id === id);
    return row ? `${row.product.name} — ${row.vendor?.name ?? "—"}` : "a product you have since deleted";
  };

  if (!samples.length) {
    return (
      <div className="vs-empty">
        <h3>No samples yet</h3>
        <p>
          Every sample from requested, to paid, to shipped, to arrived, to judged — so a supplier you have already tested never gets tested
          twice by accident. Open a row in the index and press <strong>Start a sample</strong>, or say “sample the Luoqi hoodie, $25 paid”.
        </p>
      </div>
    );
  }

  return (
    <div className="vs-panel">
      <div>
        <h3>Samples</h3>
        <p className="vs-note" style={{ marginTop: 8 }}>
          {open.length} in flight, {samples.length - open.length} finished.
        </p>
      </div>
      <div style={{ display: "grid", gap: 14 }}>
        {samples.map((s) => (
          <div key={s.id} style={{ display: "grid", gap: 8, paddingBottom: 14, borderBottom: "1px solid var(--vs-rule-soft)" }}>
            <strong style={{ fontFamily: "var(--vs-display)", fontSize: 20, fontWeight: 400 }}>{nameOf(s.productId)}</strong>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "center" }}>
              <span className="vs-badge">{s.status[0].toUpperCase() + s.status.slice(1)}</span>
              {s.costCents ? <span className="vs-note">{money(s.costCents)}</span> : null}
              {s.tracking ? <span className="vs-note">tracking {s.tracking}</span> : null}
              {typeof s.rating === "number" ? <span className="vs-note">you rated it {s.rating}/10</span> : null}
            </div>
            {s.status !== "judged" && s.status !== "cancelled" ? (
              <button
                type="button"
                className="vs-btn"
                disabled={busy}
                onClick={() =>
                  void onRun("log_sample", {
                    product: s.productId,
                    status: s.status === "requested" ? "paid" : s.status === "paid" ? "shipped" : s.status === "shipped" ? "arrived" : "judged",
                  })
                }
              >
                Mark it {s.status === "requested" ? "paid" : s.status === "paid" ? "shipped" : s.status === "shipped" ? "arrived" : "judged"}
              </button>
            ) : null}
          </div>
        ))}
      </div>
    </div>
  );
}

// --- Supplier threads --------------------------------------------------------

export function MessagesPanel({ vendors, messages, busy, onRun }: { vendors: Vendor[]; messages: Message[]; busy: boolean; onRun: Run }) {
  const [who, setWho] = useState("");
  const [body, setBody] = useState("");
  const vendorId = who || vendors[0]?.id || "";
  const thread = messages.filter((m) => m.vendorId === vendorId);

  if (!vendors.length) {
    return (
      <div className="vs-empty">
        <h3>No threads yet</h3>
        <p>
          Keep what you asked each supplier and what they answered on one thread, so your next message opens on their last offer instead of
          starting over. Save a supplier first — the chat below does it in one sentence.
        </p>
      </div>
    );
  }

  return (
    <div className="vs-panel">
      <div>
        <h3>Supplier threads</h3>
        <p className="vs-note" style={{ marginTop: 8 }}>
          The negotiation history. Nothing here is sent for you — you send it on the marketplace and log what was said.
        </p>
      </div>

      <div className="vs-field">
        <label className="vs-label" htmlFor="vs-thread-who">Supplier</label>
        <select id="vs-thread-who" className="vs-select" value={vendorId} onChange={(e) => setWho(e.target.value)}>
          {vendors.map((v) => (
            <option key={v.id} value={v.id}>
              {v.name} — {marketLabel(v.market)}
            </option>
          ))}
        </select>
      </div>

      {thread.length ? (
        <div className="vs-thread">
          {thread.map((m) => (
            <div key={m.id} className="vs-msg" data-dir={m.dir}>
              {m.body}
              <span style={{ display: "block", marginTop: 6, fontSize: 15, opacity: 0.72 }}>
                {m.dir === "out" ? "you" : "them"} · {new Date(m.at).toLocaleDateString()}
              </span>
            </div>
          ))}
        </div>
      ) : (
        <p className="vs-note" style={{ margin: 0 }}>
          Nothing logged with them yet. Paste what you sent or what they answered and it lands on this thread.
        </p>
      )}

      <div className="vs-field">
        <label className="vs-label" htmlFor="vs-thread-body">What was said</label>
        <textarea
          id="vs-thread-body"
          className="vs-input"
          rows={3}
          value={body}
          placeholder="“Can you do $7.40 at 200 pieces?”"
          onChange={(e) => setBody(e.target.value)}
        />
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
        <button
          type="button"
          className="vs-btn vs-btn-lg vs-btn-commit"
          disabled={busy || !body.trim()}
          onClick={async () => {
            if (await onRun("log_message", { vendor: vendorId, dir: "out", body })) setBody("");
          }}
        >
          Log as sent by me
        </button>
        <button
          type="button"
          className="vs-btn vs-btn-lg vs-btn-commit"
          disabled={busy || !body.trim()}
          onClick={async () => {
            if (await onRun("log_message", { vendor: vendorId, dir: "in", body })) setBody("");
          }}
        >
          Log as their reply
        </button>
      </div>
    </div>
  );
}

// --- Adding a supplier by hand ------------------------------------------------

export function AddPanel({ vendors, busy, onRun }: { vendors: Vendor[]; busy: boolean; onRun: Run }) {
  const [v, setV] = useState({ name: "", market: "alibaba", maker: "unknown", url: "", years: "" });
  const [p, setP] = useState({ vendor: "", name: "", category: "hoodies", unitPrice: "", moq: "", gsm: "", fabric: "", shipPerPiece: "" });

  return (
    <div className="vs-grid-2">
      <div className="vs-panel">
        <div>
          <h3>Add a supplier</h3>
          <p className="vs-note" style={{ marginTop: 8 }}>
            The chat is faster — but this works with no AI at all, so a supplier can always be saved.
          </p>
        </div>
        <div className="vs-field">
          <label className="vs-label" htmlFor="vs-v-name">Their name</label>
          <input id="vs-v-name" className="vs-input" value={v.name} placeholder="Hangzhou Luoqi Textile" onChange={(e) => setV({ ...v, name: e.target.value })} />
        </div>
        <div className="vs-grid-2">
          <div className="vs-field">
            <label className="vs-label" htmlFor="vs-v-market">Found on</label>
            <select id="vs-v-market" className="vs-select" value={v.market} onChange={(e) => setV({ ...v, market: e.target.value })}>
              {MARKETS.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
            </select>
          </div>
          <div className="vs-field">
            <label className="vs-label" htmlFor="vs-v-maker">Factory or middleman</label>
            <select id="vs-v-maker" className="vs-select" value={v.maker} onChange={(e) => setV({ ...v, maker: e.target.value })}>
              <option value="factory">Factory direct</option>
              <option value="trading">Trading company</option>
              <option value="unknown">Not sure yet</option>
            </select>
          </div>
        </div>
        <div className="vs-grid-2">
          <div className="vs-field">
            <label className="vs-label" htmlFor="vs-v-url">Link to their shop</label>
            <input id="vs-v-url" className="vs-input" value={v.url} placeholder="https://…" onChange={(e) => setV({ ...v, url: e.target.value })} />
          </div>
          <div className="vs-field">
            <label className="vs-label" htmlFor="vs-v-years">Years on the market</label>
            <input id="vs-v-years" className="vs-input" type="number" min={0} value={v.years} onChange={(e) => setV({ ...v, years: e.target.value })} />
          </div>
        </div>
        <button
          type="button"
          className="vs-btn vs-btn-lg vs-btn-commit"
          disabled={busy || v.name.trim().length < 3}
          onClick={async () => {
            const ok = await onRun("save_vendor", {
              name: v.name,
              market: v.market,
              maker: v.maker,
              url: v.url || undefined,
              yearsActive: v.years ? Number(v.years) : undefined,
            });
            if (ok) setV({ name: "", market: "alibaba", maker: "unknown", url: "", years: "" });
          }}
        >
          Save the supplier
        </button>
        {v.name.trim().length < 3 ? (
          <p className="vs-why" role="status">
            Type the supplier&rsquo;s name to save them. Nothing else here is required.
          </p>
        ) : null}
      </div>

      <div className="vs-panel">
        <div>
          <h3>Add a product</h3>
          <p className="vs-note" style={{ marginTop: 8 }}>
            Price per piece at their minimum. A changed price is kept as history, never overwritten.
          </p>
        </div>
        <div className="vs-field">
          <label className="vs-label" htmlFor="vs-p-vendor">From</label>
          <select id="vs-p-vendor" className="vs-select" value={p.vendor} onChange={(e) => setP({ ...p, vendor: e.target.value })}>
            <option value="">Choose a supplier…</option>
            {vendors.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
          </select>
        </div>
        <div className="vs-field">
          <label className="vs-label" htmlFor="vs-p-name">What it is</label>
          <input id="vs-p-name" className="vs-input" value={p.name} placeholder="400gsm boxy hoodie, blank" onChange={(e) => setP({ ...p, name: e.target.value })} />
        </div>
        <div className="vs-grid-2">
          <div className="vs-field">
            <label className="vs-label" htmlFor="vs-p-cat">Kind</label>
            <select id="vs-p-cat" className="vs-select" value={p.category} onChange={(e) => setP({ ...p, category: e.target.value })}>
              {CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
            </select>
          </div>
          <div className="vs-field">
            <label className="vs-label" htmlFor="vs-p-price">Price a piece ($)</label>
            <input id="vs-p-price" className="vs-input" type="number" min={0} step={0.01} value={p.unitPrice} onChange={(e) => setP({ ...p, unitPrice: e.target.value })} />
          </div>
          <div className="vs-field">
            <label className="vs-label" htmlFor="vs-p-moq">MOQ</label>
            <input id="vs-p-moq" className="vs-input" type="number" min={1} value={p.moq} onChange={(e) => setP({ ...p, moq: e.target.value })} />
          </div>
          <div className="vs-field">
            <label className="vs-label" htmlFor="vs-p-gsm">GSM</label>
            <input id="vs-p-gsm" className="vs-input" type="number" min={0} value={p.gsm} onChange={(e) => setP({ ...p, gsm: e.target.value })} />
          </div>
        </div>
        <div className="vs-grid-2">
          <div className="vs-field">
            <label className="vs-label" htmlFor="vs-p-fabric">Fabric, as they wrote it</label>
            <input id="vs-p-fabric" className="vs-input" value={p.fabric} placeholder="80/20 cotton-poly fleece" onChange={(e) => setP({ ...p, fabric: e.target.value })} />
          </div>
          <div className="vs-field">
            <label className="vs-label" htmlFor="vs-p-ship">Their shipping quote a piece ($)</label>
            <input id="vs-p-ship" className="vs-input" type="number" min={0} step={0.01} value={p.shipPerPiece} onChange={(e) => setP({ ...p, shipPerPiece: e.target.value })} />
            <span className="vs-note">Leave it blank and freight is estimated from the weight.</span>
          </div>
        </div>
        <button
          type="button"
          className="vs-btn vs-btn-lg vs-btn-commit"
          disabled={busy || !p.vendor || p.name.trim().length < 2}
          onClick={async () => {
            const ok = await onRun("save_product", {
              vendor: p.vendor,
              name: p.name,
              category: p.category,
              unitPrice: p.unitPrice ? Number(p.unitPrice) : undefined,
              moq: p.moq ? Number(p.moq) : undefined,
              gsm: p.gsm ? Number(p.gsm) : undefined,
              fabric: p.fabric || undefined,
              shipPerPiece: p.shipPerPiece ? Number(p.shipPerPiece) : undefined,
            });
            if (ok) setP({ ...p, name: "", unitPrice: "", moq: "", gsm: "", fabric: "", shipPerPiece: "" });
          }}
        >
          Save the product
        </button>
        {!p.vendor || p.name.trim().length < 2 ? (
          <p className="vs-why" role="status">
            {!p.vendor
              ? "Choose which supplier sells it, then give it a name."
              : "Give the product a name. A price can come later."}
          </p>
        ) : null}
      </div>
    </div>
  );
}
