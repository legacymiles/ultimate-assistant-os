import { body, fail, viewerUid } from "@/lib/social-personas/server/http";
import { itemById } from "@/lib/video-hub/catalog";
import { applyReg, type RegAction } from "@/lib/video-hub/registry";
import { judgeClip, runChecks, testPrompt } from "@/lib/video-hub/server/checks";
import { changeHub, readHub } from "@/lib/video-hub/server/store";
import type { RegTest } from "@/lib/video-hub/types";

export const runtime = "nodejs";
export const maxDuration = 180;

// POST { action, id, … } → { registry } (plus { prompt } for "prompt").
//
// Approving is here and nowhere else. No Jarvis tool, timer or connector can
// reach it: the owner's yes is the one thing this registry exists to record.
// A render test is accepted only with the library video that proves it, and an
// automatic one passes only after a vision model has seen the direction in the
// frames. The one other way to pass is the owner choosing a video themselves.
export async function POST(req: Request) {
  const b = await body(req);
  const uid = await viewerUid();
  const id = typeof b?.id === "string" ? b.id.slice(0, 90) : "";
  const now = new Date().toISOString();
  const save = async (a: RegAction) => Response.json({ registry: await changeHub("registry", uid, (d) => applyReg(d, a)) });
  try {
    if (b?.action === "import") {
      const name = String(b.name ?? "").trim().slice(0, 60);
      const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || crypto.randomUUID().slice(0, 8);
      const system = b.system === "workflow" || b.system === "style" ? b.system : "skill";
      return await save({
        type: "import",
        item: { id: `im:${slug}`, system, name, note: String(b.note ?? "").trim().slice(0, 140), prompt: String(b.prompt ?? "").trim().slice(0, 1200), from: String(b.from ?? "You").slice(0, 80), addedAt: now },
      });
    }
    const reg = await readHub("registry", uid);
    const item = itemById(id, reg.imported);
    if (!item) return fail(404, "That isn't in the registry.");
    switch (b?.action) {
      case "check":
        return await save({ type: "test", id, test: await runChecks(item) });
      case "check-many": {
        const ids = (Array.isArray(b.ids) ? b.ids : []).map(String).slice(0, 200);
        const tests: { id: string; test: RegTest }[] = [];
        for (const one of ids) {
          const it = itemById(one, reg.imported);
          if (it) tests.push({ id: one, test: await runChecks(it) });
        }
        return Response.json({ registry: await changeHub("registry", uid, (d) => tests.reduce((doc, t) => applyReg(doc, { type: "test", ...t }), d)) });
      }
      case "prompt":
        return Response.json({ ...(await testPrompt(item)) });
      case "start":
        return await save({ type: "start", id, at: now });
      case "stop":
        return await save({ type: "stop", id });
      case "render": {
        let ok = b.ok === true;
        let seen = "";
        const videoId = typeof b.videoId === "string" ? b.videoId.slice(0, 80) : undefined;
        if (ok) {
          const { videos } = await readHub("library", uid);
          const v = videos.find((x) => x.id === videoId);
          if (!v) return fail(409, "The clip that proves it isn't in the library yet. File it first.");
          if (!v.durationSec || v.durationSec < 2) return fail(409, "That clip is too short to prove anything (under 2 seconds).");
          if (b.owner !== true) {
            const verdict = await judgeClip(item, Array.isArray(b.frames) ? b.frames.map(String) : []);
            ok = verdict.shows === true;
            seen = verdict.shows === true ? ` Checked: ${verdict.why}` : verdict.shows === false ? `It rendered, but the skill isn't in the picture. ${verdict.why} ` : `It rendered, but wasn't checked. ${verdict.why} Watch it, and if it's right use it as the proof yourself. `;
          }
        }
        return await save({ type: "test", id, test: { id: `t_${crypto.randomUUID().slice(0, 10)}`, at: now, kind: "render", ok, detail: (b.ok === true && !ok ? seen + String(b.detail ?? "") : String(b.detail ?? "") + seen).slice(0, 500) || (ok ? "A clip was rendered." : "The render failed."), ...(videoId ? { videoId } : {}), ...(Number(b.seconds) > 0 ? { seconds: Number(b.seconds) } : {}), engine: String(b.engine ?? "local").slice(0, 60) } });
      }
      case "approve":
        return await save({ type: "approve", id, at: now });
      case "unapprove":
        return await save({ type: "unapprove", id });
      case "disable":
        return await save({ type: "disable", id, on: b.on !== false });
      case "note":
        return await save({ type: "note", id, note: String(b.note ?? "") });
      case "forget":
        return await save({ type: "forget", id });
      default:
        return fail(400, "The registry doesn't know that action.");
    }
  } catch (e) {
    return fail(409, e instanceof Error ? e.message : "It couldn't be saved. Try again.");
  }
}
