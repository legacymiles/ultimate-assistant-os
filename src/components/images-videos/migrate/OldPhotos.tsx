"use client";

// "Bring over my old photos". Shows only when this browser has some.

import { useEffect, useRef, useState } from "react";
import { bringOver, oldPhotos, type MoveReport } from "@/lib/images-videos/migrate/run";
import type { LegacyPlan } from "@/lib/images-videos/migrate/plan";
import { plural } from "@/lib/images-videos/format";
import { useKitchen } from "../shell/Kitchen";

export function OldPhotos() {
  const { oops, refreshMe } = useKitchen();
  const [plan, setPlan] = useState<LegacyPlan | null>(null);
  const [r, setR] = useState<MoveReport | null>(null);
  const [busy, setBusy] = useState(false);
  const stop = useRef(false);
  useEffect(() => { setPlan(oldPhotos()); return () => { stop.current = true; }; }, []);
  if (!plan?.items.length) return null;

  const go = async () => {
    stop.current = false;
    setBusy(true);
    try { setR(await bringOver(plan, setR, () => stop.current)); await refreshMe(); } catch (e) { oops(e, () => void go()); } finally { setBusy(false); }
  };
  const all = r && r.done === r.found;
  return (
    <section className="note" aria-live="polite">
      <h2>{all ? "Your old photos are here" : "Bring over your old photos"}</h2>
      {!r && <p>There {plan.items.length === 1 ? "is" : "are"} {plural(plan.items.length, "picture and video", "pictures and videos")} in the old Photos tab. This copies them here with their albums and words. The old ones stay right where they are.</p>}
      {r && <p><b>{r.done.toLocaleString()} of {r.found.toLocaleString()}</b> copied. {r.inDrive.toLocaleString()} already in Drive, {r.uploading.toLocaleString()} going up from this device.</p>}
      {r && r.notFound.length > 0 && (
        <details>
          <summary>{plural(r.notFound.length, "original isn't", "originals aren't")} on this device. Open Shoebox on the phone or computer you added them from.</summary>
          <ul className="lines">{r.notFound.slice(0, 200).map((n, i) => <li key={`${n}${i}`}>{n}</li>)}</ul>
          {r.notFound.length > 200 && <p>and {(r.notFound.length - 200).toLocaleString()} more</p>}
        </details>
      )}
      {plan.elsewhere > 0 && <p>{plural(plan.elsewhere, "other picture")} filed outside Photos will stay in {plan.elsewhere === 1 ? "its folder" : "their folders"}.</p>}
      <div className="row" style={{ marginTop: 16 }}>
        {busy ? <button className="btn line" onClick={() => { stop.current = true; }}>Stop for now</button>
          : <button className="btn" onClick={() => void go()}>{all ? "Check again" : r ? "Carry on" : "Bring them over"}</button>}
      </div>
    </section>
  );
}
