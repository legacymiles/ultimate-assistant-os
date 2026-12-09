import "server-only";

// ---------------------------------------------------------------------------
// A Vertex AI access token, from a service-account key.
//
// This is the part Google's own sample does with Application Default
// Credentials and a Go server. There is no Go server here, and ADC means a
// file on a machine — which is exactly what a hub deployed to Cloudflare does not
// have. So the key is pasted into the page like the Anam one, kept
// server-side, and signed here into a one-hour access token.
//
// No SDK: `google-auth-library` would be a dependency for ninety lines of
// JWT. The flow is the published one — sign a claim set with the service
// account's RS256 key, POST it to Google's token endpoint, get a bearer back.
//
// The private key never leaves this file, and the access token it mints is the
// only thing the browser ever sees. A token lives an hour; a session is capped
// at ten minutes by Google, so a token outlives any session it opens.
// ---------------------------------------------------------------------------

import { createSign } from "node:crypto";

const TOKEN_URL = "https://oauth2.googleapis.com/token";
const SCOPE = "https://www.googleapis.com/auth/cloud-platform";
const GRANT = "urn:ietf:params:oauth:grant-type:jwt-bearer";

export interface ServiceAccount {
  client_email: string;
  private_key: string;
  project_id?: string;
}

/** base64url, which is what JWT means by base64 and Buffer does not do by default. */
function b64u(input: string | Buffer): string {
  return Buffer.from(input).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/**
 * Read a pasted service-account key. People paste the whole JSON file, which
 * is right — it is what Google hands them. The one trap worth handling is a
 * `private_key` whose newlines arrived as the two characters \\n, which happens
 * every time the JSON has been through an environment variable.
 */
export function readServiceAccount(raw: string): ServiceAccount | null {
  let obj: unknown;
  try {
    obj = JSON.parse(raw);
  } catch {
    return null;
  }
  const o = obj as { client_email?: unknown; private_key?: unknown; project_id?: unknown; type?: unknown };
  if (typeof o?.client_email !== "string" || typeof o?.private_key !== "string") return null;
  const key = o.private_key.includes("\\n") ? o.private_key.replace(/\\n/g, "\n") : o.private_key;
  if (!key.includes("BEGIN") || !key.includes("PRIVATE KEY")) return null;
  return {
    client_email: o.client_email,
    private_key: key,
    project_id: typeof o.project_id === "string" ? o.project_id : undefined,
  };
}

/** Why this paste is not a service-account key, in words that say what to get. */
export function checkServiceAccount(raw: string): string | null {
  const text = (raw ?? "").trim();
  if (!text) return "Paste the service-account JSON first.";
  if (!text.startsWith("{")) {
    return "That isn't the JSON file. In Google Cloud: IAM & Admin → Service Accounts → Keys → Add key → JSON, then paste the whole file here.";
  }
  if (!readServiceAccount(text)) {
    return "That JSON hasn't got a client_email and a private_key in it — it may be the wrong file. Download a new JSON key for the service account.";
  }
  return null;
}

// A token is good for an hour. Re-minting one per press would be a signature
// and a round trip for nothing, so it is kept until it is nearly out.
let cached: { token: string; until: number; who: string } | null = null;

export async function accessToken(sa: ServiceAccount): Promise<string | null> {
  const now = Math.floor(Date.now() / 1000);
  // Sixty seconds of slack: a token that expires mid-handshake is a session
  // that fails for a reason nobody can see.
  if (cached && cached.who === sa.client_email && cached.until - 60 > now) return cached.token;

  const header = b64u(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claims = b64u(
    JSON.stringify({
      iss: sa.client_email,
      scope: SCOPE,
      aud: TOKEN_URL,
      iat: now,
      exp: now + 3600,
    }),
  );
  let signature: string;
  try {
    const signer = createSign("RSA-SHA256");
    signer.update(`${header}.${claims}`);
    signature = b64u(signer.sign(sa.private_key));
  } catch {
    // A malformed private key lands here rather than at Google.
    return null;
  }

  try {
    const res = await fetch(TOKEN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: GRANT, assertion: `${header}.${claims}.${signature}` }),
      signal: AbortSignal.timeout(15_000),
      cache: "no-store",
    });
    if (!res.ok) return null;
    const body = (await res.json()) as { access_token?: unknown; expires_in?: unknown };
    if (typeof body.access_token !== "string" || !body.access_token) return null;
    const ttl = typeof body.expires_in === "number" ? body.expires_in : 3600;
    cached = { token: body.access_token, until: now + ttl, who: sa.client_email };
    return body.access_token;
  } catch {
    return null;
  }
}

/** Forget the cached token — used when the key is replaced or removed. */
export function forgetToken(): void {
  cached = null;
}
