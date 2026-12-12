import { NextResponse } from "next/server";
import { lookupArtist } from "@/lib/music-creator/catalogue";
import { researchArtist } from "@/lib/music-creator/researchWeb";

// POST /api/music-creator/research
// Body: { artist }
//
// Re-runs the deep research leg without rebuilding the persona. The dossier
// is returned to the client, which saves it on the persona; the same function
// is used by the persona builder. Nothing is cached: a re-run is a real
// re-read of the public sources.

export const runtime = "nodejs";
export const maxDuration = 240;

export async function POST(req: Request) {
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }
  const artist = String(body.artist ?? "").trim().slice(0, 80);
  if (!artist) return NextResponse.json({ error: "Artist name is required." }, { status: 400 });

  const catalogue = await lookupArtist(artist).catch(() => null);
  const research = await researchArtist(catalogue?.name ?? artist, catalogue);
  if (!research) {
    return NextResponse.json(
      { error: "The research agent could not complete the dossier. Check the AI key and try again." },
      { status: 503 },
    );
  }
  return NextResponse.json({
    research: research.dossier,
    provider: research.provider,
    sourcesRead: research.sourcesRead,
    queries: research.queries,
  });
}
