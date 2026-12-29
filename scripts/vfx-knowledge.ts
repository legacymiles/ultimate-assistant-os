// Writes docs/music-video-vfx.md: every professional technique, whether it works,
// the measurements its own code takes, the functions that draw it, and its limit.
// Read from the code, never typed:  npx vite-node --config vitest.config.ts scripts/vfx-knowledge.ts
import { writeFileSync } from "node:fs";
import { CAPABILITY, CRAFT, readsOf } from "../src/lib/seedance/vfx/craft";
import { FAMILY_NAME, TECHNIQUES, type TechniqueFamily } from "../src/lib/seedance/vfx/techniques";

const cell = (s: string) => s.replace(/\|/g, "/").replace(/\s+/g, " ").trim();
const n = (s: string) => TECHNIQUES.filter((t) => t.status === s).length;
const out = [
  "# Music Video Studio: professional VFX knowledge", "",
  "Made by `scripts/vfx-knowledge.ts` from the code. Do not edit by hand.", "",
  `${TECHNIQUES.length} techniques: **${n("works")} work**, **${n("partly")} work with a limit**, **${n("not-yet")} are not available** and are never picked.`, "",
];
for (const f of Object.keys(FAMILY_NAME) as TechniqueFamily[]) {
  const list = TECHNIQUES.filter((t) => t.family === f);
  if (!list.length) continue;
  out.push(`## ${FAMILY_NAME[f]}`, "", "| Technique | Status | Best footage | When | What it measures | Drawn by | Limit |", "|---|---|---|---|---|---|---|");
  for (const t of list) {
    const c = CRAFT[t.id];
    out.push(`| ${[t.name, { works: "Works", partly: "With a limit", "not-yet": "Not available" }[t.status], c?.footage ?? "", c?.time ?? "", readsOf(t).map((r) => CAPABILITY[r].name).join("; ") || "nothing", [...t.effects.map((e) => e.id), ...(t.joins ?? [])].map((x) => `\`${x}\``).join(", ") || "none", t.limit ?? ""].map(cell).join(" | ")} |`);
  }
  out.push("");
}
writeFileSync("docs/music-video-vfx.md", out.join("\n"));
console.log(`${TECHNIQUES.length} techniques written`);
