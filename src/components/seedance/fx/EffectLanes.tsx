"use client";

// What sits where: the shots, the B-roll laid over them, the effects and the
// joins, on one time axis. Drawn from the plan before the video is made and
// from the finished edit after. Press anything to go there.

import type { Edl } from "@/lib/seedance/direction/edl";
import { techniqueById } from "@/lib/seedance/vfx/techniques";
import type { CutawayPlan } from "@/lib/seedance/vfx/cutaways";
import "./fx.css";

interface Bar { at: number; dur: number; name: string; tip: string }

export function EffectLanes({ edl, broll, clean, onSeek }: { edl: Edl; broll: CutawayPlan | null; clean?: number; onSeek?: (sec: number) => void }) {
  const total = Math.max(edl.durationSec, ...edl.events.map((e) => e.atSec + e.durSec));
  const main = edl.events.filter((e) => !e.layer);
  const cuts = new Set(broll?.cutaways.map((c) => c.event));
  const name = (id: string) => techniqueById(id)?.name ?? id;
  const used = new Set<string>();
  const effects: Bar[] = main.flatMap((e) => {
    const by = new Map<string, Bar>();
    for (const u of e.vfx ?? []) {
      const b = by.get(u.technique);
      const at = e.atSec + u.fromSec;
      const dur = Math.max(0.2, u.toSec - u.fromSec);
      if (!b) by.set(u.technique, { at, dur, name: name(u.technique), tip: techniqueById(u.technique)?.what ?? "" });
      used.add(u.technique);
    }
    return [...by.values()];
  });
  // Two effects on one shot get a row each, so neither hides the other.
  const rows: Bar[][] = [];
  for (const b of effects.sort((x, y) => x.at - y.at)) (rows.find((r) => r[r.length - 1].at + r[r.length - 1].dur <= b.at + 0.01) ?? rows[rows.push([]) - 1]).push(b);
  const lanes: { id: string; label: string; bars: Bar[] }[] = [
    { id: "shot", label: "Your shots", bars: main.filter((_, i) => !cuts.has(i)).map((e) => ({ at: e.atSec, dur: e.durSec, name: "", tip: e.reason })) },
    ...(broll?.cutaways.length ? [{ id: "broll", label: "Added B-roll", bars: broll.cutaways.map((c) => ({ at: c.atSec, dur: c.durSec, name: "Cutaway", tip: c.why })) }] : []),
    ...rows.map((bars, i) => ({ id: "fx", label: i ? "" : "Effects", bars })),
    { id: "join", label: "Joins", bars: main.filter((e) => e.vfxIn).map((e) => ({ at: e.atSec, dur: e.transitionIn?.durSec ?? 0.5, name: name(e.vfxIn!.technique), tip: techniqueById(e.vfxIn!.technique)?.what ?? "" })) },
  ].filter((l) => l.bars.length);
  // Short hits are too narrow for a name: every effect has a number, and the key under the lanes says which is which.
  const named = lanes.filter((l) => l.id === "fx" || l.id === "join");
  const key = [...new Set(named.flatMap((l) => l.bars.map((b) => b.name)))].map((n) => {
    const lane = named.find((l) => l.bars.some((b) => b.name === n))!;
    return { n, id: lane.id, first: lane.bars.find((b) => b.name === n)! };
  });
  const no = new Map(key.map((k, i) => [k.n, i + 1]));
  return (
    <div className="fxl">
      <div className="fxl-scroll">
        {lanes.map((l, i) => (
          <div key={i} className="fxl-lane">
            <span>{l.label}</span>
            <div>
              {l.bars.map((b, k) => (
                <button key={k} type="button" className={`is-${l.id}${b.dur / total > 0.16 ? "" : " is-num"}`} style={{ left: `${(b.at / total) * 100}%`, width: `${(b.dur / total) * 100}%` }} title={`${b.name ? `${b.name}. ` : ""}${b.tip}`} aria-label={`${b.name || "Shot"} at ${Math.floor(b.at / 60)}:${String(Math.floor(b.at % 60)).padStart(2, "0")}`} onClick={() => onSeek?.(b.at)}>{b.dur / total > 0.16 ? b.name : no.get(b.name) ?? ""}</button>
              ))}
            </div>
          </div>
        ))}
      </div>
      {key.length > 0 && (
        <ol className="fxl-key">
          {key.map((k, i) => (
            <li key={k.n}><button type="button" className={k.id === "join" ? "join" : ""} title={k.first.tip} onClick={() => onSeek?.(k.first.at)}><b>{i + 1}</b>{k.n}</button></li>
          ))}
        </ol>
      )}
      <p>{used.size ? `${used.size} different effect${used.size === 1 ? "" : "s"} in this cut. Press a name to jump to it.` : "No composited effects in this cut."}{clean ? ` ${clean} shots are left clean on purpose.` : ""}</p>
    </div>
  );
}
