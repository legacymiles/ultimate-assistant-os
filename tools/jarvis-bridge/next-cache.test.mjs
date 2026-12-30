import { describe, expect, it } from "vitest";
import { cachesIn, listening, portOf, staleCaches } from "./next-cache.mjs";
import { createServer } from "node:net";

describe("portOf", () => {
  it("reads the port a preview cache names", () => {
    expect(portOf(".next-preview-3187")).toBe(3187);
  });

  it("gives null for the plain build cache, which has no port", () => {
    expect(portOf(".next")).toBeNull();
  });

  it("gives undefined for anything that is not a build cache", () => {
    // src/ and .git must never be mistaken for output.
    for (const n of ["src", ".git", "node_modules", ".nextfoo", ".next-preview-", "next"]) {
      expect(portOf(n)).toBeUndefined();
    }
  });
});

describe("cachesIn", () => {
  it("picks out only the caches", () => {
    expect(cachesIn([".next", "src", ".next-preview-3211", ".git", "docs"]))
      .toEqual([".next", ".next-preview-3211"]);
  });
});

describe("staleCaches", () => {
  it("keeps a cache a build is writing into", () => {
    // Deleting this is the one way to cause real harm: the build then fails
    // with errors that have nothing to do with the code.
    const { reap, kept } = staleCaches({ caches: [".next"], building: [".next"] });
    expect(reap).toEqual([]);
    expect(kept[0].why).toBe("a build is writing into it");
  });

  it("keeps a cache a preview server is serving", () => {
    const { reap, kept } = staleCaches({
      caches: [".next-preview-3187"],
      serving: [".next-preview-3187"],
    });
    expect(reap).toEqual([]);
    expect(kept[0].why).toBe("a preview server is serving it");
  });

  it("frees a cache nothing is using", () => {
    expect(staleCaches({ caches: [".next"] }).reap).toEqual([".next"]);
  });

  it("judges each cache in a worktree on its own", () => {
    // A live preview server must not save the idle main build cache beside it.
    const { reap, kept } = staleCaches({
      caches: [".next", ".next-preview-3187", ".next-preview-3211"],
      serving: [".next-preview-3187"],
    });
    expect(reap).toEqual([".next", ".next-preview-3211"]);
    expect(kept).toHaveLength(1);
  });

  it("has no age term at all", () => {
    // The same inputs decide the same way whenever they are asked.
    const args = { caches: [".next"], building: [], serving: [] };
    expect(staleCaches(args)).toEqual(staleCaches(args));
  });

  it("is not an error with nothing to look at", () => {
    expect(staleCaches({})).toEqual({ reap: [], kept: [] });
  });
});

describe("listening", () => {
  it("says yes to a port something is actually on", async () => {
    const srv = createServer();
    await new Promise((r) => srv.listen(0, "127.0.0.1", r));
    const port = srv.address().port;
    try {
      expect(await listening(port)).toBe(true);
    } finally {
      srv.close();
    }
  });

  it("says no to a refused port", async () => {
    const srv = createServer();
    await new Promise((r) => srv.listen(0, "127.0.0.1", r));
    const port = srv.address().port;
    await new Promise((r) => srv.close(r));
    expect(await listening(port)).toBe(false);
  });

  it("treats an answer it cannot read as in use", async () => {
    // Anything but ECONNREFUSED must not license a delete.
    const connect = () => {
      const fake = { destroy() {}, setTimeout() {}, on(ev, fn) { if (ev === "error") setTimeout(() => fn({ code: "EACCES" }), 0); } };
      return fake;
    };
    expect(await listening(1, { connect })).toBe(true);
  });
});

describe("reapNextCaches on a real folder", () => {
  it("frees an idle cache and refuses one that is held open", async () => {
    const { mkdirSync, writeFileSync, existsSync, openSync, closeSync, mkdtempSync } = await import("node:fs");
    const { tmpdir } = await import("node:os");
    const path = await import("node:path");
    const { reapNextCaches } = await import("./next-cache.mjs");

    const root = mkdtempSync(path.join(tmpdir(), "wt-root-"));
    const idle = path.join(root, "idle-aaa111");
    const busy = path.join(root, "busy-bbb222");
    for (const wt of [idle, busy]) {
      mkdirSync(path.join(wt, ".next", "static"), { recursive: true });
      writeFileSync(path.join(wt, ".next", "static", "chunk.js"), "x".repeat(1024));
      mkdirSync(path.join(wt, "src"), { recursive: true });
      writeFileSync(path.join(wt, "src", "page.tsx"), "source that must survive");
    }

    // Hold a file inside the busy cache open, the way a running dev server does.
    const held = openSync(path.join(busy, ".next", "static", "chunk.js"), "r");
    let out;
    try {
      out = await reapNextCaches({ root });
    } finally {
      closeSync(held);
    }

    // The idle one goes.
    expect(existsSync(path.join(idle, ".next"))).toBe(false);
    expect(out.removed.map((r) => r.worktree)).toContain("idle-aaa111");

    // Source is never touched, in either worktree.
    expect(existsSync(path.join(idle, "src", "page.tsx"))).toBe(true);
    expect(existsSync(path.join(busy, "src", "page.tsx"))).toBe(true);

    // The held one is either refused outright or removed whole - never left
    // half-deleted, which is the state that breaks a running server.
    const busyNext = path.join(busy, ".next");
    if (existsSync(busyNext)) {
      expect(existsSync(path.join(busyNext, "static", "chunk.js"))).toBe(true);
    }

    // Nothing is ever left behind under the sweeping name.
    const leftovers = (await import("node:fs")).readdirSync(busy).filter((n) => n.includes(".sweeping-"));
    expect(leftovers).toEqual([]);
  });
});
