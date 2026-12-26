"use client";

// ---------------------------------------------------------------------------
// AI Rankings — the AI News tab.
//
// One channel publishes a weekly round-up and lists every model it mentions in
// the description. This shows each video and each of those links, says what
// each one is, and — the part that matters — says plainly whether it is on the
// board yet and why.
//
// Three things the owner asked for, enforced on screen:
//
//   a language model is added on its own      → the green "Added automatically" row
//   an image or video model never is          → the amber "Your call" row, with the reason
//   one button to add it, one to leave it     → Add to rankings / Leave it
//
// The reason line is not decoration. Every auto-add says which OpenRouter
// entry it matched and that its output is text and nothing else, so the rule
// can be checked rather than trusted.
// ---------------------------------------------------------------------------

import "./ai-news.css";
import { reportCaught } from "@/lib/site-errors/client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "@/components/icons";
import {
  CHANNEL_NAME,
  CHANNEL_URL,
  kindLabel,
  videoUrlAt,
  type FeedItem,
  type FeedVideo,
  type ItemKind,
  type ItemState,
} from "@/lib/ai-rankings/channel";

type Row = FeedItem & { state: ItemState };
type Video = Omit<FeedVideo, "items"> & { items: Row[] };

interface Payload {
  videos: Video[];
  fetchedAt: string;
  source: "live" | "cache" | "unavailable";
  note?: string;
  canEdit: boolean;
  lastCheckedAt?: string | null;
  lastNote?: string | null;
}

/** Each kind gets a hue of its own, so a row's sort is readable at a glance. */
/** When this browser last checked the channel by itself, and how often it may. */
const AUTO_CHECK_KEY = "ai-rankings:news:auto-check";
const AUTO_CHECK_EVERY_MS = 60 * 60 * 1000;

const KIND_HUE: Record<ItemKind, number | null> = {
  llm: 186,
  image: 305,
  video: 25,
  music: 275,
  voice: 155,
  "3d": 205,
  world: 95,
  robotics: 350,
  research: 45,
  tool: 220,
  // null = the neutral grey. Hue 0 would be red, which reads as an error
  // rather than "nobody has established what this is".
  unknown: null,
};

const STATE_STYLE: Record<ItemState, { label: string; cls: string }> = {
  "added-auto": { label: "Added automatically", cls: "border-emerald-400/50 bg-emerald-400/15 text-emerald-200" },
  added: { label: "Added by you", cls: "border-emerald-400/40 bg-emerald-400/10 text-emerald-200" },
  "on-board": { label: "Already on your board", cls: "border-sky-400/40 bg-sky-400/10 text-sky-200" },
  skipped: { label: "Left off", cls: "border-line bg-panel-2 text-ink-muted" },
  open: { label: "Your call", cls: "border-amber-400/50 bg-amber-400/12 text-amber-200" },
};

type Lens = "all" | "llm" | "other" | "waiting";

const LENSES: { id: Lens; label: string; hint: string }[] = [
  { id: "all", label: "Everything", hint: "every link in every video" },
  { id: "llm", label: "Language models", hint: "the ones added on their own" },
  { id: "other", label: "Everything else", hint: "image, video, music, research" },
  { id: "waiting", label: "Waiting on you", hint: "not added, not left off" },
];

function matchesLens(row: Row, lens: Lens): boolean {
  if (lens === "llm") return row.isLlm;
  if (lens === "other") return !row.isLlm;
  if (lens === "waiting") return row.state === "open";
  return true;
}

function dayOf(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

function agoOf(iso: string): string {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return "";
  const mins = Math.round((Date.now() - t) / 60000);
  if (mins < 2) return "just now";
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.round(hours / 24)}d ago`;
}

/**
 * Show one card as it is scrolled to.
 *
 * Each card owns its observer, in its own effect. A single observer shared
 * through a ref looked tidier and did not work: its cleanup disconnected it
 * out from under cards that had already registered, and the whole feed sat at
 * opacity 0 — twelve videos, none of them on screen. An effect per card is the
 * version React's own ordering guarantees, mount and re-mount alike.
 *
 * Three rules this keeps:
 *   the card is VISIBLE until the effect says otherwise, so no script, no
 *     observer or reduced motion all mean "just show it";
 *   threshold 0, because the newest video's card is taller than a phone and
 *     could never cross a percentage of itself;
 *   it stops watching the moment it has shown, so a long feed leaves nothing
 *     running behind it.
 */
function Reveal({ children }: { children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (typeof IntersectionObserver === "undefined") return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;

    el.dataset.shown = "0";
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (!e.isIntersecting) continue;
          (e.target as HTMLElement).dataset.shown = "1";
          io.unobserve(e.target);
        }
      },
      // The root reaches 500px BELOW the fold. On a phone the hero, the five
      // numbers and the lens fill the first screen, so the newest video's card
      // starts around 1,100px down: watch only the visible viewport and the
      // feed looks empty until you have scrolled past it. Reaching down means
      // the card you are about to meet is already there.
      { rootMargin: "0px 0px 500px 0px", threshold: 0 },
    );
    io.observe(el);
    return () => {
      io.disconnect();
      // Never leave a card hidden behind us.
      el.dataset.shown = "1";
    };
  }, []);

  return (
    <div ref={ref} className="ar-reveal">
      {children}
    </div>
  );
}

interface Tally {
  total: number;
  auto: number;
  added: number;
  onBoard: number;
  waiting: number;
  llm: number;
}

/** The page's one standout, drawn in every state — see the note at its call. */
function Hero({
  canEdit,
  busy,
  onCheck,
  fetchedAt,
  source,
  note,
  tally,
}: {
  canEdit: boolean;
  busy: string | null;
  onCheck: () => void;
  fetchedAt: string;
  source: string;
  note: string;
  tally: Tally | null;
}) {
  return (
            <section data-standout="ai-news-hero" className="ar-news-hero overflow-hidden rounded-[18px] border border-line bg-gradient-to-br from-panel to-panel-2/40 p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-x-8 gap-y-4">
          <div className="min-w-[280px] max-w-[72ch]">
            <div className="flex items-center gap-2 font-mono text-[10.5px] font-bold uppercase tracking-[0.18em] text-brand">
              <Icon.Play width={12} height={12} aria-hidden="true" /> Weekly AI news
            </div>
            <h1 className="mt-2 text-[28px] font-bold leading-[1.1] tracking-[-0.015em] text-ink sm:text-[34px]">
              Every model{" "}
              <a href={CHANNEL_URL} target="_blank" rel="noreferrer noopener" className="underline decoration-brand/50 underline-offset-4 hover:decoration-brand">
                {CHANNEL_NAME}
              </a>{" "}
              talked about
            </h1>
            <p className="mt-2 text-[14px] leading-relaxed text-ink-muted">
              The channel lists every model it covers in the description. This reads that list each day, checks each
              name against the live OpenRouter catalogue, and <b className="text-ink">adds the language models on its
              own</b>. Image, video, music and everything else is never added automatically — it waits here for you.
            </p>
          </div>

          <div className="flex flex-col items-start gap-2.5">
            {canEdit && (
              <button
                onClick={onCheck}
                disabled={busy === "refresh"}
                className="inline-flex min-h-11 items-center gap-2 rounded-full border border-brand/60 bg-brand/15 px-5 text-[13.5px] font-bold text-ink transition hover:bg-brand/25 disabled:opacity-50"
              >
                <Icon.Refresh width={14} height={14} aria-hidden="true" />
                {busy === "refresh" ? "Reading…" : "Check for a new video"}
              </button>
            )}
            <p className="font-mono text-[11px] tabular-nums text-ink-muted">
              {fetchedAt ? `read ${agoOf(fetchedAt)}` : "not read yet"}
              {source === "cache" ? " · cached" : ""}
            </p>
            <p className="max-w-[26ch] text-[11.5px] leading-snug text-ink-muted">
              Checked again every day by the same run that refreshes the board, so a new video lands here on its own.
            </p>
          </div>
        </div>

        {note && (
          <p className="mt-4 rounded-[10px] border border-amber-400/30 bg-amber-400/10 px-3.5 py-2.5 text-[12.5px] text-amber-100">
            {note}
          </p>
        )}

        {/* ----- the week in five numbers ----- */}
        {tally && (
        <div className="mt-5 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
          {[
            { n: tally.total, l: "models mentioned", tone: "text-ink" },
            { n: tally.llm, l: "are language models", tone: "text-brand" },
            { n: tally.auto, l: "added automatically", tone: "text-emerald-300" },
            { n: tally.onBoard + tally.added, l: "already on the board", tone: "text-sky-300" },
            { n: tally.waiting, l: "waiting on you", tone: "text-amber-300" },
          ].map((s) => (
            <div key={s.l} className="rounded-[12px] border border-line bg-canvas/50 px-3.5 py-3">
              <div className={`font-mono text-[26px] font-bold leading-none tabular-nums ${s.tone}`}>{s.n}</div>
              <div className="mt-1.5 text-[11.5px] leading-snug text-ink-muted">{s.l}</div>
            </div>
          ))}
        </div>
        )}
      </section>
  );
}

export function ChannelFeed({ onBoardChanged }: { onBoardChanged?: () => void }) {
  const [data, setData] = useState<Payload | null>(null);
  const [error, setError] = useState("");
  const [lens, setLens] = useState<Lens>("all");
  const [busy, setBusy] = useState<string | null>(null);
  const [flash, setFlash] = useState("");
  const [open, setOpen] = useState<Set<string>>(new Set());

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/ai-rankings/channel", { cache: "no-store" });
      const json = (await res.json()) as Payload & { error?: string };
      if (!res.ok || json.error) throw new Error(json.error || "The feed couldn't be read.");
      setData(json);
      setError("");
      // The newest video opens by itself: that is the week the owner came for.
      setOpen((prev) => (prev.size ? prev : new Set(json.videos.slice(0, 1).map((v) => v.videoId))));
    } catch (err) {
      reportCaught(err, "ai-rankings/news-load");
      setError(err instanceof Error ? err.message : "The feed couldn't be read.");
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const act = async (action: "add" | "skip" | "undo", row: Row) => {
    setBusy(row.key);
    setFlash("");
    try {
      const res = await fetch("/api/ai-rankings/channel", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action, key: row.key, category: row.isLlm ? "llm" : undefined }),
      });
      const json = (await res.json()) as { message?: string; error?: string };
      if (!res.ok || json.error) throw new Error(json.error || "That didn't work.");
      setFlash(json.message ?? "Done");
      await load();
      if (action === "add") onBoardChanged?.();
    } catch (err) {
      reportCaught(err, `ai-rankings/news-${action}`);
      setFlash(err instanceof Error ? err.message : "That didn't work.");
    } finally {
      setBusy(null);
    }
  };

  const checkNow = async (auto = false) => {
    setBusy("refresh");
    setFlash(auto ? "Checking the channel for a new video…" : "Reading the channel…");
    try {
      const res = await fetch("/api/ai-rankings/channel", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "refresh" }),
      });
      const json = (await res.json()) as { message?: string; error?: string };
      if (!res.ok || json.error) throw new Error(json.error || "Couldn't reach the channel.");
      setFlash(json.message ?? "Checked");
      await load();
    } catch (err) {
      reportCaught(err, "ai-rankings/news-refresh");
      setFlash(err instanceof Error ? err.message : "Couldn't reach the channel.");
    } finally {
      setBusy(null);
    }
  };

  /**
   * "Auto update when the channel drops a new video."
   *
   * The daily sweep is the real answer, but it only runs once and only if its
   * token is set, and a feed the owner has to press a button to refresh is
   * not automatic by any reading. So opening this tab checks by itself, at
   * most once an hour per browser. The check is idempotent — it adds only the
   * language models that are missing — so running it on open costs one cached
   * request and can never add anything twice.
   */
  const autoRan = useRef(false);
  useEffect(() => {
    if (!data?.canEdit || autoRan.current) return;
    autoRan.current = true;
    let last = 0;
    try {
      last = Number(window.localStorage.getItem(AUTO_CHECK_KEY) ?? 0);
    } catch {
      // A browser with storage switched off simply checks every time it opens.
    }
    if (Date.now() - last < AUTO_CHECK_EVERY_MS) return;
    try {
      window.localStorage.setItem(AUTO_CHECK_KEY, String(Date.now()));
    } catch {
      // Same: not being able to remember is not a reason to skip the check.
    }
    void checkNow(true);
    // checkNow is stable enough here: it only reads setters and `load`, and
    // the ref makes this run once per mount whatever the identity.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data?.canEdit]);

  const tally = useMemo(() => {
    const rows = (data?.videos ?? []).flatMap((v) => v.items);
    return {
      total: rows.length,
      auto: rows.filter((r) => r.state === "added-auto").length,
      added: rows.filter((r) => r.state === "added").length,
      onBoard: rows.filter((r) => r.state === "on-board").length,
      waiting: rows.filter((r) => r.state === "open").length,
      llm: rows.filter((r) => r.isLlm).length,
    };
  }, [data]);

  // The hero is drawn in EVERY state — loading, failed and loaded. It is what
  // the page is, it needs no data to say so, and the design check caught the
  // cost of hiding it: with the feed still arriving there was no `data-standout`
  // on the page at all, and for the owner there was nothing on screen but one
  // grey sentence. Only the numbers and the feed wait for the fetch.
  if (error) {
    return (
      <div className="ar-feed">
        <Hero
          canEdit={false}
          busy={null}
          onCheck={() => {}}
          fetchedAt=""
          source=""
          note=""
          tally={null}
        />
        <div className="mt-4 rounded-[14px] border border-line bg-panel px-5 py-10 text-center">
          <p className="text-[16px] text-ink">The AI News feed didn&apos;t load</p>
          <p className="mx-auto mt-1 max-w-[52ch] text-[13px] text-ink-muted">{error}</p>
          <button
            onClick={() => void load()}
            className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-full border border-brand/60 bg-brand/15 px-5 text-[13.5px] font-bold text-ink hover:bg-brand/25"
          >
            <Icon.Refresh width={14} height={14} aria-hidden="true" /> Try again
          </button>
        </div>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="ar-feed">
        <Hero canEdit={false} busy="refresh" onCheck={() => {}} fetchedAt="" source="" note="" tally={null} />
        <div role="status" aria-busy="true" className="mt-4 space-y-3.5">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-[92px] animate-pulse rounded-[16px] border border-line bg-panel" />
          ))}
          <p className="sr-only">Reading {CHANNEL_NAME} and matching every link against OpenRouter…</p>
        </div>
      </div>
    );
  }

  const canEdit = data.canEdit;

  return (
    <div className="ar-feed">
      <Hero
        canEdit={canEdit}
        busy={busy}
        onCheck={() => void checkNow()}
        fetchedAt={data.fetchedAt}
        source={data.source}
        note={data.note ?? ""}
        tally={tally}
      />

      {/* ----- the lens ----- */}
      <div className="sticky top-[104px] z-20 mt-4 flex flex-wrap items-center gap-2 rounded-[14px] border border-line bg-canvas/90 px-3 py-2.5 backdrop-blur-md">
        {LENSES.map((l) => {
          const on = lens === l.id;
          const count =
            l.id === "all" ? tally.total : l.id === "llm" ? tally.llm : l.id === "waiting" ? tally.waiting : tally.total - tally.llm;
          return (
            <button
              key={l.id}
              onClick={() => setLens(l.id)}
              aria-pressed={on}
              title={l.hint}
              className={`inline-flex min-h-11 items-center gap-2 rounded-full border px-4 text-[13px] font-bold transition ${
                on ? "border-transparent bg-brand text-white" : "border-line bg-panel text-ink-muted hover:text-ink"
              }`}
            >
              {l.label}
              <span className={`font-mono text-[11px] tabular-nums ${on ? "text-white/75" : "text-ink-muted"}`}>{count}</span>
            </button>
          );
        })}
        {flash && <span className="ml-auto text-[12.5px] text-brand">{flash}</span>}
      </div>

      {/* ----- the videos ----- */}
      <div className="mt-4 space-y-3.5">
        {data.videos.map((v) => {
          const rows = v.items.filter((r) => matchesLens(r, lens));
          const isOpen = open.has(v.videoId);
          const waiting = v.items.filter((r) => r.state === "open").length;
          const autos = v.items.filter((r) => r.state === "added-auto").length;
          return (
            <Reveal key={v.videoId}>
            <article className="overflow-hidden rounded-[16px] border border-line bg-panel">
              <button
                onClick={() =>
                  setOpen((prev) => {
                    const next = new Set(prev);
                    if (next.has(v.videoId)) next.delete(v.videoId);
                    else next.add(v.videoId);
                    return next;
                  })
                }
                aria-expanded={isOpen}
                className="flex w-full items-start gap-4 p-3.5 text-left transition hover:bg-panel-2/50 sm:p-4"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={v.thumbnail}
                  alt=""
                  loading="lazy"
                  className="hidden h-[76px] w-[135px] shrink-0 rounded-[10px] border border-line object-cover sm:block"
                />
                <div className="min-w-0 flex-1">
                  <h3 className="truncate text-[16.5px] font-bold leading-snug text-ink sm:text-[18px]">{v.title}</h3>
                  <p className="mt-1 font-mono text-[11px] tabular-nums text-ink-muted">
                    {dayOf(v.publishedAt)} · {v.items.length} link{v.items.length === 1 ? "" : "s"}
                    {autos ? ` · ${autos} added` : ""}
                    {waiting ? ` · ${waiting} waiting` : ""}
                  </p>
                  {v.headline && <p className="mt-1.5 line-clamp-2 text-[12.5px] leading-relaxed text-ink-muted">{v.headline}</p>}
                </div>
                <span className={`mt-1 shrink-0 text-ink-muted transition ${isOpen ? "rotate-180" : ""}`}>
                  <Icon.Chevron width={18} height={18} aria-hidden="true" />
                </span>
              </button>

              {isOpen && (
                <div className="border-t border-line">
                  {rows.length === 0 ? (
                    <p className="px-4 py-6 text-center text-[13px] text-ink-muted">
                      Nothing in this video matches “{LENSES.find((l) => l.id === lens)?.label}”.
                    </p>
                  ) : (
                    <ul className="divide-y divide-line/60">
                      {rows.map((row) => (
                        <ItemRow
                          key={row.key}
                          row={row}
                          videoId={v.videoId}
                          canEdit={canEdit}
                          busy={busy === row.key}
                          onAct={act}
                        />
                      ))}
                    </ul>
                  )}
                  <div className="flex flex-wrap items-center gap-3 border-t border-line px-4 py-3">
                    <a
                      href={v.url}
                      target="_blank"
                      rel="noreferrer noopener"
                      className="inline-flex min-h-9 items-center gap-1.5 text-[12.5px] font-semibold text-ink-muted hover:text-ink"
                    >
                      <Icon.Launch width={13} height={13} aria-hidden="true" /> Watch on YouTube
                    </a>
                  </div>
                </div>
              )}
            </article>
            </Reveal>
          );
        })}
      </div>

      {data.videos.length === 0 && (
        <p className="mt-4 rounded-[14px] border border-line bg-panel px-5 py-10 text-center text-[13.5px] text-ink-muted">
          No videos read yet. {canEdit ? "Press “Check for a new video”." : "Come back shortly."}
        </p>
      )}
    </div>
  );
}

// ----- one mentioned model ----------------------------------------------------

function ItemRow({
  row,
  videoId,
  canEdit,
  busy,
  onAct,
}: {
  row: Row;
  videoId: string;
  canEdit: boolean;
  busy: boolean;
  onAct: (action: "add" | "skip" | "undo", row: Row) => void;
}) {
  const state = STATE_STYLE[row.state];
  const hue = row.kind === "llm" && !row.isLlm ? null : KIND_HUE[row.kind];
  const decided = row.state !== "open";

  return (
    <li className={`flex flex-wrap items-start gap-x-4 gap-y-2.5 px-4 py-3 sm:flex-nowrap ${row.state === "skipped" ? "opacity-55" : ""}`}>
      {/* name + what it is */}
      <div className="min-w-[220px] flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <a
            href={row.url}
            target="_blank"
            rel="noreferrer noopener"
            className="text-[15px] font-bold text-ink underline decoration-transparent underline-offset-4 transition hover:decoration-brand"
          >
            {row.name}
          </a>
          <span
            className="rounded-full border px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-[0.1em]"
            style={
              hue === null
                ? { borderColor: "hsl(220 10% 50% / 0.35)", background: "hsl(220 10% 50% / 0.1)", color: "hsl(220 10% 72%)" }
                : {
                    borderColor: `hsl(${hue} 70% 55% / 0.4)`,
                    background: `hsl(${hue} 70% 50% / 0.12)`,
                    color: `hsl(${hue} 80% 78%)`,
                  }
            }
          >
            {kindLabel(row)}
          </span>
          {row.at && (
            <a
              href={videoUrlAt(videoId, row.seconds)}
              target="_blank"
              rel="noreferrer noopener"
              title={`Watch from ${row.at}`}
              className="inline-flex items-center gap-1 rounded-full border border-line px-2 py-0.5 font-mono text-[10.5px] tabular-nums text-ink-muted hover:border-brand/50 hover:text-ink"
            >
              <Icon.Play width={9} height={9} aria-hidden="true" /> {row.at}
            </a>
          )}
        </div>
        {/* Why it was or wasn't added — the rule, written out, every row. */}
        <p className="mt-1 max-w-[86ch] text-[12.5px] leading-relaxed text-ink-muted">{row.verdict}</p>
      </div>

      {/* state + what to do about it */}
      <div className="flex shrink-0 flex-wrap items-center gap-2">
        <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11.5px] font-bold ${state.cls}`}>
          {row.state === "added-auto" || row.state === "added" ? <Icon.Check width={11} height={11} aria-hidden="true" /> : null}
          {state.label}
        </span>

        {canEdit && !decided && (
          <>
            <button
              onClick={() => onAct("add", row)}
              disabled={busy}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-brand/60 bg-brand/15 px-4 text-[12.5px] font-bold text-ink transition hover:bg-brand/30 disabled:opacity-50"
            >
              <Icon.Plus width={12} height={12} aria-hidden="true" /> {busy ? "Adding…" : "Add to rankings"}
            </button>
            <button
              onClick={() => onAct("skip", row)}
              disabled={busy}
              className="inline-flex min-h-11 items-center rounded-full border border-line px-4 text-[12.5px] font-bold text-ink-muted transition hover:text-ink disabled:opacity-50"
            >
              Leave it
            </button>
          </>
        )}

        {canEdit && decided && row.state !== "on-board" && (
          <button
            onClick={() => onAct("undo", row)}
            disabled={busy}
            className="inline-flex min-h-9 items-center rounded-full border border-line px-3 text-[11.5px] font-semibold text-ink-muted transition hover:text-ink disabled:opacity-50"
          >
            Undo
          </button>
        )}
      </div>
    </li>
  );
}
