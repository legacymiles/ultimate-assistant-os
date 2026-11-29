// What LiveTalking is actually serving right now.
//
// This app is a window onto agents that already exist — it does not get to
// decide which face is running. LiveTalking answers `/api/admin/config` with
// the avatar and backend it was started on, so the card can show the real one
// (`alex_live`, `alex_portrait`, …) instead of assuming a default and quietly
// showing the project's demo avatar.

export interface LiveConfig {
  /** The avatar LiveTalking was started with, e.g. "alex_live". */
  avatarId: string;
  /** wav2lip | musetalk | ultralight | ernerf */
  model: string;
  fps: number;
  /** True when this is LiveTalking's bundled sample, not one of the owner's. */
  sample: boolean;
}

/** LiveTalking's own demo avatar. Never the owner's. */
export const SAMPLE_AVATAR = "wav2lip256_avatar1";

type Fetch = (url: string, init?: RequestInit) => Promise<{ ok: boolean; json: () => Promise<unknown> }>;

/** Reads the running config. Answers null rather than throwing. */
export async function readLiveConfig(base: string, fetchFn?: Fetch): Promise<LiveConfig | null> {
  const f = fetchFn ?? ((url: string, init?: RequestInit) => fetch(url, init));
  try {
    const res = await f(`${base}/api/admin/config`);
    if (!res.ok) return null;
    return parseLiveConfig(await res.json());
  } catch {
    return null;
  }
}

/** Pure, so the shape is tested without a server. */
export function parseLiveConfig(body: unknown): LiveConfig | null {
  if (!body || typeof body !== "object") return null;
  const data = (body as { data?: unknown }).data;
  const cfg = data && typeof data === "object" ? (data as { config?: unknown }).config : null;
  if (!cfg || typeof cfg !== "object") return null;
  const c = cfg as Record<string, unknown>;
  const avatarId = typeof c.avatar_id === "string" ? c.avatar_id : "";
  const model = typeof c.model === "string" ? c.model : "";
  if (!avatarId && !model) return null;
  return {
    avatarId,
    model,
    fps: typeof c.fps === "number" ? c.fps : 25,
    sample: avatarId === SAMPLE_AVATAR,
  };
}

/** "alex_live · wav2lip" — what the card shows under the name. */
export function describeLive(cfg: LiveConfig | null): string | null {
  if (!cfg) return null;
  const parts = [cfg.avatarId, cfg.model].filter(Boolean);
  if (!parts.length) return null;
  return parts.join(" · ");
}
