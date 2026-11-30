// ---------------------------------------------------------------------------
// Writing a channel's next ideas.
//
// Runs the same from the page, from Jarvis and from the timer. The channel's
// document comes first, then what its own numbers say, then what the owner
// rejected (the clearest signal there is), then the recipes it may use. When
// anything has been approved in the registry, only approved entries are
// offered, so an idea on the queue is one the studio can actually make.
// ---------------------------------------------------------------------------

import "server-only";

import { createClient } from "@supabase/supabase-js";
import { aiReady, askJson } from "@/lib/social-personas/server/ai";
import { KEY as BOARD_KEY, normalizeBoard } from "@/lib/social-personas/store";
import type { Board } from "@/lib/social-personas/types";
import { insightLines } from "../analytics";
import { ITEMS, allItems, type HubItem } from "../catalog";
import { afterRun, cleanIdeas, dueChannels, pruneIdeas } from "../ideas";
import { approvedItems } from "../registry";
import type { ChannelConfig, HubIdea, RegistryDoc, VideoRecord } from "../types";
import { changeHub, readHub } from "./store";

/** The account's persona board as last synced, or null when it can't be read from here. */
export async function liveBoard(uid: string): Promise<Board | null> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key || !/^[0-9a-f-]{36}$/i.test(uid)) return null;
  try {
    const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data, error } = await db.from("app_state").select("data").eq("user_id", uid).eq("key", BOARD_KEY).maybeSingle();
    return error || !data ? null : normalizeBoard(data.data);
  } catch {
    return null;
  }
}

/** The channel with its persona's current details, when they can be read; else the copy the page last sent. */
function freshen(c: ChannelConfig, board: Board | null, videos: VideoRecord[]): ChannelConfig {
  const p = board?.personas.find((x) => x.id === c.id);
  if (!p) return c;
  return {
    ...c,
    profile: { name: p.name, niche: p.niche, audience: p.audience, tone: p.tone, aboutMe: p.aboutMe.slice(0, 4000), avoid: p.avoid, contentTypes: p.contentTypes, insights: insightLines(p, videos) },
  };
}

const line = (i: HubItem) => `${i.id} = ${i.name}: ${i.note}`.slice(0, 150);

/** The menu of recipes an idea may use. Approved ones when there are any. */
function menu(reg: RegistryDoc): { text: string; allowed: Set<string> | undefined } {
  const ok = approvedItems(reg);
  const has = (s: HubItem["system"]) => ok.some((i) => i.system === s);
  const pool = ok.length ? ok : allItems(reg.imported);
  const of = (s: HubItem["system"]) => {
    // A system with nothing approved yet still needs something to name: the
    // full list, so ideas aren't all forced into one approved workflow.
    const list = has(s) ? ok.filter((i) => i.system === s) : s === "workflow" ? ITEMS.filter((i) => i.system === s && i.engine === "h3") : ok.length ? [] : pool.filter((i) => i.system === s);
    return list.slice(0, 90).map(line).join("\n");
  };
  const allowed = ok.length ? new Set([...ok.map((i) => i.id), ...(has("workflow") ? [] : ITEMS.filter((i) => i.system === "workflow").map((i) => i.id))]) : undefined;
  return { text: `WORKFLOWS (pick exactly one id)\n${of("workflow")}\n\nSTYLES (pick one id, or leave empty)\n${of("style") || "none approved yet: leave empty"}\n\nSKILLS (0-3 ids, only when the story needs them)\n${of("skill") || "none approved yet: leave empty"}`, allowed };
}

const SYSTEM =
  "You are the head writer for one short-video channel. You pitch videos that could be filmed tomorrow by an AI video pipeline: "
  + "each is one clear situation a viewer understands in the first second, with a turn they did not expect and an ending that makes "
  + "them rewatch or send it to someone. Nothing generic, no morals, no 'in this video'. Recurring characters keep their names, "
  + "looks and flaws exactly as given. You never use a real person, a brand, or an existing show, film or character. "
  + "Respond ONLY with minified JSON.";

export interface RunOptions {
  by: HubIdea["by"];
  count?: number;
  direction?: string;
}

/** Write ideas for one channel and put them on its queue. */
export async function generateFor(uid: string, channel: ChannelConfig, opts: RunOptions): Promise<HubIdea[]> {
  if (!aiReady()) throw new Error("No AI key is set on this deployment, so ideas can't be written.");
  const [{ ideas }, reg, { videos }, board] = await Promise.all([readHub("ideas", uid), readHub("registry", uid), readHub("library", uid), liveBoard(uid)]);
  const c = freshen(channel, board, videos);
  const mine = ideas.filter((i) => i.channelId === c.id);
  const count = Math.min(6, Math.max(1, opts.count ?? c.count));
  const recipes = menu(reg);
  const rejected = mine.filter((i) => i.status === "rejected").slice(0, 25);
  const liked = mine.filter((i) => i.status === "approved" || i.status === "created" || i.status === "saved").slice(0, 20);
  const p = c.profile;
  const raw = await askJson(
    SYSTEM,
    [
      `CHANNEL: ${p.name}\nNICHE: ${p.niche || "not stated"}\nAUDIENCE: ${p.audience || "not stated"}\nTONE: ${p.tone || "not stated"}`,
      p.contentTypes.length ? `IT MAKES: ${p.contentTypes.join(", ")}` : "",
      c.characters ? `RECURRING CHARACTERS AND STANDING RULES (binding):\n${c.characters}` : "",
      c.postingStyle ? `POSTING STYLE: ${c.postingStyle}` : "",
      p.aboutMe ? `THE CHANNEL'S OWN DOCUMENT:\n${p.aboutMe}` : "",
      p.avoid ? `NEVER: ${p.avoid}` : "",
      p.insights.length ? `WHAT THIS CHANNEL'S REAL NUMBERS SAY:\n- ${p.insights.join("\n- ")}` : "There are no results for this channel yet. Do not claim anything is proven.",
      liked.length ? `THE OWNER KEPT THESE (more in this spirit, never the same):\n- ${liked.map((i) => i.title).join("\n- ")}` : "",
      rejected.length ? `THE OWNER REJECTED THESE (stay away from what they share):\n- ${rejected.map((i) => i.title).join("\n- ")}` : "",
      opts.direction ? `THE OWNER'S DIRECTION FOR THIS BATCH: ${opts.direction.slice(0, 600)}` : "",
      recipes.text,
      // Two over: repeats and unusable ones are dropped, and the owner asked for a number.
      `Pitch exactly ${count + 2} ideas, each a different situation.
Each: title (max 8 words), hook (the first second, what is seen or said), story (2-4 sentences: what happens and the turn), beats (3-5 short visible actions in order), caption, hashtags (3-5), why (one sentence; name a real number above or say it is an experiment), recipe {"workflow":"wf:...","style":"st:..." or "","skills":[]}.
Use curly quotes inside strings. JSON: {"ideas":[{"title":"","hook":"","story":"","beats":[],"caption":"","hashtags":[],"why":"","recipe":{"workflow":"","style":"","skills":[]}}]}`,
    ]
      .filter(Boolean)
      .join("\n\n"),
    0.9,
    7_000,
    110_000,
    "low",
  );
  const now = new Date().toISOString();
  // The queue is read again inside the write: the owner may have decided
  // things while the model was thinking.
  let added: HubIdea[] = [];
  await changeHub("ideas", uid, (d) => {
    added = cleanIdeas(raw, {
      channelId: c.id,
      by: opts.by,
      defaults: c.defaults,
      earlier: d.ideas.filter((i) => i.channelId === c.id),
      imported: reg.imported,
      allowed: recipes.allowed,
      makeId: () => `i_${crypto.randomUUID().slice(0, 12)}`,
      now,
    }).slice(0, count);
    return { ideas: pruneIdeas([...added, ...d.ideas]) };
  });
  if (!added.length) throw new Error("Everything it wrote repeated an earlier idea, so nothing was added. Run it again, or give it a direction.");
  return added;
}

/** Run one channel and keep its timer honest, whatever happened. */
export async function runChannel(uid: string, id: string, opts: RunOptions & { moveTimer: boolean }): Promise<HubIdea[]> {
  let target: ChannelConfig | undefined;
  await changeHub("channels", uid, (d) => ({
    channels: d.channels.map((c) => {
      if (c.id !== id) return c;
      target = c;
      return { ...c, lockedAt: new Date().toISOString() };
    }),
  }));
  if (!target) throw new Error("That channel isn't set up in Video Studio yet.");
  const settle = (outcome: { ok: true } | { ok: false; error: string }) =>
    changeHub("channels", uid, (d) => ({
      channels: d.channels.map((c) => (c.id !== id ? c : opts.moveTimer || outcome.ok ? afterRun(c, outcome) : { ...c, lockedAt: null })),
    }));
  try {
    const added = await generateFor(uid, target, opts);
    await settle({ ok: true });
    return added;
  } catch (e) {
    await settle({ ok: false, error: e instanceof Error ? e.message : "It failed." });
    throw e;
  }
}

/** Every due channel of one account, within a time budget. */
export async function runDueFor(uid: string, budgetMs: number): Promise<number> {
  const started = Date.now();
  let made = 0;
  for (let n = 0; n < 6 && Date.now() - started < budgetMs; n++) {
    const [{ channels }, { ideas }] = await Promise.all([readHub("channels", uid), readHub("ideas", uid)]);
    const next = dueChannels(channels, ideas)[0];
    if (!next) break;
    try {
      made += (await runChannel(uid, next.id, { by: "timer", moveTimer: true })).length;
    } catch (e) {
      console.error("[video-hub] idea timer failed:", next.profile.name, e instanceof Error ? e.message : e);
    }
  }
  return made;
}
