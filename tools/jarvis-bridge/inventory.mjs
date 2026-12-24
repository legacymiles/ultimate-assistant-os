// ---------------------------------------------------------------------------
// What this PC has actually DOWNLOADED: every model weight on the disk.
//
// WHY THE BRIDGE AND NOT THE HUB
//
// The hub runs on Cloudflare. It cannot see C:\pinokio, and it never will. The
// only process that can tell the truth about which models are on this machine
// is one running on this machine, which is this one. So the page asks the
// bridge, the bridge reads the disk, and the answer is whatever is there at the
// moment it was asked — never a list anybody typed in.
//
// THAT IS THE WHOLE POINT. The owner deleted Qwen 2511 from the laptop and
// expected it to leave the Router by itself. A hand-written catalog cannot do
// that; a directory read does it for free. Nothing here remembers a model: if
// the file is gone, the row is gone on the next refresh.
//
// This module does I/O and nothing else. It reports file facts — name, path,
// bytes, when it changed — and says nothing about what a model is FOR. That
// judgement lives in src/lib/new-jarvis/inventory.ts, in the hub, where it is
// pure and tested without a PC. Keeping meaning out of here is deliberate: a
// classifier on this side could never be run by `npm test`.
//
//   POST /models/inventory   → { scannedAt, roots, files, apps, bionic }
// ---------------------------------------------------------------------------

import { execFileSync } from "node:child_process";
import { readdirSync, realpathSync, statSync } from "node:fs";
import { homedir, totalmem } from "node:os";
import { join, sep } from "node:path";

/**
 * Extensions that are a model, and nothing else.
 *
 * `.bin` earns its place through the size floor, not through trust. Half of a
 * Hugging Face checkout is `.bin` files that are tokenizer data — but those are
 * kilobytes, and MIN_BYTES below is eight megabytes. Leaving `.bin` out cost
 * the owner the two they asked for by name: Seed-VC's speaker encoder, which is
 * the whole speech-to-speech lane, and every `pytorch_model.bin` in the Hugging
 * Face cache.
 */
export const WEIGHT_EXT = [".safetensors", ".gguf", ".ckpt", ".pt", ".pth", ".onnx", ".sft", ".bin"];

/**
 * The floor, in bytes. 8 MB.
 *
 * Small enough that a slim LoRA still counts, large enough that a config blob
 * saved with a model extension does not. Measured against the owner's own
 * folders: the smallest real thing there is a LoRA at ~140 MB and the largest
 * stray is well under 2 MB.
 */
export const MIN_BYTES = 8 * 1024 * 1024;

/** Stop the walk before it reaches a venv. Depth is from the root itself. */
const MAX_DEPTH = 3;
/** A ceiling so a mis-configured root cannot return a hundred thousand rows. */
const MAX_FILES = 1500;

/**
 * Folders that never hold a model the owner chose to download, and always hold
 * thousands of files. Skipped by name at every level.
 */
const SKIP = new Set([
  "venv",
  "node_modules",
  "__pycache__",
  ".git",
  ".cache",
  "site-packages",
  "outputs",
  "temp",
  "tmp",
]);

const HOME = homedir();
/** Where Pinokio keeps its installed apps. Overridable for a different drive. */
const PINOKIO = process.env.PINOKIO_HOME || "C:\\pinokio";

/**
 * Every place on this PC that can hold a downloaded model.
 *
 * Each root carries the app it belongs to, because "Flux 2 Klein" means
 * something different sitting in WanGP's ckpts than it would in a ComfyUI
 * folder — the engine is half of what a model IS to the owner.
 *
 * Pinokio's apps are discovered rather than listed: the owner installs and
 * removes them, so `C:\pinokio\api\*` is read at scan time and each app
 * contributes its own weight folders. On 23 Dec 2026 that is `wan` alone;
 * ComfyUI was removed and nothing had to change here.
 */
export function roots() {
  const out = [];

  for (const app of pinokioApps()) {
    const base = join(PINOKIO, "api", app, "app");
    for (const [folder, note] of [
      ["ckpts", "checkpoints"],
      ["loras", "LoRAs"],
      ["finetunes", "finetunes"],
      ["models", "models"],
      // The lane the first version missed. WanGP's post-processing tools keep
      // their own weights here — Seed-VC's speaker encoder is the owner's whole
      // speech-to-speech ability, and it was invisible.
      ["postprocessing", "post-processing"],
    ]) {
      out.push({ id: `${app}:${folder}`, app, label: `${app} · ${note}`, path: join(base, folder) });
    }
  }

  // Bionic (LM Studio, renamed Dec 2026) keeps its GGUFs here whatever port it
  // serves on, so the downloads are visible even with Bionic closed.
  out.push({ id: "bionic", app: "bionic", label: "Bionic · GGUF", path: join(HOME, ".lmstudio", "models") });

  // LiveTalking: the talking face. It is a plain clone under C:\dev rather than
  // a Pinokio app, so nothing above would ever have found it.
  out.push({
    id: "livetalking",
    app: "livetalking",
    label: "LiveTalking · lip sync",
    path: process.env.LIVETALKING_HOME || "C:\\dev\\livetalking",
    depth: 3,
  });

  // The two shared caches every Python tool downloads into. They are where a
  // model lands when the tool that wanted it does not keep its own folder —
  // Jarvis's own speaking voice (Phonon) lives in the first and the face
  // detector the lip sync needs lives in the second.
  out.push({
    id: "huggingface",
    app: "huggingface",
    label: "Hugging Face cache",
    path: join(HOME, ".cache", "huggingface", "hub"),
    // models--org--name / snapshots / <sha> / file.ext is four deep before a
    // single weight, so this root needs a longer leash than the rest.
    depth: 6,
  });
  out.push({
    id: "torch",
    app: "torch",
    label: "PyTorch cache",
    path: join(HOME, ".cache", "torch", "hub", "checkpoints"),
    depth: 2,
  });

  return out.filter((r) => isDir(r.path));
}

/** The apps Pinokio has installed, newest-looking first is not needed — sorted. */
export function pinokioApps() {
  const dir = join(PINOKIO, "api");
  if (!isDir(dir)) return [];
  try {
    return readdirSync(dir, { withFileTypes: true })
      .filter((e) => e.isDirectory() && !e.name.startsWith("."))
      .map((e) => e.name)
      .sort();
  } catch {
    return [];
  }
}

function isDir(path) {
  try {
    return statSync(path).isDirectory();
  } catch {
    return false;
  }
}

/**
 * Every weight file under one root.
 *
 * Returns paths relative to the root, because that relative path is what tells
 * the hub which family a file belongs to — `minimax_h3/…` and `loras/wan/…`
 * are the difference between a video model and an add-on for one.
 */
export function walk(root, depth = MAX_DEPTH, budget = { left: MAX_FILES, seen: new Set() }) {
  const found = [];
  let entries;
  try {
    entries = readdirSync(root, { withFileTypes: true });
  } catch {
    return found;
  }
  for (const entry of entries) {
    if (budget.left <= 0) break;
    const full = join(root, entry.name);
    if (entry.isDirectory()) {
      if (depth <= 1 || SKIP.has(entry.name.toLowerCase())) continue;
      for (const child of walk(full, depth - 1, budget)) {
        found.push({ ...child, rel: `${entry.name}/${child.rel}` });
      }
      continue;
    }
    const lower = entry.name.toLowerCase();
    if (!WEIGHT_EXT.some((e) => lower.endsWith(e))) continue;
    let info;
    try {
      info = statSync(full);
    } catch {
      continue;
    }
    if (info.size < MIN_BYTES) continue;
    // The Hugging Face cache keeps one blob and points every snapshot of a
    // model at it. statSync follows the link, so three revisions of Phonon
    // looked like 180 MB of disk when they are 60 MB and one file. A storage
    // chart that triple-counts is worse than no storage chart, so the real
    // path is the identity and a repeat is skipped.
    let real = full;
    try {
      real = realpathSync(full);
    } catch {
      // A broken link. Counting it once under its own name is honest enough.
    }
    if (budget.seen) {
      if (budget.seen.has(real)) continue;
      budget.seen.add(real);
    }
    budget.left -= 1;
    found.push({ name: entry.name, rel: entry.name, path: full, bytes: info.size, at: info.mtime.toISOString() });
  }
  return found;
}

/**
 * The scan.
 *
 * Synchronous on purpose: it is a few directory reads of a few hundred entries,
 * it runs when a page is opened and not on a timer, and an async walk here
 * would buy milliseconds at the cost of being harder to reason about. Measured
 * at well under 200 ms across 69 GB of checkpoints on the owner's laptop.
 */
export function scan() {
  const scannedAt = new Date().toISOString();
  const budget = { left: MAX_FILES, seen: new Set() };
  const files = [];
  const seen = [];

  for (const root of roots()) {
    const found = walk(root.path, root.depth ?? MAX_DEPTH, budget);
    seen.push({
      id: root.id,
      app: root.app,
      label: root.label,
      path: root.path,
      files: found.length,
      bytes: found.reduce((sum, f) => sum + f.bytes, 0),
    });
    for (const f of found) {
      files.push({ ...f, root: root.id, app: root.app });
    }
  }

  return {
    scannedAt,
    machine: hostLabel(),
    memory: memoryOf(),
    roots: seen,
    files,
    apps: pinokioApps(),
    truncated: budget.left <= 0,
  };
}

/**
 * What this machine has to hold a model in: the card, and the RAM behind it.
 *
 * Both numbers matter and people reach for the wrong one. A 6GB card does not
 * mean a 6GB ceiling — WanGP streams a model's layers through the card from
 * system memory, which is how a 49GB video model runs on this laptop at all.
 * The thing that actually kills a render here is RAM plus pagefile, not VRAM.
 * So the page needs both, and it must read them rather than assume them: this
 * same code runs on whatever machine the bridge is on.
 *
 * nvidia-smi is absent on a machine with no NVIDIA card, and that is not an
 * error — the answer is simply that the card is unknown.
 */
function memoryOf() {
  const ramMb = Math.round(totalmem() / (1024 * 1024));
  try {
    const out = execFileSync("nvidia-smi", ["--query-gpu=name,memory.total", "--format=csv,noheader,nounits"], {
      encoding: "utf8",
      timeout: 4000,
      windowsHide: true,
    });
    const [name, mb] = (out.split(/\r?\n/)[0] || "").split(",");
    const vramMb = Number((mb || "").trim());
    if (name && Number.isFinite(vramMb) && vramMb > 0) {
      return { ramMb, gpu: name.trim(), vramMb };
    }
  } catch {
    // No NVIDIA card, or no driver. The RAM figure still stands.
  }
  return { ramMb };
}

/** Which machine this is, so a cached scan on the phone can say whose it was. */
function hostLabel() {
  return (process.env.COMPUTERNAME || process.env.HOSTNAME || "this PC").trim();
}

/** The folder a model sits in, for "open the folder" on the page. */
export function folderOf(path) {
  const cut = path.lastIndexOf(sep);
  return cut > 0 ? path.slice(0, cut) : path;
}

// ---------------------------------------------------------------------------
// THE OTHER HALF OF THE DISK: media.
//
// The owner asked where their storage is going, and models are only part of the
// answer. Every render WanGP has ever made, every song workspace, every clip
// pulled off a social link — those are downloads too, and none of them are a
// model, so the scan above is blind to all of it.
//
// This counts rather than lists. There are thousands of files; a page that
// named each one would be a file manager. What a person wants is "1.8 GB of
// renders, 629 files, here is the folder", so that is what comes back.
//
//   POST /models/media   → { at, places }
// ---------------------------------------------------------------------------

/** What counts as media, grouped the way the page groups it. */
export const MEDIA_KINDS = {
  video: [".mp4", ".mov", ".webm", ".mkv", ".avi", ".m4v"],
  image: [".png", ".jpg", ".jpeg", ".webp", ".gif", ".avif", ".tif"],
  audio: [".mp3", ".wav", ".flac", ".m4a", ".ogg", ".aac"],
  shape: [".glb", ".gltf", ".fbx", ".obj", ".blend", ".usdz"],
};

/** Below this a file is an icon or a UI asset, not something that was made. */
const MEDIA_MIN = 256 * 1024;
/** Media folders nest deeper than model folders — a song workspace is 4 down. */
const MEDIA_DEPTH = 7;

/**
 * The folders that hold what this machine has made or downloaded.
 *
 * Deliberately a named list and not a disk sweep: a sweep of C: takes minutes,
 * wanders into Windows itself, and would put the owner's private pictures in a
 * chart they open in front of people. These are the places their own tools
 * write to, each one named in the repo's own CLAUDE.md.
 */
export function mediaPlaces() {
  const repo = process.env.UAOS_HOME || join(HOME, "Projects", "ultimate-assistant-os");
  const out = [
    { id: "renders", label: "Renders from WanGP", what: "Every image and clip your own card has made.", path: join(PINOKIO, "api", "wan", "app", "outputs") },
    { id: "songs", label: "Music video workspaces", what: "Song folders: stems, scenes, clips and final cuts.", path: "C:\\dev\\music-video-studio" },
    { id: "livetalking", label: "LiveTalking", what: "The talking-face app's own clips and data.", path: "C:\\dev\\livetalking" },
    { id: "vault", label: "Jarvis Vault", what: "Notes, and whatever you have filed with them.", path: join(HOME, "Jarvis Vault") },
    { id: "downloads", label: "Downloads", what: "Windows' own Downloads folder.", path: join(HOME, "Downloads") },
    { id: "videos", label: "Videos", what: "Windows' own Videos folder.", path: join(HOME, "Videos") },
    { id: "sitefiles", label: "Files the website serves", what: "Pictures and clips committed into the app itself.", path: join(repo, "public") },
  ];
  return out.filter((p) => isDir(p.path));
}

/** Count one folder's media, by kind, without listing a single file. */
export function countMedia(dir, depth = MEDIA_DEPTH, budget = { left: 120000 }) {
  const tally = { files: 0, bytes: 0, newestAt: "", kinds: { video: 0, image: 0, audio: 0, shape: 0 } };
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return tally;
  }
  for (const entry of entries) {
    if (budget.left <= 0) break;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (depth <= 1 || SKIP.has(entry.name.toLowerCase()) || entry.name.startsWith(".next")) continue;
      const inner = countMedia(full, depth - 1, budget);
      tally.files += inner.files;
      tally.bytes += inner.bytes;
      for (const k of Object.keys(tally.kinds)) tally.kinds[k] += inner.kinds[k];
      if (inner.newestAt > tally.newestAt) tally.newestAt = inner.newestAt;
      continue;
    }
    const lower = entry.name.toLowerCase();
    const kind = Object.keys(MEDIA_KINDS).find((k) => MEDIA_KINDS[k].some((e) => lower.endsWith(e)));
    if (!kind) continue;
    let info;
    try {
      info = statSync(full);
    } catch {
      continue;
    }
    if (info.size < MEDIA_MIN) continue;
    budget.left -= 1;
    tally.files += 1;
    tally.bytes += info.size;
    tally.kinds[kind] += info.size;
    const at = info.mtime.toISOString();
    if (at > tally.newestAt) tally.newestAt = at;
  }
  return tally;
}

/** Every media place, measured. */
export function media() {
  const budget = { left: 120000 };
  const places = mediaPlaces().map((place) => ({ ...place, ...countMedia(place.path, MEDIA_DEPTH, budget) }));
  return { at: new Date().toISOString(), machine: hostLabel(), places, truncated: budget.left <= 0 };
}
