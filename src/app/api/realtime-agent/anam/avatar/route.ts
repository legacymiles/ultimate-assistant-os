import { NextResponse } from "next/server";

import {
  AVATARS_CREATE_URL,
  PHOTO_LIMITS,
  avatarName,
  checkPhoto,
  photoRefusal,
  readAvatar,
  type Avatar,
} from "@/lib/realtime-agent/avatar";
import { AVATARS_URL } from "@/lib/realtime-agent/anam";
import { anamKey } from "@/lib/realtime-agent/server/keyStore";
import { chooseFace, chosenFace, forgetFace } from "@/lib/realtime-agent/server/faceStore";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// GET    /api/realtime-agent/anam/avatar        — the gallery, and which face is chosen
// GET    /api/realtime-agent/anam/avatar?id=…   — is THIS face finished building
// POST   /api/realtime-agent/anam/avatar        — multipart photo → a new face
// PUT    /api/realtime-agent/anam/avatar        — { id } choose one already in the gallery
// DELETE /api/realtime-agent/anam/avatar        — go back to the gallery's first
//
// The photograph passes through and is not kept: it goes to Anam, Anam returns
// an avatar id and its own hosted still, and that id is what the session uses.
// Nothing here writes an image to disk or to the database.
//
// Access: none of its own, on purpose — `routeAccess` defaults unlisted /api
// paths to "owner", so a stranger is refused before any of this runs.

const noStore = { headers: { "Cache-Control": "no-store" } };

async function anam(url: string, init?: RequestInit, key?: string) {
  const k = key ?? (await anamKey());
  if (!k) return { ok: false, status: 401, body: null as unknown };
  try {
    const res = await fetch(url, {
      ...init,
      headers: { Authorization: `Bearer ${k}`, ...(init?.headers ?? {}) },
      // Building a face is the slow call here — Anam's own FAQ says under two
      // minutes — but the 201 itself comes back quickly and the waiting is done
      // by polling, so this stays a normal timeout.
      signal: AbortSignal.timeout(30_000),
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
    return { ok: false, status: 502, body: null as unknown };
  }
}

/** Anam puts its error code in different places depending on the failure. */
function codeOf(body: unknown): string | undefined {
  const o = body as { code?: unknown; error?: { code?: unknown }; errorCode?: unknown } | null;
  for (const v of [o?.code, o?.error?.code, o?.errorCode]) if (typeof v === "string" && v) return v;
  return undefined;
}

async function gallery(key: string): Promise<Avatar[]> {
  const res = await anam(`${AVATARS_URL}?perPage=60`, undefined, key);
  if (!res.ok) return [];
  const list = Array.isArray(res.body)
    ? res.body
    : Array.isArray((res.body as { data?: unknown })?.data)
      ? ((res.body as { data: unknown[] }).data)
      : [];
  return list.map(readAvatar).filter((a): a is Avatar => a !== null);
}

export async function GET(request: Request) {
  const key = await anamKey();
  if (!key) return NextResponse.json({ error: "Anam isn't set up yet.", blocker: "no-key" }, { status: 503, ...noStore });

  // One face, asked about repeatedly while it builds.
  const id = new URL(request.url).searchParams.get("id");
  if (id) {
    const res = await anam(`${AVATARS_URL}/${encodeURIComponent(id)}`, undefined, key);
    const one = res.ok ? readAvatar(res.body) : null;
    if (!one) return NextResponse.json({ error: "That face isn't there." }, { status: 404, ...noStore });
    return NextResponse.json({ avatar: one }, noStore);
  }

  const [faces, chosen] = await Promise.all([gallery(key), chosenFace()]);
  return NextResponse.json({ avatars: faces, chosen, limits: limitsView() }, noStore);
}

function limitsView() {
  return { maxBytes: PHOTO_LIMITS.maxBytes, types: PHOTO_LIMITS.types, perDay: PHOTO_LIMITS.freePerDay };
}

export async function POST(request: Request) {
  const key = await anamKey();
  if (!key) return NextResponse.json({ error: "Anam isn't set up yet.", blocker: "no-key" }, { status: 503, ...noStore });

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json({ error: "That upload didn't arrive in one piece. Try it again." }, { status: 400, ...noStore });
  }
  const file = form.get("photo");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "Pick a photo first." }, { status: 400, ...noStore });
  }
  const wrong = checkPhoto({ type: file.type, size: file.size, name: file.name });
  if (wrong) return NextResponse.json({ error: wrong }, { status: 400, ...noStore });

  const name = avatarName(String(form.get("name") ?? ""));
  const out = new FormData();
  out.set("displayName", name);
  out.set("imageFile", file, file.name || "face.png");
  out.set("avatarModel", PHOTO_LIMITS.model);

  // No Content-Type header: fetch sets the multipart boundary itself, and
  // setting it by hand is what silently breaks a multipart body.
  const res = await anam(AVATARS_CREATE_URL, { method: "POST", body: out }, key);
  const made = res.ok ? readAvatar(res.body) : null;
  if (!made) {
    return NextResponse.json(
      { error: photoRefusal(codeOf(res.body), res.status) },
      { status: res.status === 401 ? 401 : res.status === 403 ? 403 : 422, ...noStore },
    );
  }
  // Chosen the moment it exists: the owner uploaded a photo to use it, and
  // making them pick it again afterwards would be asking twice.
  await chooseFace({ id: made.id, name: made.name, image: made.image });
  return NextResponse.json({ avatar: made }, noStore);
}

export async function PUT(request: Request) {
  const body = (await request.json().catch(() => ({}))) as { id?: unknown; name?: unknown; image?: unknown };
  if (typeof body.id !== "string" || !body.id) {
    return NextResponse.json({ error: "No face was named." }, { status: 400, ...noStore });
  }
  const ok = await chooseFace({
    id: body.id,
    name: typeof body.name === "string" && body.name ? body.name : body.id,
    image: typeof body.image === "string" && body.image ? body.image : null,
  });
  if (!ok) {
    return NextResponse.json(
      { error: "This host can't remember a chosen face. He'll use the gallery's first one." },
      { status: 503, ...noStore },
    );
  }
  return NextResponse.json({ chosen: await chosenFace() }, noStore);
}

export async function DELETE() {
  await forgetFace();
  return NextResponse.json({ chosen: null }, noStore);
}
