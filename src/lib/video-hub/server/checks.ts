// ---------------------------------------------------------------------------
// The registry's automatic checks: free, instant, and read from what is really
// there. Passing them proves an entry is complete enough to render, and nothing
// more; the render test is what proves it works.
// ---------------------------------------------------------------------------

import "server-only";

import { aiFetch, DEFAULT_MODEL } from "@/lib/ai/provider";
import { parseJsonLoose } from "@/lib/social-import/understand";
import { aiReady, askJson } from "@/lib/social-personas/server/ai";
import { loadSkill } from "@/lib/studio/server/skills";
import { workflowById } from "@/lib/studio/workflows";
import type { HubItem } from "../catalog";
import type { RegTest } from "../types";

type Check = { name: string; ok: boolean; note?: string };

export async function runChecks(item: HubItem): Promise<RegTest> {
  const checks: Check[] = [];
  const add = (name: string, ok: boolean, note?: string) => checks.push({ name, ok, ...(note ? { note } : {}) });
  if (item.id.startsWith("wf:")) {
    const id = item.id.slice(3);
    const w = workflowById(id);
    add("In the workflow catalog", Boolean(w));
    const skill = await loadSkill(id);
    add("Has a skill file", Boolean(skill));
    if (skill) {
      const rounds = [1, 2, 3].filter((n) => new RegExp(`##\\s+Round ${n}`, "i").test(skill)).length;
      add("All three rounds written", rounds === 3, rounds === 3 ? undefined : `${rounds} of 3`);
      add("Has its hard rules", /##\s+(Global constraints|Quality gate)/i.test(skill));
      const tool = item.engine === "h3" ? "studio_generate" : "studio_queue";
      add(item.engine === "h3" ? "Can start a render" : "Hands the job to your PC", skill.includes(tool));
      const n = skill.split(/\s+/).length;
      add("Full-length craft notes", n > 700, `${n} words`);
    }
  } else {
    const n = item.prompt.trim().split(/\s+/).length;
    add("Has a direction the camera can see", n >= 8, `${n} words`);
    add("Direction, not an adjective list", /[a-z]{3,}\s+[a-z]{2,}/i.test(item.prompt) && !/^(\w+,\s*){3,}\w+$/.test(item.prompt.trim()));
    add("Short enough to survive a prompt", item.prompt.length < 900, `${item.prompt.length} characters`);
  }
  const bad = checks.filter((c) => !c.ok);
  return {
    id: `t_${crypto.randomUUID().slice(0, 10)}`,
    at: new Date().toISOString(),
    kind: "checks",
    ok: bad.length === 0,
    detail: bad.length ? `Failed: ${bad.map((c) => c.name.toLowerCase()).join(", ")}.` : `${checks.length} checks passed.`,
    checks,
  };
}

const SCENE: Record<string, string> = {
  look: "A woman in a raincoat crosses a quiet street at dusk, stops under a streetlamp, and looks up as it flickers on.",
  layer: "A man in a grey jacket walks down a narrow market alley, notices something off camera, and turns toward it.",
  join: "A man in a grey jacket reaches a closed wooden door at the end of an alley.",
};

/** The one 5-second clip that tests an entry. The skill file writes its own prompt when it has one. */
export async function testPrompt(item: HubItem): Promise<{ title: string; prompt: string; by: "ai" | "template" }> {
  const title = `Test: ${item.name}`;
  if (aiReady() && item.shape !== "join") {
    const skill = item.id.startsWith("wf:") ? await loadSkill(item.id.slice(3)) : null;
    try {
      const out = (await askJson(
        "You write one test clip for a video skill. Invent a simple, original situation the skill is made for, then write the single model-ready prompt the skill's final round would produce, for one continuous 5 second clip with no reference pictures. Describe only what the camera sees: subject with a full appearance, action, camera, light. Choose a place, hour and light where this skill is unmistakable, open the prompt with it, and make it the most visible thing in every second of the clip. No real people, brands or existing characters, no on-screen text. 80 to 150 words. Respond ONLY with minified JSON.",
        `SKILL: ${item.name}\n${(skill ?? item.prompt).slice(0, 9000)}\n\nJSON: {"prompt":""}`,
        0.6,
        2500,
        60_000,
        "low",
      )) as { prompt?: unknown };
      if (typeof out.prompt === "string" && out.prompt.trim().length > 120) return { title, prompt: out.prompt.trim().slice(0, 1600), by: "ai" };
    } catch {
      // The template below is a fair test too, just a plainer one.
    }
  }
  if (item.system === "style") return { title, prompt: `${item.prompt} ${SCENE.look} One continuous shot, eye level, the camera slowly moving closer.`, by: "template" };
  if (item.shape === "join") return { title, prompt: `${SCENE.join} ${item.prompt} One continuous 5 second shot.`, by: "template" };
  if (item.system === "workflow" || item.id.startsWith("wf:")) return { title, prompt: `${item.prompt} ${SCENE.layer} One continuous 5 second shot, photoreal, natural light.`, by: "template" };
  return { title, prompt: `${item.prompt} ${SCENE.layer} Photoreal, dusk, dark background so it reads, one continuous 5 second shot.`, by: "template" };
}

export interface Verdict {
  /** null = nobody could look at it. */
  shows: boolean | null;
  why: string;
}

/**
 * Look at the clip. A file that plays proves the renderer works; whether the
 * SKILL works is in the picture. (The first real test of "Embers" rendered a
 * clean, well-lit street with no embers in it and would have passed.)
 */
export async function judgeClip(item: HubItem, frames: string[]): Promise<Verdict> {
  const pics = frames.filter((f) => /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(f) && f.length < 400_000).slice(0, 8);
  if (pics.length < 4) return { shows: null, why: "The clip's frames couldn't be read." };
  if (!aiReady()) return { shows: null, why: "No AI key is set, so nothing could look at the clip." };
  try {
    const res = await aiFetch({
      method: "POST",
      body: JSON.stringify({
        model: process.env.AI_MODEL || DEFAULT_MODEL,
        temperature: 0,
        max_tokens: 1500,
        response_format: { type: "json_object" },
        messages: [
          {
            role: "system",
            content:
              "You are a strict video QC inspector. You see frames from one clip in time order and one direction the clip was meant to follow. First describe only what is actually in the frames. Then decide whether the direction's defining visible element is clearly there. A pretty clip that lacks it FAILS. If it is a camera move, compare framing, scale and parallax between frames. Do not give the benefit of the doubt. Respond ONLY with minified JSON.",
          },
          {
            role: "user",
            content: [
              { type: "text", text: `DIRECTION (${item.system}: ${item.name}): ${item.prompt.slice(0, 1200)}\n\nJSON: {"seen":"","shows":true|false,"why":"one short sentence a non-expert understands, naming what is or isn't visible"}` },
              ...pics.map((url) => ({ type: "image_url", image_url: { url } })),
            ],
          },
        ],
      }),
      signal: AbortSignal.timeout(90_000),
    });
    if (!res.ok) return { shows: null, why: "The AI that checks clips couldn't be reached." };
    const out = parseJsonLoose(String((await res.json())?.choices?.[0]?.message?.content ?? "")) as { shows?: unknown; why?: unknown };
    if (typeof out?.shows !== "boolean") return { shows: null, why: "The AI looked but didn't give a clear answer." };
    return { shows: out.shows, why: String(out.why ?? "").slice(0, 220) };
  } catch {
    return { shows: null, why: "The AI that checks clips didn't answer in time." };
  }
}
