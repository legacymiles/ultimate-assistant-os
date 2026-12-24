// ---------------------------------------------------------------------------
// The house standard's floor, made mechanical.
//
//   node scripts/check-look.mjs           # check
//   node scripts/check-look.mjs --list    # print the current state of every folder
//
// Why this exists: the look rules were written down in CLAUDE.md, repeated in
// AGENTS.md §8, and skipped anyway — dozens of times, each one ending with the
// owner saying "another boring black page". Prose did not hold. This does.
//
// The floor is two markers per app:
//
//   data-standout   the ONE thing on the screen that is unmistakably designed
//   data-component  a real sourced component (Magic UI, Aceternity, React
//                   Bits, 21st.dev) — not a div someone styled
//
// Neither proves good taste. Both are impossible to have by accident, which is
// the point: an agent that inherited #0a0b0f and a card grid without choosing
// anything will not have written either of them.
//
// LEGACY below is every component folder that already failed on the day this
// check was added. They are exempt until touched — rebuild one and take it off
// the list. The list only ever gets shorter.
// ---------------------------------------------------------------------------

import { readdirSync, readFileSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const COMPONENTS = join(root, "src", "components");

/**
 * Folders that predate the check. Exempt until someone works on them; a
 * rebuilt app comes off this list in the same commit that rebuilds it.
 *
 * Do not add to this list. There is no case where a new app belongs on it.
 */
const LEGACY = new Set([
  "aceternity",
  "ai-live-studio",
  "ai-rankings",
  "app-builder",
  "bible",
  "birthdays",
  "blueprint",
  "buildflip-2",
  "calculator",
  "client-review",
  "contradicting",
  "dances",
  "dtf",
  "dump-finder",
  "ea",
  "ea-replay",
  "ea-world",
  "find-my-life",
  "friends-night-out",
  "game-creator",
  "gods-eye",
  "hub",
  "iphone-hub",
  "iphone-notes",
  "item-storm-arena",
  "jarvis-audio-studio",
  "jarvis-chat",
  "kart",
  "magicui",
  "mockup",
  "modals",
  "money-agents",
  "mp3-download",
  "music-classified",
  "music-creator",
  "new-dashboard",
  "profile",
  "profiles",
  "queue247",
  "realtime-lucy",
  "redesigner",
  "reveal",
  "search-infra",
  "skills",
  "slippery",
  "smart-shot",
  "social-personas",
  "stdsafe",
  "studio-home",
  "studio3d",
  "text-inbox",
  "timeline-lab",
  "trading-agent",
  "trading-studio",
  "video-studio",
  "viral-studio",
  "voice",
  "youtube-videos",
]);

/** Shared furniture, not an app screen: nothing to hold to the floor. */
// "chat-shell" is the one shared composer every chat mounts. It is furniture,
// like "ui" above: it has no page of its own to carry a standout, and the
// screen that mounts it carries one already.
// "site-errors" is the Broken-right-now feed: a strip other screens mount
// (Self-Improving Apps, Jarvis's Site errors), never a screen of its own, so
// it carries no standout — the screen around it does.
const NOT_A_SCREEN = new Set(["ui", "icons", "providers", "shared", "chat-shell", "site-errors"]);

const read = (p) => { try { return readFileSync(p, "utf8"); } catch { return ""; } };

function filesUnder(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...filesUnder(p));
    else if (/\.(tsx|jsx)$/.test(name)) out.push(p);
  }
  return out;
}

const results = [];
for (const name of readdirSync(COMPONENTS)) {
  const dir = join(COMPONENTS, name);
  if (!statSync(dir).isDirectory() || NOT_A_SCREEN.has(name)) continue;
  const files = filesUnder(dir);
  // A folder of helpers with no component of its own is not a screen.
  if (files.length === 0) continue;
  const text = files.map(read).join("\n");
  results.push({
    name,
    standout: text.includes("data-standout"),
    component: text.includes("data-component"),
    legacy: LEGACY.has(name),
  });
}

const failing = results.filter((r) => !r.legacy && !(r.standout && r.component));

if (process.argv.includes("--list")) {
  for (const r of results.sort((a, b) => a.name.localeCompare(b.name))) {
    const mark = r.standout && r.component ? "ok     " : r.legacy ? "legacy " : "FAIL   ";
    console.log(`${mark} ${r.name}${r.standout ? "" : "  (no data-standout)"}${r.component ? "" : "  (no data-component)"}`);
  }
  process.exit(0);
}

if (failing.length) {
  console.error("");
  console.error("The look gate (AGENTS.md §8) fails for:");
  for (const r of failing) {
    const missing = [!r.standout && "data-standout", !r.component && "a real data-component"]
      .filter(Boolean).join(" and ");
    console.error(`  src/components/${r.name}/ — missing ${missing}`);
  }
  console.error("");
  console.error("Every app screen needs ONE standout and ONE real sourced component.");
  console.error("Search the shadcn and Magic UI registries before writing layout code;");
  console.error("src/components/ui/ already holds several that are vendored and free.");
  console.error("");
  console.error("If this folder is not an app screen, add it to NOT_A_SCREEN in this script.");
  console.error("Do NOT add it to LEGACY — that list only gets shorter.");
  process.exit(1);
}

const held = results.filter((r) => !r.legacy).length;
const waiting = results.filter((r) => r.legacy).length;
console.log(
  `Look gate: ${held} app screen(s) hold the floor` +
  (waiting ? `, ${waiting} legacy folder(s) exempt until touched.` : "."),
);
