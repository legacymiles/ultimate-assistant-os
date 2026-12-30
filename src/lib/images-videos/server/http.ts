import "server-only";

// Every route goes through `route()`: known problems leave as plain words with a
// button, unknown ones are logged (site_errors) and still leave with a button.

import { NextResponse } from "next/server";
import { reportServer } from "@/lib/site-errors/store";
import type { ApiError } from "../types";

export class Fail extends Error {
  constructor(public status: number, public code: string, message: string, public button?: ApiError["button"]) {
    super(message);
  }
}

export const signIn = () => new Fail(401, "sign_in", "Sign in first, then we'll pick up where you left off.", { label: "Sign in", href: "/apps/images-videos/welcome" });
export const inviteOnly = () => new Fail(403, "invite_only", "This shoebox is invite only. Ask the person who sent you for a link.", { label: "Back to the start", href: "/apps/images-videos/welcome" });
export const notFound = (what: string) => new Fail(404, "not_found", `We looked everywhere and can't find ${what}.`, { label: "Back to the table", href: "/apps/images-videos" });
export const bad = (message: string) => new Fail(400, "bad_request", message, { label: "Try again", action: "retry" });

/** Another website may not press our buttons with this person's sign-in. Machines send no Origin. */
export function sameSite(req: Request): boolean {
  if (req.method === "GET" || req.method === "HEAD") return true;
  // Browsers say so themselves; older ones only send Origin.
  if (req.headers.get("sec-fetch-site") === "cross-site") return false;
  const origin = req.headers.get("origin");
  if (!origin) return true;
  try {
    const host = new URL(origin).host;
    return [new URL(req.url).host, req.headers.get("host"), req.headers.get("x-forwarded-host")].includes(host);
  } catch {
    return false; // "null" or rubbish: a sandboxed frame, never our own page
  }
}

type Ctx<P> = { params: Promise<P> };

export function route<P = Record<string, never>>(where: string, handler: (req: Request, params: P) => Promise<Response | object>) {
  return async (req: Request, ctx: Ctx<P>): Promise<Response> => {
    try {
      if (!sameSite(req)) throw new Fail(403, "cross_site", "That came from another website, so we left everything alone.", { label: "Open the shoebox", href: "/apps/images-videos" });
      const out = await handler(req, (await ctx?.params) as P);
      return out instanceof Response ? out : NextResponse.json(out, { headers: { "cache-control": "no-store" } });
    } catch (err) {
      if (err instanceof Fail) {
        // A failure of ours or of Google's is worth a trace. A person's typo is not.
        if (err.status >= 500) await reportServer(err, where, req.url.split("?")[0]).catch(() => {});
        return NextResponse.json({ error: err.message, code: err.code, button: err.button } satisfies ApiError, { status: err.status });
      }
      // The reporter failing must not replace the answer the person gets.
      await reportServer(err, where, req.url.split("?")[0]).catch(() => {});
      return NextResponse.json(
        { error: "Something slipped on our side. Nothing was lost.", code: "server", button: { label: "Try again", action: "retry" } } satisfies ApiError,
        { status: 500 },
      );
    }
  };
}

/** The JSON body as an object, or a plain-words 400. */
export async function readBody(req: Request, maxBytes = 5_000_000): Promise<Record<string, unknown>> {
  if (Number(req.headers.get("content-length") ?? 0) > maxBytes * 2) throw new Fail(413, "too_big", "That's too much in one go. Send fewer at a time.", { label: "Try again", action: "retry" });
  const raw = await req.text();
  if (raw.length > maxBytes) throw new Fail(413, "too_big", "That's too much in one go. Send fewer at a time.", { label: "Try again", action: "retry" });
  try {
    const v = JSON.parse(raw || "{}");
    if (v && typeof v === "object" && !Array.isArray(v)) return v as Record<string, unknown>;
  } catch {
    // Falls through to the 400 below: a body that is not JSON is the caller's mistake.
  }
  throw bad("That didn't come through right.");
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isId = (v: unknown): v is string => typeof v === "string" && UUID.test(v);
export function id(v: unknown, what = "that"): string {
  if (!isId(v)) throw notFound(what);
  return v.toLowerCase();
}
export function ids(v: unknown, max = 500): string[] {
  if (!Array.isArray(v) || v.length > max || !v.every(isId)) throw bad("That list didn't come through right.");
  return [...new Set(v.map((x) => (x as string).toLowerCase()))];
}
/** Trimmed text, 1..max characters. */
export function text(v: unknown, max: number, what: string): string {
  const s = typeof v === "string" ? v.trim() : "";
  if (!s) throw bad(`Type ${what} first.`);
  if (s.length > max) throw bad(`Keep ${what} under ${max} letters.`);
  return s;
}
