"use client";

// One album, laid out as a scrapbook. Everything a person can do to a photo in
// it (take it out, make it the cover, download it) starts from "Pick photos".

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { api, type ApiFailure } from "@/lib/images-videos/client";
import { clock, plural } from "@/lib/images-videos/format";
import type { AlbumDetail, FileView } from "@/lib/images-videos/types";
import { asFailure, useKitchen } from "../shell/Kitchen";
import { Blanks, Empty, Head, Oops, Pic, Rail, to } from "../shell/parts";
import { Shell } from "../shell/Shell";
import { NameDialog } from "../drawer/NameDialog";
import { takeOriginal } from "../player/ticket";
import { albumPage, forgetAlbum, keepAlbum, more, recallAlbum } from "./order";
import { day, SAFE } from "./words";
import "./album.css";

const BACK = { href: to("drawer"), label: "Back to the drawer" };

function Page({ file, i, albumId, picking, picked, cover, onPick }: { file: FileView; i: number; albumId: string; picking: boolean; picked: boolean; cover: boolean; onPick: () => void }) {
  const style = { "--r": file.width && file.height ? `${file.width}/${file.height}` : "4/5", animationDelay: `${(i % 6) * 60}ms` } as CSSProperties;
  const inner = (
    <>
      <div><Pic file={file} />{file.kind === "video" && file.durationMs !== null && <b className="dur">▶ {clock(file.durationMs)}</b>}{picking && <em>{picked ? "Picked" : "Pick"}</em>}</div>
      <b>{file.caption}</b>
      <span>{day(file.takenAt)}. {SAFE[file.safe]}{cover ? ". The cover" : ""}</span>
    </>
  );
  return picking
    ? <button type="button" className="pg" style={style} aria-pressed={picked} onClick={onPick}>{inner}</button>
    : <Link className="pg" style={style} href={`${to("photo", file.id)}&album=${albumId}`}>{inner}</Link>;
}

function Album({ id }: { id: string }) {
  const { say, oops, sure, refreshMe } = useKitchen();
  const router = useRouter();
  const [album, setAlbum] = useState<AlbumDetail | null>(() => recallAlbum(id));
  const [error, setError] = useState<ApiFailure | null>(null);
  const [tail, setTail] = useState<"" | "loading" | "failed">("");
  const [picking, setPicking] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const [naming, setNaming] = useState(false);
  const [busy, setBusy] = useState("");
  const end = useRef<HTMLDivElement>(null);
  const live = useRef(true);
  useEffect(() => { live.current = true; return () => { live.current = false; }; }, []);

  const put = useCallback((a: AlbumDetail) => { keepAlbum(a); if (live.current) setAlbum(a); }, []);
  const load = useCallback(async () => {
    setError(null);
    try {
      const page = await albumPage(id), held = recallAlbum(id);
      // Coming back to an album that hasn't changed keeps the place you scrolled to.
      const same = held && held.count === page.count && page.items.every((f, i) => held.items[i]?.id === f.id);
      put(same ? { ...page, items: [...page.items, ...held.items.slice(page.items.length)], nextCursor: held.nextCursor } : page);
    } catch (e) { if (live.current) setError(asFailure(e, "images-videos/album")); }
  }, [id, put]);
  useEffect(() => { void load(); }, [load]);

  const next = useCallback(async () => {
    const a = recallAlbum(id);
    if (!a?.nextCursor) return;
    setTail("loading");
    try { put(await more(a)); if (live.current) setTail(""); } catch (e) { if (live.current) { setTail("failed"); oops(e, () => void next()); } }
  }, [id, put, oops]);

  useEffect(() => {
    if (!album?.nextCursor || tail || !end.current) return;
    const io = new IntersectionObserver((es) => { if (es.some((x) => x.isIntersecting)) void next(); }, { rootMargin: "900px" });
    io.observe(end.current);
    return () => io.disconnect();
  }, [album?.nextCursor, album?.items.length, tail, next]);

  if (error && !album) return <><Head back={BACK} title="One album" lead="This one didn't open." /><Oops error={error} retry={() => void load()} /></>;
  if (!album) return <><Head back={BACK} title="One album" lead="Opening it…" /><Blanks /></>;

  const stop = () => { setPicking(false); setPicked([]); };
  const chosen = album.items.filter((f) => picked.includes(f.id));

  const rename = async (name: string) => {
    const was = album.name;
    await api.patch(`albums/${id}`, { name });
    put({ ...(recallAlbum(id) ?? album), name });
    say(`This album says ${name} now.`, async () => { await api.patch(`albums/${id}`, { name: was }); put({ ...(recallAlbum(id) ?? album), name: was }); });
  };
  const makeCover = async (f: FileView) => {
    const was = album.cover;
    setBusy("cover");
    try {
      await api.patch(`albums/${id}`, { coverId: f.id });
      put({ ...album, cover: f }); stop();
      say("That one's on the front now.", was ? async () => { await api.patch(`albums/${id}`, { coverId: was.id }); await load(); } : undefined);
    } catch (e) { oops(e, () => void makeCover(f)); } finally { setBusy(""); }
  };
  const takeOut = async (list: FileView[]) => {
    const ids = list.map((f) => f.id);
    // The server can't put a photo back into an album yet, so this one asks first.
    if (!(await sure({ title: `Take ${plural(ids.length, "photo")} out of ${album.name}?`, text: "They stay safe, and Find still knows them. They just can't be put back in this album from here.", yes: "Take them out" }))) return;
    setBusy("out");
    try {
      await api.patch(`albums/${id}`, { remove: ids });
      put({ ...album, items: album.items.filter((f) => !ids.includes(f.id)), count: Math.max(0, album.count - ids.length), cover: album.cover && ids.includes(album.cover.id) ? null : album.cover });
      stop(); void refreshMe();
      say(`${plural(ids.length, "photo")} out of ${album.name}. Still safe, just not in here.`);
    } catch (e) { oops(e, () => void takeOut(list)); } finally { setBusy(""); }
  };
  const download = async (list: FileView[]) => {
    let done = 0;
    try {
      for (const f of list) { setBusy(`Getting ${done + 1} of ${list.length}…`); await takeOriginal(f.id, f.name); done++; }
      say(`${plural(done, "original")} on the way to your downloads.`); stop();
    } catch (e) { oops(e, () => void download(list.slice(done))); } finally { setBusy(""); }
  };
  const remove = async () => {
    if (!(await sure({ title: `Take down ${album.name}?`, text: "Only the album goes. Its photos stay safe, and you can still find them.", yes: "Take the album down" }))) return;
    setBusy("album");
    try { await api.del(`albums/${id}`); forgetAlbum(id); void refreshMe(); say(`${album.name} is out of the drawer. Its photos are fine.`); router.push(to("drawer")); } catch (e) { setBusy(""); oops(e, () => void remove()); }
  };

  const dialog = naming && <NameDialog title={`Rename ${album.name}`} start={album.name} yes="Save" save={rename} onClose={() => setNaming(false)} />;
  if (!album.items.length && !album.nextCursor) {
    return (
      <>
        <Head back={BACK} title={album.name} lead="It's made, and it's empty." />
        <Rail page="album" items={[{ title: "Rename", line: "Change what it says on the tab", onClick: () => setNaming(true) }, { title: "Take it down", line: "Only the album goes", onClick: () => void remove() }]} />
        <div data-standout="an empty scrapbook page" data-component="port of @kokonutui/contact-sheet">
          <Empty title="Nothing stuck in yet" action={<Link className="btn" data-primary href={to("table")}>Go to the table</Link>}>Keep a pile and choose {album.name}. Its photos land on this page.</Empty>
        </div>
        {dialog}
      </>
    );
  }
  return (
    <>
      <Head back={BACK} title={album.name} lead={`${plural(album.count, "photo")}${album.count > 1 ? ", newest first" : " so far"}. Keep another pile and it joins in.`} />
      <Rail page="album" items={[
        { title: "Open a photo", line: "See its words and where it lives", href: `${to("photo", album.items[0].id)}&album=${id}` },
        { title: "Rename", line: "Change what it says on the tab", onClick: () => setNaming(true) },
        { title: "Take it down", line: "Only the album goes, never the photos", onClick: () => void remove() },
      ]} />
      <div className="book" data-standout="photo corners and captions" data-component="port of @kokonutui/contact-sheet">
        {album.items.map((f, i) => (
          <Page key={f.id} file={f} i={i} albumId={id} picking={picking} picked={picked.includes(f.id)} cover={album.cover?.id === f.id}
            onPick={() => setPicked((p) => (p.includes(f.id) ? p.filter((x) => x !== f.id) : [...p, f.id]))} />
        ))}
      </div>
      <div className="end row" ref={end}>
        {album.nextCursor && <button type="button" className="btn line" disabled={tail === "loading"} onClick={() => void next()}>{tail === "loading" ? "Turning the page…" : tail === "failed" ? "Try the next page again" : "Show more"}</button>}
        {!picking && <button type="button" className="btn" data-primary onClick={() => setPicking(true)}>Pick photos</button>}
        {!picking && <span>Take some out, choose the cover, or download the originals.</span>}
      </div>
      {picking && (
        <div className="note bar" role="group" aria-label="What to do with the ones you picked">
          <strong role="status">{busy.startsWith("Getting") ? busy : picked.length ? `${picked.length} picked` : "Tap the ones you mean"}</strong>
          <button type="button" className="btn" data-primary disabled={!!busy || !chosen.length} onClick={() => void takeOut(chosen)}>Take out</button>
          <button type="button" className="btn line" disabled={!!busy || chosen.length !== 1} onClick={() => void makeCover(chosen[0])}>{chosen.length > 1 ? "Pick one for the cover" : "Make it the cover"}</button>
          <button type="button" className="btn line" disabled={!!busy || !chosen.length} onClick={() => void download(chosen)}>Download</button>
          <button type="button" className="btn line" onClick={stop}>Done</button>
        </div>
      )}
      {dialog}
    </>
  );
}

function Which() {
  const id = useSearchParams().get("id");
  if (!id) return <><Head back={BACK} title="Which album?" lead="That link didn't say." /><Empty title="Pick one from the drawer" action={<Link className="btn" data-primary href={to("drawer")}>Open the drawer</Link>}>Every album is standing in there.</Empty></>;
  return <Album key={id} id={id} />;
}
export function AlbumPage() { return <Shell cloth="paper"><Which /></Shell>; }
