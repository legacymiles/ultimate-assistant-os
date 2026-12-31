import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

import { firstPick, pickOrder, pickOrderMarkdown, placeWord, withInstalled } from "./pickOrder";

const ROOT = join(__dirname, "..", "..", "..");
const DOC = join(ROOT, "docs", "pick-order.md");

describe("pick order — the owner's firsts", () => {
  it("speaks with Phonon first, always (owner, 2026-12-30)", () => {
    expect(firstPick("voice").id).toBe("phonon");
    expect(firstPick("voice").cost).toBe("free");
  });

  it("draws on free Google Flow first and steps down to Flux 2 on the card", () => {
    const image = pickOrder().find((l) => l.id === "image")!;
    expect(image.rungs.map((r) => r.id)).toEqual(["gflow:nano-banana-3", "gflow:nano-banana-2.1", "wangp:flux2_klein_4b"]);
  });

  it("makes video with free gflow video first, then MiniMax H3 on the card (owner, 2026-12-30)", () => {
    const video = pickOrder().find((l) => l.id === "video")!;
    expect(video.rungs.map((r) => r.id)).toEqual(["gflow-video:veo-3.1-lite", "wangp:minimax_h3", "wangp:wan"]);
    expect(firstPick("video").cost).toBe("free");
  });

  it("puts a free model first for every job", () => {
    for (const l of pickOrder()) {
      if (l.id === "chat") continue; // the chat's default is the owner's Claude, on purpose
      expect(l.rungs[0].cost, l.title).toBe("free");
    }
  });

  it("gives every job a backup — one rung is not a ladder", () => {
    for (const l of pickOrder()) expect(l.rungs.length, l.title).toBeGreaterThan(1);
  });
});

describe("withInstalled", () => {
  it("lists what is on the disk for the job, minus the rungs, biggest first", () => {
    const image = pickOrder().find((l) => l.id === "image")!;
    const out = withInstalled(image, [
      { name: "Flux 2 Klein", kind: "image", what: "x", bytes: 9 },
      { name: "Flux 2 Dev", kind: "image", what: "x", bytes: 2 },
      { name: "Qwen Image", kind: "image", what: "x", bytes: 5 },
      { name: "MiniMax H3", kind: "video", what: "x", bytes: 50 },
    ]);
    expect(out.map((m) => m.name)).toEqual(["Qwen Image", "Flux 2 Dev"]);
  });
});

describe("placeWord", () => {
  it("says first, backup, then the rest by number", () => {
    expect([0, 1, 2, 3].map(placeWord)).toEqual(["Picked first", "Backup", "Then 3rd", "Then 4th"]);
  });
});

describe("docs/pick-order.md", () => {
  it("is the ladders as written in pickOrder.ts", () => {
    const want = pickOrderMarkdown();
    if (process.env.PICK_ORDER_WRITE) writeFileSync(DOC, want);
    const have = readFileSync(DOC, "utf8").replace(/\r\n/g, "\n");
    expect(have, "docs/pick-order.md is stale: PICK_ORDER_WRITE=1 npx vitest run src/lib/ai/pickOrder.test.ts").toBe(want);
  });
});

describe("one voice door", () => {
  // A page that POSTs /api/tts itself skips Phonon on the live site (the Worker
  // cannot reach 127.0.0.1). That is how an app spoke in the wrong voice; every
  // page goes through speakFirst in voice-settings/localPhonon.ts instead.
  const ALLOWED = new Set(["src/lib/voice-settings/localPhonon.ts"]);

  function files(dir: string, out: string[] = []): string[] {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, e.name);
      if (e.isDirectory()) files(p, out);
      else if (/\.(ts|tsx)$/.test(e.name) && !/\.test\.tsx?$/.test(e.name)) out.push(p);
    }
    return out;
  }

  it("no page POSTs /api/tts except through speakFirst", () => {
    const bad = files(join(ROOT, "src"))
      .map((p) => relative(ROOT, p).replace(/\\/g, "/"))
      .filter((rel) => !ALLOWED.has(rel) && !rel.startsWith("src/app/api/"))
      .filter((rel) => /fetch\(\s*["'`]\/api\/tts["'`]\s*,/.test(readFileSync(join(ROOT, rel), "utf8")));
    expect(bad, "speak through speakFirst() in src/lib/voice-settings/localPhonon.ts").toEqual([]);
  }, 60_000);
});
