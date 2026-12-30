#!/usr/bin/env node
// 3D Builds forge -- picture -> angles + exploded view -> parts list -> CAD build -> Three.js asset.
//
// The workflow is Chase AI's "Opus 5.6 + 3D Builds" (youtube.com/watch?v=JAK_xEmRack, watched
// 2026-12-26), run on the owner's FREE tools instead of Higgsfield credits: every picture is drawn by
// gflow (Nano Banana through Google Flow, stepping down to Flux 2 Klein on the owner's GPU), the parts
// list is written by the Claude Code session reading the pictures, the build is Claude's own 3D Builds
// CAD, and the asset is Three.js.
//
// The owner, 2026-12-26: "i want to save credits so i think we should build 3 at a time so it will
// always be new different 3d assests i can use for other projects ... user has option to upload image
// or u can just show the image and user accepts. then get the plain background image, a couple more
// angles and a exploded image of the product. then get the 'parts list' and sizes then create the 3d
// build in claude code, then create a 3d assest in 3js. these all will be saved in 1 place."
//
//   node forge.mjs batch [theme] [--n 3]       three NEW concepts (never repeats the idea bank) -> concept.png each
//   node forge.mjs batch --set showcase --n 12 the curated hero set: robotic animals + futuristic machines
//   node forge.mjs add <title> --image <file>  the owner's own picture becomes a concept
//   node forge.mjs accept <slug>               the owner said yes: mark it accepted
//   node forge.mjs views <slug>                plain hero + left + front + top + exploded, all from the concept
//   node forge.mjs parts-prompt <slug>         the prompt the session follows to write parts.json
//   node forge.mjs check <slug>                validate parts.json (every part: size, attached to, motion)
//   node forge.mjs threejs <slug> --built F [--cad URL]  CAD export (`$cad project --built F`) -> model.glb + parts.json
//   node forge.mjs list                        every asset and its stage
//
// Everything for one asset lives in tools/3d-builds/out/<slug>/ (gitignored) until it is published to
// the 3D Assets app, which is the one place the owner sees them all.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import { writeGlb } from "./glb.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const OUT = process.env.FORGE_OUT || path.join(HERE, "out");
const FLOW = path.join(HERE, "..", "jarvis-flow", "flow.mjs");

// ---------------------------------------------------------------------------
// The novelty engine: three concepts per batch, never the same idea twice.
// ---------------------------------------------------------------------------

export const GRAMMAR = {
  family: [
    "lunar rover", "orbital weather satellite", "mechanical beetle walker",
    "brass orrery", "modular synthesizer", "industrial robot arm", "clockwork music box",
    "cinema camera rig", "skeleton wristwatch movement", "cargo e-bike", "hover sled",
    "espresso machine", "storm lantern", "observatory telescope", "pipe organ console",
    "mars greenhouse pod", "vinyl turntable", "hydroponic tower", "deep-space probe",
    "racing go-kart", "walking crane", "arctic snow crawler", "vintage typewriter",
    "jellyfish research buoy", "printing press", "steam locomotive cab", "tidal turbine",
    "beekeeping hive robot", "volcano sampling crawler", "toy robot", "carousel horse mechanism",
  ],
  material: [
    "safety-yellow powder-coated steel with black rubber", "polished brass and dark walnut",
    "white ceramic shells with signal-orange joints", "anodised cobalt aluminium and chrome",
    "pastel toy plastic, mint and peach", "carbon fibre with racing-red details",
    "weathered copper with verdigris and glass", "matte sand-grey composite with teal lights",
    "translucent smoked polycarbonate over gold circuitry", "raw cast iron and cream enamel",
    "glossy candy-apple red lacquer and nickel", "olive-drab canvas, bronze and leather",
  ],
  character: [
    "every bolt and hinge visible, made to be taken apart", "chunky and friendly, rounded forms",
    "sleek and aerodynamic, precise panel lines", "rugged and weathered, field-worn",
    "delicate and intricate, hundreds of small parts", "retro-futurist, 1960s optimism",
  ],
};

// The showcase set (owner, 2026-12-26: "those are super lame u can do better ... i want to see a robotic
// animal, some futuristic machines"). Curated so every one is a hero piece and no two share a family,
// material or silhouette. `batch --set showcase` draws the next ones the bank has not seen.
export const SHOWCASE = [
  { family: "robotic snow leopard", material: "brushed titanium armour plates over glowing ice-blue joints", character: "mid-stride prowl, every vertebra and piston visible" },
  { family: "mechanical hummingbird", material: "iridescent anodised titanium shifting violet to emerald", character: "hovering, wings blurred, hundreds of tiny feather blades" },
  { family: "robotic manta ray explorer", material: "pearl-white ceramic with bioluminescent cyan seams", character: "gliding, wide wings with exposed rib actuators underneath" },
  { family: "clockwork stag with an antler antenna array", material: "polished brass, dark walnut and glass gauges", character: "proud stance, visible gear trains in the chest" },
  { family: "robotic octopus diver", material: "translucent smoked polycarbonate over gold circuitry", character: "eight segmented tentacles mid-curl, suction cups as tiny lenses" },
  { family: "robotic chameleon", material: "colour-shifting scale tiles, emerald to amber, over chrome", character: "on a branch, curled tail, telescoping eye turrets" },
  { family: "anti-gravity motorcycle", material: "glossy candy-apple red lacquer and nickel", character: "no wheels, two glowing levitation rings, sleek and aerodynamic" },
  { family: "deep-sea exploration submarine with twin manipulator arms", material: "safety-orange hull and white syntactic foam", character: "acrylic bubble cockpit, thrusters and floodlights, every bolt visible" },
  { family: "six-legged terraforming walker station", material: "white ceramic shells with signal-orange joints", character: "retro-futurist, a greenhouse dome on its back" },
  { family: "passenger air-taxi pod with four tilting ducted rotors", material: "pearlescent white with electric-violet light lines", character: "clean and friendly, glass canopy, retro-futurist optimism" },
  { family: "mag-lev hyper-racer", material: "carbon fibre with molten-orange edge lighting", character: "long and low, open intakes, precise panel lines" },
  { family: "solar-sail deep-space probe", material: "gold foil, mirror panels and carbon struts", character: "delicate and intricate, unfolding petals of sail" },
];

const slugify = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 48);
const bankFile = () => path.join(OUT, "bank.json");
export function readBank() {
  try {
    return JSON.parse(fs.readFileSync(bankFile(), "utf8"));
  } catch {
    return []; // No bank yet: the first batch has nothing to avoid.
  }
}

/** Deterministic PRNG so a seed reproduces a batch. */
function rng(seed) {
  let a = seed >>> 0;
  return () => ((a = (a + 0x6d2b79f5) >>> 0), (((a ^ (a >>> 15)) * (1 | a)) >>> 0) / 4294967296);
}

/** Pure: n concepts that share no family or material with each other or with the bank. */
export function pickConcepts(n, bank, seed = Date.now(), theme = "") {
  const r = rng(seed);
  const used = new Set(bank.map((b) => b.family));
  const usedMat = new Set(bank.slice(-6).map((b) => b.material)); // materials may come back after six
  const pool = GRAMMAR.family.filter((f) => !used.has(f));
  const fams = pool.length >= n ? pool : GRAMMAR.family; // bank exhausted: start the cycle again
  const out = [];
  const take = (arr, avoid) => {
    const free = arr.filter((x) => !avoid.has(x));
    const list = free.length ? free : arr;
    return list[Math.floor(r() * list.length)];
  };
  const famTaken = new Set(), matTaken = new Set(usedMat), chTaken = new Set();
  for (let i = 0; i < n; i++) {
    const family = theme && i === 0 ? theme : take(fams, famTaken);
    famTaken.add(family);
    const material = take(GRAMMAR.material, matTaken);
    matTaken.add(material);
    const character = take(GRAMMAR.character, chTaken);
    chTaken.add(character);
    out.push({ family, material, character, slug: slugify(`${family}-${material.split(/[ ,]/)[0]}`) });
  }
  return out;
}

export function conceptPrompt(c) {
  return (
    `A single ${c.family}, an original hard-surface industrial design: ${c.character}. ` +
    `Built from many distinct, separable parts so it can be shown taken apart. ` +
    `Made of ${c.material}. The whole object in frame, three-quarter view, photoreal product render, ` +
    `crisp studio lighting on a seamless soft-gradient backdrop that suits its colours, high detail on ` +
    `panels, fasteners, joints and moving parts. No text, no logos, no people, no weapons.`
  );
}

// The video's own prompt, then one per extra view.
const SHEET = "Keep the design identical to the reference.";
const FLAT = "Plain light grey background, flat even studio light, no perspective distortion, every edge sharp and visible.";
export const VIEWS = {
  plain: `${SHEET} One large three-quarter hero view of the whole object. ${FLAT}`,
  left: `${SHEET} One large, exact left side view. ${FLAT}`,
  front: `${SHEET} One large, exact front view, straight on. ${FLAT}`,
  top: `${SHEET} One large, exact top-down view. ${FLAT}`,
  // Owner, 2026-12-26: "the image where the pieces are exploded needs to be separated more than that".
  exploded: `${SHEET} A dramatic, WIDELY exploded view: every part pulled far apart along its assembly axis, the gap between neighbouring parts at least as large as the parts themselves, the whole assembly spread across the full width and height of the frame like a floating constellation, thin dashed alignment lines connecting each part to where it fits, nothing missing and nothing added, small parts and fasteners floating in their own space. ${FLAT} Technical illustration clarity.`,
};

/** The video's parts-list prompt, extended to the fields the Three.js asset needs. */
export const PARTS_PROMPT = `Look at these reference images and write a parts list before you model anything. Give every part a name, a size in millimetres, what it's attached to and how it moves. Where the images disagree, pick one and tell me.

Write it to parts.json in this shape:
{
  "title": "…", "overall_mm": [length, width, height], "units": "mm",
  "parts": {
    "<part_id>": {
      "name": "Human name", "count": 1, "section": "front|middle|rear|top|base|…",
      "size_mm": { "l": 0, "w": 0, "h": 0 } or { "d": 0, "h": 0 },
      "attached_to": "<part_id> | null for the root",
      "moves": "fixed | turns about X/Y/Z <min>..<max> deg | slides X/Y/Z <min>..<max> mm",
      "material": "…", "colour": "#rrggbb", "detail": "what makes it look real (fins, bolts, knurl…)",
      "explode_mm": [x, y, z]
    }
  },
  "disagreements": ["where the pictures differed and what you chose"]
}`;

/** Pure: every problem with a parts list. */
export function checkParts(p) {
  const fail = [];
  if (!p || typeof p !== "object") return ["parts.json is not an object"];
  if (!Array.isArray(p.overall_mm) || p.overall_mm.length !== 3 || p.overall_mm.some((n) => !(n > 0)))
    fail.push("overall_mm: [length, width, height] in mm, all above zero");
  const parts = p.parts && typeof p.parts === "object" ? p.parts : {};
  const ids = Object.keys(parts);
  if (ids.length < 8) fail.push(`parts: ${ids.length} listed - a real machine has more; list every visible part (at least 8)`);
  const roots = ids.filter((id) => !parts[id].attached_to);
  if (roots.length !== 1) fail.push(`attached_to: exactly one root part (null), found ${roots.length}`);
  for (const id of ids) {
    const x = parts[id];
    const s = x.size_mm || {};
    const dims = ["l", "w", "h", "d"].filter((k) => s[k] > 0);
    if (dims.length < 2) fail.push(`${id}: size_mm needs at least two dimensions above zero`);
    if (x.attached_to && !parts[x.attached_to]) fail.push(`${id}: attached_to "${x.attached_to}" is not a part`);
    if (!/^(fixed|turns|slides)\b/.test(String(x.moves || ""))) fail.push(`${id}: moves must start with fixed, turns or slides`);
    if (!/^#[0-9a-f]{6}$/i.test(String(x.colour || ""))) fail.push(`${id}: colour as #rrggbb`);
    if (!Array.isArray(x.explode_mm) || x.explode_mm.length !== 3) fail.push(`${id}: explode_mm [x,y,z]`);
  }
  // A cycle in attached_to would hang any scene graph built from it.
  for (const id of ids) {
    const seen = new Set();
    let cur = id;
    while (cur && parts[cur]) {
      if (seen.has(cur)) {
        fail.push(`attached_to: a loop through ${id}`);
        break;
      }
      seen.add(cur);
      cur = parts[cur].attached_to;
    }
  }
  return fail;
}

// ---------------------------------------------------------------------------
// The runner.
// ---------------------------------------------------------------------------

const dirOf = (slug) => path.join(OUT, slug);
const readAsset = (slug) => JSON.parse(fs.readFileSync(path.join(dirOf(slug), "asset.json"), "utf8"));
const writeAsset = (a) => fs.writeFileSync(path.join(dirOf(a.slug), "asset.json"), JSON.stringify(a, null, 2));

const FLOW_URL = process.env.FLOW_URL || "http://127.0.0.1:3392";

/** Draw one picture with gflow into dir/name.<ext>. Returns the path or null.
 *  The running gflow server first (it has the browser), the CLI only when it is not up. */
export async function draw(prompt, dir, name, refs = []) {
  try {
    const body = {
      prompt,
      count: 1,
      refs: refs.map((r) => `data:image/${/\.png$/i.test(r) ? "png" : /\.webp$/i.test(r) ? "webp" : "jpeg"};base64,${fs.readFileSync(r).toString("base64")}`),
    };
    const res = await fetch(`${FLOW_URL}/draw`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(10 * 60e3) });
    const j = await res.json().catch(() => ({}));
    const img = j.images?.[0];
    if (img?.image) {
      const m = /^data:image\/(\w+);base64,(.*)$/s.exec(img.image);
      const dest = path.join(dir, `${name}.${m[1] === "jpeg" ? "jpg" : m[1]}`);
      fs.writeFileSync(dest, Buffer.from(m[2], "base64"));
      console.log(`    (${img.label || img.lane})`);
      return dest;
    }
    console.error(`  ✗ ${name}: gflow server answered ${res.status}: ${j.error || (j.log || []).slice(-1)[0] || "nothing drawn"}`);
    if (res.status !== 0 && res.status < 500 && res.status !== 404) return null;
  } catch (e) {
    console.error(`  · gflow server not reachable (${e.message}); trying the CLI`);
  }
  return drawCli(prompt, dir, name, refs);
}

function drawCli(prompt, dir, name, refs = []) {
  const tmp = path.join(dir, `.draw-${name}`);
  fs.rmSync(tmp, { recursive: true, force: true });
  // --flux-ok on purpose. Since 2026-12-29 a signed-out `flow.mjs draw` STOPS
  // rather than quietly substituting Flux 2, because a Claude Code session has a
  // person to tell. This is not that: it is the 3D forge drawing batch concept
  // art with nobody watching, where Flux is a perfectly good answer -- and the
  // owner is still told about the sign-out by flow-notify, on its own channels.
  const args = [FLOW, "draw", prompt, "--count", "1", "--out", tmp, "--flux-ok", ...refs.flatMap((r) => ["--ref", r])];
  const res = spawnSync(process.execPath, args, { encoding: "utf8", timeout: 8 * 60e3 });
  const files = fs.existsSync(tmp) ? fs.readdirSync(tmp).filter((f) => /\.(png|jpe?g|webp)$/i.test(f)) : [];
  if (!files.length) {
    console.error(`  ✗ ${name}: gflow drew nothing (exit ${res.status}). ${String(res.stdout || "").trim().split(/\r?\n/).pop()}`);
    return null;
  }
  const ext = path.extname(files[0]);
  const dest = path.join(dir, `${name}${ext}`);
  fs.copyFileSync(path.join(tmp, files[0]), dest);
  fs.rmSync(tmp, { recursive: true, force: true });
  return dest;
}

export function findImage(dir, name) {
  const f = fs.readdirSync(dir).find((x) => x.startsWith(`${name}.`) && /\.(png|jpe?g|webp)$/i.test(x));
  return f ? path.join(dir, f) : null;
}

// ---- publishing into the 3D Assets app (/apps/3d-assets) -------------------
// Same token and hub as the jarvis-memory connector the owner already uses:
// JARVIS_MCP_TOKEN / JARVIS_HUB_URL win, else they are read from ~/.claude.json.
export function hubAndToken() {
  let token = process.env.JARVIS_MCP_TOKEN || "";
  let hub = process.env.JARVIS_HUB_URL || "";
  if (!token || !hub) {
    try {
      const stack = [JSON.parse(fs.readFileSync(path.join(os.homedir(), ".claude.json"), "utf8"))];
      while (stack.length) {
        const n = stack.pop();
        if (!n || typeof n !== "object") continue;
        if (typeof n.url === "string" && n.url.includes("/api/jarvis/memory/mcp")) {
          const auth = n.headers?.Authorization ?? n.headers?.authorization ?? "";
          token ||= String(auth).replace(/^Bearer\s+/i, "").trim() || new URL(n.url).searchParams.get("k") || "";
          hub ||= new URL(n.url).origin;
          if (token && hub) break;
        }
        stack.push(...Object.values(n));
      }
    } catch { /* no connector config: say so below */ }
  }
  return { hub: hub.replace(/\/+$/, ""), token };
}

const FILE_NAMES = ["concept", "plain", "left", "front", "top", "exploded", "glb", "poster", "loop"];

/** Send one asset (record + every file it has, or only the kinds named) to the app. Returns the number of files sent. */
export async function publish(slug, { hub, token } = hubAndToken(), { only } = {}) {
  if (!hub || !token) throw new Error("No hub or token: set JARVIS_HUB_URL and JARVIS_MCP_TOKEN, or connect the jarvis-memory connector.");
  const dir = dirOf(slug);
  const asset = JSON.parse(fs.readFileSync(path.join(dir, "asset.json"), "utf8"));
  const partsFile = path.join(dir, "parts.json");
  const parts = fs.existsSync(partsFile) ? JSON.parse(fs.readFileSync(partsFile, "utf8")) : null;
  const url = `${hub}/api/3d-assets/publish`;
  const auth = { authorization: `Bearer ${token}` };
  const rec = {
    slug, title: asset.title, family: asset.family, material: asset.material, character: asset.character,
    stage: asset.stage, source: asset.source, created: asset.created,
    overall_mm: parts?.overall_mm, parts: parts?.parts, cadUrl: asset.cadUrl, cad: asset.cad, motion: asset.motion, madeWith: asset.madeWith ?? ["gflow (free)"],
  };
  let res = await fetch(url, { method: "POST", headers: { ...auth, "content-type": "application/json" }, body: JSON.stringify({ op: "asset", asset: rec }) });
  if (!res.ok) throw new Error(`publish ${slug}: ${res.status} ${(await res.text()).slice(0, 200)}`);
  let sent = 0;
  for (const kind of FILE_NAMES) {
    if (only && !only.includes(kind)) continue;
    const file = fs.readdirSync(dir).find((f) => f.replace(/\.[^.]+$/, "") === (kind === "glb" ? "model" : kind) && /\.(jpg|jpeg|png|webp|glb|mp4)$/i.test(f));
    if (!file) continue;
    const bytes = fs.readFileSync(path.join(dir, file));
    const ext = file.split(".").pop().toLowerCase();
    if (bytes.length > 4 * 1024 * 1024) {
      // Big files go straight to Storage on a signed PUT, so they never pass through the Worker.
      res = await fetch(url, { method: "POST", headers: { ...auth, "content-type": "application/json" }, body: JSON.stringify({ op: "sign", slug, kind, ext }) });
      const j = await res.json();
      if (j.url) {
        const put = await fetch(j.url, { method: "PUT", headers: { "content-type": ext === "glb" ? "model/gltf-binary" : ext === "mp4" ? "video/mp4" : `image/${ext === "jpg" ? "jpeg" : ext}`, "x-upsert": "true" }, body: bytes });
        if (!put.ok) throw new Error(`upload ${slug}/${kind}: ${put.status}`);
        await fetch(url, { method: "POST", headers: { ...auth, "content-type": "application/json" }, body: JSON.stringify({ op: "signed", slug, kind, ext }) });
        sent++;
        continue;
      }
    }
    const form = new FormData();
    form.set("slug", slug);
    form.set("kind", kind);
    form.set("file", new Blob([bytes]), file);
    res = await fetch(url, { method: "POST", headers: auth, body: form });
    if (!res.ok) throw new Error(`upload ${slug}/${kind}: ${res.status} ${(await res.text()).slice(0, 200)}`);
    sent++;
  }
  return sent;
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isMain) {
  const [cmd, ...rest] = process.argv.slice(2);
  const flag = (k, d) => {
    const i = rest.indexOf(k);
    return i >= 0 ? rest[i + 1] : d;
  };
  const positional = rest.filter((x, i) => !x.startsWith("--") && !(i > 0 && rest[i - 1].startsWith("--")));
  fs.mkdirSync(OUT, { recursive: true });

  if (cmd === "publish") {
    const slugs = positional.length ? positional : fs.readdirSync(OUT).filter((d) => fs.existsSync(path.join(OUT, d, "asset.json")));
    let bad = 0;
    for (const slug of slugs) {
      try {
        console.log(`  ✓ ${slug}: ${await publish(slug)} files`);
      } catch (e) {
        bad++;
        console.error(`  ✗ ${e.message}`);
      }
    }
    process.exit(bad ? 1 : 0);
  }

  if (cmd === "batch") {
    const n = Number(flag("--n", 3));
    const bank = readBank();
    let drawn = 0;
    const seen = new Set(bank.map((b) => b.family));
    const picks = flag("--set") === "showcase"
      ? SHOWCASE.filter((c) => !seen.has(c.family)).slice(0, n).map((c) => ({ ...c, slug: slugify(`${c.family}-${c.material.split(/[ ,]/)[0]}`) }))
      : pickConcepts(n, bank, Number(flag("--seed", Date.now())), positional[0] || "");
    for (const c of picks) {
      const dir = dirOf(c.slug);
      fs.mkdirSync(dir, { recursive: true });
      const prompt = conceptPrompt(c);
      const asset = { slug: c.slug, title: c.family.replace(/\b\w/g, (m) => m.toUpperCase()), ...c, prompt, stage: "concept", source: "drawn", created: new Date().toISOString() };
      writeAsset(asset);
      console.log(`→ ${c.slug}: ${c.family} · ${c.material}`);
      const img = await draw(prompt, dir, "concept");
      if (!img) continue; // not banked: the idea can be offered again
      drawn++;
      console.log(`  ✓ ${img}`);
      bank.push({ family: c.family, material: c.material, character: c.character, slug: c.slug, at: asset.created });
    }
    fs.writeFileSync(bankFile(), JSON.stringify(bank, null, 2));
    console.log(`\n${drawn} of ${picks.length} concepts drawn. Show them to the owner; on a yes: node forge.mjs accept <slug>`);
    if (!drawn) process.exit(1);
  } else if (cmd === "add") {
    const title = positional[0];
    const image = flag("--image");
    if (!title || !image || !fs.existsSync(image)) {
      console.error('usage: node forge.mjs add "<title>" --image <file> [--slug s]');
      process.exit(1);
    }
    const slug = flag("--slug") || slugify(title);
    fs.mkdirSync(dirOf(slug), { recursive: true });
    fs.copyFileSync(image, path.join(dirOf(slug), `concept${path.extname(image)}`));
    writeAsset({ slug, title, family: title, prompt: "", stage: "accepted", source: "uploaded", created: new Date().toISOString() });
    console.log(`✓ ${slug} added from the owner's picture (accepted). Next: node forge.mjs views ${slug}`);
  } else if (cmd === "accept") {
    const a = readAsset(positional[0]);
    writeAsset({ ...a, stage: "accepted", acceptedAt: new Date().toISOString() });
    console.log(`✓ ${a.slug} accepted. Next: node forge.mjs views ${a.slug}`);
  } else if (cmd === "views") {
    const a = readAsset(positional[0]);
    const dir = dirOf(a.slug);
    const concept = findImage(dir, "concept");
    if (!concept) {
      console.error(`${a.slug} has no concept picture yet`);
      process.exit(1);
    }
    const only = flag("--only");
    let n = 0;
    for (const [name, prompt] of Object.entries(VIEWS)) {
      if (only && only !== name) continue;
      if (findImage(dir, name) && !rest.includes("--again")) continue;
      const img = await draw(prompt, dir, name, [concept]);
      if (img) (n++, console.log(`  ✓ ${name}: ${img}`));
    }
    writeAsset({ ...a, stage: a.stage === "concept" ? "concept" : "views" });
    console.log(`${n} view(s) drawn for ${a.slug}. Next: node forge.mjs parts-prompt ${a.slug}`);
  } else if (cmd === "parts-prompt") {
    const a = readAsset(positional[0]);
    const dir = dirOf(a.slug);
    const imgs = ["plain", "left", "front", "top", "exploded", "concept"].map((v) => findImage(dir, v)).filter(Boolean);
    console.log(`Read these pictures:\n${imgs.map((i) => `  ${i}`).join("\n")}\n\n${PARTS_PROMPT}\n\nSave to: ${path.join(dir, "parts.json")}\nThen: node forge.mjs check ${a.slug}`);
  } else if (cmd === "check") {
    const a = readAsset(positional[0]);
    const file = path.join(dirOf(a.slug), "parts.json");
    let p;
    try {
      p = JSON.parse(fs.readFileSync(file, "utf8"));
    } catch (e) {
      console.error(`cannot read ${file}: ${e.message}`);
      process.exit(1);
    }
    const fail = checkParts(p);
    if (fail.length) {
      console.error(`parts.json: ${fail.length} problem(s)\n${fail.map((f) => `  ✗ ${f}`).join("\n")}`);
      process.exit(1);
    }
    writeAsset({ ...a, stage: "parts", parts: Object.keys(p.parts).length });
    console.log(`✓ parts.json: ${Object.keys(p.parts).length} parts, ${p.overall_mm.join(" × ")} mm. Next: the 3D build (SKILL.md step 4).`);
  } else if (cmd === "threejs") {
    // The Three.js step: the finished CAD becomes one GLB (a node per part, wide explode offsets) and the
    // parts list is read off the real model, not guessed.
    const a = readAsset(positional[0]);
    const built = flag("--built");
    if (!built || !fs.existsSync(built)) {
      console.error("usage: node forge.mjs threejs <slug> --built <export.json> [--cad <3D Builds link>]   (make the export with: $cad <root>/project --built FILE)");
      process.exit(1);
    }
    const r = writeGlb(built, dirOf(a.slug));
    const partsFile = path.join(dirOf(a.slug), "parts.json");
    fs.writeFileSync(partsFile, JSON.stringify({ title: a.title, ...r.parts }, null, 2));
    const madeWith = [...new Set([...(a.madeWith ?? ["gflow (free)"]), "3D Builds CAD", "Three.js GLB"])];
    writeAsset({ ...a, stage: "threejs", cadUrl: flag("--cad", a.cadUrl), madeWith, parts: Object.keys(r.parts.parts).length });
    console.log(`✓ ${a.slug}: model.glb (${(r.glb.length / 1048576).toFixed(1)} MB, ${r.bodies} parts) + parts.json (${r.parts.overall_mm.join(" × ")} mm, ${r.parts.kg} kg). Next: node forge.mjs publish ${a.slug}`);
  } else if (cmd === "list") {
    for (const d of fs.readdirSync(OUT)) {
      try {
        const a = readAsset(d);
        console.log(`${a.stage.padEnd(9)} ${a.slug.padEnd(50)} ${a.title}`);
      } catch {
        // Not an asset folder (bank.json, a stray file): skip it.
      }
    }
  } else {
    console.log("usage: node forge.mjs batch|add|accept|views|parts-prompt|check|list  (see the header)");
    process.exit(cmd ? 1 : 0);
  }
}
