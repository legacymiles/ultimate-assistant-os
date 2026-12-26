#!/usr/bin/env node
// ---------------------------------------------------------------------------
// Every picture, sound, clip and file reaches a model that can read it.
//
// The owner's ask (2026-12-26): "i just gave a image to styleprint so we have
// to make a global agent md rule that make sure any app and all apps get images
// correctly. even if there is no harness to switch models."
//
// THE SECOND HALF IS THE WHOLE POINT. Most apps here have no model picker. The
// app names one model, or none, and whatever it names has to still work when
// the person drops a photo on it. That only happens in ONE place — aiFetch
// (src/lib/ai/provider.ts) — which reads what the body carries (models.ts
// mediaIn), puts a free reader that can SEE in front of whatever the app asked
// for (assigned.ts VISION_MODEL / AUDIO_MODEL), drops models that cannot read
// it, and retries down a chain when one refuses.
//
// A bare `fetch` to a provider skips all of it. The app looks fine in review,
// works on the model it was written against, and fails the day that model is
// busy, retires, or has its vision endpoint 503 — which is not hypothetical:
// on 2026-12-26 NVIDIA's free vision endpoint answered every image request with
// "content safety screening is temporarily unavailable", and every image call
// in this hub survived it only because aiFetch moved them down the chain.
//
// Three rules:
//
//   1  A FILE THAT SENDS MEDIA GOES THROUGH A DOOR. If a file builds an
//      image_url / input_audio / video_url / file part, it must reach a
//      provider through aiFetch or a listed helper, never a URL of its own.
//   2  THE PINS STAY PINNED. VISION_MODEL and AUDIO_MODEL must be in PINNED,
//      and each must actually claim the modality it is pinned for.
//   3  NO SECOND COPY OF A PIN. A file may MENTION a pinned id in a list of
//      many models (a menu, seed data, a ladder of readers) — that is a label.
//      What it may not do is declare its own one-value constant for it, because
//      that is a second source of truth, and the day VISION_MODEL moves the copy
//      silently does not.
//
// Every exception is listed WITH ITS REASON. A list that says why can shrink.
// ---------------------------------------------------------------------------

import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SRC = path.join(ROOT, "src");

/** The door. Everything that sends media to a model goes through it. */
const DOOR = "src/lib/ai/provider.ts";

/** Helpers that are themselves built on aiFetch, so going through them counts. */
const DOORWAYS = [
  "aiFetch",
  // src/lib/image-studio/server.ts chat() — one aiFetch call, used by Inspire and Styleprint.
  "from \"@/lib/image-studio/server\"",
  "from \"../../server\"",
  "from \"./server\"",
  // The browser-side doors; both end at a route that uses aiFetch.
  "askBrain",
  "askJarvis",
  // Drawing, not reading: docs/images.md routes these to the owner's own machines.
  "drawOnMyPc",
];

/** A provider's chat endpoint, called by hand. */
const RAW_PROVIDER =
  /https?:\/\/(openrouter\.ai\/api|ai-gateway\.vercel\.sh|api\.openai\.com|api\.anthropic\.com|generativelanguage\.googleapis\.com|api\.orcarouter)/;

/** What a body carries when it carries media. */
const MEDIA_PART = /["']?(image_url|input_audio|video_url)["']?\s*:|type:\s*["'](image_url|input_audio|video_url|file)["']/;

/** Rule 1 — files that send media their own way, and why that is allowed. */
const MAY_SEND_MEDIA_ITSELF = {
  "src/lib/ai/provider.ts": "IS the door.",
  "src/lib/ai/models.ts": "Reads what a body carries; sends nothing.",
  "src/lib/ai/router.ts": "Decides where it goes; sends nothing.",
  "src/lib/ai/assigned.ts": "Names the pins; sends nothing.",
  "src/lib/auteur/server/video/minimax.ts":
    "A video GENERATOR's own API, not a chat completion. Swapping its model would return words instead of a clip.",
  "src/lib/new-jarvis/drawImage.ts": "Drawing, not reading — goes to the owner's own machine (docs/images.md).",
  "src/lib/social-personas/server/publish.ts": "Posts a finished picture to Instagram/Facebook. No model.",
  "src/lib/social-personas/server/connectors.ts": "Reads a persona's inbox. No model.",
};

/** Rule 3 — who may keep their own one-value constant for a pinned reader, and why. */
const MAY_COPY_A_PIN = {
  "src/lib/ai/assigned.ts": "IS the table.",
  "src/lib/ai/models.ts": "Re-exports it, so there is still one copy.",
  "src/lib/ai/router.ts": "The free rungs of the ladder ARE the pins; the ids are named so the two agree.",
  "src/lib/ai/decisions.ts": "The free decider is the same model, named as a decider.",
  "src/lib/jarvis-brain/ladder.ts":
    "FREE_BRAIN_MODEL is the brain ladder's floor. It happens to be the same model today and is a different job — worth importing; not worth changing blind.",
  "src/lib/social-import/understand.ts":
    "VIDEO_MODEL / PERCEPTION_MODEL are env-overridable per install, so the literal is the DEFAULT rather than a copy of the pin.",
  "src/lib/image-studio/styleprint/brains.ts":
    "FREE_READER names the rung in Styleprint's own brain menu, which the owner can pick from by hand.",
};

const files = [];
(function walk(dir) {
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) walk(full);
    else if (/\.(ts|tsx)$/.test(entry) && !/\.test\.tsx?$/.test(entry)) files.push(full);
  }
})(SRC);

const rel = (f) => path.relative(ROOT, f).replace(/\\/g, "/");
const problems = [];

for (const full of files) {
  const name = rel(full);
  const text = readFileSync(full, "utf8");

  // Rule 1 — media out through a door, or not at all.
  if (MEDIA_PART.test(text) && RAW_PROVIDER.test(text) && !MAY_SEND_MEDIA_ITSELF[name]) {
    problems.push({
      file: name,
      what: "sends a picture, sound or file straight to a provider instead of through aiFetch",
      fix: `Send the body with aiFetch from ${DOOR}. It puts a free reader that can actually SEE in front of whatever model this app named, drops models that cannot read the request, and retries when one refuses — none of which happens on a bare fetch. If this call is NOT a chat completion (a video generator's own API, a post to a social network), add it to MAY_SEND_MEDIA_ITSELF in scripts/check-images.mjs with the reason.`,
    });
  }
}

// Rule 2 — the pins are still pinned, and still claim what they are pinned for.
const assigned = readFileSync(path.join(SRC, "lib/ai/assigned.ts"), "utf8");
const idOf = (constName) => (assigned.match(new RegExp(`export const ${constName} = "([^"]+)"`)) ?? [])[1] ?? "";
const VISION = idOf("VISION_MODEL");
const AUDIO = idOf("AUDIO_MODEL");
const pinTable = (assigned.match(/export const PINNED[^=]*=\s*\[([\s\S]*?)\n\];/) ?? [])[1] ?? "";
// The table names the CONSTANTS (`{ model: VISION_MODEL, … }`), which is the
// point — one copy of each id. So a row is found by constant name, not by the
// id string; looking for the string found nothing and reported both pins
// missing, which is exactly the false alarm a gate must not raise.
const pinRow = (constName) => (pinTable.match(new RegExp(`\\{[^}]*\\b${constName}\\b[^}]*\\}`)) ?? [])[0] ?? "";

for (const [what, id, mustRead] of [
  ["VISION_MODEL", VISION, "image"],
  ["AUDIO_MODEL", AUDIO, "audio"],
]) {
  if (!id) {
    problems.push({ file: "src/lib/ai/assigned.ts", what: `has no ${what}`, fix: "Every hub call that carries media starts at a pinned reader. Name one." });
    continue;
  }
  const row = pinRow(what);
  if (!row) {
    problems.push({
      file: "src/lib/ai/assigned.ts",
      what: `${what} (${id}) is not in PINNED`,
      fix: "pinnedReader() reads PINNED. A reader named but not pinned is never put in front of anything — which is the bug this check exists for.",
    });
  } else if (!row.includes(`"${mustRead}"`)) {
    problems.push({
      file: "src/lib/ai/assigned.ts",
      what: `${what} is pinned for ${mustRead} but its PINNED row does not list "${mustRead}"`,
      fix: `Add "${mustRead}" to its reads, or pin a model that really takes it. A pin that cannot read what it is pinned for sends every one of those calls to a refusal.`,
    });
  }
}

// Rule 3 — one pin table.
for (const full of files) {
  const name = rel(full);
  if (MAY_COPY_A_PIN[name]) continue;
  const text = readFileSync(full, "utf8");
  for (const id of [VISION, AUDIO]) {
    if (!id) continue;
    // `const SOMETHING = "<the pinned id>"` — one name, one value. A mention
    // inside an array of several models is a menu, not a second truth.
    const copy = new RegExp(`const\\s+[A-Za-z0-9_$]+(?::[^=]*)?\\s*=\\s*["']${id.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}["']`);
    if (copy.test(text)) {
      problems.push({
        file: name,
        what: `keeps its own constant for the pinned reader "${id}"`,
        fix: "Import VISION_MODEL / AUDIO_MODEL from src/lib/ai/assigned.ts instead. Two copies is how the Router page ends up showing a model the router stopped using. If this constant is a DIFFERENT job that happens to use the same model today, add it to MAY_COPY_A_PIN in scripts/check-images.mjs with the reason.",
      });
    }
  }
}

if (problems.length) {
  console.error(`Images: ${problems.length} place(s) where media could reach a model that cannot read it.\n`);
  for (const p of problems) {
    console.error(`  ${p.file}`);
    console.error(`    ${p.what}`);
    console.error(`    fix: ${p.fix}\n`);
  }
  console.error("Why this is a gate: most apps here have no model picker, so the only thing standing");
  console.error("between a dropped photo and a refusal is aiFetch putting a reader in front of it.");
  console.error("See AGENTS.md §10.");
  process.exit(1);
}

console.log(
  `Images: media always goes through aiFetch (${Object.keys(MAY_SEND_MEDIA_ITSELF).length} named exceptions); ${VISION} and ${AUDIO} are pinned and can read what they are pinned for (${Object.keys(MAY_COPY_A_PIN).length} files keep their own copy of an id, each with a reason).`,
);
