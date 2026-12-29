"use client";

// A hairline schematic of the house from its real bed and bath count — how
// many rooms, never the real layout. Said so in its caption.

import { planRooms } from "@/lib/money-deals/dossier";

export function DealDossierPlan({
  beds,
  baths,
  sqft,
}: {
  beds: number | null;
  baths: number | null;
  sqft: number | null;
}) {
  const known = beds != null || baths != null;
  const rooms = known ? planRooms(beds ?? 0, baths ?? 0) : [];
  return (
    <div
      className="dos-plan"
      role="img"
      aria-label={
        known
          ? `Schematic: ${beds ?? "?"} bedrooms, ${baths ?? "?"} baths`
          : "No room count in the listing"
      }
    >
      <svg
        viewBox="0 0 400 240"
        preserveAspectRatio="xMidYMid meet"
        aria-hidden="true"
      >
        <rect
          className={`w${known ? " draw" : " ghost"}`}
          x="60"
          y="30"
          width="280"
          height="180"
        />
        {rooms.map((r, i) => (
          <g key={i}>
            <rect
              className="iw draw"
              x={r.x}
              y={r.y}
              width={r.w}
              height={r.h}
            />
            <text x={r.x + r.w / 2} y={r.y + r.h / 2 + 4} textAnchor="middle">
              {r.w < 40
                ? r.label.replace("BATH", "BA").replace("BED ", "B")
                : r.label}
            </text>
          </g>
        ))}
        {sqft ? (
          <>
            <path className="dm" d="M60 222 H340 M60 217 V227 M340 217 V227" />
            <text x="200" y="236" textAnchor="middle" className="d">
              {sqft.toLocaleString("en-US")} SQFT
            </text>
          </>
        ) : null}
        {!known && (
          <text x="200" y="124" textAnchor="middle">
            BEDS AND BATHS NOT IN THE LISTING
          </text>
        )}
      </svg>
      <span className="mono cap">
        {known
          ? "Plan · schematic from the room count, not the real layout"
          : "Plan · add the room count from the listing"}
      </span>
    </div>
  );
}
