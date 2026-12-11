import { MAX_PROMPT_CHARS } from "@/lib/new-jarvis/promptLimit";
import { after, NextResponse } from "next/server";
import { runAgent } from "@/lib/jarvis/server/agent";
import { connector } from "@/lib/jarvis/server/connectors";
import { resolveMention, studioContext, type Mention } from "@/lib/studio/workflows";
import { cinemaContext, cleanMoves, cleanOutput, cleanSelection, moveById } from "@/lib/studio/cinema";
import { characterContext, cleanCharacters } from "@/lib/studio/characters";
import { cleanStudioChain } from "@/lib/studio/models";
import { loadSkill, loadSkillsFor, textsOf } from "@/lib/studio/server/skills";
import { knowledgeFor, noteKnowledgeUse } from "@/lib/video-knowledge/server/context";
import { purposeById, purposeNote } from "@/lib/jarvis-chat/purposes";
import { cleanTimeline, timelineBrief } from "@/lib/seedance/audio/timeline";
import { scoreRules } from "@/lib/seedance/score";
import { cleanDirection, presetBrief } from "@/lib/seedance/presets/brief";
import { memoryContext } from "@/lib/jarvis/server/memory";
import { noteSkillUse } from "@/lib/skills/server/usageStore";
import { findingsBlock } from "@/lib/memory-rules/rules";
import { noteLog, readRules } from "@/lib/memory-rules/server/store";
import { effectsContext } from "@/lib/studio/effects";
import { viewerUid } from "@/lib/social-personas/server/http";
import { itemById, resolveSlash, searchItems, ITEMS } from "@/lib/video-hub/catalog";
import { liveBoard } from "@/lib/video-hub/server/generate";
import { persistenceNote, readHub, storageReady } from "@/lib/video-hub/server/store";
import { answerHub, type HubWorld } from "@/lib/video-hub/tools";
import { aiReady } from "@/lib/social-personas/server/ai";

// Reads the master folder from disk and the memory database per request.
export const runtime = "nodejs";
// A Studio skill can write a long shot table in one answer.
export const maxDuration = 300;

interface Body {
  messages?: { role?: string; content?: string; images?: unknown }[];
  /**
   * Which page's chat this is (src/lib/jarvis-chat/purposes.ts).
   *
   * The Studio chat is the `video` lane. Same tools, same gates — the lane
   * only says what it reaches for first, and that an off-lane job is done
   * when asked for outright rather than refused.
   */
  purpose?: string;
  ownerName?: string;
  timezone?: string;
  extraContext?: string;
  profileId?: string;
  skills?: unknown;
  /** Studio workflow tokens ("kids-story", "e-commerce:flat-lay"); briefs come from the catalog, never the client. */
  workflows?: unknown;
  /** The camera deck: rail id -> option id, and the ordered camera-move ids. */
  cinema?: unknown;
  moves?: unknown;
  /**
   * The deck's model chain (Film setup > Models), in the owner's order.
   *
   * Cleaned against the known list here rather than trusted: this decides which
   * model a request is sent to, so an arbitrary string from the client would be
   * a way to spend the owner's credit on anything in the catalogue.
   */
  models?: unknown;
  /** Aspect ratio and clip length, passed to studio_generate verbatim. */
  output?: unknown;
  /**
   * People from the owner's Photos tab that this message @-mentioned, with the
   * character sheet each one carries. Unlike a workflow, this cannot be looked
   * up here: the photo library lives in the browser, so the client sends it and
   * cleanCharacters() is the trust boundary.
   */
  characters?: unknown;
  /**
   * The measured timeline of a track the owner attached, when this is an
   * audio-driven job (Music Video Studio).
   *
   * Sent as structured measurements, not as prose, for the same reason the
   * workflows are sent as tokens: the client may not write the prompt. The
   * numbers are computed in the owner's browser from their own file — the audio
   * itself never leaves their machine — so they arrive here as a claim, are
   * clamped by cleanTimeline, and only then turned into a brief.
   */
  audio?: unknown;
  /** Which kind of piece the audio is being cut into. */
  audioMode?: unknown;
  /**
   * Music Video Studio's director preset and the engine's timed slots. Only the
   * preset ID crosses the wire; its text is looked up here (cleanDirection).
   */
  direction?: unknown;
  /** The Studio chat: this conversation is Video Studio's production harness. */
  hub?: unknown;
  /** Video skills typed as /tokens. Ids only; the direction comes from the catalog here. */
  effects?: unknown;
}

/** The account's hub records, read once per request and only when asked for. */
function hubWorldFor(uid: string): () => Promise<HubWorld> {
  let cached: Promise<HubWorld> | null = null;
  return () =>
    (cached ??= (async () => {
      const [c, i, l, registry, board, persistence] = await Promise.all([readHub("channels", uid), readHub("ideas", uid), readHub("library", uid), readHub("registry", uid), liveBoard(uid), persistenceNote()]);
      return { snap: { channels: c.channels, ideas: i.ideas, videos: l.videos, registry, ai: aiReady(), storage: storageReady(), persistence }, board };
    })());
}

/** get_video_skill: one workflow, loaded whole, with the rules for running it. */
async function skillText(raw: string, uid: string): Promise<string> {
  const key = raw.trim().toLowerCase().replace(/^@/, "");
  const item = itemById(key) ?? itemById(`wf:${key}`) ?? searchItems(ITEMS.filter((x) => x.id.startsWith("wf:")), key, 1)[0];
  if (!item) return `Nothing called "${raw}" is in the studio. Look it up with get_video_studio first.`;
  if (!item.id.startsWith("wf:")) return `${item.name} is a ${item.system}, not a workflow. Its direction: ${item.prompt}`;
  const m = resolveMention(item.id.slice(3));
  if (!m) return item.prompt;
  const [skills, learned] = await Promise.all([loadSkillsFor(uid, [m.workflow.id]), knowledgeFor(uid, { workflows: [m.workflow] })]);
  return [studioContext([m], textsOf(skills)), learned.block].filter(Boolean).join("\n\n");
}

/** The owner's installed skills as one prompt block, name + what it is for. */
function skillsBlock(v: unknown): string {
  if (!Array.isArray(v) || !v.length) return "";
  const lines = v
    .slice(0, 400)
    .map((s) => {
      const o = (s ?? {}) as { name?: unknown; about?: unknown; from?: unknown };
      const name = typeof o.name === "string" ? o.name.slice(0, 80) : "";
      if (!name) return "";
      const about = typeof o.about === "string" ? o.about.slice(0, 160) : "";
      const from = typeof o.from === "string" && o.from ? ` [${o.from.slice(0, 30)}]` : "";
      return `- ${name}${from}${about ? `: ${about}` : ""}`;
    })
    .filter(Boolean);
  if (!lines.length) return "";
  return `THE OWNER'S CLAUDE CODE SKILLS (${lines.length}, from their Skills tab):\n${lines.join("\n")}`.slice(0, 40000);
}

/** Pictures sent to the model per request, across the whole conversation. */
const MAX_IMAGES = 6;
const IMAGE_URL = /^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/;

function cleanImages(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  // ~1.5 MB of base64 each; the client downsizes far below that.
  return v.filter((u): u is string => typeof u === "string" && u.length < 2_000_000 && IMAGE_URL.test(u));
}

function mentioned(v: unknown): Mention[] {
  if (!Array.isArray(v)) return [];
  return v
    .slice(0, 6)
    .map((t) => (typeof t === "string" ? resolveMention(t) : undefined))
    .filter((m): m is Mention => Boolean(m));
}

export async function POST(req: Request) {
  let body: Body;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  const messages = (body.messages ?? [])
    .map((m) => ({
      role: m.role === "assistant" ? ("assistant" as const) : ("user" as const),
      content: typeof m.content === "string" ? m.content.slice(0, MAX_PROMPT_CHARS) : "",
      images: m.role === "assistant" ? [] : cleanImages(m.images),
    }))
    .filter((m) => m.content.trim() || m.images.length)
    .slice(-24);

  // Newest pictures win when a long conversation carries more than the cap.
  let budget = MAX_IMAGES;
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const keep = messages[i].images.slice(0, Math.max(0, budget));
    budget -= keep.length;
    messages[i].images = keep;
  }

  if (!messages.length) return NextResponse.json({ error: "Nothing to answer." }, { status: 400 });

  // The apps the owner has connected become tools Jarvis can use. Reads run
  // inside the loop; writes stop it and come back as a pending action.
  const c = connector();
  let connectorTools: Awaited<ReturnType<typeof c.listTools>> = [];
  if (c.available) {
    try {
      const apps = (await c.listApps()).filter((a) => a.connected).map((a) => a.slug);
      if (apps.length) connectorTools = await c.listTools(apps);
    } catch {
      // A connector that cannot be reached simply gives Jarvis fewer tools; he
      // says what he cannot do rather than failing the whole answer.
    }
  }

  // Studio: the picked workflows' full skills, read from the catalog on disk.
  const studio = mentioned(body.workflows);
  // Each Studio workflow that runs is a skill call — counted for Skills Library › Usage.
  if (studio.length) {
    const ids = [...new Set(studio.map((m) => m.workflow.id))];
    // Resolved while the request is live (cookies), awaited after the answer.
    const who = memoryContext().catch(() => null);
    after(async () => {
      const ctx = await who;
      if (!ctx) return;
      if (ctx.available) await noteSkillUse(ctx, ids.map((id) => ({ skill: `studio:${id}`, source: "jarvis" as const })));
    });
  }
  // Each card reads what this owner should run: their own edit, else the
  // version they put in production, else the repo file (studio/server/skills.ts).
  const hubUid = await viewerUid();
  const studioBlock = studio.length
    ? studioContext(studio, textsOf(await loadSkillsFor(hubUid, studio.map((m) => m.workflow.id))))
    : "";

  // What Reverse Engineer has learned for these kinds of production — the
  // techniques that worked and the failures to avoid, by production type.
  const learned = studio.length ? await knowledgeFor(hubUid, { workflows: studio.map((m) => m.workflow) }) : null;
  if (learned?.ids.length) after(() => noteKnowledgeUse(hubUid, learned.ids));

  // Video skills added with /: directions from the catalog, or from the owner's
  // own imported entries. Read only when a token was sent.
  const world = hubWorldFor(hubUid);
  const slash = Array.isArray(body.effects) ? body.effects.filter((x): x is string => typeof x === "string").slice(0, 12) : [];
  let effectsBlock = "";
  if (slash.length) {
    const imported = await readHub("registry", hubUid).then((r) => r.imported).catch(() => []);
    effectsBlock = effectsContext(resolveSlash(slash, imported));
  }
  const hub = body.hub === true;

  // Memory rule 4: every workflow reads what its past runs learned before it
  // runs again, so a miss is never repeated. Best effort — no findings, or no
  // database, just means no block.
  const findings = studio.length
    ? await memoryContext()
        .then(async (ctx) => {
          if (!ctx.available) return "";
          const doc = await readRules(ctx.userId);
          return [...new Set(studio.map((m) => m.workflow.id))].map((id) => findingsBlock(doc, `studio:${id}`)).filter(Boolean).join("\n\n");
        })
        .catch(() => "")
    : "";

  // Memory rule 3: what Jarvis did lands in the owner's daily log. Resolved
  // while the request is live (cookies), written after the answer.
  const logCtx = memoryContext().catch(() => null);

  // The planning doctrine under every workflow: what lands in which field of
  // the board, what the render gate will refuse, and how sound is decided. It
  // is not a workflow the owner picks — a film planned without it is a film
  // whose settings reached the grade and nothing else — so it loads whenever
  // Studio is running and leads the Studio block it governs.
  const filmPlan = studio.length ? await loadSkill("film-plan") : null;
  const planBlock = filmPlan ? `### HOW A FILM IS PLANNED HERE — read before the skills below\n\n${filmPlan}` : "";

  // The camera deck. Only ids cross the wire; the direction each one stands for
  // is read from the catalog here, so the client can never write the prompt.
  const shotBlock = cinemaContext(
    cleanSelection(body.cinema),
    cleanMoves(body.moves).map((id) => moveById(id)!),
    cleanOutput(body.output),
  );

  // Who the prompt is about, when the owner named someone from their library.
  const castBlock = characterContext(cleanCharacters(body.characters));

  // The track, when there is one. This block leads the context for an
  // audio-driven job: the clock outranks the craft, because every cut's time is
  // measured against it.
  const timeline = cleanTimeline(body.audio);
  const direction = timeline ? cleanDirection(body.direction) : null;
  const audioBlock = timeline
    ? [timelineBrief(timeline), scoreRules(timeline, body.audioMode), direction ? presetBrief(direction) : ""].filter(Boolean).join("\n\n")
    : "";

  try {
    const result = await runAgent({
      connectorTools,
      runTool: (name, args) => c.call(name, args),
      messages,
      ownerName: (body.ownerName || "the owner").slice(0, 60),
      timezone: body.timezone,
      // The audio comes first, then the cast, then the skills: the clock
      // outranks who is in the shot, which outranks how the shot is made, and
      // none of the three may be the block that gets truncated.
      extraContext: [
        // The lane goes FIRST: it frames everything under it, and a block that
        // arrives after 18,000 characters of context is a block that was
        // truncated away.
        purposeNote(purposeById(body.purpose), body.ownerName || "the owner"),
        audioBlock,
        // 18000, up from 10000: the Chat tab now leads this with the Life
        // Record, and 10000 truncated it together with the dashboard digest
        // that used to be the whole of it.
        body.extraContext?.slice(0, 18000),
        castBlock,
        planBlock,
        findings,
        studioBlock,
        learned?.block,
        effectsBlock,
        shotBlock,
        skillsBlock(body.skills),
      ]
        .filter(Boolean)
        .join("\n\n"),
      profileId: body.profileId,
      studio: studio.length > 0 || hub,
      ...(hub
        ? {
            runHub: async (name: string, args: Record<string, unknown>) =>
              name === "get_video_skill" ? skillText(String(args.id ?? ""), hubUid) : answerHub(args, await world(), body.timezone),
          }
        : {}),
      task: {
        app: studio.length ? "Jarvis Studio" : "Jarvis chat",
        models: cleanStudioChain(body.models),
        // The skill this turn runs, so its tokens count toward it in Skills
        // Library › Spend and Jev can pick its model tier.
        ...(studio.length ? { skill: `studio:${studio[0].workflow.id}` } : {}),
      },
    });
    if (result.did?.length) {
      const about = studio.length ? `studio:${studio[0].workflow.id}` : undefined;
      after(async () => {
        const ctx = await logCtx;
        if (ctx?.available) await noteLog(ctx.userId, result.did.map((text) => ({ text, by: "jarvis", about, timeZone: body.timezone })));
      });
    }
    return NextResponse.json(result);
  } catch (e) {
    // A failure here must read as a failure, never as an answer.
    return NextResponse.json(
      // The thrown message is already the diagnosis (describeFailure in
      // runAgent), so it is shown as-is rather than wrapped in a sentence that
      // buries it in parentheses.
      { error: e instanceof Error ? e.message : "I couldn't reach the model, and it gave no reason." },
      { status: 502 },
    );
  }
}
