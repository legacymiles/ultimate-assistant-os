// ---------------------------------------------------------------------------
// Draw the starter set's example pictures, free, on this PC.
//
// Every picture here is made by the app's OWN prompt builder from the style's
// OWN spec — render() and the flux2-klein model object, the same two things a
// visitor's generation goes through. Nothing is hand-picked, downloaded or
// stock: if a style's spec is weak, its pictures look weak, which is the
// feedback we want.
//
//   node tools/styleprint-gallery/out.mjs            # every style, skip done
//   node tools/styleprint-gallery/out.mjs --only a,b # just these slugs
//   node tools/styleprint-gallery/out.mjs --force    # redraw
//
// Writes public/styleprint/<slug>-<n>.webp and docs/styleprint-gallery.json,
// the manifest seed.ts reads its `examples` from.
// ---------------------------------------------------------------------------

import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

import { MODELS } from "../../src/lib/image-studio/styleprint/models";
import { render } from "../../src/lib/image-studio/styleprint/render";
import { seedStyleprints, SEED_PREFIX } from "../../src/lib/image-studio/styleprint/seed";
import { productionSubject } from "../../src/lib/image-studio/styleprint/seedProductions";
import { subjectsFor } from "./subjects";

const DRAWER = process.env.WANGP_IMAGE_URL || "http://127.0.0.1:3391";
const ROOT = path.resolve(import.meta.dirname, "../..");
const OUT = path.join(ROOT, "public", "styleprint");
const MANIFEST = path.join(ROOT, "docs", "styleprint-gallery.json");

interface Shot { subject?: string; src: string; tint: string; width: number; height: number; model: string }

const SIZES = [
  { w: 1024, h: 1280, out: 1024, q: 80 },
  { w: 896, h: 1120, out: 768, q: 76 },
  { w: 896, h: 1120, out: 768, q: 76 },
];

function seedFor(slug: string, i: number): number {
  return parseInt(createHash("sha1").update(`${slug}#${i}`).digest("hex").slice(0, 7), 16) % 2_000_000;
}

async function draw(prompt: string, negative: string, w: number, h: number, seed: number): Promise<string> {
  const res = await fetch(`${DRAWER}/generate`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ prompt, negative, width: w, height: h, steps: 4, seed }),
    signal: AbortSignal.timeout(10 * 60_000),
  });
  const body = (await res.json()) as { ok?: boolean; image?: string; error?: string };
  if (!res.ok || !body.ok || !body.image) throw new Error(body.error || `drawer said ${res.status}`);
  return body.image;
}

async function main() {
  const args = process.argv.slice(2);
  const force = args.includes("--force");
  const onlyArg = args.find((a) => a.startsWith("--only="));
  // --shots=1 draws just the card picture; the shipped starter set has three.
  const shotsArg = args.find((a) => a.startsWith("--shots="));
  const SHOTS = shotsArg ? Math.max(1, Math.min(3, Number(shotsArg.slice(8)) || 3)) : 3;
  const only = onlyArg ? new Set(onlyArg.slice(7).split(",").map((s) => s.trim())) : null;

  await fs.mkdir(OUT, { recursive: true });
  const model = MODELS.find((m) => m.id === "flux2-klein");
  if (!model) throw new Error("flux2-klein is not in models.ts");

  const health = await fetch(`${DRAWER}/health`).then((r) => r.json() as Promise<{ ok?: boolean; hasWanGP?: boolean }>).catch(() => null);
  if (!health?.ok || !health.hasWanGP) {
    console.error("The PC drawer is not up at " + DRAWER + ". Start WanGP in Pinokio first — nothing here falls back to a paid model.");
    process.exit(2);
  }

  let manifest: Record<string, Shot[]> = {};
  try { manifest = JSON.parse(await fs.readFile(MANIFEST, "utf8")) as Record<string, Shot[]>; } catch { /* first run */ }

  const styles = seedStyleprints().filter((s) => !only || only.has(s.id.slice(SEED_PREFIX.length)));
  console.log(`${styles.length} styles, ${SHOTS} picture(s) each, on ${model.name}.`);
  const started = Date.now();
  let drawn = 0;

  for (const style of styles) {
    const slug = style.id.slice(SEED_PREFIX.length);
    const subjects = subjectsFor(style.category);
    // A production draws its own card subject (a family for a family portrait).
    const own = productionSubject(slug);
    if (own) subjects[0] = own;
    const shots: Shot[] = manifest[slug] ?? [];
    for (let i = 0; i < SHOTS; i += 1) {
      const file = path.join(OUT, `${slug}-${i + 1}.webp`);
      const rel = `/styleprint/${slug}-${i + 1}.webp`;
      if (!force && shots[i]?.src === rel) {
        try { await fs.access(file); continue; } catch { /* file went missing: redraw */ }
      }
      const { prompt, negative } = render({ spec: style.spec, prompt: subjects[i], model });
      const size = SIZES[i];
      const t0 = Date.now();
      // Two goes, with a different seed the second time. One seed on one
      // prompt (lace-light-2) came back as something that was not a picture
      // every single run, while the same prompt at another seed drew fine —
      // so a redraw, not a retry of the identical request.
      let dataUrl = "";
      for (const attempt of [0, 1]) {
        try {
          dataUrl = await draw(prompt, negative, size.w, size.h, seedFor(slug, i) + attempt * 7919);
          if (/^data:image\//i.test(dataUrl)) break;
          dataUrl = "";
        } catch (err) {
          console.error(`  ! ${slug}-${i + 1}${attempt ? " (second try)" : ""}: ${(err as Error).message}`);
          dataUrl = "";
        }
      }
      if (!dataUrl) continue;
      // The drawer sometimes answers with something that is not a picture —
      // an error body, or a truncated one while the model is reloading. That
      // used to throw out of the loop and end a two-hour run on its first
      // style, so one bad answer now costs one picture and nothing else.
      const buf = Buffer.from(dataUrl.replace(/^data:image\/[a-z0-9.+-]+;base64,/i, ""), "base64");
      let made: { data: Buffer; info: { width: number; height: number } };
      let dominant: { r: number; g: number; b: number };
      try {
        made = await sharp(buf)
          .rotate()
          .resize({ width: size.out, height: Math.round((size.out * size.h) / size.w), fit: "inside", withoutEnlargement: true })
          .webp({ quality: size.q })
          .toBuffer({ resolveWithObject: true });
        dominant = (await sharp(made.data).stats()).dominant;
      } catch (err) {
        console.error(`  ! ${slug}-${i + 1}: not a picture (${(err as Error).message.slice(0, 60)})`);
        continue;
      }
      await fs.writeFile(file, made.data);
      shots[i] = {
        subject: subjects[i],
        src: rel,
        tint: `rgb(${dominant.r} ${dominant.g} ${dominant.b})`,
        width: made.info.width,
        height: made.info.height,
        model: model.id,
      };
      drawn += 1;
      console.log(`  ${slug}-${i + 1}  ${Math.round((Date.now() - t0) / 1000)}s  ${Math.round(made.data.length / 1024)}KB`);
    }
    manifest[slug] = shots;
    await fs.writeFile(MANIFEST, `${JSON.stringify(manifest, null, 2)}\n`);
  }

  const mins = Math.round((Date.now() - started) / 60_000);
  console.log(`\n${drawn} pictures drawn in ${mins} min. Manifest: ${path.relative(ROOT, MANIFEST)}`);
}

main().catch((err) => { console.error(err); process.exit(1); });
