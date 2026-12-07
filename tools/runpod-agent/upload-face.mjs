#!/usr/bin/env node
// Upload Alex's talking clip for the RunPod agent: the pod builds his MuseTalk
// face from it on its first start (boot.sh). Run once from the PC, again only
// when his clip changes.
//
//   node tools/runpod-agent/upload-face.mjs [clip.mp4]
//   node tools/runpod-agent/upload-face.mjs --voice <clip.wav>
//
// Default clip: tools/alex-moves/out/talk.mp4 (the talking loop LiveTalking uses
// on the PC). Goes to Supabase Storage, bucket queue-videos, key
// realtime-agent/alex-talk.mp4 (src/lib/realtime-agent/faceClip.ts), with the
// service role key from .env.local. Nothing else is touched.
//
// --voice sends the clip Haru speaks in instead: one speaker, 3 seconds to 3
// minutes of clean speech, 24 kHz mono WAV (Haru's own rate, so nothing has to
// resample it), to realtime-agent/alex-voice.wav. That one is optional - with no
// voice uploaded the pod talks the way it always has.

import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const BUCKET = "queue-videos";
const KINDS = {
  face: { key: "realtime-agent/alex-talk.mp4", type: "video/mp4", what: "his face" },
  voice: { key: "realtime-agent/alex-voice.wav", type: "audio/wav", what: "his voice" },
};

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
const args = process.argv.slice(2);
const isVoice = args.includes("--voice");
const kind = isVoice ? KINDS.voice : KINDS.face;
const given = args.find((a) => !a.startsWith("--"));
if (isVoice && !given) {
  console.error("--voice needs the clip to send: upload-face.mjs --voice alex-voice.wav");
  process.exit(1);
}
const clip = given || join(ROOT, "tools", "alex-moves", "out", "talk.mp4");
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
const res = await fetch(`${url}/storage/v1/object/${BUCKET}/${kind.key}`, {
  method: "POST",
  headers: { ...auth, "Content-Type": kind.type, "x-upsert": "true" },
  body: bytes,
});
if (!res.ok) {
  console.error(`Upload failed: ${res.status} ${(await res.text()).slice(0, 200)}`);
  process.exit(1);
}
console.log(`uploaded ${kind.what}: ${clip} (${(bytes.length / 1e6).toFixed(1)} MB) to ${BUCKET}/${kind.key}`);
