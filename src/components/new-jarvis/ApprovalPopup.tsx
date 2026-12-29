"use client";

// ---------------------------------------------------------------------------
// "Needs your yes" — the one card that comes to you.
//
// Owner, 2026-12-15: "if i have to approve anything i should see it there in a
// pop up. i should never go looking for a approval button lol".
//
// So nothing waiting for him is drawn inside a message any more. Whatever
// `pendingApprovals` finds — a harness gate that has stopped a run, a memory
// Jarvis wants to keep — is shown here, over the conversation, just above the
// composer, until it is answered. Big buttons, plain words, and the light
// running round it (Magic UI's Border Beam) so it cannot be scrolled past.
//
// Y answers yes, N answers no, Escape says no: a gate reached mid-sentence
// should not need the mouse. The card never answers anything by itself and
// never times out — an unanswered question stays a question.
//
// His picks from the Features panel, the same day: the card breathes instead
// of sitting there, the questions behind it peek out of the top of the deck
// so a queue looks like a queue, a chime says one landed while he was reading
// something else, and on a phone the buttons are thumb-height.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Shield, Brain, AlertTriangle, UserCog, Trash2 } from "lucide-react";
import { BorderBeam } from "../magicui/border-beam";
import { approvalAnswers, approvalHeading, approvalTone, chimeToneFor, stackBehind, type Approval } from "@/lib/new-jarvis/approvals";
import { playChime } from "@/lib/new-jarvis/chime";
import { describeKind } from "@/lib/new-jarvis/trust";
import "./approval-popup.css";

export function ApprovalPopup({
  approvals,
  onGate,
  onMemory,
  onProfile,
  onOpenProfile,
  inline = false,
  onSay,
  slip = false,
}: {
  approvals: Approval[];
  /** A harness gate: yes, "always" for this kind, or no. Returns what to say back. */
  onGate: (blockId: string, answer: boolean | "always") => string | Promise<string>;
  /** A proposed memory: keep it, or let it go. Returns what to say back. */
  onMemory: (proposalId: string, keep: boolean) => string | Promise<string>;
  /** A detail for a profile, or one to take off it. Returns what to say back. */
  onProfile?: (factId: string, yes: boolean) => string | Promise<string>;
  /** Show the whole profile this card is about, so a yes is not blind. */
  onOpenProfile?: (profileId: string, name: string) => void;
  /**
   * Draw the card in the conversation instead of over the page (owner,
   * 2026-12-28: *"just change how the chat looks, i should text and i should
   * get respones back"*). A centred modal left the Forms chat saying "answer
   * it on the card at the bottom of your screen" — the going and looking he
   * had already told us to stop. Inline, it is dealt into the thread right
   * under the reply that proposed it: same card, same words, same buttons, in
   * the place he is reading. It also keeps its hands off the keyboard here,
   * because Y and N belong to the message box he is typing in.
   */
  inline?: boolean;
  /**
   * "Change it" — puts the cursor in the chat's own box.
   *
   * Owner, 2026-12-28: *"i dont see the chat at the bottom of the keep it?
   * how will users respond and say what they want to change i keep saying
   * that"*. Keep it and Not that are only two of the three answers; the third
   * is telling it what is wrong, and that has to be offered ON the card, not
   * left for him to work out.
   */
  onSay?: () => void;
  /**
   * The approved "Polished" slip, in the column beside the conversation.
   *
   * The owner picked direction B off his own board on 2026-12-29 with two
   * changes in his words: *"make sure the dropdown llm router is on there
   * also"* and *"no slider to confirm . . just the keep it button or send a
   * message in the chat to say what to change"*. So the drag-to-stamp track
   * of the mockup is not built: one full-width Keep it, and the chat box is
   * the way to change anything.
   */
  slip?: boolean;
}) {
  const top = approvals[0];
  const waiting = approvals.length;
  const behind = stackBehind(approvals);
  const no = useRef<HTMLButtonElement>(null);
  // What just happened, said for a moment — because "idk if this stuff is even
  // saving correctly" is what a silent yes leaves you thinking.
  const [flash, setFlash] = useState("");

  const answer = useCallback(
    async (yes: boolean | "always") => {
      if (!top) return;
      const said =
        top.kind === "gate"
          ? await onGate(top.blockId, yes)
          : top.kind === "profile"
            ? await (onProfile?.(top.factId, yes !== false) ?? "")
            : await onMemory(top.proposalId, yes !== false);
      setFlash(said || "Done.");
    },
    [top, onGate, onMemory, onProfile],
  );

  useEffect(() => {
    if (!flash) return;
    const t = window.setTimeout(() => setFlash(""), 2600);
    return () => window.clearTimeout(t);
  }, [flash]);

  // One chime per question, the first time it reaches the top of the deck — never again for
  // the same one, however often this re-renders.
  const heard = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (!top || heard.current.has(top.id)) return;
    heard.current.add(top.id);
    playChime(chimeToneFor(top));
  }, [top]);

  // The refusal takes the focus, not the approval: on a card that can delete
  // something, the key you hit by reflex must be the one that changes nothing.
  useEffect(() => {
    // In the thread the cursor belongs to the message box: taking it away
    // mid-sentence is the opposite of "i should text".
    if (inline) return;
    no.current?.focus();
  }, [top?.id, inline]);

  useEffect(() => {
    if (!top || inline) return;
    const onKey = (e: KeyboardEvent) => {
      const el = document.activeElement;
      const typing = el instanceof HTMLElement && (el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName));
      if (typing) return;
      // A dialog opened over this card owns the keyboard. Without this, reading
      // the profile behind a deletion and pressing N to go back would answer
      // the deletion instead — a shortcut that refuses something you were in
      // the middle of checking is worse than no shortcut.
      if (document.querySelector('[role="dialog"][aria-modal="true"]')) return;
      if (e.key === "Escape" || e.key.toLowerCase() === "n") {
        e.preventDefault();
        void answer(false);
      } else if (e.key.toLowerCase() === "y") {
        e.preventDefault();
        void answer(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [top, answer, inline]);

  if (typeof document === "undefined") return null;

  /** Over the page, or in the thread where it was proposed. */
  const place = (node: React.ReactElement) => (inline ? node : createPortal(node, document.body));

  // Nothing left to ask, but the last answer still worth saying.
  if (!top) {
    return flash
      ? place(
          <div className={inline ? `njap njap--inline${slip ? " njap--slip" : ""}` : "njap"} data-tone="ask" role="status">
            <p className="njap__flash njap__flash--alone">{flash}</p>
          </div>,
        )
      : null;
  }

  const tone = approvalTone(top);
  const answers = approvalAnswers(top);
  const Mark =
    top.kind === "memory"
      ? Brain
      : top.kind === "profile"
        ? top.op === "remove"
          ? Trash2
          : UserCog
        : tone === "grave"
          ? AlertTriangle
          : Shield;

  return place(
    <div
      className={inline ? `njap njap--inline${slip ? " njap--slip" : ""}` : "njap"}
      role={inline ? "group" : "dialog"}
      aria-modal={inline ? undefined : "false"}
      aria-label="Needs your yes"
      data-tone={tone}
    >
      {/* Deepest first, so the deck reads top-to-bottom and the card lands on top of it. */}
      {behind
        .map((a, i) => ({ a, depth: i + 1 }))
        .reverse()
        .map(({ a, depth }) => (
          <p key={a.id} className="njap__peek" data-depth={depth} aria-hidden>
            {approvalHeading(a)} — {a.title}
          </p>
        ))}
      <div className="njap__card" data-component="@magicui/border-beam">
        {flash && <p className="njap__flash">{flash}</p>}
        {/* The eyebrow belongs to the in-chat card only (owner's "Dealt"
            direction, 2026-12-28). Over the page the popup is already
            unmissable; in a scrolling thread it is what makes one message
            read as a thing to answer rather than another thing Jarvis said. */}
        {inline && (
          <p className="njap__eyebrow">
            <span className="njap__dealt">{slip ? "Amendment" : "Dealt"}</span>
            <span className="njap__waits">{slip ? "unsigned" : "waiting on you"}</span>
          </p>
        )}
        <header className="njap__head">
          <span className="njap__mark" aria-hidden>
            <Mark size={20} />
          </span>
          <h2 className="njap__title">{approvalHeading(top)}</h2>
          {waiting > 1 && (
            <span className="njap__count" aria-label={`${waiting} waiting for you`}>
              {waiting} waiting
            </span>
          )}
        </header>

        <p className="njap__what">{top.title}</p>
        {top.why && <p className="njap__why">{top.why}</p>}
        {top.context && <p className="njap__ctx">{top.kind === "gate" ? `While doing: ${top.context}` : top.context}</p>}

        {/* A yes that deletes something must not be blind: the whole profile is
            one press away, in a popup over this one, before answering. */}
        {top.kind === "profile" && top.profileId && onOpenProfile && (
          <button
            type="button"
            className="njap__open"
            onClick={() => onOpenProfile(top.profileId as string, top.profileName)}
          >
            See everything on {top.profileName} first
          </button>
        )}

        <div className="njap__acts">
          <button type="button" className="njap__yes" onClick={() => void answer(true)}>
            {answers.yes}
          </button>
          {top.kind === "gate" && top.gateKind && (
            <button
              type="button"
              className="njap__always"
              onClick={() => void answer("always")}
              title={`Stop asking about ${describeKind(top.gateKind)} on this PC`}
            >
              Always allow
            </button>
          )}
          <button ref={no} type="button" className="njap__no" onClick={() => void answer(false)}>
            {answers.no}
          </button>
        </div>

        {inline && onSay && (
          <p className="njap__say">
            Not right?{" "}
            <button type="button" className="njap__saylink" onClick={onSay}>
              Tell it what to change
            </button>{" "}
            — say &quot;that&apos;s for my shop&quot; or &quot;it&apos;s June 1st&quot; in the box below.
          </p>
        )}
        {!inline && <p className="njap__keys">Y = yes · N = no</p>}
        <BorderBeam size={160} duration={5} borderWidth={2} colorFrom="#ffd79a" colorTo="#47e8ff" />
      </div>
    </div>,
  );
}
