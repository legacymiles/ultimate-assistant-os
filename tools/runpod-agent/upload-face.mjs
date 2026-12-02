#!/usr/bin/env node
// Upload Alex's talking clip for the RunPod agent: the pod builds his MuseTalk
// face from it on its first start (boot.sh). Run once from the PC, again only
// when his clip changes.
//
//   node tools/runpod-agent/upload-face.mjs [clip.mp4]
//
// Default clip: tools/alex-moves/out/talk.mp4 (the talking loop LiveTalking uses
// on the PC). Goes to Supabase Storage, bucket queue-videos, key
// realtime-agent/alex-talk.mp4 (src/lib/realtime-agent/faceClip.ts), with the
// service role key from .env.local. Nothing else is touched.

import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const BUCKET = "queue-videos";
const KEY = "realtime-agent/alex-talk.mp4";

function envFile() {
  const out = {};
  // The repo's .env.local, or the one where it was run from (a worktree has none of its own).
  const file = [join(ROOT, ".env.local"), join(process.cwd(), ".env.local")].find((f) => existsSync(f));
  if (!file) return out;
  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = /^([A-Z0-9_]+)=(.*)$/.exec(line.trim());
    if (m) out[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
  return out;
}

const env = { ...envFile(), ...process.env };
const url = env.NEXT_PUBLIC_SUPABASE_URL;
const key = env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) {
  console.error("NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be in .env.local.");
  process.exit(1);
}
const clip = process.argv[2] || join(ROOT, "tools", "alex-moves", "out", "talk.mp4");
const bytes = readFileSync(clip);
const auth = { Authorization: `Bearer ${key}`, apikey: key };
// Private, like every bucket the hub makes on first use (blobStore ensureBucket).
const made = await fetch(`${url}/storage/v1/bucket`, {
  method: "POST",
  headers: { ...auth, "Content-Type": "application/json" },
  body: JSON.stringify({ id: BUCKET, name: BUCKET, public: false }),
});
if (!made.ok && !/already exists|Duplicate/i.test(await made.text())) {
  console.error(`Could not make the ${BUCKET} bucket: ${made.status}`);
  process.exit(1);
}
const res = await fetch(`${url}/storage/v1/object/${BUCKET}/${KEY}`, {
  method: "POST",
  headers: { ...auth, "Content-Type": "video/mp4", "x-upsert": "true" },
  body: bytes,
});
if (!res.ok) {
  console.error(`Upload failed: ${res.status} ${(await res.text()).slice(0, 200)}`);
  process.exit(1);
}
console.log(`uploaded ${clip} (${(bytes.length / 1e6).toFixed(1)} MB) to ${BUCKET}/${KEY}`);
