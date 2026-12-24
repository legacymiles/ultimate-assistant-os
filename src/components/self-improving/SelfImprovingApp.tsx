"use client";

// ---------------------------------------------------------------------------
// Self-Improving Apps — what Projects Timeline became.
//
// It used to answer one question: what shipped? This answers the next one:
// what should happen now? The same evidence drives both, so the history is
// still here — it is one section of five rather than the whole app.
//
//   Apps          every app as a readout, the ones in trouble first
//   Improvements  the accept / deny board — the point of the page
//   Add an idea   the owner's own ideas, typed, filed in their words
//   24/7 Queue    the whole command center, moved in here
//   History       the original timeline, untouched
//
// The rail is always on screen and every tab is a word, not an icon (the
// Obvious Features Law). The scan line under the title says what was just
// read and when, because a page that claims to be "always looking" has to
// show its working.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { AnimatedGridPattern } from "@/components/ui/animated-grid-pattern";
import { Icon } from "../icons";
import { vsMono, vsSans } from "@/lib/fonts";
import { useSelfImproving } from "@/lib/self-improving/useSelfImproving";
import type { BoardView } from "@/lib/self-improving/decide";
import type { ImproveKind } from "@/lib/self-improving/types";
import { AppsBoard } from "./AppsBoard";
import { IdeaBoard } from "./IdeaBoard";
import { IdeaChat } from "./IdeaChat";
import { BrokenNow } from "@/components/site-errors/LiveFeed";
import dynamic from "next/dynamic";
import "./self-improving.css";

/**
 * The two whole apps this one holds — the 24/7 Queue's command center and the
 * original timeline — are fetched only when their section is opened. They are
 * by far the biggest code here and neither is on screen at startup, so
 * loading them up front cost the phone seconds for nothing.
 */
const CommandCenter = dynamic(() => import("../queue247/CommandCenter").then((m) => m.CommandCenter), {
  ssr: false,
  loading: () => <EmbedLoading what="the 24/7 Queue" />,
});
const AppShell = dynamic(() => import("../AppShell").then((m) => m.AppShell), {
  ssr: false,
  loading: () => <EmbedLoading what="the history" />,
});

function EmbedLoading({ what }: { what: string }) {
  return (
    <p className="sia-glass flex h-full items-center justify-center p-8 text-[15px] text-[var(--sia-muted)]">
      Opening {what}…
    </p>
  );
}

type Section = "apps" | "improvements" | "idea" | "queue" | "history";

const SECTIONS: { id: Section; label: string }[] = [
  { id: "apps", label: "Apps" },
  { id: "improvements", label: "Improvements" },
  { id: "idea", label: "Add an idea" },
  { id: "queue", label: "24/7 Queue" },
  { id: "history", label: "History" },
];

const STORE = "self-improving:section";

function readSection(): Section {
  if (typeof window === "undefined") return "apps";
  const url = new URLSearchParams(window.location.search).get("section");
  const saved = window.localStorage.getItem(STORE);
  const wanted = url || saved || "";
  return SECTIONS.some((s) => s.id === wanted) ? (wanted as Section) : "apps";
}

export function SelfImprovingApp({ chromeless = false }: { chromeless?: boolean } = {}) {
  const [section, setSection] = useState<Section>("apps");
  const [view, setView] = useState<BoardView>("open");
  const [kind, setKind] = useState<ImproveKind | "all">("all");
  const [slug, setSlug] = useState("");

  useEffect(() => setSection(readSection()), []);

  const go = useCallback((next: Section) => {
    setSection(next);
    if (typeof window === "undefined") return;
    window.localStorage.setItem(STORE, next);
    const url = new URL(window.location.href);
    url.searchParams.set("section", next);
    window.history.replaceState(null, "", url.toString());
  }, []);

  const query = useMemo(() => ({ view, kind, slug }), [view, kind, slug]);
  const si = useSelfImproving(query);

  const appName = si.tiles.find((t) => t.slug === slug)?.title ?? slug;
  const open = si.board.counts.open;
  /** Exactly one primary action per page: the first Accept, or the header's. */
  const primaryOnBoard =
    si.phase === "ready" && section === "improvements" && view === "open" && si.board.ideas.length > 0;

  /** Picking an app on the Apps board takes you straight to its ideas. */
  const pickApp = useCallback(
    (next: string) => {
      setSlug(next);
      setKind("all");
      setView("open");
      if (next) go("improvements");
    },
    [go],
  );

  return (
    <div
      className={`sia ${vsSans.variable} ${vsMono.variable} flex min-h-0 flex-col ${chromeless ? "h-full" : "min-h-dvh"}`}
    >
      {/* The first thing a keyboard reaches: the board is the page, and a
          dozen header stops should not stand in front of it. */}
      <a href="#sia-board" className="sia-skip">
        Skip to the content
      </a>

      {/* --- header ---------------------------------------------------------- */}
      <header className="relative overflow-hidden border-b border-[var(--sia-line)]" data-standout="live-scan-header">
        <AnimatedGridPattern
          numSquares={26}
          maxOpacity={0.055}
          duration={4}
          data-component="@magicui/animated-grid-pattern"
          className="pointer-events-none absolute inset-0 h-full w-full [mask-image:radial-gradient(520px_circle_at_18%_0%,white,transparent)]"
        />
        <div className="sia-sweep" aria-hidden />

        <div className="relative mx-auto w-full max-w-[1400px] px-4 pb-4 pt-5 sm:px-7 sm:pt-7">
          {/* On a phone the title takes the row and the four counts sit under
              it; side by side they crushed the heading into three lines. */}
          <div className="flex flex-wrap items-start gap-4">
            {/* Back sits on its own row on a phone: beside the title it shoved
                the h1 right and left a dead gutter under itself. */}
            <div className="flex w-full min-w-0 flex-col items-start gap-2 sm:w-auto sm:flex-1 sm:flex-row sm:gap-3">
              {!chromeless && (
                <Link
                  href="/"
                  data-back
                  className="sia-btn shrink-0 sm:mt-2"
                  data-kind="quiet"
                  data-size="sm"
                  aria-label="Back to the hub"
                >
                  <Icon.ArrowLeft width={15} height={15} />
                  Back
                </Link>
              )}
              <div className="min-w-0 flex-1">
                {/* Display size, not body size: this is the page saying what it
                    is, and 28px on a 1440 canvas said nothing. */}
                <h1 className="text-[clamp(34px,8vw,68px)] font-semibold leading-[0.98] tracking-[-0.04em]">
                  Self-Improving Apps
                </h1>
                <p className="mt-2.5 flex min-h-[3lh] flex-wrap items-start content-start gap-x-2.5 gap-y-1 text-[15px] text-[var(--sia-muted)] sm:min-h-[2lh] sm:text-[15px]">
                  <span className="sia-pulse" data-busy={si.scanning} aria-hidden />
                  <span>{scanLine(si)}</span>
                </p>
              </div>
            </div>

            {/* The four numbers. Nothing here is estimated. */}
            <dl className="grid w-full grid-cols-4 gap-1.5 sm:w-auto sm:gap-2.5">
              {/* "waiting", not "to decide": two words wrap inside a phone-width tile. */}
              <Stat label="waiting" value={open} tone={open ? "need" : undefined} />
              <Stat label="accepted" value={si.board.counts.accepted} />
              <Stat label="apps" value={si.summary.apps} />
              <Stat label="shipped" value={si.board.counts.shipped} />
            </dl>

            {/* The page's one primary action, and never a second: while the
                board has cards to decide, the primary IS the first Accept, so
                this steps aside rather than competing with it. */}
            {!primaryOnBoard && (
              <button
                className="sia-btn w-full sm:w-auto"
                data-primary
                data-kind="yes"
                onClick={() => (open ? go("improvements") : si.rescan())}
              >
                {open ? `Decide what's waiting · ${open}` : "Look for improvements now"}
              </button>
            )}
          </div>

        </div>
      </header>

      {/* --- the feature rail -------------------------------------------
          Outside the header on purpose: a sticky element is bounded by its
          containing block, and inside the header it stopped following you the
          moment the header scrolled past. */}
      <nav className="sia-rail-wrap" aria-label="Sections">
        <div className="mx-auto w-full max-w-[1400px] px-4 sm:px-7">
          <div className="sia-rail" role="tablist" data-rail>
            {SECTIONS.map((s) => (
              <button
                key={s.id}
                role="tab"
                aria-selected={section === s.id}
                className="sia-tab"
                onClick={() => go(s.id)}
              >
                {s.label}
                {s.id === "improvements" && (
                  <span className="sia-tab-count" data-tone={open ? "need" : undefined}>
                    {open}
                  </span>
                )}
                {s.id === "apps" && <span className="sia-tab-count">{si.summary.apps}</span>}
              </button>
            ))}
          </div>
        </div>
      </nav>

      {/* --- body -------------------------------------------------------------- */}
      {/* min-h keeps the foot of the page below the fold while the scan is
          still running. Without it the footer sat in view on a short loading
          screen and was shoved thousands of pixels down when the board
          arrived — a layout shift of almost a whole screen (CLS 0.99). */}
      <main
        id="sia-board"
        tabIndex={-1}
        className="mx-auto w-full max-w-[1400px] flex-1 px-4 py-6 sm:px-7 min-h-[78dvh]"
      >
        {/* The apps themselves need no server: every record ships with the
            page, so the board is drawn on the first frame and the live counts
            (crashes, queued work) fill in behind it. Only the sections that
            depend on your stored decisions wait — a denied idea must never
            flash back onto the board. */}
        {si.phase === "loading" && section === "apps" && (
          <AppsBoard
            tiles={si.tiles}
            selected={slug}
            onSelect={pickApp}
            onDeepen={(s) => void si.deepen(s)}
            thinking={si.thinking}
          />
        )}
        {si.phase === "loading" && section !== "apps" && (
          <p className="sia-glass p-8 text-center text-[15px] text-[var(--sia-muted)]">Reading your apps…</p>
        )}

        {si.phase === "signed-out" && (
          <div className="sia-glass p-8 text-center">
            <h2 className="text-[20px] font-semibold">Sign in to see your apps&apos; improvements</h2>
            <p className="mx-auto mt-2 max-w-[48ch] text-[15px] text-[var(--sia-muted)]">
              Decisions are kept per account, so accepting something here puts it in your build queue and nobody
              else&apos;s.
            </p>
            <Link href="/login" className="sia-btn mt-5 inline-flex" data-kind="yes">
              Sign in
            </Link>
          </div>
        )}

        {si.phase === "error" && (
          <div className="sia-glass p-8 text-center">
            <h2 className="text-[20px] font-semibold">That didn&apos;t load</h2>
            <p className="mx-auto mt-2 max-w-[52ch] text-[15px] text-[var(--sia-muted)]">{si.problem}</p>
            <button className="sia-btn mt-5" data-kind="yes" onClick={si.rescan}>
              Try again
            </button>
          </div>
        )}

        {si.phase === "ready" && (
          <>
            {si.problem && (
              <p className="sia-glass-flat mb-5 flex flex-wrap items-center gap-3 p-4 text-[15px] text-[var(--sia-muted)]">
                <span className="flex-1">{si.problem}</span>
                <button className="sia-btn" data-size="sm" data-kind="quiet" onClick={si.rescan}>
                  Scan again
                </button>
              </p>
            )}

            {section === "apps" && (
              /* What is broken right now, worst first — the owner asked for the
                 error features here (2026-12-24). It shows nothing at all when
                 nothing needs fixing. */
              <BrokenNow />
            )}

            {section === "apps" && (
              <AppsBoard
                tiles={si.tiles}
                selected={slug}
                onSelect={pickApp}
                onDeepen={(s) => void si.deepen(s)}
                thinking={si.thinking}
              />
            )}

            {section === "improvements" && (
              <IdeaBoard
                board={si.board}
                view={view}
                onView={setView}
                kind={kind}
                onKind={setKind}
                slug={slug}
                appName={appName}
                onClearApp={() => setSlug("")}
                busy={si.busy}
                onAccept={(i) => void si.acceptIdea(i)}
                onDeny={(i, note) => void si.denyIdea(i, note)}
                onShip={(i) => void si.shipIdea(i)}
                onReopen={(i) => void si.reopenIdea(i)}
                primaryOnBoard={primaryOnBoard}
              />
            )}

            {section === "idea" && (
              <IdeaChat
                turns={si.doc.chat}
                openApp={slug}
                openAppName={appName}
                thinking={si.thinking}
                busy={!!si.busy}
                onSay={(text) => void si.say(text, slug || undefined)}
              />
            )}

            {section === "queue" && (
              <div className="sia-embed sia-embed-fill h-[calc(100dvh-260px)] min-h-[560px]">
                <CommandCenter embedded />
              </div>
            )}

            {section === "history" && (
              <div className="space-y-3">
                <p className="text-[15px] text-[var(--sia-muted)]">
                  Every change ever shipped, per app — the original Projects Timeline, with its records, features and
                  folders exactly where they were.
                </p>
                <div className="sia-embed sia-embed-fill h-[calc(100dvh-300px)] min-h-[560px]">
                  <AppShell chromeless />
                </div>
              </div>
            )}
          </>
        )}
      </main>

      {/* The page promises it is always looking. The foot of the page is where
          it closes the loop: when it last looked, and a way to make it look
          now — so the scroll ends on something, not on a half-empty row. */}
      <footer className="mx-auto flex w-full max-w-[1400px] flex-wrap items-center gap-3 px-4 pb-8 pt-2 sm:px-7">
        <p className="flex-1 text-[15px] text-[var(--sia-muted)]">
          {si.scanning
            ? "Looking through your apps right now…"
            : si.scannedAt
              ? `Last looked ${secondsAgo(si.scannedAt)}. It looks again every minute while this page is open.`
              : "It looks again every minute while this page is open."}
        </p>
        <button className="sia-btn" data-kind="quiet" disabled={si.scanning} onClick={si.rescan}>
          {si.scanning ? "Looking…" : "Look now"}
        </button>
      </footer>
    </div>
  );
}

function Stat({ label, value, tone }: { label: string; value: number; tone?: "need" }) {
  return (
    // A <dl> row: the figure and its word are one thing to a screen reader.
    // No odometer here. These four are the page's headline numbers and the
    // primary button quotes one of them — a tile still climbing to 128 beside
    // a button that already says 128 is the page contradicting itself, and the
    // digits being added was the layout shift. The per-app counts still tick.
    <div className="sia-glass-flat min-w-0 px-2 py-2.5 sm:min-w-[84px] sm:px-3.5">
      <dd
        className="sia-mono text-[22px] font-semibold leading-none tabular-nums sm:text-[26px]"
        style={tone === "need" ? { color: "var(--sia-need)" } : undefined}
      >
        {value}
      </dd>
      {/* Plain case and no tracking on a phone: four tiles across 375px left
          about 60px of room, and uppercase + tracking cut "shipped" to
          "SHIPP…". A label nobody can finish reading is a hidden feature. */}
      <dt className="mt-1 text-[15px] leading-tight text-[var(--sia-faint)] sm:uppercase sm:tracking-[0.14em]">
        {label}
      </dt>
    </div>
  );
}

/**
 * The one line that proves the page is looking: what it read, and when.
 *
 * It names the signals it actually reached. A crash log that refused or a
 * 24/7 queue with no database is simply left out — saying "read the crash
 * log" when it 401'd would be the kind of invented progress this hub does
 * not do.
 */
function scanLine(si: ReturnType<typeof useSelfImproving>): string {
  if (si.phase !== "ready") return "Starting up…";
  if (si.scanning) return "Looking through your apps right now…";
  const read = [
    `${si.summary.apps} app records`,
    si.reached.crashes ? "the crash log" : "",
    si.reached.queue ? "your build queue" : "",
    si.reached.tasks ? "the 24/7 queue" : "",
  ].filter(Boolean);
  // And it says what it could NOT reach, rather than quietly scanning less.
  const missed = [
    si.reached.crashes ? "" : "the crash log",
    si.reached.queue ? "" : "your build queue",
    si.reached.tasks ? "" : "the 24/7 queue",
  ].filter(Boolean);
  const when = si.scannedAt ? secondsAgo(si.scannedAt) : "";
  const found = si.summary.found;
  const couldNot = missed.length ? ` · couldn't reach ${missed.join(" or ")}, so there may be more` : "";
  return `Read ${read.join(", ")}${when ? ` ${when}` : ""} · ${found} improvement${found === 1 ? "" : "s"} found${couldNot} · looking again every minute`;
}

function secondsAgo(iso: string): string {
  const s = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 1000));
  if (s < 10) return "just now";
  if (s < 60) return `${s}s ago`;
  return `${Math.round(s / 60)} min ago`;
}
