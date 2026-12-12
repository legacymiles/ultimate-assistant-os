"use client";

// ---------------------------------------------------------------------------
// The Form Assistant panel: every answer, where it came from, and your call.
//
// The owner's rule for this surface is the Obvious Features Law, and a review
// panel is where it is easiest to break. The temptation is a tight list of
// green ticks with the detail behind a hover — which looks calm and is useless,
// because the one thing this panel exists to do is let the owner disagree with
// a specific answer in one click.
//
// So: statuses are words, not colours. Actions are labelled buttons, not
// icons. The mode is three buttons you can read, not a dropdown. Nothing that
// needs attention is below a fold — the rows are sorted so that conflicts and
// failures are at the top, and the blanks are gathered into one block at the
// bottom instead of interrupting thirty times.
//
// The source line is the trust mechanism. "Carter — you typed it on 1 Nov" is
// what makes a filled form checkable at a glance; a tick is not. So the
// source is always on screen, and the expandable part is only the longer
// explanation of how the box was matched.
// ---------------------------------------------------------------------------

import { useState } from "react";
import { Icon } from "../icons";
import { MODE_BLURB, MODE_LABEL, type AnswerStatus, type FillMode, type Origin, type Proposal } from "@/lib/new-jarvis/forms/types";
import { sureness } from "@/lib/new-jarvis/forms/resolve";
import type { UseFormAssistant } from "@/lib/new-jarvis/forms/useFormAssistant";
import type { LearnOffer } from "@/lib/new-jarvis/forms/learn";
import { describeTarget } from "@/lib/new-jarvis/forms/learn";

const MODES: FillMode[] = ["safe", "review", "manual"];

/** Words, not a colour. The colour is the second signal, never the only one. */
const STATUS: Record<AnswerStatus, { label: string; tone: string }> = {
  confirmed: { label: "Confirmed", tone: "border-emerald-500/40 bg-emerald-500/10 text-emerald-300" },
  likely: { label: "Likely match", tone: "border-sky-500/40 bg-sky-500/10 text-sky-300" },
  confirm: { label: "Needs you", tone: "border-amber-500/40 bg-amber-500/10 text-amber-300" },
  unknown: { label: "Not known", tone: "border-line bg-elevated text-ink-muted" },
  conflict: { label: "Two answers", tone: "border-fuchsia-500/40 bg-fuchsia-500/10 text-fuchsia-300" },
  sensitive: { label: "You fill this", tone: "border-rose-500/40 bg-rose-500/10 text-rose-300" },
};

export function FormAssistant({ a, onClose }: { a: UseFormAssistant; onClose: () => void }) {
  const unknowns = a.proposals.filter((p) => p.status === "unknown");
  const answerable = a.proposals.filter((p) => p.status !== "unknown");

  return (
    <section
      className="flex h-full w-full flex-col bg-canvas/95 backdrop-blur-xl"
      aria-label="Form Assistant"
    >
      <header className="shrink-0 border-b border-line px-5 py-4">
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <h2 className="text-lg font-semibold tracking-tight text-ink">Form Assistant</h2>
            <p className="mt-0.5 truncate text-xs text-ink-muted">
              {a.snapshot ? a.site || a.snapshot.url : "Nothing read yet"}
              {a.snapshot?.step ? ` · ${a.snapshot.step.label}` : ""}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-line px-3 py-1.5 text-xs text-ink-muted transition hover:bg-elevated hover:text-ink"
          >
            Close
          </button>
        </div>

        <ModeRail mode={a.mode} onMode={a.setMode} />
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
        {a.error && (
          <p className="mb-4 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
            {a.error}
          </p>
        )}

        {a.handedOver && (
          <p className="mb-4 rounded-lg border border-line bg-elevated px-3 py-2 text-xs text-ink">
            You have the browser. Jarvis will not touch this form again — the answers it filled are still in it.
          </p>
        )}

        {a.idle ? (
          <Empty onScan={() => void a.scan()} busy={a.busy} />
        ) : (
          <>
            {a.seen?.seenBefore && <SiteMemoryLine seen={a.seen} />}
            <Summary a={a} />

            {answerable.length > 0 && (
              <>
                <SectionHead
                  title="What Jarvis is answering"
                  count={answerable.length}
                  action={
                    <button
                      type="button"
                      onClick={a.approveAll}
                      className="rounded-lg border border-line bg-panel px-3 py-1.5 text-xs font-medium text-ink transition hover:bg-elevated"
                    >
                      Approve every answer
                    </button>
                  }
                />
                <ul className="space-y-2">
                  {answerable.map((p) => (
                    <Row key={p.ref} p={p} a={a} />
                  ))}
                </ul>
              </>
            )}

            {unknowns.length > 0 && <Unknowns rows={unknowns} a={a} />}
            {a.offers.length > 0 && <Offers offers={a.offers} a={a} />}
          </>
        )}
      </div>

      {!a.idle && (
        <footer className="shrink-0 border-t border-line bg-panel/80 px-5 py-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void a.fill()}
              disabled={Boolean(a.busy) || a.handedOver}
              className="rounded-xl bg-accent px-4 py-2.5 text-sm font-semibold text-canvas transition hover:bg-accent-2 disabled:opacity-40"
            >
              {a.busy === "filling" ? "Filling…" : a.busy === "checking" ? "Checking…" : "Fill the form"}
            </button>
            <button
              type="button"
              onClick={() => void a.scan(a.snapshot?.tabId)}
              disabled={Boolean(a.busy)}
              className="rounded-xl border border-line bg-panel px-4 py-2.5 text-sm font-medium text-ink transition hover:bg-elevated disabled:opacity-40"
            >
              Read the page again
            </button>
            <button
              type="button"
              onClick={a.handOver}
              disabled={a.handedOver}
              className="ml-auto rounded-xl border border-line px-4 py-2.5 text-sm font-medium text-ink-muted transition hover:bg-elevated hover:text-ink disabled:opacity-40"
            >
              I'll take over
            </button>
          </div>
          <p className="mt-2 text-[11px] text-ink-faint">
            Jarvis never submits a form, accepts terms, signs anything or pays. That stays yours.
          </p>
        </footer>
      )}
    </section>
  );
}

/** Three buttons you can read, because this is the setting that matters most. */
function ModeRail({ mode, onMode }: { mode: FillMode; onMode: (m: FillMode) => void }) {
  return (
    <div className="mt-4">
      <div className="grid grid-cols-3 gap-1.5 rounded-xl border border-line bg-panel p-1.5">
        {MODES.map((m) => (
          <button
            key={m}
            type="button"
            onClick={() => onMode(m)}
            aria-pressed={mode === m}
            className={`rounded-lg px-2 py-2 text-xs font-medium transition ${
              mode === m ? "bg-accent text-canvas" : "text-ink-muted hover:bg-elevated hover:text-ink"
            }`}
          >
            {MODE_LABEL[m]}
          </button>
        ))}
      </div>
      <p className="mt-1.5 text-[11px] text-ink-faint">{MODE_BLURB[mode]}</p>
    </div>
  );
}

function Empty({ onScan, busy }: { onScan: () => void; busy: string }) {
  return (
    <div className="rounded-2xl border border-line bg-panel p-6 text-center">
      <p className="text-sm text-ink">Open the page with the form on it, then read it.</p>
      <p className="mx-auto mt-1.5 max-w-sm text-xs text-ink-muted">
        Jarvis looks at every box, works out what each one is asking, and finds the answer in your Profile and your
        Life Record. It fills nothing until you have seen it.
      </p>
      <button
        type="button"
        onClick={onScan}
        disabled={Boolean(busy)}
        className="mt-4 rounded-xl bg-accent px-5 py-2.5 text-sm font-semibold text-canvas transition hover:bg-accent-2 disabled:opacity-40"
      >
        {busy === "reading" ? "Reading the page…" : busy === "matching" ? "Working out the fields…" : "Read this form"}
      </button>
    </div>
  );
}

function SiteMemoryLine({ seen }: { seen: NonNullable<UseFormAssistant["seen"]> }) {
  return (
    <p className="mb-3 flex items-start gap-2 rounded-lg border border-line bg-panel px-3 py-2 text-[11px] text-ink-muted">
      <Icon.Clock width={12} height={12} className="mt-0.5 shrink-0" />
      <span>
        You have filled this form before
        {seen.lastRun ? ` — last time Jarvis answered ${seen.lastRun.verified} of its questions` : ""}.
        {seen.changed
          ? ` ${seen.newControls.length} ${seen.newControls.length === 1 ? "box is" : "boxes are"} new since then: ${seen.newControls.slice(0, 3).join(", ")}.`
          : " Nothing about it has changed."}
      </span>
    </p>
  );
}

/** Big numbers with words under them. A count nobody can read is decoration. */
function Summary({ a }: { a: UseFormAssistant }) {
  const s = a.summary;
  const tiles: { n: number; label: string; tone?: string }[] = [
    { n: s.verified, label: "filled and checked", tone: "text-emerald-300" },
    { n: s.failed, label: "did not stick", tone: s.failed ? "text-rose-300" : undefined },
    { n: s.waiting + s.conflicts, label: "need you", tone: s.waiting + s.conflicts ? "text-amber-300" : undefined },
    { n: s.unknown, label: "not known" },
    { n: s.sensitive, label: "yours to type", tone: s.sensitive ? "text-rose-300" : undefined },
  ];
  return (
    <div className="mb-4 grid grid-cols-5 gap-2">
      {tiles.map((t) => (
        <div key={t.label} className="rounded-xl border border-line bg-panel px-2 py-2.5 text-center">
          <div className={`text-xl font-semibold tabular-nums ${t.tone ?? "text-ink"}`}>{t.n}</div>
          <div className="mt-0.5 text-[10px] leading-tight text-ink-muted">{t.label}</div>
        </div>
      ))}
    </div>
  );
}

function SectionHead({ title, count, action }: { title: string; count: number; action?: React.ReactNode }) {
  return (
    <div className="mb-2 mt-5 flex items-center gap-2 first:mt-0">
      <h3 className="text-xs font-semibold uppercase tracking-wide text-ink-muted">{title}</h3>
      <span className="rounded-full border border-line bg-panel px-1.5 py-0.5 text-[10px] tabular-nums text-ink-faint">{count}</span>
      {action && <span className="ml-auto">{action}</span>}
    </div>
  );
}

/** How sure Jarvis is about this row, as a word and a number you can see. */
function Sureness({ p }: { p: Proposal }) {
  // Grounded comes from the origin, not from the status: `statusFrom` folds
  // "not confirmed" and "only roughly matches" into the same "confirm", and
  // those two deserve different words.
  const grounded = p.origin?.kind === "profile" ? p.origin.confirmed : true;
  const sure = sureness(p.confidence, grounded);
  return (
    <span
      title={sure.why}
      aria-label={`${sure.label} \u2014 ${sure.pct} out of 100. ${sure.why}`}
      className="flex items-center gap-1 text-[10px] text-ink-muted"
    >
      <span className="font-medium text-ink">{sure.label}</span>
      {/* A bar as well as the number: the length is readable at a glance,
          which the digits are not at this size. */}
      <span aria-hidden className="relative block h-1 w-10 overflow-hidden rounded-full bg-line">
        <span className="absolute inset-y-0 left-0 rounded-full bg-accent" style={{ width: `${sure.pct}%` }} />
      </span>
      <span aria-hidden>{sure.pct}</span>
    </span>
  );
}

/** One field: the question, the answer, where it came from, and your options. */
function Row({ p, a }: { p: Proposal; a: UseFormAssistant }) {
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(p.value ?? "");
  const status = STATUS[p.status];
  const settled = p.decision === "approved" || p.decision === "rejected" || p.decision === "skipped";

  return (
    <li
      className={`rounded-xl border bg-panel p-3 transition ${
        p.verified === false ? "border-rose-500/40" : "border-line"
      } ${p.decision === "rejected" || p.decision === "skipped" ? "opacity-55" : ""}`}
    >
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium text-ink">{p.question}</p>

          {p.status === "sensitive" ? (
            <p className="mt-1 text-xs text-ink-muted">{p.why}</p>
          ) : (
            <>
              {editing ? (
                <div className="mt-1.5 flex gap-1.5">
                  <input
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    autoFocus
                    aria-label={`Your answer for ${p.question}`}
                    className="min-w-0 flex-1 rounded-lg border border-line bg-canvas px-2.5 py-1.5 font-mono text-xs text-ink outline-none focus:border-accent"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      a.decide(p.ref, "edited", draft);
                      setEditing(false);
                    }}
                    className="rounded-lg bg-accent px-3 py-1.5 text-xs font-semibold text-canvas"
                  >
                    Use this
                  </button>
                </div>
              ) : (
                <p className="mt-1 break-words font-mono text-[13px] text-ink">
                  {p.value || <span className="font-sans text-xs italic text-ink-faint">left blank</span>}
                </p>
              )}
              {p.origin && <p className="mt-1 text-[11px] text-ink-muted">{originLine(p.origin)}</p>}
            </>
          )}

          {p.verifyNote && <p className="mt-1.5 text-[11px] text-rose-300">{p.verifyNote}</p>}

          {p.others?.length ? <Disagreement p={p} a={a} /> : null}
        </div>

        <div className="flex shrink-0 flex-col items-end gap-1.5">
          <span className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${status.tone}`}>{status.label}</span>
          {/* How sure, in words. The number was computed on every row and shown
              on none of them, so deciding whether to approve meant opening
              "Why this answer" first. */}
          {p.status !== "sensitive" && p.value ? <Sureness p={p} /> : null}
          {p.reused && <span className="text-[10px] text-ink-faint">reused mapping</span>}
          {p.verified === true && <span className="text-[10px] text-emerald-400">checked on the page</span>}
        </div>
      </div>

      <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
        {p.status === "sensitive" ? (
          <Action label="Take me to the box" onClick={() => void a.reveal(p.ref)} />
        ) : (
          <>
            {!settled && p.value && <Action label="Approve" onClick={() => a.decide(p.ref, "approved")} primary />}
            {!settled && <Action label="Reject" onClick={() => a.decide(p.ref, "rejected")} />}
            {!settled && <Action label="Skip" onClick={() => a.decide(p.ref, "skipped")} />}
            {settled && <span className="text-[11px] text-ink-muted">You {p.decision} this.</span>}
            <Action label={editing ? "Cancel" : "Edit"} onClick={() => setEditing((v) => !v)} />
            <Action label="Take me to the box" onClick={() => void a.reveal(p.ref)} />
          </>
        )}
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="ml-auto text-[11px] text-ink-muted underline decoration-dotted transition hover:text-ink"
        >
          {open ? "Hide why" : "Why this answer"}
        </button>
      </div>

      {open && (
        <p className="mt-2 rounded-lg border border-line bg-canvas px-2.5 py-2 text-[11px] leading-relaxed text-ink-muted">
          {p.why}
          {p.recordKey ? <span className="mt-1 block font-mono text-ink-faint">field: {p.recordKey}</span> : null}
        </p>
      )}
    </li>
  );
}

function Action({ label, onClick, primary = false }: { label: string; onClick: () => void; primary?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={
        primary
          ? "rounded-lg bg-accent/15 px-2.5 py-1 text-[11px] font-semibold text-accent transition hover:bg-accent/25"
          : "rounded-lg border border-line px-2.5 py-1 text-[11px] text-ink-muted transition hover:bg-elevated hover:text-ink"
      }
    >
      {label}
    </button>
  );
}

/**
 * Every blank, in one block.
 *
 * The brief is explicit that the owner must not be interrupted once per
 * missing field, and this is where that promise is kept: the whole set of
 * things Jarvis did not know is one list with one input each, answered in a
 * single pass whenever the owner feels like it.
 */
function Unknowns({ rows, a }: { rows: Proposal[]; a: UseFormAssistant }) {
  return (
    <>
      <SectionHead title="Jarvis did not know these" count={rows.length} />
      <p className="mb-2 text-[11px] text-ink-muted">
        These are blank and will stay blank. Answer any of them here and Jarvis will fill them in — and afterwards
        offer to remember them, so the next form already knows.
      </p>
      <ul className="space-y-2">
        {rows.map((p) => (
          <UnknownRow key={p.ref} p={p} a={a} />
        ))}
      </ul>
    </>
  );
}

/**
 * Two answers, next to each other, both readable.
 *
 * The whole point of telling someone their records disagree is that they can
 * settle it. That needs both values on screen at once — this block used to
 * list only where the other answer came from ("Profile › About me, confirmed
 * 4 Aug"), which names the disagreement without showing it and sends the
 * owner off to look the rival up. Choosing one here is recorded as their own
 * edit, which is what it is: a person deciding, not a model guessing.
 *
 * Nothing is written back to the stores from here. Picking a side answers
 * THIS box; the standing disagreement is still a disagreement, and the panel
 * offers to fix it properly afterwards.
 */
function Disagreement({ p, a }: { p: Proposal; a: UseFormAssistant }) {
  const sides = [
    { value: p.value ?? "", origin: p.origin, picked: true },
    ...(p.others ?? []).map((o) => ({ value: o.value, origin: o.origin, picked: false })),
  ];
  return (
    <div className="mt-2 rounded-lg border border-fuchsia-500/30 bg-fuchsia-500/5 p-2">
      <p className="text-[10px] font-semibold uppercase tracking-wide text-fuchsia-300">
        Two answers on file — which one?
      </p>
      <div className="mt-1.5 grid gap-1.5 sm:grid-cols-2">
        {sides.map((side, i) => (
          <div key={i} className="rounded-lg border border-line bg-panel p-2">
            <p className="font-mono text-xs break-words text-ink">{side.value || "—"}</p>
            <p className="mt-1 text-[11px] text-ink-muted">{side.origin ? originLine(side.origin) : "no source"}</p>
            <button
              type="button"
              onClick={() => a.decide(p.ref, "edited", side.value)}
              className="mt-1.5 w-full rounded-md border border-line px-2 py-1 text-[11px] font-medium text-ink transition hover:border-accent hover:text-accent"
            >
              Use this one
            </button>
          </div>
        ))}
      </div>
      <p className="mt-1.5 text-[11px] text-ink-faint">
        Jarvis will not choose for you. Pick one, or type your own answer below.
      </p>
    </div>
  );
}

function UnknownRow({ p, a }: { p: Proposal; a: UseFormAssistant }) {
  const [draft, setDraft] = useState("");
  return (
    <li className="rounded-xl border border-line bg-panel p-3">
      <p className="text-sm font-medium text-ink">{p.question}</p>
      <p className="mt-0.5 text-[11px] text-ink-muted">{p.why}</p>
      <div className="mt-2 flex gap-1.5">
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Your answer"
          aria-label={`Your answer for ${p.question}`}
          className="min-w-0 flex-1 rounded-lg border border-line bg-canvas px-2.5 py-1.5 font-mono text-xs text-ink outline-none placeholder:font-sans placeholder:text-ink-faint focus:border-accent"
        />
        <button
          type="button"
          onClick={() => draft.trim() && a.decide(p.ref, "edited", draft)}
          className="rounded-lg bg-accent px-3 py-1.5 text-xs font-semibold text-canvas transition hover:bg-accent-2"
        >
          Use this
        </button>
        <Action label="Take me to it" onClick={() => void a.reveal(p.ref)} />
      </div>
    </li>
  );
}

/** "You told this form something new. Keep it?" Never saved without a click. */
function Offers({ offers, a }: { offers: LearnOffer[]; a: UseFormAssistant }) {
  return (
    <>
      <SectionHead title="Worth remembering?" count={offers.length} />
      <ul className="space-y-2">
        {offers.map((o) => (
          <li key={o.id} className="rounded-xl border border-accent/30 bg-accent/5 p-3">
            <p className="text-sm text-ink">{o.preview}</p>
            <p className="mt-0.5 text-[11px] text-ink-muted">Would be saved to {describeTarget(o.target, null)}.</p>

            {o.conflict && (
              <div className="mt-2 rounded-lg border border-fuchsia-500/30 bg-fuchsia-500/5 p-2">
                <p className="text-[10px] font-semibold uppercase tracking-wide text-fuchsia-300">Already on file</p>
                <p className="mt-0.5 font-mono text-[11px] text-ink">{o.conflict.value}</p>
                <p className="mt-0.5 text-[11px] text-ink-muted">{originLine(o.conflict.origin)}</p>
                <p className="mt-1 text-[11px] text-ink-faint">Keeping the new one replaces this. You can undo it in Profile.</p>
              </div>
            )}

            <div className="mt-2.5 flex flex-wrap gap-1.5">
              <Action label={o.conflict ? "Replace what's on file" : "Keep it"} onClick={() => a.keep(o.id)} primary />
              <Action label="No thanks" onClick={() => a.dismissOffer(o.id)} />
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}

/** Where a value came from, in one line the owner can check. */
function originLine(o: Origin): string {
  if (o.kind === "record") {
    const doc = o.document ? ` · read off ${o.document}` : "";
    return `${o.label} · ${sourceWord(o.source)}${doc}`;
  }
  if (o.kind === "profile") {
    return `${o.path} › ${o.label} · ${o.confirmed ? "confirmed by you" : "a Jarvis draft you have not confirmed"}`;
  }
  if (o.kind === "prior") return `Pinned to ${o.site}`;
  return "You typed it just now";
}

function sourceWord(source: "you" | "document" | "jarvis"): string {
  if (source === "you") return "you typed it";
  if (source === "document") return "read off a document";
  return "Jarvis wrote it";
}
