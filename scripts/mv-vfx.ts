// ---------------------------------------------------------------------------
// A VFX editing style on real footage, start to finish, with no browser: the
// same planner the page uses (editFromClips) and the same renderer the PC runs
// (tools/studio-bridge/edit.mjs).
//
//   npx vite-node --config vitest.config.ts scripts/mv-vfx.ts -- --map <music-map.json> --song <song>
//        --clips <folder> --looks <looks.jsonl[,looks.jsonl]> --out <dir>
//        [--styles id,id|all] [--from 36 --to 46] [--words "put rain in it"] [--title "My song"]
//        [--story plan.json --clip-words words.json]
//        [--lyrics lines.json] [--hd] [--aspect 16:9] [--plan] [--publish <dir>] [--seed 0] [--best]
//
// Per style, in <out>/<style>/: edit.mp4 (the result), before.mp4 (the same cut
// with no effects), plan.json (every decision, what it could not do and why) and
// result.json (what the compositor says it really did). --plan stops before the
// render. --publish also writes <dir>/<style>.mp4 and .webp for the style card.
//
// looks.jsonl is tools/studio-bridge/vfx/analyse.py's output: what is in each clip.
// ---------------------------------------------------------------------------

import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { MusicMap } from "../src/lib/seedance/audio/music-map";
import { validateEdl } from "../src/lib/seedance/direction/edl";
import { momentsOf } from "../src/lib/seedance/direction/energy";
import { builtInById, BUILT_IN_PRESETS } from "../src/lib/seedance/presets/library";
import { coverageOf, sliceEdl } from "../src/lib/seedance/create/timeline";
import { editFromClips } from "../src/lib/seedance/create/yourVideos";
import type { RenderingStyleId } from "../src/lib/seedance/taxonomy";
import { chaptersOf, pacingOf } from "../src/lib/seedance/treatment/story";
import type { VisualPlan } from "../src/lib/seedance/treatment/types";
import type { ClipWords } from "../src/lib/seedance/treatment/watch";
import type { UserClip } from "../src/lib/seedance/types";
import type { ClipLook } from "../src/lib/seedance/vfx/look";
import { styleFit } from "../src/lib/seedance/vfx/casting";
import { measure } from "./mv-measure";

const arg = (n: string, d = "") => {
  const i = process.argv.indexOf(`--${n}`);
  return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : d;
};
const has = (n: string) => process.argv.includes(`--${n}`);
const FF = process.env.FFMPEG_PATH || "ffmpeg";
const ff = (args: string[]) => {
  const r = spawnSync(FF, ["-v", "error", "-y", ...args], { encoding: "utf8" });
  if (r.status !== 0) throw new Error(`ffmpeg: ${r.stderr}`);
};

async function main() {
  const map = JSON.parse(readFileSync(arg("map"), "utf8")) as MusicMap;
  const lines = arg("lyrics") ? (JSON.parse(readFileSync(arg("lyrics"), "utf8")) as { startSec: number; endSec: number; text: string }[]) : undefined;
  const dir = arg("clips");
  const out = arg("out", ".mv-vfx");
  mkdirSync(out, { recursive: true });
  const looks = new Map<string, ClipLook>();
  for (const f of arg("looks").split(",").filter(Boolean))
    for (const line of readFileSync(f, "utf8").split(/\r?\n/).filter(Boolean)) {
      const j = JSON.parse(line) as { id?: string; look?: ClipLook };
      if (j.id && j.look) looks.set(j.id, j.look);
    }
  // What watching the clips gave (scripts/mv-story.ts), and the plan the director made of them.
  const words = new Map((arg("clip-words") ? (JSON.parse(readFileSync(arg("clip-words"), "utf8")) as ClipWords[]) : []).map((w) => [w.id, w]));
  const story = arg("story") ? (JSON.parse(readFileSync(arg("story"), "utf8")) as VisualPlan) : null;
  const only = arg("only") ? new Set(arg("only").split(",")) : null;
  const clips: UserClip[] = readdirSync(dir)
    .filter((f) => /\.(mp4|mov|webm|m4v)$/i.test(f))
    .map((f) => ({ id: f.replace(/\.[^.]+$/, ""), name: f, f }))
    .filter((c) => !only || only.has(c.id))
    .map(({ id, name, f }) => {
      const m = measure(join(dir, f));
      return { id, name, durationSec: m.durationSec, width: m.portrait ? 9 : 16, height: m.portrait ? 16 : 9, motion: m.motion, ...(words.get(id) ?? {}) };
    });
  const file = (id: string) => join(dir, clips.find((c) => c.id === id)!.name);

  // The stretch: given, or two bars before the first drop and eight seconds on.
  const drop = momentsOf(map).drops[0]?.at ?? map.sections.find((s) => s.label === "chorus")?.startSec ?? map.durationSec / 2;
  const bar = 240 / (map.bpm || 100);
  const from = Number(arg("from", String(Math.max(0, drop - bar))));
  const to = Number(arg("to", String(Math.min(map.durationSec, from + 10))));
  const ids = arg("styles", "all") === "all" ? BUILT_IN_PRESETS.filter((p) => p.vfxStyle).map((p) => p.id) : arg("styles").split(",");
  const { renderEdit } = (await import("../tools/studio-bridge/edit.mjs" as string)) as { renderEdit: (o: Record<string, unknown>) => Promise<{ file: string; before?: string; warnings: string[]; seconds: number; vfx?: Record<string, unknown> }> };

  for (const id of ids) {
    const preset = builtInById(id);
    if (!preset) throw new Error(`no style ${id}`);
    const job = join(out, id);
    if (has("skip-done") && existsSync(join(job, "result.json"))) continue;
    mkdirSync(job, { recursive: true });
    const e = editFromClips({ map, preset, title: arg("title", "My song"), aspectRatio: arg("aspect", "16:9") as "16:9", clips, looks, plan: story, ...(story ? { blocks: { directions: pacingOf(chaptersOf(story, map)), lips: [] }, film: { look: arg("look", "cinematic-realism") as RenderingStyleId, palette: story.material.palette } } : {}), ...(lines ? { lines } : {}), vision: arg("words"), variation: Number(arg("seed", "0")) })!;
    // --best: the ten seconds that show what the style is named for, near the drop unless another stretch shows it clearly better.
    let [a, b] = [from, to];
    if (has("best")) {
      const steps = preset.vfxStyle!.recipe.steps.filter((s) => s.role === "signature").map((s) => s.technique);
      const where = new Map(e.sources.map((s) => [s.slot, s]));
      const heavy = ["heavy", "extreme"].includes(String(preset.vfxStyle!.strength));
      const loudness = (x: number) => map.sections.reduce((n, s) => n + (s.arousal ?? 0.5) * Math.max(0, Math.min(x + to - from, s.endSec) - Math.max(x, s.startSec)), 0) / (to - from);
      const worth = (x: number) => steps.reduce((sum, id, k) => sum + Math.min(4, e.direction.edl.events.reduce((n, v) => n + (v.vfx ?? []).filter((u) => u.technique === id).slice(0, 1).reduce((m, u) => m + Math.max(0, Math.min(x + to - from, v.atSec + u.toSec) - Math.max(x, v.atSec + u.fromSec)), 0), 0)) * (k ? 0.5 : 1), 0)
        // A preview that opens on the effect is read at a glance; one that builds up to it is scrolled past.
        + (e.direction.edl.events.some((v) => (v.vfx ?? []).some((u) => steps.includes(u.technique) && v.atSec + u.fromSec < x + 0.8 && v.atSec + u.toSec > x + 0.9)) ? 4 : 0)
        // Heavy styles are shown on the loud part, cutting; quiet ones may breathe, but one long shot shows nothing.
        + Math.min(heavy ? 9 : 5, e.direction.edl.events.filter((v) => v.atSec >= x - 0.05 && v.atSec < x + to - from - 0.4).length) * 0.3
        + (heavy ? 2.5 * loudness(x) : 0)
        // The stretch with the shots that suit the style.
        + 3 * e.direction.edl.events.reduce((n, v) => {
            const over = Math.min(x + to - from, v.atSec + v.durSec) - Math.max(x, v.atSec);
            const s = where.get(v.slot);
            const l = s && looks.get(s.clipId);
            return over > 0 && l ? n + (over / (to - from)) * styleFit(l, s.fromSec + (v.inSec || 0), v.durSec, preset.vfxStyle!) : n;
          }, 0);
      let best = worth(from) + 0.8;
      for (let x = 0; x + (to - from) <= map.durationSec; x += bar) if (worth(x) > best) [a, best] = [x, worth(x)];
      b = a + (to - from);
    }
    const cut = sliceEdl(e.direction.edl, a, b);
    const problems = validateEdl(cut.edl, cut.edl.events.map((x) => ({ index: x.slot })) as never).filter((p) => p.kind === "error");
    const src = new Map(e.sources.map((s) => [s.slot, s]));
    const events = cut.edl.events.map((x) => ({ at: x.atSec, dur: x.durSec, clip: src.get(x.slot)?.clipId, vfx: (x.vfx ?? []).map((u) => `${u.id}@${u.intensity}`), join: x.vfxIn?.technique ?? x.transitionIn?.id, reason: x.reason }));
    writeFileSync(join(job, "plan.json"), JSON.stringify({ id, from: cut.t0, to: cut.t1, events, techniques: e.finish.techniques, cutaways: e.finish.broll?.cutaways, missing: e.finish.broll?.missing, couldNot: e.finish.vfx?.couldNot, moments: e.finish.moments, decisions: e.finish.vfx?.decisions, problems }, null, 1));
    console.log(`\n${id}: ${events.length} shots, ${events.reduce((a, x) => a + x.vfx.length, 0)} effects, joins ${events.filter((x) => x.join).length}`);
    for (const x of events) console.log(`  ${x.at.toFixed(2).padStart(6)} ${x.dur.toFixed(2)}s ${String(x.clip).padEnd(13)} ${x.join ? `[${x.join}] ` : ""}${x.vfx.join(" + ") || "clean"}`);
    for (const m of e.finish.moments ?? []) console.log(`  * ${m.atSec.toFixed(2)} ${m.technique} ${JSON.stringify(m.params)} ${m.pacing}: ${m.why}`);
    if (has("plan")) continue;
    const song = join(job, "song.wav");
    ff(["-ss", String(cut.t0), "-t", String(cut.t1 - cut.t0 + 0.4), "-i", arg("song"), "-ac", "2", "-ar", "44100", song]);
    const slots = Math.max(...cut.edl.events.map((x) => x.slot)) + 1;
    const sources = Array.from({ length: slots }, (_, k) => (src.has(k) ? { file: file(src.get(k)!.clipId), fromSec: src.get(k)!.fromSec, gain: 1, footage: true } : null));
    const r = await renderEdit({ edl: cut.edl, sources, coverage: coverageOf(e.plan.slots), soundtrack: song, dir: join(job, "work"), hd: has("hd") });
    writeFileSync(join(job, "result.json"), JSON.stringify(r, null, 1));
    ff(["-i", r.file, "-c", "copy", join(job, "edit.mp4")]);
    if (r.before) ff(["-i", r.before, "-c", "copy", join(job, "before.mp4")]);
    const v = r.vfx as { done?: number; swapped?: number; skipped?: number; failed?: number } | undefined;
    console.log(`  rendered in ${r.seconds.toFixed(0)}s: ${v?.done ?? 0} done, ${v?.swapped ?? 0} swapped, ${v?.skipped ?? 0} skipped, ${v?.failed ?? 0} failed${r.warnings.length ? ` · ${r.warnings.join(" · ")}` : ""}`);
    const pub = arg("publish");
    if (pub) {
      mkdirSync(pub, { recursive: true });
      ff(["-i", r.file, "-vf", "scale=832:-2", "-c:v", "libx264", "-preset", "slow", "-crf", "27", "-pix_fmt", "yuv420p", "-an", "-movflags", "+faststart", join(pub, `${id}.mp4`)]);
      // The still is the signature at work, on the longest shot that has it.
      const lead = preset.vfxStyle?.recipe.steps.find((s) => s.role === "signature")?.technique;
      const shows = cut.edl.events.filter((x) => (x.vfx ?? []).some((u) => u.technique === lead)).sort((x, y) => y.durSec - x.durSec)[0];
      const still = shows ? shows.atSec + shows.durSec * 0.5 : drop - cut.t0 + 0.35;
      ff(["-ss", String(Math.max(0, Math.min(still, cut.t1 - cut.t0 - 0.2))), "-i", r.file, "-frames:v", "1", "-vf", "scale=832:-2", "-quality", "78", join(pub, `${id}.webp`)]);
    }
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
