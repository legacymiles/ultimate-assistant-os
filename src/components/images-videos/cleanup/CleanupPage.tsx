"use client";

// Doubles, blurry ones, and the bin. The person decides every time, a double
// only leaves when its keeper is checked in Drive, and everything waits 30 days.

import Link from "next/link";
import { useRef, useState } from "react";
import { api } from "@/lib/images-videos/client";
import { plural, size } from "@/lib/images-videos/format";
import type { CleanupView, FileView, Receipt } from "@/lib/images-videos/types";
import { useKitchen } from "../shell/Kitchen";
import { Blanks, Head, Oops, Pic, Print, Rail, to, useLoad } from "../shell/parts";
import { Shell } from "../shell/Shell";
import { forgetAlbums } from "../album/order";
import "./cleanup.css";

/** The server takes this many in one go. */
const AT_ONCE = 400;
const SHOWN = 12;
const area = (f: FileView) => (f.width ?? 0) * (f.height ?? 0);
const pause = (ms: number) => new Promise((r) => setTimeout(r, window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : ms));

function Cleanup() {
  const { say, oops, sure, refreshMe } = useKitchen();
  const { data, error, reload, setData } = useLoad<CleanupView>("cleanup");
  const [at, setAt] = useState(0);
  const [leaving, setLeaving] = useState(false);
  const [busy, setBusy] = useState("");
  const [ticked, setTicked] = useState<string[]>([]);
  const [allBlurry, setAllBlurry] = useState(false);
  const [allBin, setAllBin] = useState(false);
  const first = useRef<HTMLButtonElement>(null);

  if (error && !data) return <><Head title="Clean up" lead="Doubles and blurry ones, you choose." /><Oops error={error} retry={() => void reload()} /></>;
  if (!data) return <><Head title="Clean up" lead="Laying the doubles side by side…" /><Blanks n={2} /></>;

  const act = async (what: "remove" | "keep" | "restore", ids: string[]) => {
    let now: CleanupView | null = null;
    for (let i = 0; i < ids.length; i += AT_ONCE) now = await api.post<CleanupView>("cleanup", { [what]: ids.slice(i, i + AT_ONCE) });
    if (now) setData(now);
    forgetAlbums(); void refreshMe();
  };
  const restore = (ids: string[]) => () => act("restore", ids);
  const run = async (name: string, work: () => Promise<void>) => {
    setBusy(name);
    try { await work(); } catch (e) { oops(e, () => void reload()); } finally { setBusy(""); setLeaving(false); }
  };

  const pairs = data.doubles.flatMap((d) => d.extras.map((extra) => ({ keep: d.keep, extra, canRemove: d.canRemove })));
  const pair = pairs[at % Math.max(1, pairs.length)];
  const ready = pairs.filter((p) => p.canRemove).map((p) => p.extra);
  const n = pairs.length + data.blurry.length;
  const picked = data.blurry.filter((f) => ticked.includes(f.id));

  const binOne = () => run("one", async () => {
    setLeaving(true);
    await Promise.all([pause(420), api.post<CleanupView>("cleanup", { remove: [pair.extra.id] }).then(async (v) => { await pause(420); setData(v); })]);
    forgetAlbums(); void refreshMe();
    say("In the bin for 30 days.", restore([pair.extra.id]));
  });
  const binAll = async () => {
    const ids = ready.map((f) => f.id);
    if (!(await sure({ title: `Bin ${plural(ids.length, "extra")}?`, text: "The best one of each stays. The rest wait in the bin for 30 days, then they're deleted for good.", yes: "Bin them" }))) return;
    await run("all", async () => { await act("remove", ids); say(`Done. ${size(ready.reduce((s, f) => s + f.bytes, 0))} on its way back.`, restore(ids)); });
  };
  const binBlurry = async () => {
    if (!picked.length) return say("Tick the ones that can go first.");
    const ids = picked.map((f) => f.id);
    await run("blurry", async () => { await act("remove", ids); setTicked([]); say(`${plural(ids.length, "photo")} in the bin for 30 days.`, restore(ids)); });
  };
  const check = () => run("check", async () => {
    const r = await api.post<Receipt>(`files/${pair.keep.id}/check`);
    await reload();
    say(r.state === "verified" ? "It's there and it matches. The extra can go now." : `Not yet. ${r.error ?? "Drive hasn't said yes."}`);
  });

  const binBytes = data.bin.reduce((s, f) => s + f.bytes, 0);
  const rail = [
    ...(pairs.length ? [{ title: "One at a time", line: "Pick between two", onClick: () => { setAt(0); first.current?.focus(); } }] : []),
    ...(ready.length > 1 ? [{ title: "Bin them all", line: "Keeps the best of each", onClick: () => void binAll() }] : []),
    { title: "Bring one back", line: data.bin.length ? `${plural(data.bin.length, "photo")} in the bin` : "The bin is empty", href: "#iv-bin" },
    { title: "See storage", line: "Check the jars", href: to("storage") },
    ...(!n ? [{ title: "Back to the table", line: "See what's waiting", href: to("table") }] : []),
  ];
  const smaller = pair && area(pair.extra) < area(pair.keep);

  return (
    <>
      {n
        ? <Head title={plural(n, "extra")} lead="Same moment, taken twice, or too blurry to love. You decide every time, and nothing is gone for 30 days." />
        : <Head title="All clean!" lead={data.bin.length ? `No doubles, nothing blurry. The bin is holding ${size(binBytes)} for 30 days in case you change your mind.` : "No doubles, nothing blurry, and an empty bin."} />}
      <Rail page="cleanup" items={rail} />

      {pair && (
        <>
          <div className="pair" data-standout="the keeper and the double, side by side" data-component="port of @kokonutui/contact-sheet">
            <Print file={pair.keep} style={{ "--a": "-1.5deg" } as React.CSSProperties}><b>Keep: {smaller ? "the bigger one" : "the best one"}</b></Print>
            <div className={`print${leaving ? " gone" : ""}`} key={pair.extra.id} style={{ "--a": "2deg" } as React.CSSProperties}>
              <Pic file={pair.extra} alt={`The extra copy of ${pair.keep.caption}`} /><b>{smaller ? "Same picture, smaller" : "Saved twice"}</b><span>{size(pair.extra.bytes)}, {pair.extra.caption}</span>
            </div>
          </div>
          {!pair.canRemove && (
            <section className="note why">
              <h3>This one can&apos;t go yet</h3>
              <p>{pair.keep.safe === "waiting" ? "You haven't kept the good copy yet, so it isn't in your Drive. Keep its pile first, then the double can go." : "The copy we're keeping hasn't been checked in your Drive, and we never bin a double on a maybe."}</p>
              <div className="row">
                {pair.keep.safe === "waiting" ? <Link className="btn" href={to("table")}>Go to the table</Link> : <button type="button" className="btn" disabled={!!busy} onClick={() => void check()}>{busy === "check" ? "Asking Drive…" : "Check now"}</button>}
              </div>
            </section>
          )}
          <div className="row">
            {pair.canRemove && <button type="button" ref={first} className="btn" data-primary disabled={!!busy} onClick={() => void binOne()}>{busy === "one" ? "Binning it…" : "Bin the extra"}</button>}
            <button type="button" ref={pair.canRemove ? undefined : first} className="btn line" disabled={!!busy} onClick={() => void run("keep", async () => { await act("keep", [pair.extra.id]); say("Kept both. We won't ask about it again."); })}>{busy === "keep" ? "Keeping…" : "Keep both"}</button>
            {pairs.length > 1 && <button type="button" className="btn line" disabled={!!busy} onClick={() => setAt((at + 1) % pairs.length)}>Next pair</button>}
            {ready.length > 1 && <button type="button" className="btn line" disabled={!!busy} onClick={() => void binAll()}>{busy === "all" ? "Binning them…" : `Bin all ${ready.length}`}</button>}
            {pairs.length > 1 && <span>{(at % pairs.length) + 1} of {pairs.length}</span>}
          </div>
        </>
      )}

      {data.blurry.length > 0 && (
        <section className="pile" aria-labelledby="iv-blurry" {...(!pair ? { "data-standout": "the blurry ones, nothing ticked", "data-component": "port of @kokonutui/contact-sheet" } : {})}>
          <h2 id="iv-blurry">{plural(data.blurry.length, "blurry one")}</h2>
          <p>Some blurry ones are the best ones, so we ticked nothing. Tick what can go.</p>
          <ul className="bl">
            {(allBlurry ? data.blurry : data.blurry.slice(0, SHOWN)).map((f, i) => (
              <li key={f.id}><Print file={f} i={i} /><label><input type="checkbox" checked={ticked.includes(f.id)} onChange={(e) => setTicked((t) => (e.target.checked ? [...t, f.id] : t.filter((x) => x !== f.id)))} />This can go</label></li>
            ))}
          </ul>
          <div className="row">
            <button type="button" className="btn" data-primary={pair?.canRemove ? undefined : true} disabled={!!busy} onClick={() => void binBlurry()}>{busy === "blurry" ? "Binning them…" : picked.length ? `Bin the ${picked.length} I ticked` : "Bin the ones I tick"}</button>
            <button type="button" className="btn line" disabled={!!busy} onClick={() => void run("keepblur", async () => { const ids = data.blurry.map((f) => f.id); await act("keep", ids); setTicked([]); say("Kept them all, blurry and beautiful."); })}>Keep them all</button>
            {!allBlurry && data.blurry.length > SHOWN && <button type="button" className="btn line" onClick={() => setAllBlurry(true)}>Show all {data.blurry.length}</button>}
          </div>
        </section>
      )}

      {!n && <div {...(data.bin.length ? {} : { "data-standout": "a clean table", "data-component": "port of @react-bits/Stack" })}><Link className="btn" data-primary href={to("table")}>Back to the table</Link></div>}

      <section className="note bin" id="iv-bin" aria-labelledby="iv-bin-h" {...(!n && data.bin.length ? { "data-standout": "the bin, everything still here", "data-component": "port of @react-bits/Stack" } : {})}>
        <h2 id="iv-bin-h">The bin</h2>
        <p>{data.bin.length ? `${plural(data.bin.length, "photo")}, ${size(binBytes)}. Each one waits 30 days from the day you binned it, then it's deleted for good.` : "Empty. Anything you bin waits here for 30 days first."}</p>
        {data.bin.length > 0 && (
          <ul className="bl">
            {(allBin ? data.bin : data.bin.slice(0, SHOWN)).map((f, i) => (
              <li key={f.id}><div className="print" style={{ "--a": `${i % 2 ? 1.5 : -1.5}deg` } as React.CSSProperties}><Pic file={f} /><span>{f.caption}</span></div>
                <button type="button" className="btn line" disabled={!!busy} aria-label={`Bring back ${f.caption}, ${f.name}`} onClick={() => void run(f.id, async () => { await act("restore", [f.id]); say("It's back where it was."); })}>{busy === f.id ? "Bringing it…" : "Bring it back"}</button></li>
            ))}
          </ul>
        )}
        {!allBin && data.bin.length > SHOWN && <button type="button" className="btn line" style={{ marginTop: 18 }} onClick={() => setAllBin(true)}>Show all {data.bin.length}</button>}
      </section>
    </>
  );
}

export function CleanupPage() { return <Shell cloth="lime"><Cleanup /></Shell>; }
