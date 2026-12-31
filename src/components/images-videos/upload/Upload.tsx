"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "@/lib/images-videos/client";
import { plural, size } from "@/lib/images-videos/format";
import type { DriveView, RoomDetail, RoomView, UploadView } from "@/lib/images-videos/types";
import { uploader, type UploadItem } from "@/lib/images-videos/upload";
import { useKitchen } from "../shell/Kitchen";
import { Blanks, Head, Oops, Rail, to, useLoad, type RailItem } from "../shell/parts";
import { Shell } from "../shell/Shell";
import { DropSpot } from "./DropSpot";
import { sendIn, type Picked } from "./intake";
import { PickFiles } from "./PickFiles";
import { pauseOf, Reels } from "./Reels";
import { isMoving, useUploads } from "./useUploads";

export function Upload() {
  return <Shell cloth="red"><Feeding /></Shell>;
}

function Feeding() {
  const { me, say, oops, sure } = useKitchen();
  const router = useRouter(), asked = useSearchParams().get("room");
  const rooms = useLoad<RoomView[]>("rooms"), drives = useLoad<DriveView[]>("drives"), before = useLoad<UploadView[]>("uploads");
  const open = rooms.data?.filter((r) => r.state === "open") ?? [];
  const room = open.find((r) => r.id === asked) ?? null;
  const detail = useLoad<RoomDetail>(room ? `rooms/${room.id}` : null);
  const items = useUploads();
  const [reading, setReading] = useState<{ at: number; of: number; name: string } | null>(null);
  const handled = useRef(new Set<string>());
  const [skipped, setSkipped] = useState<{ photos: string[]; other: string[] } | null>(null);

  const moving = items?.filter(isMoving) ?? [], held = items?.filter((i) => i.phase === "paused") ?? [];
  const finished = items?.filter((i) => i.phase === "done").length ?? 0;
  const all = !!items?.length && finished === items.length;
  // A finished file changes how full the Drives are.
  const { reload } = drives;
  useEffect(() => { if (finished) void reload(); }, [finished, reload]);

  const take = useCallback(async (picked: Picked[]) => {
    if (!picked.length) return say("There was nothing in that. Folders can't go in; pick the files inside.");
    if (asked && !room) return say("That room isn't open. Choose who it's for first.");
    setSkipped(null);
    try {
      const out = await sendIn(picked, room?.id ?? null, (at, name) => setReading(at < picked.length ? { at, of: picked.length, name } : null), before.data ?? []);
      if (out.photos.length || out.other.length) setSkipped(out);
    } catch (e) { setReading(null); oops(e, () => void take(picked)); }
  }, [asked, room, before.data, say, oops]);

  if (rooms.error && !rooms.data) return <Oops error={rooms.error} retry={() => void rooms.reload()} />;
  if (!rooms.data || !items) return <Blanks n={3} />;

  const pause = pauseOf(), next = drives.data?.find((d) => d.isNext) ?? null;
  // Once this page has had a file in hand, the older list from the server no longer speaks for it.
  for (const i of items) handled.current.add(i.mediaId);
  const lost = before.data?.filter((u) => !handled.current.has(u.mediaId)) ?? [];
  const some = items.length > 0 || lost.length > 0;
  // One carried on from another device doesn't say whose it is, so only claim "mine" when it's known.
  const whose = (i: UploadItem) => {
    const id = i.roomId ?? (detail.data?.footage.some((f) => f.id === i.mediaId) ? detail.data.id : null);
    if (id) return `For ${rooms.data!.find((r) => r.id === id)?.name ?? "a client"}`;
    return before.data?.some((u) => u.mediaId === i.mediaId) ? "" : "Just mine";
  };
  const free = next && next.limitBytes !== null ? next.limitBytes - (next.usedBytes ?? 0) : null;
  const rail: RailItem[] = [{ title: "Which Drive?", line: next ? `${next.name} is next${free === null ? "" : `, ${size(free)} free`}` : "It picks one with room", href: to("storage") }];
  if (moving.length && pause) rail.unshift({ title: "Pause it all", line: "Carry on later", onClick: () => { void (async () => { try { for (const i of moving) await pause(i.mediaId); say("Paused. Carry on whenever."); } catch (e) { oops(e); } })(); } });
  if (held.length) rail.unshift({ title: "Carry on with all", line: `${plural(held.length, "file")} waiting`, onClick: () => { void (async () => { try { for (const i of held) await uploader.resume(i.mediaId); } catch (e) { oops(e); } })(); } });

  const drop = async (u: UploadView) => {
    const gone = () => { before.setData((l) => l && l.filter((x) => x.id !== u.id)); say(`${u.name} won't be sent.`); };
    if (!(await sure({ title: `Forget ${u.name}?`, text: "What has gone up so far is thrown away. The file on your device stays where it is.", yes: "Forget it" }))) return;
    try { await api.del(`uploads/${u.id}`); gone(); } catch (e) {
      if ((e as { code?: string }).code === "not_found") return gone(); // already thrown away, which is what was asked for
      oops(e, () => void drop(u));
    }
  };
  const carry = async (u: UploadView, file: File) => {
    try { if (await uploader.resume(u.id, file)) say("That's the one. Carrying on."); else say("That's a different file. Pick the same one to carry on."); } catch (e) { oops(e, () => void carry(u, file)); }
  };

  return (
    <>
      <Head
        title={all ? "All in!" : "Feeding the film"}
        lead={all ? "Every one of them is in your Drive and checked against the original." : "Straight from here to your Drive. Keep this page open while it works. If it gets cut off, pick the same file and it carries on from there."}
        back={room ? { href: to("room", room.id), label: `${room.name}'s room` } : undefined}
      />
      <Rail page="upload" items={rail} />

      {me && !me.ready.drive ? (
        <section className="keep" role="alert"><span><b>Google Drive isn&apos;t switched on yet,</b> so there&apos;s nowhere to send film. Storage says what&apos;s needed.</span><Link className="btn" href={to("storage")}>See what&apos;s needed</Link></section>
      ) : drives.data && !next && (
        <section className="keep" role="alert">
          <span><b>{drives.data.length ? "Nothing has room right now." : "There's no Drive to send it to yet."}</b> {drives.data.length ? "One file can't be split across Drives, so it needs one with enough space." : "Connect a Google Drive first. Your film stays on your device until then."}</span>
          <div className="row"><Link className="btn" href={to("storage")}>Add a Drive</Link><Link className="btn line" href={to("cleanup")}>Clean up</Link></div>
        </section>
      )}
      {moving.length > 0 && <section className="keep" role="status"><span><b>Keep this page open.</b> {plural(moving.length, "file")} still going up. You can look around the Shoebox; just don&apos;t close the tab.</span></section>}
      {asked && !room && <section className="keep" role="alert"><span><b>That room isn&apos;t open.</b> It may have been put away. Choose who this is for below.</span><Link className="btn line" href={to("clients")}>All clients</Link></section>}

      <div className="row" style={{ marginBottom: 22 }}>
        <label htmlFor="to">For</label>
        <select id="to" className="field" style={{ width: "auto", maxWidth: "100%", color: "var(--ink)" }} value={room?.id ?? ""} onChange={(e) => router.replace(e.target.value ? `${to("upload")}?room=${e.target.value}` : to("upload"), { scroll: false })}>
          <option value="">Just me and the family</option>
          {open.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
        </select>
      </div>

      {skipped && (
        <section className="keep" role="alert">
          <span>{skipped.photos.length > 0 && <><b>{plural(skipped.photos.length, "photo")} left out.</b> Family photos get sorted into piles, so they go in through Add photos. </>}{skipped.other.length > 0 && <><b>Not film: {skipped.other.slice(0, 3).join(", ")}{skipped.other.length > 3 ? ` and ${skipped.other.length - 3} more` : ""}.</b> Only videos and pictures go in here.</>}</span>
          <div className="row">{skipped.photos.length > 0 && <Link className="btn" href={to("add")}>Add photos</Link>}<button className="btn line" onClick={() => setSkipped(null)}>Okay</button></div>
        </section>
      )}

      <div data-standout data-component="port of @aceternity/file-upload">
        {some && (
          <div className="reels">
            <Reels items={items} films={detail.data?.footage ?? []} name={whose} />
            {lost.map((u) => (
              <div className="reel" key={u.id}>
                <span className="noprev" aria-hidden="true">Film</span>
                <h2>{u.name}</h2>
                <div>
                  <div className="w" role="progressbar" aria-label={`${u.name}, sent`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.floor((u.bytesConfirmed / u.bytesTotal) * 100)}><div className="strip" style={{ "--v": `${(u.bytesConfirmed / u.bytesTotal) * 100}%` } as React.CSSProperties} /></div>
                  <span>Cut off at {Math.floor((u.bytesConfirmed / u.bytesTotal) * 100)}% of {size(u.bytesTotal)}. Pick the same file to carry on.</span>
                </div>
                <div className="row"><PickFiles one label="Pick the file" onPick={([p]) => void carry(u, p.file)} /><button className="btn line" aria-label={`Forget ${u.name}`} onClick={() => void drop(u)}>Forget it</button></div>
              </div>
            ))}
          </div>
        )}
        <DropSpot onDrop={(p) => void take(p)}>
          <h2>{reading ? `Having a look at ${reading.name}` : `Drop ${some ? "more" : "videos"} here`}</h2>
          <p role="status">{reading ? `${reading.at + 1} of ${reading.of}. Taking a small picture, then it goes up.` : `As many as you like, any size. ${room ? `They go in ${room.name}'s room, where only you and ${room.name} can see them.` : "They go to your own Drive. Nobody else sees them."}`}</p>
          <PickFiles label={some ? "Add more videos" : "Pick videos"} primary={!some} line={some} disabled={!!reading} onPick={(p) => void take(p)} />
        </DropSpot>
      </div>
      {some && <div className="row"><Link className="btn" data-primary href={room ? to("room", room.id) : to("find")}>{room ? `Open ${room.name}'s room` : "Find what I sent"}</Link></div>}
    </>
  );
}
