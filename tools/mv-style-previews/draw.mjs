// Draw the preview stills for every director style (and the three new looks).
//   node tools/mv-style-previews/draw.mjs [--only id,id] [--root DIR]
// Skips anything already drawn, so it can be stopped and started again.
// Free: tools/jarvis-flow (gflow, stepping down to Flux 2 Klein on the owner's card).
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { LOOK_ART, STYLE_ART } from "./art.mjs";
import { drawWithWanGP } from "../jarvis-flow/flow-wangp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const arg = (n, d = "") => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : d; };
const ROOT = arg("root", "C:/dev/music-video-studio/style-previews");
const only = arg("only") ? new Set(arg("only").split(",")) : null;
// --engine flux draws straight on the owner's card (Flux 2 Klein) — run it next
// to the gflow run with --reverse and the two meet in the middle. A .lock file
// per image keeps them off each other's work.
const ENGINE = arg("engine", "gflow");
const REVERSE = process.argv.includes("--reverse");

// Through the running gflow service (127.0.0.1:3392) — it owns the browser and
// steps down to Flux 2 Klein by itself; a worktree has no browser of its own.
async function draw(prompt, out, ref) {
  if (existsSync(out) || existsSync(`${out}.lock`)) return true;
  writeFileSync(`${out}.lock`, ENGINE);
  try {
    return ENGINE === "flux" ? await drawFlux(prompt, out, ref) : await drawFlow(prompt, out, ref);
  } finally {
    rmSync(`${out}.lock`, { force: true });
  }
}

async function drawFlux(prompt, out, ref) {
  try {
    const refs = ref && existsSync(ref) ? [`data:image/png;base64,${readFileSync(ref).toString("base64")}`] : [];
    const img = await drawWithWanGP({ prompt: `${prompt}. 16:9 widescreen cinematic frame, no text, no watermark`, refs });
    writeFileSync(out, img.bytes ?? img.buffer ?? Buffer.from(img.base64 ?? "", "base64"));
    console.log(`${out} · Flux 2 Klein`);
    return true;
  } catch (e) {
    console.error(`nothing drawn for ${out}: ${e.message}`);
    return false;
  }
}

async function drawFlow(prompt, out, ref) {
  const body = { prompt: `${prompt}. 16:9 widescreen cinematic frame, no text, no watermark`, count: 1, model: "2.1" };
  if (ref && existsSync(ref)) body.refs = [`data:image/${ref.endsWith(".png") ? "png" : "jpeg"};base64,${readFileSync(ref).toString("base64")}`];
  for (let attempt = 0; attempt < 30; attempt++) {
    let res;
    try {
      res = await fetch("http://127.0.0.1:3392/draw", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    } catch (e) {
      console.error(`gflow not reachable: ${e.message}`);
      return false;
    }
    if (res.status === 429) { await new Promise((r) => setTimeout(r, 15000)); continue; }
    const data = await res.json().catch(() => ({}));
    const img = data.images?.[0]?.image;
    if (!img) { console.error(`nothing drawn for ${out}: ${res.status} ${data.error ?? (data.notes ?? []).join("; ")}`); return false; }
    const [, ext, b64] = img.match(/^data:image\/(\w+);base64,(.*)$/s) ?? [];
    writeFileSync(out, Buffer.from(b64, "base64"));
    console.log(`${out} · ${data.images[0].label}`);
    return true;
  }
  return false;
}

for (const [id, prompt] of Object.entries(LOOK_ART)) {
  if (only && !only.has(id)) continue;
  const dir = join(ROOT, "looks"); mkdirSync(dir, { recursive: true });
  await draw(prompt, join(dir, `${id}.png`));
}
const entries = Object.entries(STYLE_ART);
if (REVERSE) entries.reverse();
for (const [id, set] of entries) {
  if (only && !only.has(id)) continue;
  const dir = join(ROOT, id); mkdirSync(dir, { recursive: true });
  const first = join(dir, "1.png");
  await draw(set.performer, first);
  await draw(set.world, join(dir, "2.png"));
  await draw(set.moment, join(dir, "3.png"), first);
  console.log(`done ${id}`);
}
