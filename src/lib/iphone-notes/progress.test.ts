// ---------------------------------------------------------------------------
// What the card says, and offers, while a note's build runs.
//
// The ones that matter are where the build waits on the owner. A builder that
// stopped on READY used to read as "Working" for ever, because the card only
// looked for links it no longer prints, so finished work never went live.
// ---------------------------------------------------------------------------

import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import { describe, expect, it, vi } from "vitest";
import { emptyThread } from "@/lib/new-jarvis/harness/model";
import type { PublishSummary, ThreadSummary, ThreadView, ToolRow } from "@/lib/new-jarvis/harness/types";
import type { NoteBuildView } from "./useBuild";

const shown = vi.hoisted(() => ({ view: null as unknown }));
vi.mock("@/lib/iphone-notes/useBuild", () => ({ useNoteBuild: () => shown.view }));

import { BuiltPanel } from "@/components/iphone-notes/BuiltPanel";
import { buildOpen, draftFor, type DraftBuild } from "./draft";
import type { ItemView, NoteView } from "./engine";
import { isOver, readProgress, type BuildProgress } from "./progress";

const tool = (name: string, status = "ok") => ({ name, status, title: `${name} something` }) as unknown as ToolRow;
const view = (text = "", tools: ToolRow[] = [], more: Partial<ThreadView> = {}): ThreadView => ({
  ...emptyThread(),
  turns: [{ id: "t", text, tools, status: "done" } as unknown as ThreadView["turns"][number]],
  ...more,
});
const ship = (state: PublishSummary["state"], more: Partial<PublishSummary> = {}) =>
  ({ publish: { state, step: "Sending it to GitHub", why: "", pr: "", url: "https://site.app/apps/x", ...more } }) as ThreadSummary;

const READY = view("Done.\nREADY: the buttons are bigger");

describe("readProgress", () => {
  it("counts the steps, and shows only the last few", () => {
    const p = readProgress("working", view("", ["a", "b", "c", "d", "e"].map((t) => tool(t))), null);
    expect(p).toMatchObject({ phase: "working", line: "Working · 5 steps so far" });
    expect(p.steps.map((s) => s.tool)).toEqual(["b", "c", "d", "e"]);
    expect(readProgress("working", view("", [tool("a")]), null).line).toBe("Working · 1 step so far");
  });

  it("waits for the owner when the builder stops on READY", () => {
    expect(readProgress("done", READY, null)).toMatchObject({ phase: "ready", what: "the buttons are bigger", failing: false, tried: false, error: "" });
  });

  it("is not ready while the PC is still checking it", () => {
    expect(readProgress("checking", READY, null).phase).toBe("working");
  });

  it("still offers a build whose checks fail, and says they do", () => {
    const p = readProgress("unverified", READY, null);
    expect(p).toMatchObject({ phase: "ready", failing: true });
    expect(p.error).toMatch(/checks still fail/);
  });

  it("follows Ship it to live, and comes back with the reason when it stops", () => {
    expect(readProgress("done", READY, ship("working"))).toMatchObject({ phase: "shipping", line: "Sending it to GitHub…" });
    expect(readProgress("done", READY, ship("live", { pr: "https://g/pull/1" }))).toMatchObject({ phase: "ended", pr: "https://g/pull/1", preview: "https://site.app/apps/x" });
    expect(readProgress("done", READY, ship("held", { why: "It clashes." }))).toMatchObject({ phase: "ready", held: true, error: "It clashes." });
    expect(readProgress("done", READY, ship("failed", { why: "GitHub said no." }))).toMatchObject({ phase: "ready", held: false, tried: true, error: "GitHub said no." });
  });

  it("puts a permission gate above everything but shipping", () => {
    const p = readProgress("asking", view("", [tool("Read")], { liveGate: { gateId: "g", name: "x", title: "Read a folder" } as ThreadView["liveGate"] }), null);
    expect(p).toMatchObject({ phase: "asking", gate: "Read a folder" });
  });

  it("never claims a build that stopped without finishing went live", () => {
    const p = readProgress("done", view("I tried.\nPreview: none\nThe typecheck fails in page.tsx."), null);
    expect(p).toMatchObject({ phase: "stopped", preview: "", error: "The typecheck fails in page.tsx." });
  });

  it("stops following only what cannot change again", () => {
    const over = (p: BuildProgress) => isOver(p);
    expect(over(readProgress("lost", view(), null))).toBe(true);
    expect(over(readProgress("done", READY, ship("live")))).toBe(true);
    // The owner can still say more to these in the thread.
    expect(over(readProgress("done", READY, null))).toBe(false);
    expect(over(readProgress("failed", view(), null))).toBe(false);
  });
});

describe("the panel", () => {
  const built: DraftBuild = { threadId: "t1", startedAt: new Date().toISOString(), where: "pc" };
  const buttons = (progress: BuildProgress, more: Partial<NoteBuildView> = {}) => {
    shown.view = { progress, busy: "", error: "", lookUrl: "", ship: async () => {}, look: async () => {}, ...more };
    const html = renderToStaticMarkup(
      createElement(BuiltPanel, { note: { id: "n", title: "N" } as NoteView, item: { id: "i" } as ItemView, draft: draftFor({ text: "Bigger" }), built, act: async () => ({}) as never }),
    );
    return [...html.matchAll(/<(?:button|a)\b[^>]*>(.*?)<\/(?:button|a)>/g)].map((m) => m[1].replace(/<svg.*?<\/svg>/g, "").trim());
  };

  it("has a way forward in every state that waits on the owner", () => {
    expect(buttons(readProgress("done", READY, null))).toEqual(["Look at it first", "Ship it", "Change something"]);
    expect(buttons(readProgress("unverified", READY, null))).toContain("Ship it anyway");
    expect(buttons(readProgress("done", READY, ship("held")))).toContain("Ship it anyway");
    expect(buttons(readProgress("done", READY, ship("failed")))).toContain("Try again");
    expect(buttons(readProgress("lost", view(), null))).toEqual(["Build it again"]);
    expect(buttons(readProgress("failed", view(), null))).toEqual(["Build it again", "Watch it work"]);
    expect(buttons(readProgress("done", READY, ship("live")))).toEqual(["Open it"]);
  });

  it("offers no Ship it while it is already shipping", () => {
    expect(buttons(readProgress("done", READY, ship("working")))).toEqual(["Watch it work"]);
  });
});

describe("buildOpen", () => {
  const now = Date.parse("2026-12-29T12:00:00Z");
  const note = (build: Partial<DraftBuild>, state = "done") => ({
    items: [{ state, draft: { ...draftFor({ text: "x" }), build: { threadId: "t", startedAt: "2026-12-29T10:00:00Z", where: "pc" as const, ...build } } }],
  });
  it("keeps a note in Waiting until its build is live", () => {
    expect(buildOpen(note({}), now)).toBe(true);
    expect(buildOpen(note({ preview: "https://x" }), now)).toBe(false);
    expect(buildOpen(note({ where: "queue" }), now)).toBe(false);
    expect(buildOpen(note({ startedAt: "2026-12-20T10:00:00Z" }), now)).toBe(false);
    expect(buildOpen(note({}, "declined"), now)).toBe(false);
  });
});
