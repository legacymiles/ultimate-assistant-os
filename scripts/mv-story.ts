// ---------------------------------------------------------------------------
// The director, start to finish, with no browser: a song, an idea and a folder
// of clips in; the visual plan out. It runs the page's own directVideo against
// a running site, so what it writes is what the page would have made.
//
//   npx vite-node --config vitest.config.ts scripts/mv-story.ts -- --map <music-map.json> --title "My song"
//        --brief "what the video is about" --out <plan.json> [--clips <folder> --words <words.json>]
//        [--lyrics lines.json] [--style <preset id>] [--site http://localhost:3297] [--seed 0]
//
// words.json is what watching the clips gave ({id, about, setting, performs, busy}[]).
// With it nothing is sent anywhere but the words. Give the plan to
// scripts/mv-vfx.ts with --story to cut it.
// ---------------------------------------------------------------------------

import { readFileSync, writeFileSync } from "node:fs";
import type { MusicMap } from "../src/lib/seedance/audio/music-map";
import type { Line } from "../src/lib/seedance/audio/timeline";
import { builtInById, BUILT_IN_PRESETS } from "../src/lib/seedance/presets/library";
import { directVideo } from "../src/lib/seedance/treatment/direct.client";
import type { ClipWords } from "../src/lib/seedance/treatment/watch";
import type { UserClip } from "../src/lib/seedance/types";

const arg = (n: string, d = "") => {
  const i = process.argv.indexOf(`--${n}`);
  return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : d;
};

async function main() {
  const site = arg("site", "http://localhost:3297");
  const real = globalThis.fetch;
  globalThis.fetch = ((u: string, o?: RequestInit) => real(u.startsWith("/") ? site + u : u, o)) as typeof fetch;
  const words = arg("words") ? (JSON.parse(readFileSync(arg("words"), "utf8")) as (ClipWords & { durationSec: number })[]) : [];
  const clips: UserClip[] = words.map((w) => ({ ...w, name: w.id, width: 16, height: 9 }));
  const t0 = Date.now();
  const d = await directVideo({
    map: JSON.parse(readFileSync(arg("map"), "utf8")) as MusicMap,
    lines: arg("lyrics") ? (JSON.parse(readFileSync(arg("lyrics"), "utf8")) as Line[]) : null,
    title: arg("title", "My song"), brief: arg("brief"), preset: builtInById(arg("style")) ?? BUILT_IN_PRESETS[0], artist: false, clips, variation: Number(arg("seed", "0")),
  }, (s) => console.log(`${((Date.now() - t0) / 1000).toFixed(0)}s ${s}`));
  writeFileSync(arg("out", "plan.json"), JSON.stringify(d.plan, null, 1));
  const p = d.plan;
  console.log(`\n${p.material.source} · ${p.material.concept}\n${p.material.message}\nending: ${p.material.ending}\nbalance ${JSON.stringify(p.balance)} ${p.balanceWhy}`);
  for (const s of p.scenes) console.log(`${s.startSec.toFixed(0).padStart(4)}s ${s.durSec.toFixed(1).padStart(4)}s ${s.section.padEnd(12)} ${s.type.padEnd(11)} ${s.relation.padEnd(10)} ${s.clip ? `<${s.clip.slice(-6)}> ` : ""}${s.visual.slice(0, 150)}`);
  console.log(`\nnot filmed: ${d.missing.join(" | ") || "nothing"}\nfailed checks: ${p.review.checks.filter((c) => !c.pass).map((c) => `${c.id}: ${c.note}`).join(" | ") || "none"}\nchanges: ${p.review.changes.join(" | ")}${d.note ? `\nnote: ${d.note}` : ""}`);
}

main().catch((e) => { console.error(e); process.exit(1); });
