"use client";

import Link from "next/link";
import { useState, type CSSProperties } from "react";
import { size } from "@/lib/images-videos/format";
import type { FileView } from "@/lib/images-videos/types";
import { uploader, type UploadItem } from "@/lib/images-videos/upload";
import { useKitchen } from "../shell/Kitchen";
import { to } from "../shell/parts";
import { looks } from "./intake";
import { PickFiles } from "./PickFiles";
import "./reels.css";

/** The uploader's own "hold it there", when it has one. */
export const pauseOf = () => (uploader as { pause?: (mediaId: string) => Promise<void> | void }).pause;

const left = (i: UploadItem) => {
  if (!i.speed) return "";
  const s = (i.bytes - i.sent) / i.speed;
  return s < 90 ? ", nearly there" : s < 5400 ? `, about ${Math.round(s / 60)} minutes left` : `, about ${Math.round(s / 3600)} hours left`;
};
const pct = (i: UploadItem) => (i.bytes ? Math.floor((i.sent / i.bytes) * 100) : 0);

function story(i: UploadItem, guest: boolean): string {
  const where = !guest && i.driveName ? i.driveName : "";
  switch (i.phase) {
    case "queued": return i.sent ? `Stopped at ${pct(i)}%. Next in line to carry on` : "Waiting its turn";
    case "uploading": return `${pct(i)}% of ${size(i.bytes)}${where ? `, going to ${where}` : ""}${i.speed ? `. ${size(i.speed)} a second${left(i)}` : ""}`;
    case "checking": return `All sent. Checking it against your file${where ? ` in ${where}` : ""}`;
    case "done": return guest ? "Your editor has it, checked" : `In ${i.receipt?.driveName || where || "your Drive"}, checked`;
    case "paused": return i.error ? `${i.error}${i.sent ? ` Stopped at ${pct(i)}%.` : ""}` : `Paused at ${pct(i)}%. Nothing lost`;
    case "needs_file": return `${i.sent ? `Cut off at ${pct(i)}%. ` : ""}${i.error ?? "Pick the same file to carry on."}`;
    case "held": return "Waiting for you to keep it on the table";
    case "failed": return i.error ?? "That didn't go through. Your file is safe here.";
  }
}

export function Reels({ items, films, guest = false, name }: { items: UploadItem[]; films: FileView[]; guest?: boolean; /** Who the file is for. */ name?: (i: UploadItem) => string }) {
  return <>{items.map((i) => <Reel key={i.mediaId} i={i} guest={guest} picture={looks.get(i.mediaId) ?? films.find((f) => f.id === i.mediaId)?.preview ?? null} whose={name?.(i)} />)}</>;
}

function Reel({ i, guest, picture, whose }: { i: UploadItem; guest: boolean; picture: string | null; whose?: string }) {
  const { oops, sure, say } = useKitchen();
  const [broken, setBroken] = useState(false), [busy, setBusy] = useState(false);
  const act = async (work: () => Promise<unknown> | unknown) => { setBusy(true); try { await work(); } catch (e) { oops(e, () => void act(work)); } finally { setBusy(false); } };
  const again = (file?: File) => act(() => uploader.resume(i.mediaId, file));
  const stop = async () => {
    if (await sure({ title: `Stop sending ${i.name}?`, text: "What has gone up so far is thrown away. The file on your device stays where it is.", yes: "Stop it" })) await act(async () => { await uploader.cancel(i.mediaId); say(`${i.name} won't be sent.`); });
  };
  const pause = pauseOf(), href = i.button?.href;
  return (
    <div className="reel">
      {/* eslint-disable-next-line @next/next/no-img-element -- made on this device or served by our own route */}
      {picture && !broken ? <img src={picture} alt="" onError={() => setBroken(true)} /> : <span className="noprev" aria-hidden="true">Film</span>}
      <h2>{i.name}</h2>
      <div>
        <div className="w" role="progressbar" aria-label={`${i.name}, sent`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct(i)}><div className="strip" style={{ "--v": `${pct(i)}%` } as CSSProperties} /></div>
        <span className={i.phase === "failed" ? "bad" : ""}>{whose ? `${whose}. ` : ""}{story(i, guest)}</span>
      </div>
      <div className="row">
        {i.phase === "done" && !guest && <Link className="btn line" href={to("photo", i.mediaId)} aria-label={`Open ${i.name}`}>Open it</Link>}
        {i.phase === "uploading" && pause && <button className="btn" disabled={busy} aria-label={`Pause ${i.name}`} onClick={() => void act(() => pause(i.mediaId))}>Pause</button>}
        {i.phase === "paused" && <button className="btn" disabled={busy} aria-label={`Carry on with ${i.name}`} onClick={() => void again()}>Carry on</button>}
        {i.phase === "needs_file" && <PickFiles one label="Pick the file" disabled={busy} onPick={([p]) => void again(p.file)} />}
        {i.phase === "held" && <Link className="btn" href={to("table")}>To the table</Link>}
        {i.phase === "failed" && <>
          {href && !guest && <Link className="btn" href={href}>{i.button!.label}</Link>}
          {href?.endsWith("/storage") && !guest && <Link className="btn line" href={to("cleanup")}>Clean up</Link>}
          <button className={`btn${href && !guest ? " line" : ""}`} disabled={busy} onClick={() => void again()}>Try again</button>
        </>}
        {i.phase !== "done" && <button className="btn line" disabled={busy} aria-label={`Cancel ${i.name}`} onClick={() => void stop()}>Cancel</button>}
      </div>
    </div>
  );
}
