"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type FormEvent } from "react";
import { api } from "@/lib/images-videos/client";
import { plural, tilt } from "@/lib/images-videos/format";
import type { AlbumView, PileView } from "@/lib/images-videos/types";
import { uploader } from "@/lib/images-videos/upload";
import { carryOn, leaveOut, leftBehind, pause, resume, useSorter } from "../add/sorter";
import { AskBar } from "../ask/AskBar";
import { asFailure, useKitchen } from "../shell/Kitchen";
import { Blanks, Empty, Head, Oops, Pic, Rail, to, useLoad } from "../shell/parts";
import { Shell } from "../shell/Shell";
import { useNameDialog } from "../who/NameSteps";
import { isNotSure } from "./notSure";
import { usePileDrag } from "./usePileDrag";
import "./table.css";

const SHOW = 12, LOOK_AGAIN = 20_000;

export function TablePage() {
  return <Shell cloth="gingham"><Table /></Shell>;
}

function Table() {
  const { me, refreshMe, say, oops, sure } = useKitchen();
  const router = useRouter();
  const { data, error, reload, setData } = useLoad<PileView[]>("piles");
  const [show, setShow] = useState(SHOW);
  const [keeping, setKeeping] = useState<string | null>(null);
  const [kept, setKept] = useState<{ id: string; name: string; approval: string }[]>([]);
  const [left, setLeft] = useState(0);
  const sort = useSorter();
  const drawer = useRef<HTMLElement>(null);
  const names = useNameDialog();
  const faces = !!me?.settings?.faceGrouping;
  const piles = useMemo(() => [...(data ?? [])].sort((a, b) => b.count - a.count || a.createdAt.localeCompare(b.createdAt)), [data]);
  const total = piles.reduce((t, p) => t + p.count, 0);
  const sorting = sort.phase !== "idle" && sort.phase !== "done";

  /** A quiet second look: what is on the table stays put, and a miss is tried again on the next turn. */
  const holding = useRef<() => boolean>(() => false);
  const look = useCallback(async () => {
    if (document.visibilityState !== "visible" || holding.current()) return;
    try {
      const next = await api.get<PileView[]>("piles");
      if (!holding.current()) setData(next);
    } catch (e) {
      asFailure(e, "images-videos/table/refresh"); // logs what is not a plain "you're offline"
    }
  }, [setData]);
  useEffect(() => {
    const back = () => { void look(); void refreshMe(); };
    window.addEventListener("focus", back);
    const t = window.setInterval(() => void look(), LOOK_AGAIN);
    return () => { window.removeEventListener("focus", back); window.clearInterval(t); };
  }, [look, refreshMe]);
  useEffect(() => { if (sort.piles.length) void look(); }, [sort.piles, look]);
  useEffect(() => { void leftBehind().then(setLeft); if (sort.phase === "done") void refreshMe(); }, [sort.phase, refreshMe]);
  // Kept piles whose originals wait on this device start going to Drive from here too.
  useEffect(() => uploader.subscribe(() => {}), []);

  const askName = useCallback((id: string) => {
    document.querySelector<HTMLInputElement>(`[data-pile="${id}"] input`)?.focus();
    say("Give this face a name first, then keep the pile.");
  }, [say]);

  const keep = async (id: string, el?: HTMLElement | null) => {
    const p = piles.find((x) => x.id === id);
    if (!p || keeping) return;
    if (!p.named) return askName(id);
    if (isNotSure(p)) { say("I'm not sure about these, so have a look and tell me where they go."); return router.push(to("pile", id)); }
    setKeeping(id);
    try {
      const r = await api.post<{ approvalId: string; album: AlbumView; count: number }>(`piles/${id}/keep`);
      await slide(el ?? document.querySelector<HTMLElement>(`[data-pile="${id}"]`), drawer.current);
      setData((now) => (now ?? []).filter((x) => x.id !== id));
      setKept((k) => [...k.filter((x) => x.id !== id), { id, name: r.album.name, approval: r.approvalId }]);
      void refreshMe();
      uploader.check().catch((e) => asFailure(e, "images-videos/table/upload"));
      const where = me?.counts.drives ? "on the way to Drive" : "waiting for a Drive to live in";
      say(`${r.album.name} is in the drawer. ${plural(r.count, "photo")} ${r.count === 1 ? "is" : "are"} ${where}.`, async () => {
        await api.post(`approvals/${r.approvalId}/undo`);
        setKept((k) => k.filter((x) => x.id !== id));
        await Promise.all([reload(), refreshMe()]);
      });
    } catch (e) {
      oops(e, () => void keep(id));
    } finally {
      setKeeping(null);
    }
  };
  const drag = usePileDrag({ drawer, onKeep: (id, el) => void keep(id, el), onOpen: (id) => router.push(to("pile", id)) });
  holding.current = drag.holding;

  const name = async (e: FormEvent<HTMLFormElement>, p: PileView) => {
    e.preventDefault();
    const box = e.currentTarget.elements.namedItem("who") as HTMLInputElement, v = box.value.trim();
    if (!v) { box.focus(); return say("Type a name first."); }
    const r = await names.ask(p.id, v);
    if (!r) return box.focus();
    say(`${plural(p.count, "photo")} now ${p.count === 1 ? "says" : "say"} ${r.name}.${r.saved === "no" ? "" : " Next time I'll know."}${r.note ? ` ${r.note}` : ""}`);
    await reload();
  };

  const extras = me?.counts.extras ?? 0;
  const strip = kept.length ? `In the drawer: ${kept.map((k) => k.name).join(", ")}` : null;
  return (
    <>
      <Head
        title={data && !piles.length && me?.counts.files ? "Table's clear!" : "Who's on the table?"}
        lead={!data ? (error ? "I couldn't lay your photos out." : "Laying everything out…") : !piles.length ? (me?.counts.files ? "Everything has a home. Go on, tip out some more." : "Nobody yet. Tip out some photos and see who turns up.") : <>{plural(total, "photo")} sorted {total === 1 ? "itself" : "themselves"}. <span className="wide">Name a face, keep a pile, or drag it to the drawer.</span><span className="slim">Swipe a pile right to keep it, left to look through it.</span></>}
      />
      <Rail page="table" items={[
        { title: "Who is this?", line: "Quick face questions", href: to("who") },
        { title: "Add photos", line: "From your phone or computer", href: to("add") },
        { title: extras ? plural(extras, "extra") : "No extras", line: "Doubles and blurry ones", href: to("cleanup") },
        { title: "Free up my phone", line: "Only what's safe to delete", href: to("phone") },
      ]} />
      <AskBar around={{ piles, approvalId: kept.at(-1)?.approval }} onChanged={reload} onName={async (id, name) => !!(await names.ask(id, name))} />

      {sorting && (
        <section className="strip" role="status">
          <p><b>{sort.phase === "paused" ? "Taking a break" : sort.phase === "stuck" ? "Sorting is stuck" : "Still sorting"}:</b> {sort.done.toLocaleString()} of {sort.total.toLocaleString()}. {sort.phase === "stuck" ? sort.error?.message : "Piles grow here as I go."}</p>
          <div className="row">
            {sort.phase === "sorting" ? <button type="button" className="btn line" onClick={pause}>Take a break</button> : sort.phase !== "ready" && <button type="button" className="btn line" onClick={resume}>{sort.phase === "stuck" ? "Try again" : "Carry on"}</button>}
            <Link className="back" href={to("add")}>Watch it work</Link>
          </div>
        </section>
      )}
      {!sorting && left > 0 && (
        <section className="strip">
          <p><b>You stopped partway.</b> {plural(left, "photo")} from last time {left === 1 ? "is" : "are"} still waiting to be sorted.</p>
          <div className="row">
            <button type="button" className="btn" onClick={() => void carryOn(faces)}>Carry on</button>
            <button type="button" className="btn line" onClick={() => void sure({ title: "Leave them out?", text: `The ${plural(left, "photo")} not sorted yet won't be added. They stay wherever you picked them from.`, yes: "Leave them out" }).then((y) => { if (y) void leaveOut(); })}>Leave them out</button>
          </div>
        </section>
      )}

      <div data-standout data-component="port of @react-bits/Stack">
        {!data && error ? <Oops error={error} retry={() => void reload()} />
          : !data ? <Blanks n={4} />
          : !piles.length ? (
            <Empty title={me?.counts.files ? "Nothing to sort" : "Nothing in the shoebox yet"} action={<><Link className="btn" data-primary href={to("add")}>Add photos</Link><Link className="btn line" href={to("drawer")}>See the drawer</Link></>}>
              {me?.counts.files ? "Every pile has been put away. New photos land right here." : "Tip in some photos and they'll sort themselves into piles, right here."}
            </Empty>
          ) : (
            <div className="piles">
              {piles.slice(0, show).map((p, i) => (
                <article key={p.id} className={`pile${keeping === p.id ? " going" : ""}`} data-pile={p.id} style={{ "--a": `${tilt(i)}deg` } as CSSProperties} aria-labelledby={`n-${p.id}`}>
                  <div className="prints" {...drag.grip(p.id)}>
                    {p.faces.slice(0, 3).reverse().map((f) => <div className="pic" key={f.id}><Pic file={f} /></div>)}
                    {!p.faces.length && <div className="pic"><Pic file={null} /></div>}
                  </div>
                  <div className="tape">
                    <h2 id={`n-${p.id}`}>{p.label}</h2>
                    {!p.named ? (
                      <form onSubmit={(e) => void name(e, p)}>
                        <input name="who" className="field" aria-label={`Who is ${p.label}?`} placeholder="Who is this?" autoComplete="off" maxLength={80} />
                        <button className="btn" data-primary={i ? undefined : true}>Save</button>
                      </form>
                    ) : isNotSure(p) ? (
                      <Link className="btn" data-primary={i ? undefined : true} href={to("pile", p.id)}>Help me place these</Link>
                    ) : (
                      <button type="button" className="btn" data-primary={i ? undefined : true} disabled={!!keeping} onClick={() => void keep(p.id)}>{keeping === p.id ? "Putting it away…" : "Keep this pile"}</button>
                    )}
                    <Link className="back" href={to("pile", p.id)}>Look through {p.count.toLocaleString()}</Link>
                  </div>
                </article>
              ))}
            </div>
          )}
      </div>
      {piles.length > show && <p className="row more"><button type="button" className="btn line" onClick={() => setShow((n) => n + SHOW)}>Show {Math.min(SHOW, piles.length - show)} more piles</button> <b>{piles.length - show} smaller piles are waiting</b></p>}

      <section ref={drawer} className={`dw${drag.over ? " over" : ""}`} aria-label="The drawer">
        <h2>{strip ?? <><span className="wide">Drop a pile here to keep it</span><span className="slim">Keep a pile and it lands here</span></>}</h2>
        <Link className="btn line" href={to("drawer")}>Open the drawer</Link>
      </section>
      {names.node}
    </>
  );
}

/** The pile goes where the drawer is. Only for the eye: the keep is already saved. */
async function slide(el: HTMLElement | null, box: HTMLElement | null) {
  if (!el || !box || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const a = el.getBoundingClientRect(), b = box.getBoundingClientRect();
  const y = Math.min(b.top, innerHeight) + 30 - a.top;
  await el.animate([{ translate: el.style.translate || "0 0" }, { translate: `${b.left + b.width / 2 - a.left - a.width / 2}px ${y}px`, scale: 0.25, rotate: "14deg", opacity: 0.2 }], { duration: 420, easing: "cubic-bezier(.5,0,.7,.4)", fill: "forwards" }).finished.catch(() => { /* the page moved on */ });
}
