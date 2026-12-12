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
import { standings } from "@/lib/gods-army/engine";
import { fighter } from "@/lib/gods-army/roster";
import { gameMap } from "@/lib/gods-army/maps";
import { gameMode } from "@/lib/gods-army/modes";
import { nameFor, skinFor } from "@/lib/gods-army/vision";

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
        announce: s.announcements.length ? s.announcements[s.announcements.length - 1].text : null,
        score: [...s.score],
        phase: s.phase,
        deployIn: s.deployIn,
        alive: s.actors.map((a) => a.alive),
        respawnIn: me && !me.alive ? Math.max(0, me.respawnAt - s.t) : 0,
        abilityPct: cd > 0 ? 1 - full : 1,
      });
    }, 140);
    return () => window.clearInterval(id);
  }, [stateRef]);

  // --- the fast lane --------------------------------------------------------
  useEffect(() => {
    let raf = 0;
    const plateNodes = new Map<string, HTMLDivElement>();
    const popNodes = new Map<string, HTMLDivElement>();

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
      if (me && ammoRef.current) {
        ammoRef.current.textContent = me.reloadAt > 0 ? "RELOADING" : `${me.ammo}`;
      }
      if (me && reloadRef.current) {
        const f = fighter(me.fighterId);
        const p = me.reloadAt > 0 ? 1 - me.reloadAt / f.reload : 1;
        reloadRef.current.style.transform = `scaleX(${p})`;
        reloadRef.current.style.opacity = me.reloadAt > 0 ? "1" : "0";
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
            const skin = skinFor(viewerTeam, a.team, mode.freeForAll);
            node.dataset.skin = skin;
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
          node.style.transform = `translate(${p.x}px, ${p.y}px) translate(-50%, -100%)`;
          node.style.opacity = String(Math.max(0.35, 1 - p.depth * 0.6));
          const nameEl = node.firstElementChild as HTMLElement;
          if (nameEl.textContent !== a.name) nameEl.textContent = a.name;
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
      <div className="ga-plates" ref={platesRef} aria-hidden />
      <div className="ga-pops" ref={popsRef} aria-hidden />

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
        </div>

        <div className="ga-feed" aria-live="polite">
          {slow.feed.slice(0, 5).map((f) => (
            <div key={f.id} className="ga-feed-row">
              <span className="ga-feed-name" data-mine={f.killerTeam === viewerTeam ? "1" : "0"}>
                {f.killer}
              </span>
              <span className="ga-feed-phrase">{f.phrase}</span>
              <span className="ga-feed-name" data-mine={f.victimTeam === viewerTeam ? "1" : "0"}>
                {f.victim}
              </span>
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
        {slow.phase === "live" && slow.respawnIn === 0 && <div className="ga-cross" aria-hidden />}
        {slow.callout && (
          <div key={slow.callout.id} className="ga-callout">
            <b>{slow.callout.text}</b>
            <i>{slow.callout.sub}</i>
          </div>
        )}
      </div>

      {slow.announce && (
        <div className="ga-intercom" key={slow.announce}>
          <span className="ga-intercom-dot" />
          {slow.announce}
        </div>
      )}

      {/* --- bottom --- */}
      <div className="ga-bottom">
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

        <button type="button" className="ga-board-btn" onClick={() => setBoard((b) => !b)}>
          Scores
        </button>
      </div>

      {/* --- right hand --- */}
      <div className="ga-right">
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
            <span className="ga-ability-name">{abilityName(myFighter.ability)}</span>
          </button>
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
          <span className="ga-ammo" ref={ammoRef}>
            0
          </span>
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
        <div className="ga-keys">
          <kbd>W</kbd>
          <kbd>A</kbd>
          <kbd>S</kbd>
          <kbd>D</kbd>
          <span>move</span>
          <kbd>drag</kbd>
          <span>look</span>
          <kbd>click</kbd>
          <span>fire</span>
          <kbd>space</kbd>
          <span>{abilityName(myFighter.ability)}</span>
        </div>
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
                const skin = skinFor(viewerTeam, a.team, mode.freeForAll);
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
