// Turn the render manifest into the module seed.ts reads, filling in what each
// picture is of. Run after render.
import fs from "node:fs/promises";
import path from "node:path";

import { SEED_PREFIX, seedStyleprints } from "../../src/lib/image-studio/styleprint/seed";
import { subjectsFor } from "./subjects";

interface Shot { src: string; tint: string; width: number; height: number; model: string; subject?: string }

const ROOT = path.resolve(import.meta.dirname, "../..");
const manifest = JSON.parse(await fs.readFile(path.join(ROOT, "docs/styleprint-gallery.json"), "utf8")) as Record<string, Shot[]>;
const byCategory = new Map(seedStyleprints().map((s) => [s.id.slice(SEED_PREFIX.length), s.category]));

const slugs = Object.keys(manifest).sort();
let pictures = 0;
const body = slugs
  .map((slug) => {
    const category = byCategory.get(slug);
    const subjects = category ? subjectsFor(category) : ["", "", ""];
    const shots = (manifest[slug] ?? []).filter(Boolean);
    pictures += shots.length;
    const lines = shots
      .map((s, i) => `    { subject: ${JSON.stringify(s.subject || subjects[i] || "")}, src: ${JSON.stringify(s.src)}, tint: ${JSON.stringify(s.tint)}, width: ${s.width}, height: ${s.height}, model: ${JSON.stringify(s.model)} },`)
      .join("\n");
    return `  ${JSON.stringify(slug)}: [\n${lines}\n  ],`;
  })
  .join("\n");

const out = `// ---------------------------------------------------------------------------
// The starter set's pictures — GENERATED, do not edit by hand.
//
// Every one was drawn free on the owner's own card by WanGP (Flux 2 Klein),
// from the style's own spec through the app's own render(), by
// tools/styleprint-gallery/render.ts. Re-run that, then rebuild this with
// tools/styleprint-gallery/wire.ts, to replace them.
//
// They are examples the app generated, not photographs of anything real, and
// every screen that shows one says so.
// ---------------------------------------------------------------------------

import type { StyleprintPreview } from "./types";

export const GALLERY: Record<string, StyleprintPreview[]> = {
${body}
};
`;
await fs.writeFile(path.join(ROOT, "src/lib/image-studio/styleprint/gallery.ts"), out);
console.log(`wired ${slugs.length} styles, ${pictures} pictures`);
