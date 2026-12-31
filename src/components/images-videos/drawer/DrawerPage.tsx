"use client";

// The drawer: every album standing up like a file. Tap one, or pull it up out
// of the drawer, and it opens.

import Link from "next/link";
import { useRouter } from "next/navigation";
import { motion, useReducedMotion } from "motion/react";
import { useMemo, useRef, useState, type CSSProperties } from "react";
import { api } from "@/lib/images-videos/client";
import { plural } from "@/lib/images-videos/format";
import type { AlbumView, FileView, PileKind, RoomView } from "@/lib/images-videos/types";
import { useKitchen } from "../shell/Kitchen";
import { Blanks, Empty, Head, Oops, Pic, Rail, to, useLoad } from "../shell/parts";
import { Shell } from "../shell/Shell";
import { forgetAlbum } from "../album/order";
import { NameDialog } from "./NameDialog";
import "./drawer.css";

const SLOTS: { title: string; kinds: PileKind[] }[] = [
  { title: "People", kinds: ["person"] },
  { title: "Good times", kinds: ["event", "place"] },
  { title: "Food and funny", kinds: ["cooking", "meme", "screenshot"] },
  { title: "Everything else", kinds: ["other"] },
];
/** Past this many, looking beats scanning. */
const MANY = 12;

interface Standing { id: string; name: string; count: string; cover: FileView | null; href: string }

function Slot({ title, files, inside, empty }: { title: string; files: Standing[]; inside: string; empty?: { text: string; href: string; label: string } }) {
  const router = useRouter();
  const calm = useReducedMotion();
  const pulled = useRef(false);
  return (
    <>
      <div className="slot">
        {files.map((f, i) => (
          <motion.div
            key={f.id} className="file" style={{ "--l": `${(i % 3) * 18}px` } as CSSProperties}
            drag={calm ? false : "y"} dragSnapToOrigin dragConstraints={{ top: -30, bottom: 0 }} dragElastic={{ top: 0.35, bottom: 0 }} whileDrag={{ rotate: -3, zIndex: 5 }}
            onDragStart={() => { pulled.current = true; }}
            onDragEnd={(_, info) => { if (info.offset.y < -70) router.push(f.href); window.setTimeout(() => { pulled.current = false; }, 0); }}
          >
            <Link href={f.href} draggable={false} onClick={(e) => { if (pulled.current) e.preventDefault(); }}>
              <b>{f.name}</b>
              <div><Pic file={f.cover} alt="" /><i>{f.count}</i></div>
            </Link>
          </motion.div>
        ))}
        {!files.length && empty && <p>{empty.text}</p>}
      </div>
      <div className="lip"><h2>{title}</h2>{files.length || !empty ? <span>{inside}</span> : <Link href={empty.href}>{empty.label}</Link>}</div>
    </>
  );
}

function Drawer() {
  const { me, say, oops, sure, refreshMe } = useKitchen();
  const router = useRouter();
  const albums = useLoad<AlbumView[]>("albums");
  const rooms = useLoad<RoomView[]>("rooms");
  const [look, setLook] = useState("");
  const [tidy, setTidy] = useState(false);
  const [naming, setNaming] = useState<"new" | AlbumView | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const all = useMemo(() => albums.data ?? [], [albums.data]);
  const shown = useMemo(() => {
    const q = look.trim().toLowerCase();
    return q ? all.filter((a) => a.name.toLowerCase().includes(q)) : all;
  }, [all, look]);

  const make = async (name: string) => {
    const a = await api.post<AlbumView>("albums", { name });
    void refreshMe();
    say(`"${a.name}" is standing in the drawer.`);
    router.push(to("album", a.id));
  };
  const rename = async (a: AlbumView, name: string) => {
    await api.patch(`albums/${a.id}`, { name });
    forgetAlbum(a.id);
    albums.setData((d) => d?.map((x) => (x.id === a.id ? { ...x, name } : x)) ?? d);
    say(`That one says ${name} now.`);
  };
  const remove = async (a: AlbumView) => {
    if (!(await sure({ title: `Take down ${a.name}?`, text: `Only the album goes. ${a.count ? `The ${plural(a.count, "photo")} in it stay safe, and you can still find them.` : "There's nothing in it."}`, yes: "Take the album down" }))) return;
    setBusy(a.id);
    try {
      await api.del(`albums/${a.id}`);
      forgetAlbum(a.id);
      albums.setData((d) => d?.filter((x) => x.id !== a.id) ?? d);
      void refreshMe();
      say(`${a.name} is out of the drawer. Its photos are fine.`);
    } catch (e) { oops(e, () => void remove(a)); } finally { setBusy(null); }
  };

  if (albums.error && !albums.data) return <><Head title="The drawer" lead="Every album you kept." /><Oops error={albums.error} retry={() => void albums.reload()} /></>;
  if (!albums.data) return <><Head title="The drawer" lead="Pulling it open…" /><Blanks /></>;

  const total = all.reduce((n, a) => n + a.count, 0), piles = me?.counts.piles ?? 0;
  const first = all.find((a) => a.count) ?? all[0];
  const slots = SLOTS.map((s) => ({ ...s, albums: shown.filter((a) => s.kinds.includes(a.kind)) }))
    .filter((s) => s.albums.length || (!look && all.length && ["People", "Good times", "Food and funny"].includes(s.title)));
  const clients = (rooms.data ?? []).filter((r) => r.state === "open");

  return (
    <>
      <Head title="The drawer" lead={all.length ? `${plural(all.length, "album")}, ${total.toLocaleString()} photos and videos. Open one and it tells you exactly where it's saved.` : "Every pile you keep stands up in here, ready to flip through."} />
      <Rail page="drawer" items={[
        ...(first ? [{ title: "Open an album", line: "Tap a file, or pull it up", href: to("album", first.id) }] : []),
        { title: "Find something", line: "Ask by name, day or thing", href: to("find") },
        { title: "Fill it up", line: piles ? `${plural(piles, "pile")} still on the table` : "The table is clear", href: to("table") },
        ...(all.length ? [{ title: tidy ? "Done tidying" : "Tidy up", line: "Rename an album or take it down", onClick: () => setTidy(!tidy) }] : []),
      ]} />
      {all.length > MANY && (
        <div className="look"><label htmlFor="iv-look">Which one?</label><input id="iv-look" className="field" type="search" placeholder="Type an album name" value={look} onChange={(e) => setLook(e.target.value)} /></div>
      )}
      {tidy && (
        <section className="note tidy" aria-label="Tidy the albums">
          <h2>Tidy up</h2>
          <ul className="lines">
            {shown.map((a) => (
              <li key={a.id}>
                <div><b>{a.name}</b>{plural(a.count, "photo")}</div>
                <div className="row">
                  <button type="button" className="btn line" aria-label={`Rename ${a.name}`} onClick={() => setNaming(a)}>Rename</button>
                  <button type="button" className="btn line" aria-label={`Take down ${a.name}`} disabled={busy === a.id} onClick={() => void remove(a)}>Take it down</button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
      {!all.length && !clients.length ? (
        <Empty title="Nothing in the drawer yet" action={<><Link className="btn" data-primary href={to("table")}>Go to the table</Link><button type="button" className="btn line" onClick={() => setNaming("new")}>Start an empty album</button></>}>Keep a pile and it stands up in here as an album.</Empty>
      ) : (
        <div data-standout="albums standing in the drawer" data-component="port of @aceternity/draggable-card">
          {slots.map((s) => (
            <Slot
              key={s.title} title={s.title} inside={`${s.albums.reduce((n, a) => n + a.count, 0).toLocaleString()} inside`}
              files={s.albums.map((a) => ({ id: a.id, name: a.name, cover: a.cover, count: plural(a.count, "photo"), href: to("album", a.id) }))}
              empty={{ text: "Empty for now. Keep a pile and it stands up in here.", href: to("table"), label: "Go to the table" }}
            />
          ))}
          {look && !slots.length && <p className="lead" role="status">No album called &ldquo;{look}&rdquo;. <button type="button" className="btn line" onClick={() => setLook("")}>Show them all</button></p>}
          {!look && (rooms.error
            ? <Oops error={rooms.error} retry={() => void rooms.reload()} />
            : rooms.data && (
              <Slot
                title="Clients" inside={`${clients.reduce((n, r) => n + r.clips, 0).toLocaleString()} inside`}
                files={clients.map((r) => ({ id: r.id, name: r.name, cover: r.cover, count: plural(r.clips, "clip"), href: to("room", r.id) }))}
                empty={{ text: "No clients yet. Each one gets a room of their own.", href: to("clients"), label: "Go to clients" }}
              />
            ))}
        </div>
      )}
      {(all.length > 0 || clients.length > 0) && <button type="button" className="btn" data-primary onClick={() => setNaming("new")}>Start a new album</button>}
      {naming && (
        <NameDialog
          title={naming === "new" ? "New album" : `Rename ${naming.name}`} start={naming === "new" ? "" : naming.name} yes={naming === "new" ? "Make it" : "Save"}
          placeholder={`Summer ${new Date().getFullYear() + 1}`} save={(n) => (naming === "new" ? make(n) : rename(naming, n))} onClose={() => setNaming(null)}
        />
      )}
    </>
  );
}

export function DrawerPage() { return <Shell cloth="wood"><Drawer /></Shell>; }
