"use client";

// ---------------------------------------------------------------------------
// The video library: a wall of every video, hung at its own shape.
//
// Rest on one and it plays, muted, in place; only one plays at a time. Filters
// count what they would really show. Nothing here is filed by hand: renders
// arrive from Create, and a dropped file is checked by playing it first.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type DragEvent } from "react";
import { useBoardState } from "@/components/social-personas/useBoard";
import { PLATFORM_NAME } from "@/lib/social-personas/types";
import { importVideo, loadHub, playableUrl, useHub } from "@/lib/video-hub/client";
import { filterLibrary, NO_FILTER, videoViews, type LibraryFilter, type VideoView } from "@/lib/video-hub/library";
import { PLAN_STATUSES } from "@/lib/video-hub/plan";
import { Icon } from "../icons";
import { DraftSheet } from "./DraftSheet";
import { lengthText, LibrarySheet } from "./LibrarySheet";
import { Btn, Chips, Empty, Field, hueStyle, Poster, Seg, Sheet, StateChip, type PageProps } from "./ui";
import "./library.css";

type Group = "all" | "channel" | "type" | "date";
type Dim = "type" | "channelId" | "accountId" | "state" | "source";

const GROUPS: { id: Group; label: string }[] = [
  { id: "all", label: "All" },
  { id: "channel", label: "By channel" },
  { id: "type", label: "By type" },
  { id: "date", label: "By date" },
];
const SORTS: { id: LibraryFilter["sort"]; label: string }[] = [
  { id: "newest", label: "Newest first" },
  { id: "oldest", label: "Oldest first" },
  { id: "name", label: "By name" },
];
const DIM_LABEL: Record<Dim, string> = { type: "Content type", channelId: "Channel", accountId: "Posting profile", state: "Publishing status", source: "Source" };
const DIMS = Object.keys(DIM_LABEL) as Dim[];
const PAGE = 96;
const PREF = "vh.library.v1";
const VIDEO_TYPES = "video/mp4,video/quicktime,video/webm";

function readPref(): { filter: LibraryFilter; group: Group } {
  try {
    const p = JSON.parse(localStorage.getItem(PREF) ?? "{}") as { filter?: Partial<LibraryFilter>; group?: Group };
    const filter = { ...NO_FILTER };
    for (const k of [...DIMS, "sort"] as const) if (typeof p.filter?.[k] === "string") Object.assign(filter, { [k]: p.filter[k] });
    if (!SORTS.some((s) => s.id === filter.sort)) filter.sort = "newest";
    return { filter, group: GROUPS.some((g) => g.id === p.group) ? p.group! : "all" };
  } catch {
    return { filter: NO_FILTER, group: "all" };
  }
}

const hasFiles = (e: DragEvent) => [...e.dataTransfer.types].includes("Files");

/** A clip's own shape, kept inside what a wall can hang. */
const ratioOf = (v: VideoView["video"]) => (v.width && v.height ? Math.min(2.39, Math.max(0.5, v.width / v.height)) : 1);

export function LibraryPage({ flash, go, focus, clearFocus }: PageProps) {
  const { board, loaded: boardLoaded } = useBoardState();
  const videos = useHub((s) => s.videos);
  const loaded = useHub((s) => s.loaded);
  const error = useHub((s) => s.error);
  const storage = useHub((s) => s.storage);
  const filing = useHub((s) => s.filing);

  const [pref] = useState(readPref);
  const [filter, setFilter] = useState<LibraryFilter>(pref.filter);
  const [group, setGroup] = useState<Group>(pref.group);
  const [limit, setLimit] = useState(PAGE);
  const [openId, setOpenId] = useState<string | null>(null);
  const [draft, setDraft] = useState<{ personaId: string; draftId: string } | null>(null);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [adding, setAdding] = useState<File[] | null>(null);
  const [dropping, setDropping] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const preview = usePreview();

  useEffect(() => {
    try {
      localStorage.setItem(PREF, JSON.stringify({ filter: { ...filter, q: "" }, group }));
    } catch {
      // Blocked storage only means the filters aren't remembered.
    }
  }, [filter, group]);

  const views = useMemo(() => videoViews(videos, board), [videos, board]);
  const shown = useMemo(() => filterLibrary(views, filter), [views, filter]);
  const set = useCallback((patch: Partial<LibraryFilter>) => {
    setFilter((f) => ({ ...f, ...patch }));
    setLimit(PAGE);
  }, []);

  useEffect(() => {
    if (!focus || !loaded) return;
    if (videos.some((v) => v.id === focus)) setOpenId(focus);
    clearFocus();
  }, [focus, loaded, videos, clearFocus]);

  // --- filters, each option counted against everything else that is on ------------
  const options = useMemo(() => {
    const count = (patch: Partial<LibraryFilter>) => filterLibrary(views, { ...filter, ...patch }).length;
    const types = [...new Set(views.filter((v) => v.video.source !== "test" || filter.source === "test").map((v) => v.video.contentType))].sort((a, b) => a.localeCompare(b));
    const accounts = board.personas.flatMap((p) => p.accounts.map((a) => ({ id: a.id, label: `${PLATFORM_NAME[a.platform]} ${a.handle ? `@${a.handle.replace(/^@/, "")}` : ""}`.trim() + `, ${p.name}` })));
    const raw: Record<Dim, { id: string; label: string }[]> = {
      type: [{ id: "all", label: "Every type" }, ...types.map((t) => ({ id: t, label: t }))],
      channelId: [{ id: "all", label: "Every channel" }, ...board.personas.map((p) => ({ id: p.id, label: p.name })), { id: "none", label: "No channel" }],
      accountId: [{ id: "all", label: "Every profile" }, ...accounts],
      state: [{ id: "all", label: "Any status" }, { id: "unplanned", label: "Not planned" }, ...PLAN_STATUSES.map((s) => ({ id: s.id as string, label: s.label }))],
      source: [{ id: "all", label: "Everything but tests" }, { id: "studio", label: "Made here" }, { id: "upload", label: "Added" }, { id: "test", label: "Test clips" }],
    };
    return Object.fromEntries(DIMS.map((d) => [d, raw[d].map((o) => ({ ...o, count: count({ [d]: o.id } as Partial<LibraryFilter>) }))])) as Record<Dim, { id: string; label: string; count: number }[]>;
  }, [views, filter, board.personas]);

  const active = DIMS.filter((d) => filter[d] !== "all").map((d) => ({ dim: d, label: options[d].find((o) => o.id === filter[d])?.label ?? "No longer there" }));
  const anyFilter = active.length > 0 || filter.q.trim() !== "";
  const clear = () => set({ ...NO_FILTER, sort: filter.sort });

  const groups = useMemo(() => {
    if (group === "all") return [{ key: "all", label: "", hue: undefined as number | undefined, list: shown }];
    const m = new Map<string, { key: string; label: string; hue: number | undefined; list: VideoView[] }>();
    for (const v of shown) {
      const when = new Date(v.video.createdAt);
      const key = group === "channel" ? (v.persona?.id ?? "") : group === "type" ? v.video.contentType : `${when.getFullYear()}-${String(when.getMonth() + 1).padStart(2, "0")}`;
      const label = group === "channel" ? (v.persona?.name ?? "No channel") : group === "type" ? v.video.contentType : when.toLocaleDateString([], { month: "long", year: "numeric" });
      const g = m.get(key) ?? { key, label, hue: group === "channel" ? v.persona?.hue : undefined, list: [] };
      g.list.push(v);
      m.set(key, g);
    }
    const out = [...m.values()];
    if (group === "date") return out.sort((a, b) => (filter.sort === "oldest" ? a.key.localeCompare(b.key) : b.key.localeCompare(a.key)));
    // Unfiled goes last, wherever it would sort.
    return out.sort((a, b) => Number(a.key === "") - Number(b.key === "") || a.label.localeCompare(b.label));
  }, [shown, group, filter.sort]);

  const types = useMemo(() => [...new Set(views.map((v) => v.video.contentType))].sort(), [views]);
  const open = openId ? views.find((v) => v.video.id === openId) : undefined;
  const real = views.filter((v) => v.video.source !== "test").length;

  // --- adding files ------------------------------------------------------------------
  const offer = (list: FileList | File[] | null) => {
    const files = [...(list ?? [])];
    if (files.length) setAdding(files);
  };
  const sheetOpen = Boolean(open || draft || adding || filtersOpen);
  const dropProps = {
    onDragOver: (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = "copy";
      if (sheetOpen) e.dataTransfer.dropEffect = "none";
      else if (!dropping) setDropping(true);
    },
    onDragLeave: (e: DragEvent<HTMLElement>) => {
      if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDropping(false);
    },
    onDrop: (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      setDropping(false);
      if (!sheetOpen) offer(e.dataTransfer.files);
    },
  };

  if (!loaded || !boardLoaded) {
    return (
      <div className="vh-page" aria-busy="true" aria-label="Loading the library">
        <div className="vh-skel lb-skel-h" />
        <div className="vh-skel lb-skel-b" />
        <div className="lb-wall" aria-hidden>
          {[1.78, 0.56, 0.56, 1, 1.78, 0.56, 1.78, 1, 0.56].map((r, i) => (
            <span key={i} className="vh-skel lb-tile" style={{ ["--r" as string]: r }} />
          ))}
        </div>
      </div>
    );
  }

  const retry = async () => {
    setRetrying(true);
    await loadHub();
    setRetrying(false);
  };

  const selects = (
    <>
      {DIMS.map((d) => (
        <label key={d} className="lb-sel">
          <span>{DIM_LABEL[d]}</span>
          <select className="vh-input" value={options[d].some((o) => o.id === filter[d]) ? filter[d] : "all"} onChange={(e) => set({ [d]: e.target.value } as Partial<LibraryFilter>)}>
            {options[d].map((o) => (
              <option key={o.id} value={o.id}>
                {`${o.label} (${o.count})`}
              </option>
            ))}
          </select>
        </label>
      ))}
    </>
  );

  let room = limit;

  return (
    <div className="vh-page lb" {...dropProps}>
      <header className="vh-head">
        <div className="lb-head-t">
          <h1>
            Everything you've <em>made</em>
          </h1>
          <p className="vh-sub">{real === 0 ? "No videos yet." : `${real} ${real === 1 ? "video" : "videos"}${shown.length === real && !anyFilter ? "" : `, ${shown.length} showing`}.`}</p>
        </div>
        <div className="vh-row vh-end">
          <Btn tone="hot" onClick={() => setAdding([])}>
            <Icon.Upload width={14} height={14} /> Add video
          </Btn>
        </div>
      </header>

      {error && (
        <p className="vh-note is-bad lb-gap" role="alert">
          {views.length ? "The library couldn't be refreshed. This is what was read last." : "The library couldn't be read, so nothing is shown. Your videos are safe."}
          <Btn size="sm" disabled={retrying} onClick={() => void retry()}>
            {retrying ? "Trying" : "Retry"}
          </Btn>
        </p>
      )}
      {!storage && real > 0 && videos.some((v) => v.source !== "test" && !v.mediaKey) && <p className="vh-note lb-gap">Cloud storage isn't set up, so some videos stay on the device that made them and can't be posted from here.</p>}

      <div aria-live="polite">
        {filing && (
          <div className="lb-filing">
            <span>{`Storing "${filing.title}"`}</span>
            <span className="lb-meter" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(filing.progress * 100)} aria-label={`Storing ${filing.title}`}>
              <i style={{ transform: `scaleX(${filing.progress})` }} />
            </span>
            <span className="vh-num">{`${Math.round(filing.progress * 100)}%`}</span>
          </div>
        )}
      </div>

      {views.length > 0 && (
        <>
          <div className="lb-bar">
            <label className="vh-search lb-search">
              <Icon.Search width={15} height={15} />
              <input type="search" value={filter.q} placeholder="Search names, prompts, tags, styles" aria-label="Search the library" onChange={(e) => set({ q: e.target.value })} />
            </label>
            <Btn className="lb-fbtn" onClick={() => setFiltersOpen(true)}>
              <Icon.Settings width={14} height={14} /> Filters{active.length ? ` (${active.length})` : ""}
            </Btn>
            <select className="vh-input lb-sort" aria-label="Sort" value={filter.sort} onChange={(e) => set({ sort: e.target.value as LibraryFilter["sort"] })}>
              {SORTS.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>
            <div className="lb-group">
              <Seg label="Group" value={group} options={GROUPS} onChange={setGroup} />
            </div>
          </div>
          <div className="lb-sels">{selects}</div>
          {anyFilter && (
            <div className="lb-active" aria-label="Active filters">
              {filter.q.trim() && (
                <button type="button" className="lb-x" aria-label={`Remove search ${filter.q}`} onClick={() => set({ q: "" })}>
                  {`"${filter.q.trim()}"`} <Icon.Close width={12} height={12} />
                </button>
              )}
              {active.map((a) => (
                <button key={a.dim} type="button" className="lb-x" aria-label={`Remove filter ${DIM_LABEL[a.dim]}: ${a.label}`} onClick={() => set({ [a.dim]: "all" } as Partial<LibraryFilter>)}>
                  <span>{DIM_LABEL[a.dim]}</span> {a.label} <Icon.Close width={12} height={12} />
                </button>
              ))}
              <Btn size="sm" tone="ghost" onClick={clear}>
                Clear all
              </Btn>
              <span className="vh-mut" aria-live="polite">{`${shown.length} ${shown.length === 1 ? "video" : "videos"}`}</span>
            </div>
          )}
        </>
      )}

      {!views.length ? (
        !error && (
          <Empty
            title="Your videos file themselves here"
            action={
              <div className="vh-row">
                <Btn tone="hot" onClick={() => go("create")}>
                  Make a video
                </Btn>
                <Btn onClick={() => setAdding([])}>Add one you have</Btn>
              </div>
            }
          >
            Anything you make in Create lands here by itself when it finishes, with the channel, workflow and prompt it was made from. You can also drop in an MP4, MOV or WebM.
          </Empty>
        )
      ) : !shown.length ? (
        <Empty title="Nothing matches" action={anyFilter ? <Btn onClick={clear}>Clear the filters</Btn> : <Btn onClick={() => set({ source: "test" })}>Show test clips</Btn>}>
          {anyFilter ? "No video fits every filter that's on." : "Only registry test clips are here so far. Videos you make in Create join them by themselves."}
        </Empty>
      ) : (
        <div className="lb-walls" data-standout="poster wall">
          {groups.map((g) => {
            if (room <= 0) return null;
            const list = g.list.slice(0, room);
            room -= list.length;
            return (
              <section key={g.key || "none"} className="lb-sec" aria-label={g.label || "All videos"}>
                {g.label && (
                  <h2 style={g.hue === undefined ? undefined : hueStyle(g.hue)}>
                    {g.hue !== undefined && <i aria-hidden />}
                    {g.label} <span className="vh-num">{g.list.length}</span>
                  </h2>
                )}
                <Wall list={list} preview={preview} onOpen={setOpenId} />
              </section>
            );
          })}
          {shown.length > limit && (
            <div className="lb-more">
              <Btn onClick={() => setLimit((n) => n + PAGE)}>{`Show ${Math.min(PAGE, shown.length - limit)} more`}</Btn>
              <span className="vh-mut vh-num">{`${limit} of ${shown.length}`}</span>
            </div>
          )}
        </div>
      )}

      {dropping && (
        <div className="lb-drop" aria-hidden>
          <span>
            <Icon.Upload width={26} height={26} />
            Let go to add to the library
          </span>
        </div>
      )}

      {open && !draft && (
        <LibrarySheet
          key={open.video.id}
          view={open}
          types={types}
          flash={flash}
          go={go}
          onClose={() => setOpenId(null)}
          onOpenDraft={(personaId, draftId) => {
            setOpenId(null);
            setDraft({ personaId, draftId });
          }}
        />
      )}
      {draft && <DraftSheet key={draft.draftId} {...draft} flash={flash} go={go} onClose={() => setDraft(null)} />}
      {filtersOpen && (
        <Sheet
          title="Filters"
          onClose={() => setFiltersOpen(false)}
          footer={
            <>
              <Btn tone="ghost" disabled={!anyFilter} onClick={clear}>
                Clear all
              </Btn>
              <span style={{ flex: 1 }} />
              <Btn tone="hot" onClick={() => setFiltersOpen(false)}>
                {`Show ${shown.length}`}
              </Btn>
            </>
          }
        >
          <div className="lb-fsheet">{selects}</div>
        </Sheet>
      )}
      {adding && (
        <AddSheet
          first={adding}
          channel={board.personas.some((p) => p.id === filter.channelId) ? filter.channelId : ""}
          flash={flash}
          onClose={() => setAdding(null)}
          onOpen={(id) => {
            setAdding(null);
            setOpenId(id);
          }}
        />
      )}
    </div>
  );
}

// --- the wall -------------------------------------------------------------------

interface Preview {
  playing: { id: string; url: string } | null;
  enter: (v: VideoView["video"]) => void;
  leave: () => void;
}

/** One clip at a time, after a short rest on it; its blob URL goes back as soon as it stops. */
function usePreview(): Preview {
  const [playing, setPlaying] = useState<Preview["playing"]>(null);
  const url = useRef<string | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const want = useRef(0);

  const stop = useCallback(() => {
    want.current += 1;
    window.clearTimeout(timer.current);
    if (url.current?.startsWith("blob:")) URL.revokeObjectURL(url.current);
    url.current = null;
    setPlaying(null);
  }, []);
  const enter = useCallback(
    (v: VideoView["video"]) => {
      stop();
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      const mine = want.current;
      timer.current = window.setTimeout(() => {
        void playableUrl(v).then((u) => {
          if (!u) return;
          if (mine !== want.current) {
            if (u.startsWith("blob:")) URL.revokeObjectURL(u);
            return;
          }
          url.current = u;
          setPlaying({ id: v.id, url: u });
        });
      }, 250);
    },
    [stop],
  );
  useEffect(() => {
    const hide = () => document.visibilityState === "hidden" && stop();
    document.addEventListener("visibilitychange", hide);
    return () => {
      document.removeEventListener("visibilitychange", hide);
      stop();
    };
  }, [stop]);
  return useMemo(() => ({ playing, enter, leave: stop }), [playing, enter, stop]);
}

const GAP = 10;

/**
 * Hang clips in rows that fill the width, every clip at its own shape. A row
 * closes at whichever count keeps it nearest the height asked for; the last
 * row keeps that height rather than being blown up to fill.
 */
function hang(ratios: number[], width: number, target: number): { w: number; h: number }[] {
  const out: { w: number; h: number }[] = [];
  const heightOf = (row: number[]) => (width - GAP * (row.length - 1)) / row.reduce((a, b) => a + b, 0);
  const close = (row: number[], h: number) => row.forEach((r) => out.push({ w: Math.min(width, Math.floor(r * h * 100) / 100), h }));
  let row: number[] = [];
  for (const r of ratios) {
    const grown = [...row, r];
    if (heightOf(grown) > target) {
      row = grown;
      continue;
    }
    // Past the target: keep this one only if that lands nearer than leaving it out.
    if (!row.length || target - heightOf(grown) <= heightOf(row) - target) {
      close(grown, heightOf(grown));
      row = [];
    } else {
      close(row, heightOf(row));
      row = [r];
      if (heightOf(row) <= target) {
        close(row, heightOf(row));
        row = [];
      }
    }
  }
  if (row.length) close(row, Math.min(heightOf(row), target));
  return out;
}

function Wall({ list, preview, onOpen }: { list: VideoView[]; preview: Preview; onOpen: (id: string) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    setWidth(Math.floor(el.clientWidth));
    const ro = new ResizeObserver(() => setWidth(Math.floor(el.clientWidth)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const sizes = useMemo(() => (width ? hang(list.map((v) => ratioOf(v.video)), width, width < 560 ? 272 : width < 900 ? 244 : 300) : []), [list, width]);
  return (
    <div ref={box} className="lb-wall">
      {list.map((v, i) => (
        <Tile key={v.video.id} v={v} size={sizes[i]} preview={preview} onOpen={() => onOpen(v.video.id)} />
      ))}
    </div>
  );
}

function Tile({ v, size, preview, onOpen }: { v: VideoView; size?: { w: number; h: number }; preview: Preview; onOpen: () => void }) {
  const { video, persona } = v;
  const len = lengthText(video.durationSec);
  const on = preview.playing?.id === video.id ? preview.playing.url : null;
  const [live, setLive] = useState(false);
  const bar = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!on) setLive(false);
  }, [on]);
  const style: CSSProperties = { ["--r" as string]: ratioOf(video), ...(size ? { width: size.w, height: size.h } : {}), ...hueStyle(persona?.hue ?? 190) };
  const label = [video.title, persona?.name ?? "no channel", v.stateLabel, len ? `${len} long` : "", "Open"].filter(Boolean).join(". ");
  return (
    <button
      type="button"
      className={`lb-tile ${live ? "is-live" : ""} ${video.width && video.height && video.width < video.height ? "is-tall" : ""}`}
      style={style}
      aria-label={label}
      onClick={() => {
        preview.leave();
        onOpen();
      }}
      onPointerEnter={(e) => e.pointerType === "mouse" && preview.enter(video)}
      onPointerLeave={(e) => e.pointerType === "mouse" && preview.leave()}
      onFocus={(e) => e.currentTarget.matches(":focus-visible") && preview.enter(video)}
      onBlur={() => preview.leave()}
    >
      <Poster video={video} className="lb-p" />
      {on && (
        <video
          src={on}
          muted
          loop
          playsInline
          autoPlay
          aria-hidden
          tabIndex={-1}
          onPlaying={() => setLive(true)}
          onError={() => preview.leave()}
          onTimeUpdate={(e) => {
            const el = e.currentTarget;
            if (bar.current && el.duration) bar.current.style.transform = `scaleX(${el.currentTime / el.duration})`;
          }}
        />
      )}
      {len && <span className="lb-len vh-num">{len}</span>}
      <span className="lb-cap">
        <b>{video.title}</b>
        <span className="lb-meta">
          {persona && (
            <span className="lb-chn">
              <i aria-hidden />
              {persona.name}
            </span>
          )}
          <StateChip state={v.state} label={v.stateLabel} />
        </span>
      </span>
      {on && <i ref={bar} className="lb-scrub" aria-hidden />}
    </button>
  );
}

// --- adding ---------------------------------------------------------------------

type Added = { state: "wait" | "going" | "ok" | "bad"; text?: string; id?: string };

function AddSheet({ first, channel, flash, onClose, onOpen }: { first: File[]; channel: string; flash: PageProps["flash"]; onClose: () => void; onOpen: (id: string) => void }) {
  const { board } = useBoardState();
  const filing = useHub((s) => s.filing);
  const [files, setFiles] = useState<File[]>(first);
  const [to, setTo] = useState(channel);
  const [out, setOut] = useState<Added[]>([]);
  const [phase, setPhase] = useState<"pick" | "going" | "done">("pick");
  const [hot, setHot] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  const more = (list: FileList | null) => {
    const add = [...(list ?? [])].filter((f) => !files.some((x) => x.name === f.name && x.size === f.size && x.lastModified === f.lastModified));
    if (add.length) setFiles((x) => [...x, ...add]);
  };
  const go = async () => {
    setPhase("going");
    const res: Added[] = files.map(() => ({ state: "wait" }));
    setOut([...res]);
    for (let i = 0; i < files.length; i++) {
      res[i] = { state: "going" };
      setOut([...res]);
      const r = await importVideo(files[i], { channelId: to || null }).catch(() => ({ ok: false as const, error: "That file couldn't be read. Try again." }));
      res[i] = r.ok ? { state: "ok", id: r.data.id, text: r.data.mediaKey ? "Added, and on every device" : "Added on this device" } : { state: "bad", text: r.error };
      setOut([...res]);
    }
    setPhase("done");
    const good = res.filter((x) => x.state === "ok").length;
    flash(good === res.length ? (good === 1 ? "The video is in the library." : `${good} videos are in the library.`) : `${good} of ${res.length} were added.`, good < res.length);
  };

  return (
    <Sheet
      title="Add video"
      onClose={onClose}
      footer={
        <>
          <span className="vh-mut lb-foot-t" aria-live="polite">
            {phase === "going" ? (filing ? `Storing ${Math.round(filing.progress * 100)}%` : "Checking the file plays") : ""}
          </span>
          <span style={{ flex: 1 }} />
          {phase === "done" ? (
            <Btn tone="hot" onClick={onClose}>
              Done
            </Btn>
          ) : (
            <Btn tone="hot" disabled={!files.length || phase === "going"} onClick={() => void go()}>
              {phase === "going" ? "Adding" : files.length > 1 ? `Add ${files.length} videos` : "Add it"}
            </Btn>
          )}
        </>
      }
    >
      {phase === "pick" && (
        <div
          className={`lb-dropbox ${hot ? "is-hot" : ""}`}
          onDragOver={(e) => {
            if (!hasFiles(e)) return;
            e.preventDefault();
            e.stopPropagation();
            setHot(true);
          }}
          onDragLeave={() => setHot(false)}
          onDrop={(e) => {
            if (!hasFiles(e)) return;
            e.preventDefault();
            e.stopPropagation();
            setHot(false);
            more(e.dataTransfer.files);
          }}
        >
          <p>Drop MP4, MOV or WebM files here. Each one is played once to check it works before it's added.</p>
          <Btn onClick={() => input.current?.click()}>
            <Icon.Upload width={14} height={14} /> Choose files
          </Btn>
          <input
            ref={input}
            type="file"
            accept={VIDEO_TYPES}
            multiple
            hidden
            onChange={(e) => {
              more(e.target.files);
              e.target.value = "";
            }}
          />
        </div>
      )}
      {files.length > 0 && (
        <ul className="lb-files">
          {files.map((f, i) => {
            const o = out[i];
            return (
              <li key={`${f.name}${f.size}${f.lastModified}`} className={o ? `is-${o.state}` : ""}>
                <span>
                  <b>{f.name}</b>
                  <small aria-live="polite">{o ? (o.state === "wait" ? "Waiting" : o.state === "going" ? "Adding" : o.text) : `${(f.size / 1_048_576).toFixed(1)} MB`}</small>
                </span>
                {phase === "pick" && (
                  <button type="button" className="vh-icon" aria-label={`Leave out ${f.name}`} title="Leave it out" onClick={() => setFiles((x) => x.filter((_, j) => j !== i))}>
                    <Icon.Close width={13} height={13} />
                  </button>
                )}
                {o?.id && (
                  <Btn size="sm" disabled={phase !== "done"} onClick={() => onOpen(o.id!)}>
                    Open
                  </Btn>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {phase === "pick" &&
        (board.personas.length ? (
          <div className="vh-field">
            <span className="vh-field-l">Channel</span>
            <div className="pl-wrap">
              <Chips label="Channel" value={to} onChange={setTo} options={[{ id: "", label: "No channel" }, ...board.personas.map((p) => ({ id: p.id, label: p.name, hue: p.hue }))]} />
            </div>
          </div>
        ) : (
          <Field label="Channel" hint="Add a channel on Home and videos can be filed under it.">
            <input className="vh-input" value="No channel" readOnly />
          </Field>
        ))}
    </Sheet>
  );
}
