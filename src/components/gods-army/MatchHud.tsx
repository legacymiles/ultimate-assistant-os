"use client";

// ---------------------------------------------------------------------------
// The match HUD.
//
// Laid out from Willie's own footage: team pips and the clock across the top,
// kill feed top right, radar top left, health and ammo along the bottom, the
// aim ring and the ability under the right thumb.
//
// Everything that moves every frame is written straight into a DOM node from
// one rAF. React only re-renders for the kill feed and the callouts, which
// change a few times a match.
// ---------------------------------------------------------------------------

import { useEffect, useRef, useState } from "react";
import type { Overlay } from "./Arena";
import type { ControlsApi } from "./useControls";
import type { Actor, MatchState } from "@/lib/gods-army/engine";
import { lockTarget, standings, weaponOf } from "@/lib/gods-army/engine";
import { spreadOf, weaponWith, type WeaponId } from "@/lib/gods-army/weapons";
import { WeaponGlyph } from "./WeaponGlyph";
import { fighter, signatureOf } from "@/lib/gods-army/roster";
import { objectiveLine } from "@/lib/gods-army/objectives";
import { gameMap } from "@/lib/gods-army/maps";
import { gameMode } from "@/lib/gods-army/modes";
import { nameFor, skinFor } from "@/lib/gods-army/vision";
import { promoArt } from "@/lib/gods-army/assets";

export interface MatchHudProps {
  stateRef: React.RefObject<MatchState | null>;
  overlayRef: React.RefObject<Overlay>;
  controls: ControlsApi;
  viewerTeam: number;
  onLeave: () => void;
}

interface SlowHud {
  feed: MatchState["feed"];
  callout: MatchState["callouts"][number] | null;
  announce: string | null;
  score: number[];
  phase: MatchState["phase"];
  deployIn: number;
  alive: boolean[];
  respawnIn: number;
  abilityPct: number;
  /** Squad Battle. rounds 0 = not a round mode. */
  rounds: number;
  round: number;
  roundWins: number[];
  lastRound: MatchState["lastRound"];
  t: number;
  squad: string[];
  squadLost: number;
  /** Primary and sidearm, and which is out. */
  weapons: WeaponId[];
  slot: number;
  /** Objective modes: the zones or flags as they stand. */
  obj: MatchState["obj"];
  /** The latest announcement's side, for an objective event. */
  announceGood: boolean | null;
}

const EMPTY: SlowHud = {
  feed: [],
  callout: null,
  announce: null,
  score: [0, 0],
  phase: "deploy",
  deployIn: 3,
  alive: [],
  respawnIn: 0,
  abilityPct: 1,
  rounds: 0,
  round: 1,
  roundWins: [0, 0],
  lastRound: null,
  t: 0,
  squad: [],
  squadLost: 0,
  weapons: ["rifle", "pistol"],
  slot: 0,
  obj: null,
  announceGood: null,
};

export default function MatchHud({
  stateRef,
  overlayRef,
  controls,
  viewerTeam,
  onLeave,
}: MatchHudProps) {
  const [slow, setSlow] = useState<SlowHud>(EMPTY);
  const [board, setBoard] = useState(false);
  // The key list is for the first few seconds. Left up for the whole match it
  // sits over a quarter of the screen and makes the game look like a demo;
  // it comes back on hover, and on the pause the scoreboard gives.
  const [keysUp, setKeysUp] = useState(true);
  useEffect(() => {
    const t = window.setTimeout(() => setKeysUp(false), 13000);
    return () => window.clearTimeout(t);
  }, []);

  // Escape closes the scoreboard, the way every other overlay on the web does.
  useEffect(() => {
    if (!board) return;
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape") setBoard(false);
    };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [board]);

  const clockRef = useRef<HTMLSpanElement>(null);
  const hpFill = useRef<HTMLDivElement>(null);
  const hpText = useRef<HTMLSpanElement>(null);
  const ammoRef = useRef<HTMLSpanElement>(null);
  const reloadRef = useRef<HTMLDivElement>(null);
  const platesRef = useRef<HTMLDivElement>(null);
  const popsRef = useRef<HTMLDivElement>(null);
  const hurtRef = useRef<HTMLDivElement>(null);
  const knobRef = useRef<HTMLDivElement>(null);
  const stickRef = useRef<HTMLDivElement>(null);
  const radarRef = useRef<HTMLCanvasElement>(null);
  const abilityRing = useRef<HTMLButtonElement>(null);
  const lockRef = useRef<HTMLDivElement>(null);
  const lockDist = useRef<HTMLSpanElement>(null);
  const crossRef = useRef<HTMLDivElement>(null);
  const hitRef = useRef<HTMLDivElement>(null);
  const killRef = useRef<HTMLDivElement>(null);
  const crouchRef = useRef<HTMLButtonElement>(null);
  const magRef = useRef<HTMLSpanElement>(null);
  const gunRef = useRef<HTMLDivElement>(null);
  const scopeRef = useRef<HTMLDivElement>(null);
  const dirRef = useRef<HTMLDivElement>(null);

  const s0 = stateRef.current;
  const map = gameMap(s0?.mapId ?? "megamart");
  const mode = gameMode(s0?.modeId ?? "t3v3");
  const me0 = s0?.actors.find((a) => a.id === s0.youId);
  const myFighter = fighter(me0?.fighterId ?? "werewolf");

  // --- the slow lane --------------------------------------------------------
  useEffect(() => {
    const id = window.setInterval(() => {
      const s = stateRef.current;
      if (!s) return;
      const me = s.actors.find((a) => a.id === s.youId);
      const f = me ? fighter(me.fighterId) : null;
      const cd = me && f ? Math.max(0, me.abilityReadyAt - s.t) : 0;
      const full = f
        ? (me && me.abilityReadyAt > s.t ? me.abilityReadyAt - s.t : 0) /
          Math.max(0.001, abilityWindow(me, s))
        : 0;
      setSlow({
        feed: [...s.feed].reverse(),
        callout: s.callouts.length ? s.callouts[s.callouts.length - 1] : null,
        announce: s.announcements.length ? announceText(s.announcements[s.announcements.length - 1], viewerTeam) : null,
        announceGood: (() => {
          const last = s.announcements[s.announcements.length - 1];
          // Every objective event names the side it is good for: the taker, the
          // capturer, or the side whose flag came home or was dropped by its thief.
          if (!last || last.team === undefined) return null;
          return last.team === viewerTeam;
        })(),
        obj: s.obj ? structuredClone(s.obj) : null,
        score: [...s.score],
        phase: s.phase,
        deployIn: s.deployIn,
        alive: s.actors.map((a) => a.alive),
        respawnIn: me && !me.alive && Number.isFinite(me.respawnAt) ? Math.max(0, me.respawnAt - s.t) : 0,
        abilityPct: cd > 0 ? 1 - full : 1,
        rounds: s.rounds,
        round: s.round,
        roundWins: [...s.roundWins],
        lastRound: s.lastRound,
        t: s.t,
        squad: me ? [...me.squad] : [],
        squadLost: me?.squadLost ?? 0,
        weapons: me ? [...me.weapons] : ["rifle", "pistol"],
        slot: me?.slot ?? 0,
      });
    }, 140);
    return () => window.clearInterval(id);
  }, [stateRef, viewerTeam]);

  // --- the fast lane --------------------------------------------------------
  useEffect(() => {
    let raf = 0;
    const plateNodes = new Map<string, HTMLDivElement>();
    const popNodes = new Map<string, HTMLDivElement>();
    // Restart a CSS animation on a node (hit marker, kill confirm).
    const replay = (el: HTMLElement | null, cls: string) => {
      if (!el) return;
      // One hit-marker animation at a time: a body tick must not fight a headshot.
      if (cls.startsWith("ga-hit-")) el.classList.remove("ga-hit-on", "ga-hit-head", "ga-hit-kill");
      el.classList.remove(cls);
      void el.offsetWidth;
      el.classList.add(cls);
    };
    let lastDamage = -1;
    let lastKills = -1;
    let lastAmmo = -1;
    let bloom = 0;
    let lastT = performance.now();
    let lastImpact = -1;

    const tick = () => {
      raf = requestAnimationFrame(tick);
      const s = stateRef.current;
      const o = overlayRef.current;
      if (!s || !o) return;
      const me = s.actors.find((a) => a.id === s.youId);

      if (clockRef.current) {
        const t = Math.max(0, Math.ceil(s.clock));
        clockRef.current.textContent = `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`;
      }
      if (me && hpFill.current && hpText.current) {
        const pct = Math.max(0, me.hp / me.maxHp);
        hpFill.current.style.transform = `scaleX(${pct})`;
        hpFill.current.style.background =
          pct > 0.55 ? "var(--ga-hp)" : pct > 0.25 ? "var(--ga-hp-mid)" : "var(--ga-hp-low)";
        hpText.current.textContent = `${Math.max(0, Math.round(me.hp))}`;
      }
      const gun = me ? weaponOf(me) : null;
      if (me && gun && ammoRef.current) {
        ammoRef.current.textContent = me.reloadAt > 0 ? "RELOADING" : `${me.ammo}`;
        if (magRef.current) magRef.current.textContent = `/ ${gun.magazine}`;
        if (gunRef.current) {
          gunRef.current.dataset.low = me.reloadAt <= 0 && me.ammo <= Math.ceil(gun.magazine * 0.25) ? "1" : "0";
          gunRef.current.dataset.reload = me.reloadAt > 0 ? "1" : "0";
        }
      }
      if (me && gun && reloadRef.current) {
        const p = me.reloadAt > 0 ? 1 - me.reloadAt / gun.reload : 1;
        reloadRef.current.style.transform = `scaleX(${p})`;
        reloadRef.current.style.opacity = me.reloadAt > 0 ? "1" : "0";
      }
      // Sniper scope: the whole screen becomes the lens once you are down the sights.
      if (scopeRef.current) {
        const on = !!gun && gun.id === "sniper" && (controls.aimBlend.current ?? 0) > 0.85 && !!me?.alive;
        scopeRef.current.dataset.on = on ? "1" : "0";
      }
      // Where the last hit came from, as a red wedge around the crosshair.
      if (dirRef.current && me) {
        const from = me.lastHitBy ? s.actors.find((a) => a.id === me.lastHitBy) : undefined;
        const age = s.t - me.lastHitAt;
        if (from && age < 1.3 && me.alive) {
          const bearing = Math.atan2(from.pos.x - me.pos.x, from.pos.z - me.pos.z);
          // Screen-right is a smaller yaw in this scene, so clockwise is minus.
          const rel = -(bearing - (controls.camYaw.current ?? me.yaw));
          dirRef.current.style.transform = `rotate(${rel}rad)`;
          dirRef.current.style.opacity = String(Math.max(0, 1 - age / 1.3));
        } else dirRef.current.style.opacity = "0";
      }
      // Crosshair: opens up when you move, sprint or fire, tightens when you
      // aim down the shoulder; a hit marker on every hit, a kill confirm on a kill.
      {
        const nowMs = performance.now();
        const dtc = Math.min(0.05, (nowMs - lastT) / 1000);
        lastT = nowMs;
        if (me) {
          if (lastAmmo >= 0 && me.ammo < lastAmmo) bloom = Math.min(1, bloom + 0.35);
          lastAmmo = me.ammo;
          bloom = Math.max(0, bloom - dtc * 3.2);
          const aim = controls.aimBlend.current ?? 0;
          const f = fighter(me.fighterId);
          const w = gun ?? weaponWith("rifle");
          // The crosshair is the real cone the next shot leaves in, drawn to scale:
          // cone ÷ half the field of view × half the screen height.
          const cone = spreadOf(w, {
            aim,
            moving: Math.min(1, Math.hypot(me.vel.x, me.vel.z) / Math.max(1, f.speed)),
            air: !me.grounded,
            bloom: me.bloom,
            crouch: me.crouch,
          });
          const halfFov = (0.95 * (1 - (1 - w.zoom) * aim)) / 2;
          const spread = Math.max(4, (cone / halfFov) * (window.innerHeight / 2) * 0.62 + bloom * 4);
          if (crossRef.current) {
            crossRef.current.style.setProperty("--spread", `${spread.toFixed(1)}px`);
            crossRef.current.dataset.aim = aim > 0.5 ? "1" : "0";
            crossRef.current.dataset.sprint = me.sprint ? "1" : "0";
          }
          // Hit markers from your own rounds landing: red on a headshot.
          let head = false;
          let hit = false;
          for (const im of s.impacts) {
            if (im.id <= lastImpact) continue;
            if (im.owner === me.id && im.kind === "body") {
              hit = true;
              if (im.head) head = true;
            }
          }
          for (const im of s.impacts) lastImpact = Math.max(lastImpact, im.id);
          if (head) replay(hitRef.current, "ga-hit-head");
          else if (hit || (lastDamage >= 0 && me.damage > lastDamage)) replay(hitRef.current, "ga-hit-on");
          lastDamage = me.damage;
          if (lastKills >= 0 && me.kills > lastKills) {
            const row = [...s.feed].reverse().find((f) => f.killer === me.name);
            if (killRef.current) {
              const nameEl = killRef.current.querySelector("b");
              if (nameEl) nameEl.textContent = row ? row.victim : "";
            }
            replay(killRef.current, "ga-kill-on");
            replay(hitRef.current, "ga-hit-kill");
          }
          lastKills = me.kills;
          if (crouchRef.current) crouchRef.current.dataset.on = me.crouch ? "1" : "0";
        }
      }

      if (hurtRef.current) hurtRef.current.style.opacity = String(Math.min(0.55, o.hurt * 0.55));
      if (abilityRing.current && me) {
        const f = fighter(me.fighterId);
        const left = Math.max(0, me.abilityReadyAt - s.t);
        const span = abilityWindow(me, s) || 1;
        abilityRing.current.style.setProperty("--pct", String(1 - left / span));
        abilityRing.current.dataset.ready = left <= 0 ? "1" : "0";
        void f;
      }

      // Left stick.
      if (stickRef.current && knobRef.current) {
        const st = controls.stick.current;
        stickRef.current.style.opacity = st.active ? "1" : "0";
        if (st.active) {
          stickRef.current.style.transform = `translate(${st.ox}px, ${st.oy}px)`;
          knobRef.current.style.transform = `translate(${st.kx}px, ${st.ky}px)`;
        }
      }

      // Nameplates.
      if (platesRef.current) {
        const seen = new Set<string>();
        for (const p of o.plates) {
          seen.add(p.id);
          let node = plateNodes.get(p.id);
          if (!node) {
            const a = s.actors.find((x) => x.id === p.id);
            if (!a) continue;
            node = document.createElement("div");
            node.className = "ga-plate";
            const skin = skinFor(viewerTeam, a.team, mode.freeForAll, s.youSide);
            node.dataset.skin = skin;
            node.dataset.f = a.fighterId;
            // The fighter's own colour, the same one on its armour: you learn
            // "green is the mantis" once and then read the plate without reading it.
            node.style.setProperty("--ga-sig", signatureOf(a.fighterId));
            node.innerHTML =
              `<span class="ga-plate-name"></span>` +
              `<span class="ga-plate-sub">${escapeHtml(nameFor(a.fighterId, skin))}</span>` +
              `<span class="ga-plate-bar"><i></i></span>`;
            platesRef.current.appendChild(node);
            plateNodes.set(p.id, node);
          }
          const a = s.actors.find((x) => x.id === p.id);
          if (!a) continue;
          if (p.off) {
            node.style.display = "none";
            continue;
          }
          node.style.display = "";
          // Plates shrink with distance and drop the fighter's name once they
          // are far enough to be clutter: six full-size name blocks stacked
          // across the middle of the screen is what you read instead of the map.
          const shrink = 1 - Math.min(0.8, p.depth) * 0.5;
          node.style.transform = `translate(${p.x}px, ${p.y}px) translate(-50%, -100%) scale(${shrink.toFixed(3)})`;
          node.style.opacity = String(Math.max(0.35, 1 - p.depth * 0.6));
          // The sub-line is not decoration any more: it carries the fighter and
          // its colour, which is how you tell a tiger from a tarantula at range.
          // Hide it only when the plate is genuinely small.
          const far = p.depth > 0.45 ? "1" : undefined;
          if (node.dataset.far !== far) {
            if (far) node.dataset.far = far;
            else delete node.dataset.far;
          }
          const nameEl = node.firstElementChild as HTMLElement;
          if (nameEl.textContent !== a.name) nameEl.textContent = a.name;
          if (node.dataset.f !== a.fighterId) {
            // A squad deployed its next fighter under the same player.
            node.dataset.f = a.fighterId;
            const sub = nameEl.nextElementSibling as HTMLElement | null;
            if (sub) sub.textContent = nameFor(a.fighterId, node.dataset.skin as "holy" | "fallen");
          }
          const bar = node.lastElementChild?.firstElementChild as HTMLElement | null;
          if (bar) bar.style.transform = `scaleX(${Math.max(0, a.hp / a.maxHp)})`;
        }
        for (const [id, node] of plateNodes) {
          if (!seen.has(id)) {
            node.remove();
            plateNodes.delete(id);
          }
        }
      }

      // Damage numbers.
      if (popsRef.current) {
        const seen = new Set<string>();
        for (const p of o.pops) {
          seen.add(p.id);
          let node = popNodes.get(p.id);
          if (!node) {
            node = document.createElement("div");
            node.className = "ga-pop";
            node.dataset.kind = p.kind;
            node.textContent = p.text;
            popsRef.current.appendChild(node);
            popNodes.set(p.id, node);
          }
          if (p.off) {
            node.style.display = "none";
            continue;
          }
          node.style.display = "";
          node.style.transform = `translate(${p.x}px, ${p.y}px) translate(-50%, -50%) scale(${1 + p.age * 0.25})`;
          node.style.opacity = String(Math.max(0, 1 - p.age));
        }
        for (const [id, node] of popNodes) {
          if (!seen.has(id)) {
            node.remove();
            popNodes.delete(id);
          }
        }
      }

      // Soft lock-on: brackets on the enemy nearest the aim line, its distance, IN RANGE.
      if (lockRef.current) {
        const lock = me && s.phase === "live" ? lockTarget(s, me) : null;
        const plate = lock ? o.plates.find((p) => p.id === lock.target.id && !p.off) : undefined;
        if (lock && plate) {
          const size = Math.round(150 * (1 - Math.min(0.85, plate.depth) * 0.75));
          lockRef.current.dataset.on = "1";
          lockRef.current.dataset.range = lock.inRange ? "1" : "0";
          lockRef.current.style.setProperty("--lock", `${size}px`);
          lockRef.current.style.transform = `translate(${plate.x}px, ${plate.y + size * 0.62}px) translate(-50%, -50%)`;
          if (lockDist.current) lockDist.current.textContent = `${Math.round(lock.dist)} m${lock.inRange ? " · IN RANGE" : ""}`;
        } else {
          delete lockRef.current.dataset.on;
        }
      }

      drawRadar(radarRef.current, s, viewerTeam, mode.freeForAll, controls.camYaw.current ?? 0);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      plateNodes.forEach((n) => n.remove());
      popNodes.forEach((n) => n.remove());
    };
  }, [stateRef, overlayRef, controls, viewerTeam, mode.freeForAll]);

  const teamCount = slow.score.length;
  const myScore = slow.score[viewerTeam] ?? 0;
  const theirScore = mode.freeForAll
    ? Math.max(...slow.score.filter((_, i) => i !== viewerTeam), 0)
    : (slow.score[1 - viewerTeam] ?? 0);

  return (
    <div className="ga-hud">
      <div className="ga-hurt" ref={hurtRef} aria-hidden />
      <div className="ga-scope" ref={scopeRef} data-on="0" aria-hidden>
        <i className="ga-scope-h" />
        <i className="ga-scope-v" />
      </div>
      <div className="ga-dmgdir-wrap" aria-hidden>
        <div className="ga-dmgdir" ref={dirRef} />
      </div>
      <div className="ga-plates" ref={platesRef} aria-hidden />
      <div className="ga-pops" ref={popsRef} aria-hidden />
      <div className="ga-lock" ref={lockRef} aria-hidden>
        <i />
        <i />
        <i />
        <i />
        <span ref={lockDist} />
      </div>

      {/* --- top bar --- */}
      <div className="ga-top">
        <div className="ga-top-left">
          <button type="button" className="ga-leave" onClick={onLeave}>
            Leave
          </button>
          <canvas className="ga-radar" ref={radarRef} width={150} height={150} aria-label="Radar" />
        </div>

        <div className="ga-top-mid">
          <div className="ga-pips">
            <div className="ga-pip-row" data-side="ours">
              {pipsFor(stateRef.current, viewerTeam, slow.alive, true).map((ok, i) => (
                <span key={i} className="ga-pip" data-alive={ok ? "1" : "0"} data-side="ours" />
              ))}
            </div>
            <span className="ga-map-name">{map.name}</span>
            <div className="ga-pip-row" data-side="theirs">
              {pipsFor(stateRef.current, viewerTeam, slow.alive, false).map((ok, i) => (
                <span key={i} className="ga-pip" data-alive={ok ? "1" : "0"} data-side="theirs" />
              ))}
            </div>
          </div>
          <div className="ga-scoreline">
            <strong data-side="ours">{myScore}</strong>
            <span className="ga-clock">
              <svg viewBox="0 0 16 16" width="13" height="13" aria-hidden>
                <circle cx="8" cy="8" r="6.4" fill="none" stroke="currentColor" strokeWidth="1.3" />
                <path d="M8 4.4V8l2.6 1.6" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
              </svg>
              <span ref={clockRef}>0:00</span>
            </span>
            <strong data-side="theirs">{theirScore}</strong>
          </div>
          {slow.obj && slow.obj.kind === "dom" && (
            <div className="ga-obj-strip" aria-label="Zones">
              {slow.obj.zones.map((z) => {
                const who = z.owner === null ? "none" : z.owner === viewerTeam ? "ours" : "theirs";
                const taking = z.progress === 0 ? "none" : (z.progress > 0 ? 0 : 1) === viewerTeam ? "ours" : "theirs";
                return (
                  <span key={z.id} className="ga-obj-zone" data-owner={who} data-taking={taking} data-contested={z.contested ? "1" : "0"} style={{ "--k": Math.abs(z.progress) } as React.CSSProperties}>
                    <b>{z.id}</b>
                  </span>
                );
              })}
            </div>
          )}
          {slow.obj && slow.obj.kind === "ctf" && (
            <div className="ga-obj-strip" aria-label="Flags">
              {[viewerTeam, 1 - viewerTeam].map((team) => {
                const f = slow.obj!.flags.find((x) => x.team === team);
                if (!f) return null;
                const state = f.carrier ? "taken" : f.droppedAt !== null ? "dropped" : "home";
                return (
                  <span key={team} className="ga-obj-flag" data-side={team === viewerTeam ? "ours" : "theirs"} data-state={state}>
                    <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden>
                      <path d="M3 15V1.5M3 2h9l-2 3 2 3H3" fill="currentColor" stroke="currentColor" strokeWidth="1.2" strokeLinejoin="round" />
                    </svg>
                    {team === viewerTeam ? "Ours" : "Theirs"}: {state === "home" ? "home" : state === "taken" ? "taken" : "dropped"}
                  </span>
                );
              })}
            </div>
          )}
          {slow.rounds > 0 && (
            <div className="ga-rounds" aria-label={`Round ${slow.round} of ${slow.rounds}`}>
              <span className="ga-round-pips" data-side="ours">
                {Array.from({ length: Math.floor(slow.rounds / 2) + 1 }, (_, i) => (
                  <i key={i} data-won={i < (slow.roundWins[viewerTeam] ?? 0) ? "1" : "0"} />
                ))}
              </span>
              <b>Round {slow.round}</b>
              <span className="ga-round-pips" data-side="theirs">
                {Array.from({ length: Math.floor(slow.rounds / 2) + 1 }, (_, i) => (
                  <i key={i} data-won={i < (slow.roundWins[1 - viewerTeam] ?? 0) ? "1" : "0"} />
                ))}
              </span>
            </div>
          )}
        </div>

        <div className="ga-feed" aria-live="polite">
          {slow.feed.slice(0, 5).map((f) => (
            <div key={f.id} className="ga-feed-row">
              {/* The killer's own face, as it looked on the pick screen, and
                  their colour down the edge: who killed whom, read at a
                  glance mid-fight instead of two names you have to parse. */}
              <img
                className="ga-feed-face"
                src={promoArt(f.killerFighter, skinFor(viewerTeam, f.killerTeam, mode.freeForAll, stateRef.current?.youSide), "thumb")}
                alt=""
                width={34}
                height={34}
                loading="lazy"
                onError={(e) => { e.currentTarget.style.display = "none"; }}
                style={{ ["--ga-sig" as string]: signatureOf(f.killerFighter) }}
              />
              <span className="ga-feed-name" data-mine={f.killerTeam === viewerTeam ? "1" : "0"}>
                {f.killer}
              </span>
              <span className="ga-feed-phrase">{f.phrase}</span>
              <span className="ga-feed-name" data-mine={f.victimTeam === viewerTeam ? "1" : "0"}>
                {f.victim}
              </span>
              <img
                className="ga-feed-face ga-feed-face-out"
                src={promoArt(f.victimFighter, skinFor(viewerTeam, f.victimTeam, mode.freeForAll, stateRef.current?.youSide), "thumb")}
                alt=""
                width={34}
                height={34}
                loading="lazy"
                onError={(e) => { e.currentTarget.style.display = "none"; }}
                style={{ ["--ga-sig" as string]: signatureOf(f.victimFighter) }}
              />
            </div>
          ))}
        </div>
      </div>

      {/* --- centre --- */}
      <div className="ga-centre">
        {slow.phase === "deploy" && (
          <div className="ga-deploy-ring">
            <span>Deploying</span>
            <small>{Math.max(1, Math.ceil(slow.deployIn))}</small>
          </div>
        )}
        {slow.phase === "live" && slow.respawnIn > 0 && (
          <div className="ga-deploy-ring" data-dead="1">
            <span>Down</span>
            <small>{Math.ceil(slow.respawnIn)}</small>
          </div>
        )}
        {slow.phase === "live" && slow.respawnIn === 0 && (
          <div className="ga-cross" ref={crossRef} aria-hidden>
            <i data-d="t" />
            <i data-d="r" />
            <i data-d="b" />
            <i data-d="l" />
            <div className="ga-hitmark" ref={hitRef} />
          </div>
        )}
        <div className="ga-kill" ref={killRef} aria-live="polite">
          <span>Eliminated</span>
          <b />
        </div>
        {slow.lastRound && (slow.phase !== "live" || slow.t - slow.lastRound.at < 3) && (
          <div key={`round-${slow.lastRound.n}`} className="ga-round-banner" data-result={slow.lastRound.winner === "tie" ? "tie" : slow.lastRound.winner === viewerTeam ? "won" : "lost"}>
            <b>{slow.lastRound.winner === "tie" ? "ROUND DRAWN" : slow.lastRound.winner === viewerTeam ? "ROUND WON" : "ROUND LOST"}</b>
            <i>
              {slow.roundWins[viewerTeam] ?? 0} – {slow.roundWins[1 - viewerTeam] ?? 0}
            </i>
          </div>
        )}
        {slow.callout && (
          <div key={slow.callout.id} className="ga-callout">
            <b>{slow.callout.text}</b>
            <i>{slow.callout.sub}</i>
          </div>
        )}
      </div>

      {slow.announce && (
        <div className="ga-intercom" key={slow.announce} data-good={slow.announceGood === null ? undefined : slow.announceGood ? "1" : "0"}>
          <span className="ga-intercom-dot" />
          {slow.announce}
        </div>
      )}

      {/* --- bottom --- */}
      <div className="ga-bottom">
        {slow.squad.length > 1 && (
          <ol className="ga-squad" aria-label="Your squad">
            {slow.squad.map((id, i) => (
              <li key={`${id}-${i}`} data-state={i < slow.squadLost ? "down" : i === slow.squadLost ? "up" : "wait"}>
                {nameFor(id, "holy")}
              </li>
            ))}
          </ol>
        )}
        <div className="ga-health">
          <div className="ga-health-head">
            <span className="ga-health-name">{myFighter.name}</span>
            <span className="ga-health-hp" ref={hpText}>
              0
            </span>
          </div>
          <div className="ga-health-bar">
            <div className="ga-health-fill" ref={hpFill} />
          </div>
          <div className="ga-reload">
            <div className="ga-reload-fill" ref={reloadRef} />
          </div>
        </div>

        {/* The gun: what is out, rounds left, and the other one a key away. */}
        <div className="ga-gun" ref={gunRef} data-component="weapon-panel">
          <div className="ga-gun-now">
            <WeaponGlyph id={slow.weapons[slow.slot] ?? "rifle"} className="ga-gun-art" />
            <div className="ga-gun-text">
              <b>{weaponWith(slow.weapons[slow.slot] ?? "rifle").name}</b>
              <small>{weaponWith(slow.weapons[slow.slot] ?? "rifle").kind}</small>
            </div>
            <div className="ga-gun-ammo">
              <span className="ga-gun-count" ref={ammoRef}>0</span>
              <span className="ga-gun-mag" ref={magRef}>/ 0</span>
            </div>
          </div>
          <div className="ga-gun-slots" role="group" aria-label="Weapons">
            {slow.weapons.map((id, i) => (
              <button
                key={`${id}-${i}`}
                type="button"
                className="ga-gun-slot"
                data-on={slow.slot === i ? "1" : "0"}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  controls.swap(i);
                }}
                aria-label={`Switch to ${weaponWith(id).name}`}
              >
                <kbd>{i + 1}</kbd>
                <WeaponGlyph id={id} className="ga-gun-slot-art" />
                <span>{weaponWith(id).name}</span>
              </button>
            ))}
          </div>
        </div>

        <button type="button" className="ga-board-btn" onClick={() => setBoard((b) => !b)}>
          Scores
        </button>
      </div>

      {/* --- right hand --- */}
      <div className="ga-right">
        <button
          type="button"
          className="ga-boost"
          onPointerDown={(e) => {
            e.stopPropagation();
            controls.press.jump();
          }}
          aria-label="Jump"
        >
          <svg viewBox="0 0 24 24" aria-hidden width="26" height="26">
            <path d="M5 14l7-7 7 7M5 20l7-7 7 7" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <span>Jump</span>
        </button>
        {controls.touch && (
          <div className="ga-touch-extra">
            <button
              type="button"
              className="ga-mini"
              ref={crouchRef}
              onPointerDown={(e) => {
                e.stopPropagation();
                controls.press.crouch();
              }}
              aria-label="Crouch"
            >
              Crouch
            </button>
            <button
              type="button"
              className="ga-mini"
              onPointerDown={(e) => {
                e.stopPropagation();
                controls.press.reload();
              }}
              aria-label="Reload"
            >
              Reload
            </button>
            <button
              type="button"
              className="ga-mini ga-mini-aim"
              onPointerDown={(e) => {
                e.stopPropagation();
                controls.press.aimDown();
              }}
              onPointerUp={(e) => {
                e.stopPropagation();
                controls.press.aimUp();
              }}
              onPointerLeave={() => controls.press.aimUp()}
              aria-label="Aim down the sights (hold)"
            >
              Aim
            </button>
          </div>
        )}
        <div className="ga-ability-wrap">
          <button
            type="button"
            className="ga-ability"
            ref={abilityRing}
            onPointerDown={(e) => {
              e.stopPropagation();
              controls.press.ability();
            }}
            aria-label={`Ability: ${abilityName(myFighter.ability)}`}
          >
            <span className="ga-ability-key" aria-hidden>E</span>
          </button>
          {/* The name sits under the ring, so a long one never spills out of it. */}
          <span className="ga-ability-name">{abilityName(myFighter.ability)}</span>
        </div>
        <button
          type="button"
          className="ga-fire"
          onPointerDown={(e) => {
            e.stopPropagation();
            controls.press.fireDown();
          }}
          onPointerUp={(e) => {
            e.stopPropagation();
            controls.press.fireUp();
          }}
          onPointerLeave={() => controls.press.fireUp()}
          aria-label="Fire"
        >
          <span className="ga-fire-ring" />
          <span className="ga-ammo">Fire</span>
        </button>
        <label className="ga-autofire">
          <input
            type="checkbox"
            checked={controls.autoFire}
            onChange={(e) => controls.setAutoFire(e.target.checked)}
          />
          <span>Auto fire</span>
        </label>
      </div>

      {/* --- left stick --- */}
      <div className="ga-stick" ref={stickRef} aria-hidden>
        <div className="ga-stick-knob" ref={knobRef} />
      </div>
      {!controls.touch && (
        <div className="ga-keys" data-faded={keysUp || board ? undefined : "1"} aria-label="Controls">
          <span><kbd>WASD</kbd> move</span>
          <span><kbd>Mouse</kbd> turn &amp; look</span>
          <span><kbd>←</kbd><kbd>→</kbd> turn</span>
          <span><kbd>Click</kbd> fire</span>
          <span><kbd>Right-click</kbd> aim</span>
          <span><kbd>1</kbd><kbd>2</kbd> / wheel switch gun</span>
          <span><kbd>Shift</kbd> sprint</span>
          <span><kbd>C</kbd> crouch</span>
          <span><kbd>Space</kbd> jump · vault</span>
          <span><kbd>R</kbd> reload</span>
          <span><kbd>V</kbd> comms</span>
          <span><kbd>Enter</kbd> team chat · <kbd>Shift</kbd>+<kbd>Enter</kbd> everyone</span>
          <span><kbd>E</kbd> {abilityName(myFighter.ability)}</span>
        </div>
      )}

      {/* The mouse has to be captured to turn like a real shooter. Until it
          is, say so in big letters instead of leaving a game that will not turn. */}
      {!controls.touch && !controls.locked && !controls.dragLook && slow.phase !== "over" && (
        <button type="button" className="ga-veil" data-standout onClick={() => controls.capture()}>
          <span className="ga-veil-title">Click to fight</span>
          <span className="ga-veil-sub">Your mouse turns and aims · Esc gives it back</span>
        </button>
      )}

      {board && (
        <div className="ga-board" role="dialog" aria-modal="true" aria-label="Scoreboard">
          {/* A real button, not a div with a click handler: the backdrop has to
              be reachable by keyboard like everything else. */}
          <button
            type="button"
            className="ga-board-backdrop"
            aria-label="Close the scoreboard"
            onClick={() => setBoard(false)}
          />
          <table>
            <thead>
              <tr>
                <th>Fighter</th>
                <th>Beast</th>
                <th>K</th>
                <th>D</th>
                <th>Damage</th>
              </tr>
            </thead>
            <tbody>
              {(stateRef.current ? standings(stateRef.current) : []).map((a) => {
                const skin = skinFor(viewerTeam, a.team, mode.freeForAll, stateRef.current?.youSide);
                return (
                  <tr key={a.id} data-side={skin} data-you={a.you ? "1" : "0"}>
                    <td>{a.name}</td>
                    <td>{nameFor(a.fighterId, skin)}</td>
                    <td>{a.kills}</td>
                    <td>{a.deaths}</td>
                    <td>{Math.round(a.damage).toLocaleString()}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p>{teamCount > 2 ? "Free for all — everyone is the other team." : "Tap anywhere, or press Escape, to close."}</p>
        </div>
      )}
    </div>
  );
}

function abilityWindow(me: Actor | undefined, s: MatchState): number {
  if (!me) return 1;
  void s;
  const table: Record<string, number> = {
    timeslow: 26,
    charge: 14,
    leap: 11,
    cloak: 22,
    bulwark: 20,
    frenzy: 18,
    flight: 16,
    howl: 19,
    snare: 15,
    dive: 17,
    quake: 16,
    judgment: 21,
  };
  return table[fighter(me.fighterId).ability] ?? 16;
}

function abilityName(id: string): string {
  const names: Record<string, string> = {
    timeslow: "Concentration",
    charge: "Freight Train",
    leap: "Hop Of Faith",
    cloak: "Scott Free",
    bulwark: "Chill Pill",
    frenzy: "Percolator",
    flight: "Ascend",
    howl: "Terrifying",
    snare: "Waist Of Time",
    dive: "Deep Water",
    quake: "Holy Macro",
    judgment: "Judgment",
  };
  return names[id] ?? "Ability";
}

function pipsFor(
  s: MatchState | null,
  viewerTeam: number,
  alive: boolean[],
  ours: boolean,
): boolean[] {
  if (!s) return [true, true, true];
  const out: boolean[] = [];
  s.actors.forEach((a, i) => {
    const mine = a.team === viewerTeam;
    if (mine === ours) out.push(alive[i] ?? a.alive);
  });
  return out;
}

function escapeHtml(v: string): string {
  return v.replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c,
  );
}

function announceText(a: MatchState["announcements"][number], viewerTeam: number): string {
  return a.team === undefined ? a.text : objectiveLine(a.text, a.team, viewerTeam);
}

function drawRadar(
  canvas: HTMLCanvasElement | null,
  s: MatchState,
  viewerTeam: number,
  freeForAll: boolean,
  camYaw: number,
): void {
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const map = gameMap(s.mapId);
  const w = canvas.width;
  const h = canvas.height;
  const me = s.actors.find((a) => a.id === s.youId);
  ctx.clearRect(0, 0, w, h);

  // North-up, whole map in frame — the same read as the footage.
  const scale = w / (map.size + 6);
  const px = (x: number) => w / 2 + x * scale;
  const py = (z: number) => h / 2 + z * scale;

  ctx.fillStyle = "rgba(8,12,20,0.55)";
  ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = "rgba(190,215,255,0.17)";
  for (const b of map.blocks) {
    ctx.fillRect(px(b.x - b.w / 2), py(b.z - b.d / 2), b.w * scale, b.d * scale);
  }

  // Zones and flags, under the dots.
  if (s.obj) {
    for (const z of s.obj.zones) {
      ctx.strokeStyle = z.owner === null ? "rgba(230,240,255,0.8)" : z.owner === viewerTeam ? "#ffd25e" : "#ff5468";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(px(z.x), py(z.z), Math.max(5, z.r * scale), 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = ctx.strokeStyle;
      ctx.font = "bold 9px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(z.id, px(z.x), py(z.z));
    }
    for (const f of s.obj.flags) {
      ctx.fillStyle = f.team === viewerTeam ? "#ffd25e" : "#ff5468";
      ctx.fillRect(px(f.x) - 1, py(f.z) - 7, 2, 8);
      ctx.beginPath();
      ctx.moveTo(px(f.x) + 1, py(f.z) - 7);
      ctx.lineTo(px(f.x) + 7, py(f.z) - 4.5);
      ctx.lineTo(px(f.x) + 1, py(f.z) - 2);
      ctx.fill();
    }
  }

  for (const a of s.actors) {
    if (!a.alive || a.you) continue;
    if (s.t < a.cloakUntil && a.team !== viewerTeam) continue;
    const ally = !freeForAll && a.team === viewerTeam;
    if (!ally) {
      // Enemies show only while somebody on your side is near enough to see them.
      const spotted = s.actors.some(
        (o) => o.alive && (o.you || o.team === viewerTeam) && dist(o.pos, a.pos) < 26,
      );
      if (!spotted) continue;
    }
    ctx.fillStyle = ally ? "#7fe0ff" : "#ff5468";
    ctx.beginPath();
    ctx.arc(px(a.pos.x), py(a.pos.z), 3.2, 0, Math.PI * 2);
    ctx.fill();
  }

  if (me && me.alive) {
    ctx.save();
    ctx.translate(px(me.pos.x), py(me.pos.z));
    ctx.rotate(-camYaw);
    ctx.fillStyle = "#ffd25e";
    ctx.beginPath();
    ctx.moveTo(0, -7);
    ctx.lineTo(5, 5.5);
    ctx.lineTo(0, 2.8);
    ctx.lineTo(-5, 5.5);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
}

function dist(a: { x: number; z: number }, b: { x: number; z: number }): number {
  return Math.hypot(a.x - b.x, a.z - b.z);
}
