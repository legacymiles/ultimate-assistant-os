import "server-only";

// Sealing for Drive sign-ins, upload links and face signatures, and signing for
// playback tickets. AES-256-GCM; the purpose and the account are bound in, so a
// value sealed for one account or one use cannot be opened as another.

import { createCipheriv, createDecipheriv, createHmac, hkdfSync, randomBytes, timingSafeEqual } from "node:crypto";
import { sampleMode } from "./repo";

export type Purpose = "drive-token" | "upload-link" | "face-signature" | "oauth-state" | "play-ticket";

/** Faces keep the key the rest of the hub already uses for them. */
const envFor = (p: Purpose) => (p === "face-signature" ? "IDENTITY_ENC_KEY" : "MEDIA_TOKEN_KEY");

function key(p: Purpose): Buffer {
  const raw = process.env[envFor(p)];
  const master = raw ? Buffer.from(raw, "base64") : null;
  if (master?.length === 32) return Buffer.from(hkdfSync("sha256", master, "images-videos", p, 32));
  // The preview holds only invented data, so a fixed key there protects nothing real.
  if (sampleMode()) return Buffer.from(hkdfSync("sha256", "sample", "images-videos", p, 32));
  throw new Error(`${envFor(p)} is not set (32 bytes, base64).`);
}
export function canSeal(p: Purpose): boolean {
  try { key(p); return true; } catch { return false; }
}
export function seal(p: Purpose, account: string, plain: string): string {
  const iv = randomBytes(12), c = createCipheriv("aes-256-gcm", key(p), iv);
  c.setAAD(Buffer.from(`${p}:${account}`));
  const body = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return ["v1", iv.toString("base64url"), c.getAuthTag().toString("base64url"), body.toString("base64url")].join(".");
}
export function open(p: Purpose, account: string, sealed: string): string {
  const [v, iv, tag, body] = sealed.split(".");
  if (v !== "v1" || !iv || !tag || !body) throw new Error("Sealed value is malformed.");
  const d = createDecipheriv("aes-256-gcm", key(p), Buffer.from(iv, "base64url"));
  d.setAAD(Buffer.from(`${p}:${account}`));
  d.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([d.update(Buffer.from(body, "base64url")), d.final()]).toString("utf8");
}

/** A short-lived signed note, readable but not forgeable. Never put a secret in it. */
export function sign(p: "oauth-state" | "play-ticket", data: Record<string, unknown>, seconds: number): string {
  const body = Buffer.from(JSON.stringify({ ...data, exp: Date.now() + seconds * 1000 })).toString("base64url");
  return `${body}.${createHmac("sha256", key(p)).update(body).digest("base64url")}`;
}
export function readSigned(p: "oauth-state" | "play-ticket", token: string): Record<string, unknown> | null {
  const [body, mac] = token.split(".");
  if (!body || !mac) return null;
  const want = createHmac("sha256", key(p)).update(body).digest(), got = Buffer.from(mac, "base64url");
  if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
  try {
    const v = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
    return typeof v.exp === "number" && v.exp > Date.now() ? v : null;
  } catch {
    return null; // a well-signed body is always JSON; anything else is not ours
  }
}
