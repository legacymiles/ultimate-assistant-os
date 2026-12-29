import { NextResponse } from "next/server";
import { aiConfigured, aiFetch, DEFAULT_MODEL } from "@/lib/ai/provider";
import type { Line } from "@/lib/seedance/audio/timeline";
import { genreOf } from "@/lib/seedance/treatment/genre";
import { cleanMaterial, outlineMaterial, treatmentPrompt, type BriefInput, type ClipNote } from "@/lib/seedance/treatment/material";
import type { Material } from "@/lib/seedance/treatment/types";
import { WATCH_BATCH, cleanWatch, watchMessages } from "@/lib/seedance/treatment/watch";
import { reportServer } from "@/lib/site-errors/store";

// ---------------------------------------------------------------------------
// The music-video director's three questions to a model:
//
//   treatment  the song, measured, and the person's brief → one production:
//              concept, story, people, places, B-roll, how each important lyric
//              is read (treatment/material.ts)
//   critique   the finished plan → a hard second opinion (treatment/critic.ts)
//   watch      small stills of the person's own clips → what is in them, so the
//              story can be told with footage they really have
//
// Laying the scenes on the song happens in the page (treatment/scenes.ts): it is
// arithmetic, and it must re-run instantly when a setting changes. Without a
// model the treatment comes from a built-in outline that says so.
// Nothing is stored here.
// ---------------------------------------------------------------------------

export const runtime = "nodejs";
export const maxDuration = 180;

const MODEL = process.env.SEEDANCE_DIRECT_MODEL || DEFAULT_MODEL;
const FRAME = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;

const str = (v: unknown, n: number) => (typeof v === "string" ? v.trim().slice(0, n) : "");

function linesFrom(v: unknown): Line[] {
  return (Array.isArray(v) ? v.slice(0, 300) : []).flatMap((x) => {
    const r = (x ?? {}) as Record<string, unknown>;
    const startSec = Number(r.startSec);
    const endSec = Number(r.endSec);
    const text = str(r.text, 300);
    return Number.isFinite(startSec) && text ? [{ startSec, endSec: Number.isFinite(endSec) ? endSec : startSec + 2, text }] : [];
  });
}

function parseJson(text: string): unknown {
  const m = /\{[\s\S]*\}/.exec(text);
  try {
    return m ? JSON.parse(m[0]) : null;
  } catch {
    return null;
  }
}

async function ask(messages: unknown, max_tokens: number, temperature: number, ms: number): Promise<unknown> {
  const res = await aiFetch({
    method: "POST",
    headers: { "Content-Type": "application/json" },
    signal: AbortSignal.timeout(ms),
    body: JSON.stringify({ model: MODEL, temperature, max_tokens, reasoning: { enabled: false }, messages }),
  });
  if (!res.ok) throw new Error(`the director's model answered ${res.status}`);
  const data = (await res.json()) as { choices?: { message?: { content?: string } }[] };
  return parseJson(data.choices?.[0]?.message?.content ?? "");
}
const json = (content: string) => [{ role: "system", content: "You reply with JSON only, no prose, no code fence." }, { role: "user", content }];
/** The log being down must not hide the answer the person is waiting for. */
// Ignored on purpose: this is the error log itself failing, and there is nowhere further to report that. The person still gets their answer.
const log = (e: unknown, step: string) => reportServer(e, `seedance-studio/direct/${step}`).catch(() => undefined);

export async function POST(req: Request) {
  // A body that is not JSON is treated as empty, and each empty case is answered in plain words below.
  const body = ((await req.json().catch(() => null)) ?? {}) as Record<string, unknown>;

  if (body.action === "watch") {
    const strips = (Array.isArray(body.strips) ? body.strips : [])
      .map((s) => ({ id: str((s as { id?: unknown })?.id, 80), image: String((s as { image?: unknown })?.image ?? "") }))
      .filter((s) => s.id && s.image.length < 400_000 && FRAME.test(s.image))
      .slice(0, WATCH_BATCH);
    if (!strips.length) return NextResponse.json({ error: "There was no picture to look at." }, { status: 400 });
    if (!aiConfigured()) return NextResponse.json({ clips: [], note: "Nothing here can look at videos yet: add an AI key in Connections. The cut still follows movement and light." });
    try {
      const clips = cleanWatch(await ask(watchMessages(strips), 1400, 0.2, 90_000), strips.map((s) => s.id));
      if (!clips.length) throw new Error("the clip reader described none of the clips");
      return NextResponse.json({ clips });
    } catch (e) {
      await log(e, "watch");
      return NextResponse.json({ clips: [], note: "Your videos couldn't be described just now, so the story can't lean on them. The cut still follows movement and light." });
    }
  }

  if (body.action === "critique") {
    const prompt = str(body.prompt, 24_000);
    if (!prompt) return NextResponse.json({ error: "There was no plan to look at." }, { status: 400 });
    if (!aiConfigured()) return NextResponse.json({ critique: null });
    try {
      return NextResponse.json({ critique: await ask(json(prompt), 1800, 0.6, 80_000) });
    } catch (e) {
      // The plan has already passed the built-in checks; this opinion was extra.
      await log(e, "critique");
      return NextResponse.json({ critique: null });
    }
  }

  const durationSec = Number(body.durationSec);
  const facts = str(body.facts, 6000);
  if (!facts || !(durationSec > 0)) return NextResponse.json({ error: "Add the audio first: the video is planned from it." }, { status: 400 });
  const lines = linesFrom(body.lines);
  const clips = (Array.isArray(body.clips) ? body.clips : []).slice(0, 60).flatMap((c): ClipNote[] => {
    const r = (c ?? {}) as Record<string, unknown>;
    const id = str(r.id, 80);
    return id ? [{ id, name: str(r.name, 120), durationSec: Number(r.durationSec) || 0, ...(str(r.about, 320) ? { about: str(r.about, 320) } : {}) }] : [];
  });
  const brief = str(body.brief, 3000);
  const title = str(body.title, 160);
  const q: BriefInput = {
    durationSec,
    title, brief, facts, lines: lines.length ? lines : null, style: str(body.style, 400), genre: genreOf(`${brief} ${str(body.genre, 80)} ${title}`), artist: body.artist === true,
    ...(clips.some((c) => c.about) ? { clips } : {}),
    looks: str(body.looks, 3000), vfxStyles: str(body.vfxStyles, 5000),
    pictures: (Array.isArray(body.pictures) ? body.pictures : []).map((x) => str(x, 400)).filter(Boolean).slice(0, 8),
    avoid: (Array.isArray(body.avoid) ? body.avoid : []).map((x) => str(x, 160)).filter(Boolean).slice(0, 20),
  };
  const ask1 = str(body.ask, 1200);
  // The story as it stands comes back from the page; it goes through the same cleaning as an answer before it is used.
  const before = ask1 && body.before && typeof body.before === "object" ? (body.before as Material) : null;
  if (before && Array.isArray(before.story) && Array.isArray(before.broll) && Array.isArray(before.performance)) q.change = { before, ask: ask1 };
  // A change that fails leaves the story exactly as it was: never swap it for an outline.
  const outline = (note: string) => q.change ? NextResponse.json({ error: "I couldn't change the story just now, so it is exactly as it was. Try again in a minute." }, { status: 502 }) : NextResponse.json({ material: outlineMaterial(q), note });
  if (!aiConfigured()) return outline("No AI key is set up, so nobody read the words: this follows your idea with a built-in story shape. Add a key in Connections for a real treatment.");
  // A long answer is sometimes cut off mid-way by a busy model. Asking once more is cheaper than a weaker video.
  let last: unknown;
  for (const ms of [100_000, 70_000]) {
    try {
      const material = cleanMaterial(await ask(json(treatmentPrompt(q)), 7000, 0.85, ms), q, durationSec);
      if (material) return NextResponse.json({ material });
      last = new Error("the treatment came back without a concept or enough to show");
    } catch (e) {
      last = e;
    }
  }
  await log(last, "treatment");
  return outline("The director's AI couldn't be reached, so nobody read the words this time: this follows your idea with a built-in story shape. Press Direct it again in a minute for the full treatment.");
}
