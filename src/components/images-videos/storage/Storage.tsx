"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { api } from "@/lib/images-videos/client";
import { ago, plural, size } from "@/lib/images-videos/format";
import type { DriveView } from "@/lib/images-videos/types";
import { useKitchen } from "../shell/Kitchen";
import { Blanks, Empty, Head, Oops, Rail, to, useLoad } from "../shell/parts";
import { Shell } from "../shell/Shell";
import { Rolling } from "./Rolling";
import { Night } from "./Night";
import { LineUp } from "./LineUp";
import { NotYet } from "./NotYet";
import { comeBack } from "./comeBack";
import "./storage.css";

export const CONNECT = "/api/images-videos/drive/connect?back=storage";
const pct = (d: DriveView) => (d.limitBytes ? Math.min(100, Math.round(((d.usedBytes ?? 0) / d.limitBytes) * 100)) : null);

export function Storage() {
  return <Shell cloth="sky"><Shelf /></Shell>;
}

function Shelf() {
  const { me, refreshMe, say, oops, sure } = useKitchen();
  const { data, error, reload, setData } = useLoad<DriveView[]>("drives");
  const router = useRouter(), back = useSearchParams().get("drive");
  const [busy, setBusy] = useState(false);
  const [trip, setTrip] = useState<{ title: string; text: string } | null>(null);
  const [act, setAct] = useState<number | null>(null); // the pretend pour, step 0 to 2
  const shelf = useRef<HTMLDivElement>(null);

  // Google sent them back here: say how it went, once, and clean the address.
  useEffect(() => {
    if (!back) return;
    if (back === "ok") { say("That Drive is on the shelf. New files can go in it now."); void refreshMe(); }
    else setTrip(comeBack(back));
    router.replace(to("storage"), { scroll: false });
  }, [back, say, refreshMe, router]);

  useEffect(() => {
    if (act === null || act >= 2) return;
    const t = window.setTimeout(() => setAct(act + 1), act === 0 ? 1900 : 2400);
    return () => window.clearTimeout(t);
  }, [act]);

  const drives = [...(data ?? [])].sort((a, b) => a.position - b.position);
  const line = drives.filter((d) => d.state !== "disconnected");
  const next = drives.find((d) => d.isNext) ?? null;
  const ready = me?.ready.drive ?? false;

  const add = async () => {
    if (!ready) return document.getElementById("not-yet")?.scrollIntoView({ behavior: "smooth", block: "center" });
    if (await sure({ title: "Add a Google Drive", text: "Google will ask which account to use, then ask you to say yes. Shoebox only sees the files it puts there, nothing else in that Drive.", yes: "Go to Google" })) window.location.assign(CONNECT);
  };
  const change = async (body: object, done: string, undo?: object) => {
    setBusy(true);
    try {
      setData(await api.patch<DriveView[]>("drives", body));
      say(done, undo && (async () => { setData(await api.patch<DriveView[]>("drives", undo)); }));
    } catch (e) { oops(e, () => void change(body, done, undo)); } finally { setBusy(false); }
  };
  const order = (list: string[], done: string) => change({ order: list }, done, { order: drives.map((d) => d.id) });
  const fillNext = (id: string) => {
    const list = drives.map((d) => d.id).filter((x) => x !== id);
    list.splice(next ? list.indexOf(next.id) : 0, 0, id);
    void order(list, "New files go there first.");
  };
  const leave = async (d: DriveView) => {
    const ok = await sure({
      title: `Take ${d.name} off the shelf?`,
      text: `${d.files ? `${plural(d.files, "file")} from here stay in that Google Drive, but Shoebox can't open or check them until you connect it again.` : "Nothing from here is in it."} Nothing in Google Drive is deleted.`,
      yes: "Disconnect it",
    });
    if (!ok) return;
    setBusy(true);
    try { setData(await api.del<DriveView[]>(`drives?id=${d.id}`)); say(`${d.name} is disconnected. Your files are still in it.`); void refreshMe(); }
    catch (e) { oops(e, () => void leave(d)); } finally { setBusy(false); }
  };
  const show = () => { setAct(0); shelf.current?.scrollIntoView({ behavior: "smooth", block: "center" }); };

  // The show borrows the real jars and only changes what is drawn.
  // The pour always runs left to right between neighbours, as it does for real.
  const n = next ? line.indexOf(next) : -1;
  const a = n > 0 ? line[n - 1] : line[Math.max(0, n)], b = n > 0 ? next! : line[Math.max(0, n) + 1];
  const aName = a?.name ?? "The first Drive", bName = b?.name ?? "the next Drive you add";
  const jars = line.map((d) => ({ d, key: d.id, name: d.name, level: pct(d), role: act === null ? "" : d.id === a?.id ? "a" : d.id === b?.id ? "b" : "" }));
  if (act !== null && !b) jars.push({ d: null as unknown as DriveView, key: "ghost", name: "Your next Drive", level: 0, role: "b" });
  const level = (j: (typeof jars)[number]) => act === null || !j.role ? j.level : j.role === "a" ? 100 : act === 0 ? j.level : Math.min(96, (j.level ?? 0) + 14);
  const status = (d: DriveView) => {
    if (d.state === "full") return "Full, moved on";
    if (d.state === "paused") return "Paused by you";
    if (d.state === "needs_signin") return "Signed itself out";
    if (d.isNext) return "Filling now";
    return next && d.position < next.position ? "Nearly full" : "Waiting its turn";
  };

  const counts = me?.counts;
  return (
    <>
      <Head title="When one fills up, it pours into the next" lead="This website only keeps small previews. Everything full-size lives in your own Drives." />
      <Rail page="storage" items={[
        { title: "Add a Drive", line: "Any Google account, any size", onClick: () => void add() },
        { title: "Show me how it switches", line: "A little show. It changes nothing", onClick: show },
        { title: "Free up my phone", line: counts?.safeOnPhone ? `${counts.safeOnPhone.toLocaleString()} are safe to delete` : "See what's safe to delete", href: to("phone") },
        counts?.extras ? { title: "Clean up", line: `${plural(counts.extras, "double or blurry one", "doubles and blurry ones")}`, href: to("cleanup") } : { title: "All clean", line: "No extras left", href: to("cleanup") },
      ]} />

      {trip && (
        <section className="show" role="alert"><p><b>{trip.title}</b>{trip.text}</p><div className="row"><a className="btn" href={CONNECT}>Try again</a><button className="btn line" onClick={() => setTrip(null)}>Not now</button></div></section>
      )}
      {act !== null && (
        <section className="show" aria-live="polite">
          <p><b>This is only a show. Nothing in your Drives is changing.</b>
            {act === 0 ? `Say ${aName} fills right up to the top.` : act === 1 ? `The lid comes off and the next file pours into ${bName}.` : `From then on, new files land in ${bName}. No file is ever split in two, and nothing already saved moves.`}</p>
          <div className="row">{act === 2 && <button className="btn" onClick={show}>Show me again</button>}<button className="btn line" onClick={() => setAct(null)}>{act === 2 ? "Put it back" : "Stop the show"}</button></div>
        </section>
      )}

      {me && !ready && <NotYet />}
      {error && !data ? <Oops error={error} retry={() => void reload()} /> : !data ? <Blanks n={3} /> : (
        <>
          {jars.length > 0 && (
            <div ref={shelf} className="shelf" data-standout data-component="port of @number-flow/react" tabIndex={0} role="group" aria-label="Your Drives, in the order they fill">
              {jars.map((j) => {
                const v = level(j);
                return (
                  <div key={j.key} className={`jar${j.d && !["ready", "full"].includes(j.d.state) && !j.role ? " off" : ""}${act === 1 && j.role === "a" ? " over" : ""}${act === 1 && j.role === "b" ? " under" : ""}`} style={{ "--v": `${Math.max(3, v ?? 12)}%` } as CSSProperties}>
                    <div className="lid" />
                    <div className="glass"><i /><b>{v === null ? (j.d?.usedBytes === null ? "?" : "No limit") : <Rolling value={v} after="%" />}</b></div>
                    <div className="tag">
                      <strong>{j.name}</strong>
                      {act !== null && j.role
                        ? <>{j.role === "a" ? (act === 0 ? "Filling to the top" : "Full, moving on") : act === 0 ? "Waiting" : "Filling now"}<br />just for show</>
                        : <>{j.d.usedBytes === null ? "Not measured yet" : j.d.limitBytes === null ? `${size(j.d.usedBytes)} used` : `${size(j.d.usedBytes)} of ${size(j.d.limitBytes)}`}<br />{status(j.d)}</>}
                      {j.d?.state === "needs_signin" && act === null && <a className="btn" href={CONNECT}>Reconnect</a>}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
          {!jars.length && ready && <Empty title="No jars on the shelf yet" action={<button className="btn" data-primary onClick={() => void add()}>Add a Drive</button>}>Connect a Google Drive and your full-size photos and videos get a home that&apos;s yours. Until then they wait on this device.</Empty>}
          {jars.length > 0 && !next && ready && <section className="show" role="alert"><p><b>Nothing has room right now.</b>New files wait on your device until there&apos;s space. Add a Drive, or carry on with one you paused.</p></section>}
          {jars.length > 0 && ready && (
            <div className="row">
              {line.filter((d) => d.state === "ready").length > 1 && next && <>
                <label htmlFor="nx">Fill this one next</label>
                <select id="nx" className="field next" value={next.id} disabled={busy} onChange={(e) => fillNext(e.target.value)}>
                  {line.filter((d) => d.state === "ready").map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                </select>
              </>}
              <button className="btn" data-primary onClick={() => void add()}>Add a Drive</button>
            </div>
          )}
          <Night away={line.filter((d) => d.state === "needs_signin")} />
          {drives.length > 0 && <LineUp drives={drives} busy={busy} change={change} order={order} leave={leave} />}
        </>
      )}
    </>
  );
}
