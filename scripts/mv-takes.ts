// ---------------------------------------------------------------------------
// Three takes of a song from a folder of clips — the studio's "Your footage"
// path with no browser, for testing the engine on real footage.
//
//   npx vite-node --config vitest.config.ts scripts/mv-takes.ts -- --map <music-map.json> --song <song.mp3>
//        --clips <folder of videos> [--styles id,id,id] [--pick id] [--bridge http://127.0.0.1:42010]
//        [--out dir] [--intensity 1]
//
// Does what the page does, in order: measures every clip's motion (ffmpeg here,
// the browser's canvas there — same numbers: mean absolute difference between
// frames two steps apart, 64 px wide, grey), uploads the clips to the bridge,
// picks three styles (pickTakes), lays the clips across the song (planFootage),
// cuts each take (recut), judges it (judgeTake), renders it on the bridge and
// pulls frames at the intro, the build-up, the drop and the breakdown into one
// contact sheet per take, so the three can be looked at side by side.
//
// The music map comes from scripts/mv-direct.ts (<out>/music-map.json).
// ---------------------------------------------------------------------------

import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { basename, extname, join } from "node:path";
import type { MusicMap } from "../src/lib/seedance/audio/music-map";
import { recut } from "../src/lib/seedance/direction/director";
import { momentsOf } from "../src/lib/seedance/direction/energy";
import { BUILT_IN_PRESETS } from "../src/lib/seedance/presets/library";
import { planFootage, type FootageClip } from "../src/lib/seedance/create/footage";
import { judgeTake, pickTakes } from "../src/lib/seedance/create/takes";
import { rankForSong, songFeel } from "../src/lib/seedance/create/styleWall";

const arg = (n: string, d = "") => {
  const i = process.argv.indexOf(`--${n}`);
  return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : d;
};
const FF = process.env.FFMPEG_PATH || "ffmpeg";
const BRIDGE = arg("bridge", "http://127.0.0.1:42010");
const OUT = arg("out", "mv-takes-out");
const STEP = 0.5;

/** Per-half-second motion of a clip: mean |Δ| of 64×36 grey frames, 0–1. */
export function measure(file: string): { durationSec: number; motion: number[]; portrait: boolean } {
  const probe = spawnSync("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height:format=duration", "-of", "json", file], { encoding: "utf8" });
  const j = JSON.parse(probe.stdout || "{}");
  const durationSec = Number(j.format?.duration) || 0;
  const w = Number(j.streams?.[0]?.width) || 16;
  const h = Number(j.streams?.[0]?.height) || 9;
  const W = 64;
  const H = 36;
  const r = spawnSync(FF, ["-v", "error", "-i", file, "-vf", `fps=${1 / STEP * 2},scale=${W}:${H},format=gray`, "-f", "rawvideo", "-"], { maxBuffer: 1 << 28 });
  const buf = r.stdout as Buffer;
  const n = Math.floor(buf.length / (W * H));
  const motion: number[] = [];
  for (let k = 0; k + 1 < n; k += 2) {
    let sum = 0;
    for (let p = 0; p < W * H; p++) sum += Math.abs(buf[(k + 1) * W * H + p] - buf[k * W * H + p]);
    motion.push(sum / (W * H) / 255);
  }
  return { durationSec, motion, portrait: h > w };
}

async function upload(file: string): Promise<string> {
  const res = await fetch(`${BRIDGE}/clip?name=${encodeURIComponent(basename(file))}`, { method: "POST", body: readFileSync(file), headers: { "Content-Type": "application/octet-stream" } });
  const j = (await res.json()) as { id?: string; error?: string };
  if (!j.id) throw new Error(`upload ${file}: ${j.error}`);
  return j.id;
}

async function render(body: unknown): Promise<{ file: Buffer; seconds: number }> {
  const res = await fetch(`${BRIDGE}/edit`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const { id, error } = (await res.json()) as { id?: string; error?: string };
  if (!id) throw new Error(error ?? "edit refused");
  const t = Date.now();
  for (;;) {
    await new Promise((r) => setTimeout(r, 2000));
    const v = (await (await fetch(`${BRIDGE}/edit/${id}`)).json()) as { status: string; error?: string; stage?: string; progress?: number };
    process.stdout.write(`\r  ${v.status} ${v.stage ?? ""} ${Math.round((v.progress ?? 0) * 100)}%   `);
    if (v.status === "error") throw new Error(v.error);
    if (v.status === "done") break;
  }
  const file = Buffer.from(await (await fetch(`${BRIDGE}/edit/${id}/file`)).arrayBuffer());
  return { file, seconds: (Date.now() - t) / 1000 };
}

function sheet(video: string, times: { t: number; label: string }[], out: string) {
  const frames: string[] = [];
  times.forEach(({ t }, i) => {
    const o = `${out}-f${i}.png`;
    spawnSync(FF, ["-v", "error", "-y", "-ss", t.toFixed(3), "-i", video, "-frames:v", "1", "-vf", "scale=320:-2", o]);
    frames.push(o);
  });
  const cols = 4;
  const rows = Math.ceil(frames.length / cols);
  const layout = frames.map((_, i) => `${(i % cols) * 320}_${Math.floor(i / cols) * 180}`).join("|");
  spawnSync(FF, ["-v", "error", "-y", ...frames.flatMap((f) => ["-i", f]), "-filter_complex", `${frames.map((_, i) => `[${i}:v]scale=320:180,setsar=1[v${i}];`).join("")}${frames.map((_, i) => `[v${i}]`).join("")}xstack=inputs=${frames.length}:layout=${layout}:fill=black`, "-frames:v", "1", `${out}.png`]);
  return { rows, cols };
}

async function main() {
  const map = JSON.parse(readFileSync(arg("map"), "utf8")) as MusicMap;
  const song = arg("song");
  const dir = arg("clips");
  mkdirSync(OUT, { recursive: true });
  const files = readdirSync(dir).filter((f) => [".mp4", ".mov", ".webm", ".m4v"].includes(extname(f).toLowerCase())).map((f) => join(dir, f));
  console.log(`measuring ${files.length} clips…`);
  const clips: FootageClip[] = files.map((f) => ({ id: basename(f), name: basename(f), step: STEP, ...measure(f) }));
  for (const c of clips) console.log(`  ${c.name.padEnd(22)} ${c.durationSec.toFixed(1)}s  motion ${(c.motion.reduce((a, b) => a + b, 0) / Math.max(1, c.motion.length)).toFixed(3)}`);
  console.log("uploading…");
  const uploaded: Record<string, string> = {};
  for (const c of clips) uploaded[c.id] = await upload(join(dir, c.id));

  const ranked = rankForSong(BUILT_IN_PRESETS, songFeel(map));
  const styles = arg("styles") ? arg("styles").split(",").map((id) => BUILT_IN_PRESETS.find((p) => p.id === id)!) : pickTakes(ranked, arg("pick") || null);
  const soundtrack = `data:audio/mpeg;base64,${readFileSync(song).toString("base64")}`;
  const m = momentsOf(map);
  const d0 = m.drops[0];
  const times = [
    { t: 3, label: "intro" },
    { t: d0 ? d0.build.from + 0.3 : 10, label: "build start" },
    { t: d0 ? d0.at - 0.6 : 12, label: "build end" },
    { t: d0 ? d0.at + 0.15 : 14, label: "DROP" },
    { t: d0 ? d0.at + 0.6 : 15, label: "drop +0.6" },
    { t: d0 ? d0.at + 3 : 17, label: "drop +3" },
    { t: m.breakdowns[0] ? m.breakdowns[0].from + 1.5 : 50, label: "breakdown" },
    { t: map.durationSec - 1, label: "outro" },
  ];
  const report: unknown[] = [];
  const intensity = Number(arg("intensity", "1"));
  for (const p of styles) {
    const plan = planFootage(map, p, clips);
    const d = recut({ map, preset: p, title: "Paper City", aspectRatio: "16:9", intensity }, plan.slots);
    const j = judgeTake(d, map, plan.sources, p);
    console.log(`\n${p.id} — ${p.name}: ${d.edl.events.length} cuts, judge ${j.score}/10`);
    for (const part of j.parts) console.log(`  ${part.name.padEnd(22)} ${String(part.score).padStart(4)}  ${part.measured}`);
    for (const f of j.fixes) console.log(`  fix: ${f}`);
    const clipsBody = plan.sources.map((s) => ({ slot: s.slot, clipId: uploaded[s.clipId], fromSec: s.fromSec }));
    const { file, seconds } = await render({ edl: d.edl, coverage: plan.slots, clips: clipsBody, soundtrack });
    const mp4 = join(OUT, `${p.id}.mp4`);
    writeFileSync(mp4, file);
    sheet(mp4, times, join(OUT, `${p.id}-sheet`));
    console.log(`\n  rendered in ${seconds.toFixed(0)}s → ${mp4}`);
    report.push({ id: p.id, name: p.name, cuts: d.edl.events.length, judge: j, seconds, notes: plan.notes, decisions: d.decisions.slice(0, 40) });
  }
  writeFileSync(join(OUT, "report.json"), JSON.stringify({ times, report }, null, 2));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
