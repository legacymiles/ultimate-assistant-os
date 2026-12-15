"use client";

// ---------------------------------------------------------------------------
// Dress up — the shared character chooser.
//
// One component, used in two places: as the "Get ready" screen before a game
// that features the child (character, outfit, hat, extra — and the car and the
// world for the racing games), and as the Dress up sheet on the library.
// Every choice previews live on the big character the moment it is tapped.
// Locked things show how many stars they need; nothing is ever bought.
// Photo upload is NOT here: it is the parent's, on the welcome screen.
// ---------------------------------------------------------------------------

import { useEffect, useRef, useState } from "react";
import {
  ACCESSORIES,
  CARS,
  CHARACTERS,
  HATS,
  OUTFITS,
  TRACKS,
  isOpen,
  type Cosmetic,
} from "@/lib/baby-no-scroll/cosmetics";
import { EXPRESSIONS, drawCharacter, type Expression } from "@/lib/baby-no-scroll/character";
import { drawCar } from "@/lib/baby-no-scroll/cars";
import { setKid, useKid } from "@/lib/baby-no-scroll/kidStore";
import type { KidProfile, Look } from "@/lib/baby-no-scroll/kid";
import { pop, say, tone } from "@/lib/baby-no-scroll/audio";
import { hsl } from "@/lib/baby-no-scroll/fx";
import { CharacterCanvas, Icon } from "./bits";

type Row = "character" | "outfit" | "hat" | "accessory" | "car" | "track";

const ROWS: { id: Row; label: string; items: readonly Cosmetic[] }[] = [
  { id: "character", label: "Who", items: CHARACTERS },
  { id: "outfit", label: "Outfit", items: OUTFITS },
  { id: "hat", label: "Hat", items: HATS },
  { id: "accessory", label: "Extra", items: ACCESSORIES },
  { id: "car", label: "Car", items: CARS },
  { id: "track", label: "World", items: TRACKS },
];

function chosen(kid: KidProfile, row: Row): string {
  switch (row) {
    case "character":
      return kid.look.base;
    case "outfit":
      return kid.look.outfit;
    case "hat":
      return kid.look.hat;
    case "accessory":
      return kid.look.accessory;
    case "car":
      return kid.car;
    case "track":
      return kid.track;
  }
}

function choose(kid: KidProfile, row: Row, id: string): KidProfile {
  const look: Look = { ...kid.look };
  switch (row) {
    case "character":
      look.base = id as Look["base"];
      return { ...kid, look };
    case "outfit":
      look.outfit = id as Look["outfit"];
      return { ...kid, look };
    case "hat":
      look.hat = id as Look["hat"];
      return { ...kid, look };
    case "accessory":
      look.accessory = id as Look["accessory"];
      return { ...kid, look };
    case "car":
      return { ...kid, car: id as KidProfile["car"] };
    case "track":
      return { ...kid, track: id as KidProfile["track"] };
  }
}

/** A still picture of one choice, drawn once. */
function ChipArt({ row, item, kid, photo }: { row: Row; item: Cosmetic; kid: KidProfile; photo: CanvasImageSource | null }) {
  const ref = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    const el = ref.current;
    const ctx = el?.getContext("2d");
    if (!el || !ctx) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const S = 84;
    el.width = S * dpr;
    el.height = S * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, S, S);
    if (row === "car") {
      drawCar(ctx, item.id as KidProfile["car"], { x: S / 2, y: S * 0.8, size: S * 0.88, t: 0, driver: null });
      return;
    }
    if (row === "track") {
      const g = ctx.createLinearGradient(0, 0, 0, S);
      g.addColorStop(0, hsl(item.hue, 85, 72));
      g.addColorStop(1, hsl((item.hue + 30) % 360, 70, 40));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.roundRect(4, 4, S - 8, S - 8, 18);
      ctx.fill();
      ctx.strokeStyle = "rgba(255,255,255,0.85)";
      ctx.lineWidth = 9;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(14, S - 18);
      ctx.bezierCurveTo(S * 0.2, S * 0.2, S * 0.8, S * 0.9, S - 14, 18);
      ctx.stroke();
      return;
    }
    const look = choose(kid, row, item.id).look;
    const headOnly = row === "character" || row === "hat";
    if (headOnly) drawCharacter(ctx, { x: S / 2, y: S * 0.56, size: S * 1.45, t: 0, look, photo, headOnly: true });
    else drawCharacter(ctx, { x: S / 2, y: S * 0.98, size: S * 0.95, t: 0, look, photo });
  }, [row, item, kid, photo]);
  return <canvas ref={ref} aria-hidden />;
}

export function DressUp({ rows = ["character", "outfit", "hat", "accessory"], compact = false }: { rows?: Row[]; compact?: boolean }) {
  const { kid, progress, photo } = useKid();
  const [face, setFace] = useState<Expression>("happy");
  const [shake, setShake] = useState<string | null>(null);

  const pick = (row: Row, item: Cosmetic) => {
    if (!isOpen(item, progress.stars)) {
      setShake(item.id);
      tone(220, { type: "triangle", duration: 0.2, gain: 0.12 });
      say(`${item.stars - progress.stars} more stars!`);
      window.setTimeout(() => setShake(null), 500);
      return;
    }
    pop(1.3);
    setKid(choose(kid, row, item.id));
  };

  return (
    <div style={{ display: "grid", gap: 18, gridTemplateColumns: compact ? "1fr" : "minmax(0, 1fr)" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 18, flexWrap: "wrap" }}>
        <div className="ka-glass" style={{ position: "relative", width: compact ? 180 : 230, height: compact ? 220 : 280, overflow: "hidden" }} data-standout="live character preview that wears every choice the moment it is tapped">
          <CharacterCanvas look={kid.look} photo={photo} expression={face} dance={0.6} style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }} />
        </div>
        <button
          type="button"
          className="ka-btn"
          onClick={() => {
            const next = EXPRESSIONS[(EXPRESSIONS.indexOf(face) + 1) % EXPRESSIONS.length];
            setFace(next);
            tone(900, { type: "sine", duration: 0.12, gain: 0.12 });
          }}
        >
          <Icon name="star" />
          Funny face!
        </button>
      </div>
      {ROWS.filter((r) => rows.includes(r.id)).map((row) => (
        <div key={row.id}>
          <div className="ka-display" style={{ fontSize: 22, marginBottom: 6 }}>
            {row.label}
          </div>
          <div className="ka-row" role="group" aria-label={row.label}>
            {row.items.map((item) => {
              const open = isOpen(item, progress.stars);
              const on = chosen(kid, row.id) === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  className={`ka-chip ${open ? "" : "is-locked"}`}
                  aria-pressed={on}
                  aria-label={open ? item.name : `${item.name}, needs ${item.stars} stars`}
                  style={shake === item.id ? { animation: "ka-pulse 300ms" } : undefined}
                  onClick={() => pick(row.id, item)}
                >
                  <ChipArt row={row.id} item={item} kid={kid} photo={photo} />
                  {item.name}
                  {!open && (
                    <span className="ka-lock">
                      <Icon name="star" size={15} />
                      {item.stars}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}
