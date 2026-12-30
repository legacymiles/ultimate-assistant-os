// ---------------------------------------------------------------------------
// Site media — the queue that fills a LIVE site with its pictures and video.
//
// The owner, 2026-12-30: "i understand if they are not shown in mockups or when
// it is first live but the next step is to have a que for auto adding the images
// and videos to the website after it is live."
//
// A site is planned once (its brief names every slot and what each one shows).
// The owner's PC claims one slot at a time, draws it for free and hands the file
// back; the page asks for its finished slots and swaps them in. No redeploy.
//
// Pure: a document in, a document out. Storage is server/store.ts.
// ---------------------------------------------------------------------------

export type SlotKind = "image" | "video";
export type SlotStatus = "queued" | "drawing" | "ready" | "failed";

export interface Slot {
  id: string;
  kind: SlotKind;
  /** What it shows, complete enough to draw. */
  prompt: string;
  width: number;
  height: number;
  status: SlotStatus;
  tries: number;
  /** When the PC took it: a claim nobody finished is handed out again. */
  claimedAt?: number;
  key?: string;
  /** Changes with every new file, so a browser never keeps the old picture. */
  version?: number;
  engine?: string;
  error?: string;
  updatedAt: number;
}

export interface Site {
  slug: string;
  slots: Slot[];
}
export interface MediaDoc {
  sites: Site[];
}

export const MAX_TRIES = 3;
export const MAX_SLOTS = 60;
/** H3 takes minutes; past this the PC went to sleep holding the job. */
export const STALE_MS = 45 * 60_000;

export class MediaError extends Error {}

export const cleanSlug = (s: unknown) =>
  String(s ?? "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);

const side = (v: unknown, d: number) => {
  const n = Math.round(Number(v) / 16) * 16;
  return Number.isFinite(n) && n > 0 ? Math.min(1536, Math.max(256, n)) : d;
};

export function normalizeDoc(raw: unknown): MediaDoc {
  const sites = (raw as MediaDoc | null)?.sites;
  return { sites: Array.isArray(sites) ? sites.filter((s) => s && s.slug && Array.isArray(s.slots)) : [] };
}

/** One planned entry can stand for several pictures: { slot: "feed", count: 8 } → feed-1 … feed-8. */
export function slotsFrom(media: unknown, now: number): Slot[] {
  if (!Array.isArray(media)) throw new MediaError("media must be a list of { slot, type, shows }.");
  const out: Slot[] = [];
  for (const raw of media as Record<string, unknown>[]) {
    const kind = raw?.type;
    if (kind !== "image" && kind !== "video") continue; // 3D, Rive and Spline ship with the code
    const base = cleanSlug(raw.slot);
    const each = Array.isArray(raw.shows) ? raw.shows.map(String) : null;
    const shows = String(raw.shows ?? "").trim();
    if (!base || shows.startsWith("?") || shows.split(/\s+/).length < 5) {
      throw new MediaError(`Say what "${String(raw?.slot ?? "?")}" shows, well enough to draw it.`);
    }
    const n = each ? each.length : Math.max(1, Math.min(24, Math.round(Number(raw.count) || 1)));
    for (let i = 0; i < n; i++) {
      out.push({
        id: n > 1 ? `${base}-${i + 1}` : base,
        kind,
        prompt: (each ? each[i] : n > 1 ? `${shows}. Picture ${i + 1} of ${n}: a different subject and framing from the others, same light and lens.` : shows).slice(0, 1800),
        width: side(raw.width, kind === "video" ? 832 : 1024),
        height: side(raw.height, kind === "video" ? 480 : 768),
        status: "queued",
        tries: 0,
        updatedAt: now,
      });
    }
  }
  if (new Set(out.map((s) => s.id)).size !== out.length) throw new MediaError("Two slots have the same name.");
  if (out.length > MAX_SLOTS) throw new MediaError(`${out.length} slots is more than ${MAX_SLOTS}; plan fewer.`);
  return out;
}

/** Plan a site, or plan it again: an unchanged slot keeps its finished art, a reworded one is drawn again. */
export function planSite(doc: MediaDoc, slugRaw: unknown, media: unknown, now: number): MediaDoc {
  const slug = cleanSlug(slugRaw);
  if (!slug) throw new MediaError("Which site? Give it a slug.");
  const old = doc.sites.find((s) => s.slug === slug);
  const slots = slotsFrom(media, now).map((s) => {
    const was = old?.slots.find((o) => o.id === s.id);
    if (!was) return s;
    if (was.prompt === s.prompt && was.kind === s.kind) return was;
    // Reworded: the old picture stays on the page until the new one is ready.
    return { ...s, key: was.kind === s.kind ? was.key : undefined, version: was.version };
  });
  return { sites: [...doc.sites.filter((s) => s.slug !== slug), { slug, slots }] };
}

const waiting = (s: Slot, now: number) =>
  s.tries < MAX_TRIES && (s.status === "queued" || (s.status === "drawing" && now - (s.claimedAt ?? 0) > STALE_MS));

/** The next slot to draw. Pictures before video: a page of stills in minutes beats one clip. */
export function claimNext(doc: MediaDoc, can: SlotKind[], now: number): { doc: MediaDoc; job: (Slot & { site: string }) | null } {
  const open = doc.sites.flatMap((site) => site.slots.filter((s) => can.includes(s.kind) && waiting(s, now)).map((s) => ({ ...s, site: site.slug })));
  open.sort((a, b) => Number(a.kind === "video") - Number(b.kind === "video") || Number(Boolean(a.key)) - Number(Boolean(b.key)) || a.updatedAt - b.updatedAt);
  const job = open[0];
  if (!job) return { doc, job: null };
  const patch = { status: "drawing" as const, tries: job.tries + 1, claimedAt: now, updatedAt: now };
  return { doc: change(doc, job.site, job.id, patch), job: { ...job, ...patch } };
}

function change(doc: MediaDoc, site: string, id: string, patch: Partial<Slot>): MediaDoc {
  let hit = false;
  const sites = doc.sites.map((s) =>
    s.slug !== site ? s : { ...s, slots: s.slots.map((x) => (x.id === id ? ((hit = true), { ...x, ...patch }) : x)) },
  );
  if (!hit) throw new MediaError("That slot is no longer planned.");
  return { sites };
}

export function finish(doc: MediaDoc, site: string, id: string, key: string, engine: string, now: number): MediaDoc {
  return change(doc, site, id, { status: "ready", key, version: now, engine: engine.slice(0, 60), error: undefined, claimedAt: undefined, updatedAt: now });
}

/** A failure goes back in line until its tries are spent; then it says why and waits for a redraw. */
export function fail(doc: MediaDoc, site: string, id: string, error: string, now: number): MediaDoc {
  const s = findSlot(doc, site, id);
  return change(doc, site, id, { status: (s?.tries ?? MAX_TRIES) >= MAX_TRIES ? "failed" : "queued", error: error.slice(0, 300), claimedAt: undefined, updatedAt: now });
}

/** The card was busy with something else: back in line, and it does not count as a try. */
export function release(doc: MediaDoc, site: string, id: string, now: number): MediaDoc {
  const s = findSlot(doc, site, id);
  return change(doc, site, id, { status: "queued", tries: Math.max(0, (s?.tries ?? 1) - 1), claimedAt: undefined, updatedAt: now });
}

/** Draw it again: the old picture stays up until the new one lands. */
export function redraw(doc: MediaDoc, site: string, id: string, now: number): MediaDoc {
  return change(doc, site, id, { status: "queued", tries: 0, error: undefined, updatedAt: now });
}

export function findSlot(doc: MediaDoc, site: string, id: string): Slot | undefined {
  return doc.sites.find((s) => s.slug === site)?.slots.find((s) => s.id === id);
}

export const fileKey = (site: string, id: string, ext: string) => `${cleanSlug(site)}/${cleanSlug(id)}.${ext}`;

/** What a public page may know: which slots are finished, and whether more are coming. Never a prompt or an error. */
export function publicView(doc: MediaDoc, slug: string): { ready: { id: string; kind: SlotKind; src: string }[]; pending: number } {
  const slots = doc.sites.find((s) => s.slug === slug)?.slots ?? [];
  return {
    ready: slots.filter((s) => s.key).map((s) => ({ id: s.id, kind: s.kind, src: `/api/site-media/file?site=${slug}&slot=${s.id}&v=${s.version ?? 0}` })),
    pending: slots.filter((s) => s.status === "queued" || s.status === "drawing").length,
  };
}
