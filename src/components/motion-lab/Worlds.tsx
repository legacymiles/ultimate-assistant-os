"use client";

// ---------------------------------------------------------------------------
// Worlds — the concept on screen, and the idea bank.
//
// WorldCaption sits over the film: the world's name (Magic UI Animated Shiny
// Text) and what it is in one line. World ▾ (WorldMenu) is every way to change
// it without typing a paragraph — Surprise me (a world this song has never
// had, under a second), Type a world ("4 raindrops bouncing on clouds"), the
// Idea Bank, and the worlds and casts themselves as tiles painted in their
// own palettes, so the pick is made from pictures rather than names.
//
// IdeaBankSheet is the wall of every concept ever made (Aceternity-style 3D
// tilt cards): favourite one, use it again on this song. Nothing repeats
// unless it is picked here on purpose.
// ---------------------------------------------------------------------------

import { useRef, useState, type CSSProperties, type PointerEvent } from "react";
import { Library, Shuffle, Wand2 } from "lucide-react";

import type { BankEntry } from "@/lib/motion-lab/worlds/bank";
import { CASTS, PALETTES, SIGNATURES, WORLDS, grammarSize, type CastKind, type Concept, type WorldKind } from "@/lib/motion-lab/worlds/grammar";
import { Sheet } from "./Sheets";
import { MenuItem, MenuSection, useDropdown } from "./ui/Dropdown";

/** The world's name and line, over the film. Words only — World ▾ changes it. */
export function WorldCaption({ concept, pending }: { concept: Concept | null; pending: Concept | null }) {
  const shown = concept ?? pending;
  return (
    <div className="ml-caption" aria-live="polite">
      <span className="ml-caption__kicker">{concept ? "This song's world" : pending ? "Your next song's world" : "Every song gets its own world"}</span>
      <strong className="ml-caption__name" data-component="animated-shiny-text">
        {shown ? shown.name : "A song becomes a world"}
      </strong>
      <span className="ml-caption__line">
        {shown ? shown.line : "Clouds, puddles, a giant keyboard, sheet music, falling blocks — never the same one twice."}
      </span>
    </div>
  );
}

/** A tile's paint: the world's own first palette, so the choice is a picture. */
function tileArt(paletteId: keyof typeof PALETTES): CSSProperties {
  const p = PALETTES[paletteId];
  return {
    backgroundImage: `radial-gradient(120% 100% at 20% 10%, ${p.voices[0]}cc, transparent 55%), radial-gradient(100% 100% at 90% 90%, ${p.accent}99, transparent 60%), linear-gradient(150deg, ${p.surface}, ${p.void})`,
  };
}

const CAST_PAINT: Partial<Record<CastKind, string>> = {
  comet: "radial-gradient(circle at 35% 35%, #fff 0 12%, #ffd98a 22%, #ff9d3d 46%, transparent 70%)",
  raindrop: "radial-gradient(circle at 38% 30%, #ffffff 0 10%, #9fe8ff 30%, #4fa8ff 58%, transparent 72%)",
  fireball: "radial-gradient(circle at 40% 40%, #fff2c4 0 10%, #ffb02e 28%, #ff3d1f 55%, transparent 74%)",
  person: "radial-gradient(circle at 50% 28%, #ffd6b8 0 14%, transparent 15%), radial-gradient(60% 40% at 50% 78%, #ff4fa3 0 60%, transparent 62%)",
  marble: "radial-gradient(circle at 34% 30%, #ffffff 0 9%, #c8f4ff 18%, #7ad0ff 40%, #3d5bff 62%, transparent 74%)",
};

export function WorldMenu({
  concept,
  pending,
  bankSize,
  onSurprise,
  onType,
  onOpenBank,
  onPickWorld,
  onPickCast,
}: {
  concept: Concept | null;
  pending: Concept | null;
  bankSize: number;
  onSurprise: () => void;
  onType: (text: string) => boolean;
  onOpenBank: () => void;
  onPickWorld: (world: WorldKind) => void;
  onPickCast: (cast: CastKind) => void;
}) {
  const [text, setText] = useState("");
  const [miss, setMiss] = useState("");
  const { close } = useDropdown();
  const shown = concept ?? pending;
  const pal = shown ? PALETTES[shown.palette] : null;

  const submit = () => {
    const t = text.trim();
    if (!t) return;
    if (onType(t)) {
      setText("");
      setMiss("");
      close(false);
    } else {
      setMiss("Name a place (clouds, puddles, keyboard, sheet music, blocks) or what falls (raindrops, fireballs, people, comets, marbles).");
    }
  };

  return (
    <>
      <div className="ml-dd__now" style={pal ? ({ "--ml-w1": pal.voices[0], "--ml-w2": pal.accent } as CSSProperties) : undefined}>
        <span className="ml-dd__kicker">{concept ? "This song's world" : pending ? "Your next song's world" : "No world yet"}</span>
        <strong>{shown ? shown.name : "The next song picks one"}</strong>
        <span>{shown ? shown.line : "Every song gets a world it has never had. Pick one here first, or let the song choose."}</span>
        {pal && shown ? (
          <span className="ml-dd__dots" aria-hidden>
            {pal.voices.slice(0, shown.count).map((c, i) => (
              <i key={i} style={{ background: c, color: c }} />
            ))}
          </span>
        ) : null}
      </div>

      <form
        className="ml-dd__type"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <label className="ml-dd__typelabel" htmlFor="ml-world-type">
          Type a world
        </label>
        <div className="ml-dd__typerow">
          <input
            id="ml-world-type"
            className="ml-input"
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => e.stopPropagation()}
            placeholder="3 balls on fire bouncing in puddles"
            maxLength={160}
          />
          <button type="submit" className="ml-btn ml-btn--accent" disabled={!text.trim()}>
            <Wand2 size={18} aria-hidden /> Make it
          </button>
        </div>
        {miss ? <p className="ml-dd__miss" role="status">{miss}</p> : null}
      </form>

      <MenuItem icon={<Shuffle size={20} />} label="Surprise me" hint="a world this song has never had" onSelect={onSurprise} />
      <MenuItem icon={<Library size={20} />} label="Idea Bank" hint={`${bankSize} ${bankSize === 1 ? "world" : "worlds"} made — use one again, star favourites`} onSelect={onOpenBank} />

      <MenuSection title="Pick the place">
        <div className="ml-dd__tiles">
          {WORLDS.map((w) => (
            <button
              key={w.kind}
              type="button"
              role="menuitemradio"
              aria-checked={shown?.world === w.kind}
              className="ml-dd__tile"
              onClick={() => {
                onPickWorld(w.kind);
                close(false);
              }}
            >
              <span className="ml-dd__tileart" style={tileArt(w.palettes[0])} aria-hidden />
              <span className="ml-dd__tilename">{w.name}</span>
              <span className="ml-dd__tilehint">{w.surface}</span>
            </button>
          ))}
        </div>
      </MenuSection>

      <MenuSection title="Pick what falls">
        <div className="ml-dd__tiles ml-dd__tiles--cast">
          {(Object.keys(CASTS) as CastKind[]).map((c) => (
            <button
              key={c}
              type="button"
              role="menuitemradio"
              aria-checked={shown?.cast === c}
              className="ml-dd__tile ml-dd__tile--cast"
              onClick={() => {
                onPickCast(c);
                close(false);
              }}
            >
              <span className="ml-dd__castart" style={{ backgroundImage: CAST_PAINT[c] ?? CAST_PAINT.marble }} aria-hidden />
              <span className="ml-dd__tilename">{CASTS[c].many.replace(/^\w/, (m) => m.toUpperCase())}</span>
            </button>
          ))}
        </div>
      </MenuSection>
    </>
  );
}

function Tilt({ children, style }: { children: React.ReactNode; style?: CSSProperties }) {
  const el = useRef<HTMLDivElement | null>(null);
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const r = el.current?.getBoundingClientRect();
    if (!r || !el.current) return;
    const x = (e.clientX - r.left) / r.width - 0.5;
    const y = (e.clientY - r.top) / r.height - 0.5;
    el.current.style.setProperty("--rx", `${(-y * 9).toFixed(2)}deg`);
    el.current.style.setProperty("--ry", `${(x * 11).toFixed(2)}deg`);
  };
  const leave = () => {
    el.current?.style.setProperty("--rx", "0deg");
    el.current?.style.setProperty("--ry", "0deg");
  };
  return (
    <div className="ml-bank__card" data-component="3d-card" ref={el} onPointerMove={move} onPointerLeave={leave} style={style}>
      {children}
    </div>
  );
}

export function IdeaBankSheet({
  entries,
  current,
  onUse,
  onFavourite,
  onClose,
}: {
  entries: BankEntry[];
  current: Concept | null;
  onUse: (c: Concept) => void;
  onFavourite: (fp: string) => void;
  onClose: () => void;
}) {
  const used = new Set(entries.map((e) => e.concept.name));
  const fresh = SIGNATURES.filter((s) => !used.has(s.name));
  return (
    <Sheet
      title="Idea Bank"
      blurb={`Every world Motion Lab has made — ${entries.length} so far, out of ${grammarSize().toLocaleString()} it can make. A new song never gets one of these; pick one here to use it again on purpose.`}
      onClose={onClose}
    >
      {fresh.length ? (
        <>
          <h3 className="ml-bank__h">Not used yet</h3>
          <div className="ml-bank">
            {fresh.map((s) => (
              <Card key={s.name} concept={{ ...s, seed: 1 }} onUse={onUse} active={current?.name === s.name} />
            ))}
          </div>
        </>
      ) : null}
      <h3 className="ml-bank__h">Made so far</h3>
      {entries.length ? (
        <div className="ml-bank">
          {entries.map((e) => (
            <Card key={e.fingerprint} concept={e.concept} entry={e} onUse={onUse} onFavourite={onFavourite} active={current?.name === e.concept.name && current.palette === e.concept.palette} />
          ))}
        </div>
      ) : (
        <p className="ml-bank__empty">Nothing yet — drop a song in, or press Surprise me.</p>
      )}
    </Sheet>
  );
}

function Card({
  concept,
  entry,
  active,
  onUse,
  onFavourite,
}: {
  concept: Concept;
  entry?: BankEntry;
  active?: boolean;
  onUse: (c: Concept) => void;
  onFavourite?: (fp: string) => void;
}) {
  const pal = PALETTES[concept.palette];
  const world = WORLDS.find((w) => w.kind === concept.world)?.name ?? concept.world;
  const art: CSSProperties = entry?.thumb
    ? { backgroundImage: `url(${entry.thumb})` }
    : { backgroundImage: `radial-gradient(120% 90% at 30% 20%, ${pal.voices[0]}88, transparent 60%), radial-gradient(90% 90% at 80% 80%, ${pal.accent}66, transparent 60%), linear-gradient(160deg, ${pal.surface}, ${pal.void})` };
  return (
    <Tilt>
      <div className="ml-bank__art" style={art} aria-hidden>
        {!entry?.thumb ? (
          <span className="ml-bank__dots">
            {pal.voices.slice(0, concept.count).map((c, i) => (
              <i key={i} style={{ background: c }} />
            ))}
          </span>
        ) : null}
      </div>
      <div className="ml-bank__body">
        <strong>{concept.name}</strong>
        <span>{concept.line}</span>
        <span className="ml-bank__tags">
          {world} · {concept.count} {concept.count === 1 ? CASTS[concept.cast].one : CASTS[concept.cast].many} · {concept.camera} camera · {pal.name}
          {entry ? ` · first for “${entry.song}” · used ${entry.uses}×` : ""}
        </span>
      </div>
      <div className="ml-bank__acts">
        <button type="button" className="ml-btn ml-btn--primary" onClick={() => onUse(concept)} disabled={active}>
          {active ? "On screen" : "Use this world"}
        </button>
        {entry && onFavourite ? (
          <button type="button" className="ml-btn" aria-pressed={!!entry.favourite} onClick={() => onFavourite(entry.fingerprint)}>
            {entry.favourite ? "★ Favourite" : "☆ Favourite"}
          </button>
        ) : null}
      </div>
    </Tilt>
  );
}
