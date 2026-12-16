// ---------------------------------------------------------------------------
// Where a picture is fetched from.
//
// A preview carries a bucket KEY, not a URL, and a URL is built by naming what
// the picture belongs to: a style, a draft, or a generation. The file route
// then checks that container — is the style published, is the draft mine, is
// the generation mine — and that the key is really one of its pictures.
//
// That is the whole privacy model for image bytes, and it is why it holds: an
// address alone grants nothing, because the route never serves a key it cannot
// tie to something the asker may see.
// ---------------------------------------------------------------------------

export type Container = { style: string } | { draft: string } | { generation: string };

const BASE = "/api/image-studio/styleprint/file";

export function imageUrl(key: string, from: Container, thumb = false): string {
  // The starter set ships as files in /public and needs no permission check.
  if (key.startsWith("/")) return key;
  const q = new URLSearchParams({ k: key });
  if ("style" in from) q.set("sp", from.style);
  else if ("draft" in from) q.set("dr", from.draft);
  else q.set("gn", from.generation);
  if (thumb) q.set("size", "thumb");
  return `${BASE}?${q.toString()}`;
}

/** A reference picture someone uploaded. Only ever served to its uploader. */
export function refUrl(id: string, thumb = false): string {
  return `${BASE}?k=${encodeURIComponent(`ref/${id}.webp`)}${thumb ? "&size=thumb" : ""}`;
}
