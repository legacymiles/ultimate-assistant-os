"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, type ApiFailure } from "@/lib/images-videos/client";
import { clock, plural } from "@/lib/images-videos/format";
import type { GuestRoom, VersionView } from "@/lib/images-videos/types";
import { Player, type PlayerHandle } from "../player/Player";
import { takeOriginal } from "../player/ticket";
import { versionName } from "../room/versionName";
import { Notes, pinned } from "../room/Notes";
import { Sheet } from "../room/Sheet";
import { useFresh } from "../room/useFresh";
import { asFailure, useKitchen } from "../shell/Kitchen";
import { Blanks, Head, Oops, Pic, Rail, Switch, to, useLoad, type RailItem } from "../shell/parts";
import { Shell } from "../shell/Shell";
import { SignIn } from "../shell/SignIn";
import { DropSpot } from "../upload/DropSpot";
import { sendIn, type Picked } from "../upload/intake";
import { PickFiles } from "../upload/PickFiles";
import { Reels } from "../upload/Reels";
import { isMoving, useUploads } from "../upload/useUploads";
import { AskAgain, BadLink, Door, SwitchAccount } from "./Door";
import "../room/film.css";
import "./guest.css";

export function Guest() {
  return <Shell cloth="red" open><Arrive /></Shell>;
}

/** Works out who is at the door before any room is asked for. */
function Arrive() {
  const { me, meError, refreshMe } = useKitchen();
  const q = useSearchParams(), router = useRouter();
  const invite = q.get("invite"), asked = q.get("id") ?? q.get("room");
  const here = invite ? `${to("guest")}?invite=${encodeURIComponent(invite)}` : to("guest", asked);
  const [bad, setBad] = useState<ApiFailure | null>(null);
  const tried = useRef("");
  const signedIn = !!me && me.role !== "signed_out";

  const claim = useCallback(async () => {
    setBad(null);
    try {
      const { roomId } = await api.post<{ roomId: string }>("guest/claim", { token: invite });
      await refreshMe();
      router.replace(to("guest", roomId));
    } catch (e) { setBad(asFailure(e, "images-videos/guest/claim")); }
  }, [invite, refreshMe, router]);
  useEffect(() => {
    if (!signedIn || !invite || tried.current === invite) return;
    tried.current = invite;
    void claim();
  }, [signedIn, invite, claim]);

  if (!me) return meError ? <Oops error={meError} retry={() => void refreshMe()} /> : <Blanks n={2} />;
  if (!signedIn) return <Door title={invite ? "Somebody made a room for you" : "Your video room"} action={<SignIn next={here} />}><p>{invite ? "There's video in here for you to watch, and only you can open it. Sign in with the Google account your link was made for." : "Sign in with the same Google account as last time and you're back in."}</p><p>We only use it to check it&apos;s you.</p></Door>;
  if (bad) return <BadLink error={bad} next={here} retry={() => void claim()} />;
  if (invite) return <section className="note door" role="status"><h2>Opening your room…</h2><p>Checking your link.</p></section>;
  const id = asked ?? me.rooms[0]?.id;
  if (!id) return me.role === "holder"
    ? <Door title="Which client?" action={<Link className="btn" data-primary href={to("clients")}>All clients</Link>}><p>Open a client&apos;s room and press See what they see.</p></Door>
    : <Door title="No room is open for you" action={<><SwitchAccount next={to("guest")} /><AskAgain /></>}><p>You&apos;re signed in{me.email ? ` as ${me.email}` : ""}, but no room was made for that account. Try the one your link was sent to.</p></Door>;
  return <Watching key={id} id={id} owner={me.role === "holder" && !me.rooms.some((r) => r.id === id)} />;
}

function Watching({ id, owner }: { id: string; owner: boolean }) {
  const { me, say, oops: tell, sure, refreshMe } = useKitchen();
  const router = useRouter();
  const [shut, setShut] = useState<ApiFailure | null>(null);
  const { data: room, error, reload, setData } = useLoad<GuestRoom>(`guest/${id}`);
  const [pick, setPick] = useState<string | null>(null), [clip, setClip] = useState<string | null>(null);
  const [at, setAt] = useState(0), [busy, setBusy] = useState("");
  const [asking, setAsking] = useState(false), [why, setWhy] = useState(""), [wrong, setWrong] = useState<string | null>(null);
  const [reading, setReading] = useState<string | null>(null);
  const player = useRef<PlayerHandle>(null);
  const onTime = useCallback((ms: number) => setAt(Math.floor(ms / 1000) * 1000), []);
  const uploads = useUploads()?.filter((i) => i.roomId === id) ?? [];
  const arrived = uploads.filter((i) => i.phase === "done").length;
  useFresh(reload, !!room);
  useEffect(() => { if (arrived) void reload(); }, [arrived, reload]);

  // Not every "no" is worth trying again: some need another account or a new link.
  const oops = (e: unknown, retry?: () => void) => {
    const f = asFailure(e, "images-videos/guest");
    if (f.button.action === "switch_account" || f.button.action === "ask_new_invite") setShut(f);
    else if (f.button.action === "dismiss") say(f.message);
    else tell(f, retry);
  };
  const own = async () => {
    setBusy("own");
    try { await api.patch("me", {}); await refreshMe(); router.push(to("welcome")); } catch (e) { setBusy(""); oops(e, () => void own()); }
  };

  if (shut) return <BadLink error={shut} next={to("guest", id)} retry={() => setShut(null)} />;
  // Taken off the list while watching: the page goes too, not only the next click.
  if (error && (!room || error.code === "not_found")) return <BadLink error={error} next={to("guest", id)} retry={() => void reload()} />;
  if (!room) return <Blanks n={2} />;

  const v = room.versions.find((x) => x.id === pick) ?? room.versions[0] ?? null;
  const raw = room.footage.find((f) => f.id === clip) ?? null, film = raw ?? v?.file ?? null;
  const ed = room.from === "Your editor" ? "your editor" : room.from;

  const send = async (body: object) => setData(await api.post<GuestRoom>(`guest/${id}`, body));
  const add = async (body: string, atMs: number, parentId: string | null) => { await send({ comment: { versionId: v!.id, atMs, body, parentId } }); say("Pinned. Your editor sees it."); };
  const decide = async (x: VersionView, decision: "approved" | "changes", note?: string) => {
    setBusy("decide");
    try { await send({ decision: { versionId: x.id, decision, note: note || null } }); setAsking(false); setWhy(""); say(decision === "approved" ? "Approved. Your editor knows." : "Okay, it's open again. Your editor knows."); }
    catch (e) { if (asking) setWrong(asFailure(e, "images-videos/guest/decide").message); else oops(e, () => void decide(x, decision, note)); } finally { setBusy(""); }
  };
  const save = async (mediaId: string, name: string) => {
    setBusy(mediaId); say("Getting the full-size file.");
    try { await takeOriginal(mediaId, name); } catch (e) { oops(e, () => void save(mediaId, name)); } finally { setBusy(""); }
  };
  const face = async (on: boolean) => {
    if (on && !(await sure({ title: "Turn on face recognition?", text: "It learns the faces in your own footage, in this room only, so clips can be found by person. Nobody turns it on but you. Switch it off any time and the face data is wiped.", yes: "Yes, turn it on" }))) return;
    setBusy("face");
    try { await send({ recognition: on }); say(on ? "On, just for your room." : "Off. The face data for this room is wiped."); } catch (e) { oops(e, () => void face(on)); } finally { setBusy(""); }
  };
  const take = async (picked: Picked[]) => {
    if (!picked.length) return say("There was nothing in that. Folders can't go in; pick the files inside.");
    try { const out = await sendIn(picked, id, (_, name) => setReading(name || null)); if (out.other.length) say(`${plural(out.other.length, "file")} left out. Only videos and pictures go in here.`); }
    catch (e) { setReading(null); oops(e, () => void take(picked)); }
  };
  const go = (where: string) => { const el = document.getElementById(where); el?.scrollIntoView({ behavior: "smooth", block: "center" }); el?.focus({ preventScroll: true }); };

  const rail: RailItem[] = [];
  if (v && room.canReview) rail.push({ title: "Pin a note", line: "Pause, then write", onClick: () => { setClip(null); setTimeout(() => go("nn")); } });
  if (film && room.allowDownload) rail.push({ title: "Get your files", line: "Full size, from Drive", onClick: () => void save(film.id, film.name) });
  if (room.allowUpload && room.canReview) rail.push({ title: "Send in footage", line: "Into your own room", onClick: () => go("send") });
  rail.push({ title: "Your privacy", line: `Face recognition is ${room.recognition ? "on" : "off"}`, onClick: () => go("faces") });

  return (
    <>
      {owner && <aside className="window"><span>This is what {room.name} sees. {me?.sample ? "In this sample you can press their buttons too." : "You're only looking, so their buttons won't answer for you."}</span><Link className="btn" href={to("room", id)}>Back to your side</Link></aside>}
      <Head title={v ? `Hey ${room.name}, your video's ready` : `Hey ${room.name}, almost ready`} lead={v ? `Watch it${room.canReview ? ", pin a note anywhere, or say yes" : ""}. Only you and ${ed} can see this page.` : `${ed[0].toUpperCase()}${ed.slice(1)} hasn't put a video up yet. It shows up right here when it's there.`} />
      {(me?.rooms.length ?? 0) > 1 && <nav className="many" aria-label="Your rooms">{me!.rooms.map((r) => <Link key={r.id} className={`btn${r.id === id ? "" : " line"}`} aria-current={r.id === id ? "page" : undefined} href={to("guest", r.id)}>{r.name}</Link>)}</nav>}
      <Rail page="guest" items={rail} />

      <div className="two">
        <div data-standout data-component="port of @magicui/animated-list">
          {film ? <Player key={film.id} handle={player} mediaId={film.id} poster={film.preview} durationMs={film.durationMs} name={raw ? raw.name : v!.cutName === "Main" ? "Your video" : v!.cutName} canDownload={room.allowDownload} onTime={onTime} pins={raw ? [] : pinned(v).map((c, i) => ({ id: c.id, atMs: c.atMs, label: `note ${i + 1}, ${c.body}` }))} />
            : <section className="note"><h2>Nothing to watch yet</h2><p>You don&apos;t have to do anything. This page looks again by itself.</p></section>}
          {raw && <div className="row" style={{ marginTop: 18 }}><span className="why" style={{ margin: 0 }}>You&apos;re watching {raw.name}.</span>{v && <button className="btn" onClick={() => setClip(null)}>Back to your video</button>}</div>}
          {!raw && room.versions.length > 1 && <div className="vs" role="group" aria-label="Versions">{[...room.versions].reverse().map((x) => <button key={x.id} type="button" aria-pressed={x.id === v!.id} onClick={() => { setPick(x.id); setAt(0); }}>{versionName(x, room.versions)}{x.state === "approved" ? ", approved" : x.id === room.versions[0].id ? ", newest" : ""}</button>)}</div>}
          {!raw && v?.note && <p className="why" style={{ marginTop: 18 }}>What changed: {v.note}</p>}
          {!raw && v && (v.state === "approved" ? (
            <><div className="stamp" role="status">Approved. That&apos;s a wrap!</div><div className="row">{room.canReview && <button className="btn line" disabled={busy === "decide"} onClick={() => { setWrong(null); setAsking(true); }}>Wait, I found something</button>}{room.allowDownload && <button className="btn" data-primary disabled={busy === film!.id} onClick={() => void save(film!.id, film!.name)}>Download</button>}</div></>
          ) : (
            <>
              {v.state === "changes" && <p className="why" role="status">You asked for changes on this one. {ed[0].toUpperCase()}{ed.slice(1)} knows.</p>}
              <div className="row" style={{ marginTop: 20 }}>
                {room.canReview && <><button className="btn" data-primary disabled={busy === "decide"} onClick={() => void decide(v, "approved")}>I love it, approve</button>{v.state !== "changes" && <button className="btn line" disabled={busy === "decide"} onClick={() => { setWrong(null); setAsking(true); }}>Ask for changes</button>}</>}
                {room.allowDownload && <button className="btn line" disabled={busy === film!.id} onClick={() => void save(film!.id, film!.name)}>Download</button>}
              </div>
            </>
          ))}
        </div>
        {!raw && <Notes title="Notes" version={v} at={at} jump={(ms) => player.current?.seek(ms)} add={add} them={ed} closed={room.canReview ? null : "Your link lets you watch, not write. Ask for one that lets you answer."} />}
      </div>

      {room.footage.length > 0 && <>
        <h2 style={{ marginTop: 44 }}>Your footage</h2>
        <div className="film" style={{ marginTop: 14 }} role="group" aria-label="Your footage">{room.footage.map((f) => (
          <div key={f.id}>
            <button type="button" className="watch" aria-pressed={f.id === clip} aria-label={`Watch ${f.name}`} onClick={() => { setClip(f.id); window.scrollTo({ top: 0, behavior: "smooth" }); }}><Pic file={f} alt="" /></button>
            {f.durationMs !== null && <b className="dur">▶ {clock(f.durationMs)}</b>}
            {room.allowDownload && <button type="button" className="btn grab" disabled={busy === f.id} aria-label={`Download ${f.name}`} onClick={() => void save(f.id, f.name)}>Download</button>}
          </div>
        ))}</div>
      </>}

      {room.allowUpload && room.canReview && (
        <section className="sendin" id="send" tabIndex={-1} aria-label="Send in footage">
          {uploads.some(isMoving) && <div className="keep" role="status"><span><b>Keep this page open</b> until these have gone up.</span></div>}
          {uploads.length > 0 && <div className="reels"><Reels guest items={uploads} films={room.footage} /></div>}
          <DropSpot onDrop={(p) => void take(p)}>
            <h2>{reading ? `Having a look at ${reading}` : "Send in footage"}</h2>
            <p>Pick clips from your phone or computer. They go into your own room, where only you and {ed} can see them. If it gets cut off, pick the same file and it carries on.</p>
            <PickFiles label="Pick clips" disabled={!!reading} onPick={(p) => void take(p)} />
          </DropSpot>
        </section>
      )}

      <section className="note" id="faces" tabIndex={-1} style={{ marginTop: 34, maxWidth: 760 }}>
        <h2>Your privacy</h2>
        <ul className="lines"><li><div><b>Recognise faces in my footage</b>{room.recognition ? "On, only in this room. Switch it off and what it learned is wiped." : "Off. Nothing measures anybody's face in here unless you say so."}</div><Switch on={room.recognition} label="Recognise faces in my footage" disabled={busy === "face"} onChange={(on) => void face(on)} /></li></ul>
        <p>Nothing else in the other person&apos;s Shoebox is visible to you, and nothing of yours is visible to their other clients.</p>
        {me?.role === "guest" && <p style={{ marginTop: 14 }}><button type="button" className="quiet" disabled={busy === "own"} onClick={() => void own()}>{busy === "own" ? "Opening it…" : "Get my own shoebox"}</button></p>}
      </section>

      <Sheet open={asking} title="What should change?" onClose={() => setAsking(false)}>
        <form noValidate onSubmit={(e) => { e.preventDefault(); void decide(v!, "changes", why.trim()); }}>
          <p><label htmlFor="wy">Say it in your own words, or leave it empty if your notes say it all</label><textarea id="wy" className="field" rows={3} maxLength={2000} autoFocus value={why} onChange={(e) => setWhy(e.target.value)} />{wrong && <span className="wrong" role="alert">{wrong}</span>}</p>
          <div className="row"><button className="btn" disabled={busy === "decide"}>{busy === "decide" ? "Sending…" : "Ask for changes"}</button><button type="button" className="btn line" onClick={() => setAsking(false)}>Never mind</button></div>
        </form>
      </Sheet>
    </>
  );
}
