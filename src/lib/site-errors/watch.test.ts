import { describe, expect, it } from "vitest";
import {
  controlLabel,
  deadClickMessage,
  deadVerdict,
  fetchDeadMessage,
  fetchFailureMessage,
  isControl,
  isResponseAttribute,
  shouldReportStatus,
  statusWord,
  type ControlInfo,
} from "./watch";
import { fingerprint, normalizeMessage } from "./log";

const control = (over: Partial<ControlInfo> = {}): ControlInfo => ({ tag: "BUTTON", ...over });

describe("failed requests", () => {
  it("reports 4xx and 5xx", () => {
    expect(shouldReportStatus("/api/songs", 500)).toBe(true);
    expect(shouldReportStatus("/api/songs", 404)).toBe(true);
    expect(shouldReportStatus("/api/songs", 200)).toBe(false);
    expect(shouldReportStatus("/api/songs", 304)).toBe(false);
  });

  it("never reports its own endpoint, or one failure becomes a loop", () => {
    expect(shouldReportStatus("/api/site-errors/report", 500)).toBe(false);
    expect(shouldReportStatus("http://127.0.0.1:3392/draw", 500)).toBe(false);
  });

  it("leaves alone the checks whose 'no' is the answer", () => {
    expect(shouldReportStatus("/api/client-review/portal/me", 401)).toBe(false);
    // A stale prefetch of a page that moved is not a failure anyone saw.
    expect(shouldReportStatus("/apps/old?_rsc=abc", 404)).toBe(false);
    // The same page failing to render still is.
    expect(shouldReportStatus("/apps/old?_rsc=abc", 500)).toBe(true);
  });

  it("keeps a 404 and a 500 on the same route as different entries", () => {
    const a = fetchFailureMessage("GET", "/api/songs", 404);
    const b = fetchFailureMessage("GET", "/api/songs", 500);
    expect(normalizeMessage(a)).not.toEqual(normalizeMessage(b));
    const id = (message: string) => fingerprint({ site: "hub", kind: "http", message });
    expect(id(a)).not.toEqual(id(b));
  });

  it("keeps two routes failing the same way as different entries", () => {
    const id = (path: string) => fingerprint({ site: "hub", kind: "http", message: fetchFailureMessage("POST", path, 500) });
    expect(id("/api/songs")).not.toEqual(id("/api/worlds"));
  });

  it("says what happened in words", () => {
    expect(statusWord(503)).toBe("server-error");
    expect(statusWord(429)).toBe("rate-limited");
    expect(fetchFailureMessage("post", "/api/x", 413)).toBe("[request] too-large from POST /api/x");
    expect(fetchDeadMessage("GET", "/api/x", "Failed to fetch")).toContain("no answer from GET /api/x");
  });
});

describe("dead controls", () => {
  it("counts buttons, links, tabs and submits", () => {
    expect(isControl(control())).toBe(true);
    expect(isControl(control({ tag: "A", href: "/apps/motion-lab" }))).toBe(true);
    expect(isControl(control({ tag: "A", href: "#" }))).toBe(true); // the fake button this is for
    expect(isControl(control({ tag: "DIV", role: "tab" }))).toBe(true);
    expect(isControl(control({ tag: "INPUT", type: "submit" }))).toBe(true);
  });

  it("ignores anything whose answer this cannot see", () => {
    expect(isControl(control({ disabled: true }))).toBe(false);
    expect(isControl(control({ ariaDisabled: "true" }))).toBe(false);
    expect(isControl(control({ inert: true }))).toBe(false);
    expect(isControl(control({ tag: "A", href: "/x", target: "_blank" }))).toBe(false);
    expect(isControl(control({ tag: "A", href: "/x", download: true }))).toBe(false);
    expect(isControl(control({ tag: "A", href: "mailto:someone@example.com" }))).toBe(false);
    expect(isControl(control({ tag: "DIV" }))).toBe(false);
    expect(isControl(control({ tag: "SELECT" }))).toBe(false);
    expect(isControl(control({ tag: "INPUT", type: "file" }))).toBe(false);
    expect(isControl(control({ tag: "INPUT", type: "checkbox" }))).toBe(false);
    expect(isControl(control({ tag: "TEXTAREA" }))).toBe(false);
  });

  it("names the control by the words that were on it", () => {
    expect(controlLabel(control({ text: "  Remove \n song " }))).toBe("Remove song");
    expect(controlLabel(control({ text: "", ariaLabel: "Close" }))).toBe("Close");
    expect(controlLabel(control({ text: "", title: "Surprise me" }))).toBe("Surprise me");
    expect(controlLabel(control({ tag: "DIV", role: "tab" }))).toBe("div[tab]");
  });

  it("keeps two dead controls apart in the log", () => {
    const id = (label: string, path: string) => fingerprint({ site: "hub", kind: "dead", message: deadClickMessage(label, path) });
    expect(id("Remove", "/apps/motion-lab")).not.toEqual(id("Surprise me", "/apps/motion-lab"));
    expect(id("Remove", "/apps/motion-lab")).not.toEqual(id("Remove", "/apps/gods-army"));
  });

  it("calls it dead only when the page did nothing it was not already doing", () => {
    const signs = {
      navigated: false,
      requested: false,
      scrolled: false,
      movedFocus: false,
      subtreeChanged: false,
      documentChanges: 0,
      backgroundChanges: 0,
    };
    expect(deadVerdict(signs)).toBe("dead");

    // Any one real answer is enough.
    expect(deadVerdict({ ...signs, navigated: true })).toBe("responded");
    expect(deadVerdict({ ...signs, requested: true })).toBe("responded");
    expect(deadVerdict({ ...signs, scrolled: true })).toBe("responded");
    expect(deadVerdict({ ...signs, movedFocus: true })).toBe("responded");
    // A transport button can answer with no DOM change at all.
    expect(deadVerdict({ ...signs, playedMedia: true })).toBe("responded");
    expect(deadVerdict({ ...signs, subtreeChanged: true })).toBe("responded");
  });

  it("is not fooled by a page that redraws itself", () => {
    const busy = { navigated: false, requested: false, scrolled: false, movedFocus: false, subtreeChanged: false };
    // A polling list changed 6 things while we waited — and 6 before the
    // click too. The button still did nothing.
    expect(deadVerdict({ ...busy, documentChanges: 6, backgroundChanges: 6 })).toBe("dead");
    // It did MORE than the page does by itself: something answered.
    expect(deadVerdict({ ...busy, documentChanges: 9, backgroundChanges: 6 })).toBe("responded");
    // Too busy to tell anything: say nothing rather than guess.
    expect(deadVerdict({ ...busy, documentChanges: 30, backgroundChanges: 40 })).toBe("cannot-tell");
  });

  it("treats a drawn frame as no answer, and a real change as an answer", () => {
    // The motion library writes transforms into style on every frame; counting
    // it would make every page look alive whether or not it is.
    expect(isResponseAttribute("style")).toBe(false);
    expect(isResponseAttribute("class")).toBe(true);
    expect(isResponseAttribute("aria-expanded")).toBe(true);
    expect(isResponseAttribute("data-open")).toBe(true);
    expect(isResponseAttribute("disabled")).toBe(true);
  });
});
