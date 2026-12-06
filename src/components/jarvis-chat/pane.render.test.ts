import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { JarvisChatPane } from "./JarvisChatPane";
import { purposeById } from "@/lib/jarvis-chat/purposes";

// ---------------------------------------------------------------------------
// The pane on first paint, before any effect has run — which is exactly the
// state the owner sees for the first few hundred milliseconds, and the state
// where a chat that is about to dead-end used to say nothing at all.
//
// A server render gives no effects, so: no agent borrowed yet, and the wake
// has not answered. Both have to read as something honest rather than as an
// empty box or a false promise.
// ---------------------------------------------------------------------------

function render(purpose: "main" | "video" | "website" | "notes"): string {
  return renderToStaticMarkup(createElement(JarvisChatPane, { purpose }));
}

describe("JarvisChatPane", () => {
  it("says whose chat it is and what it is for", () => {
    const html = render("video");
    const p = purposeById("video");
    expect(html).toContain(p.title);
    expect(html).toContain(p.placeholder);
  });

  it("is a different chat on a different page, from the same component", () => {
    expect(render("website")).toContain(purposeById("website").title);
    expect(render("website")).not.toContain(purposeById("video").tagline);
  });

  it("shows the lane before anyone has typed", () => {
    const html = render("notes");
    for (const chip of purposeById("notes").lane.slice(0, 3)) expect(html).toContain(chip);
  });

  // The never-a-dead-end rule, at the pane level: with no agent to borrow it
  // says where the job will go instead of pretending someone is listening.
  it("says where a job goes when no agent is mounted", () => {
    const html = render("main");
    expect(html).toContain("In Queue");
    expect(html).toContain("goes to In Queue");
  });

  it("admits it does not know yet which brain will answer", () => {
    expect(render("main")).toContain("waking…");
  });

  // The design check fails a page with no real registry component on it, and
  // every chat that adopts this pane inherits these two — so they are part of
  // the contract, not decoration.
  it("carries the registry components the design check looks for", () => {
    const html = render("video");
    expect(html).toContain('data-component="magicui/magic-card"');
    expect(html).toContain('data-component="magicui/animated-shiny-text"');
  });
});
