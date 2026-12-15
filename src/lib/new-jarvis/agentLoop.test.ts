// ---------------------------------------------------------------------------
// The agent loop, scenario by scenario.
//
// The owner's acceptance list for "Jarvis works like a real agent", run
// against the REAL runner, the REAL gate policy and the REAL Profiles tool
// logic. Only the two things a test cannot have are faked: the model (a
// script of what a model would answer, so each scenario is deterministic) and
// the outside world (a website that wants a login, a bridge that fails).
//
// What each scenario proves is the RUNNER's part: that an obstacle does not
// end the job, that a pause waits and resumes, that a write is shown before it
// happens and read back after, that a refresh carries on instead of starting
// over. Whether a given model chooses well is a separate question — the system
// prompt's job — and is not pretended to be tested here.
// ---------------------------------------------------------------------------

import { describe, expect, it, vi } from "vitest";
import { applyChanges } from "@/lib/profiles/changes";
import { emptyProfiles } from "@/lib/profiles/seed";
import { planSave, verifyRows } from "@/lib/profiles/jarvisTools";
import type { ProfilesData } from "@/lib/profiles/types";
import { askBrain } from "@/lib/jarvis-brain";
import { slimCheckpoint } from "./checkpoints";
import {
  KEEP_GOING,
  callKey,
  readPlan,
  runBlock,
  soundsStuck,
  transientFailure,
  type Checkpoint,
  type RunnerDeps,
  type StepResponse,
  type WireMessage,
} from "./runner";
import type { Block, Gate } from "./types";

// --- the fake world ---------------------------------------------------------

function profilesWorld(): ProfilesData {
  const data = emptyProfiles();
  data.nodes.me = { id: "me", name: "My Profile", kind: "person", label: "You", sub: "", children: [], links: [], sections: [], media: [] };
  data.nodes.site = { id: "site", name: "bighomieai.com", kind: "thing", label: "Website", sub: "", children: [], links: [], sections: [], media: [] };
  data.nodes.root.children.push("me", "site");
  data.examples = false;
  return data;
}

/** A small stand-in for the owner's tab: a browser that wants a login, Profiles, Folders. */
function world() {
  const state = { signedIn: false, profiles: profilesWorld(), saves: 0, files: new Map<string, string>() };
  const runTool = vi.fn(async (route: string, args: Record<string, unknown>): Promise<Record<string, unknown>> => {
    switch (route) {
      case "hub/web_read":
        return { url: args.url, text: "Sign in to SimpleFIN Bridge. Email. Password." };
      case "browser/open":
        return { tab: "t1", title: state.signedIn ? "Billing" : "Sign in" };
      case "browser/read":
        return state.signedIn
          ? { text: "Billing — Plan: SimpleFIN Bridge, $15.00 per year. Status: active." }
          : { text: "Sign in to continue", fields: ["email", "password"] };
      case "browser/type":
        return { typed: true };
      case "browser/click":
        return { clicked: args.name };
      case "hub/profiles_find":
        return { profiles: Object.values(state.profiles.nodes).map((n) => n.name) };
      case "hub/profiles_save": {
        const plan = planSave(state.profiles, args);
        if (!plan.ok) throw new Error(plan.error);
        state.profiles = applyChanges(state.profiles, plan.changes).data;
        state.saves += 1;
        const nodeId = plan.nodeId!;
        const ok = verifyRows(state.profiles, nodeId, plan.section, plan.rows).every((r) => r.ok);
        return { saved: plan.rows.map((r) => r.label), verified: ok };
      }
      case "hub/folders_ask":
        return { done: "Your lease is in Home › Documents › Lease 2026.pdf." };
      case "hub/web_search":
        return { results: [{ title: "a", url: "https://a.test" }, { title: "b", url: "https://b.test" }] };
      case "files/write":
        state.files.set(String(args.path), String(args.content));
        return { written: args.path };
      case "files/read":
        return { content: state.files.get(String(args.path)) ?? "" };
      default:
        throw new Error(`No such route in the test world: ${route}`);
    }
  });
  return { state, runTool };
}

/** A model that answers from a script, and remembers what it was shown each round. */
function scripted(responses: StepResponse[]) {
  const seen: WireMessage[][] = [];
  let i = 0;
  const think = vi.fn(async (messages: WireMessage[]) => {
    seen.push(structuredClone(messages));
    return responses[Math.min(i++, responses.length - 1)];
  });
  return { think, seen };
}

const call = (id: string, name: string, args: Record<string, unknown> = {}): StepResponse => ({ toolCall: { id, name, args } });
const say = (text: string): StepResponse => ({ toolCall: null, text });

function deps(over: Partial<RunnerDeps>): RunnerDeps & { blocks: Partial<Block>[]; gates: Gate[] } {
  const blocks: Partial<Block>[] = [];
  const gates: Gate[] = [];
  return {
    think: vi.fn(async () => say("done")),
    runTool: vi.fn(async () => ({})),
    askGate: vi.fn(async (g: Gate) => {
      gates.push(g);
      return true;
    }),
    update: (p) => blocks.push(p),
    sleep: async () => undefined,
    blocks,
    gates,
    ...over,
  };
}

const SUBSCRIPTION = {
  profile: "bighomieai.com",
  section: "Subscriptions",
  rows: [{ label: "SimpleFIN Bridge", value: "bank connections for the website", amount: 15, cadence: "annual" }],
  missing: "renewal date",
  source: "https://beta-bridge.simplefin.org/my-account/billing",
};

// --- 1, 5, 11, 12: the owner's own acceptance test --------------------------

describe("Scenario 1 — save a subscription into a Profile (the screenshot that started this)", () => {
  it("does not stop at the login wall: opens their browser, waits for sign-in, saves after a yes, and reads it back", async () => {
    const w = world();
    const { think, seen } = scripted([
      // The plan, riding along with the first real step.
      { toolCall: { id: "c1", name: "web_read", args: { url: SUBSCRIPTION.source } }, plan: { id: "p1", args: { goal: "Save SimpleFIN Bridge as a subscription in the bighomieai.com profile", steps: [{ text: "Read the billing page", status: "doing" }, { text: "Save it to Profiles" }] } } },
      // What the old Jarvis did next, and ended the turn on.
      say("I can't read that page — it requires signing in to your SimpleFIN account."),
      // After the runner's keep-going check:
      call("c2", "browser_open", { url: SUBSCRIPTION.source }),
      call("c3", "browser_read"),
      call("c4", "ask_owner", { question: "Sign in to SimpleFIN in the Jarvis browser window.", done_label: "I've signed in" }),
      call("c5", "browser_read"),
      call("c6", "profiles_find", { query: "bighomieai" }),
      call("c7", "profiles_save", SUBSCRIPTION),
      say("Saved SimpleFIN Bridge ($15/year) to bighomieai.com › Subscriptions and checked it's there. Renewal date wasn't on the page."),
    ]);
    const d = deps({
      think,
      runTool: vi.fn(async (route, args) => {
        // The owner signs in while the run waits.
        return w.runTool(route, args);
      }),
      askGate: vi.fn(async (g: Gate) => {
        d.gates.push(g);
        if (g.pause) w.state.signedIn = true;
        return true;
      }),
    });
    const out = await runBlock({ command: "save this into my profile its a subscription for bank connections on my website " + SUBSCRIPTION.source, mode: "do", trust: "trusted" }, d);

    expect(out.status).toBe("done");
    // The keep-going check fired exactly once, and the model saw it.
    expect(seen[2].some((m) => m.role === "user" && String(m.content) === KEEP_GOING)).toBe(true);
    // The pause waited for the owner, in their words, and was not a permission.
    expect(d.gates[0]).toMatchObject({ pause: true, yes: "I've signed in" });
    // The save showed every row BEFORE it ran (Trusted asks for Profiles).
    const saveGate = d.gates.find((g) => g.summary.includes("Save 1 row"));
    expect(saveGate?.why).toContain("SimpleFIN Bridge: $15.00");
    expect(saveGate?.why).toContain("renewal date");
    // It was written once and is really in the store.
    expect(w.state.saves).toBe(1);
    expect(w.state.profiles.nodes.site.sections[0].items[0]).toMatchObject({ k: "SimpleFIN Bridge", money: 15 });
    const saveStep = out.steps.find((s) => s.tool === "profiles_save");
    expect(saveStep?.result).toMatchObject({ verified: true });
    // What it understood was shown, and the checklist closed when it finished.
    const plans = d.blocks.filter((b) => b.plan).map((b) => b.plan!);
    expect(plans[0].goal).toContain("SimpleFIN");
    expect(plans[plans.length - 1].steps.every((s) => s.status !== "doing")).toBe(true);
  });

  it("asks only once to keep going — a real dead end still ends", async () => {
    const { think } = scripted([say("I can't reach that site."), say("I still can't — it's down for everyone. Here's what I saved instead.")]);
    const out = await runBlock({ command: "x", mode: "do" }, deps({ think }));
    expect(out.status).toBe("done");
    expect(think).toHaveBeenCalledTimes(2);
  });

  it("never nudges a run the owner said no to", async () => {
    const { think } = scripted([call("1", "profiles_save", SUBSCRIPTION), say("I couldn't save it because you declined.")]);
    const out = await runBlock({ command: "x", mode: "do", trust: "trusted" }, deps({ think, askGate: vi.fn(async () => false) }));
    expect(out.answer).toContain("declined");
    expect(think).toHaveBeenCalledTimes(2);
  });

  it("does not nudge in Ask mode, which has no tools to try", async () => {
    const { think } = scripted([say("I can't open pages in Ask mode.")]);
    await runBlock({ command: "x", mode: "ask" }, deps({ think }));
    expect(think).toHaveBeenCalledTimes(1);
  });
});

// --- 2: Folders ---------------------------------------------------------------

describe("Scenario 2 — search Folders and retrieve a document", () => {
  it("reads without a gate and answers with where it is", async () => {
    const w = world();
    const { think } = scripted([call("1", "folders_ask", { question: "where is my lease" }), say("It's in Home › Documents › Lease 2026.pdf.")]);
    const d = deps({ think, runTool: w.runTool });
    const out = await runBlock({ command: "find my lease", mode: "do", trust: "ask" }, d);
    expect(d.gates).toHaveLength(0);
    expect(out.answer).toContain("Lease 2026");
  });
});

// --- 3: images -----------------------------------------------------------------

describe("Scenario 3 — an uploaded image reaches the model", () => {
  it("sends the picture with the owner's words on the first round", async () => {
    const { think, seen } = scripted([say("It's a SimpleFIN invoice for $15.00.")]);
    const content = [
      { type: "text" as const, text: "what is this?" },
      { type: "image_url" as const, image_url: { url: "data:image/png;base64,AAAA" } },
    ];
    await runBlock({ command: "what is this?", content, mode: "do" }, deps({ think }));
    const first = seen[0][seen[0].length - 1];
    expect(Array.isArray(first.content) && first.content.some((p) => p.type === "image_url")).toBe(true);
  });
});

// --- 4: forms -------------------------------------------------------------------

describe("Scenario 4 — navigate a site and fill a form", () => {
  it("fills fields without asking, then stops for the owner before submitting", async () => {
    const w = world();
    w.state.signedIn = true;
    const { think } = scripted([
      call("1", "browser_open", { url: "https://form.test" }),
      call("2", "browser_read"),
      call("3", "browser_type", { ref: "e1", text: "Osh", name: "Name" }),
      call("4", "browser_type", { ref: "e2", text: "Ohio", name: "State" }),
      call("5", "browser_click", { ref: "e9", name: "Submit application" }),
      say("Filled and submitted."),
    ]);
    const d = deps({ think, runTool: w.runTool });
    await runBlock({ command: "fill this form with my profile", mode: "do", trust: "trusted" }, d);
    expect(d.gates).toHaveLength(1);
    expect(d.gates[0].summary.toLowerCase()).toContain("submit");
  });
});

// --- 5: auth resume ---------------------------------------------------------------

describe("Scenario 5 — an authentication wall, then carrying on after login", () => {
  it("lets a call that failed before the owner signed in run again after", async () => {
    let signedIn = false;
    const runTool = vi.fn(async () => {
      if (!signedIn) throw new Error("401 — sign in required");
      return { text: "Billing page" };
    });
    const { think } = scripted([
      call("1", "browser_read"),
      call("2", "browser_read"),
      call("3", "ask_owner", { question: "Please sign in." }),
      call("4", "browser_read"),
      say("Read it."),
    ]);
    const askGate = vi.fn(async (g: Gate) => {
      if (g.pause) signedIn = true;
      return true;
    });
    const out = await runBlock({ command: "x", mode: "do" }, deps({ think, runTool, askGate }));
    // Two real failures, then the sign-in, then the same call works.
    expect(runTool).toHaveBeenCalledTimes(3);
    expect(out.steps.filter((s) => s.tool === "browser_read").map((s) => s.status)).toEqual(["failed", "failed", "ok"]);
  });

  it("tells the model to finish another way when the owner can't", async () => {
    const { think, seen } = scripted([call("1", "ask_owner", { question: "Sign in?" }), say("I saved what I knew.")]);
    await runBlock({ command: "x", mode: "do" }, deps({ think, askGate: vi.fn(async () => false) }));
    const told = seen[1][seen[1].length - 1];
    expect(String(told.content)).toContain("finish every other part");
  });
});

// --- 6: research ------------------------------------------------------------------

describe("Scenario 6 — a multi-step research task", () => {
  it("chains search and reads, and keeps the checklist current", async () => {
    const w = world();
    const { think } = scripted([
      call("0", "plan", { goal: "Compare two bank data providers", steps: [{ text: "Search", status: "doing" }, { text: "Read both" }, { text: "Compare" }] }),
      call("1", "web_search", { query: "bank data api" }),
      { toolCall: { id: "2", name: "web_read", args: { url: "https://a.test" } } },
      call("3", "plan", { goal: "Compare two bank data providers", steps: [{ text: "Search", status: "done" }, { text: "Read both", status: "done" }, { text: "Compare", status: "doing" }] }),
      say("SimpleFIN is $15/yr and read-only; the other needs an application."),
    ]);
    const d = deps({ think, runTool: w.runTool });
    const out = await runBlock({ command: "research bank data providers", mode: "do" }, d);
    expect(out.status).toBe("done");
    // `plan` never shows as a ledger step: it is the checklist, not work.
    expect(out.steps.map((s) => s.tool)).toEqual(["web_search", "web_read"]);
    const last = d.blocks.filter((b) => b.plan).pop()!.plan!;
    expect(last.steps.map((s) => s.status)).toEqual(["done", "done", "done"]);
  });
});

// --- 7: files -------------------------------------------------------------------------

describe("Scenario 7 — create and then modify a project file", () => {
  it("writes, rewrites, and never repeats an identical write in one job", async () => {
    const w = world();
    const { think } = scripted([
      call("1", "files_write", { path: "notes/plan.md", content: "v1" }),
      call("2", "files_write", { path: "notes/plan.md", content: "v2" }),
      call("3", "files_write", { path: "notes/plan.md", content: "v2" }),
      call("4", "files_read", { path: "notes/plan.md" }),
      say("Done — plan.md now reads v2."),
    ]);
    const d = deps({ think, runTool: w.runTool });
    const out = await runBlock({ command: "x", mode: "do", trust: "auto" }, d);
    expect(w.state.files.get("notes/plan.md")).toBe("v2");
    // Three writes asked for, two performed: the duplicate was answered from memory.
    expect(w.runTool.mock.calls.filter(([r]) => r === "files/write")).toHaveLength(2);
    expect(out.status).toBe("done");
  });
});

// --- 8: tool failure ----------------------------------------------------------------------

describe("Scenario 8 — recover after a tool failure", () => {
  it("tells the model the job is not over, then the other route works", async () => {
    const w = world();
    const { think, seen } = scripted([call("1", "web_read", { url: "https://down.test" }), call("2", "web_search", { query: "same thing" }), say("Found it another way.")]);
    const runTool = vi.fn(async (route: string, args: Record<string, unknown>) => {
      if (route === "hub/web_read") throw new Error("502 Bad Gateway");
      return w.runTool(route, args);
    });
    const out = await runBlock({ command: "x", mode: "do" }, deps({ think, runTool }));
    expect(String(seen[1][seen[1].length - 1].content)).toContain("The job is not over");
    expect(out.status).toBe("done");
  });

  it("refuses to run the same failing call a third time", async () => {
    const runTool = vi.fn(async () => {
      throw new Error("bridge down");
    });
    const { think, seen } = scripted([call("1", "browser_read"), call("2", "browser_read"), call("3", "browser_read"), say("Stopped.")]);
    await runBlock({ command: "x", mode: "do" }, deps({ think, runTool }));
    expect(runTool).toHaveBeenCalledTimes(2);
    expect(String(seen[3][seen[3].length - 1].content)).toContain("already failed twice");
  });

  it("stops waiting for a tool that hangs, and says so to the model", async () => {
    const runTool = vi.fn(() => new Promise<Record<string, unknown>>(() => undefined));
    const { think, seen } = scripted([call("1", "browser_read"), say("It hung, so I moved on.")]);
    const out = await runBlock({ command: "x", mode: "do" }, deps({ think, runTool, toolTimeout: () => 20 }));
    expect(out.steps[0].status).toBe("failed");
    expect(String(seen[1][seen[1].length - 1].content)).toContain("did not answer within");
  });

  it("tries the brain once more after a network blip instead of failing the job", async () => {
    let n = 0;
    const think = vi.fn(async () => {
      n += 1;
      if (n === 1) throw new Error("Failed to fetch");
      return say("Answered on the second try.");
    });
    const out = await runBlock({ command: "x", mode: "do" }, deps({ think }));
    expect(out.status).toBe("done");
  });

  it("does not retry a refusal or a bad request — those are not blips", async () => {
    const think = vi.fn(async () => {
      throw new Error("The model refused this request.");
    });
    const out = await runBlock({ command: "x", mode: "do" }, deps({ think }));
    expect(out.status).toBe("failed");
    expect(think).toHaveBeenCalledTimes(1);
  });
});

// --- 9: model fallback ---------------------------------------------------------------

describe("Scenario 9 — switch to another model when the first one fails", () => {
  it("steps from the owner's plan to the cloud with the same transcript, and says so", async () => {
    const notes: string[] = [];
    const sentToCloud: string[] = [];
    const answer = await askBrain({
      model: "claude-subscription",
      planReachable: true,
      plan: async () => {
        throw new Error("Claude isn't signed in on this PC");
      },
      cloud: async (rung) => {
        sentToCloud.push(rung.model);
        return { toolCall: null, text: "cloud answer" };
      },
      onNote: (n) => notes.push(n),
    });
    expect(answer.brain).toBe("cloud");
    expect(answer.text).toBe("cloud answer");
    expect(notes[0]).toBeTruthy();
  });

  it("inside a run, a brain that steps down does not lose the steps already taken", async () => {
    const w = world();
    let round = 0;
    const think = vi.fn(async (messages: WireMessage[]) =>
      (
        await askBrain({
          model: "",
          planReachable: false,
          plan: async () => ({ toolCall: null, text: "" }),
          cloud: async (rung) => {
            round += 1;
            if (!rung.model.includes(":free") && round > 1) throw new Error("402 out of credit");
            return round === 1 ? call("1", "folders_ask", { question: "lease" }) : say(`Free model saw ${messages.length} messages.`);
          },
        })
      ) as StepResponse,
    );
    const out = await runBlock({ command: "find my lease", mode: "do" }, deps({ think, runTool: w.runTool }));
    expect(out.status).toBe("done");
    expect(out.answer).toContain("3 messages");
  });
});

// --- 10: refresh -------------------------------------------------------------------------

describe("Scenario 10 — resume a task after the page reloads", () => {
  it("carries on from the checkpoint: nothing done is redone, numbering continues", async () => {
    const w = world();
    const saved: Checkpoint[] = [];
    const ctrl = new AbortController();
    // First life of the run: two steps, then the page goes away.
    const first = scripted([call("1", "web_search", { query: "simplefin price" }), call("2", "web_read", { url: "https://a.test" }), call("3", "profiles_save", SUBSCRIPTION)]);
    const runTool1 = vi.fn(async (route: string, args: Record<string, unknown>) => {
      const r = await w.runTool(route, args);
      if (route === "hub/web_read") ctrl.abort();
      return r;
    });
    const before = await runBlock({ command: "save simplefin", mode: "do", trust: "auto" }, deps({ think: first.think, runTool: runTool1, signal: ctrl.signal, checkpoint: (cp) => saved.push(cp) }));
    expect(before.status).toBe("stopped");
    expect(w.state.saves).toBe(0);

    // The checkpoint survives storage (pictures and long text slimmed).
    const cp = slimCheckpoint(saved[saved.length - 1]);
    expect(cp.steps).toHaveLength(2);

    // Second life: carry on.
    const second = scripted([call("3", "profiles_save", SUBSCRIPTION), say("Saved and checked.")]);
    const runTool2 = vi.fn(w.runTool);
    const after = await runBlock({ command: "save simplefin", mode: "do", trust: "auto", resume: cp }, deps({ think: second.think, runTool: runTool2 }));
    expect(after.status).toBe("done");
    // The search and the read were not run again.
    expect(runTool2.mock.calls.map(([r]) => r)).toEqual(["hub/profiles_save"]);
    // The model saw the earlier results.
    expect(second.seen[0].filter((m) => m.role === "tool")).toHaveLength(2);
    expect(after.steps.map((s) => s.n)).toEqual([1, 2, 3]);
    expect(w.state.saves).toBe(1);
  });

  it("keeps a provider's content-less tool-call turn (the bug found live)", () => {
    const cp = slimCheckpoint({
      messages: [
        { role: "user", content: "save it" },
        { role: "assistant", tool_calls: [{ id: "a", function: { name: "profiles_find", arguments: "{}" } }] } as unknown as WireMessage,
        { role: "tool", tool_call_id: "a", name: "profiles_find", content: "{}" },
      ],
      steps: [],
    });
    expect(cp.messages).toHaveLength(3);
    expect(cp.messages[1].tool_calls?.[0].id).toBe("a");
  });

  it("a checkpoint that throws does not stop the run", async () => {
    const { think } = scripted([call("1", "folders_ask", { question: "q" }), say("ok")]);
    const out = await runBlock(
      { command: "x", mode: "do" },
      deps({ think, runTool: vi.fn(async () => ({ done: "a" })), checkpoint: () => { throw new Error("quota"); } }),
    );
    expect(out.status).toBe("done");
  });

  it("a checkpoint never stores a picture", () => {
    const cp = slimCheckpoint({
      messages: [{ role: "user", content: [{ type: "text", text: "hi" }, { type: "image_url", image_url: { url: "data:image/png;base64," + "A".repeat(10_000) } }] }],
      steps: [],
    });
    expect(JSON.stringify(cp)).not.toContain("AAAA");
  });
});

// --- 11: approvals -------------------------------------------------------------------------

describe("Scenario 11 — ask for approval and continue after it", () => {
  it("waits on the gate, then runs the very step it stopped at", async () => {
    const w = world();
    let release: (v: boolean) => void = () => undefined;
    const askGate = vi.fn(() => new Promise<boolean>((r) => (release = r)));
    const { think } = scripted([call("1", "profiles_save", SUBSCRIPTION), say("Saved.")]);
    const running = runBlock({ command: "x", mode: "do", trust: "trusted" }, deps({ think, runTool: w.runTool, askGate }));
    await vi.waitFor(() => expect(askGate).toHaveBeenCalled());
    expect(w.state.saves).toBe(0);
    release(true);
    const out = await running;
    expect(w.state.saves).toBe(1);
    expect(out.steps[0].status).toBe("ok");
  });

  it("Auto runs a Profiles save without asking; Ask and Trusted show it first", async () => {
    for (const [trust, asked] of [["auto", 0], ["trusted", 1], ["ask", 1]] as const) {
      const w = world();
      const { think } = scripted([call("1", "profiles_save", SUBSCRIPTION), say("ok")]);
      const d = deps({ think, runTool: w.runTool });
      await runBlock({ command: "x", mode: "do", trust }, d);
      expect(d.gates).toHaveLength(asked);
    }
  });
});

// --- 12: persistence -----------------------------------------------------------------------

describe("Scenario 12 — a completed write really persisted", () => {
  it("the save result carries the read-back, and a second identical save is not performed", async () => {
    const w = world();
    const { think } = scripted([call("1", "profiles_save", SUBSCRIPTION), call("2", "profiles_save", SUBSCRIPTION), say("Saved once.")]);
    const out = await runBlock({ command: "x", mode: "do", trust: "auto" }, deps({ think, runTool: w.runTool }));
    expect(w.state.saves).toBe(1);
    expect(out.steps[0].result).toMatchObject({ verified: true });
  });
});

// --- the transcript stays valid -----------------------------------------------------------

describe("the transcript the model gets back stays valid", () => {
  it("drops a parallel call that was never run, so the next round is not rejected", async () => {
    const assistant: WireMessage = {
      role: "assistant",
      content: "",
      tool_calls: [
        { id: "a", function: { name: "web_search", arguments: "{}" } },
        { id: "b", function: { name: "web_read", arguments: "{}" } },
      ],
    };
    const { think, seen } = scripted([{ toolCall: { id: "a", name: "web_search", args: {} }, assistant }, say("ok")]);
    await runBlock({ command: "x", mode: "do" }, deps({ think, runTool: vi.fn(async () => ({ results: [] })) }));
    const echoed = seen[1].find((m) => m.role === "assistant");
    expect(echoed?.tool_calls?.map((c) => c.id)).toEqual(["a"]);
    // Every call in the transcript has its answer.
    const answered = new Set(seen[1].filter((m) => m.role === "tool").map((m) => m.tool_call_id));
    for (const m of seen[1]) for (const c of m.tool_calls ?? []) expect(answered.has(c.id)).toBe(true);
  });
});

// --- the small pure pieces ----------------------------------------------------------------

describe("soundsStuck", () => {
  it.each([
    "I can't read that page — it requires signing in to your SimpleFIN account.",
    "I'm unable to access that site.",
    "That page is behind a login.",
    "You'll need to log in and copy the amount for me.",
    "Just tell me the details you want recorded.",
  ])("hears giving up in %j", (t) => expect(soundsStuck(t)).toBe(true));

  it.each(["Saved SimpleFIN Bridge to bighomieai.com › Subscriptions.", "Your lease is in Home › Documents.", ""])("does not hear it in %j", (t) =>
    expect(soundsStuck(t)).toBe(false),
  );
});

describe("helpers", () => {
  it("callKey ignores argument order", () => {
    expect(callKey("x", { a: 1, b: { c: 2, d: 3 } })).toBe(callKey("x", { b: { d: 3, c: 2 }, a: 1 }));
  });
  it("readPlan cleans what a model sends", () => {
    expect(readPlan({ goal: "g", steps: ["one", { text: "two", status: "weird" }] })?.steps).toEqual([
      { text: "one", status: "todo" },
      { text: "two", status: "todo" },
    ]);
    expect(readPlan({})).toBeNull();
  });
  it("transientFailure tells a blip from a refusal", () => {
    expect(transientFailure("fetch failed")).toBe(true);
    expect(transientFailure("503 Service Unavailable")).toBe(true);
    expect(transientFailure("The owner declined")).toBe(false);
  });
});

describe("the profiles_save card reads like a sentence", () => {
  it('says "your profile" for the owner and names anyone else', async () => {
    const { classify } = await import("./actions");
    const row = [{ label: "SimpleFIN Bridge", value: "bank connections" }];
    expect(classify({ route: "hub/profiles_save", args: { profile: "My Profile", section: "Subscriptions", rows: row } }).summary).toBe(
      "Save 1 row to your profile › Subscriptions.",
    );
    expect(classify({ route: "hub/profiles_save", args: { profile: "bighomieai.com", section: "Subscriptions", rows: row } }).summary).toBe(
      "Save 1 row to your bighomieai.com › Subscriptions.",
    );
  });
});
