#!/usr/bin/env node
// brief.mjs -- the design brief, checked by a machine before any screen is drawn.
//
// The owner, 2026-12-26: "they need personality … its not using new, cool or
// unique components like dropdowns … every website has the same boring look
// with big blocks and tiles … it shouldnt have the exact same layout as before
// just square boring blocks with a new background color … it has to think of
// which design skills will be best for the users request."
//
// Measured that day: house-standard §2e (the Surprise Engine) had been in force
// for three days and the design bank held ONE line. The rule was prose. So:
//
//   node brief.mjs <brief.json>      check it; on pass, record it (the gate reads
//                                    the record) and add a line to the design bank
//   node brief.mjs --example         print a filled-in brief to copy
//   node brief.mjs --grammar         print the layouts, leads and component jobs
//
//   node brief.mjs --start "<the owner's words>" [--kind <id>] [--dir design]
//                                    THE FAST WAY IN: works out what kind of site it is, photographs
//                                    real sites of that kind and writes a half-filled brief
//   node brief.mjs --kinds           the kinds of site and what each must have
//
// Purpose comes first since 2026-12-30. The owner: "it makes it cool but doesnt consider what the
// website is actually for ... i just asked for a emailing categorization app and i said make it cool
// it made it like a paper island ... its a time and place for things. not childish". This file used to
// DEMAND a metaphor world for every site, which is exactly how an email app became a wallet. Now it
// demands the job, the screens that kind of site needs, and sites like it that were really looked at;
// a prop world is refused where people come to work.
//
// The mockup gate will not let a page, component or stylesheet be written until
// (1) a design lead skill was really invoked in this session, (2) a brief naming
// that skill passed here, and (3) the boards were delivered.

import fs from "node:fs";
import path from "node:path";
import { homedir } from "node:os";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const STATE_DIR = process.env.MOCKUP_GATE_STATE || path.join(homedir(), ".claude", "state", "mockup-gate");
const BRIEFS = path.join(STATE_DIR, "briefs.jsonl");
const BANK = process.env.DESIGN_BANK || path.join(homedir(), ".claude", "aios", "design-bank.md");

export function loadGrammar(file = path.join(HERE, "grammar.json")) {
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

export function loadKinds(file = path.join(HERE, "kinds.json")) {
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

/** The kinds of site a request sounds like, best first. */
export function detectKinds(request, K = loadKinds()) {
  return Object.entries(K.kinds)
    .map(([id, k]) => ({ id, hits: new Set((String(request || "").toLowerCase().match(new RegExp(k.match, "g")) || [])).size }))
    .filter((x) => x.hits)
    .sort((a, b) => b.hits - a.hits)
    .map((x) => x.id);
}

const words = (s) => String(s || "").toLowerCase().match(/[a-z0-9]+/g) || [];
const norm = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/** Two axis values are "the same" when they share half their words. */
export function similar(a, b) {
  const A = new Set(words(a).filter((w) => w.length > 2));
  const B = new Set(words(b).filter((w) => w.length > 2));
  if (!A.size || !B.size) return false;
  let both = 0;
  for (const w of A) if (B.has(w)) both++;
  return both / Math.min(A.size, B.size) >= 0.5;
}

export const AXES = ["ground", "palette", "type", "layout", "hero", "signature", "imagery", "motion"];

/** The last rows of the design bank, as axis objects. */
export function bankRows(md) {
  const rows = [];
  for (const line of String(md || "").split(/\r?\n/)) {
    if (!/^\|\s*\d{4}-\d{2}-\d{2}/.test(line)) continue;
    const c = line.split("|").slice(1, -1).map((x) => x.trim());
    if (c.length < 10) continue;
    const [date, app, ground, palette, type, layout, hero, signature, imagery, motion] = c;
    rows.push({ date, app, ground, palette, type, layout, hero, signature, imagery, motion });
  }
  return rows;
}

/**
 * Pure: every reason this brief fails. Empty array = pass.
 * ctx.kinds is kinds.json; ctx.studied(url) says whether study.mjs really photographed that page.
 */
export function checkBrief(b, g, recent = [], ctx = {}) {
  const K = ctx.kinds || loadKinds();
  const wasStudied = ctx.studied || (() => true);
  const fail = [];
  if (!b || typeof b !== "object") return ["the brief is not a JSON object"];
  if (!String(b.app || "").trim()) fail.push("app: name the app or site");

  // 0. What the site is FOR. Everything below serves this.
  const u = b.purpose || {};
  const kind = K.kinds[u.kind];
  const strict = kind?.concept === "none";
  if (!kind) fail.push(`purpose.kind: what kind of site is this? One of: ${Object.keys(K.kinds).join(", ")}`);
  if (words(u.said).length < 5 || !norm(b.request).includes(norm(u.said)))
    fail.push("purpose.said: copy the owner's exact words (five or more, from request) that say what this app does - build that, not the nearest famous app");
  if (words(u.not).length < 5) fail.push("purpose.not: the well-known app this could be mistaken for, and how this one differs (an app that organises email ADDRESSES came back as an inbox)");
  if (String(u.job || "").trim().startsWith("?") || words(u.job).length < 6) fail.push("purpose.job: what a person comes here to get done, in one plain sentence");
  if (words(u.first_screen).length < 8) fail.push("purpose.first_screen: what is on the first screen and what can be done there, so a stranger knows what this is in five seconds");
  if (kind) {
    const open = Object.entries(kind.needs).filter(([id]) => { const v = String(u.needs?.[id] || ""); return v.trim().startsWith("?") || words(v).length < 4; });
    if (open.length) fail.push(`purpose.needs: say where each lives (or "left out: why") - ${open.map(([id, what]) => `${id} (${what})`).join("; ")}`);
  }
  if (!K.levels[b.level]) fail.push(`level: one of ${Object.keys(K.levels).join(", ")}`);

  // 0b. Sites like this one, really looked at, before the first concept.
  const seen = (Array.isArray(b.study) ? b.study : []).filter((x) => x?.url);
  if (seen.length < 3) fail.push("study: at least three real sites of this kind, each {url, feel, took} - node study.mjs --kind <kind> --dir <dir>, then LOOK at contact.jpg");
  const unseen = seen.filter((x) => !wasStudied(x.url));
  if (unseen.length) fail.push(`study: ${unseen.map((x) => x.url).join(", ")} was never photographed - run study.mjs on it; a site from memory does not count`);
  const thin = seen.filter((x) => words(x.feel).length < 3 || words(x.took).length < 5);
  if (thin.length) fail.push(`study: ${thin.map((x) => x.url).join(", ")} - say how it feels and what this build takes from it (layout, pace, type, a control)`);

  // 1. Personality, inside that purpose.
  const p = b.personality || {};
  if (words(p.for).length < 3) fail.push("personality.for: who it is for, in a few words (e.g. 'creators filming daily shorts')");
  const feel = (Array.isArray(p.feeling) ? p.feeling : String(p.feeling || "").split(/[,;/]+/)).map((x) => String(x).trim()).filter(Boolean);
  if (feel.length < 3) fail.push("personality.feeling: three words for how it should FEEL");
  const bland = feel.filter((f) => g.bland_feelings.includes(f.toLowerCase()));
  if (feel.length >= 3 && feel.length - bland.length < (strict ? 1 : 2))
    fail.push(`personality.feeling: ${bland.join(", ")} describe every website ever made - add words that only fit this one`);
  if (words(p.voice).length < 3) fail.push("personality.voice: how the copy talks, in the words its users already use");

  // A concept world is a choice, not a duty, and it needs the owner's word where people come to work.
  const concept = String(p.concept || p.metaphor || "").trim();
  const asked = words(p.asked).length >= 2 && norm(b.request).includes(norm(p.asked));
  if (concept && strict && !asked)
    fail.push(`personality.concept: "${concept}" - a ${u.kind} site gets no prop world. The product is the look. (Only if the owner asked for it: personality.asked = their exact words from the request)`);
  if (concept && kind?.concept === "accent" && words(p.concept_why).length < 8)
    fail.push("personality.concept_why: how this idea makes the job easier or clearer, not just different - or drop the concept");
  if (kind && kind.concept !== "full" && !asked) {
    const said = [concept, b.signature, ...Object.values(b.axes || {})].join(" ").toLowerCase();
    const props = K.prop_words.filter((w) => new RegExp(`\\b${w}s?\\b`).test(said));
    if (props.length) fail.push(`props: ${props.join(", ")} - the owner calls this childish. For ${u.kind}: ${kind.wrong}`);
  }

  // 2. The design skill, chosen for this request.
  const lead = String(b.lead?.skill || "").trim();
  if (!lead) fail.push("lead.skill: name the design skill that leads this build");
  else if (!g.leads[lead]) fail.push(`lead.skill: "${lead}" is not a design lead. Pick one of: ${Object.keys(g.leads).filter((k) => !/alias/.test(g.leads[k])).join(", ")}`);
  if (words(b.lead?.why).length < 6) fail.push("lead.why: one sentence on why THIS skill fits THIS request");

  // 3. Layout: not the tile grid, and not the last build's.
  const layout = String(b.layout || "").trim();
  const custom = /^custom:/i.test(layout);
  if (!layout) fail.push(`layout: pick an archetype (node brief.mjs --grammar) or "custom: <what it is>"`);
  else if (g.banned_layouts.some((x) => norm(layout) === norm(x) || norm(layout).startsWith(norm(x))))
    fail.push(`layout: "${layout}" is the boring default the owner named - pick an archetype`);
  else if (custom && words(layout).length < 7) fail.push("layout: a custom layout needs a real description (six words or more)");
  else if (!custom && !g.layouts[norm(layout)]) fail.push(`layout: "${layout}" is not in the grammar - use an id from --grammar, or "custom: <description>"`);

  // 4. Three directions that differ in LAYOUT, not colour.
  const dirs = Array.isArray(b.directions) ? b.directions : [];
  if (dirs.length !== 3) fail.push("directions: exactly three (As asked / Polished / Bold), each {name, layout, lead}");
  else {
    const lays = new Set(dirs.map((d) => norm(d.layout)));
    if (lays.size < 3) fail.push("directions: the three must use three DIFFERENT layouts - a new background colour is not a new direction");
    const leads = new Set(dirs.map((d) => String(d.lead || "").trim()).filter(Boolean));
    if (leads.size < 2) fail.push("directions: draw them from at least two different design skills");
    for (const d of dirs) if (d.lead && !g.leads[d.lead]) fail.push(`directions: "${d.lead}" is not a design lead`);
    for (const d of dirs) if (g.banned_layouts.some((x) => norm(d.layout) === norm(x))) fail.push(`directions: "${d.layout}" is the tile-grid default`);
  }

  if (kind) {
    const known = new Set(kind.layouts.map(norm));
    const all = [layout, ...dirs.map((d) => d.layout)];
    const toys = kind.concept === "full" ? [] : [...new Set(all.filter((l) => K.toy_layouts.includes(norm(l)) && !known.has(norm(l))))];
    if (toys.length && !asked) fail.push(`layout: ${toys.join(", ")} is for play - ${u.kind} works in ${kind.layouts.join(", ")}`);
    if (dirs.length === 3 && dirs.filter((d) => known.has(norm(d.layout))).length < 2)
      fail.push(`directions: at least two must be layouts people know from this kind of site (${kind.layouts.join(", ")}); the third can surprise`);
  }

  // 5. The signature moment.
  if (words(b.signature).length < 6) fail.push("signature: the one interaction people remember, and it does part of the job, in a sentence");

  // 6. Components that are not cards.
  const comps = Array.isArray(b.components) ? b.components : [];
  if (comps.length < 4) fail.push("components: at least four, each {name, registry, job}");
  else {
    const reg = (r) => g.registries.includes(String(r || "").toLowerCase()) || /^https?:\/\//.test(String(r || ""));
    const bad = comps.filter((c) => !c.name || !reg(c.registry) || !g.component_jobs.includes(String(c.job || "").toLowerCase()));
    if (bad.length) fail.push(`components: ${bad.map((c) => c.name || "?").join(", ")} need a name, a known registry (or URL) and a job from --grammar`);
    const real = comps.filter((c) => String(c.registry || "").toLowerCase() !== "custom");
    if (real.length < 3) fail.push("components: at least three from a real registry (Magic UI, Aceternity, 21st.dev, React Bits, Origin UI…), not all hand-made");
    const jobs = new Set(comps.map((c) => String(c.job || "").toLowerCase()));
    if (jobs.size < 3) fail.push("components: cover at least three different jobs");
    if (![...jobs].some((j) => g.control_jobs.includes(j)))
      fail.push("components: at least one is a CONTROL (dropdown, menu, select, picker, command, tabs, toggle, input, drawer) - the owner named default dropdowns as the problem");
    if (comps.filter((c) => String(c.job).toLowerCase() === "card").length > 1) fail.push("components: one card style at most - cards are what every site already has");
    // The pieces every AI-made site already uses: allowed, but only with a reason.
    const worn = comps.filter((c) => (g.overused || []).some((o) => String(c.name || "").toLowerCase().includes(o)) && words(c.reason).length < 6);
    if (worn.length) fail.push(`components: ${worn.map((c) => c.name).join(", ")} - on every AI-made site already. Swap for something that acts out this site's world, or add "reason" (why it belongs HERE, six words or more)`);
  }

  // 7. The owner's own sources (owner, 2026-12-26: "it has to use the websites that i gave u
  //    before for components and ideas like, 21st.dev, awwards, etc.").
  const refs = Array.isArray(b.references) ? b.references : [];
  const host = (r) => String(r.url || r.source || "").toLowerCase();
  const isGallery = (r) => (g.reference_galleries || []).some((d) => host(r).includes(d));
  const isRegistry = (r) => (g.reference_registries || []).some((d) => host(r).includes(d));
  if (!refs.some(isGallery)) fail.push("references: at least one site you really looked at on Awwwards, Codrops, Godly, Siteinspire, Lapa… - {url, took: what you are taking from it}");
  if (!refs.some(isRegistry)) fail.push("references: at least one component page on 21st.dev, Magic UI, Aceternity, React Bits, Kokonut, Cult, Skiper… - {url, took}");
  const vague = refs.filter((r) => words(r.took).length < 4);
  if (vague.length) fail.push(`references: say what you are taking from ${vague.map(host).join(", ")} (four words or more)`);

  // 8. Generated assets from the owner's free studio - never a plain page (owner: "i have really
  //    cool design skills that should be using my h3 video to make super cool scroll videos, or loops").
  const assets = (Array.isArray(b.assets) ? b.assets : []).map((a) => String(a.skill || a).trim());
  if (!assets.some((a) => (g.asset_skills || []).includes(a)))
    fail.push(`assets: name at least one asset skill this build uses ({skill, makes}) - ${(g.asset_skills || []).slice(0, 10).join(", ")}…`);

  // 8b. Pictures and moving things: named now, drawn after (tools/site-media fills them in live).
  const slots = Array.isArray(b.media) ? b.media : [];
  const count = (t) => slots.filter((m) => t.includes(String(m.type))).reduce((n, m) => n + (Number(m.count) || 1), 0);
  if (kind) {
    const stills = count(["image"]), moving = count(["video", "3d", "rive", "spline"]);
    if (stills < kind.media.image) fail.push(`media: ${stills} of ${kind.media.image} pictures planned - ${kind.media.what}. Each {slot, type: "image", count, shows, skill}`);
    if (moving < kind.media.moving && words(b.still_because).length < 6)
      fail.push(`media: ${moving} of ${kind.media.moving} moving pieces (video, 3d, rive, spline) - ${g.moving_skills.slice(0, 8).join(", ")}… or still_because: why this page is better still`);
  }
  const vagueSlots = slots.filter((m) => !m.slot || String(m.shows || "").trim().startsWith("?") || words(m.shows).length < 5);
  if (vagueSlots.length) fail.push(`media: say what ${vagueSlots.map((m) => m.slot || "?").join(", ")} shows, well enough to draw it - a slot nobody described becomes a blank box`);
  const tools = Array.isArray(b.motion) ? b.motion : [];
  if (!tools.length || tools.some((t) => !g.motion_tools[t.tool] || words(t.does).length < 4))
    fail.push(`motion: at least one {tool, does}, tool from ${Object.keys(g.motion_tools).join(", ")}, does = what moves and why`);

  // 8c. The parts an agency never leaves to a template.
  for (const [k, what] of [["nav", "how people get around"], ["footer", "a designed ending (footer.design)"], ["loading", "loading, empty and error states"]])
    if (words(b.finish?.[k]).length < 4) fail.push(`finish.${k}: ${what}, in a few words`);

  // 9. Novelty against the last three builds.
  const ax = b.axes || {};
  const missing = AXES.filter((k) => !String(ax[k] || "").trim());
  if (missing.length) fail.push(`axes: fill ${missing.join(", ")} (they go into the design bank)`);
  else {
    // One row per app (its newest), so a re-planned build is not counted twice.
    const latest = [...new Map(recent.map((r) => [r.app, r])).values()];
    for (const r of latest.slice(-3)) {
      const same = AXES.filter((k) => similar(ax[k], r[k]));
      const differ = AXES.length - same.length;
      // A calm ground is right for a tool however many tools came before it.
      const need = strict ? 3 : 4;
      if (differ < need) fail.push(`axes: only ${differ} of 8 differ from ${r.app} (${r.date}) - same ${same.join(", ")}. Change at least ${need}, starting with layout and type`);
      else if (!strict && same.includes("ground")) fail.push(`axes.ground: same ground as ${r.app} (${r.date}) - "${r.ground}"`);
      else if (same.includes("layout")) fail.push(`axes.layout: same layout as ${r.app} (${r.date}) - "${r.layout}"`);
    }
  }
  return fail;
}

export const EXAMPLE = {
  app: "Creator Studio",
  request: "a content creator app - make it look more like a social media app",
  purpose: {
    kind: "social",
    said: "make it look more like a social media app",
    not: "a scheduling dashboard with charts; people come to watch, post and be seen",
    job: "see what is working, make the next post with AI, and have it up in under a minute",
    first_screen: "a full-height feed of your and other creators' clips already playing, faces along the top, one big Create button",
    needs: {
      feed: "Home: vertical clips that autoplay muted, posters while they load",
      explore: "Explore tab: search box over an endless masonry of trending clips",
      profile: "Profile: cover film, avatar and bio edited in place, Posts / Clips / Saved tabs",
      create: "Create button on every page opens a drawer: drop a clip or type the idea",
      activity: "Activity: grouped likes and follows, messages beside it",
      ai: "inside Create: Write it, Cut it, Caption it, Best time, one press each with undo",
    },
  },
  level: "futuristic-cinematic",
  study: [
    { url: "https://www.pinterest.com/ideas/", feel: "endless, warm, all pictures", took: "masonry where the picture is the whole card and words wait for a tap" },
    { url: "https://www.tiktok.com/explore", feel: "fast, loud, one thumb", took: "category chips over a wall of playing clips" },
    { url: "https://www.cosmos.so", feel: "quiet gallery, very tasteful", took: "neutral chrome so the only colour comes from people's posts" },
  ],
  personality: {
    for: "creators who film, cut and post short videos every day",
    feeling: ["magnetic", "quick", "flattering"],
    voice: "a friend who edits for a living - short, says what to press",
  },
  lead: { skill: "interactive-web-studio", why: "a feed lives on gesture, video and motion that follows the thumb, which is its speciality" },
  specialists: ["animate", "promo-poster"],
  layout: "feed-explore",
  directions: [
    { name: "As asked", layout: "feed-explore", lead: "interactive-web-studio" },
    { name: "Polished", layout: "masonry-explore", lead: "taste-skill" },
    { name: "Bold", layout: "vertical-video", lead: "cinematic-ui" },
  ],
  references: [
    { url: "https://godly.website", took: "motion tiles that play in place instead of thumbnails" },
    { url: "https://www.cult-ui.com/docs/components/family-drawer", took: "one drawer that changes height as Create moves through its steps" },
  ],
  media: [
    { slot: "feed-posts", type: "image", count: 8, skill: "jarvis-flow", shows: "photoreal creator posts: a rooftop dinner, a skate trick, a studio mirror selfie, street food, a drummer" },
    { slot: "hero-clip", type: "video", skill: "h3-render", shows: "a dancer turning under city lights, vertical, five seconds, loops cleanly" },
    { slot: "profile-cover", type: "video", skill: "h3-render", shows: "slow push along a neon-lit street with one person walking" },
  ],
  motion: [
    { tool: "motion", does: "the tapped post grows into its full page and shrinks back to its place" },
    { tool: "gsap", does: "the profile cover pins and compresses into the header as you scroll" },
  ],
  finish: {
    nav: "five labelled tabs under the thumb, a labelled side rail on desktop",
    footer: "no footer in the feed; the public page ends on a wall of moving creator clips",
    loading: "each post's own blurred poster while it loads; empty feed offers five people to follow",
  },
  assets: [{ skill: "promo-poster", makes: "covers for the trend collections in Explore" }],
  signature: "hold any clip in the feed and Make one like this turns it into your own draft with AI",
  components: [
    { name: "Stories rail", registry: "21st.dev", job: "navigation" },
    { name: "Masonry", registry: "reactbits", job: "gallery" },
    { name: "Family Drawer", registry: "cult-ui", job: "drawer" },
    { name: "Animated Tabs", registry: "aceternity", job: "tabs" },
    { name: "Number Flow counts", registry: "number-flow", job: "text" },
  ],
  axes: {
    ground: "near-white chrome that disappears behind full-colour posts",
    palette: "ink and white with one hot coral for Create and new activity",
    type: "one confident grotesk, heavy names, light captions",
    layout: "full-height feed with a rail of faces and an explore wall",
    hero: "the first clip already playing when the page opens",
    signature: "hold a clip to make your own version",
    imagery: "photoreal posts and vertical clips, nothing drawn",
    motion: "follows the thumb: springs, shared-element growth, no waiting",
  },
  dir: "docs/project/design",
};

/** A brief with everything the kind already answers, and "?" where a person has to think. */
export function draft(request, id, K, dir = "design") {
  const k = K.kinds[id];
  const q = (s = "") => `? ${s}`.trim();
  return {
    app: "", request,
    purpose: { kind: id, said: "", not: "", job: q(k.job), first_screen: "", needs: Object.fromEntries(Object.entries(k.needs).map(([n, what]) => [n, q(what)])) },
    level: k.level, _levels: K.levels,
    study: k.look_at.slice(0, 5).map((url) => ({ url, feel: "", took: "" })),
    personality: { for: "", feeling: [], voice: "" },
    lead: { skill: k.lead, why: "" }, specialists: ["animate"],
    layout: k.layouts[0],
    directions: ["As asked", "Polished", "Bold"].map((name, i) => ({ name, layout: k.layouts[i], lead: i ? "" : k.lead })),
    references: [], _wrong: k.wrong,
    media: [
      { slot: "pictures", type: "image", count: k.media.image, skill: "jarvis-flow", shows: q(k.media.what) },
      { slot: "hero", type: "video", count: k.media.moving, skill: "h3-render", shows: q(k.media.what) },
    ],
    motion: [], finish: { nav: "", footer: "", loading: "" }, assets: [], signature: "",
    components: [], _components_that_fit: k.components,
    axes: Object.fromEntries(AXES.map((a) => [a, ""])), dir,
  };
}

function record(b, file) {
  fs.mkdirSync(STATE_DIR, { recursive: true });
  const entry = { at: new Date().toISOString(), session: process.env.CLAUDE_CODE_SESSION_ID || undefined, app: b.app, lead: b.lead.skill, kind: b.purpose.kind, level: b.level, layout: b.layout, file: path.resolve(file) };
  fs.appendFileSync(BRIEFS, JSON.stringify(entry) + "\n");
  try {
    const ax = b.axes;
    const cell = (s) => String(s).replace(/\|/g, "/").replace(/\s+/g, " ").trim();
    const row = `| ${entry.at.slice(0, 10)} | ${cell(b.app)} | ${AXES.map((k) => cell(ax[k])).join(" | ")} | planned (lead ${cell(b.lead.skill)}, ${cell(b.purpose.kind)}) |`;
    // Re-running a brief for the same app replaces its planned line instead of adding another.
    const nl = /\r\n/.test(fs.readFileSync(BANK, "utf8")) ? "\r\n" : "\n";
    const kept = fs.readFileSync(BANK, "utf8").split(/\r?\n/).filter((l) => !(l.includes(`| ${cell(b.app)} |`) && /\| planned \(lead /.test(l)));
    while (kept.length && kept[kept.length - 1] === "") kept.pop();
    fs.writeFileSync(BANK, kept.join(nl) + nl + row + nl);
  } catch {
    // The bank is a convenience; the brief record above is what the gate reads.
  }
  return entry;
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isMain) {
  const arg = process.argv[2];
  const g = loadGrammar();
  if (!arg || arg === "--help") {
    console.log('usage: node brief.mjs --start "<request>" [--kind id] [--dir design] | <brief.json> | --kinds | --example | --grammar');
    process.exit(arg ? 0 : 1);
  }
  const K = loadKinds();
  if (arg === "--kinds") {
    for (const [id, k] of Object.entries(K.kinds)) console.log(`${id}  (${k.level}, lead ${k.lead}, concept: ${k.concept})\n  job: ${k.job}\n  needs: ${Object.keys(k.needs).join(", ")}\n  layouts: ${k.layouts.join(", ")}\n  never: ${k.wrong}`);
    process.exit(0);
  }
  if (arg === "--start") {
    const val = (f) => { const i = process.argv.indexOf(f); return i > -1 ? process.argv[i + 1] : undefined; };
    const request = process.argv[3] || "";
    const guesses = detectKinds(request, K);
    const id = val("--kind") || guesses[0];
    if (!K.kinds[id]) {
      console.error(`brief: could not tell what kind of site "${request.slice(0, 80)}" is. Say so with --kind: ${Object.keys(K.kinds).join(", ")}`);
      process.exit(1);
    }
    const dir = path.resolve(val("--dir") || "design");
    const file = path.join(dir, "brief.json");
    if (fs.existsSync(file)) { console.error(`brief: ${file} already exists - edit it, or give another --dir`); process.exit(1); }
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(file, JSON.stringify(draft(request, id, K, dir), null, 2));
    console.log(`kind: ${id}${guesses.length > 1 && !val("--kind") ? ` (also sounds like ${guesses.slice(1, 4).join(", ")} - use --kind to change)` : ""}\ndraft: ${file}`);
    const { study } = await import("./study.mjs");
    const r = await study(K.kinds[id].look_at, { dir: path.join(dir, "study") });
    console.log(`study: ${r.sites.filter((x) => x.shots?.top && !x.blocked).length} of ${r.sites.length} real ${id} sites in ${r.seconds}s\nNOW: 1. Read ${path.join(dir, "study", "contact.jpg")}  2. invoke the lead skill  3. fill every blank and "?" in the draft  4. node brief.mjs ${file}`);
    process.exit(0);
  }
  if (arg === "--example") {
    console.log(JSON.stringify(EXAMPLE, null, 2));
    process.exit(0);
  }
  if (arg === "--grammar") {
    console.log("LEADS (pick the one that fits the request):");
    for (const [k, v] of Object.entries(g.leads)) if (!/^alias/.test(v)) console.log(`  ${k.padEnd(32)} ${v}`);
    console.log(`\nMOTION TOOLS:`);
    for (const [k, v] of Object.entries(g.motion_tools)) console.log(`  ${k.padEnd(22)} ${v}`);
    console.log("\nLAYOUTS (never card-grid / tile-grid / hero-plus-cards):");
    for (const [k, v] of Object.entries(g.layouts)) console.log(`  ${k.padEnd(22)} ${v}`);
    console.log(`\nCOMPONENT JOBS: ${g.component_jobs.join(", ")}`);
    console.log(`CONTROLS (need one): ${g.control_jobs.join(", ")}`);
    console.log(`REGISTRIES: ${g.registries.join(", ")} (or a URL)`);
    console.log(`FEELING WORDS THAT FIT EVERY SITE (avoid): ${g.bland_feelings.join(", ")}`);
    process.exit(0);
  }
  let b;
  try {
    b = JSON.parse(fs.readFileSync(arg, "utf8"));
  } catch (e) {
    console.error(`brief: cannot read ${arg}: ${e.message}`);
    process.exit(1);
  }
  let recent = [];
  try {
    recent = bankRows(fs.readFileSync(BANK, "utf8")).filter((r) => r.app !== b.app);
  } catch {
    // No bank yet: nothing to differ from, which is fine for the first build.
  }
  const { studied } = await import("./study.mjs");
  const fail = checkBrief(b, g, recent, { kinds: K, studied: (x) => Boolean(studied(x)) });
  if (fail.length) {
    console.error(`brief: ${fail.length} problem(s) - fix and run again:\n` + fail.map((f) => `  ✗ ${f}`).join("\n"));
    process.exit(1);
  }
  const e = record(b, arg);
  console.log(`brief: passed - ${b.app}, lead ${e.lead}, layout ${e.layout}. Recorded for the mockup gate and added to the design bank.`);
  console.log("next: the three style directions (one per entry in directions), delivered, then board.mjs --shown.");
}
