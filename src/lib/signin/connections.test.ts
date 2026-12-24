import { describe, expect, it } from "vitest";

import {
  CONNECTION_IDS,
  SESSION_STALE_MS,
  badgeFor,
  connectionById,
  CLAUDE_TOKEN_PREFIX,
  CONNECTIONS,
  looksLikeClaudeToken,
  needsOwner,
  pillFor,
  readClaudeHealth,
  readGflowHealth,
  signInProblem,
  wordsFor,
} from "./connections";

describe("the registry", () => {
  it("holds both borrowed sign-ins and nothing invented", () => {
    expect(CONNECTION_IDS).toEqual(["claude", "gflow"]);
    expect(connectionById("gflow")?.site).toBe("flow.google.com");
    expect(connectionById("claude")?.site).toBe("claude.ai");
    expect(connectionById("nonsense")).toBeNull();
  });

  it("names what still works while each one is out — never a dead end", () => {
    for (const id of CONNECTION_IDS) {
      expect(connectionById(id)!.fallback.length).toBeGreaterThan(20);
    }
  });
});

describe("reading the PC helper about Claude", () => {
  it("reports signed out with the real reason", () => {
    const body = { ok: true, claude: { signedIn: false, why: "…credentials file is empty.", hasToken: false } };
    expect(readClaudeHealth(body)).toEqual({ state: "out", why: "…credentials file is empty.", hasToken: false });
  });

  it("reports signed in when a long-lived token is held", () => {
    const body = { ok: true, claude: { signedIn: true, why: "", hasToken: true } };
    expect(readClaudeHealth(body).state).toBe("in");
    expect(readClaudeHealth(body).hasToken).toBe(true);
  });

  it("does NOT read an older helper's silence as signed in", () => {
    // The whole bug was a surface claiming a brain it could not deliver.
    expect(readClaudeHealth({ ok: true }).state).toBe("unknown");
    expect(readClaudeHealth({ ok: true, claude: {} }).state).toBe("unknown");
  });

  it("says offline when there is no reply at all", () => {
    expect(readClaudeHealth(null).state).toBe("offline");
  });
});

describe("reading gflow about the Google session", () => {
  const fresh = (over: Record<string, unknown> = {}) => ({
    ok: true,
    session: { state: "in", ageMs: 1000, needsSignin: false, signingIn: false, ...over },
  });

  it("is signed in on a fresh verdict", () => {
    expect(readGflowHealth(fresh()).state).toBe("in");
  });

  it("treats a stale verdict as unknown, not as still signed in", () => {
    expect(readGflowHealth(fresh({ ageMs: SESSION_STALE_MS + 1 })).state).toBe("unknown");
  });

  it("surfaces the standing note any process wrote", () => {
    const v = readGflowHealth(fresh({ needsSignin: true, why: "Google has signed the Flow profile out." }));
    expect(v.state).toBe("out");
    expect(v.why).toMatch(/signed the Flow profile out/);
  });

  it("knows when a sign-in window is already open", () => {
    expect(readGflowHealth(fresh({ signingIn: true })).state).toBe("signing");
  });

  it("says offline when the drawer is not running", () => {
    expect(readGflowHealth(null).state).toBe("offline");
    expect(readGflowHealth({ ok: false }).state).toBe("offline");
  });

  it("does NOT read an older gflow's silence as signed in", () => {
    expect(readGflowHealth({ ok: true }).state).toBe("unknown");
  });
});

describe("turning any failure into a button", () => {
  it("recognises gflow's old shell instruction — the error the owner was getting", () => {
    expect(signInProblem("Not signed in. Run `node flow.mjs signin` first.")).toBe("gflow");
  });

  it("recognises the new wording too", () => {
    expect(signInProblem("Google has signed this profile out of Flow.")).toBe("gflow");
  });

  it("recognises Claude's two different refusals", () => {
    expect(signInProblem("Claude isn't signed in on this PC. Open Claude Code…")).toBe("claude");
    expect(signInProblem("Failed to authenticate: OAuth session expired and could not be refreshed")).toBe("claude");
    expect(signInProblem("Not logged in · Please run /login")).toBe("claude");
  });

  it("leaves unrelated failures alone", () => {
    expect(signInProblem("gflow is already drawing a picture.")).toBeNull();
    expect(signInProblem("Your OpenRouter account is out of credit.")).toBeNull();
    expect(signInProblem("")).toBeNull();
    expect(signInProblem(null)).toBeNull();
  });
});

describe("the words the owner reads", () => {
  it("offers a button whenever a sign-in is actually needed", () => {
    expect(wordsFor("gflow", "out").action).toBe("Open the Google sign-in window");
    expect(wordsFor("claude", "out").action).toBe("Sign Claude in");
  });

  it("carries the real reason and what still works", () => {
    const w = wordsFor("gflow", "out", "Google has signed the Flow profile out.");
    expect(w.body).toContain("Google has signed the Flow profile out.");
    expect(w.body).toContain("Flux 2");
    expect(w.tone).toBe("warn");
  });

  it("asks for nothing once it is signed in", () => {
    const w = wordsFor("claude", "in");
    expect(w.action).toBe("");
    expect(w.tone).toBe("ok");
    expect(w.body).toContain("about a year");
  });

  it("tells the owner to look at their screen while signing in", () => {
    const w = wordsFor("gflow", "signing");
    expect(w.body).toMatch(/on your screen/);
    expect(w.action).toBe("");
  });

  it("never repeats the site name it just said in the headline", () => {
    const w = wordsFor("gflow", "out");
    expect(w.headline).toContain("flow.google.com");
    expect(w.sub).not.toBe("flow.google.com");
    // A sentence saying what the dead capability is FOR, not the site name
    // again and not a string of dashes.
    expect(w.sub).toContain("pictures");
    expect(w.sub.endsWith(".")).toBe(true);
    for (const id of CONNECTION_IDS) {
      expect(wordsFor(id, "out").sub.endsWith(".")).toBe(true);
    }
  });

  it("never shows a headline or body that is empty", () => {
    for (const id of CONNECTION_IDS) {
      for (const state of ["in", "out", "signing", "offline", "unknown"] as const) {
        const w = wordsFor(id, state);
        expect(w.headline.length).toBeGreaterThan(5);
        expect(w.body.length).toBeGreaterThan(20);
        expect(w.sub.length).toBeGreaterThan(3);
      }
    }
  });
});

describe("the badge and the dot", () => {
  it("reads in plain words", () => {
    expect(badgeFor("in").label).toBe("Signed in");
    expect(badgeFor("out")).toEqual({ label: "Sign in needed", tone: "warn" });
  });

  it("only nags when something really needs the owner", () => {
    expect(needsOwner({ claude: "in", gflow: "in" })).toBe(false);
    expect(needsOwner({ claude: "in", gflow: "out" })).toBe(true);
    // "Not checked" and "PC off" are not the owner's problem to solve.
    expect(needsOwner({ claude: "unknown", gflow: "offline" })).toBe(false);
  });
});

describe("the pill never repeats the headline", () => {
  it("says what is carrying the work while a session is out", () => {
    expect(pillFor("gflow", "out")).toEqual({ label: "Flux 2 is drawing", tone: "warn" });
    expect(pillFor("claude", "out")).toEqual({ label: "Free cloud brain", tone: "warn" });
    // Not checked yet is not the owner's problem, so the same words go quiet.
    expect(pillFor("gflow", "unknown")).toEqual({ label: "Flux 2 is drawing", tone: "off" });
  });

  it("falls back to the plain badge once there is nothing to stand in for", () => {
    for (const id of CONNECTION_IDS) {
      expect(pillFor(id, "in")).toEqual(badgeFor("in"));
      expect(pillFor(id, "signing")).toEqual(badgeFor("signing"));
      expect(pillFor(id, "offline")).toEqual(badgeFor("offline"));
    }
  });

  it("never prints a word the headline has already said", () => {
    for (const id of CONNECTION_IDS) {
      const w = wordsFor(id, "out");
      expect(w.headline.toLowerCase()).not.toContain(pillFor(id, "out").label.toLowerCase());
    }
  });
});

describe("a wrong paste is caught in the box", () => {
  it("takes a real token shape", () => {
    expect(looksLikeClaudeToken(`${CLAUDE_TOKEN_PREFIX}-01-abcdefghijklmnop`)).toBe(true);
    expect(looksLikeClaudeToken(`  ${CLAUDE_TOKEN_PREFIX}-01-abcdefghijklmnop  `)).toBe(true);
  });

  it("refuses anything that is plainly not one", () => {
    expect(looksLikeClaudeToken("hello")).toBe(false);
    expect(looksLikeClaudeToken("")).toBe(false);
    expect(looksLikeClaudeToken("sk-ant-api03-abcdefghijklmnopqrst")).toBe(false);
    // Pasted with the command still attached.
    expect(looksLikeClaudeToken(`${CLAUDE_TOKEN_PREFIX}-01-abc def`)).toBe(false);
    // Right prefix, obviously truncated.
    expect(looksLikeClaudeToken(`${CLAUDE_TOKEN_PREFIX}-01`)).toBe(false);
  });

  it("tells the owner what the button is about to do", () => {
    for (const id of CONNECTION_IDS) {
      expect(CONNECTIONS[id].after.length).toBeGreaterThan(30);
    }
  });
});
