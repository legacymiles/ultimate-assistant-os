import { beforeEach, describe, expect, it, vi } from "vitest";
import { clientEditProject, editMasterPrompt } from "@/lib/app-builder/clientEdit";
import { BridgeError } from "@/lib/new-jarvis/bridge";
import { buildLinks, CannotBuildHere, harnessBrief, isShipWord, shipAndWait, shipChange } from "./autoBuild";
import { addRequest, approveBatch, createProject, sendToJarvis } from "./logic";
import type { ClientProject } from "./types";

const call = vi.hoisted(() => vi.fn());
vi.mock("@/lib/new-jarvis/bridge", async (real) => ({ ...(await real<typeof import("@/lib/new-jarvis/bridge")>()), call }));

describe("Ship it", () => {
  beforeEach(() => {
    call.mockReset();
  });
  const change = { threadId: "t1", name: "Baby No Scroll", what: "a bigger button", url: "https://bighomieai.com/apps/baby-no-scroll" };

  it("goes to the PC helper and never to the builder, whose sandbox cannot commit", async () => {
    call.mockResolvedValue({ ok: true });
    await shipChange(change);
    expect(call.mock.calls).toEqual([
      ["harness/publish", { id: "t1", title: "Baby No Scroll", what: "a bigger button", url: change.url, sure: false }],
    ]);
  });

  it("says what to do when the helper is too old, and passes its own reasons on", async () => {
    call.mockRejectedValue(new BridgeError("no such route", 404));
    await expect(shipChange(change)).rejects.toThrow("Restart Jarvis on your PC");
    call.mockRejectedValue(new BridgeError("The builder is still working on it.", 409));
    await expect(shipChange(change)).rejects.toMatchObject({ status: 409, message: "The builder is still working on it." });
  });

  it("knows a typed ship it from a request that mentions shipping", () => {
    expect(["Ship it", "ship it!", "<ship>", "<ship>go</ship>"].every(isShipWord)).toBe(true);
    expect(["ship it with a blue button", "add free shipping", "don't ship it"].some(isShipWord)).toBe(false);
  });

  it.each(["quick", "full"] as const)("tells a %s edit's builder never to commit", (lane) => {
    const brief = harnessBrief(approved(), lane);
    expect(brief).toContain("NEVER commit");
    expect(brief).toContain("READY:");
    expect(brief).not.toMatch(/gh pr (create|merge)|git push|STEP 2|Open a pull request into main|Push jarvis/);
  });

  it("takes a build whose checks fail only when told to", async () => {
    call.mockResolvedValue({ ok: true });
    await shipChange({ ...change, accept: true });
    expect(call.mock.calls.map((c) => c[0])).toEqual(["harness/verify/accept", "harness/publish"]);
  });

  const threads = (publish: unknown) => ({ threads: [{ id: "other", publish: null }, { id: "t1", publish }] });
  const quick = async () => {};

  it("waits for the PC, passing each step on, through one missed answer", async () => {
    call
      .mockResolvedValueOnce({ ok: true })
      .mockResolvedValueOnce(threads({ state: "working", step: "Sending it to GitHub" }))
      .mockRejectedValueOnce(new BridgeError("no answer", 0))
      .mockResolvedValueOnce(threads({ state: "live", step: "", why: "", pr: "p", url: "u" }));
    const steps: string[] = [];
    expect(await shipAndWait(change, (s) => steps.push(s), quick)).toMatchObject({ state: "live" });
    expect(steps).toEqual(["Sending it to GitHub"]);
  });

  it("does not wait for ever on a PC that has gone, or call that done", async () => {
    call.mockImplementation(async (route: string) => {
      if (route === "harness/publish") return { ok: true };
      throw new BridgeError("no answer", 0);
    });
    await expect(shipAndWait(change, () => {}, quick)).rejects.toThrow("stopped answering");
    call.mockImplementation(async () => ({ threads: [] }));
    await expect(shipAndWait(change, () => {}, quick)).rejects.toThrow("restarted");
  });
});

describe("reading the build's last words", () => {
  it("finds the pull request and the preview", () => {
    const text = [
      "Pushed jarvis-money-agent-studio-v2 and opened the pull request.",
      "",
      "PR: https://github.com/legacymiles/ultimate-assistant-os/pull/412",
      "Preview: https://ultimate-assistant-os-git-jarvis-money-agent-studio-v2.vercel.app/apps/money-agent-studio",
    ].join("\n");
    expect(buildLinks(text)).toEqual({
      pr: "https://github.com/legacymiles/ultimate-assistant-os/pull/412",
      preview: "https://ultimate-assistant-os-git-jarvis-money-agent-studio-v2.vercel.app/apps/money-agent-studio",
    });
  });

  it("takes the last pair when the thread said it twice", () => {
    const text = "PR: https://github.com/a/b/pull/1\nPreview: https://old.example/x\n\nPR: https://github.com/a/b/pull/2\nPreview: https://new.example/x";
    expect(buildLinks(text)).toEqual({ pr: "https://github.com/a/b/pull/2", preview: "https://new.example/x" });
  });

  it("reads the link when the build adds a sentence after it on the same line", () => {
    // The blue Baby No Scroll edit (Nov 2026) ended like this, merged, went
    // live — and sat on "Building" because the line was not the bare URL.
    const text = [
      "PR: https://github.com/legacymiles/ultimate-assistant-os/pull/29",
      "Preview: https://bighomieai.com/apps/baby-no-scroll — the branch preview (`https://x-git-y.vercel.app/apps/baby-no-scroll`) is behind a Vercel login, so this live page is the working link.",
    ].join("\n");
    expect(buildLinks(text)).toEqual({
      pr: "https://github.com/legacymiles/ultimate-assistant-os/pull/29",
      preview: "https://bighomieai.com/apps/baby-no-scroll",
    });
    expect(buildLinks("Preview: <https://bighomieai.com/apps/x>")).toEqual({ pr: undefined, preview: "https://bighomieai.com/apps/x" });
  });

  it("does not turn a half-written sentence into a link", () => {
    expect(buildLinks("Preview: none — the preview requires a Vercel login.")).toEqual({ pr: undefined, preview: undefined });
    expect(buildLinks("Preview: https://preview.example/x.")).toEqual({ pr: undefined, preview: "https://preview.example/x" });
    expect(buildLinks("nothing here")).toEqual({ pr: undefined, preview: undefined });
  });

  it("says why the PC can't build it as a value, not a message to parse", () => {
    const e = new CannotBuildHere("pc-off", "no PC");
    expect(e.reason).toBe("pc-off");
    expect(e).toBeInstanceOf(Error);
  });
});

const T = "2026-10-20T04:00:00.000Z";

/** An approved batch, the way the console hands one over. */
function approved() {
  let p: ClientProject = createProject(
    { name: "Glow Spa", clientName: "Dana", siteUrl: "glowspa.vercel.app", repo: "legacymiles/ultimate-assistant-os" },
    T,
  );
  const v1 = p.versions[0].id;
  p = addRequest(p, { versionId: v1, text: "make the logo bigger" }, T).project;
  const sent = sendToJarvis(p, v1, T);
  const out = approveBatch(sent.project, { batchId: sent.batch.id, brief: "One small visual edit." }, T);
  return clientEditProject(out.project, sent.batch.id, new Date(T), "ab_test");
}

describe("what the build is told", () => {
  it("says the worktree is already on main, and never asks it to rebase", () => {
    const brief = harnessBrief(approved());
    expect(brief).toContain("ALREADY reset to `origin/main`");
    // The old brief told the agent to rebase onto main and stop if that was not
    // trivial, which is exactly what it did every time the bridge's checkout
    // sat on a long-running branch. Nothing may ask for that again.
    expect(brief).not.toMatch(/git rebase/);
    expect(brief).toContain("Do not rebase, reset, merge or fetch anything before you start");
  });

  it("never mentions a queue it does not have, and says failures out loud", () => {
    const brief = harnessBrief(approved());
    expect(brief).not.toMatch(/queue_note|queue_complete|client_review_preview/);
    expect(brief).toContain("no Jarvis connector and no queue");
    expect(brief).toContain("say exactly what failed");
    // The brief for In Queue is the other road and keeps its own ending.
    expect(editMasterPrompt(approved())).toContain("client_review_preview");
  });

  it("warns off npm install, because node_modules is another checkout's", () => {
    expect(harnessBrief(approved())).toContain("never run `npm install` in this folder");
  });
});
