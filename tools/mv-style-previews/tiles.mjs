// Tile pictures for the Create page's Look and Cut tiles (and the old style
// picker), made from the same stills the hover previews use:
//   public/seedance/cuts/<style>.webp   512x640, from the style's still 1
//   public/seedance/looks/<look>.webp   400x400, from looks/<look>.png
// Never overwrites a picture that is already there (the eight originals were
// painted by hand). Run after draw.mjs:  node tools/mv-style-previews/tiles.mjs
import { existsSync, readdirSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const REPO = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const ROOT = process.argv.includes("--root") ? process.argv[process.argv.indexOf("--root") + 1] : "C:/dev/music-video-studio/style-previews";
const FF = process.env.FFMPEG_PATH || "ffmpeg";
const ff = (args) => {
  const r = spawnSync(FF, ["-v", "error", "-y", ...args], { encoding: "utf8" });
  if (r.status !== 0) throw new Error(r.stderr);
};
const crop = (src, out, w, h) =>
  ff(["-i", src, "-vf", `scale=${w}:${h}:force_original_aspect_ratio=increase,crop=${w}:${h}`, "-quality", "80", out]);

const made = [];
for (const d of readdirSync(ROOT, { withFileTypes: true })) {
  if (!d.isDirectory() || d.name.startsWith("_") || d.name === "looks") continue;
  const out = join(REPO, "public", "seedance", "cuts", `${d.name}.webp`);
  const src = join(ROOT, d.name, "1.png");
  if (existsSync(out) || !existsSync(src)) continue;
  crop(src, out, 512, 640);
  made.push(`cuts/${d.name}`);
}
const looks = join(ROOT, "looks");
if (existsSync(looks)) for (const f of readdirSync(looks)) {
  if (!f.endsWith(".png")) continue;
  const out = join(REPO, "public", "seedance", "looks", f.replace(/\.png$/, ".webp"));
  if (existsSync(out)) continue;
  crop(join(looks, f), out, 400, 400);
  made.push(`looks/${f}`);
}
console.log(made.length ? `made ${made.length}: ${made.join(", ")}` : "nothing new to make");
