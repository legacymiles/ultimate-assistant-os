// ---------------------------------------------------------------------------
// Who may reach which path.
//
// The hub used to let ANY signed-in Supabase user through, which was fine while
// the owner was the only account. Friends Night Out is now a public app with
// open sign-up, so a stranger's account must reach FNO and nothing else.
//
// Fail-closed: with HUB_OWNER_EMAILS unset nobody is the owner, so a missing env
// var locks the private apps rather than opening them to every sign-up.
// ---------------------------------------------------------------------------

export type RouteAccess = "public" | "token" | "auth" | "owner";

/** Where a signed-in non-owner is sent. */
export const PUBLIC_HOME = "/apps/friends-night-out";

/**
 * Client Review is the other surface a non-owner reaches: a client opens their
 * private link and signs in with their own Jarvis (Google) account. The route
 * itself (src/app/api/client-review/portal) requires that sign-in and checks
 * the account is the one that claimed the link; the owner's console stays
 * behind the owner gate at /api/client-review/admin.
 */
export const CLIENT_REVIEW_PUBLIC = [
  // The one Client Review page. Clients and the owner share it; the page asks
  // /api/client-review/portal/me who is looking and keeps the Admin tab locked
  // for everyone but the owner. The admin API below stays owner-only here.
  "/apps/client-review",
  "/review",
  "/api/client-review/portal",
  "/client-review-sw.js",
];

/** The crash reporter client sites load. A static script with no data in it. */
export const ERROR_SCRIPT = "/jarvis-errors.js";

/**
 * Privacy policy, terms and data-deletion pages. TikTok and Meta require
 * these to be publicly reachable before they'll approve a developer app.
 * Static text with no data in it.
 */
export const LEGAL_PAGES = "/legal";

/**
 * AI Rankings is a public leaderboard the owner curates. Only the page and the
 * the board route and two read-only data routes open up: the board route checks the owner itself before any
 * write, and the analyzer and classify routes stay owner-only because each
 * call spends the owner's AI credits.
 *
 * `llm-graph` is the Cost vs intelligence view's source. It is GET-only, reads
 * OpenRouter's PUBLIC model list with no key, stores nothing and returns
 * nothing of the owner's — so it carries the same risk as the board GET beside
 * it. Left off this list the page stayed public while its data did not, and
 * every signed-out visitor got an empty graph reading "couldn't reach
 * OpenRouter", which is both wrong and unexplainable from the outside.
 * nothing, and falls back to a dated seed snapshot when those reads fail.
 * public Artificial Analysis pages and OpenRouter's public model list, stores
 * `perf` is the same shape of risk for the Performance lab: GET-only, reads
 *
 */
export const AI_RANKINGS_PUBLIC = [
  "/apps/ai-rankings",
  "/api/ai-rankings/board",
  "/api/ai-rankings/llm-graph",
  "/api/ai-rankings/perf",
  "/api/ai-rankings/perf/model",
  // The AI News feed and the OpenRouter catalogue are the same shape of risk
  // again: both GET-only, both reading a public RSS feed and a public model
  // list and storing nothing. The owner's own decisions about those links are
  // held back inside the route, which checks for the owner before returning
  // them — the page itself is readable by anyone, like the board beside it.
  "/api/ai-rankings/channel",
  "/api/ai-rankings/openrouter",
];

/**
 * Where someone the owner gave a search key goes to find it.
 *
 * Public as a ROUTE, not as a page with anything on it: signed out it shows a
 * sign-in prompt and nothing else, and signed in it fetches
 * /api/search/account, which returns only that person's own keys and usage.
 * It has to be reachable without the owner gate, because the people it exists
 * for are by definition not the owner — the alternative is bouncing every
 * member to Friends Night Out.
 *
 * The owner's console stays at /apps/search-infrastructure, owner-only like
 * the rest of the hub.
 *
 * EXACT, not a prefix. It is one page with nothing beneath it, and a prefix
 * also opens everything that merely starts with it — the same reasoning that
 * keeps the crash-reporter script and the install manifests out of the prefix
 * list. Adding a second member page means adding a second exact path here.
 */
export const SEARCH_MEMBER_PUBLIC = ["/apps/search-access"];

/**
 * The family board, and the only way onto it.
 *
 * A member is by definition NOT the owner: they hold an invite and a member
 * password, never a Google account on HUB_OWNER_EMAILS. So the owner gate
 * bounced every one of them to /login and then to Friends Night Out, and the
 * invite link could never be used by the person it was sent to. The board was
 * reachable only by the one person who did not need an invite.
 *
 * Every route here resolves the caller itself (src/lib/recall/lists/session.ts)
 * and refuses a stranger, so opening the door does not open the board: an
 * anonymous call gets 401, a member gets a member's view, and admin comes from
 * the owner's Google session — never from being merely unauthenticated.
 *
 * /apps/dashboard (the parent) is NOT here and stays owner-only; it redirects
 * into Jarvis, which holds everything a member must not see.
 */
export const FAMILY_LISTS_PUBLIC = [
  // The board itself.
  "/apps/dashboard/lists",
  // Accepting an invite, and signing in again afterwards.
  "/recall-join",
  // The board's API: items, lists, members, join, session.
  "/api/recall/lists",
];

/**
 * DTF Studio's customer side is a public shop: anyone may open the studio and
 * design, and signing in (any account) saves designs and places orders. Every
 * route under these prefixes resolves the session itself and returns only the
 * caller's own rows (src/lib/dtf/server/access.ts). Production —
 * /apps/dtf-production and /api/dtf/admin — is NOT here and stays behind the
 * owner gate; the print station and Stripe use exact token paths in
 * middleware instead.
 */
export const DTF_PUBLIC = ["/apps/dtf-studio", "/api/dtf/me", "/api/dtf/assets", "/api/dtf/capabilities"];

/**
 * Image Studio › Inspire is a public inspiration library: anyone may browse
 * shared images and read their prompts, and any signed-in account gets a
 * private library, collections, uploads, publishing and the AI tools (with a
 * daily allowance). Every route under the API prefix resolves the session
 * itself and returns only public rows plus the caller's own
 * (src/lib/image-studio/inspire/server/access.ts). Image Studio's own agents
 * at /apps/image-studio and /api/image-studio/{rewrite,generate} are NOT here
 * and stay owner-only — the prefixes below are one level deeper.
 */
export const INSPIRE_PUBLIC = ["/apps/image-studio/inspire", "/api/image-studio/inspire"];

/**
 * Styleprint is Image Studio's second application, and public for the same
 * reason Inspire is: Explore is a library people browse before they have an
 * account, and a published style is meant to be opened by anyone with the link.
 *
 * Every route under /api/image-studio/styleprint resolves the caller itself
 * (src/lib/image-studio/styleprint/server/access.ts) and returns only published
 * styles plus the caller's own; drafts and reference pictures are never served
 * to anyone else, and the tables carry row-level security underneath.
 *
 * The routes are listed one by one rather than as the whole
 * /api/image-studio/styleprint tree, because /moderation decides whether other
 * people's published work stays visible: left out of this list it falls through
 * to the hub's owner gate, which is where it belongs — and requireOwner() in
 * the route says so a second time. The same reason Client Review lists
 * /api/client-review/portal and not /api/client-review.
 *
 * The member routes below (drafts, analyse, direct, mix, generate, history,
 * favorite, follow, report) are public HERE so that a signed-in member who is
 * not the hub's owner reaches them at all; each one calls requireUser() and
 * touches only that account's rows.
 */
export const STYLEPRINT_PUBLIC = [
  "/apps/image-studio/styleprint",
  "/api/image-studio/styleprint/me",
  "/api/image-studio/styleprint/explore",
  "/api/image-studio/styleprint/styleprints",
  "/api/image-studio/styleprint/file",
  "/api/image-studio/styleprint/creator",
  "/api/image-studio/styleprint/drafts",
  "/api/image-studio/styleprint/analyse",
  "/api/image-studio/styleprint/direct",
  "/api/image-studio/styleprint/brief",
  "/api/image-studio/styleprint/mix",
  "/api/image-studio/styleprint/generate",
  "/api/image-studio/styleprint/history",
  "/api/image-studio/styleprint/favorite",
  "/api/image-studio/styleprint/follow",
  "/api/image-studio/styleprint/report",
];

/**
 * God's Army is a public game run for the client Willie: anyone may open it and
 * play against bots with no account, and signing in (any account) keeps their
 * Faith and unlocks on every device. Every route under /api/gods-army resolves
 * the caller itself (src/lib/gods-army/server/access.ts) and touches only the
 * caller's own row — including /api/gods-army/admin, which refuses anyone who
 * is not the game's owner IN THE ROUTE. It cannot be owner-gated here, because
 * the game's owner (a player promoted on its dashboard) need not be the hub's.
 *
 * /game-studio/assets is static game art (CC0 models, textures, skies, map
 * stills) — no data. The middleware matcher skips images but not .gltf/.glb/
 * .hdr/.bin, so without this a signed-out player loads a game with no models.
 */
export const GODS_ARMY_PUBLIC = ["/apps/gods-army", "/api/gods-army", "/game-studio/assets"];

/**
 * Jarvis Remote: household members are not the owner. Every route under the API
 * resolves the person and their role itself (src/lib/jarvis-remote/server/auth.ts);
 * only the hub's owner can start a home, everyone else needs an invite.
 */
export const REMOTE_PUBLIC = ["/apps/jarvis-remote", "/api/jarvis-remote"];

/**
 * Images & Videos ("Shoebox"): clients open the rooms they were invited to with
 * their own Google account, so they are not the hub's owner. Every route under
 * the API resolves the person itself (src/lib/images-videos/server/access.ts):
 * a stranger's account gets "invite only", a guest gets their rooms and nothing
 * else, and row-level security sits underneath. The two machine doors
 * (caretaker/tick and jobs) check their own bearer token in the route.
 * /images-videos is static: the face models every visitor's own browser runs,
 * and the invented sample pictures.
 */
export const IMAGES_VIDEOS_PUBLIC = ["/apps/images-videos", "/api/images-videos", "/images-videos"];

/**
 * Legacy Line (business phone platform) sells to the public: anyone may read
 * the site and search numbers, and any signed-in account runs its own
 * business. Every route under /me takes the business from the caller's own
 * membership row (src/lib/business-phone/server/access.ts). The platform
 * owner's side, /apps/business-phone-admin and /api/business-phone/admin, is
 * NOT here; Telnyx and Stripe use exact signed paths in middleware.
 */
export const BUSINESS_PHONE_PUBLIC = ["/apps/business-phone", "/api/business-phone/public", "/api/business-phone/me"];

const PUBLIC_PREFIXES = [
  PUBLIC_HOME,
  ...REMOTE_PUBLIC,
  "/api/fno",
  ...CLIENT_REVIEW_PUBLIC,
  LEGAL_PAGES,
  ...AI_RANKINGS_PUBLIC,
  ...FAMILY_LISTS_PUBLIC,
  ...DTF_PUBLIC,
  ...BUSINESS_PHONE_PUBLIC,
  ...INSPIRE_PUBLIC,
  ...STYLEPRINT_PUBLIC,
  ...GODS_ARMY_PUBLIC,
  ...IMAGES_VIDEOS_PUBLIC,
];

/**
 * Public as exact paths, with nothing underneath them.
 *
 * A single file does not belong in the prefix list: a prefix also opens
 * everything that merely starts with it, so the file's own path plus `..` and
 * a neighbouring filename would read as public. Next normalises `..` out of a
 * path before middleware sees it, which is the only reason that was never a
 * hole — not a thing to build on.
 */
/**
 * What a phone fetches to install an app: its manifest and its service worker.
 * Chrome fetches a manifest without the session cookie, and a worker script
 * that redirects to /login fails to register — either way the app will not
 * install. They hold a name, colours, an icon path and a pass-through worker,
 * nothing else.
 */
export const INSTALL_PUBLIC = [
  "/apps/baby-no-scroll/manifest.webmanifest",
  "/baby-no-scroll-sw.js",
];

/**
 * The front page, and ONLY the front page.
 *
 * Until 2026-12-30 `/` fell through to "owner", so bighomieai.com answered a
 * stranger with a sign-in box and nothing else — fifty-one finished apps
 * behind a door with no sign on it. The page itself is the pitch: it names
 * every app, it lets you type and lights the one that would answer, and it
 * says plainly which apps open with no account and which need one.
 *
 * Exact, never a prefix: `/` as a prefix would open the entire site.
 */
const FRONT_PAGE = "/";

/**
 * What the app is, for people who are not signed in. Google's branding check
 * refuses a home page behind a login. Static text, no data.
 *
 * `/` was that login, which is why this page was written (2026-12-30); it is
 * public in its own right now, so the check has a real home page to read and
 * this page is the longer answer rather than the only one.
 */
export const ABOUT_PAGE = "/about";

const PUBLIC_EXACT = [
  FRONT_PAGE,
  ABOUT_PAGE,
  ERROR_SCRIPT,
  ...INSTALL_PUBLIC,
  ...SEARCH_MEMBER_PUBLIC,
];
const AUTH_PREFIXES = ["/login", "/auth"];

function underPrefix(path: string, prefix: string): boolean {
  return path === prefix || path.startsWith(prefix + "/");
}

export function routeAccess(path: string, tokenPaths: ReadonlySet<string>): RouteAccess {
  if (tokenPaths.has(path)) return "token";
  if (PUBLIC_EXACT.includes(path)) return "public";
  if (PUBLIC_PREFIXES.some((p) => underPrefix(path, p))) return "public";
  if (AUTH_PREFIXES.some((p) => underPrefix(path, p))) return "auth";
  return "owner";
}

export function parseOwnerEmails(raw: string | undefined): string[] {
  return (raw ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
}

export function isOwner(email: string | undefined | null, owners: readonly string[]): boolean {
  if (!email) return false;
  return owners.includes(email.trim().toLowerCase());
}
