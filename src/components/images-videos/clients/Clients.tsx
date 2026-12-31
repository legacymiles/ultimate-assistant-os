"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api } from "@/lib/images-videos/client";
import { plural, size } from "@/lib/images-videos/format";
import type { RoomDetail, RoomView } from "@/lib/images-videos/types";
import { asFailure, useKitchen } from "../shell/Kitchen";
import { Blanks, Empty, Head, Oops, Pic, Rail, to, useLoad } from "../shell/parts";
import { Shell } from "../shell/Shell";
import { Sheet } from "../room/Sheet";
import "../room/film.css";
import "./clients.css";

export function Clients() {
  return <Shell cloth="red"><Tins /></Shell>;
}

/** What is going on in there, in one line. */
function news(r: RoomView): string {
  if (r.openNotes) return `Waiting on you: ${plural(r.openNotes, "note")}`;
  if (r.approved) return "Newest version approved";
  if (!r.clips) return "Empty. Add some video";
  if (!r.invited.length) return "Nobody invited yet";
  return r.versions ? `Waiting for ${r.name}` : "Footage is in, no version yet";
}

function Tins() {
  const { say, oops } = useKitchen();
  const router = useRouter();
  const { data, error, reload, setData } = useLoad<RoomView[]>("rooms");
  const [making, setMaking] = useState(false);
  const [name, setName] = useState("");
  const [wrong, setWrong] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (!making) { setName(""); setWrong(null); } }, [making]);

  const make = async () => {
    if (!name.trim()) return setWrong("Who is it for?");
    setBusy(true); setWrong(null);
    try {
      const room = await api.post<RoomDetail>("rooms", { name: name.trim() });
      say(`${room.name}'s room is ready.`);
      router.push(to("room", room.id));
    } catch (e) { setWrong(asFailure(e, "images-videos/rooms/make").message); setBusy(false); }
  };
  const bring = async (r: RoomView) => {
    try { await api.patch(`rooms/${r.id}`, { state: "open" }); setData((all) => all && all.map((x) => (x.id === r.id ? { ...x, state: "open" } : x))); say(`${r.name} is back on the shelf.`); }
    catch (e) { oops(e, () => void bring(r)); }
  };

  const open = data?.filter((r) => r.state === "open") ?? [], away = data?.filter((r) => r.state === "archived") ?? [];
  return (
    <>
      <Head title="Clients" lead="A private room for each one. They see their own footage and nobody else's." />
      <Rail page="clients" items={[
        ...(open[0] ? [{ title: "Open a room", line: `${open[0].name}: footage, versions and notes`, href: to("room", open[0].id) }] : []),
        { title: "Add videos", line: "Big ones, lots at once", href: open[0] ? `${to("upload")}?room=${open[0].id}` : to("upload") },
        { title: "New client", line: "Name, then send the link", onClick: () => setMaking(true) },
      ]} />
      {error && !data ? <Oops error={error} retry={() => void reload()} /> : !data ? <Blanks n={3} /> : (
        <>
          {open.length ? (
            <div className="shelf" data-standout data-component="port of @magicui/marquee">
              {open.map((r, i) => (
                <Link key={r.id} className={`tin${i ? " sm" : ""}`} href={to("room", r.id)}>
                  <div className="ro">
                    {r.cover ? <div className="reel"><Pic file={r.cover} alt="" /><Pic file={r.cover} alt="" /></div> : <span className="noprev">No film in here yet</span>}
                  </div>
                  <div className="lb"><h2>{r.name}</h2>{r.invited.length ? r.invited.join(", ") : "No client yet"}<br /><b>{news(r)}</b><br />{plural(r.clips, "clip")}, {size(r.bytes)}{r.versions ? `, ${plural(r.versions, "version")}` : ""}</div>
                </Link>
              ))}
            </div>
          ) : <Empty title={away.length ? "Every room is put away" : "No client rooms yet"}>{away.length ? "Bring one back from the list below, or make a new one." : "Make a room for a client and it stands here like a tin of film. You add the video, they get one private link."}</Empty>}
          <div className="row"><button className="btn" data-primary onClick={() => setMaking(true)}>Make a new client room</button></div>
          {away.length > 0 && (
            <section className="note away">
              <h2>Put away</h2>
              <p>Clients can still watch in here, but nothing new goes in.</p>
              <ul className="lines">{away.map((r) => (
                <li key={r.id}><div><Link href={to("room", r.id)}>{r.name}</Link><br />{plural(r.clips, "clip")}, {size(r.bytes)}</div><button className="btn line" onClick={() => void bring(r)}>Bring it back</button></li>
              ))}</ul>
            </section>
          )}
        </>
      )}
      <Sheet open={making} title="New client room" onClose={() => setMaking(false)}>
        <form noValidate onSubmit={(e) => { e.preventDefault(); void make(); }}>
          <p><label htmlFor="cn">Their name</label><input id="cn" className="field" placeholder="Nova" maxLength={80} autoFocus value={name} aria-invalid={!!wrong} aria-describedby={wrong ? "cn-no" : undefined} onChange={(e) => { setName(e.target.value); setWrong(null); }} />{wrong && <span id="cn-no" role="alert" className="wrong">{wrong}</span>}</p>
          <p>They sign in with Google the first time they open your link. Face recognition stays off until they say yes.</p>
          <div className="row"><button className="btn" disabled={busy}>{busy ? "Making it…" : "Make the room"}</button><button type="button" className="btn line" onClick={() => setMaking(false)}>Never mind</button></div>
        </form>
      </Sheet>
    </>
  );
}
