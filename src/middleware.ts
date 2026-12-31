import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { APP_GATES, constantTimeEqual, gateHash } from "@/lib/appGate";
import { PUBLIC_HOME, isOwner, parseOwnerEmails, routeAccess } from "@/lib/hubAccess";
import { homeFor } from "@/lib/nav";
import { httpsRedirect } from "@/lib/httpsOnly";
import { isShopHost, shopRoute } from "@/lib/shop/site";

/** Emails allowed into the private hub. Unset = nobody (fail-closed). */
const OWNER_EMAILS = parseOwnerEmails(process.env.HUB_OWNER_EMAILS);

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";
const supabaseConfigured = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);

/**
 * Re-exported for the existing /api/timeline-unlock route, which imported it
 * from here before the gate logic moved to lib/appGate.
 */
export { gateHash as timelineHash };

/**
 * Name of the cookie carrying the signed-in account id to the browser.
 *
 * The client needs to know WHICH account it is rendering for before it reads
 * localStorage, and it needs to know synchronously — the stores read during
 * render, and awaiting supabase.auth.getUser() would let one frame paint the
 * previous account's data. Middleware has already resolved the user here, so
 * it hands the answer over in a readable cookie. See lib/sync/identity.ts.
 *
 * Deliberately NOT httpOnly: client code must read it. That is safe because
 * the id is not a credential — the browser can already ask Supabase for it —
 * and the session tokens stay httpOnly.
 */
const UID_COOKIE = "hub_uid";

/** API paths authenticated by a per-user token instead of a session. Exact matches only. */
const TOKEN_AUTH_PATHS = new Set([
  // Business phone platform: Telnyx and Stripe events (signature checked in each
  // route before anything is read) and the retry tick (bearer secret).
  "/api/business-phone/webhooks/telnyx",
  "/api/business-phone/webhooks/telnyx/tool",
  "/api/business-phone/webhooks/stripe",
  "/api/business-phone/webhooks/tick",
  // Crash reports: public append-only ingest (client sites have no session),
  // and the bearer-token feed super-board reads. Both verify in the route.
  "/api/site-errors/report",
  "/api/site-errors/feed",
  // Nightly, from GitHub: files the worst crashes as fix tasks. Needs the
  // same bearer token as the feed, and does nothing without it.
  "/api/site-errors/autofile",
  // Contradicting's recorder webhook (the Omi pendant/app has no session).
  // The per-account key in the URL is checked in the route.
  // Find My Life's background ping (iPhone Shortcuts has no session). The
  // per-account key in the URL is checked in the route.
  "/api/find-my-life/ping",
  // Jarvis Remote: the laptop helper (per-home key), the iPhone Shortcut tiles
  // (per-person key) and the schedule tick. Each route verifies its own.
  "/api/jarvis-remote/helper",
  "/api/jarvis-remote/run",
  "/api/jarvis-remote/tick",
  // iPhone Notes' Shortcut ("Notes to Jarvis") has no session either. The
  // per-account key in the URL is checked in the route; it only stores notes,
  // and nothing it stores runs without the owner's Approve.
  "/api/iphone-notes/push",
  // Text Inbox's two iPhone Shortcuts (no session). The per-account key in the
  // URL is checked in each route. `push` only stores an incoming text; `outbox`
  // only hands back replies the owner already approved — nothing is sent
  // without the owner's Approve.
  "/api/text-inbox/push",
  "/api/text-inbox/outbox",
  // Personas Studio's scheduler tick (GitHub Actions). Only sends posts their
  // owners already scheduled, behind a per-job lock; optional bearer token.
  "/api/social-personas/publish/tick",
  // Video Studio's idea timers, called beside the tick above. Only writes ideas
  // for channels whose owner switched a timer on and whose time has come; it
  // never renders, posts or approves. Same optional bearer token.
  "/api/video-hub/tick",
  // AI Rankings' daily new-release sweep (GitHub Actions). The route accepts
  // AI_RANKINGS_SWEEP_TOKEN or the owner's session, and only files
  // suggestions into the owner's inbox — nothing is published unapproved.
  "/api/ai-rankings/sweep",
  "/api/dashboard/inbox/push",
  "/api/dashboard/inbox/cursor",
  "/api/dashboard/inbox/present",
  "/api/game-creator/builder/claim",
  "/api/game-creator/builder/progress",
  "/api/game-creator/builder/screenshot",
  "/api/game-creator/builder/fail",
  "/api/game-creator/builder/messages",
  // H3 Prompt Lab's PC worker (bearer worker token) and the scheduled tick
  // (H3LAB_TICK_TOKEN). Each route verifies its own token.
  "/api/h3-lab/worker/claim",
  "/api/h3-lab/worker/progress",
  "/api/h3-lab/worker/upload",
  "/api/h3-lab/worker/result",
  "/api/h3-lab/worker/think",
  "/api/h3-lab/worker/tick",
  "/api/mp3-download/runner/claim",
  "/api/mp3-download/runner/result",
  "/api/mp3-download/runner/fail",
  // 24/7 Queue public API for outside websites/apps. Each route verifies a
  // per-app key (sha256 in queue_app_keys) and only touches that app's tasks.
  "/api/queue247/v1/tasks",
  "/api/queue247/v1/task",
  "/api/queue247/v1/apps",
  // The Record browser extension. It runs inside other people's websites, so
  // it has no session here and is authenticated by its own token instead.
  "/api/jarvis/record/capture/push",
  "/api/jarvis/record/snapshot/pull",
  "/api/jarvis/record/map",
  // The same extension's "Connect Facebook & Instagram" button — sends the
  // signed-in session that video imports use. Verifies the token in the route.
  "/api/social-import/cookies/push",
  // Shared memory over MCP. Claude Code on the PC and the VPS, and a
  // claude.ai connector, are not browsers and have no session here. The route
  // verifies JARVIS_MCP_TOKEN itself and is pinned to one account id read
  // from the environment, so the session gate has nothing to add — it only
  // turned every client's first call into "Sign in to use this endpoint."
  "/api/jarvis/memory/mcp",
  // The setup probe the Memory tab's card reads before anyone has a token --
  // booleans only, never a secret. It used to be the GET on the MCP endpoint
  // above, which an MCP client reads as "open the stream", so it reconnected
  // for ever. It has its own path now and keeps the same open access.
  "/api/jarvis/memory/status",
  // The skill store for scripts/skill-sync.mjs on the PC and VPS — same token
  // and same pinned account as the memory MCP above, verified in the route.
  "/api/jarvis/skills",
  // Skill call counts from the same script's Claude Code hook — same token and
  // pinned account, verified in the route.
  "/api/jarvis/skills/usage",
  // A picture attached to an In Queue request, fetched by the Claude Code
  // session working it — same token and pinned account as the memory MCP.
  "/api/new-jarvis/requests/image",
  // The finished video for a request, sent back by that same session.
  "/api/new-jarvis/requests/video",
  // The clip the owner attached for that session to work from (Custom Video Swap).
  "/api/new-jarvis/requests/input",
  // A finished 3D asset sent by the PC's 3d-builds forge — same token and pinned
  // account as the memory MCP, verified in the route.
  "/api/3d-assets/publish",
  // The same PC asking what to build next and saying how it is going.
  "/api/3d-assets/worker",
  // Pictures and video for sites that are already live. A visitor of a client
  // site has no session here: these two only READ finished files, by site and slot.
  "/api/site-media",
  "/api/site-media/file",
  // The same PC planning a site's slots, drawing them and handing them back —
  // connector token, checked in the route.
  "/api/site-media/runner",
  // Parked downloads, drained by the PC helper whenever it is next awake — the
  // phone cannot reach the helper itself, so the job waits here instead. Same
  // token and pinned account as the memory MCP. Exempt by exact match, and
  // deliberately NOT /api/social-import/queue: the owner's own list of parked
  // links stays behind the session gate.
  "/api/social-import/queue/runner",
  // Durable facts a Claude Code session noticed in the owner's own words, queued
  // for the confirm popup — same token and pinned account as the memory MCP. It
  // can only ADD to a queue; nothing outside the browser writes to the record.
  "/api/jarvis/capture/inbox",
  // The centralized search service. Its callers are agents, the Jarvis
  // harness, crons and other repos — none of them browsers, none of them ever
  // holding a session here. Each presents a service key the route hashes and
  // looks up (lib/search/auth.ts), and the route still accepts the owner's
  // session for hub pages, so this exemption only removes a gate that would
  // have turned every agent's first call into "Sign in to use this endpoint."
  //
  // Exempt by exact match, and deliberately NOT /api/search/keys: minting a
  // credential stays owner-session only, so a leaked agent key can spend
  // quota and never issue more keys. /api/search/cache is left out for the
  // same reason — one caller should not be able to throw away every other
  // caller's cache.
  "/api/search",
  "/api/search/news",
  "/api/search/research",
  "/api/search/extract",
  "/api/search/providers",
  "/api/search/usage",
  // A member's own page. Reachable by ANY signed-in account, not just the
  // owner, so the owner-only gate below would lock out exactly the people it
  // exists for. The route resolves the session itself and only ever returns
  // that person's own keys and their own usage — never the provider list,
  // never anyone else's keys.
  "/api/search/account",
  // DTF Studio's Windows print station (tools/dtf-print-station). Not a
  // browser, no session: each route verifies the station's bearer token
  // against the SHA-256 hash the owner paired (lib/dtf/server/access.ts).
  // It can list queued print jobs, fetch their PNGs and report
  // downloaded/opened/printed — nothing else, and never starts a print.
  "/api/dtf/station/jobs",
  "/api/dtf/station/file",
  "/api/dtf/station/status",
  // Stripe's payment confirmation for DTF orders. The route verifies the
  // Stripe signature with STRIPE_WEBHOOK_SECRET before touching an order.
  "/api/dtf/webhook/stripe",
]);

/** Stamp (or clear) the account id the browser is allowed to render as. */
function setUidCookie(response: NextResponse, userId: string | null): NextResponse {
  if (userId) {
    response.cookies.set(UID_COOKIE, userId, {
      httpOnly: false,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
    });
  } else {
    response.cookies.set(UID_COOKIE, "", { path: "/", maxAge: 0 });
  }
  return response;
}

/**
 * Absolute URL for a redirect, built from the public host the proxy forwarded.
 *
 * `request.nextUrl` is the ORIGIN's idea of itself. Behind the Cloudflare
 * tunnel (and `next dev` especially) that is localhost:3000, so a signed-out
 * visit to /apps/jarvis was bounced to https://localhost:3000/login — which
 * the browser cannot reach. Prefer the forwarding headers, then the Host
 * header, and only fall back to nextUrl.
 */
function publicUrl(request: NextRequest, pathname: string, search = ""): URL {
  const host =
    request.headers.get("x-forwarded-host") ??
    request.headers.get("host") ??
    request.nextUrl.host;
  const forwardedProto = request.headers.get("x-forwarded-proto");
  const proto =
    forwardedProto ??
    (host.startsWith("localhost") || host.startsWith("127.") ? "http" : "https");
  return new URL(`${proto}://${host}${pathname}${search}`);
}

/**
 * Per-app password gates — the old second door.
 *
 * These only ever stood in front of the owner: anyone else is already turned
 * away by the owner check below, long before a password would be asked for. So
 * once Google sign-in became the hub's front door, a gate added nothing but a
 * second credential to type, and it is no longer enforced for a signed-in
 * owner. It still runs where Google cannot: a deployment with no Supabase
 * configured, where the password is the only door there is.
 *
 * Returns a redirect to the unlock screen, or null to let the request through.
 */
async function gateRedirect(request: NextRequest, path: string): Promise<NextResponse | null> {
  for (const gate of APP_GATES) {
    if (!gate.password || !path.startsWith(gate.prefix)) continue;
    const cookie = request.cookies.get(gate.cookie)?.value ?? "";
    const expected = await gateHash(gate.password);
    if (!cookie || !constantTimeEqual(cookie, expected)) {
      return NextResponse.redirect(
        publicUrl(request, gate.unlockPath, `?next=${encodeURIComponent(path)}`),
      );
    }
    break;
  }
  return null;
}

export async function middleware(request: NextRequest) {
  const path = request.nextUrl.pathname;

  // Plain http on the live site goes to https before anything else runs. 308
  // keeps the method and body, so a Shortcut posting to an http address still
  // arrives.
  const secure = httpsRedirect(
    request.headers.get("x-forwarded-host") ?? request.headers.get("host"),
    request.headers.get("x-forwarded-proto"),
    path + request.nextUrl.search,
  );
  if (secure) return NextResponse.redirect(secure, 308);

  // ----- Legacy Miles Shop: DTF Studio on its own domain ------------------
  // On legacymileshop.com only the shop exists (lib/shop/site.ts): `/` is the
  // studio, `/login` is the shop's own sign-in, and Jarvis or any other hub
  // page goes back to the shop. APIs pass, so the harness keeps working; the
  // access rules below still decide who may call each one.
  const shop = isShopHost(request.headers.get("x-forwarded-host") ?? request.headers.get("host"))
    ? shopRoute(path)
    : null;
  if (shop?.kind === "redirect") return NextResponse.redirect(publicUrl(request, shop.to));
  const rewriteTo = shop?.kind === "rewrite" ? shop.to : null;
  /** The path the access rules judge: the page actually served. */
  const gatePath = rewriteTo ?? path;
  /** Where a signed-in visitor who is not the owner is sent. */
  const visitorHome = shop ? "/" : PUBLIC_HOME;
  /** Carry on to the page — or, on the shop's host, to the page it stands for. */
  const pass = () =>
    rewriteTo
      ? NextResponse.rewrite(new URL(rewriteTo + request.nextUrl.search, request.url), { request })
      : NextResponse.next({ request });

  // ----- Token-authenticated ingest ---------------------------------------
  // Two callers have no Supabase session and never will, because they are not
  // browsers: the iPhone Shortcut that pushes photos, and the Game Creator
  // builder running on the owner's PC. Each presents a per-user token, which
  // its route verifies against a stored hash before touching anything.
  //
  // These are the ONLY session-exempt API paths, exempt by exact match, never
  // by prefix: /api/dashboard/inbox (list), .../claim, .../token, and every
  // /api/game-creator route outside builder/* stay behind the session gate,
  // because those read owner data or mint the tokens themselves.
  const access = routeAccess(gatePath, TOKEN_AUTH_PATHS);
  if (access === "token") return NextResponse.next();

  // ----- Supabase session refresh + login gate ----------------------------
  // No Supabase means no sign-in at all, so the per-app password is the only
  // door this deployment has. It is the one place a gate still bites.
  if (!supabaseConfigured) return (await gateRedirect(request, path)) ?? pass();

  let response = pass();
  const supabase = createServerClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet: { name: string; value: string; options?: Record<string, unknown> }[]) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = pass();
        cookiesToSet.forEach(({ name, value, options }) =>
          response.cookies.set(name, value, options),
        );
      },
    },
  });

  const {
    data: { user },
  } = await supabase.auth.getUser();
  const owner = isOwner(user?.email, OWNER_EMAILS);
  const isApi = path.startsWith("/api");

  // Friends Night Out is public: anyone may browse, signed in or not. The
  // session is still refreshed so a signed-in visitor stays signed in.
  if (access === "public") {
    // `/` is two pages wearing one address: the pitch, for a stranger, and
    // whichever home belongs to whoever is signed in. The fork lives HERE
    // rather than in the page, because the page is a static prerender — a
    // stranger is the common case and should come off the edge with nothing
    // to render — and a static page cannot read a cookie. Deciding it in the
    // page also made the redirect depend on whether Supabase's keys happened
    // to be set at BUILD time, which is not something load-bearing should
    // rest on.
    if (user && path === "/") {
      return setUidCookie(
        NextResponse.redirect(publicUrl(request, homeFor(user.email, OWNER_EMAILS))),
        user.id,
      );
    }
    return setUidCookie(response, user?.id ?? null);
  }

  if (access === "auth") {
    if (user && path.startsWith("/login")) {
      // Straight to their home, not to `/`: `/` is the public pitch now and
      // would only send them on again one hop later.
      return setUidCookie(
        NextResponse.redirect(publicUrl(request, homeFor(user.email, OWNER_EMAILS))),
        user.id,
      );
    }
    return setUidCookie(response, user?.id ?? null);
  }

  // ----- Owner-only: the rest of the hub ---------------------------------
  if (!user) {
    // An API call gets a status it can act on. Redirecting it to /login would
    // hand fetch() a 200 and a page of HTML, which every caller here would try
    // to parse as JSON and report as a confusing failure.
    if (isApi) {
      return setUidCookie(
        NextResponse.json({ error: "Sign in to use this endpoint." }, { status: 401 }),
        null,
      );
    }
    // `next` brings them back to this page after Google, not to the hub's front page.
    const url = publicUrl(request, "/login", `?next=${encodeURIComponent(path + request.nextUrl.search)}`);
    return setUidCookie(NextResponse.redirect(url), null);
  }
  if (!owner) {
    // A Friends Night Out member (or anyone who signed up) is not the owner.
    // They get FNO and nothing else — never Tap Safe, Dashboard, the AI proxy.
    if (isApi) {
      return setUidCookie(
        NextResponse.json({ error: "This endpoint is private." }, { status: 403 }),
        user.id,
      );
    }
    return setUidCookie(NextResponse.redirect(publicUrl(request, visitorHome)), user.id);
  }
  return setUidCookie(response, user.id);
}

export const config = {
  // Run on app routes AND on /api. The API used to be excluded, which left
  // every route handler reachable with no session at all — including
  // /api/skills/scan, which reads the host's ~/.claude and would hand a
  // stranger the owner's personal skill prompts. The AI proxy routes were
  // likewise free for anyone to spend the owner's gateway credits on.
  //
  // Still skipped: static assets, which carry no data and would only add a
  // Supabase round trip to every image request.
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)"],
};
