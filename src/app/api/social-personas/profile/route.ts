// A persona's writing samples and reference assets.
//
// Owner's sign-in, enforced by the hub middleware like every other route in
// this folder. Every id that arrives here is client-supplied, so every query is
// scoped by user AND persona — with the service role there is no RLS behind
// this to catch a mistake (checklist S3, S4).

import { ensureBucket, signedBlobUrl, signedUploadUrl } from "@/lib/server/blobStore";
import { body, fail, tooMany, viewerUid, withinRate } from "@/lib/social-personas/server/http";
import {
  LOOK_BUCKET,
  assetDir,
  VOICE_BUCKET,
  isTablesConfigured,
  listAssets,
  listSamples,
  removeAsset,
  removeSample,
  saveAsset,
  saveSample,
} from "@/lib/social-personas/server/tables";
import type { AssetKind, AssetRole, AssetUse, PersonaAsset, SampleLabel, SampleSource, WritingSample } from "@/lib/social-personas/types";

export const runtime = "nodejs";

/** A pasted sample longer than this is a document, not an example of a voice. */
const SAMPLE_MAX = 5_000;
/** A voice note long enough to clone from is a couple of minutes, not an album. */
const VOICE_MAX_BYTES = 40 * 1024 * 1024;
const LOOK_MAX_BYTES = 25 * 1024 * 1024;

const KINDS: AssetKind[] = ["voice", "image", "video", "audio", "font", "colour"];
const USES: AssetUse[] = ["reference", "clone-source", "clone"];
const ROLES: AssetRole[] = ["character", "location", "object", "style", "inspiration", "music", "footage", "ask"];
const LABELS: SampleLabel[] = ["on", "off"];
const SOURCES: SampleSource[] = ["pasted", "post", "voice-note"];

function pick<T extends string>(v: unknown, allowed: T[], fallback: T): T {
  return typeof v === "string" && (allowed as string[]).includes(v) ? (v as T) : fallback;
}

/** Ids become object keys and query values, so they are kept boring on purpose. */
function safeId(v: unknown): string {
  return typeof v === "string" && /^[A-Za-z0-9._-]{1,120}$/.test(v) ? v : "";
}

function bucketFor(kind: AssetKind): string {
  return kind === "voice" || kind === "audio" ? VOICE_BUCKET : LOOK_BUCKET;
}

/**
 * Everything the profile screen needs, in one round trip.
 *
 * Each asset carries a short-lived read link rather than its storage key: the
 * key alone is useless to a browser (the buckets are private), and minting the
 * links here means the screen never has to ask a second time per picture.
 */
export async function GET(req: Request) {
  const uid = await viewerUid();
  const personaId = safeId(new URL(req.url).searchParams.get("persona"));
  if (!personaId) return fail(400, "Which persona? The request didn't say.");
  if (!isTablesConfigured()) {
    // R4: no keys is a visible, honest empty state, never a 500.
    return Response.json({ configured: false, samples: [], assets: [] });
  }

  const [samples, assets] = await Promise.all([listSamples(uid, personaId), listAssets(uid, personaId)]);
  const withUrls = await Promise.all(
    assets.map(async (a) => ({
      ...a,
      url: a.storageKey ? await signedBlobUrl(bucketFor(a.kind), a.storageKey, 60 * 60) : null,
    })),
  );
  return Response.json({ configured: true, samples, assets: withUrls });
}

/**
 * Three jobs, because they are three halves of one screen: save a sample, save
 * an asset's record, or hand back a one-time link to upload its bytes.
 */
export async function POST(req: Request) {
  const uid = await viewerUid();
  const b = await body(req);
  if (!b) return fail(400, "That request didn't arrive as readable JSON.");
  const personaId = safeId(b.persona);
  if (!personaId) return fail(400, "Which persona? The request didn't say.");
  if (!isTablesConfigured()) {
    return fail(503, "The database isn't connected on this install, so there is nowhere to keep this yet.");
  }

  // --- a one-time upload link -----------------------------------------------
  if (b.upload) {
    if (!withinRate(`personas-upload:${uid}`, 60, 60_000)) return tooMany("uploads");
    const kind = pick(b.upload.kind, KINDS, "image");
    const bytes = Number(b.upload.bytes);
    const max = kind === "voice" || kind === "audio" ? VOICE_MAX_BYTES : LOOK_MAX_BYTES;
    if (!Number.isFinite(bytes) || bytes <= 0) return fail(400, "That file looks empty.");
    if (bytes > max) {
      return fail(413, `That file is ${Math.round(bytes / 1024 / 1024)} MB. The limit here is ${Math.round(max / 1024 / 1024)} MB.`);
    }
    const id = safeId(b.upload.id) || crypto.randomUUID();
    const bucket = bucketFor(kind);
    await ensureBucket(bucket);
    const key = `${uid}/${personaId}/${id}`;
    const url = await signedUploadUrl(bucket, key);
    if (!url) {
      return fail(503, "Couldn't open an upload link just now. Nothing was lost — try again in a moment.");
    }
    return Response.json({ id, key, url, bucket });
  }

  // --- a writing sample -----------------------------------------------------
  if (b.sample) {
    const text = typeof b.sample.text === "string" ? b.sample.text.trim() : "";
    if (!text) return fail(400, "There was nothing in that sample to save.");
    if (text.length > SAMPLE_MAX) {
      return fail(413, `That's ${text.length} characters. A sample is an example of the voice — keep it under ${SAMPLE_MAX}.`);
    }
    const sample: WritingSample = {
      id: safeId(b.sample.id) || crypto.randomUUID(),
      text,
      label: pick(b.sample.label, LABELS, "on"),
      source: pick(b.sample.source, SOURCES, "pasted"),
      addedAt: new Date().toISOString(),
    };
    const postId = safeId(b.sample.postId);
    if (postId) sample.postId = postId;
    if (typeof b.sample.score === "number" && Number.isFinite(b.sample.score)) sample.score = b.sample.score;

    const res = await saveSample(uid, personaId, sample);
    return res.error ? fail(503, res.error) : Response.json({ sample });
  }

  // --- an asset's record ----------------------------------------------------
  if (b.asset) {
    const kind = pick(b.asset.kind, KINDS, "image");
    const asset: PersonaAsset = {
      id: safeId(b.asset.id) || crypto.randomUUID(),
      kind,
      role: pick(b.asset.role, ROLES, "ask"),
      use: pick(b.asset.use, USES, "reference"),
      storageKey: typeof b.asset.storageKey === "string" ? b.asset.storageKey.slice(0, 400) : "",
      name: typeof b.asset.name === "string" ? b.asset.name.slice(0, 200) : "",
      mime: typeof b.asset.mime === "string" ? b.asset.mime.slice(0, 120) : "",
      bytes: Number.isFinite(Number(b.asset.bytes)) ? Math.max(0, Math.floor(Number(b.asset.bytes))) : 0,
      meta: b.asset.meta && typeof b.asset.meta === "object" && !Array.isArray(b.asset.meta) ? b.asset.meta : {},
      addedAt: new Date().toISOString(),
    };
    if (typeof b.asset.transcript === "string" && b.asset.transcript.trim()) {
      asset.transcript = b.asset.transcript.slice(0, 20_000);
    }
    const res = await saveAsset(uid, personaId, asset);
    return res.error ? fail(503, res.error) : Response.json({ asset });
  }

  return fail(400, "That request didn't say what to save.");
}

/** Removing a sample or an asset. The bytes go too, so nothing is paid for twice. */
export async function DELETE(req: Request) {
  const uid = await viewerUid();
  const url = new URL(req.url);
  const personaId = safeId(url.searchParams.get("persona"));
  const sampleId = safeId(url.searchParams.get("sample"));
  const assetId = safeId(url.searchParams.get("asset"));
  if (!personaId || (!sampleId && !assetId)) return fail(400, "The request didn't say what to remove.");
  if (!isTablesConfigured()) return fail(503, "The database isn't connected on this install.");

  if (sampleId) {
    const ok = await removeSample(uid, personaId, sampleId);
    return ok ? Response.json({ removed: sampleId }) : fail(503, "Couldn't remove that sample just now.");
  }

  // Find the row first: its storage key is the only record of where the bytes
  // live, so deleting the row before the file would orphan it forever.
  const assets = await listAssets(uid, personaId);
  const asset = assets.find((a) => a.id === assetId);
  const ok = await removeAsset(uid, personaId, assetId);
  if (!ok) return fail(503, "Couldn't remove that file just now.");
  if (asset?.storageKey) {
    const { deleteBlob } = await import("@/lib/server/blobStore");
    await deleteBlob(bucketFor(asset.kind), asset.storageKey, assetDir());
  }
  return Response.json({ removed: assetId });
}
