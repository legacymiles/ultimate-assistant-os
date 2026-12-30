import "server-only";

// "Connect a Drive": Google's code flow with PKCE. The state is signed and
// names the account that asked; a cookie ties it to this browser.

import { createHash, randomBytes } from "node:crypto";
import { reportServer } from "@/lib/site-errors/store";
import type { Who } from "../access";
import { readSigned, sign } from "../seal";
import { DRIVE_SCOPE } from "./google";
import { connectDrive, driveApi, driveReady, DriveError } from "./index";

const COOKIE = "iv_oauth";
const PATH = "/api/images-videos/drive";
const BACK = { welcome: "/apps/images-videos/welcome", storage: "/apps/images-videos/storage" } as const;
type Back = keyof typeof BACK;
const backOf = (v: unknown): Back => (v === "welcome" ? "welcome" : "storage");

function redirect(to: string, cookie?: string): Response {
  const headers = new Headers({ location: to, "cache-control": "no-store" });
  if (cookie !== undefined) headers.append("set-cookie", cookie);
  return new Response(null, { status: 302, headers });
}
const setCookie = (req: Request, value: string, age: number) =>
  `${COOKIE}=${value}; Path=${PATH}; HttpOnly; SameSite=Lax; Max-Age=${age}${new URL(req.url).protocol === "https:" ? "; Secure" : ""}`;

const callbackUrl = (req: Request) => `${new URL(req.url).origin}${PATH}/callback`;

export function connect(who: Who, req: Request): Response {
  const back = backOf(new URL(req.url).searchParams.get("back"));
  if (!driveReady()) return redirect(`${BACK[back]}?drive=not_set_up`);
  const nonce = randomBytes(16).toString("base64url");
  const verifier = randomBytes(48).toString("base64url");
  const state = sign("oauth-state", { u: who.id, b: back, n: nonce }, 600);
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  return redirect(driveApi().authUrl({ redirectUri: callbackUrl(req), state, challenge }), setCookie(req, `${nonce}.${verifier}`, 600));
}

export async function callback(who: Who, req: Request): Promise<Response> {
  const q = new URL(req.url).searchParams;
  const state = readSigned("oauth-state", q.get("state") ?? "");
  const done = (code: string) => redirect(`${BACK[backOf(state?.b)]}?drive=${code}`, setCookie(req, "", 0));
  const [nonce, verifier] = (new RegExp(`(?:^|; )${COOKIE}=([^;]+)`).exec(req.headers.get("cookie") ?? "")?.[1] ?? "").split(".");
  if (!state || state.u !== who.id || !verifier || state.n !== nonce) return done("expired");
  const code = q.get("code");
  if (q.get("error") || !code) return done("cancelled");
  try {
    const signIn = await driveApi().exchangeCode({ code, verifier, redirectUri: callbackUrl(req) });
    if (!signIn.scopes.includes(DRIVE_SCOPE)) {
      // The box was unticked: keep nothing and hand the sign-in back.
      await driveApi().revoke(signIn.refreshToken ?? signIn.accessToken);
      return done("no_permission");
    }
    if (!signIn.refreshToken) return done("no_refresh");
    await connectDrive(who.id, signIn);
    return done("ok");
  } catch (e) {
    await reportServer(e, "images-videos/drive/callback", `${PATH}/callback`).catch(() => { /* the failure itself was just reported; only the reporter is down */ });
    return done(e instanceof DriveError ? "google_error" : "failed");
  }
}
