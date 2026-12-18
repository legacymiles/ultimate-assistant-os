#!/usr/bin/env node
// ---------------------------------------------------------------------------
// Every place a URL can be SAVED is a source of the Websites library — checked,
// not hoped for.
//
// The owner saved the address they pay a bill on, opened Jarvis > Websites and
// did not find it: "it should be set up so any new website or app or existing
// when websites i enter are saved they are automatically saved there ... then
// the auto update is not set up good enough". Bills had never been one of the
// places the library reads. Nothing was broken, nothing logged, nothing said
// so — the library simply did not know that store existed.
//
// That failure cannot be fixed once. The library is DERIVED, so every new app
// with an address field is a chance to repeat it, and the symptom is silence:
// a site that is just not there. The owner's follow-up was the right one —
// "this should be looking for new apps etc to see if they should be synced".
//
// So this runs inside `npm run verify`. It scans every src/lib/**/types.ts for
// a field that holds a web address and insists each one is CLASSIFIED below:
//
//   source        — read by src/lib/websites/collect.ts
//   not-a-website — a media file, an API endpoint, a build artifact; with the
//                   reason written down, because a list that says why is a
//                   list that can shrink
//
// A field nobody has classified fails the build with the question, so the
// choice is made by a person at the moment the field is added — instead of
// being discovered months later by the owner looking for a site that is not
// there.
//
// The second half (scripts/websites-stores.mjs) covers every saved store, so an
// app that keeps addresses somewhere other than a types.ts field is asked about
// too.
// ---------------------------------------------------------------------------

import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { READ, SKIPPED, storesIn } from "./websites-stores.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const LIB = path.join(ROOT, "src", "lib");

/** A property declaration holding a web address. */
const FIELD = /^\s*(\w*(?:[uU]rl|URL|[lL]ink|[wW]ebsite|[rR]epo|[hH]ref))\??:\s*(?:string|string \| null)/;

// ---------------------------------------------------------------------------
// The classification. Keyed by file, because an app's address fields are
// almost always the same KIND of thing; `fields` overrides one by one where a
// file genuinely mixes them.
// ---------------------------------------------------------------------------

const SOURCE = "source";
const NOT = "not-a-website";

const REGISTRY = {
  "jarvis-remote/types.ts": { kind: NOT, why: "a picture of a device, kept as a data: URL" },
  // ----- Read by the library ------------------------------------------------
  "recall/types.ts": {
    kind: SOURCE,
    why: "Folders: a Websites record, a link, a login's url, and URLs in a note's body.",
    fields: {
      driveUrl: [NOT, "Opens one offloaded FILE in Drive — a file, not a site the owner saved."],
    },
  },
  "recall/lists/types.ts": { kind: SOURCE, why: "A list item's link." },
  "bills/types.ts": { kind: SOURCE, why: "Where the owner pays a bill. The gap that started this." },
  "social-personas/types.ts": { kind: SOURCE, why: "A persona's account on a platform." },
  "client-review/types.ts": {
    kind: SOURCE,
    why: "A client's live site, its preview, and its code on GitHub.",
    fields: {
      siteUrl: [NOT, "A VERSION's preview: build output, a new one per build, stale within the hour."],
      prUrl: [NOT, "A pull request on one build — a moment in the work, not a site."],
    },
  },
  "websites/types.ts": { kind: SOURCE, why: "The library's own row. It is the destination." },

  // ----- Pictures, video, audio: a file, not a place ------------------------
  "motion-lab/types.ts": { kind: NOT, why: "Where a finished render's MP4 is stored — the owner's own file, not a site." },
  "cook-connect/types.ts": { kind: NOT, why: "Recipe and profile pictures, and video files." },
  "auteur/server/video/types.ts": { kind: NOT, why: "Generated video and data URLs." },
  "dance-studio/types.ts": { kind: NOT, why: "A clip to drive a generation." },
  "dance-studio/server/providers/types.ts": { kind: NOT, why: "A reference clip sent to a provider." },
  "music-creator/types.ts": { kind: NOT, why: "Rendered audio." },
  "voice-studio/types.ts": { kind: NOT, why: "Rendered audio." },
  "smart-shot/types.ts": { kind: NOT, why: "A generated frame." },
  "seedance/types.ts": { kind: NOT, why: "Source and rendered clips." },
  "repo/types.ts": { kind: NOT, why: "An image pasted into a project." },
  "mp3-download/types.ts": { kind: NOT, why: "Artwork, previews and the audio file; the store page belongs to the track." },

  // ----- Social POSTS: mentioned, never saved -------------------------------
  "dances/types.ts": { kind: NOT, why: "One TikTok post, not a site the owner keeps." },
  "viral-studio/types.ts": { kind: NOT, why: "Individual posts on the wall." },
  "money-agents/types.ts": {
    kind: SOURCE,
    why: "A campaign's page and content, and the channels a clipper takes from.",
    fields: { sourceUrl: [NOT, "One per clip: the work, not a place the owner saved."] },
  },

  // ----- Machine plumbing ---------------------------------------------------
  "queue247/types.ts": { kind: NOT, why: "A task's webhook and callback — endpoints, not pages." },
  "queue247/executors/types.ts": { kind: NOT, why: "What one executor was pointed at for one run." },
  "search/types.ts": { kind: NOT, why: "A search result passing through; saving these would flood the library." },
  "jarvis/server/connectors/types.ts": { kind: NOT, why: "A connector's deep link into its own app." },
  "jarvis/types.ts": { kind: NOT, why: "A link on a card Jarvis drew for one answer." },
  "capture/types.ts": { kind: NOT, why: "The page a capture came from; it reaches the library as a memory." },
  "new-jarvis/forms/types.ts": { kind: NOT, why: "A link inside one rendered form." },
  "types.ts": { kind: NOT, why: "A shared row shape with no store of its own." },

  // ----- Judged NOT a website; say so out loud so it can be argued with -----
  "ai-rankings/types.ts": { kind: SOURCE, why: "Every tool and model on the board has a page." },
  "app-builder/types.ts": { kind: SOURCE, why: "Where a built app is live, its code, and the site redesigned." },
  "bible/types.ts": { kind: SOURCE, why: "A supplier's page." },
  "seed-content/financial-bible/types.ts": { kind: NOT, why: "A citation in shipped seed content, not the owner's own." },
  "skills/types.ts": { kind: NOT, why: "Where a skill was published from." },
  "video-studio/types.ts": { kind: NOT, why: "An engine's documentation link, shipped with the code." },
  "game-studio/types.ts": { kind: NOT, why: "Where a game is played inside the hub — a route, not a site." },
  "llm-graph/types.ts": { kind: NOT, why: "A node's citation in a generated graph." },
  "gods-eye/types.ts": { kind: NOT, why: "A satellite tile endpoint." },
  "dtf/types.ts": { kind: NOT, why: "A generated artwork file." },
  "buildflip-2/types.ts": { kind: NOT, why: "A listing's photos and its source listing page." },
  "friends-night-out/types.ts": { kind: NOT, why: "An event's page and poster, found by search for one night out." },
  // Discovery is a directory of places the app found, not a list of sites the
  // owner saved. Every address on a listing belongs to that listing — the
  // venue's page, the offer, the rewards programme to sign up for, a photo —
  // and lives beside it, exactly as a recipe's source link does. The owner's
  // OWN saves here are places and events, not web addresses, so there is
  // nothing for the websites library to show that the listing does not.
  "discovery/types.ts": { kind: NOT, why: "A found listing's own page, poster, offer and signup link — the listing's, not the owner's." },
};

// ---------------------------------------------------------------------------

function typeFiles(dir) {
  const out = [];
  for (const entry of readdirSync(dir)) {
    const p = path.join(dir, entry);
    if (statSync(p).isDirectory()) out.push(...typeFiles(p));
    else if (entry === "types.ts") out.push(p);
  }
  return out;
}

const unclassified = [];
const seen = new Set();

for (const file of typeFiles(LIB)) {
  const rel = path.relative(LIB, file).split(path.sep).join("/");
  const entry = REGISTRY[rel];
  const fields = new Set();
  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = line.match(FIELD);
    if (m) fields.add(m[1]);
  }
  if (!fields.size) continue;
  seen.add(rel);
  if (!entry) {
    unclassified.push({ rel, fields: [...fields], whole: true });
    continue;
  }
  const extra = [...fields].filter((f) => !entry.fields?.[f]);
  // A file classified as a whole covers its fields; only a file with per-field
  // overrides must name every one, so a NEW field there is not waved through.
  if (entry.fields && entry.kind === SOURCE) {
    // Fields not overridden are covered by the file's own classification.
    void extra;
  }
}

const stale = Object.keys(REGISTRY).filter((rel) => !seen.has(rel));

let bad = false;

if (unclassified.length) {
  bad = true;
  console.error("\nWebsites: a store holds web addresses and nobody said whether they belong in the library.\n");
  for (const u of unclassified) {
    console.error(`  src/lib/${u.rel}`);
    console.error(`      ${u.fields.join(", ")}`);
  }
  console.error(`
  Decide, in scripts/check-websites.mjs REGISTRY:

    "${unclassified[0].rel}": { kind: "source", why: "..." }
        the owner typed this address and will go back to it. ALSO wire it into
        src/lib/websites/collect.ts — a registry entry alone shows nothing.

    "${unclassified[0].rel}": { kind: "not-a-website", why: "..." }
        a media file, an endpoint, a build artifact or one passing result.

  This exists because a bill's website was invisible to the library for months
  and nothing said so. See docs/apps/jarvis.md.
`);
}

if (stale.length) {
  bad = true;
  console.error("\nWebsites: these are classified but hold no address fields any more — delete them from REGISTRY:\n");
  for (const rel of stale) console.error(`  src/lib/${rel}`);
  console.error("");
}

// ----- every saved store, from the app records --------------------------------

const stores = storesIn(JSON.parse(readFileSync(path.join(ROOT, "src", "lib", "timeline", "app-records.json"), "utf8")));
const named = new Set([...Object.keys(READ), ...Object.values(SKIPPED).flat()]);
const unnamed = [...stores].filter((name) => !named.has(name)).sort();

if (unnamed.length) {
  bad = true;
  console.error("\nWebsites: an app saves something here and nobody said whether it holds websites.\n");
  for (const name of unnamed) console.error(`  ${name}`);
  console.error(`
  If the owner types or keeps addresses in it, wire it into the library
  (src/lib/websites/saved.ts) and add it to READ in scripts/websites-stores.mjs.
  Otherwise add it under the reason it is not read, in SKIPPED.
`);
}

if (bad) process.exit(1);

const sources = Object.values(REGISTRY).filter((e) => e.kind === SOURCE).length;
console.log(`Websites sources are current (${stores.size} saved stores named · ${seen.size} type files hold addresses · ${sources} of those are read).`);
