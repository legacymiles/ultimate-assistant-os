"use client";

// ---------------------------------------------------------------------------
// Router › Pick order — the first thing on the page.
//
// The owner's ask (2026-12-30): "it needs to show free image model being used
// first, then the backup / fall back if its down or not working etc, and then
// all the other image models installed … same for images, videos, voice
// models etc. that way i know if u are going to pick the wrong model first."
//
// Three tiers per job, always in this order, always labelled in words:
//
//   1. Picked first   the default when everything is up
//   2. Backup / Then  what takes over when the one above is down or refusing
//   3. Also on your PC  installed, usable, but never picked on its own
//
// The row of kinds across the top shows every job's FIRST pick at once, so a
// wrong default is visible without pressing anything; pressing one opens its
// whole ladder. The rungs come from src/lib/ai/pickOrder.ts (which reads the
// routers' own constants) and the installed list from the same disk scan as
// "On this PC", so nothing here is typed twice.
// ---------------------------------------------------------------------------

import { useMemo, useState } from "react";

import { pickOrder, placeOf, withInstalled, type PickCost, type PickLadder } from "@/lib/ai/pickOrder";
import { size, type Family } from "@/lib/new-jarvis/inventory";
import { Icon } from "../../icons";

const COST: Record<PickCost, { tone: string; word: string }> = {
  free: { tone: "free", word: "free" },
  plan: { tone: "free", word: "your plan" },
  paid: { tone: "paid", word: "paid" },
};

export function PickOrder({ installed, scanned }: { installed: Family[]; scanned: boolean }) {
  const ladders = useMemo(() => pickOrder(), []);
  const [on, setOn] = useState<PickLadder["id"]>("voice");
  const ladder = ladders.find((l) => l.id === on) ?? ladders[0];
  const extra = withInstalled(ladder, installed);

  return (
    <section className="rt-po" data-standout="Every job's first pick, its backup, and what else is installed">
      <header className="rt-pohead">
        <span className="rt-seticon" aria-hidden="true">
          <Icon.ListChecks width={22} height={22} />
        </span>
        <span className="rt-settext">
          <b>Pick order</b>
          <small>
            What every job tries first, what takes over when it is down, and what else is installed but never picked on
            its own. If a first pick is wrong, it is wrong here.
          </small>
        </span>
      </header>

      <div className="rt-pokinds" role="group" aria-label="Kinds of job">
        {ladders.map((l) => {
          const I = Icon[l.icon as keyof typeof Icon] ?? Icon.Target;
          const first = l.rungs[0];
          return (
            <button
              key={l.id}
              type="button"
              className="rt-pokind"
              data-on={l.id === on || undefined}
              aria-pressed={l.id === on}
              onClick={() => setOn(l.id)}
            >
              <I width={18} height={18} aria-hidden="true" />
              <span>
                <b>{l.title}</b>
                <small>
                  1st: {first.label}
                </small>
              </span>
            </button>
          );
        })}
      </div>

      <div className="rt-poladder" key={ladder.id}>
        <p className="rt-poline">{ladder.line}</p>
        <ol className="rt-porungs">
          {ladder.rungs.map((r, i) => (
            <li
              key={r.id}
              className="rt-porung"
              data-place={i === 0 ? "first" : "after"}
              data-down={r.down ? true : undefined}
              style={{ "--i": i } as React.CSSProperties}
            >
              <span className="rt-ponum" aria-hidden="true">
                {i + 1}
              </span>
              <div className="rt-pobody">
                <div className="rt-potop">
                  <span className="rt-poplace">{placeOf(r, i)}</span>
                  <b className="rt-pomodel">{r.label}</b>
                  <span className="rt-pill" data-tone={r.down ? "off" : COST[r.cost].tone}>
                    {r.down ? "down" : COST[r.cost].word}
                  </span>
                </div>
                <p className="rt-powhen">{r.when}</p>
                {r.down && <p className="rt-podown">{r.down}</p>}
                <p className="rt-setwhere">{r.where}</p>
              </div>
            </li>
          ))}
        </ol>

        {ladder.installed.length > 0 && (
          <div className="rt-poextra">
            <h4>Also on your PC · used only when you name it</h4>
            {!scanned ? (
              <p className="rt-powhen">Not read from your PC yet — open Jarvis on it once and this fills in.</p>
            ) : extra.length ? (
              <ul>
                {extra.map((m) => (
                  <li key={m.name}>
                    <b>{m.name}</b>
                    <span>{m.what}</span>
                    {m.bytes ? <em>{size(m.bytes)}</em> : null}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="rt-powhen">Nothing else installed for this job.</p>
            )}
          </div>
        )}

        {ladder.never && (
          <p className="rt-ponever">
            <Icon.Shield width={16} height={16} aria-hidden="true" />
            <span>
              <b>Never:</b> {ladder.never}
            </span>
          </p>
        )}
      </div>
    </section>
  );
}
