import { NextResponse } from "next/server";

import {
  AVATARS_URL,
  TOKEN_URL,
  VOICES_URL,
  firstChoice,
  tokenRequest,
  type Choice,
} from "@/lib/realtime-agent/anam";
import { TALK_SYSTEM } from "@/lib/realtime-agent/talk";
import { canStart, leftMinutes, leftSeconds, minutesLine } from "@/lib/realtime-agent/minutes";
import { readMinutes, viewerUid } from "@/lib/realtime-agent/server/minutesStore";
import { anamKey } from "@/lib/realtime-agent/server/keyStore";
import { chosenFace } from "@/lib/realtime-agent/server/faceStore";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// GET  /api/realtime-agent/anam/session  — is he set up, and with which face
// POST /api/realtime-agent/anam/session  — mint a session token for the browser
//
// The key never leaves this file. The browser gets a short-lived token signed
// by it, which is what Anam's own guidance asks for. It comes from the
// environment when the host sets one, otherwise from the key the owner pasted
// into the page (server/keyStore.ts) - either way, only ever read here.
//
// Access: none of its own, on purpose. `routeAccess` in lib/hubAccess.ts
// defaults every unlisted path to "owner" and the middleware runs on /api, so a
// stranger gets 401 and a signed-in non-owner 403 before this is reached.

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
 * Which face and voice he speaks with. Named in the environment when the owner
 * has chosen, otherwise the first in their Anam gallery - so an API key on its
 * own is enough to get him talking, with nothing else to fill in.
 */
async function picked(): Promise<{ avatar: Choice | null; voice: Choice | null; own: boolean }> {
  const envAvatar = process.env.ANAM_AVATAR_ID;
  const envVoice = process.env.ANAM_VOICE_ID;
  // A face the owner chose or built from their own photo outranks the gallery:
  // they picked it on this page, which is a stronger statement than "whichever
  // Anam lists first". An environment variable still outranks both.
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
  };
}

/** The month's free minutes, as the page shows them. */
async function minutes() {
  const doc = await readMinutes(await viewerUid());
  return { left: leftMinutes(doc), leftSeconds: leftSeconds(doc), line: minutesLine(doc), out: !canStart(doc) };
}

export async function GET() {
  const m = await minutes();
  if (!(await anamKey())) {
    return NextResponse.json({ ready: false, blocker: "no-key", minutes: m }, noStore);
  }
  const { avatar, voice, own } = await picked();
  if (!avatar) return NextResponse.json({ ready: false, blocker: "no-avatar", minutes: m }, noStore);
  return NextResponse.json(
    { ready: true, blocker: null, avatar: avatar.name, own, voice: voice?.name ?? "his default", minutes: m },
    noStore,
  );
}

export async function POST() {
  if (!(await anamKey())) {
    return NextResponse.json({ error: "Anam isn't set up yet.", blocker: "no-key" }, { status: 503, ...noStore });
  }
  // Out of free minutes: say so here rather than letting Anam refuse the
  // session, which would arrive as a connection that simply never opened.
  const m = await minutes();
  if (m.out) {
    return NextResponse.json({ error: m.line, blocker: "no-minutes", minutes: m }, { status: 429, ...noStore });
  }
  const { avatar, voice, own } = await picked();
  if (!avatar) {
    return NextResponse.json(
      { error: "That Anam account has no avatar to use yet.", blocker: "no-avatar", minutes: m },
      { status: 503, ...noStore },
    );
  }
  // Anam refuses an avatarId with no voiceId on the default transport
  // (400 avatar_only_requires_integration), so an empty voice is not something
  // to send hopefully - it is a thing to say, with somewhere to fix it.
  if (!voice?.id) {
    return NextResponse.json(
      {
        error: "This Anam account has a face but no voice yet. Pick a voice in Anam Lab and he can speak.",
        blocker: "no-voice",
        minutes: m,
      },
      { status: 503, ...noStore },
    );
  }
  const res = await anam(TOKEN_URL, {
    method: "POST",
    body: JSON.stringify(
      tokenRequest({
        // Never longer than what is left of the month, so the cap on Anam's
        // side and the hub's own count cannot disagree by much.
        maxSessionSeconds: m.leftSeconds,
        avatarId: avatar.id,
        voiceId: voice.id,
        systemPrompt: TALK_SYSTEM,
      }),
    ),
  });
  const token = (res.body as { sessionToken?: unknown })?.sessionToken;
  if (!res.ok || typeof token !== "string" || !token) {
    // Never pass Anam's own message through: it can carry account details, and
    // it would not tell the owner what to do anyway.
    return NextResponse.json(
      { error: res.status === 401 ? "Anam refused that API key." : "Anam couldn't start a session just now." },
      { status: res.status === 401 ? 401 : 502, ...noStore },
    );
  }
  return NextResponse.json({ sessionToken: token, avatar: avatar.name, own, minutes: m }, noStore);
}
