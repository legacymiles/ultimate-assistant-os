"use client";

// ---------------------------------------------------------------------------
// The accept / deny board.
//
// One card, one decision. Everything needed to make that decision is on the
// card and nothing has to be opened to see it: what would change, why, what
// was actually noticed, how sure the scanner is, and what the first move
// would be. The two buttons are the same size as each other and bigger than
// anything else on the card, because they are the point of the page.
//
// Accept files the whole brief into that app's build queue. Deny is final:
// the scanner reruns every minute, so without a remembered "no" the same card
// would be back before the page finished loading.
// ---------------------------------------------------------------------------

import { useState } from "react";
import { IMPROVE_KINDS, type ImproveKind, type Improvement } from "@/lib/self-improving/types";
import { BOARD_VIEWS, type Board, type BoardView } from "@/lib/self-improving/decide";

const KIND_LABEL = Object.fromEntries(IMPROVE_KINDS.map((k) => [k.id, k.label])) as Record<ImproveKind, string>;

function when(iso: string): string {
  const mins = Math.floor((Date.now() - Date.parse(iso)) / 60_000);
  if (!Number.isFinite(mins)) return "";
  if (mins < 2) return "just now";
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? "" : "s"} ago`;
  const days = Math.floor(hours / 24);
  return days === 1 ? "yesterday" : `${days} days ago`;
}

export function IdeaBoard({
  board,
  view,
  onView,
  kind,
  onKind,
  slug,
  appName,
  onClearApp,
  busy,
  onAccept,
  onDeny,
  onShip,
  onReopen,
  primaryOnBoard,
}: {
  board: Board;
  view: BoardView;
  onView: (v: BoardView) => void;
  kind: ImproveKind | "all";
  onKind: (k: ImproveKind | "all") => void;
  slug: string;
  appName: string;
  onClearApp: () => void;
  busy: string | null;
  onAccept: (i: Improvement) => void;
  onDeny: (i: Improvement, note?: string) => void;
  onShip: (i: Improvement) => void;
  onReopen: (i: Improvement) => void;
  /** The first card's Accept is the page's one primary action while it exists. */
  primaryOnBoard: boolean;
}) {
  const kinds = IMPROVE_KINDS.filter((k) => board.byKind[k.id] > 0);

  return (
    <section aria-label="Improvements to decide on" className="space-y-5">
      {/* The rail: what you are looking at. Always visible, never a dropdown. */}
      <div className="sia-rail" role="tablist" aria-label="Which improvements to show">
        {BOARD_VIEWS.map((v) => (
          <button
            key={v.id}
            role="tab"
            aria-selected={view === v.id}
            className="sia-tab"
            onClick={() => onView(v.id)}
          >
            {v.label}
            <span className="sia-tab-count" data-tone={v.id === "open" && board.counts.open ? "need" : undefined}>
              {board.counts[v.id]}
            </span>
          </button>
        ))}
      </div>

      {(slug || kinds.length > 1) && (
        <div className="flex flex-wrap items-center gap-2">
          {slug && (
            <button className="sia-btn" data-size="sm" onClick={onClearApp}>
              {appName} ✕
            </button>
          )}
          {kinds.length > 1 && (
            <>
              <button
                className="sia-btn"
                data-size="sm"
                data-kind={kind === "all" ? undefined : "quiet"}
                onClick={() => onKind("all")}
              >
                Everything
              </button>
              {kinds.map((k) => (
                <button
                  key={k.id}
                  className="sia-btn"
                  data-size="sm"
                  data-kind={kind === k.id ? undefined : "quiet"}
                  // aria-label rather than title: a title would REPLACE the
                  // visible label for a screen reader, so the chip would be
                  // announced as its explanation and never as its name.
                  aria-label={`${k.label} — ${k.blurb} — ${board.byKind[k.id]}`}
                  aria-pressed={kind === k.id}
                  onClick={() => onKind(kind === k.id ? "all" : k.id)}
                >
                  {k.label} · {board.byKind[k.id]}
                </button>
              ))}
            </>
          )}
        </div>
      )}

      {board.ideas.length === 0 ? (
        <p className="sia-glass p-8 text-center text-[15px] text-[var(--sia-muted)]">
          {view === "open"
            ? "Nothing waiting on you. The scan runs again every minute, and anything new lands here."
            : view === "accepted"
              ? "Nothing accepted yet. Accepting an idea files it straight into that app's build queue."
              : view === "shipped"
                ? "Nothing marked shipped yet."
                : "You haven't said no to anything yet."}
        </p>
      ) : (
        <div data-component="@aceternity/animated-list" className="grid gap-4">
          {board.ideas.map((idea, n) => (
            <IdeaCard
              key={idea.id}
              idea={idea}
              rank={n}
              view={view}
              busy={busy === idea.id}
              queued={board.decisions[idea.id]?.queueId}
              note={board.decisions[idea.id]?.note}
              onAccept={onAccept}
              onDeny={onDeny}
              onShip={onShip}
              onReopen={onReopen}
              primary={primaryOnBoard && n === 0}
            />
          ))}
        </div>
      )}
    </section>
  );
}

function IdeaCard({
  idea,
  rank,
  view,
  busy,
  queued,
  note,
  onAccept,
  onDeny,
  onShip,
  onReopen,
  primary,
}: {
  idea: Improvement;
  rank: number;
  view: BoardView;
  busy: boolean;
  queued?: string;
  note?: string;
  onAccept: (i: Improvement) => void;
  onDeny: (i: Improvement, note?: string) => void;
  onShip: (i: Improvement) => void;
  onReopen: (i: Improvement) => void;
  primary: boolean;
}) {
  const [why, setWhy] = useState<string | null>(null);

  return (
    <article className="sia-card" style={{ animationDelay: `${Math.min(rank, 8) * 45}ms` }}>
      <div className="flex flex-wrap items-center gap-2.5">
        <span className="sia-kind" data-kind={idea.kind}>
          {KIND_LABEL[idea.kind]}
        </span>
        <span className="text-[15px] font-semibold text-[var(--sia-muted)]">{idea.app}</span>
        <span className="text-[15px] text-[var(--sia-faint)]">· {idea.effort}</span>
        <span className="text-[15px] text-[var(--sia-faint)]">· raised {when(idea.at)}</span>
        <div className="ml-auto flex items-center gap-2.5">
          <div className="sia-conf w-[88px]" title={`${idea.confidence}% sure this is real`}>
            <i style={{ width: `${idea.confidence}%` }} />
          </div>
          <span className="sia-mono text-[15px] text-[var(--sia-faint)]">{idea.confidence}%</span>
        </div>
      </div>

      <h2 className="mt-3 text-[20px] font-semibold leading-snug tracking-[-0.02em] sm:text-[22px]">{idea.title}</h2>
      <p className="mt-2 max-w-[72ch] text-[15px] leading-relaxed text-[var(--sia-muted)]">{idea.why}</p>

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <div className="sia-glass-flat p-3.5">
          <p className="text-[15px] uppercase tracking-[0.14em] text-[var(--sia-faint)]">What was noticed</p>
          <ul className="mt-2 space-y-1.5">
            {idea.evidence.map((e, i) => (
              <li key={i} className="sia-mono text-[15px] leading-snug text-[var(--sia-muted)]">
                {e}
              </li>
            ))}
          </ul>
        </div>
        <div className="sia-glass-flat p-3.5">
          <p className="text-[15px] uppercase tracking-[0.14em] text-[var(--sia-faint)]">First step</p>
          <p className="mt-2 text-[15px] leading-snug text-[var(--sia-muted)]">{idea.firstStep}</p>
        </div>
      </div>

      {note && (
        <p className="mt-3 text-[15px] text-[var(--sia-faint)]">
          You said no because: <span className="text-[var(--sia-muted)]">{note}</span>
        </p>
      )}
      {view === "accepted" && (
        <p className="mt-3 text-[15px] text-[var(--sia-live)]">
          Filed in {idea.slug ? `${idea.app}'s` : "the hub's"} build queue{queued ? ` · ${queued}` : ""}. Claude Code
          picks it up next time it works the queue.
        </p>
      )}

      {/* The decision. Same weight, same size, nothing between them. */}
      {view === "open" && why === null && (
        <div className="mt-5 flex flex-wrap gap-3">
          <button
            className="sia-btn flex-1 sm:flex-none sm:min-w-[200px]"
            data-kind="yes"
            data-primary={primary ? "" : undefined}
            disabled={busy}
            onClick={() => onAccept(idea)}
          >
            {busy ? "Filing…" : "Accept — build it"}
          </button>
          <button className="sia-btn flex-1 sm:flex-none sm:min-w-[160px]" data-kind="no" disabled={busy} onClick={() => setWhy("")}>
            Deny
          </button>
        </div>
      )}

      {view === "open" && why !== null && (
        <div className="mt-5 space-y-3">
          <label className="block text-[15px] text-[var(--sia-muted)]" htmlFor={`why-${idea.id}`}>
            Why not? (optional — it stops Jarvis suggesting this direction again)
          </label>
          <input
            id={`why-${idea.id}`}
            value={why}
            onChange={(e) => setWhy(e.target.value)}
            placeholder="Not worth it right now"
            className="sia-focus w-full rounded-xl border border-[var(--sia-line-2)] bg-[rgba(255,255,255,0.04)] px-4 py-3 text-[15px] outline-none"
          />
          <div className="flex flex-wrap gap-3">
            <button className="sia-btn" data-kind="no" disabled={busy} onClick={() => onDeny(idea, why || undefined)}>
              {busy ? "Saving…" : "Yes, never show it again"}
            </button>
            <button className="sia-btn" data-kind="quiet" onClick={() => setWhy(null)}>
              Keep it
            </button>
          </div>
        </div>
      )}

      {view === "accepted" && (
        <div className="mt-5 flex flex-wrap gap-3">
          <button className="sia-btn" data-kind="yes" disabled={busy} onClick={() => onShip(idea)}>
            It&apos;s shipped
          </button>
          <button className="sia-btn" data-kind="quiet" disabled={busy} onClick={() => onReopen(idea)}>
            Put it back
          </button>
        </div>
      )}

      {(view === "denied" || view === "shipped") && (
        <div className="mt-5">
          <button className="sia-btn" data-kind="quiet" disabled={busy} onClick={() => onReopen(idea)}>
            {view === "denied" ? "Reconsider it" : "Put it back on the board"}
          </button>
        </div>
      )}
    </article>
  );
}
