"use client";

// ---------------------------------------------------------------------------
// God's Army — online rooms.
//
// Host-authoritative over a Supabase Realtime channel. The host runs the one
// real simulation and broadcasts snapshots; everybody else sends inputs and
// draws what comes back. That keeps the rules in `engine.ts` and nowhere else,
// so a modified client can misdraw its own screen and change nothing.
//
// With Supabase unconfigured this reports `offline` and the UI says so rather
// than failing — the game is still fully playable against bots.
// ---------------------------------------------------------------------------

import { createBrowserClient } from "@supabase/ssr";
import type { RealtimeChannel, SupabaseClient } from "@supabase/supabase-js";
import { SUPABASE_ANON_KEY, SUPABASE_URL, isSupabaseConfigured } from "@/lib/supabase/config";
import type { ChatMsg } from "./chat";
import type { Input, MatchState } from "./engine";
import type { OpenGame } from "./lobby";
import type { ModeId } from "./modes";

let client: SupabaseClient | null = null;

function sb(): SupabaseClient | null {
  if (!isSupabaseConfigured()) return null;
  if (!client) client = createBrowserClient(SUPABASE_URL, SUPABASE_ANON_KEY);
  return client;
}

export function netAvailable(): boolean {
  return isSupabaseConfigured();
}

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function makeRoomCode(): string {
  let out = "";
  const bytes = new Uint8Array(4);
  if (typeof crypto !== "undefined" && crypto.getRandomValues) crypto.getRandomValues(bytes);
  else for (let i = 0; i < 4; i++) bytes[i] = Math.floor(Math.random() * 256);
  for (let i = 0; i < 4; i++) out += ALPHABET[bytes[i] % ALPHABET.length];
  return out;
}

export function roomLink(code: string): string {
  if (typeof window === "undefined") return `/apps/gods-army?room=${code}`;
  return `${window.location.origin}/apps/gods-army?room=${code}`;
}

export interface Member {
  id: string;
  name: string;
  fighterId: string;
  team: number;
  host: boolean;
  /**
   * Pressed Start. The match begins when half the room or more has (see
   * lobby.ts `startVote`) — the host does not own the start button.
   */
  ready: boolean;
  /** The host's choice: fill empty seats with bots. Ignored on anyone else. */
  bots?: boolean;
}

/** What the host sends, trimmed to what a client has to draw. */
export interface Snapshot {
  t: number;
  clock: number;
  phase: MatchState["phase"];
  score: number[];
  winner: MatchState["winner"];
  mvpId: string | null;
  /** Squad Battle: round, wins per team, how the last round ended. */
  rd?: number;
  rw?: number[];
  lr?: MatchState["lastRound"];
  /** Objective modes: zones or flags, as the host has them. */
  ob?: MatchState["obj"];
  actors: {
    i: string;
    n: string;
    f: string;
    tm: number;
    x: number;
    z: number;
    y: number;
    r: number;
    h: number;
    m: number;
    a: 0 | 1;
    k: number;
    d: number;
    dm: number;
    /**
     * Bit flags: 1 cloak, 2 shield, 4 fly, 8 frenzy, 16 snare, 32 slow,
     * 64 crouch, 128 sprint, 256 on the ground, 512 vaulting, 1024 climbing.
     */
    fl: number;
    /** Squad Battle: the squad and how many have fallen. */
    qs?: string[];
    ql?: number;
    /** Weapons carried, the slot out, rounds in it, seconds of reload left, down the sights. */
    wp?: string[];
    sl?: number;
    am?: number;
    rl?: number;
    ad?: 1;
    hs?: number;
  }[];
  /** `r` heading and `p` climb, so a joiner draws the tracer pointing the right way; `w` the gun. */
  shots: { i: number; x: number; z: number; y: number; tm: number; r?: number; p?: number; w?: string; o?: string }[];
  pops: { i: number; x: number; z: number; y: number; t: string; k: string; at: number }[];
  /** Recent hits for sparks; optional so an older host still parses. */
  im?: { i: number; x: number; y: number; z: number; k: "wall" | "body"; tm: number; g?: string; o?: string; hd?: 1; at: number }[];
  feed: MatchState["feed"];
  calls: MatchState["callouts"];
  ann: MatchState["announcements"];
}

export function snapshot(s: MatchState): Snapshot {
  return {
    t: s.t,
    clock: s.clock,
    phase: s.phase,
    score: s.score,
    winner: s.winner,
    mvpId: s.mvpId,
    ...(s.rounds ? { rd: s.round, rw: s.roundWins, lr: s.lastRound } : {}),
    ...(s.obj ? { ob: s.obj } : {}),
    actors: s.actors.map((a) => ({
      i: a.id,
      n: a.name,
      f: a.fighterId,
      tm: a.team,
      x: +a.pos.x.toFixed(2),
      z: +a.pos.z.toFixed(2),
      y: +a.y.toFixed(2),
      r: +a.yaw.toFixed(3),
      h: Math.round(a.hp),
      m: a.maxHp,
      a: a.alive ? 1 : 0,
      k: a.kills,
      d: a.deaths,
      dm: Math.round(a.damage),
      fl:
        (s.t < a.cloakUntil ? 1 : 0) |
        (s.t < a.shieldUntil ? 2 : 0) |
        (s.t < a.flyUntil ? 4 : 0) |
        (s.t < a.frenzyUntil ? 8 : 0) |
        (s.t < a.snaredUntil ? 16 : 0) |
        (s.t < a.slowUntil ? 32 : 0) |
        (a.crouch ? 64 : 0) |
        (a.sprint ? 128 : 0) |
        (a.grounded ? 256 : 0) |
        (s.t < a.mantleUntil && a.vaulting ? 512 : 0) |
        (s.t < a.mantleUntil && !a.vaulting ? 1024 : 0),
      ...(s.rounds ? { qs: a.squad, ql: a.squadLost } : {}),
      wp: a.weapons,
      sl: a.slot,
      am: a.ammo,
      rl: +a.reloadAt.toFixed(2),
      ...(a.ads ? { ad: 1 as const } : {}),
      hs: a.heads,
    })),
    shots: s.shots.map((x) => ({
      i: x.id,
      x: +x.x.toFixed(2),
      z: +x.z.toFixed(2),
      y: +x.y.toFixed(2),
      tm: x.team,
      r: +Math.atan2(x.dx, x.dz).toFixed(3),
      p: +(x.dy ?? 0).toFixed(3),
      ...(x.w ? { w: x.w } : {}),
      o: x.owner,
    })),
    pops: s.pops.map((p) => ({
      i: p.id,
      x: +p.x.toFixed(2),
      z: +p.z.toFixed(2),
      y: +p.y.toFixed(2),
      t: p.text,
      k: p.kind,
      at: p.at,
    })),
    im: s.impacts.map((p) => ({
      i: p.id,
      x: +p.x.toFixed(2),
      y: +p.y.toFixed(2),
      z: +p.z.toFixed(2),
      k: p.kind,
      tm: p.team,
      ...(p.target ? { g: p.target } : {}),
      ...(p.owner ? { o: p.owner } : {}),
      ...(p.head ? { hd: 1 as const } : {}),
      at: p.at,
    })),
    feed: s.feed,
    calls: s.callouts,
    ann: s.announcements,
  };
}

/** What everyone is told when a match begins. */
export interface StartCfg {
  modeId: ModeId;
  mapId: string;
  seed: string;
  /** Fill the empty seats with bots. The room agreed this before starting. */
  bots?: boolean;
}

// --- the lobby ------------------------------------------------------------
//
// One shared presence channel that every room's host sits on while its room is
// open, and that anyone browsing can read. Presence is the whole mechanism:
// nothing is written down, so a game leaves the list the moment its host
// disconnects and there is no table of dead rooms to tidy. The list the UI
// draws is openGames() in lobby.ts, which also drops anything stale in case a
// laptop slept with the tab open.

const LOBBY = "gods-army:lobby";

/** Watch the open games. Returns a handle; close it when the view goes away. */
export function watchLobby(onGames: (games: OpenGame[]) => void): { close(): void } {
  const supabase = sb();
  if (!supabase) {
    onGames([]);
    return { close() {} };
  }
  // A watcher reads presence without tracking anything: browsing the lobby
  // never puts you in it, so the list is rooms and only rooms.
  const channel = supabase.channel(LOBBY, { config: { presence: { key: `w${Math.random().toString(36).slice(2, 9)}` } } });
  const read = () => {
    const state = channel.presenceState() as Record<string, { game?: OpenGame }[]>;
    const rows: OpenGame[] = [];
    for (const key of Object.keys(state)) {
      // The LAST entry, never [0]: see `newest` below — a second track() on the
      // same key appends, so [0] is whatever that key first said.
      const metas = state[key];
      const g = metas?.[metas.length - 1]?.game;
      if (g && typeof g.code === "string") rows.push(g);
    }
    onGames(rows);
  };
  channel.on("presence", { event: "sync" }, read).subscribe();
  return {
    close() {
      void channel.unsubscribe();
    },
  };
}

/**
 * Announce a room to the lobby, and keep the row current.
 *
 * Only the host announces, so a four-person room is one row. `update` is safe
 * to call on every render: it re-tracks, which is how the player count and the
 * "in a match" flag stay live for everyone reading the list.
 */
export function announceRoom(game: OpenGame): { update(next: OpenGame): void; close(): void } {
  const supabase = sb();
  if (!supabase) return { update() {}, close() {} };
  const channel = supabase.channel(LOBBY, { config: { presence: { key: `room:${game.code}` } } });
  let current = game;
  let live = false;
  // What the room last SAID, ignoring the clock. Every track() appends a
  // presence entry that every browser receives on the next sync (measured
  // 2026-12-16; see STALE_MS in lobby.ts), so re-announcing an unchanged room
  // is pure weight on everyone else's connection. A refresh that only moves
  // `at` still has to go out, or the room goes stale and drops off the list —
  // but it goes out on the four-minute tick, not on every render.
  const said = (g: OpenGame) => JSON.stringify({ ...g, at: 0 });
  let lastSaid = said(game);
  let lastAt = 0;
  const say = (g: OpenGame) => {
    current = g;
    lastSaid = said(g);
    lastAt = Date.now();
    void channel.track({ game: g });
  };
  channel.subscribe((status) => {
    if (status !== "SUBSCRIBED") return;
    live = true;
    say(current);
  });
  return {
    update(next) {
      current = next;
      if (!live) return;
      const changed = said(next) !== lastSaid;
      // 3.5 minutes, so the 4-minute tick always gets through.
      if (changed || Date.now() - lastAt > 210_000) say(next);
    },
    close() {
      void channel.unsubscribe();
    },
  };
}

export interface RoomHandlers {
  onMembers?: (members: Member[]) => void;
  onSnapshot?: (snap: Snapshot) => void;
  onInput?: (id: string, input: Input) => void;
  onStart?: (cfg: StartCfg) => void;
  onChat?: (msg: ChatMsg) => void;
  onStatus?: (status: "connecting" | "open" | "closed" | "offline") => void;
}

export interface Room {
  code: string;
  me: string;
  isHost: boolean;
  members(): Member[];
  setMe(patch: Partial<Member>): void;
  sendInput(input: Input): void;
  sendSnapshot(snap: Snapshot): void;
  start(cfg: StartCfg): void;
  /**
   * Say something to the room. A team message is sent to everyone and filtered
   * on arrival by `visibleTo`; the sender decides who it is for, so nobody has
   * to be trusted to hide it.
   */
  sendChat(msg: ChatMsg): void;
  leave(): void;
}

/**
 * Join (or open) a room. The first person in is the host; if the host leaves,
 * the earliest remaining member takes over so a match does not simply stop.
 */
export function joinRoom(
  code: string,
  me: { id: string; name: string; fighterId: string },
  handlers: RoomHandlers,
): Room {
  const supabase = sb();
  let members: Member[] = [];
  let mine: Member = {
    id: me.id,
    name: me.name,
    fighterId: me.fighterId,
    team: 0,
    host: false,
    ready: false,
  };

  if (!supabase) {
    handlers.onStatus?.("offline");
    return {
      code,
      me: me.id,
      isHost: true,
      members: () => [{ ...mine, host: true }],
      setMe: (patch) => {
        mine = { ...mine, ...patch };
      },
      sendInput: () => {},
      sendSnapshot: () => {},
      start: () => {},
      // Offline there is nobody else, but your own line still has to show.
      sendChat: (msg) => handlers.onChat?.(msg),
      leave: () => {},
    };
  }

  handlers.onStatus?.("connecting");
  const channel: RealtimeChannel = supabase.channel(`gods-army:${code}`, {
    config: { presence: { key: me.id }, broadcast: { self: false } },
  });

  const readMembers = () => {
    const state = channel.presenceState() as Record<string, { joinedAt?: number; member?: Member }[]>;
    const rows: { joinedAt: number; member: Member }[] = [];
    for (const key of Object.keys(state)) {
      // `newest`, not [0]. Supabase presence keeps one meta per track() call and
      // APPENDS: calling track() again to update yourself — which is exactly
      // what setMe does when you press Start — leaves the first meta in place,
      // so [0] is frozen at whatever you said when you joined. Reading [0] made
      // every vote invisible: the room showed "Not ready" however many times
      // anybody pressed the button, and no match could ever start. Caught on
      // 2026-12-16 by printing the raw presence state in a live room.
      const metas = state[key];
      const entry = metas?.[metas.length - 1];
      if (entry?.member) rows.push({ joinedAt: entry.joinedAt ?? 0, member: entry.member });
    }
    rows.sort((a, b) => a.joinedAt - b.joinedAt || a.member.id.localeCompare(b.member.id));
    members = rows.map((r, i) => ({ ...r.member, host: i === 0 }));
    const self = members.find((m) => m.id === me.id);
    if (self) mine = { ...mine, host: self.host };
    handlers.onMembers?.(members);
  };

  const joinedAt = Date.now();

  channel
    .on("presence", { event: "sync" }, readMembers)
    .on("broadcast", { event: "state" }, ({ payload }) => {
      handlers.onSnapshot?.(payload as Snapshot);
    })
    .on("broadcast", { event: "input" }, ({ payload }) => {
      const p = payload as { id: string; input: Input };
      handlers.onInput?.(p.id, p.input);
    })
    .on("broadcast", { event: "start" }, ({ payload }) => {
      handlers.onStart?.(payload as StartCfg);
    })
    .on("broadcast", { event: "chat" }, ({ payload }) => {
      handlers.onChat?.(payload as ChatMsg);
    })
    .subscribe((status) => {
      if (status === "SUBSCRIBED") {
        handlers.onStatus?.("open");
        void channel.track({ joinedAt, member: mine });
      } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
        handlers.onStatus?.("closed");
      }
    });

  return {
    code,
    me: me.id,
    get isHost() {
      return members.length === 0 ? true : members[0]?.id === me.id;
    },
    members: () => members,
    setMe(patch) {
      mine = { ...mine, ...patch };
      void channel.track({ joinedAt, member: mine });
    },
    sendInput(input) {
      void channel.send({ type: "broadcast", event: "input", payload: { id: me.id, input } });
    },
    sendSnapshot(snap) {
      void channel.send({ type: "broadcast", event: "state", payload: snap });
    },
    start(cfg) {
      void channel.send({ type: "broadcast", event: "start", payload: cfg });
      handlers.onStart?.(cfg);
    },
    sendChat(msg) {
      void channel.send({ type: "broadcast", event: "chat", payload: msg });
      // `self: false` on the channel means our own broadcast never comes back.
      handlers.onChat?.(msg);
    },
    leave() {
      void channel.unsubscribe();
      handlers.onStatus?.("closed");
    },
  };
}
