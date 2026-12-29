"use client";

// One deal's line on the track: its name (opens the deal below its line), six
// stations to click (five on the route, Passed as a siding), and the money cell.

import { memo, useEffect, useState } from "react";
import { DEAL_STAGES, type Deal } from "@/lib/money-deals/board";
import { categoryById, dealCategoryById } from "@/lib/money-deals/categories";
import { usd } from "@/lib/money-deals/math";
import {
  moneyCell,
  moveTime,
  stageIndex,
  stationLook,
} from "@/lib/money-deals/pipelineView";
import { kindLabel, kindShort } from "@/lib/money-deals/sourcelist";

function badgeOf(d: Deal): string {
  const prop = categoryById(d.category);
  if (prop) return prop.badge;
  return dealCategoryById(d.category)
    ? kindShort(d.category)
    : kindLabel(d.category);
}

function Money({ d }: { d: Deal }) {
  const m = moneyCell(d);
  switch (m.kind) {
    case "real":
      return (
        <>
          <b className={`num ${m.amount < 0 ? "loss" : "real"}`}>
            {m.amount >= 0 ? `+${usd(m.amount)}` : usd(m.amount)}
          </b>
          <span>real · sold {usd(m.soldFor)}</span>
        </>
      );
    case "real-missing":
      return (
        <>
          <b className="dim">—</b>
          <span>log the sale</span>
        </>
      );
    case "tied":
      return (
        <>
          <b className="num">{usd(m.amount)}</b>
          <span>tied up</span>
        </>
      );
    case "paper":
      return (
        <>
          <b className="num">
            {m.amount >= 0 ? `+${usd(m.amount)}` : usd(m.amount)}
          </b>
          <span>on paper</span>
        </>
      );
    case "no-value":
      return (
        <>
          <b className="dim">—</b>
          <span>value not known</span>
        </>
      );
    default:
      return (
        <>
          <b className="dim">—</b>
          <span>passed</span>
        </>
      );
  }
}

export const PipelineRow = memo(function PipelineRow({
  deal: d,
  flash,
  open,
  onToggle,
  onMove,
  onOpen,
  onNote,
  onRemove,
  onLogSale,
  onPaid,
}: {
  deal: Deal;
  flash: boolean;
  open: boolean;
  onToggle: (id: string) => void;
  onMove: (d: Deal, stage: number) => void;
  onOpen: (d: Deal) => void;
  onNote: (d: Deal, note: string) => void;
  onRemove: (d: Deal) => void;
  onLogSale: (d: Deal) => void;
  onPaid: (d: Deal) => void;
}) {
  const at = stageIndex(d.stage);
  const panelId = `pl-more-${d.id}`;
  const [note, setNote] = useState(d.note);
  useEffect(() => setNote(d.note), [d.note]);
  const dirty = note.trim() !== d.note.trim();

  const stations = DEAL_STAGES.map((st, i) => {
    const look = stationLook(d.stage, i);
    const cls = [
      "pl-stn",
      `c${i}`,
      look.passed && "pass",
      look.here && "here",
      look.done && "done",
      look.lit && "lit",
      look.half && "half",
    ]
      .filter(Boolean)
      .join(" ");
    return (
      <div key={st.id} className={cls}>
        <button
          type="button"
          onClick={() => onMove(d, i)}
          aria-label={
            look.here
              ? `${d.title} is at ${st.label}`
              : `Move ${d.title} to ${st.label}`
          }
          aria-current={look.here ? "step" : undefined}
          title={
            look.here ? `Here: ${st.label}` : `Move to ${st.label} — ${st.hint}`
          }
        >
          <i />
        </button>
      </div>
    );
  });

  return (
    <li className={`pl-item${flash ? " flash" : ""}`} id={`pl-r-${d.id}`}>
      <div className="pl-row">
        <div className="pl-deal">
          <button
            type="button"
            className="pl-t"
            aria-expanded={open}
            aria-controls={panelId}
            onClick={() => onToggle(d.id)}
          >
            <span>{d.title}</span>
            <i aria-hidden="true" />
          </button>
          <span className="pl-s">
            <span className={`pl-badge${d.kind === "thing" ? " thing" : ""}`}>
              {badgeOf(d)}
            </span>
            <span className="num">
              {usd(d.price)} →{" "}
              {d.value != null ? usd(d.value) : "value not known"}
            </span>
            {d.value != null && d.valueSource && <em>({d.valueSource})</em>}
          </span>
          {d.note && !open && <span className="pl-s note">{d.note}</span>}
          <span className="pl-mstage">{DEAL_STAGES[at].label}</span>
        </div>
        {stations.slice(0, 5)}
        <div className="pl-gap" aria-hidden="true" />
        {stations[5]}
        <div className="pl-money">
          <Money d={d} />
        </div>
      </div>
      {open && (
        <div className="pl-more" id={panelId}>
          <div>
            <label htmlFor={`pl-note-${d.id}`}>Your notes</label>
            <textarea
              id={`pl-note-${d.id}`}
              value={note}
              placeholder="Who you talked to, the sale date, what to check before bidding…"
              onChange={(e) => setNote(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && dirty)
                  onNote(d, note.trim());
              }}
            />
            <div className="pl-notebar">
              <button
                type="button"
                className="btn"
                disabled={!dirty}
                onClick={() => onNote(d, note.trim())}
              >
                {dirty ? "Save note" : "Note saved"}
              </button>
              {dirty && (
                <button
                  type="button"
                  className="btn"
                  onClick={() => setNote(d.note)}
                >
                  Put it back
                </button>
              )}
            </div>
          </div>
          <dl className="pl-facts">
            <dt>Stage</dt>
            <dd>
              {DEAL_STAGES[at].label} · {DEAL_STAGES[at].hint}
            </dd>
            <dt>Moved</dt>
            <dd>{moveTime(d.movedAt) || "—"}</dd>
            {d.address && (
              <>
                <dt>Where</dt>
                <dd>{[d.address, d.zip].filter(Boolean).join(" ")}</dd>
              </>
            )}
            {d.sourceName && (
              <>
                <dt>Found on</dt>
                <dd>{d.sourceName}</dd>
              </>
            )}
            {d.paid != null && (
              <>
                <dt>Paid</dt>
                <dd className="num">{usd(d.paid)}</dd>
              </>
            )}
            {d.soldFor != null && (
              <>
                <dt>Sold for</dt>
                <dd className="num">{usd(d.soldFor)}</dd>
              </>
            )}
          </dl>
          <div className="pl-acts">
            <button
              type="button"
              className="btn primary"
              onClick={() => onOpen(d)}
            >
              Open the {d.kind === "property" ? "deal sheet" : "flip sheet"}
            </button>
            {d.url && (
              <a
                className="btn"
                href={d.url}
                target="_blank"
                rel="noopener noreferrer"
              >
                Open the listing ↗
              </a>
            )}
            {d.stage === "won" && (
              <button type="button" className="btn" onClick={() => onPaid(d)}>
                Change what I paid
              </button>
            )}
            {(d.stage === "won" || d.stage === "sold") && (
              <button
                type="button"
                className="btn"
                onClick={() => onLogSale(d)}
              >
                {d.stage === "sold" ? "Change the sale" : "Log the sale"}
              </button>
            )}
            <button
              type="button"
              className="btn danger"
              onClick={() => onRemove(d)}
            >
              Remove from pipeline
            </button>
          </div>
        </div>
      )}
    </li>
  );
});
