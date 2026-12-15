"use client";

// ---------------------------------------------------------------------------
// Deploy — pick your warrior and where you come in.
//
// The picked fighter fills the screen as key art (angel or demon, flip it to
// see what the other side sees), with the name huge, the gun, the ability and
// the numbers beside it. The roster runs along the bottom as poster cards; the
// map's spawn pads and the Deploy button sit bottom right.
// ---------------------------------------------------------------------------

import { useEffect, useMemo, useState } from "react";
import { BorderBeam } from "@/components/ui/border-beam";
import FighterCrest from "./FighterCrest";
import { WeaponGlyph } from "./WeaponGlyph";
import { ROSTER, fighter, signatureOf, sizeBadge } from "@/lib/gods-army/roster";
import { gameMap } from "@/lib/gods-army/maps";
import { gameMode, type ModeId } from "@/lib/gods-army/modes";
import { applyWeapon, SHOP_BY_ID } from "@/lib/gods-army/economy";
import { primaryFor, weaponWith } from "@/lib/gods-army/weapons";
import { promoArt } from "@/lib/gods-army/assets";
import { nameFor, sideBlurb } from "@/lib/gods-army/vision";
import { activeLoadout, hasFighter, type Profile } from "@/lib/gods-army/profile";

export interface DeployScreenProps {
  profile: Profile;
  modeId: ModeId;
  mapId: string;
  round: number;
  onDeploy: (fighterId: string, spawn: number, side: "holy" | "fallen") => void;
  onBack: () => void;
}

/** A poster, or the fighter's crest if the poster is missing. */
function Poster({ fighterId, side, size, className }: { fighterId: string; side: "holy" | "fallen"; size: "full" | "thumb"; className?: string }) {
  const [broken, setBroken] = useState<string | null>(null);
  const src = promoArt(fighterId, side, size);
  if (broken === src) return <FighterCrest fighterId={fighterId} skin={side} />;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      className={className}
      src={src}
      alt=""
      width={size === "thumb" ? 288 : 832}
      height={size === "thumb" ? 420 : 1216}
      decoding="async"
      onError={() => setBroken(src)}
    />
  );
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
  // What you see on your own team is the angel; flip to see the demon your
  // enemies see when you walk at them.
  const [side, setSide] = useState<"holy" | "fallen">("holy");

  const base = fighter(picked);
  const weapon = loadout.weaponId ? SHOP_BY_ID[loadout.weaponId] : null;
  const f = useMemo(() => applyWeapon(base, weapon), [base, weapon]);
  const gun = useMemo(() => weaponWith(primaryFor(picked), weapon?.mods ?? null), [picked, weapon]);
  const locked = !hasFighter(profile, picked);
  const size = sizeBadge(picked);
  const shownName = nameFor(picked, side);

  const pads = map.spawns[0];

  // Every thumbnail on both sides (about half a megabyte), and both posters of
  // the picked fighter, so a flip or a new pick never shows a black frame.
  useEffect(() => {
    for (const r of ROSTER) for (const sd of ["holy", "fallen"] as const) new Image().src = promoArt(r.id, sd, "thumb");
  }, []);
  useEffect(() => {
    for (const sd of ["holy", "fallen"] as const) new Image().src = promoArt(picked, sd, "full");
  }, [picked]);

  return (
    <section className="ga-pick" data-side={side} data-standout>
      {/* The key art: the whole screen is the fighter. Keyed so a new pick fades in. */}
      <div className="ga-pick-art" aria-hidden key={`${picked}-${side}`}>
        <Poster fighterId={picked} side={side} size="full" className="ga-pick-bg" />
        <Poster fighterId={picked} side={side} size="full" className="ga-pick-hero" />
      </div>
      <div className="ga-pick-shade" aria-hidden />

      <header className="ga-pick-head">
        <button type="button" className="ga-ghost-btn" onClick={onBack}>
          ← Back
        </button>
        <div className="ga-pick-where">
          <span className="ga-eyebrow">Round {round} · {mode.name}</span>
          <strong>{map.name}</strong>
        </div>
      </header>

      <div className="ga-pick-info" style={{ ["--ga-sig" as string]: signatureOf(picked) }}>
        <span className="ga-pick-alias">{f.alias}</span>
        <h1 className="ga-pick-name">{shownName}</h1>
        {/* How big you are decides your eye line, how easily you are seen and
            what you fit behind. It used to be guesswork from the artwork. */}
        <p className="ga-pick-size" title={size.hint}>
          <span className="ga-pick-size-tag">{size.label}</span>
          <span className="ga-pick-size-m">{size.metres} m tall</span>
          <span className="ga-pick-size-hint">{size.hint}</span>
        </p>
        <p className="ga-pick-blurb">{f.blurb}</p>

        {/* The host you enlist in, and it is a real choice: it decides the
            body you deploy in, not just the picture on this screen. It used
            to be a preview — you could look at the demon and still spawn as
            the angel, which read as the pick being ignored. */}
        <div className="ga-pick-flip" role="radiogroup" aria-label="Which host to fight for">
          <button type="button" role="radio" aria-checked={side === "holy"} data-on={side === "holy" ? "1" : "0"} onClick={() => setSide("holy")}>
            <b>Angel</b>
            <small>fight for the host of heaven</small>
          </button>
          <button type="button" role="radio" aria-checked={side === "fallen"} data-on={side === "fallen" ? "1" : "0"} onClick={() => setSide("fallen")}>
            <b>Demon</b>
            <small>fight for the fallen</small>
          </button>
        </div>
        <p className="ga-pick-side-note">{sideBlurb(side)}</p>

        <div className="ga-pick-cards">
          <div className="ga-pick-gun" data-component="weapon-card">
            <WeaponGlyph id={gun.id} className="ga-pick-gun-art" />
            <div>
              <span className="ga-eyebrow">{gun.kind}</span>
              <strong>{gun.name}</strong>
              <small>
                {gun.rate}/s · {gun.magazine} rounds · {gun.range} m
              </small>
            </div>
          </div>
          <div className="ga-pick-ability">
            <span className="ga-eyebrow">Ability · E</span>
            <strong>{abilityLabel(f.ability)}</strong>
            <small>{abilityBlurb(f.ability)}</small>
          </div>
        </div>

        <dl className="ga-pick-stats">
          <Stat label="Health" value={f.hp} max={1900} />
          <Stat label="Speed" value={f.speed} max={9} />
          <Stat label="Damage" value={Math.round(gun.damage * gun.pellets)} max={1100} />
          <Stat label="Fire rate" value={gun.rate} max={14} />
        </dl>
        {weapon && (
          <p className="ga-equipped">
            Shop upgrade on: <strong>{weapon.name}</strong> — {weapon.blurb}
          </p>
        )}
      </div>

      <aside className="ga-pick-go">
        <span className="ga-eyebrow">Where you come in</span>
        <div className="ga-plan" role="group" aria-label="Spawn points">
          <svg viewBox={`${-map.size / 2 - 3} ${-map.size / 2 - 3} ${map.size + 6} ${map.size + 6}`}>
            <rect x={-map.size / 2} y={-map.size / 2} width={map.size} height={map.size} className="ga-plan-floor" />
            {map.blocks.map((b, i) => (
              <rect key={i} x={b.x - b.w / 2} y={b.z - b.d / 2} width={b.w} height={b.d} className="ga-plan-block" />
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
        <button
          type="button"
          className="ga-deploy-go"
          data-component="@magicui/border-beam"
          disabled={locked}
          onClick={() => onDeploy(picked, spawn, side)}
        >
          {locked ? `Locked — ${base.unlock} Faith` : `Deploy as ${shownName}`}
          {!locked && <BorderBeam size={90} duration={7} colorFrom="#ffd25e" colorTo="#4fd3ff" />}
        </button>
      </aside>

      <div className="ga-pick-roster" role="radiogroup" aria-label="Choose your fighter">
        {ROSTER.map((r) => {
          const owned = hasFighter(profile, r.id);
          return (
            <button
              key={r.id}
              type="button"
              role="radio"
              aria-checked={picked === r.id}
              className="ga-pick-card"
              data-on={picked === r.id ? "1" : "0"}
              data-locked={owned ? "0" : "1"}
              onClick={() => setPicked(r.id)}
            >
              <Poster fighterId={r.id} side={side} size="thumb" className="ga-pick-card-art" />
              <span className="ga-pick-card-name">{nameFor(r.id, side)}</span>
              {!owned && (
                <span className="ga-pick-card-lock">
                  <svg viewBox="0 0 24 24" aria-hidden width="16" height="16">
                    <path d="M7 10V7a5 5 0 0 1 10 0v3h1v11H6V10zm2 0h6V7a3 3 0 0 0-6 0z" fill="currentColor" />
                  </svg>
                  {r.unlock}
                </span>
              )}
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
