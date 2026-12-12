"use client";

// ---------------------------------------------------------------------------
// Deploy — pick a beast and a spawn point.
//
// The flow from the reference footage: the round and map across the top, the
// roster as cards along the bottom with a cross over anything locked, a
// top-down plan of the map on the right with the four pads you can come in on,
// and the picked fighter turning on its stand with its numbers beside it.
// ---------------------------------------------------------------------------

import { useMemo, useState } from "react";
import { BorderBeam } from "@/components/ui/border-beam";
import FighterStage from "./FighterStage";
import FighterCrest from "./FighterCrest";
import { ROSTER, fighter } from "@/lib/gods-army/roster";
import { gameMap } from "@/lib/gods-army/maps";
import { gameMode, type ModeId } from "@/lib/gods-army/modes";
import { applyWeapon, SHOP_BY_ID } from "@/lib/gods-army/economy";
import { activeLoadout, hasFighter, type Profile } from "@/lib/gods-army/profile";

export interface DeployScreenProps {
  profile: Profile;
  modeId: ModeId;
  mapId: string;
  round: number;
  onDeploy: (fighterId: string, spawn: number) => void;
  onBack: () => void;
}

export default function DeployScreen({
  profile,
  modeId,
  mapId,
  round,
  onDeploy,
  onBack,
}: DeployScreenProps) {
  const map = gameMap(mapId);
  const mode = gameMode(modeId);
  const loadout = activeLoadout(profile);
  const [picked, setPicked] = useState(
    hasFighter(profile, loadout.fighterId) ? loadout.fighterId : profile.unlockedFighters[0],
  );
  const [spawn, setSpawn] = useState(0);

  const base = fighter(picked);
  const weapon = loadout.weaponId ? SHOP_BY_ID[loadout.weaponId] : null;
  const f = useMemo(() => applyWeapon(base, weapon), [base, weapon]);
  const locked = !hasFighter(profile, picked);

  const pads = map.spawns[0];

  return (
    <section className="ga-deploy" data-standout>
      <header className="ga-deploy-head">
        <button type="button" className="ga-ghost-btn" onClick={onBack}>
          ← Back
        </button>
        <div className="ga-deploy-title">
          <span className="ga-eyebrow">Round {round}</span>
          <h1>{map.name}</h1>
          <p>{map.gimmickLine}</p>
        </div>
        <div className="ga-deploy-mode">
          <span className="ga-eyebrow">Mode</span>
          <strong>{mode.name}</strong>
          <small>{mode.tagline}</small>
        </div>
      </header>

      <div className="ga-deploy-body">
        <div className="ga-deploy-stage">
          <FighterStage fighterId={picked} skin="holy" />
          <div className="ga-deploy-stats">
            <h2>{f.name}</h2>
            <span className="ga-callsign">{f.alias}</span>
            <p>{f.blurb}</p>
            <dl>
              <Stat label="Health" value={f.hp} max={1900} />
              <Stat label="Damage" value={f.damage} max={100} />
              <Stat label="Speed" value={f.speed} max={9} />
              <Stat label="Fire rate" value={f.fireRate} max={7} />
              <Stat label="Range" value={f.range} max={40} />
            </dl>
            <div className="ga-ability-card">
              <span className="ga-eyebrow">Ability</span>
              <strong>{abilityLabel(f.ability)}</strong>
              <p>{abilityBlurb(f.ability)}</p>
            </div>
            {weapon && (
              <p className="ga-equipped">
                Weapon equipped: <strong>{weapon.name}</strong> — {weapon.blurb}
              </p>
            )}
          </div>
        </div>

        <div className="ga-deploy-spawns">
          <span className="ga-eyebrow">Select a spawn point</span>
          <div className="ga-plan" role="group" aria-label="Spawn points">
            <svg viewBox={`${-map.size / 2 - 3} ${-map.size / 2 - 3} ${map.size + 6} ${map.size + 6}`}>
              <rect
                x={-map.size / 2}
                y={-map.size / 2}
                width={map.size}
                height={map.size}
                className="ga-plan-floor"
              />
              {map.blocks.map((b, i) => (
                <rect
                  key={i}
                  x={b.x - b.w / 2}
                  y={b.z - b.d / 2}
                  width={b.w}
                  height={b.d}
                  className="ga-plan-block"
                />
              ))}
              {map.spawns[1].map((p, i) => (
                <circle key={`e${i}`} cx={p.x} cy={p.z} r={2.2} className="ga-plan-foe" />
              ))}
            </svg>
            {pads.map((p, i) => (
              <button
                key={i}
                type="button"
                className="ga-pad"
                data-on={spawn === i ? "1" : "0"}
                style={{
                  left: `${((p.x + map.size / 2 + 3) / (map.size + 6)) * 100}%`,
                  top: `${((p.z + map.size / 2 + 3) / (map.size + 6)) * 100}%`,
                }}
                onClick={() => setSpawn(i)}
                aria-label={`Spawn point ${i + 1}`}
                aria-pressed={spawn === i}
              >
                <span>{i + 1}</span>
              </button>
            ))}
          </div>
          <p className="ga-plan-key">
            <span className="ga-key-dot" data-kind="you" /> your pads
            <span className="ga-key-dot" data-kind="foe" /> where they come in
          </p>

          <button
            type="button"
            className="ga-deploy-go"
            data-component="@magicui/border-beam"
            disabled={locked}
            onClick={() => onDeploy(picked, spawn)}
          >
            {locked ? `Locked — ${base.unlock} Faith` : "Deploy"}
            {!locked && <BorderBeam size={90} duration={7} colorFrom="#ffd25e" colorTo="#4fd3ff" />}
          </button>
        </div>
      </div>

      <div className="ga-roster-strip" role="radiogroup" aria-label="Choose your fighter">
        {ROSTER.map((r) => {
          const owned = hasFighter(profile, r.id);
          return (
            <button
              key={r.id}
              type="button"
              role="radio"
              aria-checked={picked === r.id}
              className="ga-roster-card"
              data-on={picked === r.id ? "1" : "0"}
              data-locked={owned ? "0" : "1"}
              onClick={() => setPicked(r.id)}
            >
              <span className="ga-roster-art">
                <FighterCrest fighterId={r.id} skin="holy" />
              </span>
              <span className="ga-roster-name">{r.name}</span>
              <span className="ga-roster-alias">{r.alias}</span>
              {!owned && <span className="ga-roster-lock" aria-hidden>✕</span>}
            </button>
          );
        })}
      </div>
    </section>
  );
}

function Stat({ label, value, max }: { label: string; value: number; max: number }) {
  return (
    <div className="ga-stat">
      <dt>{label}</dt>
      <dd>
        <i style={{ transform: `scaleX(${Math.min(1, value / max)})` }} />
        <b>{value}</b>
      </dd>
    </div>
  );
}

const ABILITY_TEXT: Record<string, [string, string]> = {
  timeslow: ["Concentration", "Everyone else slows to a crawl. You do not."],
  charge: ["Freight Train", "Barrel forward. Anything you touch gets flattened."],
  leap: ["Hop Of Faith", "Launch clean over cover and land swinging."],
  cloak: ["Scott Free", "Go see-through. Nameplate off, footsteps off."],
  bulwark: ["Chill Pill", "A shell of light. Incoming damage cut to a quarter."],
  frenzy: ["The Percolator", "Fire rate doubled for as long as it holds."],
  flight: ["Ascend", "Leave the floor entirely. Shoot down on them."],
  howl: ["Terrifying", "A howl that turns every enemy near you half-speed."],
  snare: ["Waist Of Time", "Spit a web. Whoever walks into it stops walking."],
  dive: ["Deep Water", "Submerge, cross the map, surface behind them."],
  quake: ["Holy Macro", "Stamp. The floor hits everyone standing on it."],
  judgment: ["Judgment", "The two-edged sword. Everything in front of you burns."],
};

export function abilityLabel(id: string): string {
  return ABILITY_TEXT[id]?.[0] ?? "Ability";
}

export function abilityBlurb(id: string): string {
  return ABILITY_TEXT[id]?.[1] ?? "";
}
