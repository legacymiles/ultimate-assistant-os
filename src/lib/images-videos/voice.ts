"use client";

// Talking to it. Dictation turns speech into words in a box; a voice note also
// keeps the sound, 60 seconds at most, small enough to store.

export { useDictation } from "@/lib/new-jarvis/useDictation";

export interface Recording { stop: () => Promise<{ audioDataUrl: string; seconds: number } | null>; cancel: () => void }

const MAX_MS = 60_000;

/** Null = this browser or person said no to the mic; the caller says so. */
export async function recordNote(onEnd?: () => void): Promise<Recording | null> {
  if (typeof MediaRecorder === "undefined" || !navigator.mediaDevices?.getUserMedia) return null;
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  } catch {
    return null; // refused or no microphone: an answer, not a fault
  }
  const mime = ["audio/webm;codecs=opus", "audio/mp4", "audio/webm"].find((m) => MediaRecorder.isTypeSupported(m));
  const rec = new MediaRecorder(stream, { ...(mime ? { mimeType: mime } : {}), audioBitsPerSecond: 32_000 });
  const parts: Blob[] = [], t0 = Date.now();
  let keep = true;
  const off = () => { clearTimeout(timer); stream.getTracks().forEach((t) => t.stop()); };
  const ended = new Promise<Blob>((resolve) => {
    rec.ondataavailable = (e) => { if (e.data.size) parts.push(e.data); };
    rec.onstop = () => { off(); resolve(new Blob(parts, { type: rec.mimeType })); };
  });
  const timer = setTimeout(() => { if (rec.state !== "inactive") { rec.stop(); onEnd?.(); } }, MAX_MS);
  rec.start(1000);
  return {
    async stop() {
      if (rec.state !== "inactive") rec.stop();
      const blob = await ended;
      if (!keep || !blob.size) return null;
      const audioDataUrl = await new Promise<string>((resolve, reject) => {
        const r = new FileReader();
        r.onload = () => resolve(String(r.result));
        r.onerror = () => reject(r.error);
        r.readAsDataURL(blob);
      });
      return { audioDataUrl, seconds: Math.min(60, Math.round((Date.now() - t0) / 1000)) };
    },
    cancel() { keep = false; if (rec.state !== "inactive") rec.stop(); },
  };
}
