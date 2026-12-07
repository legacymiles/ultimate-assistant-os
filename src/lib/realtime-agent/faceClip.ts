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

// The voice Haru speaks in: one clean clip of Alex, 3 seconds to 3 minutes.
// Uploaded by the same tool with --voice. Unlike his face this is OPTIONAL -
// without it the pod talks the way it did before, through the recognizer, the
// language model and Phonon, so a missing clip costs a better voice and never a
// start.
export const VOICE_KEY = "realtime-agent/alex-voice.wav";

export function voiceClipUrl(): Promise<string | null> {
  return signedBlobUrl(FACE_BUCKET, VOICE_KEY, 24 * 3600);
}
