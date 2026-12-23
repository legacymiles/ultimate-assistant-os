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
import { readdirSync, statSync } from "node:fs";
import { homedir, totalmem } from "node:os";
import { join, sep } from "node:path";

/**
 * Extensions that are a model, and nothing else.
 *
 * `.bin` is deliberately absent. Half of a Hugging Face checkout is `.bin`
 * files that are tokenizer data, and listing those as models is how a page
 * about "which models do I have" becomes a page about files.
 */
export const WEIGHT_EXT = [".safetensors", ".gguf", ".ckpt", ".pt", ".pth", ".onnx", ".sft"];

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
    ]) {
      out.push({ id: `${app}:${folder}`, app, label: `${app} · ${note}`, path: join(base, folder) });
    }
  }

  // Bionic (LM Studio, renamed Dec 2026) keeps its GGUFs here whatever port it
  // serves on, so the downloads are visible even with Bionic closed.
  out.push({ id: "bionic", app: "bionic", label: "Bionic · GGUF", path: join(HOME, ".lmstudio", "models") });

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
export function walk(root, depth = MAX_DEPTH, budget = { left: MAX_FILES }) {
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
  const budget = { left: MAX_FILES };
  const files = [];
  const seen = [];

  for (const root of roots()) {
    const found = walk(root.path, MAX_DEPTH, budget);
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
