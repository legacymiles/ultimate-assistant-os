"use client";

// ---------------------------------------------------------------------------
// "Sign in" as a popup with the real login screen in it — never an error.
//
// Owner, 2026-12-24: *"even if i have to sign in. please make a pop up screen of
// the actual login screen or something. we always need a solution for our
// problems."*
//
// So this is what a lapsed session looks like now. One card, over everything,
// saying which website wants them, what still works meanwhile, and ONE big
// button that opens that website's own login screen on this PC. While they sign
// in, the card shows a live picture of that real window so they can see which
// step it is on without hunting for it behind the browser. The moment it works
// the card says so and closes itself, and whatever was waiting carries on.
//
// What it never does: imitate a login page, ask for a password, type anything,
// accept anybody's terms, or store what it shows. The window is Google's or
// Claude's own, on the owner's own machine; the picture is served over loopback
// to their own tab and thrown away on the next poll.
//
// Raised from anywhere with `askSignIn(id, why)` — a failed draw, a refused
// brain, a badge they pressed. The rules and every word are in
// `src/lib/signin/connections.ts`, which is pure and tested.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Brain, Check, Copy, ExternalLink, ImagePlus, KeyRound, Loader2, X } from "lucide-react";

import { BorderBeam } from "../magicui/border-beam";
import {
  CLAUDE_TOKEN_PREFIX,
  CONNECTIONS,
  type ConnectionId,
  type SignInState,
  looksLikeClaudeToken,
  pillFor,
  wordsFor,
} from "@/lib/signin/connections";
import {
  closeSignIn,
  pasteClaudeToken,
  pollSignIn,
  probeConnection,
  startSignIn,
} from "@/lib/signin/client";
import "./signin-popup.css";

/** How often the card asks whether the sign-in has landed. */
const POLL_MS = 2500;

export interface SignInRequest {
  id: ConnectionId;
  /** What was being attempted when this came up. */
  why?: string;
}

export function SignInPopup({
  request,
  onClose,
  onSignedIn,
}: {
  request: SignInRequest | null;
  /**
   * Closing. Carries the ask back when it is closing while STILL signed out, so
   * the shell can leave a chip that re-opens it — closing the card must not be
   * how the problem disappears. `null` means it was settled.
   */
  onClose: (unresolved?: SignInRequest | null) => void;
  /** Whatever was waiting can carry on now. */
  onSignedIn?: (id: ConnectionId) => void;
}) {
  const id = request?.id ?? null;
  const [state, setState] = useState<SignInState>("unknown");
  const [why, setWhy] = useState("");
  const [said, setSaid] = useState("");
  const [shot, setShot] = useState<string | null>(null);
  const [at, setAt] = useState<string | null>(null);
  const [opening, setOpening] = useState(false);
  const [paste, setPaste] = useState("");
  const [showPaste, setShowPaste] = useState(false);
  const [copied, setCopied] = useState(false);
  const [closing, setClosing] = useState(false);
  const done = useRef(false);
  const card = useRef<HTMLDivElement | null>(null);
  const first = useRef<HTMLButtonElement | null>(null);
  const token = useRef<HTMLInputElement | null>(null);

  // A fresh card for a fresh ask: nothing from the last one lingers.
  useEffect(() => {
    done.current = false;
    // An ask that carries a reason came from something that ALREADY failed on
    // this, so the card opens as "needs you" rather than "not checked yet".
    // Letting the probe decide first showed a grey "not checked" card over a
    // job that had just been refused — technically true, and useless. The probe
    // can still correct it upwards; it is not allowed to correct it downwards
    // to "I don't know", which is what an older helper replies.
    setState(request?.why ? "out" : "unknown");
    setWhy(request?.why ?? "");
    setSaid("");
    setShot(null);
    setAt(null);
    setPaste("");
    setShowPaste(false);
    setCopied(false);
    setClosing(false);
    if (!id) return;
    let live = true;
    void probeConnection(id).then((p) => {
      if (!live) return;
      // "unknown" and "offline" are the probe saying it could not tell. They
      // never overrule a caller that watched this fail a moment ago.
      setState((was) => (was === "out" && (p.state === "unknown" || p.state === "offline") ? was : p.state));
      if (p.why) setWhy(p.why);
    });
    return () => {
      live = false;
    };
  }, [id, request?.why]);

  // While a window is open, ask every couple of seconds whether it worked. The
  // owner should not have to come back and press anything to find out.
  useEffect(() => {
    if (!id || state !== "signing") return;
    let live = true;
    const tick = async () => {
      const got = await pollSignIn(id);
      if (!live) return;
      if (got.image !== undefined) setShot(got.image ?? null);
      if (got.at !== undefined) setAt(got.at ?? null);
      if (got.said) setSaid(got.said);
      if (got.state === "in" && !done.current) {
        done.current = true;
        setState("in");
        setSaid("Signed in. Carrying on where you left off.");
        onSignedIn?.(id);
        void closeSignIn(id);
        // Long enough to read, short enough not to be in the way.
        window.setTimeout(() => live && onClose(null), 2200);
      }
    };
    void tick();
    const t = window.setInterval(() => void tick(), POLL_MS);
    return () => {
      live = false;
      window.clearInterval(t);
    };
  }, [id, state, onClose, onSignedIn]);

  const open = useCallback(async () => {
    if (!id) return;
    setOpening(true);
    setSaid("");
    const got = await startSignIn(id);
    setOpening(false);
    setSaid(got.said);
    // Even a failure to open leaves a way forward: Claude can still be signed
    // in by pasting a token, which is why the box appears rather than nothing.
    if (got.ok) setState("signing");
    else if (id === "claude") setShowPaste(true);
  }, [id]);

  /**
   * Put it away. Says whether it is leaving the problem behind — and folds out
   * rather than vanishing in a frame, so the hand-off to the chip is visible.
   */
  const shut = useCallback(() => {
    if (!id) return;
    void closeSignIn(id);
    setClosing(true);
    const leave = done.current ? null : { id, why };
    window.setTimeout(() => onClose(leave), 160);
  }, [id, why, onClose]);

  const savePaste = useCallback(async () => {
    const got = await pasteClaudeToken(paste);
    setSaid(got.said);
    if (got.ok) {
      done.current = true;
      setState("in");
      onSignedIn?.("claude");
      window.setTimeout(() => onClose(null), 1800);
    }
  }, [paste, onClose, onSignedIn]);

  // Keyboard. Escape closes it — a sign-in is a request, never a trap — and
  // Tab stays inside the card.
  //
  // The blind review caught this: `aria-modal` was set while focus still sat on
  // <body>, so Tab walked into the dashboard BEHIND the card and somebody on a
  // keyboard had to cross the whole app to reach the one button. A dialog that
  // claims to be modal has to behave like one, so this moves focus in, keeps it
  // in, and hands it back to whatever had it when the card closes.
  //
  // Everything here keys on `id` ALONE. It used to list `shut`, which is
  // rebuilt whenever the probe fills in `why` — so the effect re-ran mid-use
  // and its initial-focus line fired again, yanking the cursor out of the token
  // box onto "Sign Claude in". A blind review caught it by typing: four of
  // eleven characters were lost. The handler reads the current `shut` from a
  // ref instead, so a re-render can never move the owner's focus.
  const latch = useRef(shut);
  latch.current = shut;

  useEffect(() => {
    if (!id) return;
    const had = document.activeElement as HTMLElement | null;
    // The dialog itself, not its button: a screen reader then reads the card,
    // and the first Tab lands on the first control instead of being spent
    // turning on a focus ring the programmatic focus did not show.
    const t = window.setTimeout(() => card.current?.focus(), 0);

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        latch.current();
        return;
      }
      if (e.key !== "Tab" || !card.current) return;
      const able = Array.from(
        card.current.querySelectorAll<HTMLElement>('button, input, a[href], [tabindex]:not([tabindex="-1"])'),
      ).filter((el) => !el.hasAttribute("disabled") && el.offsetParent !== null);
      if (!able.length) return;
      const edge = e.shiftKey ? able[0] : able[able.length - 1];
      if (document.activeElement === edge || !card.current.contains(document.activeElement)) {
        e.preventDefault();
        (e.shiftKey ? able[able.length - 1] : able[0]).focus();
      }
    };

    window.addEventListener("keydown", onKey);

    // The floating voice orb sits where the big button sits on a phone, so it
    // steps aside while a card is up (signin-popup.css), and the page behind
    // stops scrolling — the review watched the dashboard scroll 300 px under a
    // modal that claimed to be modal.
    document.body.classList.add("njsi-open");

    // `inert` is the half aria-modal cannot do: it takes the page behind out of
    // the tab order and out of the accessibility tree for real. Everything in
    // <body> except this card, which is portalled there too.
    const held: HTMLElement[] = [];
    for (const el of Array.from(document.body.children)) {
      if (!(el instanceof HTMLElement) || el.contains(card.current)) continue;
      if (el.hasAttribute("inert")) continue;
      el.setAttribute("inert", "");
      held.push(el);
    }

    return () => {
      window.clearTimeout(t);
      window.removeEventListener("keydown", onKey);
      document.body.classList.remove("njsi-open");
      for (const el of held) el.removeAttribute("inert");
      had?.focus?.();
    };
  }, [id]);

  // Revealing the token box puts the cursor in it. Anything else means the
  // owner presses a button and then has to go and find the field.
  useEffect(() => {
    if (showPaste) token.current?.focus();
  }, [showPaste]);

  if (!id || typeof document === "undefined") return null;

  const c = CONNECTIONS[id];
  const w = wordsFor(id, state, why);
  const pill = pillFor(id, state);
  const Mark = id === "gflow" ? ImagePlus : Brain;

  return createPortal(
    <div className="njsi" data-tone={w.tone} data-who={id} data-closing={closing ? "1" : undefined}>
      <div
        className="njsi__card"
        data-standout="sign-in"
        data-component="magicui/border-beam"
        role="dialog"
        aria-modal="true"
        aria-label={w.headline}
        aria-describedby="njsi-body"
        tabIndex={-1}
        ref={card}
      >
        <BorderBeam size={190} duration={9} />

        <header className="njsi__head">
          {/* The mark says WHICH service, not just "something is wrong" — the
              review's point that a generic shield stood in for both. */}
          <span className="njsi__icon" aria-hidden>
            {state === "in" ? <Check size={22} /> : state === "signing" ? <Loader2 size={22} className="njsi__spin" /> : <Mark size={22} />}
          </span>
          <div className="njsi__title">
            <h2>{w.headline}</h2>
            <p className="njsi__site">{w.sub}</p>
          </div>
          <span className="njsi__badge">{pill.label}</span>
          {/* A word, not just a glyph: the Obvious Features Law, and it says
              that closing keeps the reminder rather than losing it. */}
          <button type="button" className="njsi__x" onClick={shut}>
            <X size={16} />
            <span>Not now</span>
          </button>
        </header>

        <p className="njsi__body" id="njsi-body">{w.body}</p>

        {/* The real window, live. Proof it is open, and which step it is on. */}
        {state === "signing" ? (
          <div className="njsi__mirror">
            {shot ? (
              <img src={shot} alt="The sign-in window that is open on your screen" />
            ) : (
              <div className="njsi__mirror-wait">
                <Loader2 size={18} className="njsi__spin" />
                <span>Looking for the window…</span>
              </div>
            )}
            {at ? <span className="njsi__at">{at}</span> : null}
          </div>
        ) : null}

        {said ? <p className="njsi__said">{said}</p> : null}

        <div className="njsi__actions">
          {w.action ? (
            <button type="button" className="njsi__go" onClick={() => void open()} disabled={opening} ref={first}>
              {opening ? <Loader2 size={18} className="njsi__spin" /> : <ExternalLink size={18} />}
              <span>{opening ? "Opening…" : w.action}</span>
            </button>
          ) : null}
          {w.action ? <p className="njsi__after">{c.after}</p> : null}
          {state === "signing" ? (
            <button type="button" className="njsi__go" onClick={() => void open()}>
              <ExternalLink size={18} />
              <span>Bring the window back to the front</span>
            </button>
          ) : null}
          {id === "claude" && state !== "in" ? (
            <button type="button" className="njsi__alt" onClick={() => setShowPaste((v) => !v)}>
              <KeyRound size={16} />
              <span>{showPaste ? "Hide the token box" : "I have a token already"}</span>
            </button>
          ) : null}
        </div>

        {/* The hand path. A sign-in must never end in "go and find it yourself". */}
        {showPaste && id === "claude" ? (
          <div className="njsi__paste">
            <label htmlFor="njsi-token">Paste the token Claude printed</label>
            <p className="njsi__how">
              Run <code>claude setup-token</code> in a terminal on this PC — the button above does it
              for you — then paste the <code>sk-ant-oat…</code> line it ends with.
            </p>
            <p className="njsi__how-row">
              <button
                type="button"
                className="njsi__copy"
                onClick={() => {
                  void navigator.clipboard?.writeText("claude setup-token");
                  setCopied(true);
                  window.setTimeout(() => setCopied(false), 1600);
                }}
              >
                <Copy size={14} />
                <span>{copied ? "Copied" : "Copy the command"}</span>
              </button>
            </p>
            <div className="njsi__paste-row">
              <input
                id="njsi-token"
                ref={token}
                type="password"
                value={paste}
                placeholder="sk-ant-oat…"
                autoComplete="off"
                spellCheck={false}
                aria-invalid={paste.trim().length > 0 && !looksLikeClaudeToken(paste)}
                aria-describedby="njsi-token-note"
                onChange={(e) => setPaste(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && paste.trim()) void savePaste();
                }}
              />
              <button type="button" onClick={() => void savePaste()} disabled={!looksLikeClaudeToken(paste)}>
                Save
              </button>
            </div>
            {paste.trim() && !looksLikeClaudeToken(paste) ? (
              <p className="njsi__wrong" id="njsi-token-note" role="alert">
                That does not look like the token — it starts <code>{CLAUDE_TOKEN_PREFIX}</code>.
              </p>
            ) : (
              <p id="njsi-token-note">It is kept on this PC only, and nothing ever shows it again.</p>
            )}
          </div>
        ) : null}
      </div>
    </div>,
    document.body,
  );
}

/**
 * What is left behind when the card is closed with a session still out.
 *
 * Two reviews shaped this. The first: after the ✕ there was nothing anywhere
 * saying a sign-in was still wanted, so closing the card was how the problem
 * vanished. The second: one chip overwrote another, so dismissing two cards
 * quietly lost the first service — the same dead end one level up. So this is
 * a QUEUE, it announces itself, and it takes the focus the card gives up, which
 * is otherwise ~74 tab stops away.
 */
export function SignInChips({
  asks,
  onOpen,
}: {
  asks: SignInRequest[];
  onOpen: (ask: SignInRequest) => void;
}) {
  const first = useRef<HTMLButtonElement | null>(null);
  const count = asks.length;

  useEffect(() => {
    if (count) first.current?.focus();
  }, [count]);

  if (!count) return null;

  return (
    <div className="njsi-chips" role="status" aria-live="polite">
      {asks.map((ask, i) => {
        const c = CONNECTIONS[ask.id];
        return (
          <button
            key={ask.id}
            type="button"
            className="njsi-chip"
            ref={i === 0 ? first : undefined}
            onClick={() => onOpen(ask)}
          >
            <span className="njsi-chip__dot" aria-hidden />
            <span>
              {c.title} needs a sign-in — <b>{c.meanwhile}</b>
            </span>
          </button>
        );
      })}
    </div>
  );
}
