import { describe, expect, it } from "vitest";

import { decide, looksLikeToken, readCredentials, tokenFrom } from "./auth-claude.mjs";

const NOW = Date.UTC(2026, 11, 24, 12, 0, 0);
const TOKEN = "sk-ant-oat01-AbCdEfGhIjKlMnOpQrStUvWxYz0123456789_-abcdef";

describe("reading the token out of what the window printed", () => {
  it("finds it in a transcript full of other words", () => {
    const log = [
      "**********************",
      "Windows PowerShell transcript start",
      "Open this URL in your browser: https://claude.ai/oauth/authorize?code=true&client_id=...",
      "Paste the code here:",
      `Your token: ${TOKEN}`,
      "Stop-Transcript",
    ].join("\n");
    expect(tokenFrom(log)).toBe(TOKEN);
  });

  it("takes the newest when the window was used twice", () => {
    const second = `${TOKEN}ZZ`;
    expect(tokenFrom(`first ${TOKEN}\nsecond ${second}`)).toBe(second);
  });

  it("finds nothing in a transcript that has no token", () => {
    expect(tokenFrom("Not logged in. Please run /login")).toBe("");
    expect(tokenFrom("")).toBe("");
    expect(tokenFrom(null)).toBe("");
  });

  it("refuses to store anything that is not a token", () => {
    expect(looksLikeToken(TOKEN)).toBe(true);
    // The owner pasting the wrong thing into the box is the likeliest mistake,
    // and storing it would break every thread with no clue why.
    expect(looksLikeToken("sk-ant-api03-notanoauthtoken-aaaaaaaaaaaaaaaaaaaa")).toBe(false);
    expect(looksLikeToken("my password")).toBe(false);
    expect(looksLikeToken("")).toBe(false);
    expect(looksLikeToken(undefined)).toBe(false);
    expect(looksLikeToken(`  ${TOKEN}  `)).toBe(true);
  });
});

describe("what the credentials file says", () => {
  it("calls the desktop-app husk what it is — not an expired login", () => {
    // Measured on this machine 2026-12-24: this exact shape, and it is why
    // "sign in again" was advice that could not work.
    const husk = { claudeAiOauth: { accessToken: "", refreshToken: "", expiresAt: 0, subscriptionType: "max" } };
    const v = readCredentials(husk, NOW);
    expect(v.state).toBe("none");
    expect(v.why).toMatch(/in memory/i);
  });

  it("treats a refresh token as good, whatever the expiry says", () => {
    const creds = { claudeAiOauth: { accessToken: "a".repeat(40), refreshToken: "r".repeat(40), expiresAt: 1 } };
    expect(readCredentials(creds, NOW).state).toBe("ok");
  });

  it("calls a lapsed login with no way to renew expired", () => {
    const creds = { claudeAiOauth: { accessToken: "a".repeat(40), expiresAt: NOW - 1000 } };
    expect(readCredentials(creds, NOW).state).toBe("expired");
  });

  it("accepts a live access token on its own", () => {
    const creds = { claudeAiOauth: { accessToken: "a".repeat(40), expiresAt: NOW + 60_000 } };
    expect(readCredentials(creds, NOW).state).toBe("ok");
  });

  it("says none when there is no file", () => {
    expect(readCredentials(null, NOW).state).toBe("none");
  });
});

describe("the verdict the health check reports", () => {
  const husk = { state: "none", why: "The Claude app keeps its sign-in in memory…" };
  const good = { state: "ok", why: "" };
  const none = { ok: null, why: "", at: 0 };

  it("is signed in when a long-lived token is saved", () => {
    const v = decide({ hasToken: true, creds: husk, attempt: none });
    expect(v.signedIn).toBe(true);
    expect(v.note).toMatch(/does not expire/i);
  });

  it("is signed OUT on the husk with no token — the bug this fixes", () => {
    // listHarnesses used to answer "available" here purely because the SDK
    // package was installed, so the hub promised a brain it could not deliver.
    const v = decide({ hasToken: false, creds: husk, attempt: none });
    expect(v.signedIn).toBe(false);
    expect(v.fix).toBe("token");
    expect(v.why).toMatch(/in memory/i);
  });

  it("lets a real failed attempt overrule a token that looks fine", () => {
    const v = decide({
      hasToken: true,
      creds: good,
      attempt: { ok: false, why: "Failed to authenticate: OAuth session expired", at: NOW },
    });
    expect(v.signedIn).toBe(false);
    // It already has a token, so the answer is a NEW one, not "go and make one".
    expect(v.fix).toBe("retoken");
  });

  it("ignores a failure that was nothing to do with signing in", () => {
    const v = decide({
      hasToken: true,
      creds: good,
      attempt: { ok: false, why: "ENOENT: no such file or directory", at: NOW },
    });
    expect(v.signedIn).toBe(true);
  });

  it("lets a real success overrule a credentials file that looks empty", () => {
    const v = decide({ hasToken: false, creds: husk, attempt: { ok: true, why: "", at: NOW } });
    expect(v.signedIn).toBe(true);
  });

  it("warns that a credentials-file sign-in is the one that lapses", () => {
    const v = decide({ hasToken: false, creds: good, attempt: none });
    expect(v.signedIn).toBe(true);
    expect(v.note).toMatch(/lapses|long-lived/i);
  });
});
