"use client";

// ---------------------------------------------------------------------------
// Worlds — the concept on screen, and the idea bank.
//
// WorldBar sits over the film: the world's name (Magic UI Animated Shiny Text),
// what it is in one line, and the two ways to change it without typing a
// paragraph — Surprise me (a world this song has never had, under a second)
// and Type a world ("4 raindrops bouncing on clouds").
//
// IdeaBankSheet is the wall of every concept ever made (Aceternity-style 3D
// tilt cards): favourite one, use it again on this song. Nothing repeats
// unless it is picked here on purpose.
// ---------------------------------------------------------------------------

import { useRef, useState, type CSSProperties, type PointerEvent } from "react";

import type { BankEntry } from "@/lib/motion-lab/worlds/bank";
import { CASTS, PALETTES, SIGNATURES, WORLDS, grammarSize, type Concept } from "@/lib/motion-lab/worlds/grammar";
import { Sheet } from "./Sheets";

export function WorldBar({
  concept,
  pending,
  bankSize,
  onSurprise,
  onType,
  onOpenBank,
}: {
  concept: Concept | null;
  pending: Concept | null;
  bankSize: number;
  onSurprise: () => void;
  onType: (text: string) => boolean;
  onOpenBank: () => void;
}) {
  const [text, setText] = useState("");
  const [miss, setMiss] = useState("");
  const shown = concept ?? pending;
  const pal = shown ? PALETTES[shown.palette] : null;

  const submit = () => {
    const t = text.trim();
    if (!t) return;
    if (onType(t)) {
      setText("");
      setMiss("");
    } else {
      setMiss("Name a place (clouds, puddles, keyboard, sheet music, blocks) or what falls (raindrops, fireballs, people, comets, marbles).");
    }
  };

  return (
    <div className="ml-world" style={pal ? ({ "--ml-w1": pal.voices[0], "--ml-w2": pal.accent } as CSSProperties) : undefined}>
      <div className="ml-world__id">
        <span className="ml-world__kicker">{concept ? "This song's world" : pending ? "Your next song's world" : "Every song gets its own world"}</span>
        <strong className="ml-world__name" data-component="animated-shiny-text">
          {shown ? shown.name : "Drop a song in"}
        </strong>
        <span className="ml-world__line">{shown ? shown.line : "Clouds, puddles, a giant keyboard, sheet music, falling blocks — never the same one twice."}</span>
      </div>
      <div className="ml-world__acts">
        <button type="button" className="ml-btn ml-btn--primary ml-btn--big" onClick={onSurprise}>
          Surprise me
        </button>
        <form
          className="ml-world__type"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <label className="ml-sr" htmlFor="ml-world-type">
            Type a world
          </label>
          <input
            id="ml-world-type"
            className="ml-input"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Type a world — “3 balls on fire bouncing in puddles”"
            maxLength={160}
          />
          <button type="submit" className="ml-btn ml-btn--big" disabled={!text.trim()}>
            Make it
          </button>
        </form>
        <button type="button" className="ml-btn ml-btn--big" onClick={onOpenBank}>
          Idea Bank · {bankSize}
        </button>
      </div>
      {miss ? <p className="ml-world__miss" role="status">{miss}</p> : null}
    </div>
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
