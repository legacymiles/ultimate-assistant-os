import { describe, expect, it, vi } from "vitest";
import { askBrain, plainReason, type BrainReply, type RungRunner } from "./index";
import { exhaustedMessage, FREE_BRAIN_MODEL, isAbort, ladder, stepNote } from "./ladder";

const PLAN = "claude-subscription:claude-opus-5-5";
const LOCAL = "local:huihui-qwen3.5-4b-abliterated";
/** The floor every ladder now ends on, so a turn cannot run out of brains. */
const FREE = { brain: "free", model: FREE_BRAIN_MODEL };

describe("ladder", () => {
  it("puts the owner's plan first when they picked it, and keeps the cloud behind it", () => {
    expect(ladder({ model: PLAN, planReachable: true })).toEqual([
      { brain: "plan", model: "claude-opus-5-5" },
      // NOT "claude-subscription:…" — that is not an OpenRouter id and would 404.
      { brain: "cloud", model: "" },
      FREE,
    ]);
  });

  it("puts the owner's own GPU first when they picked it, and keeps the cloud behind it", () => {
    expect(ladder({ model: LOCAL, planReachable: true, localReachable: true })).toEqual([
      // The name Bionic answers to, never the hub's "local:…" id.
      { brain: "local", model: "huihui-qwen3.5-4b-abliterated" },
      // A local pick falls to the cloud's DEFAULT: "local:…" is not an
      // OpenRouter id any more than "claude-subscription:…" is.
      { brain: "cloud", model: "" },
      FREE,
    ]);
  });

  it("drops the local rung when Bionic isn't answering, so a closed PC is not a dead end", () => {
    expect(ladder({ model: LOCAL, planReachable: true })).toEqual([{ brain: "cloud", model: "" }, FREE]);
  });

  it("treats Bionic as closed unless told otherwise", () => {
    // The default matters: assuming the PC is serving is what offers a brain
    // that cannot answer.
    expect(ladder({ model: LOCAL, planReachable: false }).some((r) => r.brain === "local")).toBe(false);
  });

  it("never steps a cloud pick down to the local GPU", () => {
    // The plan is a backstop for a cloud pick; a 4B model on a laptop is not.
    // It is slower and weaker, and nobody asked for it.
    expect(ladder({ model: "deepseek/deepseek-v4.1-flash", planReachable: true, localReachable: true })).not.toContainEqual(
      expect.objectContaining({ brain: "local" }),
    );
  });

  it("drops the plan rung when the PC isn't reachable", () => {
    expect(ladder({ model: PLAN, planReachable: false })).toEqual([{ brain: "cloud", model: "" }, FREE]);
  });

  it("asks the plan for its default when the pick names no version", () => {
    expect(ladder({ model: "claude-subscription", planReachable: true })[0]).toEqual({ brain: "plan", model: "" });
  });

  it("keeps a cloud pick's own model, with the plan as the backstop", () => {
    expect(ladder({ model: "deepseek/deepseek-v4.1-flash", planReachable: true })).toEqual([
      { brain: "cloud", model: "deepseek/deepseek-v4.1-flash" },
      { brain: "plan", model: "" },
      FREE,
    ]);
  });

  it("drops the backstop when a surface forbids changing vendor", () => {
    expect(ladder({ model: "deepseek/deepseek-v4.1-flash", planReachable: true, planBackstop: false })).toEqual([
      { brain: "cloud", model: "deepseek/deepseek-v4.1-flash" },
      FREE,
    ]);
  });

  it("lets a spoken surface prefer the cloud while keeping the plan", () => {
    expect(ladder({ model: PLAN, planReachable: true, prefer: "cloud" })).toEqual([
      { brain: "cloud", model: "" },
      { brain: "plan", model: "claude-opus-5-5" },
      FREE,
    ]);
  });

  it("still has the free floor when the PC is off and the cloud is forbidden", () => {
    // Auto is a cloud pick, so there IS a rung — the empty case is plan-only
    // with no PC, which is what a phone with a subscription pick looks like.
    // Even then the free rung is there: that is the whole point of a floor.
    expect(ladder({ model: PLAN, planReachable: false, planBackstop: false })).toEqual([{ brain: "cloud", model: "" }, FREE]);
  });

  it("drops the free floor only when a surface asks it to", () => {
    expect(ladder({ model: PLAN, planReachable: false, freeBackstop: false })).toEqual([{ brain: "cloud", model: "" }]);
  });

  it("never stacks two free rungs when the owner picked the free model by hand", () => {
    expect(ladder({ model: FREE_BRAIN_MODEL, planReachable: false })).toEqual([{ brain: "cloud", model: FREE_BRAIN_MODEL }]);
  });
});

describe("stepNote", () => {
  it("names the plan as the one that could not answer, and the cloud as the one that did", () => {
    const note = stepNote({ brain: "plan", model: "" }, { brain: "cloud", model: "" }, "Claude isn't signed in on this PC.");
    expect(note).toContain("Your PC's Claude couldn't take this step");
    expect(note).toContain("Claude isn't signed in on this PC");
    expect(note).toContain("the cloud model answered instead");
  });

  it("works the other way round", () => {
    const note = stepNote({ brain: "cloud", model: "x/y" }, { brain: "plan", model: "" }, "out of credit");
    expect(note).toMatch(/^The cloud model couldn't take this step \(out of credit\)/);
    expect(note).toContain("your own Claude plan answered instead");
  });

  it("reads as a sentence when there is no reason to give", () => {
    expect(stepNote({ brain: "plan", model: "" }, { brain: "cloud", model: "" }, "")).toBe(
      "Your PC's Claude couldn't take this step — the cloud model answered instead.",
    );
  });
});

describe("exhaustedMessage", () => {
  it("passes a single failure through, so the one real reason is not buried", () => {
    expect(exhaustedMessage([{ rung: { brain: "cloud", model: "" }, why: "Your OpenRouter key isn't working." }])).toBe(
      "Your OpenRouter key isn't working.",
    );
  });

  it("says one shared cause once, with what to do", () => {
    const why = "the connection dropped, so check your internet";
    const msg = exhaustedMessage([{ rung: { brain: "cloud", model: "" }, why }, { rung: { brain: "free", model: "" }, why }]);
    expect(msg.match(/connection dropped/g)).toHaveLength(1);
    expect(msg).toContain("press Again");
  });

  it("puts browser shorthand into plain words", () => {
    expect(plainReason("Failed to fetch")).toContain("check your internet");
    expect(plainReason("unauthorized")).toContain("sign in again");
    expect(plainReason("rate limited")).toContain("try again in a minute");
    expect(plainReason("Your OpenRouter account is out of credit.")).toBe("Your OpenRouter account is out of credit.");
  });

  it("steps down past an empty answer instead of showing a blank reply", async () => {
    let n = 0;
    const out = await askBrain({ model: "", planReachable: false, plan: async () => ({ text: "" }), cloud: async () => (++n === 1 ? { text: " " } : { text: "Two meetings." }) });
    expect(out.text).toBe("Two meetings.");
    expect(out.note).toContain("empty answer");
  });

  it("names BOTH when both failed", () => {
    const msg = exhaustedMessage([
      { rung: { brain: "plan", model: "" }, why: "Claude isn't signed in on this PC." },
      { rung: { brain: "cloud", model: "" }, why: "Your OpenRouter account is out of credit." },
    ]);
    expect(msg).toContain("Neither brain could answer");
    expect(msg).toContain("isn't signed in");
    expect(msg).toContain("out of credit");
  });
});

describe("isAbort", () => {
  it("is true for the owner pressing stop", () => {
    expect(isAbort(Object.assign(new Error("The user aborted a request."), { name: "AbortError" }))).toBe(true);
  });

  it("is FALSE for a timeout — a slow brain must step down, not end the turn", () => {
    expect(isAbort(Object.assign(new Error("signal timed out"), { name: "TimeoutError" }))).toBe(false);
  });

  it("recognises the PC brain's own word for it", () => {
    expect(isAbort(new Error("Stopped."))).toBe(true);
  });

  it("is false for an ordinary failure", () => {
    expect(isAbort(new Error("Claude isn't signed in on this PC."))).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// askBrain — the behaviour the owner actually hit.
// ---------------------------------------------------------------------------

const reply = (text: string): BrainReply => ({ toolCall: null, text });

describe("askBrain", () => {
  it("answers on the owner's plan when it works, with no note", async () => {
    const plan: RungRunner = vi.fn(async () => reply("from the plan"));
    const cloud: RungRunner = vi.fn(async () => reply("from the cloud"));

    const out = await askBrain({ model: PLAN, planReachable: true, plan, cloud });

    expect(out.text).toBe("from the plan");
    expect(out.brain).toBe("plan");
    expect(out.note).toBe("");
    expect(cloud).not.toHaveBeenCalled();
  });

  it("falls through to the cloud when the PC's Claude isn't signed in — the bug this fixes", async () => {
    const plan: RungRunner = vi.fn(async () => {
      throw new Error("Claude isn't signed in on this PC. Open Claude Code…");
    });
    const cloud: RungRunner = vi.fn(async () => reply("from the cloud"));
    const notes: string[] = [];

    const out = await askBrain({ model: PLAN, planReachable: true, plan, cloud, onNote: (n) => notes.push(n) });

    expect(out.text).toBe("from the cloud");
    expect(out.brain).toBe("cloud");
    expect(out.note).toContain("Your PC's Claude couldn't take this step");
    // Said while the turn was still running, not only at the end.
    expect(notes).toEqual([out.note]);
  });

  it("asks the cloud for its default, never for the subscription id", async () => {
    const cloud: RungRunner = vi.fn(async () => reply("ok"));
    await askBrain({
      model: PLAN,
      planReachable: true,
      plan: async () => {
        throw new Error("nope");
      },
      cloud,
    });
    expect(cloud).toHaveBeenCalledWith({ brain: "cloud", model: "" });
  });

  it("falls the other way too: a dead cloud lands on the owner's plan", async () => {
    const out = await askBrain({
      model: "deepseek/deepseek-v4.1-flash",
      planReachable: true,
      plan: async () => reply("from the plan"),
      cloud: async () => {
        throw new Error("Your OpenRouter account is out of credit.");
      },
    });
    expect(out.brain).toBe("plan");
    expect(out.note).toContain("your own Claude plan answered instead");
  });

  it("does NOT spend cloud credit on a turn the owner stopped", async () => {
    const cloud: RungRunner = vi.fn(async () => reply("from the cloud"));
    const stop = Object.assign(new Error("aborted"), { name: "AbortError" });

    await expect(
      askBrain({
        model: PLAN,
        planReachable: true,
        plan: async () => {
          throw stop;
        },
        cloud,
      }),
    ).rejects.toBe(stop);
    expect(cloud).not.toHaveBeenCalled();
  });

  it("steps down on a TIMEOUT, which is not a stop", async () => {
    const out = await askBrain({
      model: PLAN,
      planReachable: true,
      plan: async () => {
        throw Object.assign(new Error("signal timed out"), { name: "TimeoutError" });
      },
      cloud: async () => reply("from the cloud"),
    });
    expect(out.brain).toBe("cloud");
  });

  // All THREE rungs, since the free floor went in: the owner's 7 Dec 2026
  // failure named two brains and stopped, with the third never asked.
  it("fails only when every brain failed, and says what each one said", async () => {
    await expect(
      askBrain({
        model: PLAN,
        planReachable: true,
        plan: async () => {
          throw new Error("Claude isn't signed in on this PC.");
        },
        cloud: async () => {
          throw new Error("Your OpenRouter account is out of credit.");
        },
        free: async () => {
          throw new Error("The free model is busy right now.");
        },
      }),
    ).rejects.toThrow(/No brain could answer.*signed in.*out of credit.*busy right now/s);
  });

  // The rung that would have saved the turn. The chat had a working free model
  // one call away and ended the turn with an apology instead.
  it("answers on a free model when the plan is signed out AND the credit is gone", async () => {
    const out = await askBrain({
      model: PLAN,
      planReachable: true,
      plan: async () => {
        throw new Error("Claude isn't signed in on this PC.");
      },
      cloud: async () => {
        throw new Error("Your OpenRouter account is out of credit.");
      },
      free: async (rung) => reply(`answered on ${rung.model}`),
    });
    expect(out.brain).toBe("free");
    expect(out.text).toBe("answered on nvidia/nemotron-3.5-super-vl:free");
    expect(out.note).toContain("a free model answered instead");
  });

  // Without its own runner the free rung IS the cloud runner with a free model
  // named — same route, same system prompt, same tools.
  it("uses the cloud runner for the free rung when none was given", async () => {
    const cloud: RungRunner = vi.fn(async (rung) => (rung.model ? reply("free answer") : Promise.reject(new Error("out of credit"))));
    const out = await askBrain({ model: "", planReachable: false, cloud, plan: async () => reply("no") });
    expect(out.brain).toBe("free");
    expect(cloud).toHaveBeenLastCalledWith({ brain: "free", model: FREE_BRAIN_MODEL });
  });

  it("carries the fast lane's answer through untouched", async () => {
    const fast: BrainReply = { toolCall: { id: "c1", name: "browser_read", args: {} }, text: "", fast: "rule" };
    const out = await askBrain({ model: PLAN, planReachable: true, plan: async () => fast, cloud: async () => reply("no") });
    expect(out.toolCall).toEqual(fast.toolCall);
    expect(out.fast).toBe("rule");
  });
});

describe("askBrain and the local rung", () => {
  const reply = (text: string): BrainReply => ({ text });
  /** A rung that must not be reached. Typed, because vi.fn() is not a RungRunner. */
  const unused: RungRunner = async () => {
    throw new Error("this rung should not have been used");
  };

  it("runs a local pick on the local runner, not the cloud one", () => {
    // The bug this guards: the dispatcher handled "plan" and "free" and let
    // everything else fall to cloud, so a reachable local pick would have been
    // answered by the cloud while the picker still said "my GPU" — paid credit
    // spent under a label promising free, which is worse than not offering it.
    const local: RungRunner = vi.fn(async () => reply("from the GPU"));
    const cloud: RungRunner = vi.fn(async () => reply("from the cloud"));
    return askBrain({
      model: LOCAL,
      localReachable: true,
      planReachable: false,
      plan: unused,
      local,
      cloud,
    }).then((a) => {
      expect(a.text).toBe("from the GPU");
      expect(a.brain).toBe("local");
      expect(cloud).not.toHaveBeenCalled();
    });
  });

  it("steps to the cloud, out loud, when no local runner was given", async () => {
    // A surface that never wired one must not silently bill the cloud under a
    // local label: the rung fails and the step-down note says it changed.
    const cloud: RungRunner = vi.fn(async () => reply("from the cloud"));
    const a = await askBrain({ model: LOCAL, localReachable: true, planReachable: false, plan: unused, cloud });
    expect(a.text).toBe("from the cloud");
    expect(a.brain).not.toBe("local");
    expect(a.note).not.toBe("");
  });

  it("hands the runner the model Bionic answers to, not the hub's prefixed id", async () => {
    // "local:huihui-…" is this hub's id. Sending it to Bionic is a 404.
    const seen: string[] = [];
    await askBrain({
      model: LOCAL,
      localReachable: true,
      planReachable: false,
      plan: unused,
      local: async (rung) => {
        seen.push(rung.model);
        return reply("ok");
      },
      cloud: unused,
    });
    expect(seen).toEqual(["huihui-qwen3.5-4b-abliterated"]);
  });
});
