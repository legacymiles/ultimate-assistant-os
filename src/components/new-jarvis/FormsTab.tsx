"use client";

// ---------------------------------------------------------------------------
// Forms: tell it a detail, pick a page, watch it fill.
//
// What this tab was: an install panel, a list of what a browser extension had
// captured, and one button that read "whatever page the browser is looking at".
// Every complaint about it came from the same root — the button could not be
// AIMED. With two tabs open it read the wrong one and said "there is no form on
// this page", which looks exactly like a broken button.
//
// What it is now, in the order the owner works:
//
//   1. THE CHAT. The one Jarvis harness (`JarvisChatPane`, purpose "forms" —
//      see lib/jarvis-chat/purposes.ts), not a second chat loop. It is here
//      because the questions a form leaves blank are the questions this chat
//      should be asking, and the answers belong on a profile.
//   2. WAITING FOR YOU. What the chat was told, one card each, Keep it / Not
//      that. The chat proposes; it never writes. One doorway into the owner's
//      record, with their hand on it.
//   3. FILL A FORM, as three numbered steps that each actually do something:
//      which page (from the real list of what is open), whose form it is
//      (personal or a business — the profile cards ARE the picker), then fill.
//   4. FROM YOUR BROWSER. The extension and its captures, unchanged.
//
// The look is the house standard: dark glass, one accent, big labelled buttons,
// nothing hidden behind an icon, and a feature rail at the top so every part of
// the page is nameable and reachable in one press.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "../icons";
import { JarvisChatPane } from "../jarvis-chat/JarvisChatPane";
import { BorderBeam } from "../magicui/border-beam";
import { useRemotePull } from "@/lib/sync/useSync";
import { RecordCaptures } from "../jarvis/RecordCaptures";
import { ApprovalPopup } from "./ApprovalPopup";
import { IntakeQueue } from "./forms/IntakeQueue";
import { PagePicker, hostOf } from "./forms/PagePicker";
import { ProfilePicker } from "./forms/ProfilePicker";
import { formsQuick } from "@/lib/new-jarvis/forms/quick";
import { pendingApprovals } from "@/lib/new-jarvis/approvals";
import { getRecord, saveRecord, RECORD_KEY } from "@/lib/jarvis/record/store";
import { INTAKE_KEY, useIntake } from "@/lib/new-jarvis/forms/useIntake";
import { keptToday, receiptsOf } from "@/lib/new-jarvis/forms/receipts";
import { scopeLine } from "@/lib/new-jarvis/forms/scope";
import type { UseFormAssistant } from "@/lib/new-jarvis/forms/useFormAssistant";
import type { LifeRecord } from "@/lib/jarvis/record/types";

const ACCENT = "#47e8ff";

/**
 * Publish the fillable half of the record.
 *
 * The extension types from a snapshot this app keeps server-side, because a
 * content script on someone else's website cannot read this browser's storage.
 * Sensitive fields are stripped before anything is written down, server-side,
 * on purpose — so this is not the record, it is the part of it that may be
 * typed into a form.
 */
function publish(record: LifeRecord) {
  void fetch("/api/jarvis/record/snapshot", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ record }),
  }).catch(() => {
    // A failed publish only means the extension fills from a slightly older
    // snapshot. It must never cost the owner the edit they just made.
  });
}

/** The parts of this page, named, so none of them has to be discovered. */
const RAIL: { id: string; label: string; Glyph: typeof Icon.Chat }[] = [
  { id: "forms-chat", label: "Chat", Glyph: Icon.Chat },
  { id: "forms-waiting", label: "Waiting for you", Glyph: Icon.Inbox },
  { id: "forms-fill", label: "Fill a form", Glyph: Icon.File },
  { id: "forms-profiles", label: "Your profiles", Glyph: Icon.Users },
  { id: "forms-browser", label: "From your browser", Glyph: Icon.Globe },
];

export function FormsTab({
  a,
  paired,
  onOpenAssistant,
  onOpenProfiles,
  onBridgeRefresh,
}: {
  /** The ONE Form Assistant run, shared with the drawer. */
  a: UseFormAssistant;
  paired?: boolean;
  /** Show the Form Assistant drawer over the page being filled. */
  onOpenAssistant: () => void;
  onOpenProfiles?: () => void;
  /** Re-read the PC helper's health, after the page picker has started it. */
  onBridgeRefresh?: () => void;
}) {
  const [record, setRecord] = useState<LifeRecord>(() => getRecord());
  const [page, setPage] = useState("");
  const intake = useIntake();

  // What this chat is waiting on, as the one card Jarvis uses everywhere —
  // drawn in the conversation here rather than over the page.
  const chatCards = useMemo(() => pendingApprovals([], [], intake.pending), [intake.pending]);

  // What he already answered, folded into one line each and left in the
  // thread. His own words, 2026-12-26: "i already added my birthday before and
  // its gone". A card that simply disappears when you press Keep it leaves you
  // exactly as unsure as a card that never appeared.
  const receipts = useMemo(() => receiptsOf(intake.store), [intake.store]);
  const keptCount = useMemo(() => keptToday(intake.store), [intake.store]);

  /** Keep it / Not that, answered without leaving the chat. */
  const answerCard = useCallback(
    (factId: string, yes: boolean): string => {
      const fact = intake.pending.find((f) => f.id === factId);
      if (!fact) return "That one is already answered.";
      if (yes) {
        intake.keep(fact);
        return fact.op === "remove"
          ? `Taken off ${fact.profileName}. You can put it back in Profiles under "Changed today".`
          : `Saved to ${fact.profileName} › ${fact.section}.`;
      }
      intake.drop(fact);
      return fact.op === "remove" ? `Left alone — it stays on ${fact.profileName}.` : "Dropped, and not saved.";
    },
    [intake],
  );

  // This chat never raises a harness gate or a memory: those belong to the
  // Chat tab's agent, and its own popup still answers them there.
  const noGate = useCallback(() => "", []);
  const noMemory = useCallback(() => "", []);
  const openProfile = useCallback(() => onOpenProfiles?.(), [onOpenProfiles]);

  // The chat's own message box, so the card can hand him the cursor instead
  // of leaving him to find it (owner, 2026-12-28: "how will users respond and
  // say what they want to change i keep saying that").
  const chatBox = useRef<HTMLTextAreaElement | null>(null);
  const chatPane = useRef<HTMLElement | null>(null);
  const sayInstead = useCallback(() => {
    const box = chatBox.current;
    if (!box) return;
    box.scrollIntoView({ block: "nearest" });
    box.focus();
  }, []);

  // When a card arrives, show the whole chat — card and message box together.
  // On a phone the Forms page is long and the chat is a section down it, so a
  // card could land entirely below the fold, or with the box just under it
  // (measured: 11px of the box left on screen, 2026-12-28). Scrolling the
  // pane's end into view puts the question and the way to answer it, in
  // either of the three ways, in one glance.
  const cardCount = chatCards.length;
  const hadCard = useRef(0);
  useEffect(() => {
    const grew = cardCount > hadCard.current;
    hadCard.current = cardCount;
    if (!grew) return;
    // A card arriving brings the chat into view, so it is never answered by
    // somebody who had to go looking for it.
    chatPane.current?.scrollIntoView({ block: "end", behavior: "smooth" });
  }, [cardCount]);


  useRemotePull(RECORD_KEY, () => setRecord(getRecord()));
  // A detail kept on the phone should stop waiting here too.
  useRemotePull(INTAKE_KEY, () => undefined);

  // On open, not only on change. The record is edited in the Profile now, and
  // nothing there publishes — so without this the extension would fill a form
  // from whatever was true the last time this exact tab was used.
  useEffect(() => {
    publish(getRecord());
  }, []);

  // Ask the browser what is open as soon as the tab is, so step 1 is a list and
  // not a button the owner has to work out they should press. Once only: a
  // repeat on every render would poll the bridge forever.
  const asked = useRef(false);
  useEffect(() => {
    if (!paired || asked.current) return;
    asked.current = true;
    void a.loadTabs();
  }, [a, paired]);

  // A page that was closed between listing and pressing is no longer a choice.
  useEffect(() => {
    if (page && !a.tabs.some((t) => t.tabId === page)) setPage("");
  }, [a.tabs, page]);

  const change = useCallback((next: LifeRecord) => {
    const saved = saveRecord(next);
    setRecord(saved);
    publish(saved);
  }, []);

  const picked = a.tabs.find((t) => t.tabId === page);
  const canFill = Boolean(paired) && Boolean(page);

  const fillNow = useCallback(() => {
    onOpenAssistant();
    void a.scan(page || undefined);
  }, [a, onOpenAssistant, page, onOpenAssistant]);

  return (
    // pb on a phone is the dock's height plus the message bar: without it the
    // page cannot scroll its last thing clear of the dock, and the chat bar
    // ends up underneath it. Empty space at the end, no change to the look.
    <div className="mx-auto flex max-w-6xl flex-col gap-5 p-4 pb-44 sm:p-6 sm:pb-44 lg:pb-28">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight text-ink">Forms</h1>
        <p className="mt-1 max-w-[70ch] text-base leading-relaxed text-ink-muted">
          Applications, sign-ups and benefits portals, filled in from what you have on file — yours or your business&apos;s.
          Tell the chat a detail and it waits here for your yes. Nothing is ever submitted for you.
        </p>

        {/* The feature rail: every part of this page, named and one press away. */}
        <nav aria-label="Forms sections" data-rail="Forms sections" className="mt-3 flex flex-wrap gap-2">
          {RAIL.map(({ id, label, Glyph }) => (
            <a
              key={id}
              href={`#${id}`}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-line bg-panel px-3 py-1.5 text-[15px] font-medium text-ink-muted transition hover:border-line-soft hover:bg-elevated hover:text-ink"
            >
              <Glyph width={13} height={13} aria-hidden />
              {label}
              {id === "forms-waiting" && intake.pending.length > 0 && (
                <span className="rounded-full bg-amber-500/20 px-1.5 text-[15px] font-semibold tabular-nums text-amber-300">
                  {intake.pending.length}
                </span>
              )}
            </a>
          ))}
        </nav>
      </header>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
        <div className="flex min-w-0 flex-col gap-5">
          {/* --- 2. waiting for you ------------------------------------- */}
          <section id="forms-waiting" className="scroll-mt-4 rounded-2xl border border-line bg-panel">
            <header className="flex flex-wrap items-baseline gap-x-2 gap-y-1 px-4 py-3">
              <h3 className="text-base font-semibold text-ink">Waiting for you</h3>
              {intake.pending.length > 0 && (
                <span className="rounded-full border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-[15px] font-semibold tabular-nums text-amber-300">
                  {intake.pending.length}
                </span>
              )}
              <p className="w-full text-[15px] leading-snug text-ink-muted sm:w-auto sm:flex-1">
                Details the chat was told, and anything it was asked to take off. You answer each one on its card in the
                chat — this is just the list of them.
              </p>
            </header>
            <div className="border-t border-line-soft px-4 py-3">
              <IntakeQueue facts={intake.pending} said={intake.said} />
            </div>
          </section>

          {/* --- 3. fill a form ------------------------------------------ */}
          <section id="forms-fill" className="relative scroll-mt-4 overflow-hidden rounded-2xl border border-line bg-panel">
            {a.busy && (
              <BorderBeam size={140} duration={6} colorFrom={ACCENT} colorTo="#8b7bff" borderWidth={1.5} />
            )}
            <header className="px-4 py-3">
              <h3 className="text-base font-semibold text-ink">Fill a form</h3>
              <p className="mt-0.5 max-w-[70ch] text-[15px] leading-snug text-ink-muted">
                Jarvis reads every box on the page you choose, says what it is putting in each one and where that came
                from, fills them, then reads them back to check they took.
              </p>
            </header>

            <Step n={1} title="Which page has the form on it?" done={Boolean(page)}>
              <PagePicker
                pages={a.tabs}
                busy={a.tabsBusy}
                picked={page}
                paired={Boolean(paired)}
                onPick={setPage}
                onRefresh={() => void a.loadTabs()}
                onConnected={onBridgeRefresh}
                onOpen={(address) => {
                  // Opening a page IS picking it: the owner typed its address,
                  // so making them choose it again from a one-row list would be
                  // a step that asks them to confirm what they just said.
                  void a.openPage(address).then((p) => {
                    if (p) setPage(p.tabId);
                  });
                }}
              />
            </Step>

            <Step n={2} title="Whose form is this?" done={Boolean(a.scope)}>
              <p className="mb-2 text-[15px] leading-snug text-ink-muted">{scopeLine(a.scope)}</p>
              <ProfilePicker
                board={a.board}
                data={a.boardData}
                picked={a.scope?.id ?? ""}
                onPick={a.setScope}
                onOpenProfiles={onOpenProfiles}
              />
            </Step>

            <Step n={3} title="Read it and fill it in" done={false} last>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={fillNow}
                  disabled={!canFill || Boolean(a.busy)}
                  className="inline-flex items-center gap-2 rounded-xl bg-accent px-5 py-3 text-base font-semibold text-canvas transition hover:bg-accent-2 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Icon.File width={16} height={16} />
                  {a.busy === "reading"
                    ? "Reading the page…"
                    : a.busy === "matching"
                      ? "Working out the boxes…"
                      : "Read the form and fill it"}
                </button>
                {!a.idle && (
                  <button
                    type="button"
                    onClick={onOpenAssistant}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-panel px-4 py-3 text-base font-medium text-ink transition hover:bg-elevated"
                  >
                    <Icon.Eye width={14} height={14} /> Show the answers
                  </button>
                )}
              </div>
              <p className="mt-2 text-[15px] leading-snug text-ink-muted">
                {!paired
                  ? "Needs this PC connected — press Connect on the Chat tab first."
                  : !page
                    ? "Pick a page in step 1 and this turns on."
                    : `Opens the Form Assistant over ${picked?.title?.trim() || hostOf(picked?.url ?? "") || "that page"}, answering as ${a.scope?.name ?? "everything on file"}.`}
              </p>
              {a.error && (
                <p className="mt-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-[15px] text-amber-200">
                  {a.error}
                </p>
              )}
            </Step>
          </section>

          {/* --- 4. the extension and its captures ----------------------- */}
          <section id="forms-browser" className="scroll-mt-4">
            <RecordCaptures record={record} onChange={change} />
          </section>

          <section className="rounded-2xl border border-line bg-panel px-4 py-3">
            <h3 className="text-base font-semibold text-ink">What it will not do</h3>
            <ul className="mt-1.5 space-y-1 text-[15px] leading-snug text-ink-muted">
              <li>
                <span className="text-ink-muted">Submit anything.</span> Both halves stop at a filled-in form. Pressing
                send stays yours, watching or not.
              </li>
              <li>
                <span className="text-ink-muted">Read a password.</span> Password boxes, hidden inputs, file pickers and
                CAPTCHAs are not fields as far as either half is concerned.
              </li>
              <li>
                <span className="text-ink-muted">Save or delete anything by itself.</span> Every detail it was told, and
                every row it was asked to take off, comes back to you as one card with two buttons. The chat proposes;
                your yes is what writes it.
              </li>
              <li>
                <span className="text-ink-muted">Mix a business up with you.</span> Pick a business in step 2 and no other
                profile&apos;s details can reach a box on that form.
              </li>
              <li>
                <span className="text-ink-muted">Keep your Social Security number on the server.</span> It is stripped
                before the snapshot is written. If you want it typed in for you, it goes in the extension&apos;s own
                options, on that computer only.
              </li>
            </ul>
          </section>
        </div>

        {/* --- 1. the one chat ------------------------------------------- */}
        {/* It stays in this column and the rest of the page is untouched —
            his words, 2026-12-29: *"just change the chat on the side, users
            should still see profiles etc, the rest of the page should be the
            same"*. The look is his approved Polished board; in a column this
            narrow the slip reads UNDER the talk instead of beside it. */}
        <section
          ref={chatPane}
          id="forms-chat"
          // scroll-mb clears the fixed bottom dock: without it, scrolling
          // the chat into view parks the message box behind the dock.
          className="scroll-mt-4 scroll-mb-32 lg:scroll-mb-0 lg:sticky lg:top-4 lg:self-start"
        >
          <div>
            <JarvisChatPane
              purpose="forms"
              queueFolder="app:jarvis"
              accent={ACCENT}
              brainWhenAlone
              read={formsQuick}
              composerRef={chatBox}
              stickyComposer
              // The owner's approved Polished board: the slip stands in its own
              // column on the right, beside the sentence that proposed it,
              // instead of under the thread. The receipts stay with it, so what
              // was written and what is about to be read in one place.
              below={
                <>
                  <p className="njsl__live">
                    <i aria-hidden />
                    What I&apos;ll write
                  </p>
                  {chatCards.length === 0 && (
                    <p className="njsl__empty">
                      Nothing waiting. Say a detail in the box — &quot;my EIN is 88-1234567&quot; — and the
                      slip builds here, naming the profile it goes on.
                    </p>
                  )}
                  <ApprovalPopup
                    inline
                    slip
                    approvals={chatCards}
                    onGate={noGate}
                    onMemory={noMemory}
                    onProfile={answerCard}
                    onOpenProfile={openProfile}
                    onSay={sayInstead}
                  />
                  {receipts.length > 0 && (
                    <div className="njrc">
                      {keptCount > 0 && (
                        <p className="njrc__count">
                          {keptCount} kept today
                        </p>
                      )}
                      {receipts.map((r) => {
                        const body = (
                          <>
                            <span className="njrc__tick" aria-hidden>
                              {r.state === "kept" ? "✓" : "—"}
                            </span>
                            <span className="njrc__line">{r.line}</span>
                            <span className="njrc__where">{r.profileName}</span>
                            <span className="njrc__when">{r.when}</span>
                          </>
                        );
                        // The WHOLE row opens the profile, not the small name
                        // in the middle of it: on a phone that name measured
                        // 24px tall, well under a thumb. A refusal wrote
                        // nothing, so there is nothing to go and look at and
                        // it stays plain text rather than a button that lies.
                        return r.state === "kept" ? (
                          <button
                            key={r.id}
                            type="button"
                            className="njrc__row"
                            data-state={r.state}
                            onClick={() => onOpenProfiles?.()}
                            title={`Open ${r.profileName}`}
                          >
                            {body}
                          </button>
                        ) : (
                          <p key={r.id} className="njrc__row" data-state={r.state}>
                            {body}
                          </p>
                        );
                      })}
                    </div>
                  )}
                </>
              }
            />
          </div>
        </section>
      </div>
    </div>
  );
}

/** One numbered step. The number is the affordance: it says there is an order. */
function Step({
  n,
  title,
  done,
  last,
  children,
}: {
  n: number;
  title: string;
  done: boolean;
  last?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className={`border-t border-line-soft px-4 py-3.5 ${last ? "" : ""}`}>
      <div className="mb-2.5 flex items-center gap-2.5">
        <span
          aria-hidden
          className={`grid size-7 shrink-0 place-items-center rounded-full border text-[15px] font-semibold tabular-nums ${
            done ? "border-accent bg-accent text-canvas" : "border-line bg-elevated text-ink-muted"
          }`}
        >
          {done ? <Icon.Check width={13} height={13} /> : n}
        </span>
        <h4 className="text-base font-semibold text-ink">{title}</h4>
      </div>
      <div className="pl-0 sm:pl-[38px]">{children}</div>
    </div>
  );
}
