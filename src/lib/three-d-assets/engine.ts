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
  /** Link to the 3D Builds CAD artifact. */
  cadUrl?: string;
  /** Sites or games that use it, by slug or URL. */
  usedIn: string[];
  /** What made it and what it cost — the zero-credit receipt. */
  madeWith?: string[];
};

export type Library = { v: 1; assets: Asset[] };

export class AssetError extends Error {}

const SLUG = /^[a-z0-9][a-z0-9-]{1,63}$/;
const isStage = (s: unknown): s is Stage => typeof s === "string" && (STAGES as readonly string[]).includes(s);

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
  return { v: 1, assets: sortNewest([...seen.values()]) };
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
  return { v: 1, assets: sortNewest([merged, ...lib.assets.filter((x) => x.slug !== a.slug)]) };
}

function change(lib: Library, slug: string, fn: (a: Asset) => Asset): Library {
  const a = lib.assets.find((x) => x.slug === slug);
  if (!a) throw new AssetError("That asset isn't in the library any more.");
  return { v: 1, assets: sortNewest(lib.assets.map((x) => (x.slug === slug ? fn(x) : x))) };
}

/** The owner said "Build it". Only a concept can be accepted. */
export function acceptAsset(lib: Library, slug: string, now = new Date().toISOString()): Library {
  return change(lib, slug, (a) => {
    if (a.stage !== "concept") throw new AssetError(`${a.title} is already past the concept stage.`);
    return { ...a, stage: "accepted", acceptedAt: now, passedAt: undefined, updated: now };
  });
}

/** The owner passed on a concept. It stays (so the idea is never offered again) but leaves the waiting row. */
export function passAsset(lib: Library, slug: string, now = new Date().toISOString()): Library {
  return change(lib, slug, (a) => {
    if (a.stage !== "concept") throw new AssetError(`${a.title} is already being built.`);
    return { ...a, passedAt: now, updated: now };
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
  return /^https?:/.test(url) ? `${url}${url.includes("?") ? "&" : "?"}download=${encodeURIComponent(glbName(a))}` : url;
}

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
  return { lib: next, slug };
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
