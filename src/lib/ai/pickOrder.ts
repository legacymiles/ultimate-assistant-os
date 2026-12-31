// ---------------------------------------------------------------------------
// The pick order: which model is tried FIRST for each kind of job, what takes
// over when it is down, and what else is installed but never picked on its own.
//
// The owner's ask (2026-12-30): "it needs to show free image model being used
// first, then the backup / fall back if its down or not working etc, and then
// all the other image models installed … same for images, videos, voice models
// etc. that way i know if u are going to pick the wrong model first. u used the
// wrong voice on a app yesterday … phonon should be the first voice model."
//
// So this file is the ONE written answer to "what goes first", per kind:
//
//   voice   Phonon on the PC → fish.audio (only with a key) → Edge → browser
//   image   Nano Banana 3 (day's first set) → Nano Banana 2.1 → Flux 2 Klein
//   video   gflow video (Veo 3.1 Lite on free Flow credits) → MiniMax H3 on WanGP → Wan 2.x
//   reads   the free picture/sound readers, in the order provider.ts tries them
//   apps    the router's tiers: free first, paid only for what free cannot do
//   chat    Jarvis's brain ladder, exactly as askBrain walks it
//   music   ACE-Step 1.5 on the PC → the old cloud server (gone)
//
// Where the routing already lives in code (the picture readers, the app tiers,
// the chat ladder, the drawing engines) the rungs are READ from those constants
// rather than written again, so moving a model there moves it here. Voice and
// music had no list in code at all — that is how the wrong voice happened — so
// theirs is written here, and pickOrder.test.ts fails if Phonon is not first.
//
// docs/pick-order.md is this file printed as words, for any session to read
// before it picks a model. The same test fails when the doc is stale.
//
// Pure: no fetch, no React. The Router page adds the installed models from its
// own disk scan with withInstalled().
// ---------------------------------------------------------------------------

import { MAKERS, PINNED, shortName } from "./assigned";
import { TIER_RULES } from "./router";
import { FREE_BRAIN_MODEL, ladder as brainLadder } from "@/lib/jarvis-brain/ladder";

export type PickCost = "free" | "plan" | "paid";

export interface PickRung {
  /** Stable id: a model id where there is one. */
  id: string;
  /** What to call it, with where it runs. */
  label: string;
  cost: PickCost;
  /** When this rung is the one that answers, in plain words. */
  when: string;
  /** Where the order is written, so the next person can find it. */
  where: string;
  /**
   * The inventory family this rung IS (inventory.ts names), so the installed
   * list does not show the same model a second time underneath.
   */
  family?: string;
  /** Set when the rung is known not to work today, and why. */
  down?: string;
  /**
   * Its place, in words, when "first / backup / then" would mislead — the app
   * tiers are one free model PER JOB, not three tries at the same job.
   */
  place?: string;
}

export interface PickLadder {
  id: "voice" | "image" | "video" | "reads" | "apps" | "chat" | "music";
  title: string;
  /** One line: what this kind of job is. */
  line: string;
  /** An icon name from components/icons. */
  icon: string;
  rungs: PickRung[];
  /** Which inventory kinds count as "also installed" for this ladder. */
  installed: string[];
  /** What is never used for this job unless the owner names it. */
  never?: string;
}

/** A model the disk scan found, in the shape this file needs. */
export interface InstalledModel {
  name: string;
  kind: string;
  what: string;
  bytes?: number;
}

const TIER_WORD: Record<string, string> = {
  free: "Anything with a picture or video in it",
  "free-text": "Ordinary text questions",
  "free-audio": "Anything with sound in it",
  "free-any": "When the free model for that job is down",
};

/** A label without the "(free)" the cost pill already says. */
const plain = (label: string) => label.replace(/\s*\(free\)$/i, "");

const TIER_PLACE: Record<string, string> = {
  free: "Picked first",
  "free-text": "Picked first",
  "free-audio": "Picked first",
  "free-any": "Backup",
};

function costOfPrice(price: [number, number] | null, id: string): PickCost {
  if (/:free$/.test(id)) return "free";
  if (price && price[0] === 0 && price[1] === 0) return "free";
  return "paid";
}

// --- the ladders --------------------------------------------------------------

const VOICE: PickLadder = {
  id: "voice",
  title: "Speaking (voice)",
  line: "Every app that talks out loud: Jarvis's answers, the voice preview, Alex, AI Live Studio.",
  icon: "Waveform",
  rungs: [
    {
      id: "phonon",
      label: "Phonon · your PC",
      cost: "free",
      when: "Always first. The voice you picked in Jarvis › Voice, on the processor, no key, works offline.",
      where: "tools/phonon-tts (127.0.0.1:8123) · src/lib/voice-settings/localPhonon.ts speakFirst",
      family: "Phonon",
    },
    {
      id: "fish-audio",
      label: "fish.audio · cloud",
      cost: "paid",
      when: "Only when Phonon is not answering (a phone, the laptop asleep) AND a FISH_API_KEY is saved.",
      where: "src/lib/voice-studio/backend.ts resolveTtsPlan",
    },
    {
      id: "edge-tts",
      label: "Edge online voice",
      cost: "free",
      when: "Alex's live face only, when Phonon is not running.",
      where: "tools/live-face/serve.py",
    },
    {
      id: "browser",
      label: "The browser's own voice",
      cost: "free",
      when: "Last resort, so an answer is never silent. The robot voice — a sign the rungs above are down.",
      where: "src/lib/jarvis/useVoice.ts",
    },
  ],
  installed: ["voice"],
  never: "ElevenLabs or any other paid voice, unless you name it.",
};

const IMAGE: PickLadder = {
  id: "image",
  title: "Drawing pictures",
  line: "Every picture an app or a session draws: heroes, icons, posters, character sheets.",
  icon: "Image",
  rungs: [
    {
      id: "gflow:nano-banana-3",
      label: shortName("gflow:nano-banana-3"),
      cost: "free",
      when: "The day's FIRST set only (20 a day), or when one image is asked for by name as nb3.",
      where: "tools/jarvis-flow/flow-set.mjs NB3_LEADS_PER_DAY · docs/images.md",
    },
    {
      id: "gflow:nano-banana-2.1",
      label: shortName("gflow:nano-banana-2.1"),
      cost: "free",
      when: "Every set after the first (400 a day).",
      where: "tools/jarvis-flow · docs/images.md",
    },
    {
      id: "wangp:flux2_klein_4b",
      label: shortName("wangp:flux2_klein_4b"),
      cost: "free",
      when: "The backup: Google Flow down, signed out or out of pictures for the day. Steps down by itself.",
      where: "tools/jarvis-flow → WanGP in Pinokio",
      family: "Flux 2 Klein",
    },
  ],
  installed: ["image"],
  never: "OpenRouter, GPT Image, DALL·E, Gemini image or any paid source, unless you name it.",
};

const VIDEO: PickLadder = {
  id: "video",
  title: "Making video",
  line: "Every generated clip. Free first: Google Flow's daily credits, then your own graphics card.",
  icon: "Film",
  rungs: [
    {
      id: "gflow-video:veo-3.1-lite",
      label: "gflow video · Veo 3.1 Lite",
      cost: "free",
      when: "Always first (owner, 2026-12-30). 4 to 8 seconds from words, a start picture or reference pictures. 50 free credits a day per account, 10 a clip; out on one account, the next; out on all, a popup asks for another.",
      where: "tools/gflow-video (node video.mjs make) · tools/gflow-video/API.md",
    },
    {
      id: "wangp:minimax_h3",
      label: shortName("wangp:minimax_h3"),
      cost: "free",
      when: "The backup: gflow video out of credits, refused or signed out. First only for a clip driven by your own audio, a stitched film whose frames must match, or more than 10 seconds.",
      where: "WanGP in Pinokio · C:\\pinokio\\api\\wan",
      family: "MiniMax H3",
    },
    {
      id: "wangp:wan",
      label: "Wan 2.1 / 2.2 · your GPU",
      cost: "free",
      when: "After H3: when H3 is down, or for a short quick take where H3 is overkill.",
      where: "WanGP in Pinokio",
      family: "Wan 2.1",
    },
  ],
  installed: ["video"],
  never: "muapi, Higgsfield, Kling, Sora, Seedance, RunPod or a paid Veo API, unless you name it. Veo only through gflow video.",
};

/** The picture and sound readers, in the order provider.ts puts them in front of a call. */
const READS: PickLadder = {
  id: "reads",
  title: "Reading pictures and sound",
  line: "A photo, a screenshot or a recording handed to any app. Pinned in front of whatever the app picked.",
  icon: "Eye",
  rungs: PINNED.map((p, i) => ({
    id: p.model,
    label: plain(shortName(p.model)),
    cost: "free" as const,
    when:
      i === 0
        ? "First for any picture or video."
        : p.reads.includes("audio")
          ? "First for anything with sound in it; last for a plain picture (slow)."
          : "When the one above is refusing or down.",
    where: "src/lib/ai/assigned.ts PINNED",
  })),
  installed: ["sees"],
};

/** The router's tiers: what an app's AI call goes to when the app named no model. */
const APPS: PickLadder = {
  id: "apps",
  title: "Thinking (app AI calls)",
  line: "Every aiFetch call an app makes without naming a model. Free first; a paid rung only for what free cannot do. Your front-page pick overrules all of it.",
  icon: "Bot",
  rungs: TIER_RULES.map((r) => ({
    id: r.model.id,
    label: plain(r.model.label),
    cost: costOfPrice(r.model.price, r.model.id),
    when: TIER_WORD[r.tier] ?? `Only when needed: ${r.when.charAt(0).toLowerCase()}${r.when.slice(1)}`,
    place: TIER_PLACE[r.tier] ?? "Only if needed",
    where: "src/lib/ai/router.ts TIER_RULES",
  })),
  installed: [],
};

const BRAIN_WORD: Record<string, { label: string; cost: PickCost; when: string }> = {
  cloud: { label: "Claude · cloud (OpenRouter)", cost: "paid", when: "First when nothing is picked in the chat's model menu." },
  plan: { label: "Claude · your plan on the PC", cost: "plan", when: "When the cloud fails and the PC helper is up." },
  local: { label: "Bionic · a model on your PC", cost: "free", when: "Only when you picked a local model." },
  free: { label: plain(shortName(FREE_BRAIN_MODEL)), cost: "free", when: "The free floor, so a turn never ends in an apology." },
};

/** Jarvis chat: the ladder askBrain walks with nothing picked and the PC up. */
function chatLadder(): PickLadder {
  const rungs = brainLadder({ model: "", planReachable: true, localReachable: false });
  return {
    id: "chat",
    title: "Jarvis chat brain",
    line: "Who answers in the chat when nothing is picked in its model menu. A pick moves to the top.",
    icon: "Chat",
    rungs: rungs.map((r) => ({
      id: `brain:${r.brain}`,
      ...BRAIN_WORD[r.brain],
      where: "src/lib/jarvis-brain/ladder.ts",
    })),
    installed: ["chat"],
  };
}

const MUSIC: PickLadder = {
  id: "music",
  title: "Making music",
  line: "Songs, hooks and persona takes in Music Creator and Jarvis Audio Studio.",
  icon: "Mic",
  rungs: [
    {
      id: "ace-step-1.5",
      label: "ACE-Step 1.5 · your PC",
      cost: "free",
      when: "Always first, whenever the PC studio is up.",
      where: "tools/music-local (127.0.0.1:3393) · music-creator/studio.tsx renderLocal",
    },
    {
      id: "music-cloud",
      label: "The cloud music server (YuE 2)",
      cost: "paid",
      when: "Only with the PC off.",
      where: "music-creator/studio.tsx jobs/song",
      down: "Its pod was deleted, so with the PC off no song is made today.",
    },
  ],
  installed: ["music"],
};

/** Every ladder, in the order the Router shows them: what is made most first. */
export function pickOrder(): PickLadder[] {
  return [VOICE, IMAGE, VIDEO, READS, APPS, chatLadder(), MUSIC];
}

/** The first rung of a ladder — what gets picked when everything is up. */
export function firstPick(id: PickLadder["id"]): PickRung {
  const l = pickOrder().find((x) => x.id === id);
  if (!l?.rungs.length) throw new Error(`No pick order for ${id}.`);
  return l.rungs[0];
}

/** The word for a rung's place, so every screen says it the same way. */
export function placeOf(r: PickRung, i: number): string {
  return r.place ?? placeWord(i);
}

export function placeWord(i: number): string {
  if (i === 0) return "Picked first";
  if (i === 1) return "Backup";
  return `Then ${ordinal(i + 1)}`;
}

function ordinal(n: number): string {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return `${n}${s[(v - 20) % 10] ?? s[v] ?? s[0]}`;
}

/**
 * The installed models that belong under a ladder and are not already a rung.
 *
 * These are on the disk and CAN be used, but nothing picks them by itself —
 * which is the third tier the owner asked to see. Biggest first, the order the
 * Router's own list uses.
 */
export function withInstalled(l: PickLadder, models: readonly InstalledModel[]): InstalledModel[] {
  const taken = new Set(l.rungs.map((r) => r.family?.toLowerCase()).filter(Boolean));
  return models
    .filter((m) => l.installed.includes(m.kind) && !taken.has(m.name.toLowerCase()))
    .sort((a, b) => (b.bytes ?? 0) - (a.bytes ?? 0));
}

const COST_WORD: Record<PickCost, string> = { free: "free", plan: "your plan", paid: "paid" };

/** docs/pick-order.md, written from the ladders. pickOrder.test.ts keeps the file equal to this. */
export function pickOrderMarkdown(): string {
  const out: string[] = [
    "# Pick order — which model goes first",
    "",
    "<!-- Generated from src/lib/ai/pickOrder.ts. Do not edit by hand:",
    "     change the ladder there, then run",
    "     PICK_ORDER_WRITE=1 npx vitest run src/lib/ai/pickOrder.test.ts -->",
    "",
    "Read this BEFORE you pick a model for anything — a voice, a picture, a clip, an AI call.",
    "Rung 1 is the default. A rung below it is used only when the one above is down, out or",
    "refusing. Anything else installed is used only when the owner names it.",
    "The same ladders are on screen in Jarvis › Toolbox › Router, at the top.",
    "",
  ];
  for (const l of pickOrder()) {
    out.push(`## ${l.title}`, "", l.line, "");
    l.rungs.forEach((r, i) => {
      const down = r.down ? ` **Down:** ${r.down}` : "";
      out.push(`${i + 1}. **${r.label}** (${COST_WORD[r.cost]}, ${placeOf(r, i).toLowerCase()}) — ${r.when}${down} \`${r.where}\``);
    });
    if (l.never) out.push("", `Never: ${l.never}`);
    out.push("");
  }
  return `${out.join("\n").trimEnd()}\n`;
}
