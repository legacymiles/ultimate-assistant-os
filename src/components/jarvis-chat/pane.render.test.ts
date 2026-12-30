import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
// next/font only exists inside a Next build.
vi.mock("@/lib/fonts", () => ({ njChat: { variable: "font-nj-chat" } }));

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
    const html = render("notes").toLowerCase();
    for (const chip of purposeById("notes").lane.slice(0, 3)) expect(html).toContain(chip.toLowerCase());
  });

  // The owner, 2026-12-29: "it needs to have 1 look". Same box, same slot, same
  // router and mic, whatever the page is for.
  it("wears the same parts on every page", () => {
    for (const p of ["main", "video", "website", "notes"] as const) {
      const html = render(p);
      for (const part of ["jv-pane", "chat-composer", "cc-slot", "cc-router", ">Talk<", ">Send<"]) expect(html, `${p}: ${part}`).toContain(part);
    }
  });

  // It used to promise In Queue here and answer nothing. A page with no agent
  // now does the work itself (src/lib/jarvis-chat/alone.ts), so it must not.
  it("never opens by saying it cannot do the job", () => {
    expect(render("main")).not.toMatch(/In Queue|isn't open|sign in/i);
  });

  it("admits it does not know yet which brain will answer", () => {
    expect(render("main")).toContain("waking…");
  });

  // The design check looks for a real registry component on the page.
  it("carries a registry component", () => {
    expect(render("video")).toContain('data-component="magicui/animated-shiny-text"');
  });
});
