// Product photos for a device's make and model, so it can be told apart on
// screen. Searches this PC's own SearXNG first, then DuckDuckGo. The owner
// picks which one is theirs; nothing is used without that.

const UA = { "User-Agent": "Mozilla/5.0 (jarvis-remote)" };
const PRIVATE = /^(localhost|127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|\[)/i;

const publicUrl = (s) => {
  try {
    const u = new URL(s);
    return (u.protocol === "https:" || u.protocol === "http:") && !PRIVATE.test(u.hostname) ? u.href : null;
  } catch {
    return null;
  }
};

async function get(url, headers = {}) {
  const res = await fetch(url, { headers: { ...UA, ...headers }, signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error(`search ${res.status}`);
  return res;
}

async function searx(q) {
  const base = process.env.SEARXNG_URL || "http://127.0.0.1:8080";
  const body = await (await get(`${base}/search?format=json&categories=images&q=${encodeURIComponent(q)}`)).json();
  return (body.results ?? []).map((r) => ({ thumb: r.thumbnail_src || r.img_src, title: r.title }));
}

async function duck(q) {
  const page = await (await get(`https://duckduckgo.com/?q=${encodeURIComponent(q)}&iax=images&ia=images`)).text();
  const vqd = /vqd=["']?([\d-]+)/.exec(page)?.[1];
  if (!vqd) return [];
  const body = await (await get(`https://duckduckgo.com/i.js?o=json&q=${encodeURIComponent(q)}&vqd=${vqd}&p=1`, { Referer: "https://duckduckgo.com/" })).json();
  return (body.results ?? []).map((r) => ({ thumb: r.thumbnail, title: r.title }));
}

export async function productPhotos(brand, model) {
  const q = `${brand} ${model} product photo`.trim();
  let hits = await searx(q).catch(() => []);
  if (!hits.length) hits = await duck(q).catch(() => []);
  const out = [];
  for (const h of hits.slice(0, 12)) {
    if (out.length === 4) break;
    const url = publicUrl(h.thumb?.startsWith("//") ? `https:${h.thumb}` : h.thumb);
    if (!url) continue;
    try {
      const res = await get(url);
      const type = String(res.headers.get("content-type") ?? "").split(";")[0];
      const bytes = Buffer.from(await res.arrayBuffer());
      if (!/^image\/(jpeg|png|webp)$/.test(type) || bytes.length > 180_000) continue;
      out.push({ url: `data:${type};base64,${bytes.toString("base64")}`, title: String(h.title ?? "").slice(0, 80) });
    } catch {}
  }
  return out;
}
