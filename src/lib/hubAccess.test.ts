import { describe, expect, it } from "vitest";
import { isOwner, parseOwnerEmails, routeAccess, PUBLIC_HOME } from "./hubAccess";

const TOKEN = new Set(["/api/dashboard/inbox/push"]);

describe("routeAccess", () => {
  it("opens God's Army, its API and its static game art to players, and nothing beside them", () => {
    expect(routeAccess("/apps/images-videos/guest", TOKEN)).toBe("public");
    expect(routeAccess("/api/images-videos/me", TOKEN)).toBe("public");
    expect(routeAccess("/images-videos/models/any.onnx", TOKEN)).toBe("public");
    expect(routeAccess("/apps/images-videos-private", TOKEN)).toBe("owner");
    expect(routeAccess("/apps/gods-army", TOKEN)).toBe("public");
    expect(routeAccess("/api/gods-army/me", TOKEN)).toBe("public");
    // Public in middleware; the route itself refuses anyone who is not the game's owner.
    expect(routeAccess("/api/gods-army/admin", TOKEN)).toBe("public");
    expect(routeAccess("/game-studio/assets/soldiers/bear.gltf", TOKEN)).toBe("public");
    expect(routeAccess("/apps/gods-army-private", TOKEN)).toBe("owner");
    expect(routeAccess("/apps/game-studio", TOKEN)).toBe("owner");
    expect(routeAccess("/api/game-studio/projects", TOKEN)).toBe("owner");
    expect(routeAccess("/game-studio/other", TOKEN)).toBe("owner");
  });

  it("makes the FNO page and its API public", () => {
    expect(routeAccess("/apps/friends-night-out", TOKEN)).toBe("public");
    expect(routeAccess("/apps/friends-night-out/anything", TOKEN)).toBe("public");
    expect(routeAccess("/api/fno/search", TOKEN)).toBe("public");
    expect(routeAccess("/api/fno", TOKEN)).toBe("public");
  });

  it("opens a client's review link and its API, but not the owner's console", () => {
    expect(routeAccess("/review/abc123", TOKEN)).toBe("public");
    expect(routeAccess("/api/client-review/portal/abc123", TOKEN)).toBe("public");
    expect(routeAccess("/client-review-sw.js", TOKEN)).toBe("public");
    expect(routeAccess("/api/client-review/admin", TOKEN)).toBe("owner");
    // One page for clients and the owner; only its admin API is owner-only.
    expect(routeAccess("/apps/client-review", TOKEN)).toBe("public");
    expect(routeAccess("/apps/client-reviewer", TOKEN)).toBe("owner");
    expect(routeAccess("/reviews-secret", TOKEN)).toBe("owner");
    // A client's brief and the reference pictures they gave are the OWNER's
    // working material. Neither the route that reads them nor the one that
    // serves their bytes is ever a client's to open.
    expect(routeAccess("/api/client-projects", TOKEN)).toBe("owner");
    expect(routeAccess("/api/client-projects/reference", TOKEN)).toBe("owner");
  });

  it("opens the legal pages platforms require, and only those", () => {
    expect(routeAccess("/legal", TOKEN)).toBe("public");
    expect(routeAccess("/about", TOKEN)).toBe("public");
    expect(routeAccess("/about/anything", TOKEN)).toBe("owner");
    // `/` was owner-only when this test was written, and was asserted here to
    // show that opening /about had not opened the root with it. The front page
    // is public in its own right now (2026-12-30), so the root no longer makes
    // that point — /about/anything above does, and the front page has its own
    // test below.
    expect(routeAccess("/", TOKEN)).toBe("public");
    expect(routeAccess("/legal/privacy", TOKEN)).toBe("public");
    expect(routeAccess("/legal/terms", TOKEN)).toBe("public");
    expect(routeAccess("/legal/data-deletion", TOKEN)).toBe("public");
    expect(routeAccess("/legalese", TOKEN)).toBe("owner");
    expect(routeAccess("/api/social-personas/setup", TOKEN)).toBe("owner");
  });

  it("opens the AI Rankings leaderboard and its read route, but not the AI-spending routes", () => {
    expect(routeAccess("/apps/ai-rankings", TOKEN)).toBe("public");
    expect(routeAccess("/api/ai-rankings/board", TOKEN)).toBe("public");
    expect(routeAccess("/api/ai-rankings/analyze-url", TOKEN)).toBe("owner");
    expect(routeAccess("/api/ai-rankings/classify", TOKEN)).toBe("owner");
    expect(routeAccess("/api/ai-rankings/site-url", TOKEN)).toBe("owner");
    expect(routeAccess("/apps/ai-rankings-private", TOKEN)).toBe("owner");
  });

  it("opens the family board and the only way onto it, but not Dashboard itself", () => {
    expect(routeAccess("/apps/dashboard/lists", TOKEN)).toBe("public");
    expect(routeAccess("/recall-join", TOKEN)).toBe("public");
    expect(routeAccess("/api/recall/lists", TOKEN)).toBe("public");
    expect(routeAccess("/api/recall/lists/items", TOKEN)).toBe("public");
    expect(routeAccess("/api/recall/lists/join", TOKEN)).toBe("public");
    expect(routeAccess("/api/recall/lists/session", TOKEN)).toBe("public");
    // A member reaches the board and nothing else: Dashboard redirects into
    // Jarvis, and the rest of Recall is the owner's own data.
    expect(routeAccess("/apps/dashboard", TOKEN)).toBe("owner");
    expect(routeAccess("/apps/jarvis", TOKEN)).toBe("owner");
    expect(routeAccess("/api/recall", TOKEN)).toBe("owner");
    expect(routeAccess("/api/recall/photos", TOKEN)).toBe("owner");
    expect(routeAccess("/api/recall/extract", TOKEN)).toBe("owner");
    expect(routeAccess("/recall-unlock", TOKEN)).toBe("owner");
  });

  it("does not match look-alike prefixes", () => {
    expect(routeAccess("/apps/friends-night-outage", TOKEN)).toBe("owner");
    expect(routeAccess("/api/fnox/secret", TOKEN)).toBe("owner");
    expect(routeAccess("/apps/dashboard/listsomething", TOKEN)).toBe("owner");
    expect(routeAccess("/api/recall/listsecret", TOKEN)).toBe("owner");
    expect(routeAccess("/recall-joiner", TOKEN)).toBe("owner");
  });

  it("keeps token paths exact-match only", () => {
    expect(routeAccess("/api/dashboard/inbox/push", TOKEN)).toBe("token");
    expect(routeAccess("/api/dashboard/inbox/push/x", TOKEN)).toBe("owner");
  });

  it("treats login and auth callback as auth routes", () => {
    expect(routeAccess("/login", TOKEN)).toBe("auth");
    expect(routeAccess("/auth/callback", TOKEN)).toBe("auth");
  });

  it("makes everything else owner-only", () => {
    for (const p of ["/apps/jarvis", "/apps/dashboard", "/api/skills/scan", "/api/ai/chat"]) {
      expect(routeAccess(p, TOKEN)).toBe("owner");
    }
  });

  it("lets a stranger see the front page, and nothing under it", () => {
    // `/` is exact, not a prefix. If it were a prefix every path on the site
    // would begin with it and the whole hub would be public — which is the
    // one way this change could have gone catastrophically wrong.
    expect(routeAccess("/", TOKEN)).toBe("public");
    expect(routeAccess("/apps", TOKEN)).toBe("owner");
    expect(routeAccess("/apps/jarvis", TOKEN)).toBe("owner");
    expect(routeAccess("/api/ai/chat", TOKEN)).toBe("owner");
  });

  it("exposes the public home path", () => {
    expect(PUBLIC_HOME).toBe("/apps/friends-night-out");
  });
});

describe("owner list", () => {
  it("parses a comma list, trimmed and lower-cased, dropping blanks", () => {
    expect(parseOwnerEmails(" A@x.com, b@Y.com ,,")).toEqual(["a@x.com", "b@y.com"]);
    expect(parseOwnerEmails(undefined)).toEqual([]);
    expect(parseOwnerEmails("")).toEqual([]);
  });

  it("matches case-insensitively", () => {
    expect(isOwner("A@X.com", ["a@x.com"])).toBe(true);
  });

  it("fails closed: no owners configured means nobody is owner", () => {
    expect(isOwner("a@x.com", [])).toBe(false);
  });

  it("rejects missing email", () => {
    expect(isOwner(undefined, ["a@x.com"])).toBe(false);
    expect(isOwner("", ["a@x.com"])).toBe(false);
  });
});

describe("the downloads folder", () => {
  const none = new Set<string>();

  it("stays owner-only — it holds the owner's Expert Advisors", () => {
    expect(routeAccess("/downloads", none)).toBe("owner");
    expect(routeAccess("/downloads/HeartbeatFVG.mq4", none)).toBe("owner");
    // iPhone refuses an unsigned Shortcut file whatever the path it came from,
    // so opening this one bought nothing and is closed again.
    expect(routeAccess("/downloads/send-to-jarvis.shortcut", none)).toBe("owner");
  });

  it("opens an exact public path and nothing that merely starts with it", () => {
    expect(routeAccess("/jarvis-errors.js", none)).toBe("public");
    expect(routeAccess("/jarvis-errors.js/../downloads/HeartbeatFVG.mq4", none)).toBe("owner");
  });

  it("serves Baby No Scroll's manifest without a session, and nothing beside it", () => {
    expect(routeAccess("/apps/baby-no-scroll/manifest.webmanifest", none)).toBe("public");
    expect(routeAccess("/apps/baby-no-scroll", none)).toBe("owner");
    expect(routeAccess("/apps/baby-no-scroll/manifest.webmanifest/x", none)).toBe("owner");
    expect(routeAccess("/baby-no-scroll-sw.js", none)).toBe("public");
  });
  it("lets anyone reach the page where a search-key holder finds their key", () => {
    // The people this page exists for are by definition NOT the owner, so an
    // owner gate here would bounce every one of them to Friends Night Out.
    // Signed out it shows a sign-in prompt and nothing else.
    expect(routeAccess("/apps/search-access", none)).toBe("public");
  });

  it("keeps the owner's search console and its admin routes owner-only", () => {
    // The console names the provider hostnames and lists everyone's keys.
    expect(routeAccess("/apps/search-infrastructure", none)).toBe("owner");
    expect(routeAccess("/api/search/keys", none)).toBe("owner");
    expect(routeAccess("/api/search/cache", none)).toBe("owner");
    // The member page is an exact path, so nothing beneath it rides along.
    expect(routeAccess("/apps/search-access/anything", none)).toBe("owner");
    expect(routeAccess("/apps/search-access-2", none)).toBe("owner");
  });

  it("exempts the search endpoints from the session gate, by exact path only", () => {
    // They are token-authenticated: agents and crons are not browsers and have
    // no session here. Each verifies the key in the route.
    const search = new Set([
      "/api/search",
      "/api/search/news",
      "/api/search/research",
      "/api/search/extract",
      "/api/search/providers",
      "/api/search/usage",
      "/api/search/account",
    ]);
    for (const path of search) expect(routeAccess(path, search)).toBe("token");
    // Minting a credential is never token-authenticated, so a leaked agent key
    // can spend quota and never issue more.
    expect(routeAccess("/api/search/keys", search)).toBe("owner");
    expect(routeAccess("/api/search/cache", search)).toBe("owner");
    // Exempt by exact match: nothing underneath an exempt path rides along.
    expect(routeAccess("/api/search/account/all", search)).toBe("owner");
  });

  it("opens Image Studio › Inspire to visitors but keeps the agents owner-only", () => {
    const none = new Set<string>();
    expect(routeAccess("/apps/image-studio/inspire", none)).toBe("public");
    expect(routeAccess("/api/image-studio/inspire/images", none)).toBe("public");
    expect(routeAccess("/api/image-studio/inspire/file/img_abc", none)).toBe("public");
    expect(routeAccess("/apps/image-studio", none)).toBe("owner");
    expect(routeAccess("/api/image-studio/generate", none)).toBe("owner");
    expect(routeAccess("/api/image-studio/rewrite", none)).toBe("owner");
    expect(routeAccess("/apps/image-studio/inspirex", none)).toBe("owner");
  });
});
