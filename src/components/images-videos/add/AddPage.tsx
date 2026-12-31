"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type CSSProperties, type DragEvent } from "react";
import { ago, plural } from "@/lib/images-videos/format";
import { READY_MADE, SHORTCUT_LINK } from "@/lib/dashboard/iphoneShortcut";
import { uploader, type UploadItem } from "@/lib/images-videos/upload";
import { useKitchen } from "../shell/Kitchen";
import { OldPhotos } from "../migrate/OldPhotos";
import { Head, Rail, to } from "../shell/parts";
import { Shell } from "../shell/Shell";
import { FaceConsent } from "../who/FaceConsent";
import { cancel, carryOn, clear, leaveOut, leftBehind, pause, resume, start, useSorter, type SortView } from "./sorter";
import { useIphone, type Iphone } from "./useIphone";
import "./add.css";

export function AddPage() {
  return <Shell cloth="gingham"><Add /></Shell>;
}

const PEEK = ["kid-5", "brandy-6", "grandpa-3", "lake"], LEAN = [-9, 4, -3, 10];

function Add() {
  const { me, say, sure } = useKitchen();
  const sort = useSorter();
  const iphone = useIphone();
  const files = useRef<HTMLInputElement>(null), folder = useRef<HTMLInputElement>(null), steps = useRef<HTMLElement>(null);
  const [over, setOver] = useState(false);
  const [left, setLeft] = useState(0);
  const [canFolder, setCanFolder] = useState(false);
  const faces = !!me?.settings?.faceGrouping;
  const working = sort.phase !== "idle" && sort.phase !== "done";

  useEffect(() => setCanFolder("webkitdirectory" in document.createElement("input") && !matchMedia("(pointer: coarse)").matches), []);
  useEffect(() => { void leftBehind().then(setLeft); }, [sort.phase]);

  const tip = useCallback((picked: File[], source?: "phone") => {
    // A folder brings its own housekeeping files along; those are not pictures.
    const good = picked.filter((f) => f.size && !f.name.startsWith(".") && (/^(image|video)\//.test(f.type) || /\.(jpe?g|png|webp|gif|heic|heif|avif|mp4|mov|m4v|webm|mkv|avi|3gp)$/i.test(f.name)));
    if (!good.length) return picked.length ? say("There were no photos or videos in there. Try another folder.") : undefined;
    if (good.length < picked.length) say(`Took ${plural(good.length, "photo or video", "photos and videos")}. ${plural(picked.length - good.length, "other file")} stayed behind.`);
    start(good, { faces, source });
  }, [faces, say]);

  const drop = async (e: DragEvent) => {
    e.preventDefault();
    setOver(false);
    const entries = [...e.dataTransfer.items].map((i) => i.webkitGetAsEntry?.() ?? null);
    const plain = [...e.dataTransfer.files];
    const found = entries.some((x) => x?.isDirectory) ? (await Promise.all(entries.map(walk))).flat() : plain;
    tip(found);
  };
  const stopHere = async () => {
    if (await sure({ title: "Stop here?", text: "What's sorted so far stays on the table. The rest isn't added, and nothing is deleted from your device.", yes: "Stop here", no: "Keep going" })) cancel();
  };

  return (
    <>
      <Head title="Tip out the box" lead="Send a thousand at once. It sorts them while you do something else, and nothing goes to your Drive until you say keep." />
      <Rail page="add" items={[
        { title: "From my iPhone", line: "One shortcut sends them over", onClick: () => { steps.current?.scrollIntoView({ block: "center" }); steps.current?.focus(); } },
        { title: "From this device", line: canFolder ? "Pick files or a whole folder" : "Pick as many as you like", onClick: () => files.current?.click() },
        { title: "Add videos", line: "Big ones go straight to Drive", href: to("upload") },
      ]} />
      <div className="two">
        <section className={`box${over ? " over" : ""}`} data-standout data-component="port of @aceternity/file-upload"
          onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(false); }} onDrop={(e) => void drop(e)}>
          <div className="pk" aria-hidden="true">
            {PEEK.map((x, i) => (
              // eslint-disable-next-line @next/next/no-img-element -- the drawing on the box, not anybody's photo
              <img key={x} src={`/images-videos/sample/${x}.jpg`} alt="" style={{ "--a": `${LEAN[i]}deg` } as CSSProperties} />
            ))}
          </div>
          {sort.phase === "idle" ? (
            left ? (
              <>
                <h2>You stopped partway</h2>
                <p>{plural(left, "photo")} from last time {left === 1 ? "is" : "are"} still waiting to be sorted.</p>
                <div className="row">
                  <button type="button" className="btn" data-primary onClick={() => void carryOn(faces)}>Carry on</button>
                  <button type="button" className="btn" onClick={() => void sure({ title: "Leave them out?", text: `The ${plural(left, "photo")} not sorted yet won't be added. They stay wherever you picked them from.`, yes: "Leave them out" }).then((y) => { if (y) void leaveOut(); })}>Leave them out</button>
                </div>
              </>
            ) : (
              <>
                <h2>Drop photos here</h2>
                <p>Or pick them. {faces ? "Faces are matched on this device, not sent to a stranger's computer." : "They're sorted by kind and date, right here on this device."}</p>
                <div className="row">
                  <button type="button" className="btn" data-primary onClick={() => files.current?.click()}>Pick my photos</button>
                  {canFolder && <button type="button" className="btn" onClick={() => folder.current?.click()}>Pick a whole folder</button>}
                </div>
              </>
            )
          ) : <Working sort={sort} stopHere={() => void stopHere()} faces={faces} />}
          <input ref={files} type="file" multiple accept="image/*,video/*,.heic,.heif" hidden aria-label="Pick photos and videos" onChange={(e) => { tip([...(e.target.files ?? [])]); e.target.value = ""; }} />
          <input ref={(el) => { folder.current = el; el?.setAttribute("webkitdirectory", ""); }} type="file" multiple hidden aria-label="Pick a folder" onChange={(e) => { tip([...(e.target.files ?? [])]); e.target.value = ""; }} />
        </section>
        <IphoneNote innerRef={steps} iphone={iphone} working={working} bring={async () => { const f = await iphone.fetchAll(); if (f.length) tip(f, "phone"); }} />
      </div>
      <OldPhotos />
      <Originals />
      {me?.settings && !faces && sort.phase === "idle" && <Faces />}
    </>
  );
}

/** Every file in a dropped folder, however deep. */
async function walk(entry: FileSystemEntry | null): Promise<File[]> {
  if (!entry) return [];
  if (entry.isFile) return new Promise((ok, no) => (entry as FileSystemFileEntry).file((f) => ok([f]), no));
  const reader = (entry as FileSystemDirectoryEntry).createReader(), all: FileSystemEntry[] = [];
  for (;;) {
    const some = await new Promise<FileSystemEntry[]>((ok, no) => reader.readEntries(ok, no));
    if (!some.length) break;
    all.push(...some);
  }
  return (await Promise.all(all.map(walk))).flat();
}

function Working({ sort, stopHere, faces }: { sort: SortView; stopHere: () => void; faces: boolean }) {
  const done = sort.phase === "done";
  const looked = faces ? "Looking at faces, food, holidays and jokes…" : "Looking at food, holidays, dates and jokes…";
  const line = sort.phase === "ready" ? "Getting ready. The first time takes a little longer."
    : sort.phase === "pausing" ? "Finishing this handful, then taking a break…"
    : sort.phase === "paused" ? "Taking a break. Nothing is lost."
    : sort.phase === "stuck" ? sort.error?.message
    : looked;
  return (
    <div className="going">
      <div className="ct" role="progressbar" aria-label="Photos sorted" aria-valuemin={0} aria-valuemax={sort.total} aria-valuenow={sort.done}>{sort.done.toLocaleString()}</div>
      <div className="meter" aria-hidden="true"><i style={{ width: `${sort.total ? (sort.done / sort.total) * 100 : 0}%` }} /></div>
      {!done && <p role="status">{sort.total ? `of ${sort.total.toLocaleString()}. ` : ""}{line}</p>}
      {done && !sort.error && (
        <p role="status">
          {sort.piles.length ? `Sorted into ${plural(sort.piles.length, "pile")}.` : sort.done ? "Nothing new for the table. You've shown me these before." : "Nothing was added."}
          {sort.doubles > 0 && ` ${plural(sort.doubles, "looks", "look")} like a double.`}
          {sort.left?.reason === "full" && ` This device is full, so ${plural(sort.left.count, "photo")} didn't fit and ${sort.left.count === 1 ? "wasn't" : "weren't"} added.`}
          {sort.left?.reason === "canceled" && ` You stopped it, so ${plural(sort.left.count, "photo")} ${sort.left.count === 1 ? "was" : "were"} left out.`}
        </p>
      )}
      {done && sort.error && <p role="alert">{sort.error.message}</p>}
      {sort.piles.length > 0 && <ul className="heaps" aria-label="Piles so far">{sort.piles.slice(0, 8).map((p) => <li key={p.id}><b>{p.label}</b> <span key={p.count}>{p.count.toLocaleString()}</span></li>)}{sort.piles.length > 8 && <li>and {sort.piles.length - 8} more</li>}</ul>}
      {sort.fragile && !done && <p>This device is nearly full. Leave this page open until it finishes, or you&apos;d have to pick these again.</p>}
      <div className="row">
        {(sort.phase === "sorting" || sort.phase === "ready") && <button type="button" className="btn" onClick={pause} disabled={sort.phase === "ready"}>Take a break</button>}
        {(sort.phase === "pausing" || sort.phase === "paused") && <button type="button" className="btn" data-primary onClick={resume}>Carry on</button>}
        {sort.phase === "stuck" && <button type="button" className="btn" data-primary onClick={resume}>Try again</button>}
        {!done && <button type="button" className="btn" onClick={stopHere}>Stop here</button>}
        {done && sort.error && <button type="button" className="btn" data-primary onClick={() => void carryOn(faces)}>Try again</button>}
        {(done || sort.piles.length > 0) && <Link className="btn" data-primary={sort.phase === "pausing" || sort.phase === "paused" || sort.phase === "stuck" || sort.error ? undefined : true} href={to("table")}>See them sorted</Link>}
        {done && sort.left?.reason === "full" && <Link className="btn" href={to("cleanup")}>Free up space</Link>}
        {done && <button type="button" className="btn" onClick={clear}>Add more</button>}
      </div>
      {sort.problems.length > 0 && (
        <details>
          <summary>{plural(sort.problems.length, "file")} I couldn&apos;t look inside</summary>
          <ul>{sort.problems.map((p) => <li key={p.mediaId}><b>{p.name}</b> {p.reason}</li>)}</ul>
        </details>
      )}
    </div>
  );
}

function IphoneNote({ innerRef, iphone, working, bring }: { innerRef: React.RefObject<HTMLElement | null>; iphone: Iphone; working: boolean; bring: () => Promise<void> }) {
  const { state, linked, waiting, fetching } = iphone;
  return (
    <section className="note" ref={innerRef} tabIndex={-1} aria-labelledby="iv-iphone">
      <h2 id="iv-iphone">From your iPhone</h2>
      {waiting > 0 && (
        <div className="came">
          <p><b>{plural(waiting, "photo")}</b> your iPhone sent {waiting === 1 ? "is" : "are"} ready to sort.</p>
          <button type="button" className="btn" disabled={!!fetching || working} onClick={() => void bring()}>{fetching ? `Bringing in ${fetching.done} of ${fetching.total}…` : "Bring them in"}</button>
        </div>
      )}
      {iphone.note && <p role="alert">{iphone.note}</p>}
      {state === "closed" ? (
        <p>The iPhone shortcut only works for the person who owns this site. On your iPhone, open this page in Safari and tap Pick my photos. You can choose hundreds at a time.</p>
      ) : (
        <ol className="steps">
          <li><i>1</i><b>Add the shortcut</b><span>{linked ? "Done. It's called Send to Jarvis." : "Once. It's called Send to Jarvis."}</span></li>
          <li><i>2</i><b>Run it on your iPhone</b><span>It sends the photos you haven&apos;t sent yet.</span></li>
          <li><i>3</i><b>Come back here</b><span>{iphone.lastPush ? `The last ones arrived ${ago(iphone.lastPush)}.` : "New photos show up on this page, ready to sort."}</span></li>
        </ol>
      )}
      {state === "unreachable" && <p role="alert">I couldn&apos;t check what your iPhone sent.</p>}
      <div className="row">
        {state === "unreachable" ? <button type="button" className="btn" onClick={() => void iphone.look()}>Try again</button>
          : state !== "closed" && (linked
            ? <button type="button" className="btn" onClick={() => void iphone.look()}>Look for new ones</button>
            : <a className="btn" href={READY_MADE ? SHORTCUT_LINK : "/apps/jarvis#iphone"}>Get the shortcut</a>)}
        <Link className="back" href={to("phone")}>Free up my phone</Link>
      </div>
    </section>
  );
}

/** The originals on this device, and how far each has got. */
function Originals() {
  const [items, setItems] = useState<UploadItem[]>([]);
  const { me, oops } = useKitchen();
  useEffect(() => uploader.subscribe(setItems), []);
  const n = (...p: UploadItem["phase"][]) => items.filter((i) => p.includes(i.phase)).length;
  const held = n("held"), going = n("queued", "uploading", "checking"), safe = n("done");
  const stuck = items.filter((i) => ["paused", "failed", "needs_file"].includes(i.phase));
  if (!held && !going && !safe && !stuck.length) return null;
  const noDrive = me?.counts.drives === 0;
  return (
    <section className="note home" aria-labelledby="iv-home">
      <h2 id="iv-home">{going ? "On the way to your Drive" : held ? "Waiting for your yes" : stuck.length ? "A few need a hand" : "All home safe"}</h2>
      <p>
        {held > 0 && `${plural(held, "original")} ${held === 1 ? "waits" : "wait"} on this device until you keep the pile. `}
        {going > 0 && `${plural(going, "original")} on the way now. `}
        {safe > 0 && `${safe.toLocaleString()} checked in Drive. `}
      </p>
      {(held > 0 || going > 0) && <p><b>Leave a Shoebox page open on this device until they have all arrived.</b> Close it and they wait right here for you to come back.</p>}
      {stuck.length > 0 && (
        <ul className="lines">
          {stuck.slice(0, 6).map((i) => (
            <li key={i.mediaId}>
              <div><b>{i.name}</b>{i.error}</div>
              {i.phase === "needs_file"
                ? <label className="btn line pick">Pick the same file<input type="file" accept="image/*,video/*" onChange={(e) => { const f = e.target.files?.[0]; if (f) uploader.resume(i.mediaId, f).catch((err) => oops(err)); }} /></label>
                : i.button?.href ? <a className="btn line" href={i.button.href}>{i.button.label}</a>
                : <button type="button" className="btn line" onClick={() => void uploader.resume(i.mediaId).catch((err) => oops(err))}>Try again</button>}
            </li>
          ))}
          {stuck.length > 6 && <li><Link className="back" href={to("upload")}>See all {stuck.length}</Link></li>}
        </ul>
      )}
      <div className="row">
        {noDrive && me?.ready.drive && <a className="btn" href="/api/images-videos/drive/connect?back=storage">Connect a Drive</a>}
        {noDrive && !me?.ready.drive && <p>Google Drive isn&apos;t switched on for this site yet. Your originals stay on this device until it is.</p>}
      </div>
    </section>
  );
}

function Faces() {
  const [open, setOpen] = useState(false);
  const { say } = useKitchen();
  if (open) return <div className="home"><FaceConsent primary={false} onAnswer={(yes) => { setOpen(false); say(yes ? "Faces are on. New photos will sort by who's in them." : "Okay. By kind and date it is."); }} /></div>;
  return <p className="home row"><b>Faces are switched off, so photos sort by kind and date.</b><button type="button" className="btn line" onClick={() => setOpen(true)}>Sort by who&apos;s in them</button></p>;
}
