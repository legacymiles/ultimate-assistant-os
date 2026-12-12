"use client";

// A fighter drawn as a flat SVG crest, from the same `build` numbers the 3D
// model uses. This exists for one hard reason: a browser allows ~16 live WebGL
// contexts, and a roster strip of live turntables ate every one of them, so the
// match itself opened to a lost context and a black screen. Lists use crests;
// only the one hero on a screen gets a real canvas.

import { useId } from "react";
import { fighter } from "@/lib/gods-army/roster";
import type { Skin } from "@/lib/gods-army/vision";

export interface FighterCrestProps {
  fighterId: string;
  skin: Skin;
  className?: string;
}

export default function FighterCrest({ fighterId, skin, className }: FighterCrestProps) {
  const f = fighter(fighterId);
  const b = f.build;
  const pal = skin === "holy" ? f.holy : f.fallen;
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const quad = b.stance === "quad";

  // Model units, ground at y = 0, up is negative.
  const legH = Math.max(2, b.legs * 14);
  const torsoH = quad ? b.body[1] * 13 : b.body[1] * 16;
  const torsoW = quad ? b.body[2] * 15 : b.body[0] * 15;
  const headR = b.head * 16;
  const tailL = b.tail * 11;

  const totalH = legH + torsoH + headR * 1.9;
  const totalW = quad ? torsoW + headR * 2.1 + tailL : Math.max(torsoW + headR * 1.4, headR * 2.4);
  // Fit the whole animal in the box without flattening its proportions.
  const k = Math.min(62 / totalH, 86 / totalW, 1.7);

  // Head placement differs by stance: a quad carries it out front, a biped on top.
  const hx = quad ? torsoW / 2 + headR * 0.45 : headR * 0.14;
  const hy = quad ? -legH - torsoH - headR * 0.3 : -legH - torsoH - headR * 0.92;
  const snoutX = hx + headR * 0.82;
  const snoutR = Math.max(0.1, b.snout * 9);

  const legXs = quad ? [-torsoW / 2 + 5, torsoW / 2 - 5] : [-torsoW * 0.26, torsoW * 0.26];
  const legW = Math.max(3.4, b.body[0] * 4.2);

  return (
    <svg
      className={`ga-crest${className ? ` ${className}` : ""}`}
      viewBox="0 0 120 100"
      role="img"
      aria-label={`${f.name}, ${skin === "holy" ? "as your side sees it" : "as the other side sees it"}`}
    >
      <defs>
        <radialGradient id={`bg${uid}`} cx="50%" cy="42%" r="62%">
          <stop offset="0%" stopColor={pal.glow} stopOpacity={skin === "holy" ? 0.3 : 0.26} />
          <stop offset="100%" stopColor={pal.glow} stopOpacity="0" />
        </radialGradient>
        <linearGradient id={`coat${uid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={pal.coat} />
          <stop offset="100%" stopColor={pal.trim} stopOpacity="0.72" />
        </linearGradient>
      </defs>

      <rect x="0" y="0" width="120" height="100" fill={`url(#bg${uid})`} />
      <ellipse cx="60" cy="88" rx={26 * k + 10} ry={5} fill="#000" opacity="0.4" />

      <g transform={`translate(60 86) scale(${k})`}>
        {/* Wings go behind everything. */}
        {b.wings !== "none" && (
          <g opacity={b.wings === "insect" ? 0.45 : 0.9} fill={b.wings === "membrane" ? pal.trim : pal.coat}>
            {b.wings === "feather" && (
              <>
                <path
                  d={`M${-torsoW * 0.1} ${-legH - torsoH * 0.9} q -26 -16 -34 2 q 16 -2 34 10 z`}
                  opacity="0.95"
                />
                <path d={`M${-torsoW * 0.1} ${-legH - torsoH * 0.6} q -22 -10 -29 6 q 14 -3 29 6 z`} opacity="0.7" />
              </>
            )}
            {b.wings === "membrane" && (
              <path
                d={`M${-torsoW * 0.1} ${-legH - torsoH} q -20 -14 -38 -4 q 10 4 12 10 q 6 -6 12 -2 q 4 6 14 6 z`}
              />
            )}
            {b.wings === "insect" && (
              <>
                <ellipse
                  cx={-torsoW * 0.5}
                  cy={-legH - torsoH * 0.95}
                  rx={16}
                  ry={6}
                  transform={`rotate(-24 ${-torsoW * 0.5} ${-legH - torsoH * 0.95})`}
                />
                <ellipse
                  cx={-torsoW * 0.45}
                  cy={-legH - torsoH * 0.7}
                  rx={13}
                  ry={5}
                  transform={`rotate(-8 ${-torsoW * 0.45} ${-legH - torsoH * 0.7})`}
                />
              </>
            )}
          </g>
        )}

        {/* Tail. */}
        {tailL > 1 && (
          <path
            d={`M${-torsoW / 2 + 1} ${-legH - torsoH * 0.6} q ${-tailL * 0.7} ${-tailL * 0.2} ${-tailL} ${tailL * 0.5}`}
            stroke={pal.coat}
            strokeWidth={Math.max(2.4, headR * 0.26)}
            strokeLinecap="round"
            fill="none"
          />
        )}

        {/* Legs. */}
        {legXs.map((lx, i) => (
          <rect
            key={i}
            x={lx - legW / 2}
            y={-legH - 1}
            width={legW}
            height={legH + 1}
            rx={legW / 2}
            fill={pal.coat}
            opacity={i === 0 ? 0.78 : 1}
          />
        ))}

        {/* Torso. */}
        <rect
          x={-torsoW / 2}
          y={-legH - torsoH}
          width={torsoW}
          height={torsoH}
          rx={quad ? torsoH / 2 : torsoW / 2.3}
          fill={`url(#coat${uid})`}
        />

        {/* Neck. */}
        <rect
          x={Math.min(hx, 0) - 1}
          y={hy}
          width={Math.abs(hx) + headR * 0.6}
          height={Math.abs(-legH - torsoH * 0.6 - hy)}
          rx={headR * 0.4}
          fill={pal.coat}
        />

        {/* Ears / antennae, behind the head. */}
        <g fill={pal.trim}>
          {b.ears === "point" &&
            [-0.5, 0.42].map((o, i) => (
              <path
                key={i}
                d={`M${hx + o * headR} ${hy - headR * 0.6} l ${headR * 0.34} ${-headR * 0.95} l ${headR * 0.3} ${headR * 0.85} z`}
              />
            ))}
          {b.ears === "round" &&
            [-0.62, 0.5].map((o, i) => (
              <circle key={i} cx={hx + o * headR} cy={hy - headR * 0.72} r={headR * 0.42} />
            ))}
          {b.ears === "long" &&
            [-0.42, 0.34].map((o, i) => (
              <ellipse
                key={i}
                cx={hx + o * headR}
                cy={hy - headR * 1.1}
                rx={headR * 0.2}
                ry={headR * 0.78}
                transform={`rotate(${o * 22} ${hx + o * headR} ${hy - headR * 1.1})`}
              />
            ))}
          {b.ears === "horn" &&
            [-0.55, 0.45].map((o, i) => (
              <path
                key={i}
                d={`M${hx + o * headR} ${hy - headR * 0.55} q ${o * headR * 0.9} ${-headR * 1.1} ${o * headR * 0.3} ${-headR * 1.5} q ${-o * headR * 0.1} ${headR * 0.8} ${-o * headR * 0.42} ${headR * 1.2} z`}
              />
            ))}
          {b.ears === "antenna" &&
            [-0.4, 0.32].map((o, i) => (
              <g key={i}>
                <path
                  d={`M${hx + o * headR} ${hy - headR * 0.6} q ${o * headR} ${-headR * 1.2} ${o * headR * 1.5} ${-headR * 1.5}`}
                  stroke={pal.trim}
                  strokeWidth={headR * 0.13}
                  fill="none"
                  strokeLinecap="round"
                />
                <circle cx={hx + o * headR * 1.5} cy={hy - headR * 2.1} r={headR * 0.15} />
              </g>
            ))}
        </g>

        {/* Head and snout. */}
        <circle cx={hx} cy={hy} r={headR} fill={pal.coat} />
        {snoutR > 1.2 && (
          <ellipse cx={snoutX} cy={hy + headR * 0.16} rx={snoutR} ry={headR * 0.44} fill={pal.coat} />
        )}
        {snoutR > 1.2 && <circle cx={snoutX + snoutR * 0.72} cy={hy + headR * 0.1} r={headR * 0.14} fill={pal.trim} />}

        {/* Eye — the tell. Holy reads gold, fallen reads lit coal. */}
        <circle cx={hx + headR * 0.42} cy={hy - headR * 0.12} r={headR * 0.2} fill={pal.glow} />

        {/* Adornment. Halo for your side, crown of horns for theirs. */}
        {skin === "holy" ? (
          <ellipse
            cx={hx}
            cy={hy - headR * 1.55}
            rx={headR * 1.05}
            ry={headR * 0.3}
            fill="none"
            stroke={pal.glow}
            strokeWidth={headR * 0.17}
            opacity="0.95"
          />
        ) : (
          <g fill={pal.glow} opacity="0.95">
            <path
              d={`M${hx - headR * 0.75} ${hy - headR * 0.6} q ${-headR * 0.5} ${-headR * 0.9} ${-headR * 0.1} ${-headR * 1.35} q ${headR * 0.45} ${headR * 0.5} ${headR * 0.55} ${headR * 1.1} z`}
            />
            <path
              d={`M${hx + headR * 0.72} ${hy - headR * 0.6} q ${headR * 0.5} ${-headR * 0.9} ${headR * 0.1} ${-headR * 1.35} q ${-headR * 0.45} ${headR * 0.5} ${-headR * 0.55} ${headR * 1.1} z`}
            />
          </g>
        )}
      </g>
    </svg>
  );
}
