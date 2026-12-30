"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCallback, useRef, useState } from "react";
import { api } from "@/lib/images-videos/client";
import { clock, plural, size } from "@/lib/images-videos/format";
import type { CommentView, RoomDetail, VersionView } from "@/lib/images-videos/types";
import { Player, type PlayerHandle } from "../player/Player";
import { useKitchen } from "../shell/Kitchen";
import { Blanks, Empty, Head, Oops, Pic, Rail, Switch, to, useLoad } from "../shell/parts";
import { Shell } from "../shell/Shell";
import { InviteSheet } from "./InviteSheet";
import { Notes, pinned } from "./Notes";
import { versionName } from "./versionName";
import { useFresh } from "./useFresh";
import { VersionSheet } from "./VersionSheet";
import "./film.css";

export function Room() {
  const id = useSearchParams().get("id");
  return <Shell cloth="red">{id ? <Screening key={id} id={id} /> : <Empty title="Which room?" action={<Link className="btn" data-primary href={to("clients")}>All clients</Link>}>That link doesn&apos;t say whose room it is. Pick one from the shelf.</Empty>}</Shell>;
}

const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short" });

function Screening({ id }: { id: string }) {
  const { say, oops, sure } = useKitchen();
  const { data: room, error, reload, setData } = useLoad<RoomDetail>(`rooms/${id}`);
  const [pick, setPick] = useState<string | null>(null);
  const [sheet, setSheet] = useState<"invite" | "version" | null>(null);
  const [naming, setNaming] = useState<string | null>(null);
  const [at, setAt] = useState(0);
  const [busy, setBusy] = useState(false);
  const player = useRef<PlayerHandle>(null);
  const onTime = useCallback((ms: number) => setAt(Math.floor(ms / 1000) * 1000), []);
  useFresh(reload, !!room);

  if (error && (!room || error.code === "not_found")) return <><Head title="Client room" lead="" back={{ href: to("clients"), label: "All clients" }} /><Oops error={error} retry={() => void reload()} /></>;
  if (!room) return <Blanks n={3} />;

  const all = room.versionList, v = all.find((x) => x.id === pick) ?? all[0] ?? null, name = room.name;
  const upload = `${to("upload")}?room=${id}`, closed = room.state === "archived";
  const swap = (next: VersionView) => setData((r) => {
    if (!r) return r;
    const versionList = r.versionList.map((x) => (x.id === next.id ? next : x));
    return { ...r, versionList, openNotes: versionList.reduce((n, x) => n + pinned(x).filter((c) => !c.done).length, 0) };
  });
  const change = async (body: object, done: string, undo?: object) => {
    setBusy(true);
    try { setData(await api.patch<RoomDetail>(`rooms/${id}`, body)); say(done, undo && (async () => { setData(await api.patch<RoomDetail>(`rooms/${id}`, undo)); })); return true; }
    catch (e) { oops(e, () => void change(body, done, undo)); return false; } finally { setBusy(false); }
  };
  const show = async (x: VersionView, state: "shared" | "draft") => {
    setBusy(true);
    try { setData(await api.patch<RoomDetail>(`rooms/${id}/versions`, { id: x.id, state })); say(state === "shared" ? `${name} can watch version ${x.number} now.` : `Version ${x.number} is hidden from ${name} again.`); }
    catch (e) { oops(e, () => void show(x, state)); } finally { setBusy(false); }
  };
  const add = async (body: string, atMs: number, parentId: string | null) => {
    swap(await api.post<VersionView>(`rooms/${id}/comments`, { versionId: v!.id, atMs, body, ...(parentId ? { parentId } : {}) }));
    say(v!.state === "draft" ? `Pinned. ${name} sees it once you show them this version.` : `Pinned. ${name} sees it too.`);
  };
  const done = async (c: CommentView, d: boolean) => {
    try { swap(await api.patch<VersionView>(`rooms/${id}/comments`, { id: c.id, done: d })); say(d ? `Marked as fixed. ${name} sees it too.` : "Open again."); } catch (e) { oops(e, () => void done(c, d)); }
  };
  const out = async (m: { id: string; email: string }) => {
    if (await sure({ title: `Take ${m.email} out?`, text: "They can't open this room any more, starting now. Their notes stay. If they agreed to face recognition, what it learned from this room is wiped.", yes: "Take them out" })) await change({ removeMember: m.id }, `${m.email} is out.`);
  };
  const off = async (i: { id: string; email: string }) => {
    if (await sure({ title: "Switch this link off?", text: `The link you made for ${i.email} stops working. You can always make them a new one.`, yes: "Switch it off" })) await change({ revokeInvite: i.id }, "That link doesn't open anything now.");
  };

  const wait = v ? pinned(v).filter((c) => !c.done).length : 0, label = v ? versionName(v, all) : "";
  const lead = closed ? "This room is put away. They can still watch, but nothing new goes in."
    : !v ? (room.clips ? `${plural(room.clips, "clip")} in here, and no version for ${name} to watch yet.` : `Nothing in here yet. Add ${name}'s footage first.`)
    : v.state === "approved" ? `${name} approved ${label.toLowerCase()}. Nothing left to do but post it.`
    : v.state === "draft" ? `${label} is ready for you to look at. ${name} can't see it yet.`
    : `${v.cutName !== "Main" ? `${v.cutName}. ` : ""}${wait ? `${plural(wait, "note")} to look at on ${label.toLowerCase()}.` : v.state === "changes" ? `${name} asked for changes on ${label.toLowerCase()}.` : room.members.length ? `Waiting for ${name}.` : "Nobody has opened it yet."}`;
  const tag = { draft: "only you see it", shared: "", approved: "approved", changes: "changes wanted" } as const;

  return (
    <>
      <Head title={name} lead={lead} back={{ href: to("clients"), label: "All clients" }} />
      <Rail page="room" items={[
        { title: "Add videos", line: "Raw clips or a new version", href: upload },
        { title: `See what ${name} sees`, line: "Exactly what they get", href: to("guest", id) },
        { title: "Send the link", line: "Private, and you can switch it off", onClick: () => setSheet("invite") },
      ]} />
      <div className="two">
        <div data-standout data-component="port of @magicui/animated-list">
          {v ? (
            <>
              <Player key={v.file.id} handle={player} mediaId={v.file.id} poster={v.file.preview} durationMs={v.file.durationMs} name={v.file.name} onTime={onTime} pins={pinned(v).map((c, i) => ({ id: c.id, atMs: c.atMs, label: `note ${i + 1}, ${c.body}` }))} />
              <div className="vs" role="group" aria-label="Versions">
                {[...all].reverse().map((x) => <button key={x.id} type="button" aria-pressed={x.id === v.id} onClick={() => { setPick(x.id); setAt(0); }}>{versionName(x, all)}{tag[x.state] ? `, ${tag[x.state]}` : x.id === all[0].id ? ", newest" : ""}</button>)}
              </div>
              {v.note && <p className="why">What changed: {v.note}</p>}
              <div className="row">
                {v.state === "draft" && <button className="btn" disabled={busy} onClick={() => void show(v, "shared")}>Show {name} this version</button>}
                {v.state === "shared" && <button className="btn line" disabled={busy} onClick={() => void show(v, "draft")}>Hide it from {name}</button>}
                {!closed && <button className="btn line" onClick={() => setSheet("version")}>Add a version</button>}
              </div>
            </>
          ) : (
            <section className="note"><h2>No film on the screen yet</h2><p>{room.clips ? `Pick one of the clips below and make it version 1. ${name} only sees it when you say so.` : `Add ${name}'s clips and the finished cut. Then make the cut version 1.`}</p>{room.clips > 0 && !closed && <div className="row" style={{ marginTop: 16 }}><button className="btn" onClick={() => setSheet("version")}>Add a version</button></div>}</section>
          )}
        </div>
        <Notes title="Notes on the film" version={v} at={at} jump={(ms) => player.current?.seek(ms)} add={add} done={done} them={name} closed={closed ? "This room is put away, so nothing new can be written." : null} />
      </div>

      {room.footage.length > 0 && <div className="film" role="group" aria-label="Every clip in this room">{room.footage.map((f) => <Link key={f.id} href={to("photo", f.id)} aria-label={`Open ${f.name}`}><Pic file={f} alt="" />{f.durationMs !== null && <b className="dur">▶ {clock(f.durationMs)}</b>}</Link>)}</div>}
      <p className="under">{room.clips ? `${plural(room.clips, "clip")}, ${size(room.bytes)}, in ${room.folderPath.replaceAll("/", " / ")}` : `Clips you add go in ${room.folderPath.replaceAll("/", " / ")}`}</p>
      <div className="row">
        <Link className="btn" data-primary href={upload}>Add videos</Link>
        <button className="btn line" onClick={() => say(room.recognition ? `${name} said yes. They can switch it off any time from their own page.` : `Only ${name} can turn this on, from their own page. Until then no face in this room is measured.`)}>Face recognition: {room.recognition ? `on, ${name} agreed` : `off until ${name} agrees`}</button>
      </div>

      <div className="low">
        <section className="note">
          <h2>Who can get in</h2>
          <ul className="lines">
            {room.members.map((m) => <li key={m.id}><div style={{ overflowWrap: "anywhere" }}><b>{m.email}</b>In since {day(m.since)}. {m.role === "viewer" ? "Can watch." : "Can write notes and approve."}</div><button className="btn line" disabled={busy} aria-label={`Take ${m.email} out`} onClick={() => void out(m)}>Take out</button></li>)}
            {room.invites.map((i) => <li key={i.id}><div style={{ overflowWrap: "anywhere" }}><b>{i.email}</b>Link not opened yet. Works until {day(i.expiresAt)}.</div><button className="btn line" disabled={busy} aria-label={`Switch off the link for ${i.email}`} onClick={() => void off(i)}>Switch off</button></li>)}
            {!room.members.length && !room.invites.length && <li><div>Just you so far.</div></li>}
          </ul>
          {!closed && <div className="row" style={{ marginTop: 16 }}><button className="btn" onClick={() => setSheet("invite")}>Make a private link</button></div>}
        </section>
        <section className="note">
          <h2>House rules</h2>
          <ul className="lines">
            <li><div><b>They can send footage in</b>It lands in this room and your Drive</div><Switch on={room.allowUpload} label="They can send footage in" disabled={busy} onChange={(on) => void change({ allowUpload: on }, on ? `${name} can add clips.` : `${name} can't add clips now.`)} /></li>
            <li><div><b>They can download full size</b>The original files, not a small copy</div><Switch on={room.allowDownload} label="They can download full size" disabled={busy} onChange={(on) => void change({ allowDownload: on }, on ? `${name} can download.` : `${name} can only watch now.`)} /></li>
          </ul>
          {naming !== null ? (
            <form noValidate style={{ marginTop: 16 }} onSubmit={async (e) => { e.preventDefault(); const n = naming.trim(); if (n && (n === name || (await change({ name: n }, `It's ${n}'s room now.`, { name })))) setNaming(null); }}>
              <label htmlFor="rn">Room name</label><input id="rn" className="field" autoFocus maxLength={80} value={naming} onChange={(e) => setNaming(e.target.value)} />
              <div className="row" style={{ marginTop: 12 }}><button className="btn" disabled={busy || !naming.trim()}>Save</button><button type="button" className="btn line" onClick={() => setNaming(null)}>Never mind</button></div>
            </form>
          ) : (
            <div className="row" style={{ marginTop: 16 }}>
              <button className="btn line" onClick={() => setNaming(name)}>Rename the room</button>
              <button className="btn line" disabled={busy} onClick={() => void change({ state: closed ? "open" : "archived" }, closed ? `${name} is back on the shelf.` : `${name} is put away. Nothing was deleted.`, { state: room.state })}>{closed ? "Bring it back" : "Put the room away"}</button>
            </div>
          )}
        </section>
      </div>
      <InviteSheet open={sheet === "invite"} roomId={id} name={name} onClose={() => setSheet(null)} made={() => void reload()} />
      <VersionSheet open={sheet === "version"} room={room} uploadHref={upload} onClose={() => setSheet(null)} done={(r) => { setData(r); setPick(null); setAt(0); }} />
    </>
  );
}
