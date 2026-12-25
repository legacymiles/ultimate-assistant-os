// ---------------------------------------------------------------------------
// What the files on the owner's PC MEAN.
//
// tools/jarvis-bridge/inventory.mjs reads the disk and reports file facts and
// nothing else — name, folder, bytes, when it changed. This module turns those
// into the only thing worth looking at: the models themselves.
//
// Two decisions make this page readable rather than a directory listing.
//
// ONE MODEL IS MANY FILES. MiniMax H3 on this machine is six files: two 21 GB
// transformers, a video VAE, an audio VAE, a latent upscaler and two turbo
// LoRAs. Six rows for one thing the owner picks once is a file browser, not an
// inventory. So files are folded into FAMILIES, and a family says how much disk
// it costs in total.
//
// NOTHING IS REMEMBERED. There is no list of known models to fall out of date.
// A family exists because a file for it exists right now; delete the file and
// the family is simply not in the next answer. That is the behaviour the owner
// asked for in one sentence — "i just deleted qwen 2511 so it would be auto
// removed without me saying it" — and it only works if no hand-written catalog
// is allowed to disagree with the disk.
//
// Pure. Tested without a PC.
// ---------------------------------------------------------------------------

/** One weight file, exactly as the bridge reports it. */
export interface WeightFile {
  name: string;
  /** Path inside its root, e.g. `minimax_h3/minimax_h3_video_vae_int8.safetensors`. */
  rel: string;
  path: string;
  bytes: number;
  /** ISO. When the file last changed — in practice, when it finished downloading. */
  at: string;
  /** Which root it came from, e.g. `wan:ckpts`. */
  root: string;
  /** Which app's folder, e.g. `wan` or `bionic`. */
  app: string;
}

export interface ScanRoot {
  id: string;
  app: string;
  label: string;
  path: string;
  files: number;
  bytes: number;
}

/** What the machine has to hold a model in. Absent on an older scan. */
export interface Memory {
  ramMb: number;
  gpu?: string;
  vramMb?: number;
}

export interface Scan {
  scannedAt: string;
  machine: string;
  memory?: Memory;
  roots: ScanRoot[];
  files: WeightFile[];
  apps: string[];
  truncated?: boolean;
}

/**
 * How a model runs on THIS machine — not whether it "fits on the 6GB card".
 *
 * That question was asked and the answer would have been a lie. WanGP streams
 * a model's layers through the card from system memory, so a 49GB video model
 * runs perfectly well on a 6GB laptop card; a flat "does not fit" badge beside
 * MiniMax H3 would have told the owner to delete the thing they use most. What
 * is true, and what they actually feel, is the SPEED: a model small enough to
 * sit on the card is quick, one streamed from RAM takes minutes, and one
 * bigger than the machine's memory goes to the pagefile and may not finish at
 * all — which is how H3 renders have died here before.
 *
 * The weights are not the whole working set, so the thresholds are deliberately
 * generous rather than exact: this says which of three worlds you are in, and
 * never pretends to predict a megabyte.
 *
 * It is asked about ONE weight, never a family's total. MiniMax H3 is 57GB on
 * this disk, but that is eight files of which two are alternative 21GB
 * checkpoints — you run one of them. Summing the folder would have told the
 * owner their main video engine cannot run on a machine it runs on every day.
 * `biggestMain` is how a caller gets the right number.
 */
export type RunsHere = "card" | "ram" | "swap" | "unknown";

export interface RunVerdict {
  where: RunsHere;
  /** What the owner reads. Plain words, no jargon, no numbers they must convert. */
  text: string;
}

const MB = 1024 * 1024;

export function runsHere(bytes: number, memory?: Memory): RunVerdict {
  if (!memory || !Number.isFinite(memory.ramMb) || memory.ramMb <= 0) {
    return { where: "unknown", text: "" };
  }
  // Leave the card a fifth of itself for everything that is not weights.
  if (memory.vramMb && bytes <= memory.vramMb * MB * 0.8) {
    return { where: "card", text: "fits on your card \u2014 quick" };
  }
  // And the machine a quarter of its RAM for Windows and the app itself.
  if (bytes <= memory.ramMb * MB * 0.75) {
    return { where: "ram", text: "streams from memory \u2014 minutes, not seconds" };
  }
  return { where: "swap", text: "bigger than this PC's memory \u2014 it will crawl, and may not finish" };
}

/**
 * The biggest single weight you would actually load from a family — the main
 * checkpoint, not the VAE or the LoRAs beside it, and not all of them added up.
 */
export function biggestMain(family: Family): number {
  const mains = family.files.filter((f) => f.role === "main");
  const pool = mains.length > 0 ? mains : family.files;
  return pool.reduce((most, f) => (f.bytes > most ? f.bytes : most), 0);
}

/** What a model is for, in the owner's terms rather than the vendor's. */
export type ModelKind = "image" | "video" | "music" | "voice" | "chat" | "sees" | "tool";

export const KIND_LABEL: Record<ModelKind, string> = {
  image: "Pictures",
  video: "Video",
  music: "Music & sound",
  voice: "Voice & talking faces",
  chat: "Models you can talk to",
  sees: "Models that look at things",
  tool: "Tools",
};

export const KIND_NOTE: Record<ModelKind, string> = {
  image: "Draws and edits stills on your own graphics card. Free, and nothing leaves the machine.",
  video: "Turns a still into a moving shot. Free, and slow — minutes, not seconds.",
  music: "Writes, sings and reads music.",
  voice:
    "Speaking, lip sync and voice swapping \u2014 text to speech, speech to speech, and making a still face talk.",
  chat: "GGUF models in Bionic. Free and uncensored, and smaller than any Claude.",
  sees: "Shown a picture, they write about what is in it.",
  tool: "Small, single-job models the bigger ones lean on.",
};

/** Reading order: what the owner makes most often, first. */
export const KIND_ORDER: ModelKind[] = ["video", "image", "voice", "music", "chat", "sees", "tool"];

/** Which half of a family a file is. */
export type Role = "main" | "part" | "addon";

export const ROLE_LABEL: Record<Role, string> = {
  main: "the model",
  part: "part of it",
  addon: "add-on",
};

interface Rule {
  /** Matched against the lower-cased relative path. */
  test: RegExp;
  family: string;
  kind: ModelKind;
  /** One line, in plain words, about what it makes. */
  what: string;
}

/**
 * Who each file belongs to. First match wins, so the order is the rule.
 *
 * TWO ORDERINGS WERE LEARNED FROM THE OWNER'S OWN DISK, not guessed:
 *
 *  - Viggle is first. Its weight sits in MiniMax H3's folder and is named
 *    `Viggle-Animate-pruned_rank8_int8_convrot`, so an H3-first order files the
 *    person-swap model as a plain video model and the owner loses the one row
 *    that says "this is the one that puts someone into a clip".
 *
 *  - Qwen comes before MiniMax H3, because the vision model that reads pictures
 *    FOR H3 is called `qwen3vl-32B-MiniMax-H3-Q2_K.gguf`. Checked the other way
 *    round it was counted as a third H3 transformer, which is exactly the kind
 *    of quiet wrongness this page exists to not have.
 */
const RULES: Rule[] = [
  {
    test: /viggle/,
    family: "Viggle Animate",
    kind: "video",
    what: "Puts a person you choose into a video someone else is in.",
  },
  {
    test: /qwen3[-_]?vl|qwen3vl/,
    family: "Qwen3-VL 32B",
    kind: "sees",
    what: "Looks at your pictures and writes the prompt from what it sees.",
  },
  {
    test: /qwen/,
    family: "Qwen 3",
    kind: "tool",
    what: "Reads your words for the video models — their prompt encoder.",
  },
  {
    test: /minimax[-_]?h3|(^|\/)h3[-_]/,
    family: "MiniMax H3",
    kind: "video",
    what: "The main video engine: a still photo becomes a moving shot with sound.",
  },
  {
    test: /flux/,
    family: "Flux 2 Klein",
    kind: "image",
    what: "Draws and edits pictures. The default for every still here.",
  },
  {
    test: /wan2\.?1|wan2\.?2|(^|\/)wan[-_]/,
    family: "Wan 2.1",
    kind: "video",
    what: "The older video engine — quicker than H3 on a short clip.",
  },
  { test: /ltx/, family: "LTX Video", kind: "video", what: "A fast video model for short takes." },
  { test: /hunyuan/, family: "Hunyuan", kind: "video", what: "Tencent's video model." },
  {
    test: /yue2?|ace[-_]?step/,
    family: "YuE 2",
    kind: "music",
    what: "Writes and sings a whole song from a line of words.",
  },
  {
    test: /sheetsage/,
    family: "SheetSage 2",
    kind: "music",
    what: "Listens to a song and writes down what it is playing.",
  },
  {
    test: /rembg|u2net|birefnet/,
    family: "RemBG",
    kind: "tool",
    what: "Cuts a person or an object out of a picture.",
  },

  // ---- Voice, speech and talking faces -------------------------------
  //
  // The lane the first version of this page left out entirely, and the owner
  // noticed within a day: "the live talking and tts and sts models". Each of
  // the three is a different job and gets its own row, named for the job and
  // not for the paper it came from.
  {
    // Live talking. Wav2Lip is what LiveTalking drives; the others are the
    // same job by other names, and cost nothing to recognise in advance.
    test: /wav2lip|musetalk|ernerf|sadtalker|syncnet|liveportrait/,
    family: "Wav2Lip",
    kind: "voice",
    what: "Live talking: makes a still face speak in time with a voice.",
  },
  {
    // Jarvis's own speaking voice, on the CPU. See phonon-local-tts.
    test: /phonon/,
    family: "Phonon",
    kind: "voice",
    what: "Text to speech: Jarvis's own speaking voice, on the processor rather than the card.",
  },
  {
    // Speech to speech. campplus is Seed-VC's speaker encoder, which IS the
    // ability — without it there is no voice to convert to.
    test: /seedvc|seed[-_]vc|campplus|(^|\/)rvc(\/|[-_])|so[-_]?vits/,
    family: "Seed-VC",
    kind: "voice",
    what: "Speech to speech: keeps the words and the timing, swaps whose voice says them.",
  },
  {
    test: /xtts|styletts|piper|kokoro|f5[-_]?tts|chatterbox|(^|\/)bark(\/|[-_])|coqui|vits/,
    family: "Text to speech",
    kind: "voice",
    what: "Text to speech: types words and says them aloud.",
  },
  {
    test: /whisper|wav2vec|paraformer/,
    family: "Whisper",
    kind: "voice",
    what: "Speech to text: writes down what was said in a recording.",
  },
  {
    test: /s3fd|retinaface|face[-_]?detect|scrfd|yolo[-_]?face/,
    family: "Face finder",
    kind: "tool",
    what: "Finds the face in a frame, so the lip sync knows where the mouth is.",
  },
  {
    test: /mmaudio|prismaudio|audiogen/,
    family: "MMAudio",
    kind: "music",
    what: "Listens to a silent clip and writes the sound for it.",
  },
  {
    test: /(^|\/)rife(\/|[-_])|film[-_]?net|interp/,
    family: "RIFE",
    kind: "tool",
    what: "Fills in frames between frames, so a clip runs smoother.",
  },
  {
    test: /seedvr|flashvsr|esrgan|swinir|chain[-_]?of[-_]?zoom/,
    family: "Upscaler",
    kind: "tool",
    what: "Makes a finished picture or clip bigger without going soft.",
  },
];

/** The supporting halves. A VAE is not a model anybody picks. */
const PART = /vae|tokenizer|text[-_]?encoder|mmproj|upscaler|clip|t5|encoder/;
const ADDON = /(^|\/)loras?(\/|$)|[-_]lora[-_.]|turbo|distill|causvid|lightx2v/;

/**
 * Pretty name for a GGUF in Bionic.
 *
 * Bionic's folders are `publisher/Model-Name-GGUF/file.gguf`, so the middle
 * segment is already the name its author chose. Using it keeps the Router and
 * the chat's model menu calling the same model the same thing.
 */
function bionicFamily(rel: string): string {
  const parts = rel.split("/");
  const folder = parts.length > 1 ? parts[parts.length - 2] : parts[0];
  return folder.replace(/-GGUF$/i, "").replace(/[-_]/g, " ").trim();
}

export interface Described {
  family: string;
  kind: ModelKind;
  what: string;
  role: Role;
}

/** Which model a file belongs to, what that model does, and which half it is. */
export function describe(file: WeightFile): Described {
  const rel = file.rel.toLowerCase();
  const role: Role = ADDON.test(rel) ? "addon" : PART.test(rel) ? "part" : "main";

  // Bionic's folder is the authority for its own models. Running them through
  // the rules below would file "Muse Glimmer" under nothing and "Qwen3.5 4B"
  // under the video models' prompt encoder.
  if (file.app === "bionic") {
    const family = bionicFamily(file.rel);
    const projector = /mmproj/.test(rel);
    return {
      family,
      // An mmproj file is the eyes of the model beside it, not a model.
      kind: "chat",
      what: /abliterated|uncensored/.test(rel)
        ? "Runs on your own card, free, and never refuses."
        : "Runs on your own card, free and private.",
      role: projector ? "part" : role === "addon" ? "addon" : "main",
    };
  }

  for (const rule of RULES) {
    if (rule.test.test(rel)) return { family: rule.family, kind: rule.kind, what: rule.what, role };
  }

  // Unknown, and said so. Inventing a description for a file nobody wrote a
  // rule for is how this page would start lying the week after it shipped.
  return {
    family: file.name.replace(/\.(safetensors|gguf|ckpt|pt|pth|onnx|sft|bin)$/i, "").replace(/[-_]/g, " "),
    kind: "tool",
    what: "Downloaded here. Nothing in Jarvis claims to know what it is yet.",
    role,
  };
}

export interface Family {
  /** Stable across scans: the family name is the identity. */
  id: string;
  name: string;
  kind: ModelKind;
  what: string;
  /** Which app's folders it lives in, e.g. ["wan"]. */
  apps: string[];
  bytes: number;
  /** Every file, biggest first, so the main weight reads first. */
  files: (WeightFile & { role: Role })[];
  mains: number;
  parts: number;
  addons: number;
  /** ISO of the newest file — when this family last gained or changed a part. */
  newestAt: string;
  /** The folder of its biggest file, for "show me on the PC". */
  folder: string;
}

/** The engine a family runs in, named the way the owner names it. */
export const ENGINE_LABEL: Record<string, string> = {
  wan: "WanGP · Pinokio",
  bionic: "Bionic",
  comfy: "ComfyUI · Pinokio",
  livetalking: "LiveTalking",
  huggingface: "Hugging Face cache",
  torch: "PyTorch cache",
};

export function engineLabel(app: string): string {
  return ENGINE_LABEL[app] ?? app;
}

/**
 * The scan, as models.
 *
 * Empty in, empty out: a PC that is off is not an error state here. Every
 * caller shows "nothing scanned yet" from the same shape it shows a full
 * inventory from, which is why none of them need a special case.
 */
export function families(scan: Scan | null): Family[] {
  const by = new Map<string, Family>();
  for (const file of scan?.files ?? []) {
    const d = describe(file);
    const key = `${d.kind}:${d.family.toLowerCase()}`;
    const existing = by.get(key);
    const entry: Family = existing ?? {
      id: key,
      name: d.family,
      kind: d.kind,
      what: d.what,
      apps: [],
      bytes: 0,
      files: [],
      mains: 0,
      parts: 0,
      addons: 0,
      newestAt: file.at,
      folder: "",
    };
    entry.bytes += file.bytes;
    entry.files.push({ ...file, role: d.role });
    if (d.role === "main") entry.mains += 1;
    else if (d.role === "part") entry.parts += 1;
    else entry.addons += 1;
    if (!entry.apps.includes(file.app)) entry.apps.push(file.app);
    if (file.at > entry.newestAt) entry.newestAt = file.at;
    by.set(key, entry);
  }

  for (const entry of by.values()) {
    entry.files.sort((a, b) => b.bytes - a.bytes);
    const biggest = entry.files[0];
    entry.folder = biggest ? biggest.path.slice(0, Math.max(biggest.path.lastIndexOf("\\"), biggest.path.lastIndexOf("/"))) : "";
  }

  // Biggest first inside a kind: on this disk that puts the engine the owner
  // actually renders with at the top of its own group, every time.
  return [...by.values()].sort((a, b) => b.bytes - a.bytes);
}

export interface KindGroup {
  kind: ModelKind;
  label: string;
  note: string;
  items: Family[];
  bytes: number;
}

/** Families grouped the way the page reads them. Empty kinds are dropped. */
export function byKind(all: Family[]): KindGroup[] {
  return KIND_ORDER.map((kind) => {
    const items = all.filter((f) => f.kind === kind);
    return {
      kind,
      label: KIND_LABEL[kind],
      note: KIND_NOTE[kind],
      items,
      bytes: items.reduce((sum, f) => sum + f.bytes, 0),
    };
  }).filter((g) => g.items.length > 0);
}

/** Bytes as the owner reads them: GB over a gigabyte, MB under it. */
export function size(bytes: number): string {
  if (bytes <= 0) return "0";
  if (bytes >= 1e9) return `${(bytes / 1e9).toFixed(bytes >= 1e10 ? 0 : 1)} GB`;
  return `${Math.max(1, Math.round(bytes / 1e6))} MB`;
}

/** "2 hours ago" / "3 days ago" — when a scan was true, never a bare stamp. */
export function ago(iso: string, now = new Date()): string {
  const then = new Date(iso).getTime();
  if (!Number.isFinite(then)) return "unknown";
  const mins = Math.floor((now.getTime() - then) / 60_000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} ${hours === 1 ? "hour" : "hours"} ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days} ${days === 1 ? "day" : "days"} ago`;
  const months = Math.floor(days / 30);
  return `${months} ${months === 1 ? "month" : "months"} ago`;
}

/**
 * What changed between two scans.
 *
 * The owner's test for this whole page is a model they deleted leaving by
 * itself, so the page should be able to SAY it left rather than quietly
 * dropping a row. `gone` is the half that proves the sync is real.
 */
export function changes(before: Scan | null, after: Scan | null): { added: string[]; gone: string[] } {
  const names = (s: Scan | null) => new Set(families(s).map((f) => f.name));
  const was = names(before);
  const is = names(after);
  return {
    added: [...is].filter((n) => !was.has(n)),
    gone: [...was].filter((n) => !is.has(n)),
  };
}

/** Everything, as one line for the top of the page. */
export function totals(all: Family[]): { models: number; files: number; bytes: number } {
  return {
    models: all.filter((f) => f.mains > 0).length,
    files: all.reduce((sum, f) => sum + f.files.length, 0),
    bytes: all.reduce((sum, f) => sum + f.bytes, 0),
  };
}
