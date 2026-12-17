import { describe, expect, it } from "vitest";
import { personaSourcesFrom } from "./personas";
import type { Board } from "@/lib/social-personas/types";

function board(personas: unknown[]): Board {
  return { version: 1, personas, nicknameOrder: [] } as unknown as Board;
}

describe("personaSourcesFrom", () => {
  it("returns one source per account, named by persona and platform", () => {
    const out = personaSourcesFrom(
      board([
        {
          id: "p1",
          name: "Alex",
          accounts: [
            { id: "a1", platform: "instagram", handle: "alexruns", url: "https://instagram.com/alexruns" },
            { id: "a2", platform: "tiktok", handle: "@alexruns", url: "https://tiktok.com/@alexruns" },
          ],
        },
      ]),
    );
    expect(out).toHaveLength(2);
    expect(out[0]).toMatchObject({ id: "p1:a1", persona: "Alex", platform: "instagram", handle: "@alexruns" });
    // A handle already written with @ is not given a second one.
    expect(out[1].handle).toBe("@alexruns");
  });

  it("skips an account with no address, and a persona with no accounts", () => {
    const out = personaSourcesFrom(
      board([
        { id: "p1", name: "Alex", accounts: [{ id: "a1", platform: "x", url: "" }] },
        { id: "p2", name: "Sam" },
      ]),
    );
    expect(out).toEqual([]);
  });

  it("does not throw on an empty or missing board", () => {
    expect(personaSourcesFrom(null)).toEqual([]);
    expect(personaSourcesFrom(board([]))).toEqual([]);
  });
});
