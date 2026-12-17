import { describe, expect, it } from "vitest";

import { approvalLabel, approvalQuestion, approvalState, approve, canAutoPublish, modeOf, unapprove, waitingCount } from "./approval";
import { newPersona } from "./logic";
import { newDraft } from "./studio";
import type { Draft, Persona } from "./types";

const channel = (over: Partial<Persona> = {}): Persona => ({ ...newPersona({ name: "Barry" }), ...over });
const post = (over: Partial<Draft> = {}): Draft => newDraft({ title: "Three knots", ...over });

describe("modeOf", () => {
  it("reads a channel with no mode as none — today's behaviour, not a silent freeze", () => {
    expect(modeOf(channel())).toBe("none");
    expect(modeOf({ approvalMode: undefined })).toBe("none");
  });

  it("reads the mode that was set", () => {
    expect(modeOf({ approvalMode: "required" })).toBe("required");
    expect(modeOf({ approvalMode: "optional" })).toBe("optional");
  });
});

describe("canAutoPublish — the gate, asked twice", () => {
  it("lets anything through when the channel has no gate", () => {
    expect(canAutoPublish(channel(), post()).ok).toBe(true);
    expect(canAutoPublish(channel({ approvalMode: "none" }), post()).ok).toBe(true);
  });

  it("does not block when approval is only tracked", () => {
    // `optional` exists to SHOW the state, not to stop the post.
    expect(canAutoPublish(channel({ approvalMode: "optional" }), post()).ok).toBe(true);
  });

  it("refuses an unapproved post where approval is required, and says how to fix it", () => {
    const out = canAutoPublish(channel({ approvalMode: "required" }), post());
    expect(out.ok).toBe(false);
    if (!out.ok) {
      expect(out.reason).toContain("Three knots");
      expect(out.reason).toContain("Barry");
      expect(out.reason).toMatch(/press Approve/i);
      expect(out.reason).not.toMatch(/\b40[0-9]\b|error|null/i);
    }
  });

  it("lets an approved post through", () => {
    expect(canAutoPublish(channel({ approvalMode: "required" }), post({ approvedAt: "2026-12-17T10:00:00.000Z" })).ok).toBe(true);
  });

  it("refuses again once approval is taken back — the second ask is the point", () => {
    const approved = approve(post());
    expect(canAutoPublish(channel({ approvalMode: "required" }), approved).ok).toBe(true);
    expect(canAutoPublish(channel({ approvalMode: "required" }), unapprove(approved)).ok).toBe(false);
  });

  it("still names the post when it has no title", () => {
    const out = canAutoPublish(channel({ approvalMode: "required" }), post({ title: "" }));
    if (!out.ok) expect(out.reason).toContain("This post");
  });
});

describe("approve / unapprove", () => {
  it("records when it was approved", () => {
    const at = new Date("2026-12-17T10:00:00.000Z");
    expect(approve(post(), at).approvedAt).toBe("2026-12-17T10:00:00.000Z");
  });

  it("keeps the first approval when approved twice", () => {
    const first = approve(post(), new Date("2026-12-17T10:00:00.000Z"));
    expect(approve(first, new Date("2026-12-18T10:00:00.000Z")).approvedAt).toBe(first.approvedAt);
  });

  it("removes the mark rather than blanking it", () => {
    const out = unapprove(approve(post()));
    expect("approvedAt" in out).toBe(false);
  });

  it("leaves an unapproved draft alone", () => {
    const d = post();
    expect(unapprove(d)).toBe(d);
  });
});

describe("approvalState and its label", () => {
  it("is not-needed where there is no gate, waiting where there is", () => {
    expect(approvalState(channel(), post())).toBe("not-needed");
    expect(approvalState(channel({ approvalMode: "required" }), post())).toBe("waiting");
    expect(approvalState(channel({ approvalMode: "optional" }), post())).toBe("waiting");
  });

  it("is approved once it is, whatever the mode", () => {
    const done = approve(post());
    expect(approvalState(channel(), done)).toBe("approved");
    expect(approvalState(channel({ approvalMode: "required" }), done)).toBe("approved");
  });

  it("says nothing on a slot that needs nothing", () => {
    expect(approvalLabel("not-needed")).toBe("");
    expect(approvalLabel("waiting")).toBe("needs approval");
    expect(approvalLabel("approved")).toBe("approved");
  });
});

describe("approvalQuestion", () => {
  it("warns, in the question itself, that approving makes it post on its own", () => {
    const q = approvalQuestion(post({ scheduledAt: "2026-12-18T18:30:00.000Z" }), true);
    expect(q).toMatch(/goes out on its own/);
    expect(q).toMatch(/Approve\?$/);
  });

  it("does not claim it will post itself when the owner still has to", () => {
    const q = approvalQuestion(post({ scheduledAt: "2026-12-18T18:30:00.000Z" }), false);
    expect(q).toMatch(/you will still post it yourself/);
  });

  it("is honest about a post with no time yet", () => {
    expect(approvalQuestion(post(), true)).toMatch(/Once this has a time/);
    expect(approvalQuestion(post(), false)).toBe("Approve “Three knots”?");
  });
});

describe("waitingCount", () => {
  const drafts = [
    newDraft({ title: "a", scheduledAt: "2026-12-18T18:00:00.000Z" }),
    newDraft({ title: "b", scheduledAt: "2026-12-19T18:00:00.000Z", approvedAt: "2026-12-17T00:00:00.000Z" }),
    newDraft({ title: "c" }),
    newDraft({ title: "d", scheduledAt: "2026-12-10T18:00:00.000Z", stage: "posted" }),
  ];

  it("counts only what is actually waiting on the owner", () => {
    expect(waitingCount(channel({ approvalMode: "required", drafts }))).toBe(1);
  });

  it("counts nothing where there is no gate", () => {
    expect(waitingCount(channel({ approvalMode: "none", drafts }))).toBe(0);
    expect(waitingCount(channel({ drafts }))).toBe(0);
  });
});
