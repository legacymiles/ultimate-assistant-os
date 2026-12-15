"use client";

// ---------------------------------------------------------------------------
// The match loop.
//
// One rAF drives everything. Offline and as host it runs `stepMatch`; as a
// joiner it stops simulating and draws the host's snapshots instead, still
// sending its own input every tick. Either way the renderer reads one
// `stateRef` and never knows the difference.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useRef, useState } from "react";
import {
  createMatch,
  stepMatch,
  weaponOf,
  you as youOf,
  type Input,
  type MatchState,
  type MatchOptions,
} from "@/lib/gods-army/engine";
import { botInputs, skillAt } from "@/lib/gods-army/bots";
import { gameMode } from "@/lib/gods-army/modes";
import { snapshot, type Room, type Snapshot } from "@/lib/gods-army/net";
import type { WeaponId } from "@/lib/gods-army/weapons";
import type { Overlay } from "./Arena";
import { playTrack, sfx, startAmbience, stopAmbience, stopTrack } from "./sound";

export type MatchPhase = "idle" | "live" | "over";

export interface UseMatch {
  stateRef: React.RefObject<MatchState | null>;
  overlayRef: React.RefObject<Overlay>;
  phase: MatchPhase;
  /** Bumps once when a match ends, so the result screen mounts exactly once. */
  endedAt: number;
  begin: (opts: MatchOptions) => void;
  stop: () => void;
}

/** The sim runs at a fixed 60 Hz; a frame may carry at most this many steps. */
const STEP = 1 / 60;
const MAX_STEPS = 8;

export function useMatch(
  inputRef: React.RefObject<Input>,
  room: React.RefObject<Room | null>,
  isHost: () => boolean,
): UseMatch {
  const stateRef = useRef<MatchState | null>(null);
  const overlayRef = useRef<Overlay>({ plates: [], pops: [], hurt: 0 });
  const remoteInputs = useRef<Record<string, Input>>({});
  const pendingSnap = useRef<Snapshot | null>(null);
  const [phase, setPhase] = useState<MatchPhase>("idle");
  const [endedAt, setEndedAt] = useState(0);

  const last = useRef(0);
  const acc = useRef(0);
  const lastSend = useRef(0);
  const prev = useRef({
    kills: 0,
    hp: 0,
    deaths: 0,
    feed: 0,
    ann: 0,
    ammo: 0,
    slot: 0,
    reload: 0,
    impact: 0,
    others: {} as Record<string, { ammo: number; slot: number }>,
    phase: "",
    // Footsteps, landings and the deploy countdown.
    walked: 0,
    x: 0,
    z: 0,
    grounded: true,
    fall: 0,
    beep: -1,
  });
  const running = useRef(false);

  const begin = useCallback((opts: MatchOptions) => {
    const s = createMatch(opts);
    stateRef.current = s;
    overlayRef.current = { plates: [], pops: [], hurt: 0 };
    remoteInputs.current = {};
    const me = youOf(s);
    prev.current = {
      kills: 0,
      hp: me.hp,
      deaths: 0,
      feed: 0,
      ann: 0,
      ammo: me.ammo,
      slot: 0,
      reload: 0,
      impact: 0,
      others: {},
      phase: "deploy",
      walked: 0,
      x: me.pos.x,
      z: me.pos.z,
      grounded: true,
      fall: 0,
      beep: -1,
    };
    last.current = performance.now();
    running.current = true;
    setEndedAt(0);
    setPhase("live");
    sfx.deploy();
    playTrack();
  }, []);

  const stop = useCallback(() => {
    running.current = false;
    stateRef.current = null;
    stopTrack();
    stopAmbience();
    setPhase("idle");
  }, []);

  /** A joiner feeds the host's snapshot straight into the state it draws. */
  const applySnapshot = useCallback((snap: Snapshot) => {
    pendingSnap.current = snap;
  }, []);

  useEffect(() => {
    let raf = 0;
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      const s = stateRef.current;
      if (!s || !running.current) return;
      // Dev only: the live match state, for reading the sim from the console.
      if (process.env.NODE_ENV !== "production") {
        (window as unknown as Record<string, unknown>).__gaState = s;
      }

      // Fixed step, not "however long that frame took". A capped dt made the
      // match crawl in slow motion whenever frames were long — a backgrounded
      // tab ran the whole game at a twentieth speed while the HUD clock said
      // otherwise. The accumulator keeps sim time equal to wall time, and the
      // step budget stops a long stall turning into a spiral.
      const elapsed = Math.min(0.3, (now - last.current) / 1000);
      last.current = now;
      acc.current += elapsed;

      const host = isHost();

      if (host) {
        const mode = gameMode(s.modeId);
        // Team Up Adventure winds the enemy up as the clock runs down.
        const pressure = mode.id === "adventure" ? 1 - s.clock / mode.duration : 0.55;
        const skill = skillAt(mode.id === "adventure" ? 0.25 + pressure * 0.7 : 0.55);
        let steps = 0;
        while (acc.current >= STEP && steps < MAX_STEPS) {
          const inputs: Record<string, Input> = {
            ...botInputs(s, skill, { 1: skill }),
            ...remoteInputs.current,
            [s.youId]: { ...inputRef.current },
          };
          stepMatch(s, STEP, inputs);
          acc.current -= STEP;
          steps += 1;
        }
        if (steps >= MAX_STEPS) acc.current = 0;
        // One-shots are spent only once a sim step has seen them. At 100+ fps
        // many frames run zero 60 Hz steps, and clearing then dropped presses.
        if (steps > 0) {
          inputRef.current.ability = false;
          inputRef.current.jump = false;
          inputRef.current.reload = false;
          inputRef.current.slot = undefined;
        }

        const r = room.current;
        if (r && now - lastSend.current > 66) {
          lastSend.current = now;
          r.sendSnapshot(snapshot(s));
        }
      } else {
        const snap = pendingSnap.current;
        if (snap) {
          mergeSnapshot(s, snap);
          pendingSnap.current = null;
        }
        s.t += acc.current;
        s.clock = Math.max(0, s.clock - acc.current);
        acc.current = 0;
        const r = room.current;
        if (r && now - lastSend.current > 50) {
          lastSend.current = now;
          r.sendInput({ ...inputRef.current });
          inputRef.current.ability = false;
          inputRef.current.jump = false;
          inputRef.current.reload = false;
          inputRef.current.slot = undefined;
        }
      }

      // --- the sounds that follow from what changed ---
      const me = youOf(s);
      const p = prev.current;
      const myGun = weaponOf(me);
      if (me.slot !== p.slot) sfx.swap();
      else if (me.ammo < p.ammo) sfx.gun(myGun.id, 0);
      if (me.reloadAt > 0 && p.reload <= 0) sfx.reload(myGun.reload);
      // Everyone else's guns, quieter and duller with distance; a few a frame at most.
      let others = 0;
      for (const a of s.actors) {
        if (a.id === me.id) continue;
        const was = p.others[a.id];
        p.others[a.id] = { ammo: a.ammo, slot: a.slot };
        if (!was || was.slot !== a.slot || a.ammo >= was.ammo || !a.alive) continue;
        if (others++ >= 3) continue;
        sfx.gun(weaponOf(a).id, Math.hypot(a.pos.x - me.pos.x, a.pos.z - me.pos.z));
      }
      // Your hits: a tick, a ping on a headshot. Your misses chip the wall;
      // anyone else's round landing next to you cracks past your head.
      let whizzed = false;
      for (const im of s.impacts) {
        if (im.id <= p.impact) continue;
        p.impact = Math.max(p.impact, im.id);
        if (im.owner === me.id) {
          if (im.kind === "body") {
            if (im.head) sfx.headshot();
            else sfx.hit();
          } else sfx.ricochet();
          continue;
        }
        if (!whizzed && me.alive && im.target !== me.id && Math.hypot(im.x - me.pos.x, im.z - me.pos.z) < 2.6) {
          whizzed = true;
          sfx.whizz();
        }
      }
      // Footsteps: one every ~2.1 m on the ground (sprinting strides longer and louder).
      if (me.alive && me.grounded) {
        const moved = Math.hypot(me.pos.x - p.x, me.pos.z - p.z);
        if (moved < 3) p.walked += moved;
        if (p.walked > (me.sprint ? 2.6 : me.crouch ? 1.6 : 2.1)) {
          p.walked = 0;
          if (!me.crouch) sfx.step(me.sprint, me.y > 0.3);
        }
      }
      if (me.alive && me.grounded && !p.grounded && p.fall > 0.8) sfx.land(p.fall > 2.4);
      p.fall = me.grounded ? 0 : Math.max(p.fall, Math.max(0, -me.vy) * 0.25);
      p.grounded = me.grounded;
      p.x = me.pos.x;
      p.z = me.pos.z;
      // The deploy countdown ticks its last three seconds.
      if (s.phase === "deploy") {
        const sec = Math.ceil(s.deployIn);
        if (sec !== p.beep && sec <= 3 && sec >= 1) sfx.tick(false);
        p.beep = sec;
      }
      if (me.hp < p.hp && me.alive) sfx.hurt();
      if (me.kills > p.kills) sfx.kill();
      if (me.deaths > p.deaths) sfx.died();
      if (s.feed.length && s.feed[s.feed.length - 1].id !== p.feed) {
        p.feed = s.feed[s.feed.length - 1].id;
      }
      if (s.announcements.length && s.announcements[s.announcements.length - 1].id !== p.ann) {
        p.ann = s.announcements[s.announcements.length - 1].id;
        sfx.intercom();
      }
      if (s.phase === "live" && p.phase === "deploy") {
        sfx.tick(true);
        sfx.deploy();
        startAmbience(s.mapId);
      }
      p.ammo = me.ammo;
      p.slot = me.slot;
      p.reload = me.reloadAt;
      p.hp = me.hp;
      p.kills = me.kills;
      p.deaths = me.deaths;
      p.phase = s.phase;

      if (s.phase === "over") {
        running.current = false;
        stopTrack();
        stopAmbience();
        setPhase("over");
        setEndedAt(Date.now());
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [inputRef, room, isHost]);

  // Expose the snapshot sink on the ref the room handlers close over.
  useEffect(() => {
    sinkRegistry.apply = applySnapshot;
    return () => {
      sinkRegistry.apply = null;
    };
  }, [applySnapshot]);

  useEffect(() => {
    sinkRegistry.input = (id, input) => {
      remoteInputs.current[id] = input;
    };
    return () => {
      sinkRegistry.input = null;
    };
  }, []);

  return { stateRef, overlayRef, phase, endedAt, begin, stop };
}

/**
 * The room is created before the loop exists, so its handlers post here and the
 * loop picks them up. One module-level sink, one match at a time.
 */
export const sinkRegistry: {
  apply: ((snap: Snapshot) => void) | null;
  input: ((id: string, input: Input) => void) | null;
} = { apply: null, input: null };

/** Fold a host snapshot into the state a joiner draws. */
function mergeSnapshot(s: MatchState, snap: Snapshot): void {
  s.t = snap.t;
  s.clock = snap.clock;
  s.phase = snap.phase;
  s.score = snap.score;
  s.winner = snap.winner;
  s.mvpId = snap.mvpId;
  s.feed = snap.feed;
  s.callouts = snap.calls;
  s.announcements = snap.ann;
  if (snap.rd) {
    s.round = snap.rd;
    s.roundWins = snap.rw ?? s.roundWins;
    s.lastRound = snap.lr ?? null;
    if (snap.ob) s.obj = snap.ob;
  }

  for (const a of snap.actors) {
    let actor = s.actors.find((x) => x.id === a.i);
    if (!actor) continue;
    // Smooth the gap between snapshots instead of snapping each one.
    const k = 0.45;
    actor.vel.x = (a.x - actor.pos.x) / 0.07;
    actor.vel.z = (a.z - actor.pos.z) / 0.07;
    actor.pos.x += (a.x - actor.pos.x) * k;
    actor.pos.z += (a.z - actor.pos.z) * k;
    actor.y += (a.y - actor.y) * k;
    actor.yaw = a.r;
    // A squad deploys its next fighter: the renderer swaps the model on this.
    actor.fighterId = a.f;
    if (a.qs) actor.squad = a.qs;
    if (a.ql !== undefined) actor.squadLost = a.ql;
    actor.hp = a.h;
    actor.maxHp = a.m;
    actor.alive = a.a === 1;
    actor.kills = a.k;
    actor.deaths = a.d;
    actor.damage = a.dm;
    actor.cloakUntil = a.fl & 1 ? s.t + 0.2 : 0;
    actor.shieldUntil = a.fl & 2 ? s.t + 0.2 : 0;
    actor.flyUntil = a.fl & 4 ? s.t + 0.2 : 0;
    actor.frenzyUntil = a.fl & 8 ? s.t + 0.2 : 0;
    actor.snaredUntil = a.fl & 16 ? s.t + 0.2 : 0;
    actor.slowUntil = a.fl & 32 ? s.t + 0.2 : 0;
    // Movement state, so a joiner's renderer plays the same crouch, sprint,
    // jump and vault the host's sim is running.
    actor.crouch = !!(a.fl & 64);
    actor.sprint = !!(a.fl & 128);
    const wasGrounded = actor.grounded;
    actor.grounded = !!(a.fl & 256);
    if (wasGrounded && !actor.grounded && !(a.fl & 1536)) actor.jumpAt = s.t;
    if (!wasGrounded && actor.grounded) actor.landAt = s.t;
    actor.vaulting = !!(a.fl & 512);
    actor.mantleUntil = a.fl & 1536 ? s.t + 0.15 : 0;
    if (a.wp) actor.weapons = a.wp as typeof actor.weapons;
    if (a.sl !== undefined) actor.slot = a.sl;
    if (a.am !== undefined) actor.ammo = a.am;
    if (a.rl !== undefined) actor.reloadAt = a.rl;
    if (a.hs !== undefined) actor.heads = a.hs;
    actor.ads = a.ad === 1;
    actor = undefined as never;
  }

  s.shots = snap.shots.map((x) => ({
    id: x.i,
    owner: x.o ?? "",
    team: x.tm,
    x: x.x,
    z: x.z,
    y: x.y,
    dx: Math.sin(x.r ?? 0),
    dz: Math.cos(x.r ?? 0),
    dy: x.p ?? 0,
    ...(x.w ? { w: x.w as WeaponId } : {}),
    speed: 0,
    damage: 0,
    life: 0.2,
    pierce: false,
  }));
  s.impacts = (snap.im ?? []).map((p) => ({
    id: p.i,
    x: p.x,
    y: p.y,
    z: p.z,
    kind: p.k,
    team: p.tm,
    ...(p.g ? { target: p.g } : {}),
    ...(p.o ? { owner: p.o } : {}),
    ...(p.hd ? { head: true } : {}),
    at: p.at,
  }));
  s.pops = snap.pops.map((p) => ({
    id: p.i,
    text: p.t,
    x: p.x,
    z: p.z,
    y: p.y,
    at: p.at,
    kind: p.k as "damage" | "crit" | "heal",
  }));
}
