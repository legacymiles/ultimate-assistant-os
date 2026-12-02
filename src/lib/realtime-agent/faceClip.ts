import "server-only";

// Alex's talking clip, which the RunPod pod builds his MuseTalk face from the
// first time it starts (tools/runpod-agent/boot.sh). Uploaded once from the PC
// by tools/runpod-agent/upload-face.mjs; the pod gets a link that lasts a day.

import { signedBlobUrl } from "@/lib/server/blobStore";

export const FACE_BUCKET = "queue-videos";
export const FACE_KEY = "realtime-agent/alex-talk.mp4";

export function faceClipUrl(): Promise<string | null> {
  return signedBlobUrl(FACE_BUCKET, FACE_KEY, 24 * 3600);
}
