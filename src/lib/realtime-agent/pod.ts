import "server-only";

// ---------------------------------------------------------------------------
// The RunPod agent's pod: Alex on a rented GPU (MuseTalk), started from the
// Realtime Agent's button and stopped the moment nobody needs him.
//
// Same shape as Music Creator's pod (src/lib/music-creator/pod.ts), proven
// there: the slow parts (code, packages, weights, Alex's face) live on a
// network volume, the pod is found by NAME, and when a stopped pod can't come
// back because its machine's GPU was rented out meanwhile, it is replaced by a
// new pod on the same volume, on whichever card is in stock. A pod that is
// replaced holds nothing — everything that matters is on the volume, and no
// call here can delete a volume.
//
// Stopping is three layers, so a forgotten tab can never leave it billing:
//   1. the page: leaving it stops the pod (sendBeacon), and so does a minute
//      with nobody talking;
//   2. the pod: tools/live-face/serve.py stops its own pod after
//      POD_IDLE_SECONDS with nothing said to it;
//   3. the hub: a once-a-minute check stops a pod whose page has gone quiet
//      (/api/realtime-agent/pod/tick).
// ---------------------------------------------------------------------------

import { createHmac, randomBytes } from "node:crypto";

export const RUNPOD_API = "https://api.runpod.io/v2";
export const POD_NAME = "realtime-agent";
export const VOLUME_NAME = "realtime-agent-alex";
// 30 GB fitted the packages, MuseTalk's weights and his face with little to
// spare. The drive being made now is also where Haru's weights go (about 12 GB
// for Haru-4B), and a drive cannot be resized or moved - getting it wrong means
// another 30-minute rebuild - so the new one is made with room. About $4 a month.
export const VOLUME_GB = 60;
export const FACE_PORT = 8010;
export const STATUS_PORT = 8011;
/** The pod's own video relay (coturn), over TCP: RunPod maps it to a public address. */
export const TURN_PORT = 3478;
/** Seconds with nobody talking before the pod stops itself (the owner's rule: a minute). */
export const POD_IDLE_SECONDS = 60;
/** The image the pod runs: RunPod's PyTorch build; boot.sh adds the rest onto the volume. */
export const POD_IMAGE = "runpod/pytorch:1.0.2-cu1281-torch280-ubuntu2404";

/**
 * Best first. MuseTalk runs real time on any of these; the order is speed per
 * dollar. Secure-cloud stock is thin and moves minute to minute (measured Dec 4
 * 2026: one or two of these free at a time), so the list is wide on purpose and
 * stops below about $1.40 an hour.
 */
export const GPU_CHOICES = [
  "NVIDIA GeForce RTX 4090",
  "NVIDIA RTX 6000 Ada Generation",
  "NVIDIA GeForce RTX 5090",
  "NVIDIA L40S",
  "NVIDIA L40",
  "NVIDIA RTX PRO 4500 Blackwell",
  "NVIDIA RTX A6000",
  "NVIDIA A40",
  "NVIDIA RTX PRO 4000 Blackwell",
] as const;

/**
 * Where the volume may live. A drive is pinned to its data centre for good, and
 * the pod has to run where its drive is - so this list decides the latency of
 * every conversation, not just the first one. It used to lead with EU-RO-1
 * because that always had a card free, on my own guess that ~120 ms from Ohio
 * was "fine for talking". It is not: this is live video relayed through the pod,
 * so it is paid twice per frame, and it is what the owner heard as the thing
 * being unusable. North America first; Europe only when nothing here is free.
 */
// North America first, and that order matters more than the price: this is live
// video, and every frame goes from the owner's screen to the pod and back
// through the relay running on it. A pod in Romania cost about a quarter of a
// second of round trip from Ohio, which is what "super laggy, the lips don't
// match" actually was (Dec 6 2026). Europe stays on the list, as somewhere to
// land when no American card is free, but it is the fallback, never the pick.
export const DATA_CENTERS = [
  "US-IL-1",
  "US-KS-2",
  "US-TX-3",
  "CA-MTL-1",
  "EU-RO-1",
  "EU-CZ-1",
  "EU-SE-1",
  "EUR-IS-2",
  "EUR-NO-1",
] as const;

export type PodStatus = "PROVISIONING" | "STARTING" | "RUNNING" | "EXITED" | "ERROR" | "TERMINATED";

export interface PodPort {
  private: number;
  public: number | null;
  type: string;
  ip: string | null;
}

export interface Pod {
  id: string;
  name: string;
  status: PodStatus;
  /** The pod's hourly compute rate in USD. */
  cost: number;
  ports: string[];
  runtime: { ports?: PodPort[] } | null;
  gpu?: { id?: string };
  /** Where it runs. A pod cannot move, so this decides the latency of every call. */
  dataCenter?: string;
}

interface Volume {
  id: string;
  name: string;
  dataCenter: string;
  size: number;
}

export interface CatalogGpu {
  id: string;
  secure?: boolean;
  price?: { secure?: number };
  dataCenters?: { id: string; availability: string }[];
}

type Fetch = (url: string, init?: RequestInit) => Promise<Response>;

export class PodError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

/** Compute is only billed in these states. */
export function isBilling(status: PodStatus): boolean {
  return status === "RUNNING" || status === "STARTING" || status === "PROVISIONING";
}

/** Still coming up — poll again rather than reporting a failure. */
export function isPending(status: PodStatus): boolean {
  return status === "STARTING" || status === "PROVISIONING";
}

/** The pod's HTTPS address for a port, through RunPod's proxy. */
export function proxyUrl(podId: string, port: number): string {
  return `https://${podId}-${port}.proxy.runpod.net`;
}

/** Where the page talks to him: the proxy, once RunPod reports the pod running. */
export function podEndpoint(pod: Pod, port: number = FACE_PORT): string | null {
  return pod.status === "RUNNING" ? proxyUrl(pod.id, port) : null;
}

function apiKey(): string | null {
  const key = process.env.RUNPOD_API_KEY?.trim();
  return key ? key : null;
}

/** True when this hub can talk to RunPod at all. The pod and volume are made on first start. */
export function isConfigured(): boolean {
  return apiKey() !== null;
}

/** What is missing, in words the owner can act on (R4). */
export function missingSetup(): string | null {
  return apiKey() ? null : "Set RUNPOD_API_KEY (Jarvis › Profile › Connections, or .env.local).";
}

async function call<T = unknown>(path: string, init: { method?: string; body?: unknown }, fetchFn: Fetch): Promise<T> {
  const key = apiKey();
  if (!key) throw new PodError(503, "RUNPOD_API_KEY is not set.");
  let res: Response;
  try {
    res = await fetchFn(`${RUNPOD_API}${path}`, {
      method: init.method ?? "GET",
      headers: {
        Authorization: `Bearer ${key}`,
        // RunPod's edge rejects the default client UA (Cloudflare 1010).
        "User-Agent": "realtime-agent/1.0",
        Accept: "application/json",
        ...(init.body ? { "Content-Type": "application/json" } : {}),
      },
      body: init.body ? JSON.stringify(init.body) : undefined,
      cache: "no-store",
    });
  } catch {
    throw new PodError(502, "Could not reach RunPod. Check the connection and try again.");
  }
  const text = await res.text().catch(() => "");
  let data: Record<string, unknown> = {};
  try {
    data = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  } catch {
    data = {};
  }
  const said = String(data.detail ?? data.title ?? data.error ?? "").slice(0, 200);
  if (res.status === 401 || res.status === 403) throw new PodError(502, "RunPod rejected the API key.");
  if (res.status === 402 || /balance|insufficient|credit/i.test(said)) {
    throw new PodError(402, "Your RunPod balance is too low to start a GPU. Add credit at runpod.io, then try again.");
  }
  if (!res.ok) {
    throw new PodError(res.status === 404 ? 404 : 502, said ? `RunPod said: ${said}` : `RunPod answered ${res.status}.`);
  }
  return data as T;
}

export function toPod(raw: unknown): Pod | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.id !== "string" || typeof r.status !== "string") return null;
  return {
    id: r.id,
    name: typeof r.name === "string" ? r.name : r.id,
    status: r.status as PodStatus,
    cost: typeof r.cost === "number" ? r.cost : 0,
    ports: Array.isArray(r.ports) ? r.ports.filter((p): p is string => typeof p === "string") : [],
    runtime: (r.runtime as Pod["runtime"]) ?? null,
    gpu: (r.gpu as Pod["gpu"]) ?? undefined,
    dataCenter: typeof r.dataCenterId === "string" ? r.dataCenterId : undefined,
  };
}

/** The agent's pod, found by name. Null when there is none (the first start makes it). */
export async function getPod(fetchFn: Fetch = fetch): Promise<Pod | null> {
  const out = await call<{ pods?: unknown[] }>("/pods", {}, fetchFn);
  const pods = (out.pods ?? []).map(toPod).filter((p): p is Pod => !!p && p.status !== "TERMINATED");
  return pods.find((p) => p.name === POD_NAME) ?? null;
}

/**
 * The same, with its live ports: RunPod's list leaves them out, and the pod's
 * relay address is one of them, so a running pod is read again by id.
 */
export async function getPodLive(fetchFn: Fetch = fetch): Promise<Pod | null> {
  const pod = await getPod(fetchFn);
  if (!pod || pod.status !== "RUNNING") return pod;
  return toPod(await call<unknown>(`/pods/${encodeURIComponent(pod.id)}`, {}, fetchFn).catch(() => null)) ?? pod;
}

/**
 * The card to ask for: the best-stocked choice in that data centre, earlier in
 * GPU_CHOICES winning a tie. Null when none of them is free there. Pure.
 */
export function pickGpu(catalog: CatalogGpu[], dataCenter: string): { id: string; price: number } | null {
  const rank: Record<string, number> = { HIGH: 3, MEDIUM: 2, LOW: 1 };
  const options = GPU_CHOICES.map((id, order) => {
    const g = catalog.find((x) => x.id === id);
    const stock = rank[g?.dataCenters?.find((d) => d.id === dataCenter)?.availability ?? ""] ?? 0;
    return { id, order, stock, price: g?.price?.secure ?? 0, secure: g?.secure !== false };
  }).filter((o) => o.stock > 0 && o.secure);
  options.sort((a, b) => b.stock - a.stock || a.order - b.order);
  return options[0] ? { id: options[0].id, price: options[0].price } : null;
}

/** The data centre for a new volume: the first one where a chosen card is in stock. Pure. */
export function pickDataCenter(catalog: CatalogGpu[]): string | null {
  return DATA_CENTERS.find((dc) => pickGpu(catalog, dc)) ?? null;
}

async function catalog(fetchFn: Fetch): Promise<CatalogGpu[]> {
  const out = await call<{ gpus?: CatalogGpu[] } | CatalogGpu[]>("/catalog/gpus?include=AVAILABILITY&product=POD", {}, fetchFn);
  return Array.isArray(out) ? out : (out.gpus ?? []);
}

/** The data centres close enough to Ohio for a relayed video call to feel live. */
export const NEAR_DATA_CENTERS: readonly string[] = ["US-IL-1", "US-KS-2", "US-TX-3", "CA-MTL-1"];

export function isNear(v: { dataCenter?: string }): boolean {
  return !!v.dataCenter && NEAR_DATA_CENTERS.includes(v.dataCenter);
}

/** Every drive of his, however it was named, newest naming first. */
export function hisVolumes(list: Volume[]): Volume[] {
  return list.filter((v) => v.name === VOLUME_NAME || v.name.startsWith(`${VOLUME_NAME}-`));
}

/**
 * Which drive to use, or null to make one.
 *
 * A near drive always wins, even over the one that is already set up: a drive
 * cannot move data centre, so keeping a far one means keeping the latency for
 * good. Dec 7 2026: his only drive was in Romania, which is why putting North
 * America at the top of DATA_CENTERS changed nothing on the owner's try - the
 * pod went on being made where the drive was.
 */
export function pickVolume(list: Volume[]): Volume | null {
  const mine = hisVolumes(list);
  return mine.find(isNear) ?? null;
}

/** The saved drive, made once (about $0.07 a GB a month). Never deleted from here. */
async function ensureVolume(gpus: CatalogGpu[], fetchFn: Fetch): Promise<Volume> {
  const out = await call<{ networkVolumes?: Volume[] } | Volume[]>("/network-volumes", {}, fetchFn);
  const list = Array.isArray(out) ? out : (out.networkVolumes ?? []);
  const near = pickVolume(list);
  if (near) return near;

  const dataCenter = pickDataCenter(gpus);
  if (!dataCenter) throw new PodError(503, "No suitable GPU is free on RunPod right now. Try again in a few minutes.");

  // Nothing near. If a far drive is all there is and nowhere near has a card
  // free either, use the far one rather than refusing to talk at all.
  if (!NEAR_DATA_CENTERS.includes(dataCenter)) {
    const far = hisVolumes(list)[0];
    if (far) return far;
  }
  // Named after where it lives, so his old far drive is left alone rather than
  // clashing, and so it is obvious in the RunPod console which is which.
  const name = NEAR_DATA_CENTERS.includes(dataCenter) ? `${VOLUME_NAME}-${dataCenter.toLowerCase()}` : VOLUME_NAME;
  const existing = list.find((v) => v.name === name);
  if (existing) return existing;
  return call<Volume>("/network-volumes", { method: "POST", body: { name, size: VOLUME_GB, dataCenter } }, fetchFn);
}

export interface WakeOptions {
  /** Where the pod fetches its boot script: the hub's /api/realtime-agent/pod/boot?k=… */
  bootUrl: string;
  /** A link to Alex's talking clip, used once to build his face. */
  sourceUrl: string;
  /** A relay set up elsewhere (TURN_URLS/TURN_SECRET), used instead of the pod's own. */
  turn: TurnCredentials | null;
  /** The secret of the pod's own relay for this start, when there is no other. */
  turnSecret?: string;
  /** A link to the clip Haru speaks in. Absent means the old chain, unchanged. */
  voiceUrl?: string | null;
}

/** What a pod is told about this start. Pure. */
export function podEnv(o: WakeOptions): Record<string, string> {
  return {
    BOOT_URL: o.bootUrl,
    SRC_URL: o.sourceUrl,
    POD_IDLE_SECONDS: String(POD_IDLE_SECONDS),
    ...(o.voiceUrl ? { HARU_VOICE_URL: o.voiceUrl } : {}),
    ...(o.turn
      ? { TURN_URLS: o.turn.urls.join(","), TURN_USER: o.turn.username, TURN_PASS: o.turn.credential }
      : o.turnSecret
        ? { TURN_SECRET: o.turnSecret }
        : {}),
  };
}

/** Everything a new pod is created with. Pure, so the shape is tested. */
export function podRequest(gpuId: string, volume: { id: string; dataCenter: string }, o: WakeOptions) {
  return {
    name: POD_NAME,
    image: POD_IMAGE,
    gpu: { id: gpuId, count: 1 },
    cloud: "SECURE",
    disk: 40,
    ports: [`${FACE_PORT}/http`, `${STATUS_PORT}/http`, `${TURN_PORT}/tcp`],
    dataCenterIds: [volume.dataCenter],
    mounts: { network: [{ volumeId: volume.id, path: "/workspace" }] },
    env: podEnv(o),
    cmd: ["bash", "-c", 'curl -fsSL "$BOOT_URL" -o /tmp/rta-boot.sh && exec bash /tmp/rta-boot.sh'],
  };
}

/**
 * Wake him: resume the pod, or make one. A stopped pod whose machine has no free
 * GPU is replaced by a new pod on the same volume. Billing starts here.
 */
export async function startPod(o: WakeOptions, fetchFn: Fetch = fetch): Promise<{ pod: Pod; created: boolean }> {
  const existing = await getPod(fetchFn);
  if (existing && isBilling(existing.status)) return { pod: existing, created: false };

  const gpus = await catalog(fetchFn);
  const volume = await ensureVolume(gpus, fetchFn);

  // A pod runs where its drive is and neither can move, so a pod left over in
  // the wrong data centre would quietly keep the old latency for good - which
  // is exactly what happened when North America went to the top of the list and
  // the owner's try was still served out of Romania (Dec 7 2026).
  if (existing && existing.dataCenter && existing.dataCenter !== volume.dataCenter) {
    await call(`/pods/${encodeURIComponent(existing.id)}`, { method: "DELETE" }, fetchFn).catch(() => undefined);
  } else if (existing) {
    try {
      // A fresh boot link and relay login for this start, then start it.
      await call(`/pods/${encodeURIComponent(existing.id)}`, { method: "PATCH", body: { env: podEnv(o) } }, fetchFn);
      await call(`/pods/${encodeURIComponent(existing.id)}/action`, { method: "POST", body: { action: "start" } }, fetchFn);
      return { pod: { ...existing, status: "STARTING" }, created: false };
    } catch (e) {
      if (e instanceof PodError && e.status === 402) throw e;
      // Usually: its machine's GPU is rented out. The pod holds nothing of its
      // own (everything is on the volume), so let it go and make another.
      await call(`/pods/${encodeURIComponent(existing.id)}`, { method: "DELETE" }, fetchFn).catch(() => undefined);
    }
  }
  const gpu = pickGpu(gpus, volume.dataCenter);
  if (!gpu) throw new PodError(503, `No suitable GPU is free in ${volume.dataCenter} right now. Try again in a few minutes.`);
  const pod = toPod(await call<unknown>("/pods", { method: "POST", body: podRequest(gpu.id, volume, o) }, fetchFn));
  if (!pod) throw new PodError(502, "RunPod did not describe the new pod.");
  return { pod, created: true };
}

/** Free the GPU and keep everything on the volume. Billing for compute stops here. */
export async function stopPod(fetchFn: Fetch = fetch): Promise<Pod | null> {
  const pod = await getPod(fetchFn);
  if (!pod || !isBilling(pod.status)) return pod;
  await call(`/pods/${encodeURIComponent(pod.id)}/action`, { method: "POST", body: { action: "stop" } }, fetchFn);
  return { ...pod, status: "EXITED" };
}

// ---------------------------------------------------------------------------
// The video relay. RunPod pods take no UDP, so WebRTC from a pod needs a TURN
// server reached over TCP. The pod runs its own (coturn, boot.sh) on TURN_PORT,
// which RunPod maps to a public address; a relay elsewhere (TURN_URLS +
// TURN_SECRET, e.g. tools/runpod-agent/turn on a VPS) is used instead when set.
// The browser relays everything through it; the relay hands the packets to
// the face on the pod's own network, so the pod needs no public UDP. Logins
// are the standard short-lived TURN REST kind: name = expiry time, password =
// HMAC of it with the secret the relay shares, so no password is ever stored.
// ---------------------------------------------------------------------------

export interface TurnCredentials {
  urls: string[];
  username: string;
  credential: string;
}

/** Pure, so the format the relay checks is tested. */
export function turnCredentials(urls: string[], secret: string, now: number, ttlSeconds = 6 * 3600): TurnCredentials | null {
  if (!urls.length || !secret) return null;
  const username = `${Math.floor(now / 1000) + ttlSeconds}:rta`;
  const credential = createHmac("sha1", secret).update(username).digest("base64");
  return { urls, username, credential };
}

/** The relay from the environment, or null when there is none yet. */
export function relayFromEnv(now = Date.now()): TurnCredentials | null {
  const urls = (process.env.TURN_URLS ?? "")
    .split(",")
    .map((u) => u.trim())
    .filter(Boolean);
  return turnCredentials(urls, process.env.TURN_SECRET?.trim() ?? "", now);
}

/** A boot key for one start: the pod proves it is the pod this hub just made. */
export function newBootKey(): string {
  return randomBytes(24).toString("base64url");
}

/**
 * The pod's own relay, once RunPod has given its TCP port a public address.
 * Null before then (the pod is still coming up). Pure.
 */
export function podRelay(pod: Pod, secret: string, now: number): TurnCredentials | null {
  if (pod.status !== "RUNNING" || !secret) return null;
  const port = pod.runtime?.ports?.find((p) => p.private === TURN_PORT && p.public && p.ip);
  return port ? turnCredentials([`turn:${port.ip}:${port.public}?transport=tcp`], secret, now) : null;
}
