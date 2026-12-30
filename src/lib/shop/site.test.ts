import { describe, expect, it } from "vitest";
import { brandFor, isShopHost, shopRoute, SHOP_HOME, SHOP_SIGN_IN } from "./site";

describe("isShopHost", () => {
  it("knows the shop's domain, with or without www and a port", () => {
    expect(isShopHost("legacymileshop.com")).toBe(true);
    expect(isShopHost("WWW.LegacyMileShop.com")).toBe(true);
    expect(isShopHost("legacymileshop.com:443")).toBe(true);
    expect(isShopHost("shop.localhost:3000")).toBe(true);
  });
  it("leaves the hub alone", () => {
    expect(isShopHost("bighomieai.com")).toBe(false);
    expect(isShopHost("localhost:3000")).toBe(false);
    expect(isShopHost(null)).toBe(false);
    expect(isShopHost("legacymileshop.com.evil.test")).toBe(false);
  });
});

describe("brandFor", () => {
  it("names the shop on its own host and DTF Studio on the hub", () => {
    expect(brandFor("legacymileshop.com").name).toBe("Legacy Miles Shop");
    expect(brandFor("bighomieai.com").name).toBe("DTF Studio");
  });
});

describe("shopRoute", () => {
  it("opens the studio at the front door", () => {
    expect(shopRoute("/")).toEqual({ kind: "rewrite", to: SHOP_HOME });
  });
  it("swaps the hub's sign-in for the shop's", () => {
    expect(shopRoute("/login")).toEqual({ kind: "rewrite", to: SHOP_SIGN_IN });
  });
  it("keeps every studio page, production, auth and the legal pages", () => {
    for (const p of [
      "/apps/dtf-studio",
      "/apps/dtf-studio/explore",
      "/apps/dtf-studio/designs",
      "/apps/dtf-production",
      "/auth/callback",
      "/legal/dtf-terms",
    ]) {
      expect(shopRoute(p)).toEqual({ kind: "pass" });
    }
  });
  it("keeps the APIs (the harness) and static files", () => {
    expect(shopRoute("/api/dtf/me/create/chat")).toEqual({ kind: "pass" });
    expect(shopRoute("/api/new-jarvis/requests")).toEqual({ kind: "pass" });
    expect(shopRoute("/_next/static/chunks/a.js")).toEqual({ kind: "pass" });
    expect(shopRoute("/dtf/garments/tee-front.webp")).toEqual({ kind: "pass" });
  });
  it("sends Jarvis and every other hub page back to the shop", () => {
    for (const p of ["/apps/jarvis", "/apps/new-jarvis", "/apps/dtf-studiox", "/apps/cook-connect", "/settings", "/review/abc"]) {
      expect(shopRoute(p)).toEqual({ kind: "redirect", to: "/" });
    }
  });
});
