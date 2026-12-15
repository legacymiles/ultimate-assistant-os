import { NextResponse } from "next/server";

import { AVATARS_URL, TOKEN_URL, VOICES_URL, firstChoice, type Choice } from "@/lib/realtime-agent/anam";
import { OWN_FACE_SYSTEM, comboBlocker, comboCapSec, comboSetup, comboTokenRequest } from "@/lib/realtime-agent/combo";
import { DEFAULT_VOICE, sessionVoice } from "@/lib/realtime-agent/voices";
import { storedVoice } from "@/lib/realtime-agent/server/voiceStore";
import { socketUrl } from "@/lib/realtime-agent/gemini";
import { canStart, leftMinutes, leftSeconds, minutesLine } from "@/lib/realtime-agent/minutes";
import { readMinutes, viewerUid } from "@/lib/realtime-agent/server/minutesStore";
import { anamKey } from "@/lib/realtime-agent/server/keyStore";
import { chosenFace } from "@/lib/realtime-agent/server/faceStore";
import { accessToken } from "@/lib/realtime-agent/server/googleAuth";
import { geminiSetup, geminiState } from "@/lib/realtime-agent/server/geminiStore";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// GET  /api/realtime-agent/combo/session — are BOTH halves set up, and which isn't
// POST /api/realtime-agent/combo/session — open both at once
//
// The fifth agent is the only one that needs two accounts working together:
// Google thinks and sees, Anam wears the owner's face. So this route is two
// handshakes that must both succeed, and its job is to make a half-failure
// say WHICH half — "it didn't start" sends the owner to check the wrong one.
//
// Nothing secret crosses the wire. Google's service-account key signs a
// one-hour access token here; Anam's API key signs a short session token here.
// The browser gets the two tokens and never the two keys.
//
// There is deliberately no `avatar_config` in the Gemini setup frame, and that
// absence is the whole agent: it is what opens on a project that is NOT
// allowlisted for custom avatars. See lib/realtime-agent/combo.ts.
//
// Access: none of its own — `routeAccess` in lib/hubAccess.ts defaults every
// unlisted /api path to "owner", and the middleware runs before this.

const noStore = { headers: { "Cache-Control": "no-store" } };

/** Anam asked, with the key and a short timeout, never throwing. */
async function anam(url: string, init?: RequestInit): Promise<{ ok: boolean; status: number; body: unknown }> {
  const key = await anamKey();
  if (!key) return { ok: false, status: 401, body: null };
  try {
    const res = await fetch(url, {
      ...init,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${key}`,
        ...(init?.headers ?? {}),
      },
      signal: AbortSignal.timeout(15_000),
      cache: "no-store",
    });
    const text = await res.text();
    let body: unknown = null;
    try {
      body = text ? JSON.parse(text) : null;
    } catch {
      body = text;
    }
    return { ok: res.ok, status: res.status, body };
  } catch {
    return { ok: false, status: 502, body: null };
  }
}

/**
 * The face and voice this agent wears.
 *
 * Same order of preference as the API agent, on purpose: the two agents should
 * show the same face, because the face the owner built from their photo is the
 * point of both. An environment variable wins, then the face chosen on the
 * page, then whatever Anam lists first.
 */
async function picked(): Promise<{ avatar: Choice | null; voice: Choice | null; own: boolean; image: string | null }> {
  const envAvatar = process.env.ANAM_AVATAR_ID;
  const envVoice = process.env.ANAM_VOICE_ID;
  const own = envAvatar ? null : await chosenFace();
  const [av, vo] = await Promise.all([
    envAvatar || own ? null : anam(AVATARS_URL),
    envVoice ? null : anam(VOICES_URL),
  ]);
  return {
    avatar: envAvatar
      ? { id: envAvatar, name: "Chosen in the settings" }
      : own
        ? { id: own.id, name: own.name }
        : av?.ok
          ? firstChoice(av.body)
          : null,
    voice: envVoice ? { id: envVoice, name: "Chosen in the settings" } : vo?.ok ? firstChoice(vo.body) : null,
    own: Boolean(own),
    // Anam's own hosted still of the chosen face, so the ready screen can show
    // whose face he'll wear. It expires; the page treats it as a hint.
    image: own?.image ?? null,
  };
}

async function minutes() {
  const doc = await readMinutes(await viewerUid());
  return { left: leftMinutes(doc), leftSeconds: leftSeconds(doc), line: minutesLine(doc), out: !canStart(doc) };
}

/** Both halves, asked once. Used by GET and POST so they cannot disagree. */
async function halves() {
  const [g, key, m] = await Promise.all([geminiState(), anamKey(), minutes()]);
  // The Anam gallery is only worth a round trip once the key exists.
  const p = key ? await picked() : { avatar: null, voice: null, own: false, image: null };
  const blocker = comboBlocker({
    googleAccount: Boolean(g.account),
    googleReady: g.set,
    anamKey: Boolean(key),
    avatar: Boolean(p.avatar),
    voice: Boolean(p.voice?.id),
    minutesLeft: !m.out,
  });
  return { g, m, ...p, blocker };
}

export async function GET() {
  const [{ g, m, avatar, voice, own, image, blocker }, speaks] = await Promise.all([halves(), storedVoice()]);
  return NextResponse.json(
    {
      ready: blocker === null,
      blocker,
      // Google's half: who and where, never the key.
      account: g.account,
      project: g.project,
      region: g.region,
      source: g.source,
      // Anam's half: the face it would wear.
      avatar: avatar?.name ?? "",
      faceId: avatar?.id ?? "",
      faceImage: image,
      own,
      voice: voice?.name ?? "",
      // Google's voice — the one you actually hear. Anam's `voice` above is
      // only on file because Anam won't open a session without one.
      speaks: speaks ?? { voice: DEFAULT_VOICE, auto: false, faceId: "" },
      minutes: m,
      capSec: comboCapSec(m.leftSeconds),
    },
    noStore,
  );
}

export async function POST(request: Request) {
  const { g, m, avatar, voice, own, blocker } = await halves();
  if (blocker) {
    // Out of minutes is a 429: the setup is fine, the month isn't.
    const status = blocker === "no-minutes" ? 429 : 503;
    return NextResponse.json({ blocker, minutes: m }, { status, ...noStore });
  }

  const body = (await request.json().catch(() => ({}))) as { voice?: unknown };

  // --- Google's half: the brain and the eyes -------------------------------
  const { sa, project, region } = await geminiSetup();
  if (!sa || !project) {
    return NextResponse.json({ blocker: sa ? "no-project" : "no-google", minutes: m }, { status: 503, ...noStore });
  }
  const token = await accessToken(sa);
  if (!token) {
    // Never pass Google's own message through: it can name the project, the
    // key and the caller, and it would not say what to do anyway.
    return NextResponse.json(
      {
        error: "Google refused those credentials. Check the service account has the Vertex AI User role.",
        blocker: "no-google",
      },
      { status: 401, ...noStore },
    );
  }

  // --- Anam's half: the owner's face --------------------------------------
  const res = await anam(TOKEN_URL, {
    method: "POST",
    body: JSON.stringify(
      comboTokenRequest({
        // Never longer than what is left of the month, so Anam's own cap and
        // the hub's count cannot drift apart.
        maxSessionSeconds: m.leftSeconds,
        avatarId: avatar!.id,
        voiceId: voice!.id,
      }),
    ),
  });
  const sessionToken = (res.body as { sessionToken?: unknown })?.sessionToken;
  if (!res.ok || typeof sessionToken !== "string" || !sessionToken) {
    // Anam's own message can carry account details, so it never goes through.
    return NextResponse.json(
      {
        error:
          res.status === 401
            ? "Anam refused that API key."
            : "Anam couldn't start a session for the face just now. Google's half is fine.",
      },
      { status: res.status === 401 ? 401 : 502, ...noStore },
    );
  }

  return NextResponse.json(
    {
      gemini: {
        url: socketUrl(region, token),
        setup: comboSetup({
          project,
          region,
          systemPrompt: OWN_FACE_SYSTEM,
          // The page's pick if it sent a valid one, else the remembered one,
          // else the old default — never an arbitrary string.
          voice: sessionVoice(body.voice, await storedVoice()),
        }),
      },
      anam: { sessionToken },
      avatar: avatar!.name,
      own,
      account: g.account,
      project,
      region,
      minutes: m,
      capSec: comboCapSec(m.leftSeconds),
    },
    noStore,
  );
}
