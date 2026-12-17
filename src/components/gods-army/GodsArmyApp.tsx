"use client";

// ---------------------------------------------------------------------------
// God's Army — the shell.
//
// A Feature Rail across the top that never hides anything, and four states
// under it: the lobby, the deploy screen, the match, and the result. The match
// itself is mounted and unmounted whole, so a finished round leaves no WebGL
// context running behind a menu.
// ---------------------------------------------------------------------------

import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentProps } from "react";
import FighterPoster from "./FighterPoster";
import DeployScreen from "./DeployScreen";
import { ChatStrip } from "./Chat";
import MatchHud from "./MatchHud";
import ResultScreen from "./ResultScreen";
import {
  FriendsPanel,
  GearHub,
  MusicPanel,
  PlayPanel,
  ProfilePanel,
  RosterPanel,
  Shop,
} from "./Panels";
import { useControls } from "./useControls";
import { sinkRegistry, useMatch } from "./useMatch";
import { isMuted, setMuted, unlockAudio } from "./sound";
import type { Overlay } from "./Arena";
import { NumberTicker } from "@/components/ui/number-ticker";
import { useReducedMotion } from "motion/react";
import { loadLocal, saveLocal } from "@/lib/sync/appState";
import { useAccount } from "./useAccount";
import { warriorsAllowed } from "./warriorsAllowed";
import {
  PROFILE_KEY,
  activeLoadout,
  newProfile,
  normalise,
  recordMatch,
  type Profile,
} from "@/lib/gods-army/profile";
import { SHOP_BY_ID, type Payout } from "@/lib/gods-army/economy";
import { CALLSIGNS, ROSTER, fighter } from "@/lib/gods-army/roster";
import { MAPS } from "@/lib/gods-army/maps";
import { MODES, gameMode, type ModeId } from "@/lib/gods-army/modes";
import { openGames, seatsFor, startBlockedBecause, startVote, type OpenGame } from "@/lib/gods-army/lobby";
import { addChat, mayChat, makeChat, type ChatMsg, type ChatScope } from "@/lib/gods-army/chat";
import { outcomeFor, type MatchOptions } from "@/lib/gods-army/engine";
import {
  announceRoom,
  joinRoom,
  makeRoomCode,
  netAvailable,
  roomLink,
  watchLobby,
  type Member,
  type Room,
  type StartCfg,
} from "@/lib/gods-army/net";
import "./gods-army.css";

// Babylon.js is the renderer (real rigs, PBR, shadows). ?renderer=three keeps the
// first three.js build reachable for side-by-side comparison in QA.
const ThreeArena = dynamic(() => import("./Arena"), { ssr: false });
const BabylonArena = dynamic(() => import("./BabylonArena"), { ssr: false });
const BabylonLineup = dynamic(() => import("./BabylonLineup"), { ssr: false });
const AdminPanel = dynamic(() => import("./AdminPanel"), { ssr: false });
const Arena = (props: ComponentProps<typeof BabylonArena>) =>
  typeof window !== "undefined" && new URLSearchParams(window.location.search).get("renderer") === "three" ? (
    <ThreeArena {...props} />
  ) : (
    <BabylonArena {...props} />
  );

type View = "battle" | "roster" | "gear" | "shop" | "crew" | "music" | "profile" | "admin";
type Stage = "lobby" | "deploy" | "match" | "result";

const RAIL: { id: View; label: string; hint: string }[] = [
  { id: "battle", label: "Battle", hint: "Pick a mode and a map" },
  { id: "roster", label: "Roster", hint: "Every fighter, both ways" },
  { id: "gear", label: "Gear Hub", hint: "Three saved squads" },
  { id: "shop", label: "Shop", hint: "Spend Faith" },
  { id: "crew", label: "Crew", hint: "Friends and invites" },
  { id: "music", label: "Music", hint: "Your own battle track" },
  { id: "profile", label: "Profile", hint: "Handle, rank, account" },
];

/** Only on the rail for owners. The server refuses everyone else regardless. */
const ADMIN_RAIL = { id: "admin" as const, label: "Admin", hint: "Players, matches, Faith" };

/** Drawn, not typed: a dingbat font that is missing the glyph shows a box. */
const RAIL_ICON: Record<View, string> = {
  battle: "M4 17 17 4M7 4H4v3l10 10h3v-3ZM17 4h3v3L10 17H7v-3Z",
  roster: "M4 6h7v12H4ZM13 6h7v5h-7ZM13 13h7v5h-7Z",
  gear: "M12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7ZM12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1",
  shop: "M4 8h16l-1.4 11H5.4ZM9 8a3 3 0 0 1 6 0",
  crew: "M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM3 19c0-3.3 2.7-5 6-5s6 1.7 6 5M17 6a3 3 0 0 1 0 6M18 19c0-2.3-.8-3.8-2-4.6",
  music: "M9 18V6l10-2v12M9 18a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0ZM19 16a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0Z",
  profile: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM4 20c0-4 3.6-6 8-6s8 2 8 6",
  admin: "M12 3 4 6v6c0 4.4 3.4 8 8 9 4.6-1 8-4.6 8-9V6ZM9 12l2 2 4-4",
};

const HEAD_LINEUP: [string, "holy" | "fallen"][] = [
  ["shark", "holy"],
  ["bear", "holy"],
  ["werewolf", "holy"],
  ["jesus", "holy"],
  ["demonbat", "fallen"],
  ["tiger", "fallen"],
  ["rhino", "fallen"],
];

export default function GodsArmyApp() {
  const calm = useReducedMotion() ?? false;
  const [profile, setProfileRaw] = useState<Profile>(() => newProfile());
  const [view, setView] = useState<View>("battle");
  const [stage, setStage] = useState<Stage>("lobby");
  const [modeId, setModeId] = useState<ModeId>("t3v3");
  const [mapId, setMapId] = useState<string>("megamart");
  const [round, setRound] = useState(1);
  const [payout, setPayout] = useState<Payout>({ total: 0, lines: [] });
  const [quality, setQuality] = useState<"high" | "low">("high");
  const [muted, setMutedState] = useState(false);

  // --- room ---
  const roomRef = useRef<Room | null>(null);
  // Everything anyone has said in this room. Team lines are filtered when they
  // are drawn, by `visibleTo`, never here.
  const [chat, setChat] = useState<ChatMsg[]>([]);
  const chatSeq = useRef(0);
  // The rate limit reads the list, and `say` must not read state through a
  // closure that a stale render captured.
  const chatRef = useRef<ChatMsg[]>([]);
  chatRef.current = chat;
  const [roomCode, setRoomCode] = useState<string | null>(null);
  const [roomStatus, setRoomStatus] = useState<
    "connecting" | "open" | "closed" | "offline" | null
  >(null);
  const [members, setMembers] = useState<Member[]>([]);
  // Open games anyone can join without a code — see lib/gods-army/lobby.ts.
  const [games, setGames] = useState<OpenGame[]>([]);
  // Fill the empty seats with bots. The HOST's choice is the room's; on your
  // own it is simply yours, which is what "play against bots" means here.
  const [wantBots, setWantBots] = useState(true);
  // What the match is being started with, read by startMatch after the room
  // has agreed — a ref because the deploy screen runs between the two.
  const botsRef = useRef(true);
  // Declared BEFORE anything reads it. `myTeam` below used to come first, and
  // `const` is not hoisted: the moment presence put anybody in `members` —
  // which is the first thing that happens when you open a room, since it puts
  // YOU in it — the find() callback ran against a meId that did not exist yet
  // and the whole screen fell over to "This page hit a problem". Online rooms
  // could not be used at all. Caught on 2026-12-16 by opening one.
  const meId = useRef<string>(`u${Math.random().toString(36).slice(2, 9)}`);
  // You always play as side 0; in the lobby you are whichever side the room
  // seated you on, and -1 until it has.
  const myTeam = stage === "match" ? 0 : (members.find((m) => m.id === meId.current)?.team ?? -1);

  const controls = useControls(stage === "match");
  const isHost = useCallback(() => {
    const r = roomRef.current;
    if (!r) return true;
    const list = r.members();
    return list.length === 0 || list[0]?.id === meId.current;
  }, []);
  const match = useMatch(controls.input, roomRef, isHost);

  // --- saved profile ---
  // Local first: this device's copy loads at once and every change lands here.
  // Signed in, the account's copy (gods_army_players) wins on load and every
  // change is also saved to it — so Faith and unlocks follow the player.
  const profileRef = useRef(profile);
  profileRef.current = profile;
  const { account, save: saveToAccount, logEvent, invite } = useAccount(
    () => profileRef.current,
    (p) => {
      const n = normalise(p);
      setProfileRaw(n);
      saveLocal(PROFILE_KEY, n);
    },
  );
  useEffect(() => {
    setProfileRaw(normalise(loadLocal<unknown>(PROFILE_KEY, newProfile())));
  }, []);
  // Ask now whether the warriors may be shown, so the answer is in long
  // before a match needs it.
  useEffect(() => {
    void warriorsAllowed();
  }, []);

  const setProfile = useCallback(
    (p: Profile) => {
      setProfileRaw(p);
      saveLocal(PROFILE_KEY, p);
      saveToAccount(p);
    },
    [saveToAccount],
  );
  const rail = account.role === "owner" ? [...RAIL, ADMIN_RAIL] : RAIL;

  // A ?room= link drops you straight into somebody's lobby.
  useEffect(() => {
    if (typeof window === "undefined") return;
    const code = new URLSearchParams(window.location.search).get("room");
    if (code && netAvailable()) openRoom(code.toUpperCase());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The open-games list, live, while you are looking at Battle and not already
  // in a room. Nothing is polled: Supabase presence pushes every change.
  useEffect(() => {
    if (view !== "battle" || stage !== "lobby" || roomCode) {
      setGames([]);
      return;
    }
    const w = watchLobby(setGames);
    return () => w.close();
  }, [view, stage, roomCode]);

  // Your room, announced to that list — only by its host, so one row per room.
  const hostNow = isHost();
  useEffect(() => {
    if (!roomCode || !hostNow || !netAvailable()) return;
    const info = () => ({
      code: roomCode,
      host: profile.handle || "A player",
      modeId,
      mapId,
      players: Math.max(1, members.length),
      max: seatsFor(modeId),
      playing: stage === "match",
      bots: wantBots,
      at: Date.now(),
    });
    const a = announceRoom(info());
    // Four minutes, not twenty-five seconds: every refresh APPENDS a presence
    // entry that every browser then receives (see STALE_MS in lobby.ts). Real
    // changes — someone joins, the mode changes, the match starts — go out at
    // once through `info()` below; this only keeps the room from going stale.
    const tick = window.setInterval(() => a.update(info()), 240_000);
    a.update(info());
    return () => {
      window.clearInterval(tick);
      a.close();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roomCode, hostNow, modeId, mapId, members.length, stage, wantBots, profile.handle]);

  // Weaker machines drop the shadows and the bloom rather than the frame rate.
  useEffect(() => {
    if (typeof navigator === "undefined") return;
    const cores = navigator.hardwareConcurrency ?? 4;
    const small = window.matchMedia?.("(pointer: coarse)").matches;
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (cores <= 4 || small || reduced) setQuality("low");
  }, []);

  function openRoom(code: string) {
    roomRef.current?.leave();
    const lo = activeLoadout(profile);
    const r = joinRoom(
      code,
      { id: meId.current, name: profile.handle, fighterId: lo.fighterId },
      {
        onMembers: setMembers,
        onChat: (msg) => setChat((list) => addChat(list, msg)),
        onStatus: setRoomStatus,
        onSnapshot: (snap) => sinkRegistry.apply?.(snap),
        onInput: (id, input) => sinkRegistry.input?.(id, input),
        onStart: (cfg: StartCfg) => {
          setModeId(cfg.modeId);
          setMapId(cfg.mapId);
          botsRef.current = cfg.bots !== false;
          setWantBots(cfg.bots !== false);
          setStage("deploy");
        },
      },
    );
    roomRef.current = r;
    setRoomCode(code);
  }

  function leaveRoom() {
    roomRef.current?.leave();
    roomRef.current = null;
    setRoomCode(null);
    setMembers([]);
    setRoomStatus(null);
    setChat([]);
  }

  /**
   * Say something. In a room the message goes out and comes back through
   * `onChat`, so the sender's own screen and everybody else's are filled the
   * same way; with no room it is added here, so a solo player still sees their
   * own quick calls.
   */
  // One slow clock for the whole strip: lines fade off by time, and a second's
  // granularity is plenty for a nine-second window.
  const [chatNow, setChatNow] = useState(() => Date.now());
  useEffect(() => {
    if (stage !== "match") return;
    const t = window.setInterval(() => setChatNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [stage]);

  const say = useCallback(
    (text: string, scope: ChatScope, quick = false) => {
      const now = Date.now();
      const me = meId.current;
      if (!mayChat(chatRef.current, me, now)) return;
      const msg = makeChat(text, { id: me, name: profile.handle, team: myTeam }, scope, now, chatSeq.current++, quick);
      if (!msg) return;
      const room = roomRef.current;
      if (room) room.sendChat(msg);
      else setChat((list) => addChat(list, msg));
    },
    [profile.handle, myTeam],
  );

  // --- starting a match -----------------------------------------------------
  // Seconds per round from a quick link (?round=), for short playtest rounds.
  const roundOverride = useRef<number | undefined>(undefined);
  const startMatch = useCallback(
    (fighterId: string, spawn: number, side: "holy" | "fallen" = "holy") => {
      unlockAudio();
      const mode = gameMode(modeId);
      const lo = activeLoadout(profile);
      const weapon = lo.weaponId ? SHOP_BY_ID[lo.weaponId] : null;

      // Real people in the room take the first seats; bots fill the rest —
      // unless the room agreed to play people only, in which case the sides are
      // just as big as the people present (lib/gods-army/lobby.ts `seating`).
      const humans = members.filter((m) => m.id !== meId.current);
      const full = mode.freeForAll ? 5 : mode.perTeam * 2 - 1;
      const seats = botsRef.current ? full : Math.min(full, humans.length);
      const others: MatchOptions["others"] = [];

      humans.slice(0, seats).forEach((h, i) => {
        others.push({
          name: h.name,
          fighterId: h.fighterId,
          bot: false,
          team: mode.freeForAll ? undefined : i % 2 === 0 ? 1 : 0,
        });
      });

      const pool = ROSTER.map((r) => r.id);
      for (let i = others.length; i < seats; i++) {
        others.push({
          name: botName(i, roomCode ?? String(round)),
          fighterId: pool[(i * 5 + round) % pool.length],
          bot: true,
        });
      }

      const opts: MatchOptions = {
        seed: `${roomCode ?? "solo"}-${round}-${Date.now()}`,
        modeId,
        mapId,
        you: { name: profile.handle || "You", fighterId },
        others,
        youTeam: 0,
        youSpawn: spawn,
        youSide: side,
        roundSeconds: roundOverride.current,
        // The Shop's weapon mods ride on your primary gun.
        youMods: weapon?.mods ?? null,
      };
      match.begin(opts);
      setStage("match");
    },
    [modeId, mapId, profile, members, roomCode, round, match],
  );

  // A direct link into a match — ?play=<fighter>&map=<map>&mode=<mode>[&round=<seconds>].
  // Game Studio's playtest (tools/game-qa) opens these; so can a share link.
  const quick = useRef<{ play: string; map: string; mode: ModeId; side: "holy" | "fallen" } | null>(null);
  useEffect(() => {
    if (typeof window === "undefined") return;
    const q = new URLSearchParams(window.location.search);
    const play = q.get("play");
    if (!play || !ROSTER.some((r) => r.id === play)) return;
    const m = q.get("map");
    const md = q.get("mode");
    const map = m && MAPS.some((x) => x.id === m) ? m : "megamart";
    const mode = md && MODES.some((x) => x.id === md) ? (md as ModeId) : "t3v3";
    setMapId(map);
    setModeId(mode);
    const secs = Number(q.get("round"));
    if (Number.isFinite(secs) && secs >= 10 && secs <= 600) roundOverride.current = secs;
    quick.current = { play, map, mode, side: q.get("side") === "fallen" ? "fallen" : "holy" };
  }, []);
  useEffect(() => {
    const q = quick.current;
    if (!q || stage !== "lobby" || mapId !== q.map || modeId !== q.mode) return;
    quick.current = null;
    startMatch(q.play, 0, q.side);
  }, [mapId, modeId, stage, startMatch]);

  // --- ending a match -------------------------------------------------------
  const banked = useRef(0);
  useEffect(() => {
    if (match.phase !== "over" || !match.endedAt || banked.current === match.endedAt) return;
    banked.current = match.endedAt;
    const s = match.stateRef.current;
    if (!s) return;
    const me = s.actors.find((a) => a.id === s.youId);
    const outcome = outcomeFor(s, me?.team ?? 0);
    const { profile: next, payout: pay } = recordMatch(
      profile,
      {
        kills: me?.kills ?? 0,
        deaths: me?.deaths ?? 0,
        damage: me?.damage ?? 0,
        won: outcome === "victory",
        tied: outcome === "tie",
        mvp: s.mvpId === s.youId,
        seconds: s.t,
      },
      me?.streak ?? 0,
    );
    setProfile(next);
    setPayout(pay);
    setStage("result");
    logEvent("match", { mode: modeId, map: mapId });
  }, [match.phase, match.endedAt, match.stateRef, profile, setProfile, logEvent, modeId, mapId]);

  const state = match.stateRef.current;
  // --- starting: half the room or more, never the host alone ---------------
  //
  // Everyone has a Start button. Pressing it tracks `ready` on your own member
  // row, which every browser in the room sees; when the count reaches half
  // (lobby.ts `votesNeeded`) the HOST broadcasts the one start that puts
  // everybody into the same match with the same seed. The host counts the votes
  // because the host already runs the simulation — it is not a veto, and a host
  // who has not voted still starts the match for everyone else.
  const iVoted = members.find((m) => m.id === meId.current)?.ready ?? false;
  const [soloVote, setSoloVote] = useState(false);
  const vote = startVote(members, soloVote);
  const startBlocked = startBlockedBecause(members, wantBots);

  const pressStart = useCallback(() => {
    unlockAudio();
    const r = roomRef.current;
    if (!r || members.length === 0) {
      // On your own (or offline): nothing to agree with, so this is the match.
      setSoloVote(true);
      botsRef.current = wantBots;
      setStage("deploy");
      return;
    }
    r.setMe({ ready: !iVoted });
  }, [members.length, iVoted, wantBots]);

  useEffect(() => {
    if (stage !== "lobby" || !vote.go || startBlocked || members.length === 0) return;
    const r = roomRef.current;
    if (!r || !isHost()) return;
    botsRef.current = wantBots;
    r.start({ modeId, mapId, seed: String(Date.now()), bots: wantBots });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vote.go, startBlocked, stage, members.length, modeId, mapId, wantBots]);

  // A new round needs a fresh show of hands, so nobody is dragged into the
  // next match by a button they pressed ten minutes ago.
  useEffect(() => {
    if (stage !== "lobby") return;
    setSoloVote(false);
    if (iVoted) roomRef.current?.setMe({ ready: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage, round]);

  const mode = gameMode(modeId);
  const overlayRef = match.overlayRef as React.RefObject<Overlay>;

  const lobby = useMemo(
    () => ({
      available: netAvailable(),
      code: roomCode,
      status: roomStatus,
      members,
      isHost: isHost(),
      create: () => {
        openRoom(makeRoomCode());
        logEvent("room_opened", { mode: modeId, map: mapId });
      },
      join: (c: string) => openRoom(c),
      leave: leaveRoom,
      link: roomCode ? roomLink(roomCode) : null,
      // The open games anyone can join without a code.
      games: openGames(games, Date.now(), roomCode),
      // The show of hands, and the room's bots choice.
      vote,
      iVoted: members.length === 0 ? soloVote : iVoted,
      startBlocked,
      bots: wantBots,
      setBots: (on: boolean) => {
        setWantBots(on);
        if (roomRef.current && isHost()) roomRef.current.setMe({ bots: on });
      },
      canSetBots: !roomCode || isHost(),
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [roomCode, roomStatus, members, modeId, mapId, games, vote.line, vote.go, iVoted, soloVote, startBlocked, wantBots],
  );

  // The roster sheet Game Studio's visual QA captures: ?lineup=holy | fallen.
  const lineup = typeof window !== "undefined" ? new URLSearchParams(window.location.search).get("lineup") : null;
  if (lineup === "holy" || lineup === "fallen") {
    return (
      <div className="ga-root ga-playing">
        <div className="ga-arena" style={{ background: lineup === "holy" ? "linear-gradient(#e9dcc0,#b9a57c)" : "linear-gradient(#1a0b0e,#050304)" }}>
          <BabylonLineup skin={lineup} />
        </div>
      </div>
    );
  }

  // --- match + result are full-bleed; everything else sits under the rail ---
  if (stage === "match" && state) {
    return (
      <div className="ga-root ga-playing" data-quality={quality}>
        <div className="ga-surface" {...controls.bind}>
          <Arena
            stateRef={match.stateRef}
            mapId={mapId}
            viewerTeam={0}
            freeForAll={mode.freeForAll}
            overlayRef={overlayRef}
            camYawRef={controls.camYaw}
            camPitchRef={controls.camPitch}
            aimRef={controls.aimBlend}
            aimFixRef={controls.aimFix}
            quality={quality}
          />
        </div>
        <ChatStrip
          messages={chat}
          me={meId.current}
          team={0}
          live={members.length > 1}
          now={chatNow}
          onSay={say}
        />
        <MatchHud
          stateRef={match.stateRef}
          overlayRef={overlayRef}
          controls={controls}
          viewerTeam={0}
          onLeave={() => {
            match.stop();
            setStage("lobby");
          }}
        />
      </div>
    );
  }

  if (stage === "result" && state) {
    const me = state.actors.find((a) => a.id === state.youId);
    return (
      <div className="ga-root">
        <ResultScreen
          state={state}
          outcome={outcomeFor(state, me?.team ?? 0)}
          viewerTeam={me?.team ?? 0}
          freeForAll={mode.freeForAll}
          payout={payout}
          onAgain={() => {
            setRound((r) => r + 1);
            match.stop();
            setStage("deploy");
          }}
          onHome={() => {
            setRound((r) => r + 1);
            match.stop();
            setStage("lobby");
            setView("battle");
          }}
        />
      </div>
    );
  }

  if (stage === "deploy") {
    return (
      <div className="ga-root">
        <DeployScreen
          profile={profile}
          modeId={modeId}
          mapId={mapId}
          round={round}
          onDeploy={startMatch}
          onBack={() => setStage("lobby")}
        />
      </div>
    );
  }

  return (
    <div className="ga-root">
      <a className="ga-skip" href="#ga-main">Skip to the game</a>
      <header className="ga-head">
        {/* The cast, fanned behind the title: angels on the left, demons on the
            right, Jesus in the middle. Pictures only — the names are on Roster. */}
        <div className="ga-head-lineup" aria-hidden>
          {HEAD_LINEUP.map(([id, side], i) => (
            <FighterPoster
              key={`${id}-${side}`}
              fighterId={id}
              side={side}
              size={i === 3 ? "full" : "thumb"}
              className="ga-head-card"
            />
          ))}
        </div>
        <div className="ga-brand">
          <h1>
            God&rsquo;s Army
            <span>Son of the Highest</span>
          </h1>
        </div>
        <div className="ga-head-right">
          <div className="ga-wallet" data-component="@magicui/number-ticker">
            <span className="ga-eyebrow">Faith</span>
            <strong>
              {/* Reduced motion: the number is simply there, no count-up. */}
              <NumberTicker value={profile.coins} startValue={calm ? profile.coins : 0} className="!text-[#ffd25e]" />
            </strong>
          </div>
          <button
            type="button"
            className="ga-ghost-btn"
            aria-pressed={muted}
            onClick={() => {
              const next = !isMuted();
              setMuted(next);
              setMutedState(next);
            }}
          >
            {muted ? "Sound off" : "Sound on"}
          </button>
          <button
            type="button"
            className="ga-ghost-btn"
            onClick={() => setQuality((q) => (q === "high" ? "low" : "high"))}
          >
            Graphics: {quality === "high" ? "Full" : "Fast"}
          </button>
        </div>
      </header>

      {/* The Feature Rail: every part of the game, named, on every screen. */}
      <nav className="ga-rail" aria-label="Sections" data-rail="gods-army">
        {rail.map((r) => (
          <button
            key={r.id}
            type="button"
            className="ga-rail-btn"
            data-on={view === r.id ? "1" : "0"}
            aria-current={view === r.id ? "page" : undefined}
            onClick={() => {
              unlockAudio();
              setView(r.id);
            }}
          >
            <svg className="ga-rail-icon" viewBox="0 0 24 24" aria-hidden focusable="false">
              <path d={RAIL_ICON[r.id]} />
            </svg>
            <strong>{r.label}</strong>
            <small>{r.hint}</small>
          </button>
        ))}
      </nav>

      <main className="ga-main" id="ga-main">
        {view === "battle" && (
          <PlayPanel
            profile={profile}
            modeId={modeId}
            mapId={mapId}
            setModeId={setModeId}
            setMapId={setMapId}
            onPlay={pressStart}
            net={lobby}
            chat={{ messages: chat, me: meId.current, team: myTeam, onSay: say }}
          />
        )}
        {view === "roster" && <RosterPanel profile={profile} />}
        {view === "gear" && <GearHub profile={profile} setProfile={setProfile} />}
        {view === "shop" && <Shop profile={profile} setProfile={setProfile} />}
        {view === "crew" && (
          <FriendsPanel profile={profile} setProfile={setProfile} account={account} invite={invite} roomCode={roomCode} />
        )}
        {view === "music" && <MusicPanel profile={profile} setProfile={setProfile} />}
        {view === "profile" && <ProfilePanel profile={profile} setProfile={setProfile} account={account} />}
        {view === "admin" && account.role === "owner" && <AdminPanel calm={calm} myEmail={account.email} />}
      </main>

      <footer className="ga-foot">
        <p>
          Built for Willie. Free to play — Faith is earned in matches and buys nothing that costs
          money.
        </p>
        <nav aria-label="Legal">
          <a href="#ga-terms">Terms</a>
          <a href="#ga-privacy">Privacy</a>
          <a href="#ga-conduct">Conduct</a>
        </nav>
      </footer>

      <section className="ga-legal" id="ga-terms">
        <h2>Terms</h2>
        <p>
          God&rsquo;s Army is free. There is no purchase, no subscription and no prize money.
          Faith is in-game only, has no cash value and cannot be bought, sold or transferred.
          Accounts and progress live on your own device unless you sign in to sync them.
        </p>
        <h2 id="ga-privacy">Privacy</h2>
        <p>
          Your profile, squads and stats are stored on this device, and on your own account if you
          sign in — only you and the game&rsquo;s owner can see that record. Signing in sends one
          welcome email to your address. A crew invite you send emails the address you type, once. A music track you add never leaves the device — it is read in the
          browser and never uploaded. Room codes carry only a display name and the fighter you
          picked.
        </p>
        <h2 id="ga-conduct">Conduct</h2>
        <p>
          Handles and crew names are visible to everyone in a match. Keep them clean. Anything
          that targets a real person gets the account removed from matchmaking.
        </p>
      </section>
    </div>
  );
}

/** Bots take their names from the client's own callsign list. */
function botName(i: number, salt: string): string {
  let h = 0;
  for (let k = 0; k < salt.length; k++) h = (h * 31 + salt.charCodeAt(k)) >>> 0;
  return CALLSIGNS[(h + i * 7) % CALLSIGNS.length];
}

void MAPS;
