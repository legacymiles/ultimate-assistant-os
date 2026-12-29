"use client";

// ---------------------------------------------------------------------------
// Deal Scout — the deals the owner is working, read live.
//
// Deal Scout itself is two tabs of Money Agent Studio (Property deals, Flip
// deals). Like Money Plays, this room keeps no copy: it reads the same synced
// board (`money-deals:v1`) and shows where the money is — profit already made,
// cash tied up, and the spread still on paper — with doors into both apps.
// Plain links (full loads), because inside the studio a soft navigation would
// not change the open tab.
// ---------------------------------------------------------------------------

import { useState } from "react";
import { DEAL_STAGES, totals } from "@/lib/money-deals/board";
import { usd } from "@/lib/money-deals/math";
import { KEY, loadDealBoard } from "@/lib/money-deals/store";
import { useRemotePull } from "@/lib/sync/useSync";

const STUDIO = "/apps/money-agent-studio";

export function ScoutRoom() {
  const [board, setBoard] = useState(() => loadDealBoard());
  useRemotePull(KEY, () => setBoard(loadDealBoard()));

  const t = totals(board);
  const open = board.deals.filter((d) => d.stage !== "sold" && d.stage !== "passed").slice(0, 12);
  const stageLabel = (id: string) => DEAL_STAGES.find((s) => s.id === id)?.label ?? id;
  const fresh = board.searches.reduce((n, s) => n + s.newCount, 0);

  return (
    <section className="bible-plays">
      <header className="bible-plays-head">
        <div>
          <h2>Deal Scout</h2>
          <p>Houses and things priced under what they are worth, and the ones you are working. Found and worked in Money Agent Studio; this room reads it live.</p>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <a className="bb" data-tone="go" href={`${STUDIO}?tab=property`}>
            Property deals ↗
          </a>
          <a className="bb" href={`${STUDIO}?tab=deals`}>
            Flip deals ↗
          </a>
        </div>
      </header>

      <div className="bible-plays-sums">
        <div>
          <strong>{usd(t.realProfit)}</strong>
          <small>real profit, {t.soldCount} sold</small>
        </div>
        <div>
          <strong>{usd(t.tiedUp)}</strong>
          <small>cash tied up in deals bought</small>
        </div>
        <div>
          <strong>{usd(t.paperSpread)}</strong>
          <small>spread on paper, deals being worked</small>
        </div>
        <div>
          <strong>{t.watching + t.working}</strong>
          <small>
            deals open{fresh > 0 ? ` · ${fresh} new from saved searches` : ""}
          </small>
        </div>
      </div>

      {open.length === 0 ? (
        <div className="bible-empty" style={{ margin: "24px 0" }}>
          <h2>No deals being worked yet</h2>
          <p>Type a zip in Property deals, or look through government surplus and free stuff in Flip deals. Every deal you save shows up here with its spread.</p>
          <a className="bb" data-tone="go" href={`${STUDIO}?tab=property`}>
            Find the first deal
          </a>
        </div>
      ) : (
        <div className="bible-plays-table">
          <table>
            <thead>
              <tr>
                <th>Deal</th>
                <th>Kind</th>
                <th>Stage</th>
                <th className="num">Price</th>
                <th className="num">Worth</th>
                <th className="num">Spread</th>
              </tr>
            </thead>
            <tbody>
              {open.map((d) => (
                <tr key={d.id}>
                  <td>
                    <a href={`${STUDIO}?tab=${d.kind === "property" ? "property" : "deals"}&ds=pipeline`}>{d.title}</a>
                    {(d.address || d.sourceName) && <small>{d.address ?? d.sourceName}</small>}
                  </td>
                  <td>{d.kind === "property" ? "Property" : "Flip"}</td>
                  <td>{stageLabel(d.stage)}</td>
                  <td className="num">{usd(d.price)}</td>
                  <td className="num">{d.value ? usd(d.value) : "—"}</td>
                  <td className="num strong">{d.value && d.value > d.price ? usd(d.value - d.price) : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
