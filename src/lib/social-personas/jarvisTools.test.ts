import { describe, expect, it } from "vitest";

import { purposeById, purposeNote } from "@/lib/jarvis-chat/purposes";
import { PERSONA_TOOLS, isPersonaTool, summarisePersona } from "./jarvisTools";

describe("the studio's own tools", () => {
  it("knows its own and nothing else", () => {
    expect(PERSONA_TOOLS.map((t) => t.name)).toEqual([
      "persona_create",
      "persona_update",
      "persona_sample_add",
      "persona_pillars_set",
      "persona_plan",
    ]);
    expect(isPersonaTool("persona_plan")).toBe(true);
    expect(isPersonaTool("video_plan")).toBe(false);
    expect(isPersonaTool("")).toBe(false);
  });

  it("asks for the one thing each tool cannot work without", () => {
    const required = Object.fromEntries(PERSONA_TOOLS.map((t) => [t.name, (t.parameters as { required?: string[] }).required]));
    expect(required.persona_create).toEqual(["name"]);
    expect(required.persona_update).toEqual(["persona"]);
    expect(required.persona_sample_add).toEqual(["persona", "text"]);
    expect(required.persona_pillars_set).toEqual(["persona", "pillars"]);
    expect(required.persona_plan).toEqual(["persona"]);
  });

  it("tells the model not to invent facts about a business", () => {
    const create = PERSONA_TOOLS.find((t) => t.name === "persona_create")!;
    expect(create.description).toMatch(/never invent/i);
  });

  it("promises, in the planner's own description, that it schedules nothing", () => {
    // The model reads this. If it ever starts believing persona_plan posts,
    // it will tell the owner their week is live when it is not.
    const plan = PERSONA_TOOLS.find((t) => t.name === "persona_plan")!;
    expect(plan.description).toMatch(/UNAPPROVED/);
    expect(plan.description).toMatch(/never schedules or posts/i);
  });

  it("says that setting pillars replaces the whole set", () => {
    const set = PERSONA_TOOLS.find((t) => t.name === "persona_pillars_set")!;
    expect(set.description).toMatch(/REPLACES/);
  });

  it("cannot publish anything — posting stays a button", () => {
    // The guarantee the studio is sold on: a draft reaches the calendar and
    // waits. If a tool here ever gains the power to post, this fails first.
    const surface = JSON.stringify(PERSONA_TOOLS).toLowerCase();
    for (const verb of ["publish", "post_now", "go_live"]) expect(surface).not.toContain(verb);
  });
});

describe("summarisePersona — the words on the confirm card", () => {
  it("names the channel being started, not the tool", () => {
    expect(summarisePersona("persona_create", { name: "Barry", shelf: "Trolling agent" })).toBe(
      "Start a new channel called Barry — Trolling agent.",
    );
  });

  it("says which fields an update touches", () => {
    expect(summarisePersona("persona_update", { persona: "Barry", voice: "short bars", audience: "" })).toBe(
      "Update Barry: voice.",
    );
  });

  it("names the pillars being set, and warns when none were", () => {
    expect(summarisePersona("persona_pillars_set", { persona: "Barry", pillars: [{ name: "Teach" }, { name: "Prove" }] })).toBe(
      "Set Barry's pillars to Teach, Prove.",
    );
    expect(summarisePersona("persona_pillars_set", { persona: "Barry", pillars: "nonsense" })).toContain("(none)");
  });

  it("says how many posts a plan makes, and that none go out", () => {
    expect(summarisePersona("persona_plan", { persona: "Barry", count: 14 })).toBe(
      "Plan 14 posts for Barry — unapproved, nothing scheduled.",
    );
    expect(summarisePersona("persona_plan", { persona: "Barry" })).toContain("7 posts");
  });

  it("makes an off-brand sample unmistakable", () => {
    expect(summarisePersona("persona_sample_add", { persona: "Barry", label: "off" })).toContain("how NOT to sound");
  });

  it("returns null for a tool it does not own, rather than a wrong line", () => {
    expect(summarisePersona("video_plan", { channel: "Barry" })).toBe(null);
  });

  it("survives a call with nothing in it", () => {
    expect(summarisePersona("persona_create", {})).toBe("Start a new channel called (unnamed).");
  });
});

describe("the content lane", () => {
  const content = purposeById("content");

  it("exists and reaches for these tools first", () => {
    expect(content.id).toBe("content");
    for (const t of PERSONA_TOOLS) expect(content.tools).toContain(t.name);
  });

  it("carries the video tools too, because a channel IS a persona here", () => {
    expect(content.tools).toEqual(expect.arrayContaining(["video_plan", "video_fill_calendar", "video_ideas_generate"]));
  });

  it("is told it is specialised AND that it may never refuse", () => {
    // Both halves or it is a bug: one alone makes the chat either refuse
    // everything off-lane or ignore the lane entirely.
    const note = purposeNote(content);
    expect(note).toMatch(/off-lane here, not forbidden/i);
    expect(note).toMatch(/Never tell .* something is not what this chat is for/i);
  });
});
