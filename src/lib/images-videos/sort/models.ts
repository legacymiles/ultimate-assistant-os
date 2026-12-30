// Loading the model files once: from Cache Storage if we have them, else from
// our own site, joined from parts and checked against the manifest's checksum.

export interface Entry { parts: string[]; bytes: number; sha256: string }
export interface Manifest { version: number; clip: Entry; yunet: Entry; sface: Entry }

export const MODEL_CACHE = "images-videos-models-v1";

export interface LoadDeps {
  fetch: typeof fetch;
  cache: { match(url: string): Promise<Response | undefined>; put(url: string, r: Response): Promise<void>; delete(url: string): Promise<boolean> } | null;
}

export async function sha256Hex(bytes: ArrayBuffer): Promise<string> {
  return [...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function loadModel(dir: string, entry: Entry, deps: LoadDeps): Promise<ArrayBuffer> {
  const key = `${dir}${entry.parts[0]}?sha=${entry.sha256}`;
  const hit = await deps.cache?.match(key);
  if (hit) {
    const bytes = await hit.arrayBuffer();
    if ((await sha256Hex(bytes)) === entry.sha256) return bytes;
    await deps.cache?.delete(key);
  }
  const out = new Uint8Array(entry.bytes);
  let at = 0;
  for (const part of entry.parts) {
    const res = await deps.fetch(`${dir}${part}`);
    if (!res.ok) throw new Error(`model fetch failed: ${part} ${res.status}`);
    const chunk = new Uint8Array(await res.arrayBuffer());
    if (at + chunk.length > out.length) throw new Error(`model checksum: ${part} is longer than listed`);
    out.set(chunk, at);
    at += chunk.length;
  }
  if (at !== entry.bytes || (await sha256Hex(out.buffer)) !== entry.sha256) throw new Error(`model checksum mismatch: ${entry.parts.join("+")}`);
  // No room to cache just means downloading again next time.
  await deps.cache?.put(key, new Response(out)).catch(() => {});
  return out.buffer;
}
