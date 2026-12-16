// ---------------------------------------------------------------------------
// God's Army — what players say to each other.
//
// Two channels: ALL (everyone in the room) and TEAM (your side only). A message
// is addressed when it is sent, not when it is drawn, so a team message simply
// never reaches the other side's browser — there is nothing on their screen to
// hide, and nothing a modified client could reveal.
//
// Mid-fight nobody types, so the same list also carries the quick comms: four
// fixed calls on a wheel that say the thing a teammate actually needs to hear.
// They are sent as ordinary team messages, so one list draws both.
// ---------------------------------------------------------------------------

/** How many messages are kept. Older ones fall off the top. */
export const CHAT_KEEP = 60;

/** The longest a single message may be, in characters. */
export const CHAT_MAX = 140;

/** How long a message stays on the in-match strip, in seconds. */
export const CHAT_SHOW = 9;

export type ChatScope = "all" | "team";

export interface ChatMsg {
  /** Unique within a room: the sender's id and their own counter. */
  id: string;
  from: string;
  /** The sender's display name, carried so a leaver's lines still read right. */
  name: string;
  /** Which side said it, for colour; -1 before a match starts. */
  team: number;
  scope: ChatScope;
  text: string;
  /** Wall-clock ms when it was sent, by the sender's clock. */
  at: number;
  /** A quick-comms call rather than something typed. */
  quick?: boolean;
}

/**
 * The quick comms. Short enough to read in a firefight, and each one says
 * something a teammate can act on — never a taunt, which only ever reads as
 * noise to the person being shot at.
 */
export const QUICK_COMMS: { key: string; label: string; text: string }[] = [
  { key: "1", label: "Enemy here", text: "Enemy spotted — on me!" },
  { key: "2", label: "Need help", text: "Need help, I'm pinned!" },
  { key: "3", label: "Pushing", text: "Pushing — go with me!" },
  { key: "4", label: "Falling back", text: "Falling back, regroup!" },
];

/** Strip control characters and clamp the length. Returns "" for nothing usable. */
export function cleanChat(raw: string): string {
  // eslint-disable-next-line no-control-regex
  const flat = raw.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim();
  return flat.slice(0, CHAT_MAX);
}

/**
 * Add a message, newest last, keeping the list capped. A message already in
 * the list is ignored, so a re-delivered broadcast never doubles a line.
 */
export function addChat(list: ChatMsg[], msg: ChatMsg): ChatMsg[] {
  if (!msg.text) return list;
  if (list.some((m) => m.id === msg.id)) return list;
  const next = [...list, msg];
  return next.length > CHAT_KEEP ? next.slice(next.length - CHAT_KEEP) : next;
}

/**
 * What this player may see. A team message reaches their screen only when they
 * are on that side; their own always does, so they can see what they just said
 * even before they have a team.
 */
export function visibleTo(list: ChatMsg[], me: string, team: number): ChatMsg[] {
  return list.filter((m) => m.scope === "all" || m.from === me || m.team === team);
}

/** The messages still worth drawing over the match, newest last. */
export function recentChat(list: ChatMsg[], nowMs: number, keep = 4): ChatMsg[] {
  const live = list.filter((m) => nowMs - m.at < CHAT_SHOW * 1000);
  return live.slice(Math.max(0, live.length - keep));
}

/**
 * A player may send 5 messages in 6 seconds, and no more. The limit is the
 * sender's own, so one person cannot bury the strip for everybody else.
 */
export function mayChat(list: ChatMsg[], me: string, nowMs: number): boolean {
  const mine = list.filter((m) => m.from === me && nowMs - m.at < 6000);
  return mine.length < 5;
}

/** Build a message ready to broadcast. Returns null when there is nothing to say. */
export function makeChat(
  raw: string,
  me: { id: string; name: string; team: number },
  scope: ChatScope,
  nowMs: number,
  seq: number,
  quick = false,
): ChatMsg | null {
  const text = cleanChat(raw);
  if (!text) return null;
  return { id: `${me.id}:${seq}`, from: me.id, name: me.name, team: me.team, scope, text, at: nowMs, quick };
}
