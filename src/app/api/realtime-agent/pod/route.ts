import { NextResponse } from "next/server";
import {
  FACE_PORT,
  PodError,
  STATUS_PORT,
  getPodLive,
  isBilling,
  isPending,
  missingSetup,
  newBootKey,
  podEndpoint,
  podRelay,
  proxyUrl,
  startPod,
  stopPod,
} from "@/lib/realtime-agent/pod";
import { readSession, relay, writeSession } from "@/lib/realtime-agent/podState";
import { faceClipUrl, voiceClipUrl } from "@/lib/realtime-agent/faceClip";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// GET  /api/realtime-agent/pod   — what the pod is doing, and what it costs
// POST /api/realtime-agent/pod   — { action: "start" | "stop" | "keepalive" }
//
// "stop" also arrives as a sendBeacon when the page is left, so it must work
// from a beacon's body (text, no custom headers).
//
// Access: none of its own, on purpose. `routeAccess` in lib/hubAccess.ts
// defaults every unlisted path to "owner", and the middleware runs on /api, so
// this answers 401 to a stranger and 403 to a signed-in non-owner before the
// handler is reached. It can spend the owner's money, so it stays fail-closed.

function fail(e: unknown) {
  if (e instanceof PodError) return NextResponse.json({ error: e.message }, { status: e.status });
  return NextResponse.json({ error: "RunPod could not be reached." }, { status: 502 });
}

const noStore = { headers: { "Cache-Control": "no-store" } };

async function describe() {
  const [pod, session, elsewhere] = await Promise.all([getPodLive(), readSession(), relay()]);
  // A relay set up elsewhere wins; otherwise the pod's own, once it has a public address.
  const turn = elsewhere ?? (pod && session.active ? podRelay(pod, session.turnSecret, Date.now()) : null);
  const billing = pod ? isBilling(pod.status) : false;
  return {
    configured: true,
    missing: null,
    status: pod?.status ?? "NONE",
    billing,
    pending: pod ? isPending(pod.status) : false,
    ratePerHour: pod?.cost ?? 0,
    gpu: pod?.gpu?.id ?? null,
    endpoint: pod ? podEndpoint(pod, FACE_PORT) : null,
    statusUrl: pod && pod.status === "RUNNING" ? proxyUrl(pod.id, STATUS_PORT) : null,
    startedAt: billing ? session.startedAt || null : null,
    relay: !!turn,
    // The page's half of the relay login. Short-lived; useless without the relay.
    ice: turn ? [{ urls: turn.urls, username: turn.username, credential: turn.credential }] : null,
  };
}

export async function GET() {
  const missing = missingSetup();
  if (missing) return NextResponse.json({ configured: false, missing }, noStore);
  try {
    return NextResponse.json(await describe(), noStore);
  } catch (e) {
    return fail(e);
  }
}

export async function POST(request: Request) {
  const missing = missingSetup();
  if (missing) return NextResponse.json({ error: missing }, { status: 503 });

  let action: unknown;
  let ready = false;
  try {
    // A beacon posts text; a fetch posts JSON. Both are read the same way.
    const sent = JSON.parse(await request.text()) as { action?: unknown; ready?: unknown };
    action = sent?.action;
    ready = sent?.ready === true;
  } catch {
    return NextResponse.json({ error: "Send an action." }, { status: 400 });
  }

  const now = Date.now();
  try {
    if (action === "keepalive") {
      const s = await readSession();
      // `ready` only ever goes up: once he can be talked to, the strict 90 s applies.
      if (s.active) await writeSession({ ...s, lastSeen: now, ready: s.ready || ready });
      return NextResponse.json({ ok: true }, noStore);
    }
    if (action === "stop") {
      const s = await readSession();
      await writeSession({ ...s, active: false, bootKey: "", turnSecret: "", ready: false });
      await stopPod();
      return NextResponse.json({ ok: true, ...(await describe()) }, noStore);
    }
    if (action === "start") {
      const turn = await relay(now);
      // No relay elsewhere: the pod runs its own, with a secret new on every start.
      const turnSecret = turn ? "" : newBootKey();
      const sourceUrl = await faceClipUrl();
      if (!sourceUrl) {
        return NextResponse.json({ error: "Alex's clip isn't uploaded yet. Run tools/runpod-agent/upload-face.mjs on this PC." }, { status: 503 });
      }
      // His voice, if it has been uploaded. Never a reason not to start.
      const voiceUrl = await voiceClipUrl().catch(() => null);
      const bootKey = newBootKey();
      // Remembered before RunPod is asked, so the minute check watches it even if this call dies half way.
      await writeSession({ active: true, lastSeen: now, startedAt: now, bootKey, turnSecret, ready: false });
      const origin = new URL(request.url).origin;
      await startPod({ bootUrl: `${origin}/api/realtime-agent/pod/boot?k=${encodeURIComponent(bootKey)}`, sourceUrl, turn, turnSecret, voiceUrl });
      return NextResponse.json({ ok: true, ...(await describe()) }, noStore);
    }
  } catch (e) {
    return fail(e);
  }
  return NextResponse.json({ error: "Action must be start, stop or keepalive." }, { status: 400 });
}
