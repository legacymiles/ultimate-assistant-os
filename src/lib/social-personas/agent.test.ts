import { describe, expect, it } from "vitest";

import { APP_CHANGE, boardNote, offlineHelp, offlineRead, openAiTools, personaLine, systemNote } from "./agent";
import { newPersona } from "./logic";
import type { Board, Draft, Persona } from "./types";

const persona = (over: Partial<Persona> = {}): Persona => ({ ...newPersona({ name: "Barry" }), ...over });
const board = (...personas: Persona[]): Board => ({ version: 1, personas, nicknameOrder: [] });

const draft = (over: Partial<Draft> = {}): Draft =>
  ({
    id: "d1",
    title: "A post",
    hook: "",
    caption: "",
    hashtags: [],
    outline: [],
    notes: "",
    stage: "idea",
    accountIds: [],
    scheduledAt: null,
    media: null,
    results: [],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    ...over,
  }) as Draft;

describe("the tools the studio's chat may pick", () => {
  it("offers every persona tool plus app_change, and nothing that posts", () => {
    const names = openAiTools().map((t) => (t.function as { name: string }).name);
    expect(names).toContain("persona_create");
    expect(names).toContain("persona_plan");
    expect(names).toContain(APP_CHANGE);
    // The gate that matters: no tool in this chat can publish.
    expect(names.filter((n) => /post|publish|send/i.test(n)).filter((n) => n !== APP_CHANGE)).toEqual([]);
  });

  it("gives every tool a description and a schema, so the model is never guessing", () => {
    for (const t of openAiTools()) {
      const f = t.function as { name: string; description: string; parameters: { type: string } };
      expect(f.description.length, f.name).toBeGreaterThan(20);
      expect(f.parameters.type, f.name).toBe("object");
    }
  });
});

describe("what the model is told about the board", () => {
  it("names the real blocker when an account cannot post", () => {
    const line = personaLine(
      persona({
        accounts: [
          { id: "a1", platform: "facebook", handle: "", url: "", connectionId: "c1" },
          { id: "a2", platform: "tiktok", handle: "", url: "" },
        ],
      }),
    );
    expect(line).toContain("Facebook (connected, sync only — no posting permission)");
    expect(line).toContain("TikTok (not connected)");
  });

  it("counts what is scheduled and what is still waiting on approval", () => {
    const line = personaLine(
      persona({
        approvalMode: "required",
        drafts: [draft({ scheduledAt: "2026-12-30T18:00:00Z" }), draft({ id: "d2", scheduledAt: "2026-12-31T18:00:00Z", approvedAt: "2026-12-29T00:00:00Z" })],
      }),
    );
    expect(line).toContain("2 scheduled");
    expect(line).toContain("1 still needing approval");
    expect(line).toContain("approval mode: required");
  });

  it("says plainly when there are no channels at all", () => {
    expect(boardNote(board())).toMatch(/no channels yet/i);
  });

  it("tells the model it cannot post, and that approval is a button", () => {
    const note = systemNote(boardNote(board(persona())));
    expect(note).toMatch(/cannot POST or publish/);
    expect(note).toMatch(/Approve is a button/);
    expect(note).toContain("Barry");
  });
});

describe("reading the sentence with no AI key at all", () => {
  it("starts a channel from a name", () => {
    expect(offlineRead(board(), 'start a channel called "Barry the Barber"')).toEqual({
      name: "persona_create",
      args: { name: "Barry the Barber" },
    });
  });

  it("plans a week for a channel it already has", () => {
    expect(offlineRead(board(persona()), "plan next week for barry")).toEqual({ name: "persona_plan", args: { persona: "Barry", count: 7 } });
  });

  it("takes the number of posts when one was said", () => {
    expect(offlineRead(board(persona()), "plan 10 posts for Barry")).toEqual({ name: "persona_plan", args: { persona: "Barry", count: 10 } });
  });

  it("sets pillars from a plain list", () => {
    expect(offlineRead(board(persona()), "pillars for Barry: teach, show off the shop and sell")).toEqual({
      name: "persona_pillars_set",
      args: { persona: "Barry", pillars: [{ name: "teach" }, { name: "show off the shop" }, { name: "sell" }] },
    });
  });

  it("reads nothing out of a sentence it does not understand, rather than guessing", () => {
    expect(offlineRead(board(persona()), "why did nothing go out last night?")).toBeNull();
    expect(offlineHelp(board(persona()))).toContain("Barry");
  });
});
