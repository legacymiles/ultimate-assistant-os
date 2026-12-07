import { NextResponse } from "next/server";

import { setupMessage, socketUrl, type FacePhoto } from "@/lib/realtime-agent/gemini";
import { TALK_SYSTEM } from "@/lib/realtime-agent/talk";
import { accessToken } from "@/lib/realtime-agent/server/googleAuth";
import { geminiSetup, geminiState } from "@/lib/realtime-agent/server/geminiStore";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// GET  /api/realtime-agent/gemini/session — is he set up, and where
// POST /api/realtime-agent/gemini/session — a socket URL and the setup frame
//
// POST is the whole handshake. The browser cannot authenticate a Vertex
// WebSocket itself: it cannot set an Authorization header on one, and it must
// never hold a service-account private key. So this signs a one-hour access
// token here and hands back the address to open and the first frame to send.
//
// The photo for a custom face arrives here as base64 and goes straight into
// that frame. It is not stored: it belongs to one session.
//
// Access: none of its own — `routeAccess` defaults unlisted /api paths to
// "owner".

const noStore = { headers: { "Cache-Control": "no-store" } };

/** Google's own limit is 5 MB; base64 is about a third bigger again. */
const MOST_PHOTO = 7_000_000;

export async function GET() {
  const state = await geminiState();
  if (!state.set) {
    return NextResponse.json(
      { ready: false, blocker: state.account ? "no-project" : "no-credentials", ...state },
      noStore,
    );
  }
  return NextResponse.json({ ready: true, blocker: null, ...state }, noStore);
}

export async function POST(request: Request) {
  const { sa, project, region } = await geminiSetup();
  if (!sa) {
    return NextResponse.json({ error: "Google isn't set up yet.", blocker: "no-credentials" }, { status: 503, ...noStore });
  }
  if (!project) {
    return NextResponse.json(
      { error: "No Google Cloud project named, so there's nowhere to connect.", blocker: "no-project" },
      { status: 503, ...noStore },
    );
  }

  const body = (await request.json().catch(() => ({}))) as {
    face?: { data?: unknown; mime?: unknown } | null;
    avatarName?: unknown;
    voice?: unknown;
  };
  let face: FacePhoto | null = null;
  if (body.face && typeof body.face.data === "string" && body.face.data) {
    if (body.face.data.length > MOST_PHOTO) {
      return NextResponse.json({ error: "That photo is bigger than Google's 5 MB limit." }, { status: 400, ...noStore });
    }
    face = { data: body.face.data, mime: typeof body.face.mime === "string" ? body.face.mime : "image/png" };
  }

  const token = await accessToken(sa);
  if (!token) {
    // Never pass Google's own message through: it can name the project, the
    // key and the caller, and it would not say what to do anyway.
    return NextResponse.json(
      { error: "Google refused those credentials. Check the service account has the Vertex AI User role.", blocker: "no-credentials" },
      { status: 401, ...noStore },
    );
  }

  return NextResponse.json(
    {
      url: socketUrl(region, token),
      setup: setupMessage({
        project,
        region,
        systemPrompt: TALK_SYSTEM,
        voice: typeof body.voice === "string" ? body.voice : undefined,
        avatarName: typeof body.avatarName === "string" ? body.avatarName : undefined,
        face,
      }),
      project,
      region,
      custom: Boolean(face),
    },
    noStore,
  );
}
