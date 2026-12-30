"use client";

import { useState } from "react";
import { ago, plural } from "@/lib/images-videos/format";
import type { DriveView } from "@/lib/images-videos/types";

const CONNECT = "/api/images-videos/drive/connect?back=storage";

/** Every Drive in filling order, with everything you can do to it in plain sight. */
export function LineUp({ drives, busy, change, order, leave }: {
  drives: DriveView[]; busy: boolean;
  change: (body: object, done: string, undo?: object) => Promise<void>;
  order: (ids: string[], done: string) => Promise<void>;
  leave: (d: DriveView) => Promise<void>;
}) {
  const [naming, setNaming] = useState<{ id: string; name: string } | null>(null);
  const ids = drives.map((d) => d.id);
  const move = (i: number, by: -1 | 1) => { const l = [...ids]; [l[i], l[i + by]] = [l[i + by], l[i]]; void order(l, `${drives[i].name} moved ${by < 0 ? "up" : "down"} the line.`); };
  return (
    <section className="note plan" id="line">
      <h2>Your Drives, in the order they fill</h2>
      <ul className="lines">
        {drives.map((d, i) => (
          <li key={d.id}>
            {naming?.id === d.id ? (
              <form onSubmit={(e) => { e.preventDefault(); const label = naming.name.trim(); if (!label) return; void change({ id: d.id, label }, `Now it's called ${label}.`, { id: d.id, label: d.name }); setNaming(null); }}>
                <input className="field" aria-label={`New name for ${d.name}`} autoFocus value={naming.name} maxLength={60} onChange={(e) => setNaming({ id: d.id, name: e.target.value })} />
                <button className="btn" disabled={!naming.name.trim()}>Save</button>
              </form>
            ) : (
              <div><b>{i + 1}. {d.name}</b>{d.email}. {plural(d.files, "file")} from here. {d.state === "disconnected" ? "Disconnected, but the files are still in it." : d.error ?? `Measured ${ago(d.measuredAt)}.`}</div>
            )}
            <div className="row">
              {(d.state === "disconnected" || d.state === "needs_signin") && <a className="btn" href={CONNECT}>Reconnect</a>}
              {naming?.id === d.id ? <button className="btn line" onClick={() => setNaming(null)}>Never mind</button> : <button className="btn line" disabled={busy} aria-label={`Rename ${d.name}`} onClick={() => setNaming({ id: d.id, name: d.name })}>Rename</button>}
              {i > 0 && <button className="btn line" disabled={busy} aria-label={`Fill ${d.name} earlier`} onClick={() => move(i, -1)}>Fill earlier</button>}
              {i < drives.length - 1 && <button className="btn line" disabled={busy} aria-label={`Fill ${d.name} later`} onClick={() => move(i, 1)}>Fill later</button>}
              {(d.state === "ready" || d.state === "full") && <button className="btn line" disabled={busy} aria-label={`Pause ${d.name}`} onClick={() => void change({ id: d.id, paused: true }, `${d.name} is paused. New files skip it.`, { id: d.id, paused: false })}>Pause</button>}
              {d.state === "paused" && <button className="btn" disabled={busy} aria-label={`Use ${d.name} again`} onClick={() => void change({ id: d.id, paused: false }, `${d.name} is back in the line.`, { id: d.id, paused: true })}>Use it again</button>}
              {d.state !== "disconnected" && <button className="btn line" disabled={busy} aria-label={`Disconnect ${d.name}`} onClick={() => void leave(d)}>Disconnect</button>}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
