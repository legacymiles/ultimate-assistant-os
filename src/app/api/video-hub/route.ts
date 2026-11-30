import { body, fail, viewerUid } from "@/lib/social-personas/server/http";
import { aiReady } from "@/lib/social-personas/server/ai";
import { isRemoteConfigured as blobsRemote } from "@/lib/server/blobStore";
import { cleanChannelPatch, cleanProfile, decide, defaultChannel, pruneIdeas } from "@/lib/video-hub/ideas";
import { cleanVideoPatch } from "@/lib/video-hub/library";
import { cleanRecipe } from "@/lib/video-hub/registry";
import { changeHub, persistenceNote, readHub } from "@/lib/video-hub/server/store";
import type { HubIdeaStatus, HubSnapshot, VideoRecord } from "@/lib/video-hub/types";

export const runtime = "nodejs";

const MAX_VIDEOS = 2000;
const STATUSES: HubIdeaStatus[] = ["new", "approved", "saved", "rejected", "created"];

/** Everything the hub shows, in one read. */
export async function GET() {
  const uid = await viewerUid();
  try {
    const [c, i, l, registry, persistence] = await Promise.all([readHub("channels", uid), readHub("ideas", uid), readHub("library", uid), readHub("registry", uid), persistenceNote()]);
    const snap: HubSnapshot = { channels: c.channels, ideas: i.ideas, videos: l.videos, registry, ai: aiReady(), storage: blobsRemote(), persistence };
    return Response.json(snap, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return fail(503, e instanceof Error ? e.message : "Video Studio's records couldn't be read. Try again in a minute.");
  }
}

// POST { action, … } → the document that changed, so the page never guesses.
export async function POST(req: Request) {
  const b = await body(req);
  const uid = await viewerUid();
  const now = new Date().toISOString();
  const id = typeof b?.id === "string" ? b.id.slice(0, 80) : "";
  try {
    switch (b?.action) {
      // --- channels ---------------------------------------------------------
      case "channel": {
        if (!id) return fail(400, "Which channel?");
        const reg = await readHub("registry", uid);
        const patch = cleanChannelPatch((b.patch ?? {}) as Record<string, unknown>, reg.imported);
        const doc = await changeHub("channels", uid, (d) => {
          const have = d.channels.find((c) => c.id === id);
          const base = have ?? defaultChannel(id, cleanProfile(b.patch?.profile));
          const next = { ...base, ...patch };
          // A new interval counts from the last run, so shortening a timer takes effect now.
          if (have && patch.everyHours && patch.everyHours !== have.everyHours) {
            const from = have.lastRunAt ? Date.parse(have.lastRunAt) : Date.now();
            next.nextRunAt = new Date(Math.max(Date.now(), from + patch.everyHours * 3_600_000)).toISOString();
          }
          return { channels: have ? d.channels.map((c) => (c.id === id ? next : c)) : [...d.channels, next] };
        });
        return Response.json(doc);
      }
      case "channel-remove":
        return Response.json(await changeHub("channels", uid, (d) => ({ channels: d.channels.filter((c) => c.id !== id) })));
      // --- ideas ------------------------------------------------------------
      case "idea": {
        const status = b.status as HubIdeaStatus;
        if (!STATUSES.includes(status)) return fail(400, "That isn't something an idea can be.");
        const draftId = typeof b.draftId === "string" ? b.draftId.slice(0, 60) : undefined;
        return Response.json(await changeHub("ideas", uid, (d) => ({ ideas: pruneIdeas(decide(d.ideas, id, status, now, draftId)) })));
      }
      case "idea-edit": {
        const reg = await readHub("registry", uid);
        const s = (v: unknown, n: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, n) : undefined);
        return Response.json(
          await changeHub("ideas", uid, (d) => ({
            ideas: d.ideas.map((x) => (x.id !== id ? x : { ...x, title: s(b.title, 90) ?? x.title, hook: s(b.hook, 240) ?? x.hook, story: s(b.story, 900) ?? x.story, ...(b.recipe ? { recipe: cleanRecipe(b.recipe, reg.imported) } : {}) })),
          })),
        );
      }
      // --- library ----------------------------------------------------------
      case "videos": {
        // Upsert: the device that made a clip files it, and any device fills in where it is stored.
        const reg = await readHub("registry", uid);
        const incoming = (Array.isArray(b.videos) ? b.videos : []).slice(0, 60).map((v: unknown) => cleanVideo(v, reg.imported)).filter((v: VideoRecord | null): v is VideoRecord => Boolean(v));
        return Response.json(
          await changeHub("library", uid, (d) => {
            const gone = new Set(d.removed ?? []);
            const by = new Map(d.videos.map((v) => [v.id, v]));
            for (const v of incoming) {
              if (gone.has(v.id)) continue;
              const have = by.get(v.id);
              // Never un-file: the owner's own edits and the stored copy survive a re-send.
              by.set(v.id, have ? { ...v, ...have, mediaKey: have.mediaKey ?? v.mediaKey, posterKey: have.posterKey ?? v.posterKey, poster: have.posterKey || v.posterKey ? undefined : (have.poster ?? v.poster), durationSec: have.durationSec ?? v.durationSec, width: have.width ?? v.width, height: have.height ?? v.height, bytes: have.bytes || v.bytes } : v);
            }
            return { ...d, videos: [...by.values()].sort((a, z) => z.createdAt.localeCompare(a.createdAt)).slice(0, MAX_VIDEOS) };
          }),
        );
      }
      case "video": {
        const patch = cleanVideoPatch((b.patch ?? {}) as Record<string, unknown>);
        return Response.json(await changeHub("library", uid, (d) => ({ ...d, videos: d.videos.map((v) => (v.id === id ? { ...v, ...patch } : v)) })));
      }
      case "video-remove":
        return Response.json(await changeHub("library", uid, (d) => ({ videos: d.videos.filter((v) => v.id !== id), removed: [id, ...(d.removed ?? [])].slice(0, 500) })));
      default:
        return fail(400, "Video Studio doesn't know that action.");
    }
  } catch (e) {
    return fail(409, e instanceof Error ? e.message : "It couldn't be saved. Try again.");
  }
}

function cleanVideo(raw: unknown, imported: Parameters<typeof cleanRecipe>[1]): VideoRecord | null {
  const o = (raw ?? {}) as Record<string, unknown>;
  const s = (v: unknown, n: number) => (typeof v === "string" ? v.slice(0, n) : "");
  const num = (v: unknown) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : undefined);
  const id = s(o.id, 80);
  const mime = s(o.mime, 40);
  if (!id || !/^video\//.test(mime)) return null;
  const poster = s(o.poster, 60_000);
  return {
    id,
    title: s(o.title, 120) || "Untitled",
    contentType: s(o.contentType, 60) || "Unsorted",
    recipe: cleanRecipe(o.recipe, imported),
    channelId: s(o.channelId, 80) || null,
    ...(o.draftId ? { draftId: s(o.draftId, 80) } : {}),
    ...(o.ideaId ? { ideaId: s(o.ideaId, 80) } : {}),
    prompt: s(o.prompt, 4000),
    spec: s(o.spec, 300),
    source: o.source === "upload" || o.source === "test" ? o.source : "studio",
    createdAt: Number.isFinite(Date.parse(s(o.createdAt, 40))) ? new Date(s(o.createdAt, 40)).toISOString() : new Date().toISOString(),
    mime,
    bytes: num(o.bytes) ?? 0,
    durationSec: num(o.durationSec),
    width: num(o.width),
    height: num(o.height),
    ...(o.mediaKey ? { mediaKey: s(o.mediaKey, 240) } : {}),
    ...(o.posterKey ? { posterKey: s(o.posterKey, 240) } : {}),
    ...(/^data:image\/(jpeg|png|webp);base64,/.test(poster) ? { poster } : {}),
    tags: Array.isArray(o.tags) ? o.tags.map((t) => s(t, 30)).filter(Boolean).slice(0, 12) : [],
  };
}
