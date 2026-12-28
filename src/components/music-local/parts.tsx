"use client";

// ---------------------------------------------------------------------------
// The Golden Room's parts — shared by Remix, Mashup and Sample (and the
// Producer chat that Song Creator, Hook Creator and the Persona studio mount).
//
// Every song here is made on the owner's own card by tools/music-local
// (ACE-Step 1.5 on WanGP, free). The page talks to it directly on
// 127.0.0.1:3393; when it can't, every screen says so in plain words and
// offers a real way out (check again, or file the job into In Queue).
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { vdSans, appBuilderMono } from "@/lib/fonts";
import { addFile, addLink, audioUrl, makeTake, pcState, type JobState, type PcState, type Source, type Take } from "@/lib/music-local/client";
import { applyChange, type ChangePatch, type Recipe } from "@/lib/music-local/change";
import { GENRES, GENRE_GROUPS, genreById, searchGenres, type Genre } from "@/lib/music-local/genres";
import { askProducer, MUSIC_PURPOSE } from "@/lib/music-local/producer";
import { fileRequest } from "@/lib/studio-home/fileRequest";
import { reportCaught } from "@/lib/site-errors/client";
import type { ToolProps } from "@/lib/music-creator/tools";
import "./golden-room.css";

export const QUEUE_FOLDER = "app:jarvis-audio-studio";

// ----- the room ----------------------------------------------------------------

export function Room({ children, label, compact }: { children: React.ReactNode; label: string; compact?: boolean }) {
  return (
    <section className={`gr ${compact ? "gr-compact" : ""} ${vdSans.variable} ${appBuilderMono.variable}`} aria-label={label}>
      {children}
    </section>
  );
}

// ----- the PC -------------------------------------------------------------------

/** Whether the studio on this PC is answering. Checked now, then every 8 s. */
export function usePc(): { pc: PcState | null; recheck: () => void } {
  const [pc, setPc] = useState<PcState | null>(null);
  const recheck = useCallback(() => {
    void pcState().then(setPc);
  }, []);
  useEffect(() => {
    recheck();
    const t = setInterval(recheck, 8000);
    return () => clearInterval(t);
  }, [recheck]);
  return { pc, recheck };
}

export function PcBadge({ pc, working }: { pc: PcState | null; working?: boolean }) {
  const state = !pc ? "checking" : !pc.up ? "off" : working || pc.busy ? "busy" : "ready";
  const text =
    state === "checking" ? "Checking your PC…" : state === "off" ? "PC studio is off" : state === "busy" ? "Your PC is recording" : "Your PC · ready · free";
  return (
    <span className="gr-pc" role="status" data-component="kokonut/status-island">
      <span className={`gr-led ${state === "off" ? "is-off" : state === "busy" || state === "checking" ? "is-busy" : ""}`} aria-hidden />
      {text}
    </span>
  );
}

/** The panel shown instead of a dead button when the PC can't be reached. */
export function PcOff({ pc, recheck, job }: { pc: PcState | null; recheck: () => void; job: string }) {
  const [filed, setFiled] = useState<"" | "filing" | "filed" | "already" | string>("");
  if (!pc || pc.up) return null;
  const send = async () => {
    setFiled("filing");
    try {
      setFiled(await fileRequest(QUEUE_FOLDER, `Jarvis Audio Studio — make this on my PC when it's on:\n${job}`));
    } catch (e) {
      reportCaught(e, "music-local/queue");
      setFiled((e as Error).message);
    }
  };
  return (
    <div className="gr-card gr-off" role="alert">
      <span className="gr-k">The studio on your PC</span>
      <h3>Your PC studio isn&apos;t answering</h3>
      <p style={{ margin: 0 }}>{pc.why}</p>
      <div className="gr-row">
        <button type="button" className="gr-btn is-ink" onClick={recheck}>
          Check again
        </button>
        <button type="button" className="gr-btn" onClick={send} disabled={filed === "filing"}>
          {filed === "filing" ? "Sending…" : "Send it to my PC queue"}
        </button>
      </div>
      {filed === "filed" && <p className="gr-note">Filed in In Queue › Jarvis Audio Studio. Claude Code makes it the next time your PC is on.</p>}
      {filed === "already" && <p className="gr-note">That one is already waiting in In Queue.</p>}
      {filed && !["filing", "filed", "already"].includes(filed) && <p className="gr-note">{filed}</p>}
    </div>
  );
}

// ----- a deck: one song in -------------------------------------------------------

export function Deck({
  title,
  source,
  onSource,
  role,
  roleBeat,
  pc,
  children,
}: {
  title: string;
  source: Source | null;
  onSource: (s: Source | null) => void;
  role?: string;
  roleBeat?: boolean;
  pc: PcState | null;
  children?: React.ReactNode;
}) {
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const [drag, setDrag] = useState(false);
  const [playing, setPlaying] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const lastTry = useRef<() => Promise<void>>(async () => {});

  const run = async (what: string, fn: () => Promise<Source>) => {
    const attempt = async () => {
      setBusy(what);
      setErr("");
      try {
        onSource(await fn());
        setUrl("");
      } catch (e) {
        setErr((e as Error).message);
      } finally {
        setBusy("");
      }
    };
    lastTry.current = attempt;
    await attempt();
  };
  const addUrl = () => {
    const u = url.trim();
    if (!/^https?:\/\//i.test(u)) {
      setErr("Paste a full link that starts with https:// — a YouTube, TikTok or SoundCloud link works.");
      return;
    }
    void run("Fetching the song from that link…", () => addLink(u));
  };
  const addOne = (f: File | undefined) => {
    if (!f) return;
    if (!/^(audio|video)\//.test(f.type) && !/\.(mp3|wav|m4a|flac|ogg|aac|mp4|mov|webm)$/i.test(f.name)) {
      setErr("That isn't a song file. Drop an MP3, WAV, M4A or a video.");
      return;
    }
    void run(`Reading ${f.name}…`, () => addFile(f));
  };
  const off = pc !== null && !pc.up;

  return (
    <div
      className={`gr-deck ${drag ? "is-drag" : ""}`}
      onDragOver={(e) => {
        e.preventDefault();
        setDrag(true);
      }}
      onDragLeave={() => setDrag(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDrag(false);
        addOne(e.dataTransfer.files?.[0]);
      }}
    >
      <h3>{title}</h3>
      <div className={`gr-platter ${playing ? "is-on" : ""} ${source ? "" : "is-empty"}`} aria-hidden>
        <div className="gr-label" style={source?.thumb ? { backgroundImage: `url(${source.thumb})` } : { background: "var(--tang)" }} />
      </div>
      {source ? (
        <>
          <div className="gr-song">{source.title}</div>
          {source.artist && <div className="gr-by">{source.artist}</div>}
          <div className="gr-meta">
            <span className="gr-chip">{Math.round(source.bpm)} BPM</span>
            <span className="gr-chip">{source.key}</span>
            <span className="gr-chip">{fmt(source.seconds)}</span>
          </div>
          {role && <span className={`gr-role ${roleBeat ? "is-beat" : ""}`}>{role}</span>}
          <audio
            ref={audioRef}
            src={audioUrl(source.audio)}
            preload="none"
            controls
            style={{ width: "100%", marginTop: 12 }}
            onPlay={() => setPlaying(true)}
            onPause={() => setPlaying(false)}
            onEnded={() => setPlaying(false)}
            onError={() => reportCaught("source audio failed to play", "music-local/deck-audio")}
          />
          <div className="gr-row">
            <button type="button" className="gr-btn" onClick={() => onSource(null)}>
              Swap song
            </button>
          </div>
          {children}
        </>
      ) : (
        <>
          <div className="gr-song" style={{ opacity: 0.55 }}>
            {busy || "Drop a song here"}
          </div>
          <div className="gr-link">
            <input
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && addUrl()}
              placeholder="Paste a YouTube link…"
              aria-label={`${title}: song link`}
              disabled={!!busy || off}
            />
            <button type="button" className="gr-btn is-ink" onClick={addUrl} disabled={!!busy || off || !url.trim()}>
              Add
            </button>
          </div>
          <button type="button" className="gr-drop" onClick={() => fileRef.current?.click()} disabled={!!busy || off} data-component="aceternity/file-upload">
            …or <b>upload an audio file</b> (MP3, WAV, M4A, video)
          </button>
          <input ref={fileRef} type="file" accept="audio/*,video/*" hidden onChange={(e) => addOne(e.target.files?.[0])} />
          {busy && (
            <div className="gr-prog" aria-label={busy}>
              <i />
            </div>
          )}
        </>
      )}
      {err && (
        <div className="gr-err" role="alert">
          {err}
          <div className="gr-row">
            <button type="button" className="gr-btn" onClick={() => void lastTry.current()}>
              Try again
            </button>
            <button type="button" className="gr-btn" onClick={() => setErr("")}>
              Dismiss
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

// ----- the genre dropdown -----------------------------------------------------------

export function GenrePicker({ value, onChange }: { value: string; onChange: (g: Genre) => void }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [hi, setHi] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const id = useId();
  const g = genreById(value) ?? GENRES[0];
  const found = useMemo(() => (q.trim() ? searchGenres(q) : GENRES), [q]);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  const pick = (x: Genre) => {
    onChange(x);
    setOpen(false);
    setQ("");
  };
  const key = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setHi((h) => Math.min(found.length - 1, h + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setHi((h) => Math.max(0, h - 1));
    } else if (e.key === "Enter" && found[hi]) {
      e.preventDefault();
      pick(found[hi]);
    } else if (e.key === "Escape") {
      setOpen(false);
    }
  };

  return (
    <div className="gr-pick" ref={box} data-component="originui/combobox">
      <button
        type="button"
        className="gr-pick-btn"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => {
          setOpen((o) => !o);
          setHi(0);
        }}
      >
        <span>
          <span className="gr-sw" style={{ background: `hsl(${g.hue} 75% 52%)` }} />
          {g.label}
        </span>
        <span className="gr-mono" style={{ fontSize: 13 }}>
          {g.bpm} BPM ▾
        </span>
      </button>
      {open && (
        <div className="gr-pick-pop" onKeyDown={key}>
          <input autoFocus value={q} onChange={(e) => (setQ(e.target.value), setHi(0))} placeholder="Search 38 genres — drill, amapiano, gospel…" aria-label="Search genres" />
          <div role="listbox" id={id} aria-label="Genres">
            {q.trim()
              ? found.map((x, i) => <GenreRow key={x.id} g={x} sel={x.id === g.id} hi={i === hi} onPick={pick} />)
              : GENRE_GROUPS.map((grp) => (
                  <div key={grp}>
                    <div className="gr-pick-g">{grp}</div>
                    {GENRES.filter((x) => x.group === grp).map((x) => (
                      <GenreRow key={x.id} g={x} sel={x.id === g.id} hi={found.indexOf(x) === hi} onPick={pick} />
                    ))}
                  </div>
                ))}
            {!found.length && <p className="gr-note">No genre called that. Pick the closest, then tell the Producer the rest.</p>}
          </div>
        </div>
      )}
    </div>
  );
}

function GenreRow({ g, sel, hi, onPick }: { g: Genre; sel: boolean; hi: boolean; onPick: (g: Genre) => void }) {
  return (
    <button type="button" role="option" aria-selected={sel} className={`gr-pick-opt ${hi ? "is-hi" : ""}`} onClick={() => onPick(g)}>
      <span>
        <span className="gr-sw" style={{ background: `hsl(${g.hue} 75% 52%)` }} />
        {g.label}
      </span>
      <small>
        {g.vibe} · {g.bpm}
      </small>
    </button>
  );
}

// ----- controls -----------------------------------------------------------------------

export function Segmented<T extends string>({
  label,
  options,
  value,
  onChange,
  light,
}: {
  label: string;
  options: { id: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
  light?: boolean;
}) {
  return (
    <div className={`gr-seg ${light ? "is-light" : ""}`} role="radiogroup" aria-label={label} data-component="magicui/segmented">
      {options.map((o) => (
        <button key={o.id} type="button" role="radio" aria-checked={o.id === value} onClick={() => onChange(o.id)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Fader({
  label,
  left,
  right,
  value,
  min = 0,
  max = 100,
  step = 1,
  onChange,
  show,
}: {
  label: string;
  left: string;
  right: string;
  value: number;
  min?: number;
  max?: number;
  step?: number;
  onChange: (v: number) => void;
  show?: (v: number) => string;
}) {
  return (
    <label className="gr-fader" data-component="react-bits/elastic-slider">
      <span className="gr-k">
        {label}
        {show ? ` · ${show(value)}` : ""}
      </span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} aria-label={label} />
      <span className="gr-fl">
        <span>{left}</span>
        <span>{right}</span>
      </span>
    </label>
  );
}

export function Vu({ live }: { live: boolean }) {
  return (
    <div className={`gr-vu ${live ? "is-live" : ""}`} aria-hidden>
      {Array.from({ length: 12 }, (_, i) => (
        <i key={i} />
      ))}
    </div>
  );
}

// ----- the session: takes, versions, the job in flight ---------------------------------------

export interface Msg {
  who: "me" | "jv";
  text: string;
  note?: string;
}

export interface Session {
  recipe: Recipe;
  takes: Take[];
  current: string | null;
  compare: string | null;
  chat: Msg[];
  sources: Record<string, Source>;
}

/** One tool's session, kept in the project's own data bag so it syncs and reopens. */
export function useSession(props: ToolProps, key: string, initial: Recipe) {
  const saved = (props.project.data?.[key] as Session | undefined) ?? null;
  const s: Session = {
    recipe: saved?.recipe ?? initial,
    takes: saved?.takes ?? [],
    current: saved?.current ?? null,
    compare: saved?.compare ?? null,
    chat: saved?.chat ?? [],
    sources: saved?.sources ?? {},
  };
  const set = useCallback(
    (fn: (cur: Session) => Partial<Session>) => {
      props.patch((p) => {
        const cur = ((p.data?.[key] as Session | undefined) ?? s) as Session;
        return { data: { ...(p.data ?? {}), [key]: { ...cur, ...fn(cur) } } };
      });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [props.patch, key],
  );
  return { s, set };
}

/**
 * Name a project after its songs once it has a take, so the Projects list reads
 * "paper-city × sunlight-river" instead of a row of "Untitled". A name the
 * person typed is never replaced.
 */
export function useAutoTitle(props: ToolProps, hasTake: boolean, title: string) {
  const blank = !props.project.title || props.project.title === "Untitled";
  useEffect(() => {
    if (hasTake && blank && title) props.patch((p) => (!p.title || p.title === "Untitled" ? { title: title.slice(0, 80) } : {}));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasTake, blank, title]);
}

/** Make a take on the PC and file it in the session. One at a time per tool. */
export function useMaker(set: ReturnType<typeof useSession>["set"]) {
  const [job, setJob] = useState<JobState | null>(null);
  const [err, setErr] = useState("");
  const [started, setStarted] = useState(0);
  const abort = useRef<AbortController | null>(null);
  const last = useRef<Recipe | null>(null);

  const make = useCallback(
    async (recipe: Recipe, label?: string) => {
      abort.current?.abort();
      const c = new AbortController();
      abort.current = c;
      last.current = recipe;
      setErr("");
      setStarted(Date.now());
      setJob({ state: "queued", stage: "sending it to your PC", ahead: 0 });
      set(() => ({ recipe }));
      try {
        const made = await makeTake(recipe, setJob, c.signal);
        const take: Take = { ...made, label: label?.slice(0, 80) };
        set((cur) => ({ takes: [take, ...cur.takes].slice(0, 24), current: take.id, compare: cur.current }));
      } catch (e) {
        if ((e as Error).name !== "AbortError") setErr((e as Error).message);
      } finally {
        if (abort.current === c) {
          abort.current = null;
          setJob(null);
        }
      }
    },
    [set],
  );
  useEffect(() => () => abort.current?.abort(), []);
  return { job, err, started, make, retry: () => last.current && make(last.current), clear: () => setErr("") };
}

// ----- the stage: in flight, the take, every version --------------------------------------------

export function Stage({
  s,
  set,
  job,
  err,
  started,
  retry,
  clear,
  title,
}: {
  s: Session;
  set: ReturnType<typeof useSession>["set"];
  job: JobState | null;
  err: string;
  started: number;
  retry: () => void;
  clear: () => void;
  title: string;
}) {
  const [now, setNow] = useState(Date.now());
  const [playing, setPlaying] = useState(false);
  useEffect(() => {
    if (!job) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [job]);
  const take = s.takes.find((t) => t.id === s.current) ?? s.takes[0];
  const other = s.takes.find((t) => t.id === s.compare && t.id !== take?.id);

  return (
    <>
      {job && (
        <div className="gr-card gr-run" aria-live="polite">
          <div className="gr-platter is-on" aria-hidden>
            <div className="gr-label" style={{ background: "var(--tang)" }} />
          </div>
          <div>
            <span className="gr-k">
              {job.state === "queued" && job.ahead > 0 ? `${job.ahead} ahead of you on your PC` : "Recording on your PC"} · {fmt((now - started) / 1000)}
            </span>
            <h3 style={{ margin: "4px 0", fontSize: 26 }}>{cap(job.stage)}…</h3>
            <p className="gr-note" style={{ marginTop: 0 }}>
              A 30-second take usually lands in 3–8 minutes; the first one of the day also loads the model. Keep this tab open — the take files itself here.
            </p>
            <div className="gr-prog">
              <i />
            </div>
          </div>
        </div>
      )}
      {err && !job && (
        <div className="gr-card gr-off" role="alert">
          <span className="gr-k">That take didn&apos;t finish</span>
          <h3>{err}</h3>
          <div className="gr-row">
            <button type="button" className="gr-btn is-hot" onClick={retry}>
              Try it again
            </button>
            <button type="button" className="gr-btn" onClick={clear}>
              Dismiss
            </button>
          </div>
        </div>
      )}
      {take && (
        <div className="gr-card" data-standout="gold-record">
          <div className="gr-take">
            <div className={`gr-goldrec ${playing ? "is-on" : ""}`} aria-hidden>
              <i />
            </div>
            <div style={{ minWidth: 0 }}>
              <span className="gr-k">
                Take {s.takes.length - s.takes.indexOf(take)} · {fmt(take.seconds)} · {take.bpm} BPM {take.key ? `· ${take.key}` : ""}
              </span>
              <h2>{title}</h2>
              <p className="gr-note">{take.note}</p>
              <audio
                key={take.id}
                src={audioUrl(take.audio)}
                controls
                preload="metadata"
                onPlay={() => setPlaying(true)}
                onPause={() => setPlaying(false)}
                onEnded={() => setPlaying(false)}
                onError={() => reportCaught("take failed to play", "music-local/take-audio")}
              />
              <div className="gr-row">
                <a className="gr-btn is-ink" href={audioUrl(take.audio)} download={`${slug(title)}-take-${s.takes.length - s.takes.indexOf(take)}.mp3`}>
                  Download MP3
                </a>
                {other && (
                  <button type="button" className="gr-btn" onClick={() => set(() => ({ current: other.id, compare: take.id }))}>
                    A/B: hear the take before
                  </button>
                )}
              </div>
            </div>
          </div>
          {s.takes.length > 1 && (
            <>
              <div className="gr-k" style={{ marginTop: 18 }}>
                Every version — nothing is thrown away
              </div>
              <div className="gr-vers">
                {s.takes.map((t, i) => (
                  <button
                    key={t.id}
                    type="button"
                    className={`gr-ver ${t.id === s.compare ? "is-b" : ""}`}
                    aria-pressed={t.id === take.id}
                    onClick={() => set((cur) => ({ current: t.id, compare: cur.current }))}
                  >
                    Take {s.takes.length - i}
                    {t.label && <b style={{ display: "block", fontSize: 14, marginTop: 2 }}>“{t.label}”</b>}
                    <small title={t.note}>{t.note}</small>
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
      )}
    </>
  );
}

// ----- the Producer: say what to change, get the next take -------------------------------------

const CHIPS = ["Harder 808s", "Slower and darker", "Add a choir in the chorus", "Make it brighter", "Female voice", "Closer to the original", "Wilder", "Longer"];

export function Producer({
  s,
  set,
  onMake,
  busy,
  canMake,
  extraChips = [],
  intro,
}: {
  s: Session;
  set: ReturnType<typeof useSession>["set"];
  /** The next take's recipe, and the change the brain asked for. */
  onMake: (r: Recipe, patch: ChangePatch, say: string) => void;
  busy: boolean;
  canMake: boolean;
  extraChips?: string[];
  /** The first line before any take, when "press the gold button" doesn't fit the page. */
  intro?: string;
}) {
  const [text, setText] = useState("");
  const [thinking, setThinking] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);
  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: "smooth" });
  }, [s.chat.length]);

  const ask = async (words: string) => {
    const w = words.trim();
    if (!w || thinking || busy) return;
    setText("");
    setThinking(true);
    set((cur) => ({ chat: [...cur.chat, { who: "me" as const, text: w }].slice(-40) }));
    try {
      const a = await askProducer(s.recipe, w);
      const next = applyChange(s.recipe, a.patch);
      set((cur) => ({ chat: [...cur.chat, { who: "jv" as const, text: a.say || "On it — cutting the next take.", note: a.note || undefined }].slice(-40) }));
      if (canMake) onMake(next, a.patch, w);
      else set(() => ({ recipe: next }));
    } catch (e) {
      if ((e as Error).name !== "AbortError") {
        reportCaught(e, "music-local/producer-ui");
        set((cur) => ({ chat: [...cur.chat, { who: "jv" as const, text: "I couldn't read that one. Try saying it another way, or tap a chip." }] }));
      }
    } finally {
      setThinking(false);
    }
  };

  const has = s.takes.length > 0;
  return (
    <div className="gr-card" data-component="magicui/animated-beam">
      <div className="gr-prod-h">
        <div className="gr-gold-sm" aria-hidden />
        <div>
          <span className="gr-k">{MUSIC_PURPOSE.title} · the same Jarvis as everywhere</span>
          <h3 style={{ margin: "2px 0 0", fontSize: 22 }}>{has ? "Heard it? Say what to change." : "Tell me how it should sound."}</h3>
        </div>
      </div>
      <div className="gr-msgs" ref={scroller} aria-live="polite">
        {s.chat.length === 0 && (
          <div className="gr-jv">
            {has
              ? "Tell me anything — “harder drums”, “make it gospel”, “a woman sings it”. I'll change the recipe and cut a new take. Every version stays."
              : intro ?? "Set it up above and press the gold button. After the first take, talk to me here and I'll make the next one."}
          </div>
        )}
        {s.chat.map((m, i) => (
          <div key={i} className={m.who === "me" ? "gr-me" : "gr-jv"}>
            {m.text}
            {m.note && <small>{m.note}</small>}
          </div>
        ))}
        {thinking && <div className="gr-jv">Listening back…</div>}
      </div>
      <form
        className="gr-chat"
        onSubmit={(e) => {
          e.preventDefault();
          void ask(text);
        }}
      >
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder="e.g. harder 808s, make it gospel" aria-label="Tell the Producer what to change" />
        <button type="submit" className="gr-btn is-hot" disabled={!text.trim() || thinking || busy}>
          {busy ? "Recording…" : has ? "Change it" : "Set it"}
        </button>
      </form>
      <div className="gr-chips" aria-label="Ideas to try">
        <span className="gr-try">Try</span>
        {[...extraChips, ...CHIPS].map((c) => (
          <button key={c} type="button" onClick={() => void ask(c)} disabled={thinking || busy}>
            {c}
          </button>
        ))}
      </div>
    </div>
  );
}

// ----- helpers ---------------------------------------------------------------------------------

export function fmt(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
function cap(t: string): string {
  return t ? t[0].toUpperCase() + t.slice(1) : t;
}
function slug(t: string): string {
  return t.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "take";
}
