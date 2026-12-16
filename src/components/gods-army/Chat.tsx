"use client";

// ---------------------------------------------------------------------------
// God's Army — the two faces of chat.
//
// `ChatBox` is the lobby one: a scrolling log and a field, the shape anyone
// recognises. `ChatStrip` is the in-match one, and it is deliberately not a
// chat window: lines fade off by themselves, the field only exists while you
// are typing, and the four quick calls are one press each, because the moment
// a player has to read a panel they are already dead.
// ---------------------------------------------------------------------------

import { useEffect, useMemo, useRef, useState } from "react";
import { CHAT_MAX, QUICK_COMMS, recentChat, visibleTo, type ChatMsg, type ChatScope } from "@/lib/gods-army/chat";

/** Colour a line by the side that said it, so you can read it without the name. */
function sideOf(m: ChatMsg, mine: number): string {
  if (m.team < 0) return "ga-chat-neutral";
  return m.team === mine ? "ga-chat-us" : "ga-chat-them";
}

function Line({ m, mine }: { m: ChatMsg; mine: number }) {
  return (
    <p className={`ga-chat-line ${sideOf(m, mine)}`} data-quick={m.quick ? "" : undefined}>
      {m.scope === "team" && <span className="ga-chat-tag">TEAM</span>}
      <span className="ga-chat-who">{m.name}</span>
      <span className="ga-chat-said">{m.text}</span>
    </p>
  );
}

export interface ChatProps {
  messages: ChatMsg[];
  me: string;
  team: number;
  /** True once there is more than one real person to talk to. */
  live: boolean;
  onSay: (text: string, scope: ChatScope, quick?: boolean) => void;
}

/** The lobby chat: a log you can read back, and a field that is always there. */
export function ChatBox({ messages, me, team, live, onSay }: ChatProps) {
  const [draft, setDraft] = useState("");
  const [scope, setScope] = useState<ChatScope>("all");
  const log = useRef<HTMLDivElement>(null);
  const seen = useMemo(() => visibleTo(messages, me, team), [messages, me, team]);

  // Follow the newest line, the way every chat anyone has used does.
  useEffect(() => {
    const el = log.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [seen.length]);

  return (
    <div className="ga-chat-box" data-component="chat">
      <div className="ga-chat-log" ref={log} role="log" aria-live="polite" aria-label="Room chat">
        {seen.length === 0 ? (
          <p className="ga-chat-empty">
            {live ? "Say something — everyone in the room sees it." : "Nobody else is here yet. Share the room code and they'll drop in."}
          </p>
        ) : (
          seen.map((m) => <Line key={m.id} m={m} mine={team} />)
        )}
      </div>
      <form
        className="ga-chat-send"
        onSubmit={(e) => {
          e.preventDefault();
          onSay(draft, scope);
          setDraft("");
        }}
      >
        <button
          type="button"
          className="ga-chat-scope"
          data-on={scope}
          onClick={() => setScope(scope === "all" ? "team" : "all")}
          aria-label={scope === "all" ? "Sending to everyone — switch to your team only" : "Sending to your team — switch to everyone"}
        >
          {scope === "all" ? "Everyone" : "Team only"}
        </button>
        <input
          className="ga-chat-field"
          value={draft}
          maxLength={CHAT_MAX}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Say something"
          aria-label="Message"
        />
        <button type="submit" className="ga-chat-go" disabled={!draft.trim()}>
          Send
        </button>
      </form>
    </div>
  );
}

export interface StripProps extends ChatProps {
  /** Milliseconds now, ticked by the HUD so lines fade without a timer here. */
  now: number;
}

/**
 * In-match comms. Enter opens the field and Enter sends it; Escape drops it.
 *
 * V opens the call wheel, and only while it is open do 1-4 mean a call — the
 * rest of the time they are the weapon slots, which is why the wheel exists
 * rather than four bare hotkeys. Those presses are caught in the capture phase
 * and stopped there, so the weapon handler on `window` never sees them, with
 * no dependence on which effect registered first.
 */
export function ChatStrip({ messages, me, team, now, onSay }: StripProps) {
  const [typing, setTyping] = useState(false);
  const [scope, setScope] = useState<ChatScope>("team");
  const [draft, setDraft] = useState("");
  const [wheel, setWheel] = useState(false);
  const field = useRef<HTMLInputElement>(null);

  const seen = useMemo(() => visibleTo(messages, me, team), [messages, me, team]);
  const live = useMemo(() => recentChat(seen, now), [seen, now]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const onField = e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement;
      if (e.key === "Escape") {
        if (typing) {
          setTyping(false);
          setDraft("");
        } else if (wheel) {
          setWheel(false);
        }
        return;
      }
      if (onField) return;
      if (e.key === "Enter") {
        e.preventDefault();
        setWheel(false);
        setScope(e.shiftKey ? "all" : "team");
        setTyping(true);
        // The field mounts on this render, so focus after it exists.
        requestAnimationFrame(() => field.current?.focus());
        return;
      }
      if (e.key.toLowerCase() === "v" && !e.repeat) {
        e.preventDefault();
        setWheel((w) => !w);
        return;
      }
      if (!wheel) return;
      const q = QUICK_COMMS.find((c) => c.key === e.key);
      if (!q) return;
      // Stop it here, or 1 and 2 also swap the weapon.
      e.preventDefault();
      e.stopImmediatePropagation();
      onSay(q.text, "team", true);
      setWheel(false);
    }
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [typing, wheel, onSay]);

  return (
    <div className="ga-chat-strip" data-typing={typing ? "" : undefined}>
      <div className="ga-chat-live" role="log" aria-live="polite" aria-label="Comms">
        {live.map((m) => (
          <Line key={m.id} m={m} mine={team} />
        ))}
      </div>

      {typing ? (
        <form
          className="ga-chat-type"
          onSubmit={(e) => {
            e.preventDefault();
            onSay(draft, scope);
            setDraft("");
            setTyping(false);
          }}
        >
          <span className="ga-chat-to" data-on={scope}>
            {scope === "team" ? "TEAM" : "ALL"}
          </span>
          <input
            ref={field}
            className="ga-chat-field"
            value={draft}
            maxLength={CHAT_MAX}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={() => !draft && setTyping(false)}
            aria-label={scope === "team" ? "Message your team" : "Message everyone"}
          />
        </form>
      ) : (
        <div className="ga-chat-quick" data-open={wheel ? "" : undefined}>
          <button
            type="button"
            className="ga-chat-wheel"
            onClick={() => setWheel(!wheel)}
            aria-expanded={wheel}
            aria-label="Quick comms"
          >
            COMMS <kbd>V</kbd>
          </button>
          {QUICK_COMMS.map((q) => (
            <button
              key={q.key}
              type="button"
              className="ga-chat-call"
              onClick={() => {
                onSay(q.text, "team", true);
                setWheel(false);
              }}
            >
              <b>{q.key}</b>
              {q.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
