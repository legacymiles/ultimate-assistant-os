"use client";

import { useState } from "react";
import { api } from "@/lib/images-videos/client";
import { ago, plural } from "@/lib/images-videos/format";
import type { CaretakerView, DriveView, Me } from "@/lib/images-videos/types";
import { useKitchen } from "../shell/Kitchen";
import { Oops, Switch, useLoad } from "../shell/parts";

/** What the night check did, and whether it is on. `away` = Drives that signed themselves out. */
export function Night({ away }: { away: DriveView[] }) {
  const { say, oops, refreshMe } = useKitchen();
  const { data, error, loading, reload, setData } = useLoad<CaretakerView>("caretaker");
  const [busy, setBusy] = useState(false);

  const run = async () => {
    setBusy(true);
    try {
      const v = await api.post<CaretakerView>("caretaker");
      setData(v);
      say(!v.last ? "It has started looking." : v.last.state === "running" ? "Still going round. Come back in a bit." : `Checked ${plural(v.last.checked, "file")}. ${v.last.problems ? `${plural(v.last.problems, "thing needs", "things need")} you.` : "All where they should be."}`);
    } catch (e) { oops(e, () => void run()); } finally { setBusy(false); }
  };
  const flip = async (on: boolean) => {
    setBusy(true);
    try { await api.patch<Me>("me", { caretakerOn: on }); await reload(); void refreshMe(); say(on ? "It will look in every night." : "Off. Nobody checks your files at night until you switch it back on."); }
    catch (e) { oops(e, () => void flip(on)); } finally { setBusy(false); }
  };

  if (error && !data) return <Oops error={error} retry={() => void reload()} />;
  if (!data) return <div className="two" role="status" aria-busy={loading}><section className="note fr"><h2>What I did last night</h2><p>Reading my notes…</p></section></div>;
  const { last } = data;
  return (
    <div className="two">
      <section className="note fr">
        <h2>{last ? (Date.now() - Date.parse(last.at) < 26 * 3600_000 ? "What I did last night" : "What I did last time") : "I haven't been round yet"}</h2>
        {data.missed && data.on && <p role="alert"><b>I missed a round.</b> Nothing has been checked for more than a day. Press Run it now and I&apos;ll catch up.</p>}
        <ul className="lines">
          {last && <li><div><b>{last.state === "running" ? "On my way round now" : `Checked ${plural(last.checked, "file")} ${ago(last.at)}`}</b>{last.summary || `${last.repaired} fixed, ${last.problems} for you to look at.`}</div></li>}
          {away.map((d) => <li key={d.id} className="bad"><div><b>{d.name} signed itself out</b>Google does that sometimes. Nothing is lost.</div><a className="btn line" href="/api/images-videos/drive/connect?back=storage">Reconnect</a></li>)}
          {data.log.map((l) => <li key={l.id} className={l.result === "problem" ? "bad" : ""}><div><b>{l.result === "fixed" ? "Fixed" : l.result === "problem" ? "This one needs you" : "All good"}</b>{l.text}</div></li>)}
          {!last && !data.log.length && <li><div>Once your files are in a Drive I open each one, compare it with the original, and write down here what I find.</div></li>}
        </ul>
      </section>
      <section className="note">
        <h2>The night check</h2>
        <ul className="lines"><li><div><b>Look in every night</b>{data.on ? "On" : "Off"}</div><Switch on={data.on} label="Look in every night" disabled={busy} onChange={(v) => void flip(v)} /></li></ul>
        <p style={{ margin: "16px 0" }}>It runs with your laptop closed. You only hear about it when something needs you. Files from a computer just need their page open until they&apos;ve finished uploading.</p>
        <button className="btn" disabled={busy} onClick={() => void run()}>{busy ? "One moment…" : "Run it now"}</button>
      </section>
    </div>
  );
}
