"use client";

// "Where is it?" Reads the ledger and asks Drive on demand. Not being able to
// ask is never shown as the file being gone.

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { api } from "@/lib/images-videos/client";
import { ago, size } from "@/lib/images-videos/format";
import type { FileDetail, FileView, Receipt } from "@/lib/images-videos/types";
import { uploader, type UploadItem } from "@/lib/images-videos/upload";
import { useKitchen } from "../shell/Kitchen";
import { to } from "../shell/parts";

const CONNECT = "/api/images-videos/drive/connect?back=storage";
const safeFrom = (r: Receipt): FileView["safe"] => (r.state === "verified" ? "checked" : r.state === "uploaded" ? "in_drive" : "problem");

export function ReceiptCard({ file, onChange, reload }: { file: FileDetail; onChange: (p: Partial<FileDetail>) => void; reload: () => Promise<void> }) {
  const { say, oops, me } = useKitchen();
  const [busy, setBusy] = useState("");
  const [sending, setSending] = useState<UploadItem | null>(null);
  const pick = useRef<HTMLInputElement>(null);
  const r = file.receipt;
  const thing = file.kind === "video" ? "video" : "photo";

  const seen = useRef("");
  useEffect(() => uploader.subscribe((items) => {
    const mine = items.find((i) => i.mediaId === file.id) ?? null;
    setSending(mine);
    if (mine?.phase === "done" && seen.current !== "done") void reload();
    seen.current = mine?.phase ?? "";
  }), [file.id, reload]);

  const check = useCallback(async (restore = false) => {
    setBusy(restore ? "restore" : "check");
    try {
      const now = await api.post<Receipt>(`files/${file.id}/check`, restore ? { restore: true } : {});
      onChange({ receipt: now, safe: safeFrom(now) });
      say(now.state === "verified" ? (restore ? "It's back, and it matches the original." : "Just asked Drive. It's there and it matches.") : now.state === "missing" ? (restore ? "It wasn't in Drive's bin either." : "Drive says it isn't there.") : "Asked. Here's what Drive said.");
    } catch (e) { oops(e, () => void check(restore)); } finally { setBusy(""); }
  }, [file.id, onChange, say, oops]);

  const putBack = async (f: File | undefined) => {
    if (!f) return;
    if (f.size !== file.bytes) return say(`That's a different file. The one we want is ${file.name}, ${size(file.bytes)}.`);
    setBusy("put");
    try { await uploader.add([{ file: f, mediaId: file.id }]); say("Got it. It's on its way back to Drive."); } catch (e) { oops(e); } finally { setBusy(""); }
  };

  const Check = ({ label = "Check now" }: { label?: string }) => <button type="button" className="btn line" disabled={!!busy} onClick={() => void check()}>{busy === "check" ? "Asking Drive…" : label}</button>;
  const Again = (
    <>
      <button type="button" className="btn line" disabled={!!busy} onClick={() => pick.current?.click()}>{busy === "put" ? "Reading it…" : "Put back from this device"}</button>
      <input ref={pick} type="file" hidden aria-label="Choose the original file" onChange={(e) => { void putBack(e.target.files?.[0]); e.target.value = ""; }} />
    </>
  );
  const moving = sending && ["queued", "uploading", "checking"].includes(sending.phase);
  const progress = moving && <li><div role="status"><b>{sending.phase === "checking" ? "Checking it landed right" : `Sending: ${Math.round((sending.sent / Math.max(1, sending.bytes)) * 100)}%`}</b>{size(sending.sent)} of {size(sending.bytes)}{sending.driveName ? ` to ${sending.driveName}` : ""}</div></li>;
  const stuck = sending && !moving && sending.error && <div className="bad" role="alert"><b>The upload stopped</b><p>{sending.error}</p></div>;

  if (!r) {
    const what: Record<FileView["safe"], [string, string, ReactNode]> = {
      waiting: ["Not in Drive yet", "It goes to your Drive as soon as you keep its pile.", <Link key="t" className="btn line" href={to("table")}>Go to the table</Link>],
      uploading: ["On its way to Drive", `Your ${thing} goes up while the device that has it is open.`, <>{Again}<Link key="s" className="btn line" href={to("storage")}>See uploads</Link></>],
      problem: ["The upload stopped", "It didn't make it to Drive. Send it again from the device that has it.", <>{Again}<Link key="s" className="btn line" href={to("storage")}>See uploads</Link></>],
      in_drive: ["In Drive", "The receipt isn't here yet.", <button key="r" type="button" className="btn line" onClick={() => void reload()}>Look again</button>],
      checked: ["In Drive", "The receipt isn't here yet.", <button key="r" type="button" className="btn line" onClick={() => void reload()}>Look again</button>],
    };
    const [title, line, buttons] = what[file.safe];
    return (
      <section className="rec" id="iv-where"><h2>Where is it?</h2>
        <ul className="lines"><li><div><b>{title}</b>{line}</div></li><li><div><b>{size(file.bytes)}</b>The original, as your device counts it</div></li>{progress}</ul>
        {stuck}{!moving && <div className="row">{buttons}</div>}
      </section>
    );
  }

  const signedOut = r.state === "unreachable" && /sign(ed)? in|signed out|disconnected/i.test(r.error ?? "");
  const inBin = r.state === "missing" && /\bbin\b/i.test(r.error ?? "");
  const last = r.checkedAt ? `Checked ${ago(r.checkedAt)}` : "Not checked yet";
  const bad: ReactNode =
    r.state === "missing" ? <><b>{inBin ? "It's in Drive's bin" : "Drive doesn't have this any more"}</b><p>{inBin ? "Somebody binned it in Google Drive. We can lift it back out." : "It may still be in Drive's bin, or on the device it came from."}</p><div className="row"><button type="button" className="btn" disabled={!!busy} onClick={() => void check(true)}>{busy === "restore" ? "Lifting it out…" : "Restore from the bin"}</button>{Again}<Check label="Look again" /></div></>
    : r.state === "mismatch" ? <><b>The copy in Drive is different</b><p>It doesn&apos;t match the original any more, so we don&apos;t call it safe.</p><div className="row"><Check label="Look again" />{Again}</div></>
    : signedOut ? <><b>Sign in to {r.driveName} again</b><p>Google wants to see you. The {thing} isn&apos;t lost, we just can&apos;t ask about it.</p><div className="row"><a className="btn" href={CONNECT}>Reconnect</a><Check label="Look again" /></div></>
    : r.state === "unreachable" ? <><b>Drive didn&apos;t answer</b><p>That&apos;s not the same as lost. {r.error ?? "Give it a minute."}</p><div className="row"><Check label="Look again" /></div></>
    : null;

  return (
    <section className="rec" id="iv-where"><h2>Where is it?</h2>
      {bad && <div className="bad" role="alert">{bad}</div>}
      {stuck}
      <ul className="lines">
        <li><div><b>{r.driveName}</b>{r.folderPath}</div></li>
        <li><div><b>{last}</b>{r.state === "verified" ? "The Drive copy matches the original" : r.state === "uploaded" ? "It's in Drive. We haven't compared it with the original yet" : "Last time we asked, it wasn't right"}</div></li>
        <li><div><b>{size(r.bytes)} in Drive</b>Only a small preview is on this website</div></li>
        {progress}
      </ul>
      <div className="row">
        {!bad && <Check />}
        {!me?.sample && r.state !== "missing" && <a className="btn line" href={r.openUrl} target="_blank" rel="noreferrer">Open in Drive</a>}
        <Link className="back" href={to("storage")}>See this Drive</Link>
      </div>
      {me?.sample && <p style={{ fontSize: 16, marginTop: 8 }}>A real photo gets an Open in Drive button here too.</p>}
    </section>
  );
}
