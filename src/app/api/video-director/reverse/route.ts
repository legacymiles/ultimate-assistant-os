import { addVersion, emptyFolder, lintSkill, skillDiff } from "@/lib/video-director/director";
import { reportServer } from "@/lib/site-errors/store";
import { cleanTeardown, mergeDraft, type WatchedSource } from "@/lib/video-director/reverse";
import { checkTeardown, readSheet, reverseWorkflow, watchVideos } from "@/lib/video-director/server/brain";
import { isRemoteConfigured, signedBlobUrl } from "@/lib/server/blobStore";
import { changeLab, changeWorkflows } from "@/lib/video-director/server/store";
import { body, fail, tooMany, viewerUid, withinRate } from "@/lib/social-personas/server/http";
import type { DirectorWorkflow, RefItem } from "@/lib/video-director/types";

// Reverse Engineer's server half. The browser fetches or takes the videos and
// uploads each original to the owner's private storage; then the reading goes
// through the one Jarvis harness (askBrain): the owner's Claude plan when this
// tab is on their PC, else this route — first a free model that WATCHES the
// uploaded file itself (the path that works the same from a phone), else a
// contact sheet of frames to a free vision model.
//
// POST {action:"watch", keys, sources}                     → a teardown from a model that watched the files
// POST {action:"read", videos, text, sheet}                → the free vision model's words on a contact sheet
// POST {action:"check", teardown, sheet}                  → the reading, corrected against frames (or {unchecked})
// POST {action:"write", sources, teardown, conversation, brief, focus}
//                                                         → a DRAFT workflow (not saved) + what was filled in
// POST {action:"save", draft, edited, refs, image?, preview?}
//                                                         → saved beside the starters, v1 in its Skill Lab folder

export const runtime = "nodejs";
export const maxDuration = 300;

/** What a browser may tell us about a video — trimmed, never trusted for keys. */
function sourcesFrom(raw: unknown): WatchedSource[] {
  return (Array.isArray(raw) ? raw : []).slice(0, 5).map((x, i) => {
    const o = (x ?? {}) as Record<string, unknown>;
    const num = (v: unknown, max: number) => Math.max(0, Math.min(max, Number(v) || 0));
    return {
      id: String(o.id ?? `s${i + 1}`).slice(0, 40),
      title: String(o.title ?? "").slice(0, 200),
      platform: String(o.platform ?? "Upload").slice(0, 30),
      url: typeof o.url === "string" && /^https?:\/\//.test(o.url) ? o.url.slice(0, 600) : undefined,
      caption: typeof o.caption === "string" ? o.caption.slice(0, 600) : undefined,
      durationSec: num(o.durationSec, 7200),
      width: num(o.width, 8000),
      height: num(o.height, 8000),
      shots: (Array.isArray(o.shots) ? o.shots : []).slice(0, 40).map((s: any) => ({ start: num(s?.start, 7200), end: num(s?.end, 7200) })),
      framesRead: num(o.framesRead, 32),
    };
  });
}

const DRAFT_ID = /^my-[a-z0-9-]{2,60}$/;

/**
 * A slow step's answer, streamed. Free models can take minutes to watch a
 * video or write a skill, and a request that sends nothing for that long is
 * cut off between here and the phone — on 2026-12-17 the live site answered
 * the owner's phone with an error page while the model was still working,
 * though the same video read fine in 59 s on its own. So the reply starts at
 * once and a space is sent every few seconds (JSON allows leading spaces), and
 * the real answer — or {failed, error} — closes it.
 */
function slow(work: () => Promise<unknown>): Response {
  const enc = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(c) {
      const send = (t: string) => {
        try {
          c.enqueue(enc.encode(t));
        } catch {
          /* the browser went away; the work finishes quietly */
        }
      };
      send(" ");
      const beat = setInterval(() => send(" "), 5_000);
      try {
        send(JSON.stringify(await work()));
      } catch (e) {
        await reportServer(e, "video-director/reverse (slow step)");
        send(JSON.stringify({ failed: true, error: e instanceof Error ? e.message : "That couldn't be done." }));
      } finally {
        clearInterval(beat);
        try {
          c.close();
        } catch {
          /* already closed */
        }
      }
    },
  });
  return new Response(stream, { headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store, no-transform", "X-Accel-Buffering": "no" } });
}
const BUCKET = "video-director";
/** The same folder name the media route files this owner's uploads under. */
const safeUid = (uid: string) => uid.replace(/[^a-z0-9_-]/gi, "") || "local";

export async function POST(req: Request) {
  const uid = await viewerUid();
  const b = await body(req);
  if (!b) return fail(400, "That request wasn't readable.");

  try {
    if (b.action === "watch") {
      if (!withinRate(`vd-re-watch:${uid}`, 12, 10 * 60_000)) return tooMany("video reads");
      const inbox = `${safeUid(uid)}/lab/re-inbox/`;
      const keys = (Array.isArray(b.keys) ? b.keys : []).map(String).filter((k: string) => k.startsWith(inbox) && !k.includes("..")).slice(0, 5);
      if (!keys.length) return fail(400, "The video didn't finish uploading, so there's nothing to watch.");
      if (!isRemoteConfigured()) return fail(409, "This site has no file storage, so the video can't be handed to a watcher.");
      const urls = await Promise.all(keys.map((k: string) => signedBlobUrl(BUCKET, k, 3600)));
      if (urls.some((u) => !u)) return fail(409, "The uploaded video couldn't be found in storage.");
      const pick = typeof b.model === "string" ? b.model.slice(0, 120) : "";
      return slow(() => watchVideos(urls as string[], sourcesFrom(b.sources), pick));
    }

    if (b.action === "read") {
      // The harness's cloud rung (askBrain → cloudBrain with this url): a free vision model, given time to look.
      if (!withinRate(`vd-re-read:${uid}`, 12, 10 * 60_000)) return tooMany("video reads");
      const sheet = String(b.sheet ?? "");
      if (!/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(sheet) || sheet.length > 2_000_000) return fail(400, "The contact sheet of frames didn't come through.");
      const pick = typeof b.model === "string" ? b.model.slice(0, 120) : "";
      return slow(() => readSheet(Math.max(1, Math.min(5, Number(b.videos) || 1)), String(b.text ?? ""), sheet, pick));
    }

    if (b.action === "check") {
      // The second look: frames from the video check what the first reader said.
      if (!withinRate(`vd-re-check:${uid}`, 12, 10 * 60_000)) return tooMany("video checks");
      const sheet = String(b.sheet ?? "");
      const teardown = cleanTeardown(b.teardown, { heard: Boolean((b.teardown as { heard?: boolean } | undefined)?.heard) });
      if (!teardown) return fail(400, "There's no reading to check.");
      if (!/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(sheet) || sheet.length > 2_000_000) return fail(400, "The frames to check against didn't come through.");
      const pick = typeof b.model === "string" ? b.model.slice(0, 120) : "";
      return slow(async () => (await checkTeardown(teardown, sheet, pick)) ?? { unchecked: true });
    }

    if (b.action === "write") {
      if (!withinRate(`vd-re-write:${uid}`, 8, 10 * 60_000)) return tooMany("workflows written");
      const sources = sourcesFrom(b.sources);
      const teardown = cleanTeardown(b.teardown);
      if (!sources.length || !teardown) return fail(409, "Watch the videos first — a workflow is written from what was actually seen.");
      const words = (teardown.format || "reversed").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 32) || "reversed";
      const id = `my-${words}-${crypto.randomUUID().slice(0, 4)}`;
      const focus = (Array.isArray(b.focus) ? b.focus.map(String) : []).filter((r: string) => /^\d+\.\d+$/.test(r)).slice(0, 8);
      const pick = typeof b.model === "string" ? b.model.slice(0, 120) : "";
      return slow(async () => {
        const made = await reverseWorkflow({ sources, teardown, conversation: String(b.conversation ?? "").slice(0, 8000), brief: String(b.brief ?? "").slice(0, 1500), focus }, id, pick);
        return { workflow: made.workflow, filled: made.filled, by: made.by, lint: lintSkill(made.workflow.skill) };
      });
    }

    if (b.action === "save") {
      const draft = b.draft as DirectorWorkflow | undefined;
      if (!draft || !DRAFT_ID.test(String(draft.id)) || !draft.skill) return fail(400, "There's no written workflow to save.");
      const edited = (b.edited ?? {}) as Partial<DirectorWorkflow>;
      const ownKey = (v: unknown) => typeof v === "string" && v.startsWith("/api/video-director/media?key=") && decodeURIComponent(v.split("key=")[1] ?? "").startsWith(`${uid.replace(/[^a-z0-9_-]/gi, "") || "local"}/lab/${draft.id}/`);
      const workflow: DirectorWorkflow = {
        ...mergeDraft({ ...draft, custom: true }, edited),
        image: ownKey(b.image) ? String(b.image) : String(draft.image ?? "").startsWith("/") ? String(draft.image) : "/video-director/cards/micro-drama.jpg",
        ...(ownKey(b.preview) ? { preview: String(b.preview) } : {}),
        gallery: (Array.isArray(b.gallery) ? b.gallery : []).filter(ownKey).slice(0, 6).map(String),
      };
      const lint = lintSkill(workflow.skill);
      if (!lint.ok) return fail(422, `It isn't complete enough to save yet: ${lint.problems.join(" ")}`);
      const refs = (Array.isArray(b.refs) ? b.refs : []).slice(0, 12) as RefItem[];
      await changeWorkflows(uid, (d) => ({ ...d, custom: [workflow, ...d.custom.filter((w) => w.id !== workflow.id)].slice(0, 100) }));
      await changeLab(uid, workflow.id, (f) => {
        const base = f.versions.length ? f : emptyFolder(workflow.id);
        const withV1 = base.versions.length
          ? base
          : addVersion(base, { version: 1, at: new Date().toISOString(), reason: `${workflow.createdFrom ?? "Reverse engineered"}`, diff: skillDiff(null, workflow.skill), skill: workflow.skill });
        return {
          ...withV1,
          references: refs.map((r) => ({ id: String(r.id).slice(0, 40), name: String(r.name).slice(0, 80), kind: r.kind === "video" ? "video" : "image", role: "inspiration", ...(typeof r.key === "string" && !r.key.includes("..") && (r.key.startsWith(`${safeUid(uid)}/lab/${workflow.id}/`) || r.key.startsWith(`${safeUid(uid)}/lab/re-inbox/`)) ? { key: r.key } : {}), ...(typeof r.thumb === "string" && r.thumb.startsWith("data:image/") && r.thumb.length < 80_000 ? { thumb: r.thumb } : {}), ...(r.note ? { note: String(r.note).slice(0, 300) } : {}) })),
        };
      });
      return Response.json({ workflow });
    }
  } catch (e) {
    await reportServer(e, "video-director/reverse");
    return fail(500, e instanceof Error ? e.message : "That couldn't be done.");
  }
  return fail(400, "Unknown action.");
}
