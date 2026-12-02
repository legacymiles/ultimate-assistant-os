// ---------------------------------------------------------------------------
// Which pages may send this renderer a job.
//
// Its own file so the rule can be tested without starting the server, which
// binds port 42010 on import.
//
// The bug that put it here: the hub answers on the owner's own domain as well
// as its vercel.app one, only the latter was listed, and so a page on the real
// domain was refused with a 403. Studio showed "local renderer off" — true
// from where the page stood, and wrong about why — while the renderer sat
// running and idle. Nothing logged it, because a refused origin is a normal
// answer for this server to give.
//
// Kept in step with HUB_HOSTS in src/lib/client-review/frame.ts, which is the
// same list for the website side.
// ---------------------------------------------------------------------------

/**
 * Exact origins, anchored at both ends so a lookalike host cannot match:
 * bighomieai.com.example.com and notbighomieai.com are both strangers.
 */
export const ALLOWED = [
  /^https:\/\/ultimate-assistant-os\.vercel\.app$/,
  /^https:\/\/(www\.)?bighomieai\.com$/,
  /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/,
];

/**
 * Whether a request carrying this Origin header may be served.
 *
 * No origin at all is allowed: that is curl, the smoke test and the installer's
 * health check. A browser always sends one on a cross-origin request, so this
 * is not a way around the list.
 */
export function allowedOrigin(origin) {
  if (!origin) return true;
  return ALLOWED.some((re) => re.test(origin));
}
