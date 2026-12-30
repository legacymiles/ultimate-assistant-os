"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { api } from "@/lib/images-videos/client";
import { size } from "@/lib/images-videos/format";
import type { RoomDetail } from "@/lib/images-videos/types";
import { asFailure, useKitchen } from "../shell/Kitchen";
import { Pic } from "../shell/parts";
import { Sheet } from "./Sheet";

/** Pick a clip that is already in the room and call it the next version. */
export function VersionSheet({ open, room, uploadHref, onClose, done }: { open: boolean; room: RoomDetail; uploadHref: string; onClose: () => void; done: (r: RoomDetail) => void }) {
  const { say } = useKitchen();
  const used = new Set(room.versionList.map((v) => v.file.id));
  const clips = room.footage.filter((f) => f.kind === "video").sort((a, b) => Number(used.has(a.id)) - Number(used.has(b.id)));
  const newest = room.versionList[0];
  const [media, setMedia] = useState(""), [cut, setCut] = useState(""), [note, setNote] = useState(""), [now, setNow] = useState(false);
  const [busy, setBusy] = useState(false), [wrong, setWrong] = useState<string | null>(null);
  useEffect(() => { if (open) { setMedia(clips.find((c) => !used.has(c.id))?.id ?? ""); setCut(newest?.cutName ?? "Main"); setNote(""); setNow(false); setWrong(null); } // eslint-disable-next-line react-hooks/exhaustive-deps -- filled once, each time it opens
  }, [open]);

  const go = async () => {
    if (!media) return setWrong("Pick a clip first.");
    setBusy(true); setWrong(null);
    try {
      const cutName = cut.trim() || "Main";
      let next = await api.post<RoomDetail>(`rooms/${room.id}/versions`, { mediaId: media, cutName, ...(note.trim() ? { note: note.trim() } : {}) });
      const fresh = next.versionList.filter((v) => v.cutName === cutName).sort((a, b) => b.number - a.number)[0];
      if (now && fresh) next = await api.patch<RoomDetail>(`rooms/${room.id}/versions`, { id: fresh.id, state: "shared" });
      done(next); onClose();
      say(now ? `Version ${fresh?.number} is up. ${room.name} can watch it now.` : `Version ${fresh?.number} is added. Only you can see it until you show ${room.name}.`);
    } catch (e) { setWrong(asFailure(e, "images-videos/rooms/version").message); } finally { setBusy(false); }
  };
  return (
    <Sheet open={open} title="Add a version" onClose={onClose}>
      {!clips.length ? (
        <><p>There&apos;s no video in this room yet. Add the finished cut first, then come back and pick it here.</p><div className="row"><Link className="btn" href={uploadHref}>Add videos</Link><button className="btn line" onClick={onClose}>Never mind</button></div></>
      ) : (
        <form noValidate onSubmit={(e) => { e.preventDefault(); void go(); }}>
          <fieldset style={{ border: 0, margin: 0, padding: 0 }}>
            <legend style={{ fontWeight: 800, marginTop: 12 }}>Which clip is it?</legend>
            <div className="pick">{clips.map((c) => <label key={c.id}><input type="radio" name="clip" checked={media === c.id} onChange={() => setMedia(c.id)} /><Pic file={c} alt="" /><span>{c.name}<br />{size(c.bytes)}{used.has(c.id) ? ", already a version" : ""}</span></label>)}</div>
          </fieldset>
          <p><label htmlFor="vc">Name of the piece</label><input id="vc" className="field" maxLength={80} value={cut} onChange={(e) => setCut(e.target.value)} /></p>
          <p><label htmlFor="vn">What changed? (they see this)</label><input id="vn" className="field" maxLength={300} placeholder="New colour, tighter ending" value={note} onChange={(e) => setNote(e.target.value)} /></p>
          <label className="tick"><input type="checkbox" checked={now} onChange={(e) => setNow(e.target.checked)} />Show {room.name} right away</label>
          {wrong && <span className="wrong" role="alert">{wrong}</span>}
          <div className="row" style={{ marginTop: 18 }}><button className="btn" disabled={busy}>{busy ? "Adding…" : "Add the version"}</button><button type="button" className="btn line" onClick={onClose}>Never mind</button></div>
        </form>
      )}
    </Sheet>
  );
}
