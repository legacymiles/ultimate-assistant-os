import { NextResponse } from "next/server";
import { liveBrainConfigured, liveReply } from "@/lib/ai/liveBrain";
import { getProject } from "@/lib/catalog";
import { callerIsMember } from "@/lib/recall/lists/session";
import { clampScene } from "@/lib/new-jarvis/world/clamp";
import { DIRECTOR_SYSTEM, directorInput } from "@/lib/new-jarvis/world/director";
import { carryIds, fallbackScene, themeOf } from "@/lib/new-jarvis/world/fallback";
import { ACTIVITIES, type ActivityState, type FeedLine, type SceneSpec } from "@/lib/new-jarvis/world/types";

// ---------------------------------------------------------------------------
// The visual director. The page sends what was said lately, the app it is on,
// the scene on screen and what Jarvis is doing; a small fast model designs the
// next world as structured instructions (never pictures), clamp.ts makes them
// safe, and the page's Three.js runtime performs them.
//
// Free by default: it runs on the gateway's free fast models (liveBrain), so a
// topic change costs nothing. No model reachable, a shared member, or a reply
// that will not parse → the instant director's scene, with `source` saying so.
// Nothing is stored.
// ---------------------------------------------------------------------------

export const runtime = "nodejs";
export const maxDuration = 20;

function cleanFeed(raw: unknown): FeedLine[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .slice(-12)
    .map((l) => {
      const r = (l && typeof l === "object" ? l : {}) as Record<string, unknown>;
      const role = r.role === "user" || r.role === "assistant" || r.role === "page" || r.role === "tool" ? r.role : null;
      const text = typeof r.text === "string" ? r.text.slice(0, 600) : "";
      return role && text.trim() ? { role, text, at: Number(r.at) || 0 } : null;
    })
    .filter((l): l is FeedLine => !!l);
}

export async function POST(req: Request) {
  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "That request didn't come through properly." }, { status: 400 });
  }
  const feed = cleanFeed(body.feed);
  const activity: ActivityState = (ACTIVITIES as readonly string[]).includes(String(body.activity)) ? (body.activity as ActivityState) : "idle";
  const previous = clampScene(body.previous);
  const slug = typeof body.page === "string" ? body.page.replace(/[^a-z0-9-]/gi, "").slice(0, 60) : "";
  const project = slug ? getProject(slug) : null;
  const page = project ? `${project.title} — ${project.overview.slice(0, 220)}` : "";
  if (project && !feed.some((l) => l.role === "page")) feed.unshift({ role: "page", text: `${project.title}: ${project.overview.slice(0, 200)}`, at: 0 });

  const instant = (notice: string) => NextResponse.json({ scene: fallbackScene(feed, activity, previous), source: "fallback", notice });

  if (await callerIsMember()) return instant("Shared members get the instant director.");
  if (!liveBrainConfigured()) return instant("No AI brain is set up, so the instant director chose this world.");

  try {
    const raw = await liveReply({
      messages: [
        { role: "system", content: DIRECTOR_SYSTEM },
        { role: "user", content: directorInput(feed, previous, activity, page) },
      ],
      maxTokens: 1400,
      temperature: 0.95,
      signal: AbortSignal.timeout(14_000),
    });
    if (!raw) return instant("The director model didn't answer, so the instant director chose this world.");
    const json = JSON.parse(raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1)) as unknown;
    const scene = clampScene({ ...(json as object), activity });
    if (!scene) return instant("The director's reply had no scene in it.");
    // A topic the kit knows gets its real hero, not an abstract sculpture: the model's label stays.
    if (scene.hero.kind === "custom" && themeOf(feed)) {
      const kind = fallbackScene(feed, activity, null).hero.kind;
      if (kind !== "custom") scene.hero = { ...scene.hero, kind, shape: undefined };
    }
    const out: SceneSpec = carryIds(scene, previous);
    return NextResponse.json({ scene: out, source: "ai" });
  } catch (err) {
    console.error("[scene] director failed:", (err as Error).message);
    return instant("The director model failed this time, so the instant director chose this world.");
  }
}
