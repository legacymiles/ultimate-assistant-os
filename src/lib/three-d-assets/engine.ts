// ---------------------------------------------------------------------------
// 3D Assets — the library of real 3D machines made by the 3d-builds pipeline.
//
// The owner, 2026-12-26: "these all will be saved in 1 place users can see and
// they can be used in different websites games etc. … u can make a new app
// called 3d assests that will store all of these."
//
// Pure: no I/O. The server store keeps one document of these; the PC's forge
// (tools/3d-builds/forge.mjs) publishes into it; the page reads it.
// ---------------------------------------------------------------------------

/** The pipeline, in order. An asset is at exactly one stage. */
export const STAGES = ["concept", "accepted", "views", "parts", "cad", "threejs", "loop", "done"] as const;
export type Stage = (typeof STAGES)[number];

export const STAGE_LABEL: Record<Stage, string> = {
  concept: "Concept",
  accepted: "Accepted",
  views: "Views",
  parts: "Parts list",
  cad: "CAD build",
  threejs: "Three.js",
  loop: "Loop film",
  done: "Ready to use",
};

/** The pictures and files one asset can carry. Values are storage keys. */
export const FILE_KINDS = ["concept", "plain", "left", "front", "top", "exploded", "glb", "poster", "loop"] as const;
export type FileKind = (typeof FILE_KINDS)[number];

/** The only model that may do the CAD and Three.js steps (owner, 2026-12-27, "until furthur notice"). The PC's half of the lock is tools/3d-builds/opus.mjs. */
export const BUILD_MODEL = "claude-opus-5-6";

/** What the PC works through for one machine, in order. */
export const BUILD_STEPS = ["concept", "views", "parts", "cad", "threejs", "loop"] as const;
export type BuildStep = (typeof BUILD_STEPS)[number];
export const BUILD_STATES = ["queued", "running", "waiting", "failed"] as const;

/**
 * One build on the PC. It exists from "Build it" until the machine is finished.
 * "waiting" is not a failure: the PC tries again by itself (memory, the free
 * drawing allowance) or once Claude is signed in (`signin`).
 */
export type Build = {
  state: (typeof BUILD_STATES)[number];
  step: BuildStep;
  note: string;
  /** When it was asked for: builds are taken oldest first. */
  since: string;
  at: string;
  signin?: boolean;
};

/** "Draw me new concepts", waiting for the PC. */
export type Batch = { theme: string; state: "queued" | "failed"; note: string; since: string };

export type Part = {
  name: string;
  count?: number;
  section?: string;
  size_mm?: Partial<Record<"l" | "w" | "h" | "d", number>>;
  attached_to?: string | null;
  moves?: string;
  material?: string;
  colour?: string;
  detail?: string;
  explode_mm?: [number, number, number];
};

export type Asset = {
  slug: string;
  title: string;
  family?: string;
  material?: string;
  character?: string;
  stage: Stage;
  /** "drawn" = a concept gflow drew; "uploaded" = the owner's own picture. */
  source: "drawn" | "uploaded";
  created: string;
  updated: string;
  acceptedAt?: string;
  passedAt?: string;
  files: Partial<Record<FileKind, string>>;
  overall_mm?: [number, number, number];
  parts?: Record<string, Part>;
  /** Link to the 3D Builds CAD artifact, when a person's own chat built it. */
  cadUrl?: string;
  /** The CAD built on the PC: which model did it, and how many separate bodies it has. */
  cad?: { model: string; bodies: number; at: string };
  /** How the machine moves in its film, in one sentence. */
  motion?: string;
  build?: Build;
  /** Sites or games that use it, by slug or URL. */
  usedIn: string[];
  /** What made it and what it cost — the zero-credit receipt. */
  madeWith?: string[];
};

export type Library = { v: 1; assets: Asset[]; batch?: Batch };

export class AssetError extends Error {}

const SLUG = /^[a-z0-9][a-z0-9-]{1,63}$/;
const isStage = (s: unknown): s is Stage => typeof s === "string" && (STAGES as readonly string[]).includes(s);

function normalizeCad(x: unknown, now: string): Asset["cad"] {
  const c = x as Asset["cad"] | undefined;
  if (!c || typeof c !== "object" || !/^claude-[a-z0-9-]+$/.test(String(c.model))) return undefined;
  return { model: String(c.model), bodies: Math.max(0, Number(c.bodies) || 0), at: typeof c.at === "string" ? c.at : now };
}

function normalizeBuild(x: unknown, now: string): Build | undefined {
  const b = x as Build | undefined;
  if (!b || typeof b !== "object" || !BUILD_STATES.includes(b.state) || !BUILD_STEPS.includes(b.step)) return undefined;
  return {
    state: b.state,
    step: b.step,
    note: String(b.note ?? "").slice(0, 600),
    since: typeof b.since === "string" ? b.since : now,
    at: typeof b.at === "string" ? b.at : now,
    ...(b.signin ? { signin: true } : {}),
  };
}

function normalizeBatch(x: unknown): Batch | undefined {
  const b = x as Batch | undefined;
  if (!b || typeof b !== "object" || (b.state !== "queued" && b.state !== "failed")) return undefined;
  return { theme: String(b.theme ?? "").slice(0, 80), state: b.state, note: String(b.note ?? "").slice(0, 600), since: String(b.since ?? "") };
}

/** Repair anything stored or sent: unknown fields dropped, bad ones defaulted. */
export function normalizeAsset(x: unknown, now = new Date().toISOString()): Asset | null {
  if (!x || typeof x !== "object") return null;
  const a = x as Record<string, unknown>;
  const slug = String(a.slug ?? "");
  if (!SLUG.test(slug)) return null;
  const files: Asset["files"] = {};
  const f = (a.files ?? {}) as Record<string, unknown>;
  for (const k of FILE_KINDS) if (typeof f[k] === "string" && f[k]) files[k] = String(f[k]);
  const overall = Array.isArray(a.overall_mm) && a.overall_mm.length === 3 && a.overall_mm.every((n) => Number(n) > 0) ? (a.overall_mm.map(Number) as [number, number, number]) : undefined;
  return {
    slug,
    title: String(a.title || slug).slice(0, 120),
    family: a.family ? String(a.family) : undefined,
    material: a.material ? String(a.material) : undefined,
    character: a.character ? String(a.character) : undefined,
    stage: isStage(a.stage) ? a.stage : "concept",
    source: a.source === "uploaded" ? "uploaded" : "drawn",
    created: typeof a.created === "string" ? a.created : now,
    updated: typeof a.updated === "string" ? a.updated : now,
    acceptedAt: typeof a.acceptedAt === "string" ? a.acceptedAt : undefined,
    passedAt: typeof a.passedAt === "string" ? a.passedAt : undefined,
    files,
    overall_mm: overall,
    parts: a.parts && typeof a.parts === "object" ? (a.parts as Record<string, Part>) : undefined,
    cadUrl: typeof a.cadUrl === "string" && /^https:\/\//.test(a.cadUrl) ? a.cadUrl : undefined,
    cad: normalizeCad(a.cad, now),
    motion: a.motion ? String(a.motion).slice(0, 400) : undefined,
    build: normalizeBuild(a.build, now),
    usedIn: Array.isArray(a.usedIn) ? [...new Set(a.usedIn.map(String).filter(Boolean))].slice(0, 50) : [],
    madeWith: Array.isArray(a.madeWith) ? a.madeWith.map(String).slice(0, 12) : undefined,
  };
}

export function normalizeLibrary(x: unknown): Library {
  const list = x && typeof x === "object" && Array.isArray((x as Library).assets) ? (x as Library).assets : [];
  const seen = new Map<string, Asset>();
  for (const raw of list) {
    const a = normalizeAsset(raw);
    if (a && !seen.has(a.slug)) seen.set(a.slug, a);
  }
  const batch = normalizeBatch(x && typeof x === "object" ? (x as Library).batch : undefined);
  return { v: 1, assets: sortNewest([...seen.values()]), ...(batch ? { batch } : {}) };
}

/** Newest first, by last change (the owner's rule for every list). */
export function sortNewest(list: Asset[]): Asset[] {
  return [...list].sort((a, b) => b.updated.localeCompare(a.updated) || a.slug.localeCompare(b.slug));
}

/** Add or update one asset — never a duplicate. Files and parts merge; the stage never goes backwards. */
export function upsertAsset(lib: Library, incoming: unknown, now = new Date().toISOString()): Library {
  const a = normalizeAsset(incoming, now);
  if (!a) throw new AssetError("That asset has no valid slug.");
  const prev = lib.assets.find((x) => x.slug === a.slug);
  // Only what the update CARRIES changes. The PC sends a file as just {slug, files}; spreading the
  // normalised copy would overwrite the title with the slug and blank the material and size.
  const carried = incoming && typeof incoming === "object" ? Object.keys(incoming as object) : [];
  const given = Object.fromEntries(carried.filter((k) => k in a).map((k) => [k, a[k as keyof Asset]])) as Partial<Asset>;
  const merged: Asset = prev
    ? {
        ...prev,
        ...given,
        created: prev.created,
        stage: STAGES.indexOf(a.stage) >= STAGES.indexOf(prev.stage) ? a.stage : prev.stage,
        files: { ...prev.files, ...a.files },
        parts: a.parts ?? prev.parts,
        usedIn: [...new Set([...prev.usedIn, ...a.usedIn])],
        acceptedAt: prev.acceptedAt ?? a.acceptedAt,
        updated: now,
      }
    : { ...a, updated: now };
  return { ...lib, assets: sortNewest([merged, ...lib.assets.filter((x) => x.slug !== a.slug)]) };
}

function change(lib: Library, slug: string, fn: (a: Asset) => Asset): Library {
  const a = lib.assets.find((x) => x.slug === slug);
  if (!a) throw new AssetError("That asset isn't in the library any more.");
  return { ...lib, assets: sortNewest(lib.assets.map((x) => (x.slug === slug ? fn(x) : x))) };
}

const VIEW_KINDS = ["plain", "left", "front", "top", "exploded"] as const;

/** Is this step really finished? Read from what the machine has, never from a stored flag. */
export function stepDone(a: Asset, step: BuildStep): boolean {
  switch (step) {
    case "concept": return Boolean(a.files.concept);
    case "views": return VIEW_KINDS.every((v) => a.files[v]);
    case "parts": return partCount(a) > 0;
    case "cad": return Boolean(a.cadUrl || a.cad || a.files.glb);
    case "threejs": return Boolean(a.files.glb);
    case "loop": return Boolean(a.files.loop);
  }
}

/** The first step still to do; null when the machine has everything. */
export function nextStep(a: Asset): BuildStep | null {
  return BUILD_STEPS.find((s) => !stepDone(a, s)) ?? null;
}

const queuedBuild = (a: Asset, now: string): Build => ({ state: "queued", step: nextStep(a) ?? "loop", note: "Waiting for your PC.", since: now, at: now });

/** Start (or start again) a build. Pressing it twice changes nothing: a machine only ever has one build. */
export function startBuild(lib: Library, slug: string, now = new Date().toISOString()): Library {
  return change(lib, slug, (a) => {
    if (a.stage === "concept" && a.files.concept) throw new AssetError(`Press Build it on ${a.title} first.`);
    if (!nextStep(a)) throw new AssetError(`${a.title} is already finished.`);
    if (a.build && (a.build.state === "queued" || a.build.state === "running")) return a;
    return { ...a, build: { ...queuedBuild(a, now), since: a.build?.since ?? now }, updated: now };
  });
}

/** The builder never makes weapons, copies of them or military vehicles. This catches plain words early; Opus 5.6 judges the shape itself. */
export function isWeaponIdea(text: string): boolean {
  const t = text.toLowerCase().replace(/\b(glue|heat|nail|spray|staple|caulk|massage|label) guns?\b/g, "");
  return /\b(guns?|gunship|rifles?|pistols?|revolvers?|shotguns?|firearms?|cannons?|howitzers?|missiles?|torpedo(es)?|grenades?|bombs?|warheads?|ammunition|ammo|landmines?|swords?|katanas?|crossbows?|weapons?|weaponi[sz]ed|battle ?ships?|warships?|fighter jets?|(army|battle|military) (tank|vehicle|truck|helicopter|drone)s?)\b/.test(t);
}

const NO_WEAPONS = "The 3D builder doesn't make weapons, copies of them or military vehicles. Anything else is welcome.";

/** A machine described in words: the PC draws its concept, then it waits for Build it like any other. */
export function describeAsset(lib: Library, words: string, now = new Date().toISOString()): { lib: Library; slug: string } {
  const what = words.replace(/\s+/g, " ").trim().slice(0, 400);
  if (what.length < 3) throw new AssetError("Say what the machine is, in a few words.");
  if (isWeaponIdea(what)) throw new AssetError(NO_WEAPONS);
  const thing = what.replace(/^(please\s+)?((can|could) you\s+)?(build|make|create|design|draw|model|invent)\s+(me\s+)?/i, "").replace(/^(an?|the)\s+/i, "") || what;
  const short = thing.replace(/[.!?](\s.*)?$/, "").trim() || thing;
  const title = short.charAt(0).toUpperCase() + short.slice(1, 70);
  const slug = slugFor(lib, title);
  const a: Asset = { slug, title, family: thing, stage: "concept", source: "drawn", created: now, updated: now, files: {}, usedIn: [] };
  return { lib: { ...lib, assets: sortNewest([{ ...a, build: queuedBuild(a, now) }, ...lib.assets]) }, slug };
}

/** Ask for new concepts. One batch waits at a time. */
export function askBatch(lib: Library, theme: string, now = new Date().toISOString()): Library {
  if (isWeaponIdea(theme)) throw new AssetError(NO_WEAPONS);
  if (lib.batch?.state === "queued") return lib;
  return { ...lib, batch: { theme: theme.trim().slice(0, 80), state: "queued", note: "", since: now } };
}

/** The PC finished the batch (the concepts are in the library), or says why it couldn't. */
export function endBatch(lib: Library, error = ""): Library {
  const { batch, ...rest } = lib;
  return error && batch ? { ...rest, batch: { ...batch, state: "failed", note: error.slice(0, 600) } } : rest;
}

/** What the PC reports about a build. "done" ends it: a described machine goes back to being a concept that waits for its owner. */
export function reportBuild(lib: Library, slug: string, r: { state?: unknown; step?: unknown; note?: unknown; signin?: unknown }, now = new Date().toISOString()): Library {
  return change(lib, slug, (a) => {
    if (r.state === "done") {
      const { build: _over, ...rest } = a;
      if (a.stage === "concept") return { ...rest, updated: now };
      const left = nextStep(a);
      if (left) throw new AssetError(`${a.title} isn't finished: ${left} is missing.`);
      return { ...rest, stage: "done", updated: now };
    }
    const build = normalizeBuild({ ...r, since: a.build?.since ?? now, at: now }, now);
    if (!build) throw new AssetError("That build report makes no sense.");
    return { ...a, build, updated: now };
  });
}

/** How long a "waiting" build rests before the PC tries it again by itself. */
export const RETRY_MS = 10 * 60_000;

/**
 * What the PC should do now. A build it left running (it restarted) comes
 * first, then new concepts (minutes of work), then the oldest build waiting.
 */
export function nextJob(lib: Library, pc: { signedIn: boolean }, now = Date.now()): { kind: "build"; slug: string } | { kind: "batch"; theme: string } | null {
  const builds = lib.assets.filter((a) => a.build && !a.passedAt).sort((x, y) => x.build!.since.localeCompare(y.build!.since));
  const running = builds.find((a) => a.build!.state === "running");
  if (running) return { kind: "build", slug: running.slug };
  if (lib.batch?.state === "queued") return { kind: "batch", theme: lib.batch.theme };
  const ready = builds.filter((a) => {
    const b = a.build!;
    if (b.state === "queued") return true;
    if (b.state !== "waiting") return false;
    return b.signin ? pc.signedIn : now - Date.parse(b.at) >= RETRY_MS;
  });
  // A concept to draw takes a minute, so it goes ahead of an hour of CAD.
  const pick = ready.find((a) => a.build!.step === "concept") ?? ready[0];
  return pick ? { kind: "build", slug: pick.slug } : null;
}

/** Words sent to the chief: a question to answer, new ideas to draw, or a machine to build? */
export function chiefIntent(text: string): "ask" | "batch" | "machine" | "photo" {
  const t = text.trim().toLowerCase();
  // Asked for a photo to be built, but none is attached: say so instead of drawing "this photo".
  if (/\b(this|that|the|my|attached) (photo|picture|image|pic)\b/.test(t) && !/\?\s*$/.test(t)) return "photo";
  // "Invent a machine" names nothing to draw: that is what the ideas are for.
  if (/^(please\s+)?(build|make|create|design|draw|invent|surprise)( me)?( with)?( (a|an|some|something|any))?( (new|cool|crazy))?( (machine|thing|one|asset|3d asset|3d model))?[.!]*$/.test(t)) return "batch";
  if (/\b(next|new|another|fresh)\b.{0,20}\b(batch|concepts|ideas|three|3)\b/.test(t)) return "batch";
  if (/^(please\s+)?((can|could) you\s+)?(build|make|create|design|draw|model|invent)\b/.test(t)) return "machine";
  if (/\?\s*$/.test(t) || /^(who|what|when|where|why|how|which|is|are|do|does|did|can|could|should|will|tell|explain|show|help|list|hi|hello|hey|thanks|thank)\b/.test(t)) return "ask";
  // "A brass deep-sea diving bell": a thing, named.
  return /^(an?|the|one|my)\s+\S+/.test(t) ? "machine" : "ask";
}

/** The owner said "Build it". Only a concept can be accepted. */
export function acceptAsset(lib: Library, slug: string, now = new Date().toISOString()): Library {
  return change(lib, slug, (a) => {
    if (a.stage !== "concept") throw new AssetError(`${a.title} is already past the concept stage.`);
    if (!a.files.concept) throw new AssetError(`${a.title} hasn't been drawn yet. It waits here for you when it is.`);
    const next: Asset = { ...a, stage: "accepted", acceptedAt: now, passedAt: undefined, updated: now };
    return { ...next, build: queuedBuild(next, now) };
  });
}

/** The owner passed on a concept. It stays (so the idea is never offered again) but leaves the waiting row. */
export function passAsset(lib: Library, slug: string, now = new Date().toISOString()): Library {
  return change(lib, slug, (a) => {
    if (a.stage !== "concept") throw new AssetError(`${a.title} is already being built.`);
    return { ...a, passedAt: now, build: undefined, updated: now };
  });
}

/** Undo a pass. */
export function unpassAsset(lib: Library, slug: string, now = new Date().toISOString()): Library {
  return change(lib, slug, (a) => ({ ...a, passedAt: undefined, updated: now }));
}

export function markUsedIn(lib: Library, slug: string, where: string, now = new Date().toISOString()): Library {
  const w = where.trim().slice(0, 200);
  if (!w) throw new AssetError("Say which site or game uses it.");
  return change(lib, slug, (a) => ({ ...a, usedIn: [...new Set([...a.usedIn, w])], updated: now }));
}

/** The three shelves the page shows. */
export function shelves(lib: Library) {
  const waiting = lib.assets.filter((a) => a.stage === "concept" && !a.passedAt);
  const building = lib.assets.filter((a) => a.stage !== "concept" && a.stage !== "done");
  const ready = lib.assets.filter((a) => a.stage === "done");
  const passed = lib.assets.filter((a) => a.stage === "concept" && a.passedAt);
  return { waiting, building, ready, passed };
}

/** 0..1 — how far down the pipeline an asset is. */
export function progress(a: Asset): number {
  return STAGES.indexOf(a.stage) / (STAGES.length - 1);
}

export function partCount(a: Asset): number {
  if (!a.parts) return 0;
  return Object.values(a.parts).reduce((n, p) => n + Math.max(1, Number(p.count) || 1), 0);
}

/** A copy-paste snippet for a site: a <model-viewer>-free Three.js loader of the GLB. */
export function embedSnippet(a: Asset, glbUrl: string): string {
  return [
    `<!-- ${a.title} from 3D Assets -->`,
    `<canvas id="asset-${a.slug}" style="width:100%;aspect-ratio:4/3"></canvas>`,
    `<script type="module">`,
    // esm.sh resolves "three" inside the add-ons itself; a raw CDN copy fails in the browser without an import map.
    `import * as THREE from "https://esm.sh/three@0.171.0";`,
    `import { GLTFLoader } from "https://esm.sh/three@0.171.0/examples/jsm/loaders/GLTFLoader.js";`,
    `import { OrbitControls } from "https://esm.sh/three@0.171.0/examples/jsm/controls/OrbitControls.js";`,
    `import { RoomEnvironment } from "https://esm.sh/three@0.171.0/examples/jsm/environments/RoomEnvironment.js";`,
    `const c = document.getElementById("asset-${a.slug}");`,
    `const r = new THREE.WebGLRenderer({ canvas: c, antialias: true, alpha: true });`,
    `r.toneMapping = THREE.ACESFilmicToneMapping; r.setPixelRatio(Math.min(2, devicePixelRatio));`,
    `const s = new THREE.Scene(); s.environment = new THREE.PMREMGenerator(r).fromScene(new RoomEnvironment(), 0.04).texture; s.environmentIntensity = 0.7;`,
    `const sun = new THREE.DirectionalLight(0xffffff, 2.2); sun.position.set(3, 5, 4); s.add(sun);`,
    `const cam = new THREE.PerspectiveCamera(35, 4 / 3, 0.01, 200);`,
    `const o = new OrbitControls(cam, c); o.enableDamping = true; o.autoRotate = !matchMedia("(prefers-reduced-motion: reduce)").matches;`,
    `new GLTFLoader().load(${JSON.stringify(glbUrl)}, (g) => {`,
    `  const b = new THREE.Box3().setFromObject(g.scene), d = b.getSize(new THREE.Vector3()).length();`,
    `  g.scene.position.sub(b.getCenter(new THREE.Vector3())); cam.position.set(d * 0.9, d * 0.55, d * 0.9); s.add(g.scene);`,
    `}, undefined, (e) => console.error("3D asset did not load:", e));`,
    `r.setAnimationLoop(() => { cam.aspect = c.clientWidth / c.clientHeight; cam.updateProjectionMatrix(); r.setSize(c.clientWidth, c.clientHeight, false); o.update(); r.render(s, cam); });`,
    `</script>`,
  ].join("\n");
}

/** The GLB's file name once downloaded; the embed loads this name from beside the page. */
export const glbName = (a: Pick<Asset, "slug">) => `${a.slug}.glb`;

/** The GLB as a download with that name. A Storage link is another origin, where the browser ignores
 *  <a download="…">, so the name has to travel in the link itself. */
export function glbDownloadUrl(a: Pick<Asset, "slug">, url: string): string {
  return downloadUrl(url, glbName(a));
}

/** Any file of ours as a download with a name of its own. */
export const downloadUrl = (url: string, name: string): string =>
  /^https?:/.test(url) ? `${url}${url.includes("?") ? "&" : "?"}download=${encodeURIComponent(name)}` : url;

/** What a storage key looks like, for the routes that serve one file. */
export const FILE_KEY = /^[a-z0-9][a-z0-9-]{1,63}\/[a-z]+\.(jpg|jpeg|png|webp|glb|mp4)$/;

/** Storage key for one file of one asset. Safe by construction. */
export function fileKey(slug: string, kind: FileKind, ext: string): string {
  if (!SLUG.test(slug)) throw new AssetError("Bad slug.");
  if (!(FILE_KINDS as readonly string[]).includes(kind)) throw new AssetError("Bad file kind.");
  const e = ext.toLowerCase().replace(/^\./, "");
  if (!/^(jpg|jpeg|png|webp|glb|mp4)$/.test(e)) throw new AssetError("That file type isn't stored here.");
  return `${slug}/${kind}.${e}`;
}

export const CONTENT_TYPE: Record<string, string> = {
  jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", glb: "model/gltf-binary", mp4: "video/mp4",
};

/** A slug from words, unique in this library. */
export function slugFor(lib: Library, words: string): string {
  const base = words.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 48) || "asset";
  const b = base.length < 2 ? `${base}-asset` : base;
  const taken = new Set(lib.assets.map((a) => a.slug));
  if (!taken.has(b)) return b;
  for (let i = 2; ; i++) if (!taken.has(`${b}-${i}`)) return `${b}-${i}`;
}

/** The owner's own picture: accepted on arrival (they chose it), waiting for its views. */
export function addUpload(lib: Library, title: string, conceptKey: string, now = new Date().toISOString()): { lib: Library; slug: string } {
  const slug = conceptKey.split("/")[0];
  const clean = title.trim().slice(0, 120) || "My upload";
  const next = upsertAsset(lib, { slug, title: clean, stage: "accepted", source: "uploaded", acceptedAt: now, files: { concept: conceptKey }, madeWith: ["your photo"] }, now);
  return { lib: startBuild(next, slug, now), slug };
}

/** What a data URL carries, or null. Pictures only, at most 8 MB. */
export function parseImageDataUrl(d: unknown): { ext: string; bytes: Buffer } | null {
  if (typeof d !== "string") return null;
  const m = /^data:image\/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=]+)$/.exec(d);
  if (!m) return null;
  const bytes = Buffer.from(m[2], "base64");
  if (!bytes.length || bytes.length > 8 * 1024 * 1024) return null;
  return { ext: m[1] === "jpeg" ? "jpg" : m[1], bytes };
}
