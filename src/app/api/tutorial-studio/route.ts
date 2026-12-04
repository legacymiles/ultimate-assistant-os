import { NextResponse } from "next/server";
import {
  addStep,
  approve,
  checkTutorial,
  createTutorial,
  findTutorial,
  moveStep,
  patchStep,
  publishedFor,
  recordProgress,
  removeStep,
  removeTutorial,
  resumeAt,
  saveHealth,
  stepsFor,
  unapprove,
  updateTutorial,
  type StudioDoc,
} from "@/lib/tutorial-studio/engine";
import { checkHealth, healthSummary } from "@/lib/tutorial-studio/health";
import { pickTutorial, tourUrl } from "@/lib/tutorial-studio/launch";
import { factsFor, readHooks, routeFor, tutorialApps } from "@/lib/tutorial-studio/facts";
import { hasStarter, starterFor } from "@/lib/tutorial-studio/starters";
import { draftTutorial } from "@/lib/tutorial-studio/server/brain";
import { readStudio, updateStudio } from "@/lib/tutorial-studio/server/store";
import { browserUid } from "@/lib/new-jarvis/server/requestsAuth";
import { aiEndpoint } from "@/lib/ai/provider";
import type { Device, TutorialStep } from "@/lib/tutorial-studio/types";

// ---------------------------------------------------------------------------
// Jarvis Tutorials, for the browser.
//
//   GET                            -> the studio: every tutorial, every app
//   GET ?for=<slug>&device=<d>     -> the APPROVED tutorials for one app, which
//                                     is all the runner on an app page may see
//   GET ?ask=<question>            -> the tutorial that answers it, or nothing
//   POST { action, ... }           -> the studio again, after the change
//
// Actions: draft · create · update · step.add · step.patch · step.remove ·
//          step.move · approve · unapprove · remove · progress · health
//
// Everything is per-account. A draft is never returned by `?for=` or `?ask=`,
// whoever asks — that is the approve gate, and it lives on this side of the
// wire so no screen can route around it.
// ---------------------------------------------------------------------------

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MAX_POST = 200_000;

const signIn = () => NextResponse.json({ error: "Sign in to Jarvis to see your tutorials." }, { status: 401 });

const asDevice = (v: string | null): Device => (v === "phone" || v === "laptop" ? v : "any");

function viewBody(doc: StudioDoc) {
  const counts = new Map<string, number>();
  for (const t of doc.tutorials) if (t.status === "approved") counts.set(t.slug, (counts.get(t.slug) ?? 0) + 1);
  return {
    tutorials: doc.tutorials.map((t) => ({
      ...t,
      check: checkTutorial(t),
      progress: doc.progress.find((p) => p.tutorialId === t.id) ?? null,
      health: doc.health.find((h) => h.tutorialId === t.id) ?? null,
    })),
    apps: tutorialApps().map((a) => ({ ...a, tutorials: counts.get(a.slug) ?? 0, starter: hasStarter(a.slug) })),
    ai: Boolean(aiEndpoint()),
    now: new Date().toISOString(),
  };
}

const view = (doc: StudioDoc) => NextResponse.json(viewBody(doc));

export async function GET(req: Request) {
  const uid = await browserUid();
  if (!uid) return signIn();
  const params = new URL(req.url).searchParams;

  try {
    const doc = await readStudio(uid);

    // What a tour running on an app page is allowed to know.
    const forSlug = params.get("for");
    if (forSlug) {
      const device = asDevice(params.get("device"));
      const live = publishedFor(doc, forSlug, device);

      // `?preview=<id>` is the ONE way a draft reaches a real page, and it
      // only ever carries the one tutorial asked for by id, from the studio's
      // own Preview button. The pill below never lists a draft and `?ask=`
      // never matches one, so the approve gate still means what it says.
      const previewId = params.get("preview");
      const draft = previewId ? findTutorial(doc, previewId) : undefined;
      const previewing =
        draft && draft.slug === forSlug && draft.status !== "approved" && stepsFor(draft, device).length > 0
          ? { ...draft, steps: stepsFor(draft, device), preview: true as const }
          : null;

      const tutorials = previewing ? [previewing, ...live.filter((t) => t.id !== previewing.id)] : live;
      return NextResponse.json({
        tutorials: tutorials.map((t) => ({ ...t, resume: resumeAt(doc, t, device) })),
      });
    }

    // "How do I set up the Shortcut?" — the tutorial that answers it, if any.
    const ask = params.get("ask");
    if (ask !== null) {
      const match = pickTutorial(doc.tutorials, ask);
      if (!match) return NextResponse.json({ match: null });
      return NextResponse.json({
        match: {
          id: match.tutorial.id,
          slug: match.tutorial.slug,
          title: match.tutorial.title,
          summary: match.tutorial.summary,
          steps: match.tutorial.steps.length,
          url: tourUrl(match.tutorial),
          why: match.hit,
        },
      });
    }

    return view(doc);
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Your tutorials could not be read." }, { status: 500 });
  }
}

function steps(raw: unknown): TutorialStep[] | undefined {
  return Array.isArray(raw) ? (raw as TutorialStep[]) : undefined;
}

export async function POST(req: Request) {
  const uid = await browserUid();
  if (!uid) return signIn();

  let body: Record<string, unknown>;
  try {
    const text = await req.text();
    if (text.length > MAX_POST) return NextResponse.json({ error: "That is too much to save at once." }, { status: 413 });
    body = JSON.parse(text || "{}") as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "That request could not be read." }, { status: 400 });
  }

  const action = typeof body.action === "string" ? body.action : "";
  const id = typeof body.id === "string" ? body.id : "";
  const now = new Date().toISOString();

  try {
    // Drafting is the one action that talks to a model, so it runs before the
    // document is touched and lands as one write.
    if (action === "draft") {
      const slug = typeof body.slug === "string" ? body.slug : "";
      const facts = factsFor(slug, readHooks(body.hooks));
      if (!facts) return NextResponse.json({ error: "That app is not in the hub's catalog." }, { status: 400 });
      const ask = typeof body.ask === "string" ? body.ask : "";
      const result = await draftTutorial(facts, ask);
      const { doc, out } = await updateStudio(uid, (d) => {
        const made = createTutorial(d, result.draft, now);
        return { doc: made.doc, out: made.tutorial.id };
      });
      return NextResponse.json({
        ...viewBody(doc),
        drafted: out,
        byAi: result.byAi,
        ...(result.why ? { why: result.why } : {}),
      });
    }

    const { doc, out } = await updateStudio(uid, (d): { doc: StudioDoc; out: { error?: string; health?: string } } => {
      switch (action) {
        case "create": {
          const slug = typeof body.slug === "string" ? body.slug : "";
          if (!routeFor(slug)) return { doc: d, out: { error: "That app is not in the hub's catalog." } };
          const title = typeof body.title === "string" ? body.title : "";
          return { doc: createTutorial(d, { slug, title, source: "hand" }, now).doc, out: {} };
        }
        case "starter": {
          // The tutorial that ships with the code, copied in as a draft. Still
          // the owner's to approve, like anything else.
          const starter = starterFor(typeof body.slug === "string" ? body.slug : "");
          if (!starter) return { doc: d, out: { error: "That app does not have a tutorial that ships with it." } };
          return { doc: createTutorial(d, starter, now).doc, out: {} };
        }
        case "update":
          return {
            doc: updateTutorial(
              d,
              id,
              {
                ...(typeof body.title === "string" ? { title: body.title } : {}),
                ...(typeof body.summary === "string" ? { summary: body.summary } : {}),
                ...(steps(body.steps) ? { steps: steps(body.steps) } : {}),
                ...(Array.isArray(body.keywords) ? { keywords: (body.keywords as unknown[]).map(String) } : {}),
              },
              now,
            ),
            out: {},
          };
        case "step.add":
          return { doc: addStep(d, id, now), out: {} };
        case "step.patch":
          return {
            doc: patchStep(d, id, String(body.stepId ?? ""), (body.patch ?? {}) as Partial<TutorialStep>, now),
            out: {},
          };
        case "step.remove":
          return { doc: removeStep(d, id, String(body.stepId ?? ""), now), out: {} };
        case "step.move":
          return { doc: moveStep(d, id, String(body.stepId ?? ""), body.by === -1 ? -1 : 1, now), out: {} };
        case "approve": {
          const result = approve(d, id, now);
          return { doc: result.doc, out: result.error ? { error: result.error } : {} };
        }
        case "unapprove":
          return { doc: unapprove(d, id, now), out: {} };
        case "remove":
          return { doc: removeTutorial(d, id), out: {} };
        case "progress":
          return {
            doc: recordProgress(
              d,
              {
                tutorialId: id,
                stepIndex: typeof body.stepIndex === "number" ? body.stepIndex : 0,
                done: body.done === true,
                // One id or the whole set: the runner coalesces its writes and
                // sends every skip it has made so far, so this must take a list.
                ...(typeof body.skipped === "string"
                  ? { skipped: body.skipped }
                  : Array.isArray(body.skipped)
                    ? { skipped: (body.skipped as unknown[]).map(String).filter(Boolean).slice(0, 32) }
                    : {}),
              },
              now,
            ),
            out: {},
          };
        case "health": {
          const t = findTutorial(d, id);
          if (!t) return { doc: d, out: { error: "That tutorial is not here any more." } };
          // The browser opened the app's page and reported which selectors it
          // found. The verdict is folded here so the rule lives in one place.
          const present = new Set(Array.isArray(body.present) ? (body.present as unknown[]).map(String) : []);
          const path = typeof body.path === "string" ? body.path : (routeFor(t.slug) ?? `/apps/${t.slug}`);
          const report = checkHealth(t, path, (sel) => present.has(sel), now);
          return { doc: saveHealth(d, report), out: { health: healthSummary(report) } };
        }
        default:
          return { doc: d, out: { error: "That is not something this screen can do." } };
      }
    });

    // The change is saved either way; `out.error` is the reason a refused one
    // (an approve that does not pass its check) did nothing, said in words.
    return NextResponse.json({ ...viewBody(doc), ...out });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "That change could not be saved." }, { status: 500 });
  }
}
