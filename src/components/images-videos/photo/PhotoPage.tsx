"use client";

// One photo or video: the print you turn over, the words on it, its notes, and
// the receipt that says exactly where the original is.

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "@/lib/images-videos/client";
import type { FileDetail, NoteView, WordView } from "@/lib/images-videos/types";
import { asFailure, useKitchen } from "../shell/Kitchen";
import { Blanks, Empty, Oops, Rail, to, useLoad } from "../shell/parts";
import { Shell } from "../shell/Shell";
import { forgetAlbums, neighbours, type Neighbours } from "../album/order";
import { day } from "../album/words";
import { Player, type PlayerHandle } from "../player/Player";
import { takeOriginal, ticketFor, whyNot } from "../player/ticket";
import { Flip } from "./Flip";
import { Inside } from "./Inside";
import { NoteForm, NoteList } from "./Notes";
import { ReceiptCard } from "./ReceiptCard";
import { Words } from "./Words";
import "./photo.css";

function DateAndPlace({ file, onSaved }: { file: FileDetail; onSaved: (d: FileDetail) => void }) {
  const { say } = useKitchen();
  const [open, setOpen] = useState(false);
  const [date, setDate] = useState("");
  const [place, setPlace] = useState("");
  const [wrong, setWrong] = useState("");
  const [busy, setBusy] = useState(false);
  const show = () => { setDate(file.takenAt?.slice(0, 10) ?? ""); setPlace(file.place ?? ""); setWrong(""); setOpen(true); };
  const save = async () => {
    if (date && date > new Date().toISOString().slice(0, 10)) return setWrong("That day hasn't happened yet.");
    const patch: { takenAt?: string | null; place?: string | null } = {};
    // Same day keeps the hour the camera wrote down.
    if (date !== (file.takenAt?.slice(0, 10) ?? "")) patch.takenAt = date ? `${date}T${file.takenAt?.slice(11) ?? "12:00:00.000Z"}` : null;
    if (place.trim() !== (file.place ?? "")) patch.place = place.trim() || null;
    if (!Object.keys(patch).length) return setOpen(false);
    setBusy(true); setWrong("");
    try {
      const was = { takenAt: file.takenAt, place: file.place };
      onSaved(await api.patch<FileDetail>(`files/${file.id}`, patch)); setOpen(false); forgetAlbums();
      say("Fixed. Find knows about it.", async () => { onSaved(await api.patch<FileDetail>(`files/${file.id}`, was)); forgetAlbums(); });
    } catch (e) { setWrong(asFailure(e, "images-videos/date").message); } finally { setBusy(false); }
  };
  return (
    <section className="note"><h2>When and where</h2>
      {open ? (
        <form className="when" noValidate onSubmit={(e) => { e.preventDefault(); if (!busy) void save(); }}>
          <div><label htmlFor="iv-date">The day</label><input id="iv-date" className="field" type="date" value={date} onChange={(e) => { setDate(e.target.value); setWrong(""); }} /></div>
          <div><label htmlFor="iv-place">The place</label><input id="iv-place" className="field" maxLength={80} placeholder="Mama's house" value={place} onChange={(e) => setPlace(e.target.value)} /></div>
          {wrong && <b role="alert" style={{ color: "var(--tom)" }}>{wrong}</b>}
          <div className="row"><button className="btn" disabled={busy}>{busy ? "Saving…" : "Save"}</button><button type="button" className="btn line" onClick={() => setOpen(false)}>Never mind</button></div>
        </form>
      ) : (
        <><p style={{ fontWeight: 700 }}>{day(file.takenAt)}{file.place ? `, ${file.place}` : ". No place written down"}</p><button type="button" className="btn line" style={{ marginTop: 14 }} onClick={show}>Change date or place</button></>
      )}
    </section>
  );
}

/** The original, as big as the screen. */
function Whole({ url, alt, onClose }: { url: string; alt: string; onClose: () => void }) {
  const dlg = useRef<HTMLDialogElement>(null);
  const [bad, setBad] = useState(false);
  useEffect(() => { if (!dlg.current?.open) dlg.current?.showModal(); }, []);
  return (
    <dialog ref={dlg} className="whole" aria-label={`Full size: ${alt}`} onCancel={(e) => { e.preventDefault(); onClose(); }}>
      {/* eslint-disable-next-line @next/next/no-img-element -- the original, through a five-minute ticket */}
      {bad ? <p style={{ alignSelf: "center" }}>This browser can&apos;t show this kind of picture. Download it and your device will.</p> : <img src={url} alt={alt} onError={() => setBad(true)} />}
      <button type="button" className="btn" onClick={onClose}>Back to the photo</button>
    </dialog>
  );
}

function Photo({ id, album, q, startMs }: { id: string; album: string | null; q: string | null; startMs: number }) {
  const { me, say, oops, refreshMe } = useKitchen();
  const router = useRouter();
  const { data: file, error, reload, setData } = useLoad<FileDetail>(`files/${id}`);
  const [near, setNear] = useState<Neighbours | null>(null);
  const [over, setOver] = useState(false);
  const [talk, setTalk] = useState(0);
  const [now, setNow] = useState(startMs);
  const [busy, setBusy] = useState("");
  const [whole, setWhole] = useState<string | null>(null);
  const player = useRef<PlayerHandle>(null);
  const wordBox = useRef<HTMLInputElement>(null);
  const searchBox = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!album) return;
    let live = true;
    // Without its neighbours the page still works, so this only gets logged.
    neighbours(album, id).then((n) => { if (live) setNear(n); }).catch((e) => { asFailure(e, "images-videos/neighbours"); });
    return () => { live = false; };
  }, [album, id]);

  const link = useCallback((other: string) => `${to("photo", other)}${album ? `&album=${album}` : ""}`, [album]);
  useEffect(() => {
    const go = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || (e.target as HTMLElement).closest("input,select,textarea,audio,dialog,.player")) return;
      const other = e.key === "ArrowLeft" ? near?.before : e.key === "ArrowRight" ? near?.after : null;
      if (other) router.push(link(other.id));
    };
    window.addEventListener("keydown", go);
    return () => window.removeEventListener("keydown", go);
  }, [near, router, link]);

  const patch = useCallback((p: Partial<FileDetail>) => setData((d) => (d ? { ...d, ...p } : d)), [setData]);
  const setWords = (words: WordView[]) => { patch({ words }); forgetAlbums(); void reload(); };
  const setNotes = (notes: NoteView[]) => patch({ notes });

  const home = album ?? file?.albums[0]?.id ?? null;
  const back = q !== null ? { href: `${to("find")}?q=${encodeURIComponent(q)}`, label: `Back to "${q}"` }
    : file?.roomId ? { href: to("room", file.roomId), label: "Back to the room" }
    : home ? { href: to("album", home), label: `Back to ${near?.name ?? file?.albums.find((a) => a.id === home)?.name ?? "the album"}` }
    : { href: to("drawer"), label: "Back to the drawer" };

  if (error && !file) return <><Link className="back" href={back.href}>{back.label}</Link><Oops error={error} retry={() => void reload()} /></>;
  if (!file) return <><Link className="back" href={back.href}>{back.label}</Link><Blanks n={2} /></>;

  const video = file.kind === "video";
  const download = async () => { setBusy("dl"); try { await takeOriginal(file.id, file.name); say(me?.sample ? "Downloading. In the sample, a picture stands in for the original." : "The full-size original is on its way to your downloads."); } catch (e) { oops(e, () => void download()); } finally { setBusy(""); } };
  const full = async () => {
    setBusy("full");
    try { const t = await ticketFor(file.id), no = await whyNot(t.url); if (no) throw no; setWhole(t.url); } catch (e) { oops(e, () => void full()); } finally { setBusy(""); }
  };
  const bin = async () => {
    setBusy("bin");
    try {
      await api.patch(`files/${file.id}`, { trashed: true });
      forgetAlbums(); void refreshMe();
      say("In the bin. It waits 30 days before it goes for good.", async () => { await api.patch(`files/${file.id}`, { trashed: false }); forgetAlbums(); void refreshMe(); router.push(link(file.id)); });
      router.push(near?.after ? link(near.after.id) : near?.before ? link(near.before.id) : back.href);
    } catch (e) { setBusy(""); oops(e, () => void bin()); }
  };
  const goWords = { title: "Add words", line: "So you can find it later", onClick: () => wordBox.current?.focus() };
  const saySomething = { title: "Say something", line: "Leave a voice note", onClick: () => setTalk((n) => n + 1) };

  return (
    <>
      <div className="walk">
        <Link className="back" href={back.href}>{back.label}</Link>
        {near && near.of > 1 && (
          <>
            {near.before && <Link className="back" href={link(near.before.id)}>Newer one</Link>}
            {near.after && <Link className="back" href={link(near.after.id)}>Older one</Link>}
            <span className="place">{near.at} of {near.of}</span>
          </>
        )}
      </div>
      <h1 className="noh" style={{ position: "absolute", clipPath: "inset(50%)", width: 1, height: 1 }}>{file.caption}</h1>
      <Rail page="photo" items={video
        ? [...(file.transcript.length ? [{ title: "Search inside", line: "Find a word someone says", onClick: () => searchBox.current?.focus() }] : []), saySomething, { title: "Where is it?", line: "The exact Drive and folder", href: "#iv-where" }, goWords]
        : [{ title: "Turn it over", line: "Notes are on the back", onClick: () => setOver(!over) }, saySomething, goWords]} />
      <div className="two">
        <div data-standout={video ? "the player, with every spoken line a jump away" : "flip it over to read the back"} data-component="port of @aceternity/3d-card">
          {video
            ? <Player mediaId={file.id} name={file.name} poster={file.preview} durationMs={file.durationMs} startMs={startMs} handle={player} onTime={setNow} onLost={() => void reload()} />
            : <Flip file={file} over={over}>{file.notes.length ? <NoteList notes={file.notes} fileId={file.id} onChange={setNotes} /> : <p>Nothing written here yet. Add a note and it shows up on the back, like Grandma used to do.</p>}</Flip>}
          <div className="row" style={{ marginTop: 18 }}>
            {!video && <button type="button" className="btn" aria-pressed={over} onClick={() => setOver(!over)}>{over ? "Show the front" : "Turn it over"}</button>}
            {!video && <button type="button" className="btn line" disabled={!!busy} onClick={() => void full()}>{busy === "full" ? "Getting it…" : "Full size"}</button>}
            <button type="button" className="btn line" disabled={!!busy} onClick={() => void download()}>{busy === "dl" ? "Getting it…" : "Download"}</button>
            <button type="button" className="btn line" disabled={!!busy} onClick={() => void bin()}>{busy === "bin" ? "Moving it…" : "Move to the bin"}</button>
          </div>
        </div>
        <div className="side">
          {video && <Inside file={file} now={now} pcOn={!!me?.ready.pc} start={q && file.transcript.some((t) => t.body.toLowerCase().includes(q.toLowerCase())) ? q : ""} box={searchBox} jump={(ms) => player.current?.seek(ms)} reload={reload} />}
          <section className="note"><h2>Words on it</h2>
            <Words words={file.words} fileId={file.id} box={wordBox} onChange={setWords} />
            <NoteForm fileId={file.id} talk={talk} onSaved={(notes) => { setNotes(notes); setOver(true); void reload(); }} />
            {video && file.notes.length > 0 && <div style={{ marginTop: 18 }}><h3>Notes</h3><NoteList notes={file.notes} fileId={file.id} onChange={setNotes} /></div>}
          </section>
          <ReceiptCard file={file} onChange={patch} reload={reload} />
          <DateAndPlace file={file} onSaved={setData} />
        </div>
      </div>
      {whole && <Whole url={whole} alt={file.caption} onClose={() => setWhole(null)} />}
    </>
  );
}

function Which() {
  const p = useSearchParams(), id = p.get("id"), t = Number(p.get("t"));
  if (!id) return <Empty title="Which one?" action={<Link className="btn" data-primary href={to("drawer")}>Open the drawer</Link>}>That link didn&apos;t say. Every photo you kept is in the drawer.</Empty>;
  return <Photo key={`${id}:${t}`} id={id} album={p.get("album")} q={p.get("q")} startMs={Number.isFinite(t) && t > 0 ? t : 0} />;
}
export function PhotoPage() { return <Shell><Which /></Shell>; }
