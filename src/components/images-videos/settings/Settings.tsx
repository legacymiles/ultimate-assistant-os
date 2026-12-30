"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "@/lib/images-videos/client";
import { ago, plural } from "@/lib/images-videos/format";
import { idbKv, sortStore } from "@/lib/images-videos/sort/store";
import type { CaretakerView, DriveView, Me } from "@/lib/images-videos/types";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { useKitchen } from "../shell/Kitchen";
import { Head, Rail, Switch, to, useLoad } from "../shell/parts";
import { Shell } from "../shell/Shell";
import { People } from "./People";
import "./settings.css";

const GB = 2 ** 30;
const SPARE = [1, 2, 5, 10, 25, 50].map((n) => ({ bytes: n * GB, label: `${n} GB` }));
/** Off means gone from this device as well, not only from the account. */
async function wipeHere(): Promise<void> {
  const store = sortStore(idbKv());
  for (const p of await store.localKnown()) await store.delLocalKnown(p.identityId);
  for (const f of await store.faces()) await store.delFace(f.id);
}
const jump = (id: string) => { const el = document.getElementById(id); el?.scrollIntoView({ behavior: "smooth", block: "start" }); el?.focus({ preventScroll: true }); };

export function Settings() {
  return <Shell cloth="paper"><Notes /></Shell>;
}

function Notes() {
  const { me, refreshMe, say, oops, sure } = useKitchen();
  const drives = useLoad<DriveView[]>("drives"), night = useLoad<CaretakerView>("caretaker");
  const router = useRouter();
  const [busy, setBusy] = useState("");
  const [gone, setGone] = useState<{ googleRevoked: boolean } | null>(null);
  const s = me!.settings!; // Shell only shows this to someone with a shoebox

  const save = async (what: string, patch: object, done: string, also?: () => Promise<void>) => {
    setBusy(what);
    try { await api.patch<Me>("me", patch); await also?.(); await refreshMe(); say(done); } catch (e) { oops(e, () => void save(what, patch, done, also)); } finally { setBusy(""); }
  };
  const faces = async (on: boolean) => {
    if (on) {
      if (!(await sure({ title: "Recognise faces in your photos?", text: "Shoebox measures faces on this device, so photos of the same person land in one pile. Your photos never leave the device for this. It only keeps a face when you name the person and say to remember them, locked in your account. Switch it off any time and every saved face is wiped.", yes: "Yes, turn it on" }))) return;
      return save("faces", { faceGrouping: true }, "On. The next photos you add get sorted by who's in them.");
    }
    if (!(await sure({ title: "Stop recognising faces?", text: "Every saved face is wiped, here and in your account. Names, albums and photos stay as they are. If you turn it on again, it starts from scratch.", yes: "Turn it off and wipe them" }))) return;
    await save("faces", { faceGrouping: false }, "Off. Every saved face has been wiped.", wipeHere);
  };
  const kids = async (ask: boolean) => {
    if (!ask && !(await sure({ title: "Stop asking about children?", text: "Only say yes if you are the parent or guardian of every child you will name. It still never names a child by itself.", yes: "I am, stop asking" }))) return;
    await save("kids", { minorsAttested: !ask }, ask ? "It will ask every time before learning a child's face." : "Saved. It won't ask each time.");
  };
  const download = async () => {
    setBusy("export");
    try {
      const all = await api.get<unknown>("me/export");
      const url = URL.createObjectURL(new Blob([JSON.stringify(all, null, 2)], { type: "application/json" }));
      const a = document.createElement("a");
      a.href = url; a.download = `shoebox-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
      say("Your albums, names, words and notes are in your downloads.");
    } catch (e) { oops(e, () => void download()); } finally { setBusy(""); }
  };
  const wipe = async () => {
    if (!(await sure({ title: "Delete your Shoebox?", text: "This removes your albums, names, saved faces, words, notes, client rooms and small previews for good. There is no undo. Your full-size photos and videos stay in your own Google Drives.", yes: "Delete it all", word: "DELETE" }))) return;
    setBusy("wipe");
    try { const r = await api.post<{ googleRevoked: boolean }>("me/delete", { confirm: "DELETE" }); await wipeHere(); setGone(r); } catch (e) { oops(e, () => void wipe()); } finally { setBusy(""); }
  };
  const leave = async () => {
    setBusy("out");
    try { const r = await getSupabaseBrowserClient()?.auth.signOut(); if (r?.error) throw r.error; window.location.assign(to("welcome")); }
    catch (e) { setBusy(""); oops(e, () => void leave()); }
  };

  if (gone) return (
    <section className="note oops" role="alert">
      <h2>All gone</h2>
      <p>Your albums, names, faces, words and rooms are deleted. Your photos and videos are still in your own Google Drives.</p>
      {!gone.googleRevoked && <p>We couldn&apos;t reach Google to hand back its permission. You can switch Shoebox off there yourself.</p>}
      <div className="row"><button className="btn" data-primary onClick={() => { void refreshMe(); router.push(to("welcome")); }}>Back to the start</button>{!gone.googleRevoked && <a className="btn line" href="https://myaccount.google.com/connections" target="_blank" rel="noreferrer">Open Google permissions</a>}</div>
    </section>
  );

  const on = drives.data?.filter((d) => d.state !== "disconnected").length ?? me!.counts.drives;
  const spare = SPARE.some((x) => x.bytes === s.reserveBytes) ? SPARE : [{ bytes: s.reserveBytes, label: `${(s.reserveBytes / GB).toFixed(1)} GB` }, ...SPARE];
  return (
    <>
      <Head title="Settings" lead="Your photos, your rules. Switching something off here really wipes it." />
      <Rail page="settings" items={[
        { title: "Faces", line: "Choose what it learns", onClick: () => jump("f") },
        { title: "People", line: "Fix a name, forget a face", onClick: () => jump("p") },
        { title: "Your data", line: "Download it or delete it", onClick: () => jump("d") },
      ]} />
      <div className="set2" data-standout data-component="port of @magicui/animated-list">
        <section className="note" id="f" tabIndex={-1}>
          <h2>Faces</h2>
          <ul className="lines">
            <li><div><b>Recognise faces in my photos</b>Matched on your device. Locked in your account.</div><Switch on={s.faceGrouping} label="Recognise faces in my photos" disabled={busy === "faces"} onChange={(v) => void faces(v)} /></li>
            <li><div><b>Ask me before learning a child&apos;s face</b>{s.minorsAttested ? "You said you're their parent or guardian." : "It never names a child by itself."}</div><Switch on={!s.minorsAttested} label="Ask me before learning a child's face" disabled={busy === "kids"} onChange={(v) => void kids(v)} /></li>
            <li><div><b>Client rooms</b>Off until each client says yes, on their own page</div></li>
          </ul>
        </section>
        <section className="note" id="p" tabIndex={-1}><h2>People</h2><People faces={s.faceGrouping} /></section>
        <section className="note">
          <h2>Drives</h2>
          <p>{!me!.ready.drive ? "Google Drive isn't switched on for this website yet. Storage says what's needed." : drives.error ? drives.error.message : on ? `${on} connected.${!night.data ? "" : night.data.last ? ` Last checked ${ago(night.data.last.at)}.` : " Not checked yet."}` : "None connected yet. Your photos wait on your device until there's one."}</p>
          <ul className="lines gap">
            {drives.data?.map((d) => <li key={d.id}><div><b>{d.name}</b>{d.email}, {plural(d.files, "file")}</div></li>)}
            <li><label htmlFor="sp">Always leave this much free in each Drive</label><select id="sp" className="field" style={{ width: "auto" }} value={s.reserveBytes} disabled={busy === "spare"} onChange={(e) => void save("spare", { reserveBytes: Number(e.target.value) }, "Saved. It stops filling a Drive when that much is left.")}>{spare.map((x) => <option key={x.bytes} value={x.bytes}>{x.label}</option>)}</select></li>
          </ul>
          <Link className="btn" data-primary href={to("storage")}>Open storage</Link>
        </section>
        <section className="note" id="d" tabIndex={-1}>
          <h2>Your data</h2>
          <p>Your originals always stay in your own Drives, even if you leave.{me!.email && !me!.sample ? ` You're signed in as ${me!.email}.` : ""}</p>
          <div className="row gap">
            <button className="btn line" disabled={busy === "export"} onClick={() => void download()}>{busy === "export" ? "Getting it together…" : "Download my albums and words"}</button>
            <button className="btn line" disabled={busy === "out"} onClick={() => void leave()}>Sign out</button>
            <button className="btn line" disabled={busy === "wipe"} onClick={() => void wipe()}>{busy === "wipe" ? "Deleting…" : "Delete my account"}</button>
          </div>
        </section>
      </div>
    </>
  );
}
