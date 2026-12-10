import { NextResponse } from "next/server";
import { getFishModel } from "@/lib/music-creator/fish";

// GET /api/music-creator/voice/model?id=<fish-model-id>
//
// Polls a training model without spending another generation. The UI uses it
// when the training route had to return while the provider was still working.

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const id = new URL(req.url).searchParams.get("id") ?? "";
  if (!/^[A-Za-z0-9_-]{6,80}$/.test(id)) return NextResponse.json({ error: "Bad model id." }, { status: 400 });
  const model = await getFishModel(id);
  if (!model) return NextResponse.json({ error: "That model could not be read." }, { status: 404 });
  return NextResponse.json({ model });
}
