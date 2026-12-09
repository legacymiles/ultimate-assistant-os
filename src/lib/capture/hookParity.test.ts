import { describe, expect, it } from "vitest";
import { scrub } from "./scrub";
// The Claude Code hook is plain Node and cannot import this app's TypeScript,
// so it carries its own copy of the scrubbing patterns. This file is what
// stops that copy drifting into being the weaker of the two.
import { ownTurns, scrubText, worthSending } from "../../../scripts/capture-hook.mjs";

const CASES = [
  "DB_PASSWORD=hunter2 is set",
  "my password: correct horse battery",
  "use api_key = sk-abcdefghijklmnopqrstuvwx",
  "token: ghp_abcdefghijklmnopqrstuvwxyz1234",
  "Authorization: Bearer abcdefghijklmnopqrst",
  "card 4111 1111 1111 1111 on file",
  "SERVICE_ROLE_KEY=eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.abcdef",
  "pin: 4821",
  "i paid for a subscription on https://beta-bridge.simplefin.org/, $15 a year",
  "renews 2027-12-08 and costs $15.00",
];

describe("the hook's scrubber matches the app's", () => {
  for (const text of CASES) {
    it(`agrees on: ${text.slice(0, 44)}`, () => {
      expect(scrubText(text)).toBe(scrub(text));
    });
  }
});

describe("the hook reads only the owner's typed words", () => {
  const line = (obj: unknown) => `${JSON.stringify(obj)}\n`;

  it("keeps plain user turns and drops the assistant's", () => {
    const jsonl =
      line({ message: { role: "user", content: "I subscribed to SimpleFIN, $15 a year" } }) +
      line({ message: { role: "assistant", content: "Noted — I'll log that for you." } });
    expect(ownTurns(jsonl)).toEqual(["I subscribed to SimpleFIN, $15 a year"]);
  });

  it("drops tool results, which arrive wearing the user's role", () => {
    const jsonl = line({
      message: { role: "user", content: [{ type: "tool_result", content: "password=hunter2" }] },
    });
    expect(ownTurns(jsonl)).toEqual([]);
  });

  it("drops command output and system reminders", () => {
    const jsonl =
      line({ message: { role: "user", content: "<command-name>/clear</command-name>" } }) +
      line({ message: { role: "user", content: "<system-reminder>be good</system-reminder>" } }) +
      line({ message: { role: "user", content: "I cancelled Adobe today" } });
    expect(ownTurns(jsonl)).toEqual(["I cancelled Adobe today"]);
  });

  it("takes text blocks out of a structured turn", () => {
    const jsonl = line({
      message: { role: "user", content: [{ type: "text", text: "my car insurance is $142 a month" }] },
    });
    expect(ownTurns(jsonl)[0]).toContain("$142");
  });

  it("survives a corrupt line rather than losing the transcript", () => {
    const jsonl = "{not json\n" + line({ message: { role: "user", content: "I bought a printer" } });
    expect(ownTurns(jsonl)).toEqual(["I bought a printer"]);
  });
});

describe("only the owner's own typed words count as a turn", () => {
  const line = (obj: unknown) => JSON.stringify(obj) + String.fromCharCode(10);

  it("drops a skill body injected into a user turn", () => {
    const jsonl = line({
      type: "user",
      message: {
        role: "user",
        content:
          "Base directory for this skill: C:/Users/x/.claude/skills/app-pipeline — the owner pays $20/mo for this",
      },
    });
    expect(ownTurns(jsonl)).toEqual([]);
  });

  it("drops a plugin's message", () => {
    const jsonl = line({
      type: "user",
      message: { role: "user", content: "The site-features plugin sent a message: Build X with 10 features" },
    });
    expect(ownTurns(jsonl)).toEqual([]);
  });

  it("drops a compaction summary, which is mostly the assistant's own prose", () => {
    const jsonl = line({
      type: "user",
      message: {
        role: "user",
        content:
          "This session is being continued from a previous conversation that ran out of context. The user paid $15 for SimpleFIN.",
      },
    });
    expect(ownTurns(jsonl)).toEqual([]);
  });

  it("drops a prompt replayed as an api-request-blob, so one message is not counted twice", () => {
    const jsonl =
      line({ type: "user", message: { role: "user", content: "i pay $15/yr for simplefin" } }) +
      line({ type: "api-request-blob", message: { role: "user", content: [{ type: "text", text: "i pay $15/yr for simplefin" }] } });
    expect(ownTurns(jsonl)).toEqual(["i pay $15/yr for simplefin"]);
  });

  it("still keeps a plain message that happens to mention a skill", () => {
    const jsonl = line({ type: "user", message: { role: "user", content: "run the app-pipeline skill on this" } });
    expect(ownTurns(jsonl)).toEqual(["run the app-pipeline skill on this"]);
  });
});

describe("the hook stays off the network for a coding session", () => {
  it("sends nothing for pure build talk", () => {
    expect(
      worthSending([
        "make the hero dark",
        "fix the build on src/lib/capture/gate.ts",
        "run the tests again",
        "ok do it",
      ]),
    ).toBe(false);
  });

  it("sends when a real fact is in there", () => {
    expect(worthSending(["fix the build", "i paid for a subscription on simplefin, $15/yr"])).toBe(true);
  });
});
