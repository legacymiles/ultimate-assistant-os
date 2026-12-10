// ---------------------------------------------------------------------------
// Music Creator — what the public catalogue knows about an artist.
//
// Two free, keyless sources, used for different things:
//
//   Deezer   the artist portrait, audience size, album count and top tracks,
//            plus a 30-second preview that can become a reference clip.
//   iTunes   the genre labels. Deezer has no genre field on an artist, and a
//            persona with no genre is a persona with no style line.
//
// Neither source is treated as truth about the person — only about the
// records. The persona route feeds these facts to the research model as
// grounding, and stores the image URL so the library has a face.
//
// Every call is best-effort: a catalogue outage must not stop a persona being
// built from what the model knows.
// ---------------------------------------------------------------------------

import "server-only";

import { normalizeArtist, type ArtistCatalogue } from "./persona";

interface DeezerArtist {
  id?: number;
  name?: string;
  picture_xl?: string;
  picture_big?: string;
  nb_album?: number;
  nb_fan?: number;
}

interface DeezerTrack {
  title?: string;
  preview?: string;
  album?: { title?: string };
}

interface ITunesTrack {
  artistName?: string;
  primaryGenreName?: string;
  releaseDate?: string;
  trackName?: string;
}

const UA = { "user-agent": "UltimateAssistantOS/1.0 (personal music studio)" };
const TIMEOUT = 12_000;

async function getJson<T>(url: string): Promise<T | null> {
  try {
    const res = await fetch(url, { headers: UA, cache: "no-store", signal: AbortSignal.timeout(TIMEOUT) });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

/** One name matcher for the catalogue and the library, aliases included. */
function norm(value: string): string {
  return normalizeArtist(value);
}

export interface ArtistLookup extends ArtistCatalogue {
  /** The 30s catalogue preview of the top track, for a reference clip. */
  previewUrl?: string;
  /** One preview per top track, for multi-sample voice training. */
  previews?: { title: string; url: string }[];
  deezerId?: number;
}

/**
 * Look an artist up by name.
 *
 * The first result is often a different act with a similar name ("Akon" vs a
 * tribute band), so an exact normalised match wins; otherwise the first
 * result is used but the confidence is lowered by the caller.
 */
export async function lookupArtist(name: string): Promise<ArtistLookup | null> {
  const q = name.trim();
  if (!q) return null;
  const search = await getJson<{ data?: DeezerArtist[] }>(
    `https://api.deezer.com/search/artist?q=${encodeURIComponent(q)}&limit=8`,
  );
  const results = search?.data ?? [];
  if (!results.length) return null;
  const wanted = norm(q);
  const artist =
    results.find((a) => norm(a.name ?? "") === wanted) ??
    results.find((a) => norm(a.name ?? "").startsWith(wanted)) ??
    results[0];
  if (!artist?.id) return null;

  const [top, genres] = await Promise.all([
    getJson<{ data?: DeezerTrack[] }>(`https://api.deezer.com/artist/${artist.id}/top?limit=6`),
    itunesGenres(q),
  ]);

  const tracks = (top?.data ?? [])
    .filter((t) => !!t.title)
    .slice(0, 6)
    .map((t) => ({ title: String(t.title), album: t.album?.title }));
  const previewUrl = (top?.data ?? []).find((t) => !!t.preview)?.preview;

  return {
    name: String(artist.name ?? q),
    image: artist.picture_xl ?? artist.picture_big,
    fans: artist.nb_fan,
    albums: artist.nb_album,
    genres,
    topTracks: tracks,
    source: "Deezer + iTunes",
    previewUrl,
    previews: (top?.data ?? [])
      .filter((t) => !!t.preview && !!t.title)
      .slice(0, 6)
      .map((t) => ({ title: String(t.title), url: String(t.preview) })),
    deezerId: artist.id,
  };
}

/** Genre labels from the artist's recordings, most common first. */
async function itunesGenres(name: string): Promise<string[]> {
  const data = await getJson<{ results?: ITunesTrack[] }>(
    `https://itunes.apple.com/search?term=${encodeURIComponent(name)}&entity=song&limit=12`,
  );
  const counts = new Map<string, number>();
  const wanted = norm(name);
  for (const r of data?.results ?? []) {
    // iTunes answers with related artists too; only this artist's records count.
    if (r.artistName && norm(r.artistName) !== wanted) continue;
    const genre = String(r.primaryGenreName ?? "").trim();
    if (!genre) continue;
    counts.set(genre, (counts.get(genre) ?? 0) + 1);
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([g]) => g)
    .slice(0, 4);
}

/**
 * The catalogue's best reference audio for an artist: the 30s preview of the
 * most popular recording. It is a mixed record, not an isolated voice — the
 * persona builder says so, and the existing AuK separation step is what makes
 * it usable as a clone reference.
 */
export async function referencePreview(name: string): Promise<{ url: string; title?: string } | null> {
  const found = await lookupArtist(name);
  if (!found?.previewUrl) return null;
  return { url: found.previewUrl, title: found.topTracks?.[0]?.title };
}

/**
 * Fetch catalogue audio through this server.
 *
 * The preview hosts do not send permissive CORS headers, so the browser cannot
 * read the bytes even though it can play them. Only the two catalogue CDNs are
 * allowed — this is not a general fetch proxy.
 */
const AUDIO_HOSTS = /(^|\.)(dzcdn\.net|mzstatic\.com|apple\.com)$/i;

export async function fetchCatalogueAudio(raw: string): Promise<{ body: ReadableStream; type: string } | null> {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || !AUDIO_HOSTS.test(url.hostname)) return null;
  try {
    const res = await fetch(url, { headers: UA, cache: "no-store", signal: AbortSignal.timeout(30_000) });
    if (!res.ok || !res.body) return null;
    return { body: res.body, type: res.headers.get("content-type") ?? "audio/mpeg" };
  } catch {
    return null;
  }
}
