// ---------------------------------------------------------------------------
// Personal Finance — SimpleFIN Bridge, the only file that knows its URLs.
//
// Chosen over Teller (which withdrew its API in July 2026 while still
// advertising a free tier) and ahead of Plaid, whose Production request has sat
// unanswered since October 2025. SimpleFIN covers the owner's three banks — PNC,
// Navy Federal and U.S. Bank — needs no application, and is read-only by
// construction: there is no payment-initiation endpoint to misuse.
//
// Two things about the auth model are worth stating, because they are unlike
// every other provider here:
//
//   1. THE ACCESS TOKEN IS A URL. Claiming a setup token returns a URL with
//      HTTP basic credentials embedded in it. So `Connection.accessToken` holds
//      that whole URL, and it is a SECRET — it must never be logged, returned
//      to a browser, or put in an error message. `redactAccessUrl` exists for
//      exactly the places that want to show something.
//   2. A SETUP TOKEN IS SINGLE-USE. Claiming it twice fails, so the claim
//      result must be stored on the first attempt or the owner has to generate
//      a new token. `claimSetupToken` therefore does nothing else.
// ---------------------------------------------------------------------------

/**
 * How far back history is ever fetched. The Bridge's hard ceiling per request.
 */
export const MAX_WINDOW_DAYS = 90;

/**
 * How many days to ask for in ONE request.
 *
 * 45, not 90, and the difference was measured rather than read: the developer
 * guide documents a 90-day limit, but a live 90-day request answers with
 *
 *   {"code":"gen.api","msg":"Requested date range exceeds recommended range of
 *    45 days. In the future, this may be capped."}
 *
 * So 90 works today and is warned about, and the warning says it may stop
 * working. History beyond this is reached by paging instead.
 */
export const REQUEST_WINDOW_DAYS = 45;

/**
 * Days of overlap when re-fetching.
 *
 * The Bridge's own guide asks for about five days, because a transaction can
 * post with an earlier date than the day it appears. Without the overlap a
 * charge that lands late is never seen at all, and a bill it should have paid
 * is reported missed.
 */
export const OVERLAP_DAYS = 5;

/**
 * Requests per day, per the Bridge's published limit.
 *
 * It refreshes once a day, so there is nothing to gain by asking more often,
 * and the documented consequence of going well over is the access token being
 * DISABLED — which would need the owner to re-link the bank by hand.
 */
export const MAX_CALLS_PER_DAY = 24;

export interface SimpleFinConfig {
  accessUrl: string;
}

/** Hide the basic-auth credentials in an access URL, for logs and messages. */
export function redactAccessUrl(url: string): string {
  return url.replace(/\/\/[^@/]*@/, "//***@");
}

/**
 * Is this the shape of a SimpleFIN access URL?
 *
 * Checked before anything is stored, because the failure it prevents is
 * miserable to diagnose: a token pasted with a trailing newline, or the setup
 * token pasted where the access URL goes, both "work" until the first sync.
 */
export function isAccessUrl(raw: string): boolean {
  const s = raw.trim();
  if (!/^https:\/\//i.test(s)) return false;
  try {
    const u = new URL(s);
    return Boolean(u.username) && Boolean(u.password) && u.protocol === "https:";
  } catch {
    return false;
  }
}

/** A setup token is base64 of the claim URL, and nothing else. */
export function decodeSetupToken(token: string): string | null {
  const s = token.trim();
  if (!s) return null;
  let decoded = "";
  try {
    decoded = Buffer.from(s, "base64").toString("utf8");
  } catch {
    return null;
  }
  // A token that decodes to anything but an https URL is a paste error — most
  // often the access URL pasted into the setup-token box. Saying so beats a
  // 404 from a URL built out of rubbish.
  if (!/^https:\/\/\S+$/.test(decoded.trim())) return null;
  return decoded.trim();
}

export function configured(env = process.env): { ok: boolean; reason: string } {
  if (!env.FINANCE_ENC_KEY) {
    // Same refusal as Plaid's, for the same reason: without it the access URL —
    // which carries live bank credentials — would be stored in the clear.
    return {
      ok: false,
      reason: "FINANCE_ENC_KEY is not set, so a bank token cannot be stored.",
      };
  }
  return { ok: true, reason: "" };
}

export class SimpleFinError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "SimpleFinError";
  }
}

/**
 * Exchange a one-time setup token for the long-lived access URL.
 *
 * Deliberately has no retry: a second POST to a claim URL fails because the
 * token is spent, so a retry would turn one recoverable error into a confusing
 * one. The owner generates a fresh token instead.
 */
export async function claimSetupToken(
  token: string,
  fetchImpl: typeof fetch = fetch,
): Promise<string> {
  const claimUrl = decodeSetupToken(token);
  if (!claimUrl) {
    throw new SimpleFinError(
      "That does not look like a SimpleFIN setup token. Copy the whole token from the Bridge.",
      0,
    );
  }
  const res = await fetchImpl(claimUrl, {
    method: "POST",
    headers: { "content-length": "0" },
  });
  const text = (await res.text()).trim();
  if (!res.ok) {
    throw new SimpleFinError(
      res.status === 403
        ? "That setup token has already been used. Generate a new one on the Bridge."
        : `SimpleFIN refused the setup token (HTTP ${res.status}).`,
      res.status,
    );
  }
  if (!isAccessUrl(text)) {
    throw new SimpleFinError("SimpleFIN did not return a usable access URL.", res.status);
  }
  return text;
}

/** Unix seconds for the start of a window `days` before `now`. */
export function windowStart(days: number, now: Date = new Date()): number {
  return Math.floor(now.getTime() / 1000) - days * 86400;
}

/**
 * Split an access URL into a fetchable URL and a Basic auth header.
 *
 * This is NOT a nicety. `fetch()` throws outright on a URL carrying
 * credentials — "Request cannot be constructed from a URL that includes
 * credentials" — while curl accepts them happily, so a shell probe of this API
 * succeeds and the app then fails every single time. SimpleFIN hands out
 * exactly such a URL as its access token, so the credentials must be lifted
 * out and sent as a header instead.
 *
 * Percent-decoded, because a generated password can contain characters that
 * had to be escaped to sit in a URL.
 */
export function splitAccessUrl(accessUrl: string): { url: string; authHeader: string } {
  const u = new URL(accessUrl);
  const user = decodeURIComponent(u.username);
  const pass = decodeURIComponent(u.password);
  u.username = "";
  u.password = "";
  return {
    url: u.toString().replace(/\/+$/, ""),
    authHeader: `Basic ${Buffer.from(`${user}:${pass}`).toString("base64")}`,
  };
}

/**
 * GET /accounts, with its date window.
 *
 * `pending=1` is asked for on purpose. A pending charge is how a bill gets
 * matched the day it is paid rather than three days later, and the mapper keeps
 * the flag so nothing is ever marked paid on a charge that could still vanish.
 */
export async function fetchAccountSet(
  config: SimpleFinConfig,
  opts: { startDate?: number; endDate?: number } = {},
  fetchImpl: typeof fetch = fetch,
): Promise<Record<string, unknown>> {
  const { url: base, authHeader } = splitAccessUrl(config.accessUrl);
  const url = new URL(`${base}/accounts`);
  url.searchParams.set("version", "2");
  url.searchParams.set("pending", "1");
  if (opts.startDate !== undefined) url.searchParams.set("start-date", String(opts.startDate));
  if (opts.endDate !== undefined) url.searchParams.set("end-date", String(opts.endDate));

  const res = await fetchImpl(url.toString(), {
    redirect: "follow",
    headers: { authorization: authHeader },
  });
  const text = await res.text();
  if (!res.ok) {
    // The URL is never in the message: it carries the bank credentials.
    throw new SimpleFinError(
      res.status === 402
        ? "The SimpleFIN subscription has lapsed, so the bank cannot be read."
        : res.status === 403
          ? "SimpleFIN rejected the stored access token. The bank needs re-linking."
          : `SimpleFIN returned HTTP ${res.status}.`,
      res.status,
    );
  }
  try {
    return JSON.parse(text) as Record<string, unknown>;
  } catch {
    throw new SimpleFinError("SimpleFIN returned something that was not JSON.", res.status);
  }
}
