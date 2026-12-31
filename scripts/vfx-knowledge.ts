// Writes docs/music-video-vfx.md: every professional technique, whether it works,
// the measurements its own code takes, the functions that draw it, and its limit.
// Read from the code, never typed:  npx vite-node --config vitest.config.ts scripts/vfx-knowledge.ts
import { writeFileSync } from "node:fs";
import { CAPABILITY, CRAFT, readsOf } from "../src/lib/seedance/vfx/craft";
import { libraryCount, TECHNIQUE_LIBRARY, TRANSITIONS_66, type LibraryEntry } from "../src/lib/seedance/vfx/library";
import { VFX_STYLES } from "../src/lib/seedance/vfx/styles";
import { FAMILY_NAME, TECHNIQUES, techniqueById, type TechniqueFamily } from "../src/lib/seedance/vfx/techniques";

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
const SAYS = { built: "Built", nearest: "Nearest thing", missing: "Not possible here" };
const row = (x: LibraryEntry, i?: number) => `| ${[...(i === undefined ? [] : [String(i + 1)]), x.name, SAYS[x.state], x.use.map((id) => techniqueById(id)!.name).join(", ") || "none", x.note ?? ""].map(cell).join(" | ")} |`;
const c66 = libraryCount(TRANSITIONS_66);
out.push("## The owner's standing library", "", `The 66 transitions they asked to keep: **${c66.built} built**, **${c66.nearest} covered by the nearest thing**. From \`src/lib/seedance/vfx/library.ts\`; their own words are in \`skills/music-video-vfx/references/owner-library.md\`.`, "", "| # | Transition | State | Done with | Note |", "|---|---|---|---|---|", ...TRANSITIONS_66.map((x, i) => row(x, i)), "");
for (const g of TECHNIQUE_LIBRARY) out.push(`### ${g.group}`, "", "| Technique | State | Done with | Note |", "|---|---|---|---|", ...g.items.map((x) => row(x)), "");
out.push("## Which style crosses with what", "", "| Style | Transitions it reaches for, first choice first |", "|---|---|", ...VFX_STYLES.map((s) => `| ${s.name} | ${s.vfxStyle!.recipe.joins.map((id) => techniqueById(id)!.name).join(", ")} |`), "");
writeFileSync("docs/music-video-vfx.md", out.join("\n"));
console.log(`${TECHNIQUES.length} techniques written`);
