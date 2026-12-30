"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { api } from "@/lib/images-videos/client";
import { plural, tilt } from "@/lib/images-videos/format";
import { people, splitPile } from "@/lib/images-videos/people";
import type { AlbumView, FileView, PileDetail, PileView } from "@/lib/images-videos/types";
import { uploader } from "@/lib/images-videos/upload";
import { asFailure, useKitchen } from "../shell/Kitchen";
import { Blanks, Empty, Head, Oops, Print, Rail, to, useLoad } from "../shell/parts";
import { Shell } from "../shell/Shell";
import { isNotSure } from "../table/notSure";
import { useNameDialog } from "../who/NameSteps";
import "./pile.css";

const PAGE = 24, LEARN_AFTER = 11_000;

export function PilePage() {
  const id = useSearchParams()?.get("id") ?? null;
  return <Shell cloth="gingham">{id ? <Pile key={id} id={id} /> : <Empty title="Which pile?" action={<Link className="btn" data-primary href={to("table")}>Back to the table</Link>}>Pick one on the table and I&apos;ll spread it out for you.</Empty>}</Shell>;
}

function Pile({ id }: { id: string }) {
  const { me, refreshMe, say, oops, sure } = useKitchen();
  const router = useRouter();
  const splitFirst = useSearchParams()?.get("split") === "1";
  const { data: pile, error, reload, setData } = useLoad<PileDetail>(`piles/${id}`);
  const albums = useLoad<AlbumView[]>("albums"), others = useLoad<PileView[]>("piles");
  const names = useNameDialog();
  const [show, setShow] = useState(PAGE);
  const [bye, setBye] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [picking, setPicking] = useState(splitFirst);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [who, setWho] = useState("");
  const [renaming, setRenaming] = useState(false);
  /** "" = let the pile's own name decide, "new" = a new album, else an album's id. */
  const [album, setAlbum] = useState<string | null>(null);
  const [newAlbum, setNewAlbum] = useState<string | null>(null);
  const [merge, setMerge] = useState("");
  const [kept, setKept] = useState<{ album: AlbumView; approvalId: string } | null>(null);
  const spread = useRef<HTMLDivElement>(null), picker = useRef<HTMLSelectElement>(null);
  const learn = useLearning(id);
  const [known, setKnown] = useState<string[]>([]);
  const ask = pile?.kind === "person" && !pile.named;
  useEffect(() => {
    // Only a shortcut to typing the name, so a miss is logged and the box is still there.
    if (ask) people().then((l) => setKnown([...new Set(l.map((x) => x.name))].sort()), (e) => asFailure(e, "images-videos/pile/people"));
  }, [ask]);

  const change = async (body: Record<string, unknown>) => {
    const next = await api.patch<PileDetail>(`piles/${id}`, body);
    setData(next);
    return next;
  };

  if (error && !pile) return <Oops error={error} retry={() => void reload()} />;
  if (!pile) return <><Head title="One moment" lead="Spreading them out…" back={{ href: to("table"), label: "Back to the table" }} /><Blanks n={8} /></>;

  const unsure = isNotSure(pile), person = pile.kind === "person";
  const chosen = album ?? pile.suggestedAlbumId ?? "new";
  const albumName = newAlbum ?? (unsure ? "" : pile.label);

  const out = async (f: FileView, el: HTMLElement | null) => {
    if (busy) return;
    if (pile.count < 2) return say("That's the last one here. Leave it, or keep the pile.");
    const row = el?.parentElement, at = row && el ? [...row.children].indexOf(el) : 0;
    setBusy(true);
    try {
      const sent = api.patch<PileDetail>(`piles/${id}`, { remove: [f.id] });
      setBye(f.id);
      const [next] = await Promise.all([sent, new Promise((r) => setTimeout(r, 420))]);
      setData(next);
      if (person) learn.soon(f.id);
      // The button that was pressed is gone; keep the keyboard in the same spot.
      setTimeout(() => row?.querySelectorAll<HTMLElement>(".item > .btn")[Math.min(at, next.items.length - 1)]?.focus({ preventScroll: true }));
      say(`Taken out. It's in "Not sure" now${person ? ", and I won't make that mix-up again" : ""}.`, () => back(f.id));
    } catch (e) {
      oops(e, () => void out(f, el));
    } finally {
      setBye(null);
      setBusy(false);
    }
  };
  const back = async (mediaId: string) => {
    learn.never(mediaId);
    await change({ restore: [mediaId] });
  };
  const putBack = async (f: FileView) => {
    setBusy(true);
    try { await back(f.id); say("Put back."); } catch (e) { oops(e, () => void putBack(f)); } finally { setBusy(false); }
  };

  const nameIt = async (name: string) => {
    if (!name.trim()) { document.getElementById("iv-who")?.focus(); return say("Type a name first."); }
    if (person) {
      const r = await names.ask(id, name.trim());
      if (!r) return;
      setRenaming(false);
      setWho("");
      setAlbum(null);
      say(`${plural(pile.count, "photo")} now ${pile.count === 1 ? "says" : "say"} ${r.name}.${r.note ? ` ${r.note}` : ""}`);
      return reload();
    }
    setBusy(true);
    try { await change({ label: name.trim() }); setRenaming(false); setWho(""); say("New name's on the pile."); } catch (e) { oops(e, () => void nameIt(name)); } finally { setBusy(false); }
  };

  const keep = async () => {
    if (chosen === "new" && !albumName.trim()) { document.getElementById("iv-new")?.focus(); return say("Give the new album a name first."); }
    setBusy(true);
    try {
      const r = await api.post<{ approvalId: string; album: AlbumView; count: number }>(`piles/${id}/keep`, chosen === "new" ? { newAlbum: albumName.trim() } : { albumId: chosen });
      setKept({ album: r.album, approvalId: r.approvalId });
      void refreshMe();
      uploader.check().catch((e) => asFailure(e, "images-videos/pile/upload"));
      say(`${r.album.name} is in the drawer. ${plural(r.count, "photo")} ${r.count === 1 ? "is" : "are"} ${me?.counts.drives ? "on the way to Drive" : "waiting for a Drive to live in"}.`, () => undo(r.approvalId));
    } catch (e) {
      oops(e, () => void keep());
    } finally {
      setBusy(false);
    }
  };
  const undo = async (approvalId: string) => {
    await api.post(`approvals/${approvalId}/undo`);
    setKept(null);
    await Promise.all([reload(), refreshMe(), albums.reload()]);
  };

  const split = async () => {
    const ids = [...picked];
    if (!ids.length) return say("Tap the photos of the other person first.");
    if (ids.length === pile.count) return say("Leave at least one photo in this pile.");
    setBusy(true);
    try {
      await change({ split: ids });
      // What this device knows about the faces follows; the piles themselves are already apart.
      if (person) await splitPile(id, ids).catch((e) => asFailure(e, "images-videos/pile/split"));
      setPicking(false);
      setPicked(new Set());
      void others.reload();
      say(`Two piles now. The other ${ids.length === 1 ? "one is" : `${ids.length} are`} back on the table.`);
    } catch (e) {
      oops(e, () => void split());
    } finally {
      setBusy(false);
    }
  };
  const mergeIn = async () => {
    const other = others.data?.find((p) => p.id === merge);
    if (!other) return picker.current?.focus();
    if (!(await sure({ title: `Put these with ${other.label}?`, text: `All ${plural(pile.count, "photo")} here move into ${other.label}, and this pile goes away. You can split them again later.`, yes: "Put them together" }))) return;
    setBusy(true);
    try {
      await api.patch(`piles/${id}`, { mergeInto: other.id });
      say(`They're all in ${other.label} now.`);
      router.replace(to("pile", other.id));
    } catch (e) {
      oops(e, () => void mergeIn());
      setBusy(false);
    }
  };

  const items = pile.items.slice(0, show), rest = pile.count - items.length;
  const first = pile.items[0];
  return (
    <>
      <Head
        title={pile.label}
        lead={unsure ? `${plural(pile.count, "photo")} I couldn't place. Pick the ones that go together and give them a pile.` : `${plural(pile.count, "photo")} I think belong together. See a stranger? Take them out${person ? " and I learn" : ""}.`}
        back={{ href: to("table"), label: "Back to the table" }}
      />
      <Rail page="pile" items={[
        unsure
          ? { title: "Pick some out", line: "Make a pile of your own", onClick: () => { setPicking(true); spread.current?.scrollIntoView({ block: "start" }); } }
          : { title: "Take out a stranger", line: "The ones I'm least sure of come first", onClick: () => { setPicking(false); spread.current?.querySelector<HTMLElement>(".btn")?.focus(); spread.current?.scrollIntoView({ block: "start" }); } },
        { title: "Pick the album", line: "New, or one you have", onClick: () => { const e = document.getElementById("iv-album"); e?.scrollIntoView({ block: "center" }); e?.focus({ preventScroll: true }); } },
        first ? { title: "Open any photo", line: "Add words or a voice note", href: to("photo", first.id) } : { title: "Add photos", line: "From your phone or computer", href: to("add") },
      ]} />

      {picking && (
        <section className="note picking" aria-live="polite">
          <p><b>{person ? "Two people in here?" : "Making another pile."}</b> Tap every photo that {person ? "is the other person" : "belongs in the new pile"}. {picked.size > 0 && <b>{picked.size} picked.</b>}</p>
          <div className="row">
            <button type="button" className="btn" disabled={busy || !picked.size} onClick={() => void split()}>Move them to their own pile</button>
            <button type="button" className="btn line" onClick={() => { setPicking(false); setPicked(new Set()); }}>Never mind</button>
          </div>
        </section>
      )}

      <div data-standout data-component="port of @kokonutui/contact-sheet">
        {!pile.items.length ? <Empty title="This pile is empty" action={<Link className="btn" data-primary href={to("table")}>Back to the table</Link>}>Everything was taken out or put away.</Empty> : (
          <div className="spread" ref={spread}>
            {items.map((f, i) => (
              <div key={f.id} className={`item${bye === f.id ? " bye" : ""}${picked.has(f.id) ? " on" : ""}`}>
                {picking ? (
                  <button type="button" className="pickme" aria-pressed={picked.has(f.id)} aria-label={`${f.caption}. ${picked.has(f.id) ? "Picked" : "Not picked"}`} onClick={() => setPicked((s) => { const n = new Set(s); if (!n.delete(f.id)) n.add(f.id); return n; })}>
                    <Print file={f} i={i} href={null}>{picked.has(f.id) && <b className="tick">Picked</b>}</Print>
                  </button>
                ) : (
                  <>
                    <Print file={f} i={i} />
                    {!unsure && !kept && <button type="button" className="btn line" disabled={busy} onClick={(e) => void out(f, e.currentTarget.closest<HTMLElement>(".item"))}>Doesn&apos;t belong</button>}
                  </>
                )}
              </div>
            ))}
            {rest > 0 && (
              <div className="more">
                <p>and {rest.toLocaleString()} more{unsure ? "" : " like these"}</p>
                {pile.items.length > show && <button type="button" className="btn line" onClick={() => setShow((n) => n + PAGE)}>Show {Math.min(PAGE, pile.items.length - show)} more</button>}
              </div>
            )}
          </div>
        )}
      </div>

      {pile.items.length > 0 && (
        <section className="note fin" aria-label="Finish this pile">
          {kept ? (
            <div><b>{kept.album.name} is in the drawer</b><p>{plural(kept.album.count, "photo")} in that album now.</p></div>
          ) : pile.named && !renaming ? (
            <div>
              <b>{unsure ? "A mix of everything" : person ? `This is ${pile.label}` : pile.label}</b>
              <p>{unsure ? "Give it a name if they do belong together." : person ? `New photos of ${pile.label} will land here by themselves.` : "New ones like these will land here by themselves."}</p>
              <button type="button" className="back plain" onClick={() => { setRenaming(true); setWho(unsure ? "" : pile.label); setTimeout(() => document.getElementById("iv-who")?.focus()); }}>{unsure ? "Name this pile" : "Fix the name"}</button>
            </div>
          ) : (
            <form id="iv-name" onSubmit={(e: FormEvent) => { e.preventDefault(); void nameIt(who); }}>
              <label htmlFor="iv-who">{person ? "Who is this?" : "What should we call it?"}</label>
              <input id="iv-who" className="field" value={who} onChange={(e) => setWho(e.target.value)} placeholder="Type a name" autoComplete="off" maxLength={80} />
              {renaming && <div className="row"><button className="btn line" disabled={busy}>Save the name</button><button type="button" className="back plain" onClick={() => setRenaming(false)}>Never mind</button></div>}
            </form>
          )}
          {!kept && person && !pile.named && known.length > 0 && (
            <div><label htmlFor="iv-known">Or someone you know?</label>
              <select id="iv-known" className="field" value="" onChange={(e) => { if (e.target.value) void nameIt(e.target.value); }}>
                <option value="">Someone new</option>
                {known.map((k) => <option key={k}>{k}</option>)}
              </select>
            </div>
          )}
          {!kept && (
            <div><label htmlFor="iv-album">Put them in</label>
              <select id="iv-album" className="field" value={chosen} onChange={(e) => setAlbum(e.target.value)}>
                <option value="new">{unsure ? "A new album" : `A new album: ${albumName || pile.label}`}</option>
                {(albums.data ?? []).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
              </select>
              {albums.error && <button type="button" className="back plain" onClick={() => void albums.reload()}>I couldn&apos;t get your albums. Try again</button>}
              {chosen === "new" && (unsure || newAlbum !== null
                ? <><label htmlFor="iv-new" className="sub">Album name</label><input id="iv-new" className="field" value={albumName} onChange={(e) => setNewAlbum(e.target.value)} placeholder="Type a name" autoComplete="off" maxLength={80} /></>
                : <button type="button" className="back plain" onClick={() => { setNewAlbum(pile.label); setTimeout(() => document.getElementById("iv-new")?.focus()); }}>Call the album something else</button>)}
            </div>
          )}
          {kept ? <><Link className="btn" data-primary href={to("drawer")}>See it in the drawer</Link><button type="button" className="btn line" onClick={() => void undo(kept.approvalId).catch((e) => oops(e))}>Undo</button></>
            : pile.named ? <button type="button" className="btn" data-primary disabled={busy} onClick={() => void keep()}>{busy ? "One moment…" : pile.count === 1 ? "Keep it" : `Keep all ${pile.count.toLocaleString()}`}</button>
            : <button form="iv-name" className="btn" data-primary disabled={busy}>Save the name</button>}
        </section>
      )}

      {pile.removed.length > 0 && !kept && (
        <section className="outs" aria-label="Taken out">
          <h2>Taken out</h2>
          <ul>{pile.removed.map((f, i) => <li key={f.id}><Print file={f} i={i} /><button type="button" className="btn line" disabled={busy} onClick={() => void putBack(f)}>Put it back</button></li>)}</ul>
        </section>
      )}

      {!kept && pile.items.length > 0 && (
        <section className="also" aria-label="Fix the pile">
          {!picking && pile.count > 1 && <button type="button" className="btn line" onClick={() => { setPicking(true); spread.current?.scrollIntoView({ block: "start" }); }}>{person ? "These are two people" : "Split this pile"}</button>}
          {(others.data?.length ?? 0) > 1 && (
            <div className="row">
              <label htmlFor="iv-merge">Same as another pile?</label>
              <select id="iv-merge" ref={picker} className="field" value={merge} onChange={(e) => setMerge(e.target.value)}>
                <option value="">Pick a pile</option>
                {others.data!.filter((p) => p.id !== id && !isNotSure(p)).map((p) => <option key={p.id} value={p.id}>{p.label} ({p.count.toLocaleString()})</option>)}
              </select>
              <button type="button" className="btn line" disabled={busy || !merge} onClick={() => void mergeIn()}>Put them together</button>
            </div>
          )}
        </section>
      )}
      {names.node}
    </>
  );
}

/**
 * "It isn't her" is taught to this device only once the Undo has gone by,
 * because there is no un-teaching it.
 */
function useLearning(pileId: string) {
  const waiting = useRef(new Map<string, number>());
  const teach = useCallback((ids: string[]) => {
    if (ids.length) splitPile(pileId, ids).catch((e) => asFailure(e, "images-videos/pile/learn"));
  }, [pileId]);
  useEffect(() => {
    const w = waiting.current;
    return () => { const ids = [...w.keys()]; w.forEach((t) => clearTimeout(t)); w.clear(); teach(ids); };
  }, [teach]);
  return {
    soon: (id: string) => { waiting.current.set(id, window.setTimeout(() => { waiting.current.delete(id); teach([id]); }, LEARN_AFTER)); },
    never: (id: string) => { clearTimeout(waiting.current.get(id)); waiting.current.delete(id); },
  };
}
