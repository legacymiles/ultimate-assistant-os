#!/usr/bin/env node
// ---------------------------------------------------------------------------
// God's Army → its own repository.
//
// God's Army is built and play-tested inside the hub (Game Studio, the game-qa
// playtests), but it belongs to the client, Willie, and lives at its own
// address. This writes the standalone app — the hub's game code, unchanged
// except for its paths, plus a small shell (login, session, config) from
// ./template — into a folder that is its own git repo:
//
//   node tools/client-export/gods-army/export.mjs <repo folder>
//
// Then, in that folder: commit, push, `npm run deploy`. Run it again after any
// change to the game in the hub. It never touches the folder's .git,
// node_modules or env files.
// ---------------------------------------------------------------------------

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const HUB = path.resolve(HERE, "../../..");
const out = process.argv[2];
if (!out) {
  console.error("usage: node export.mjs <repo folder>");
  process.exit(1);
}
const OUT = path.resolve(out);
fs.mkdirSync(OUT, { recursive: true });

// Fresh copies of everything this script owns; keep git, installs and secrets.
for (const d of ["src", "public", "docs"]) fs.rmSync(path.join(OUT, d), { recursive: true, force: true });

const copy = (from, to = from) => {
  const src = path.join(HUB, from);
  if (!fs.existsSync(src)) throw new Error(`missing in the hub: ${from}`);
  fs.cpSync(src, path.join(OUT, to), { recursive: true });
};

// The game.
copy("src/components/gods-army");
copy("src/lib/gods-army");
copy("src/app/api/gods-army");
copy("src/app/apps/gods-army/page.tsx", "src/app/page.tsx");
copy("src/app/apps/gods-army/GodsArmyClient.tsx", "src/app/GodsArmyClient.tsx");

// The few shared pieces it borrows.
for (const f of [
  "src/lib/supabase/config.ts",
  "src/lib/supabase/server.ts",
  "src/lib/supabase/client.ts",
  "src/lib/sync/identity.ts",
  "src/lib/sync/appState.ts",
  "src/lib/game-studio/types.ts",
  "src/lib/game-studio/scorecard.ts",
  "src/components/ui/number-ticker.tsx",
  "src/components/ui/border-beam.tsx",
]) copy(f);

// Assets: every model, map and sky, and the three faces the HUD uses.
copy("public/game-studio/assets");
for (const f of ["chakra-petch-500", "chakra-petch-600", "chakra-petch-700", "archivo-black-400", "geist-mono-variable"]) {
  copy(`public/fonts/${f}.woff2`);
}

// The brief and the record, so the client has the idea it was built from.
fs.mkdirSync(path.join(OUT, "docs"), { recursive: true });
copy("docs/apps/gods-army.md", "docs/build-record.md");
const brief = "src/lib/game-studio/projects/gods-army";
if (fs.existsSync(path.join(HUB, brief, "references.md"))) copy(`${brief}/references.md`, "docs/original-brief.md");

// The shell: login, session, config, README. Written last, so it wins.
fs.cpSync(path.join(HERE, "template"), OUT, { recursive: true });

// The game lives at "/" here, not "/apps/gods-army".
let patched = 0;
const walk = (dir) => {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p);
    else if (/\.(ts|tsx)$/.test(e.name)) {
      const before = fs.readFileSync(p, "utf8");
      const after = before
        .replaceAll("/login?next=/apps/gods-army", "/login?next=/")
        .replaceAll("/apps/gods-army?", "/?")
        .replace(/\/apps\/gods-army(?=[`"'<\s])/g, "/");
      if (after !== before) {
        fs.writeFileSync(p, after);
        patched++;
      }
    }
  }
};
walk(path.join(OUT, "src"));

console.log(`Exported God's Army to ${OUT} (${patched} files re-pathed).`);
