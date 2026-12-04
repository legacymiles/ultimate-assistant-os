import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { BlockView } from "./Blocks";
import { newBlock } from "@/lib/new-jarvis/types";

// ---------------------------------------------------------------------------
// The brain-changed note has to be ON SCREEN, not just in the data.
//
// The bug this guards is the quiet one: the ladder steps down, the cloud
// answers, and the owner is never told — so a turn that sounds like a
// different model has no explanation anywhere they can see. A conditional
// render is exactly the kind of line that survives a refactor as `false`.
// ---------------------------------------------------------------------------

const noop = () => {};

function render(block: ReturnType<typeof newBlock>): string {
  return renderToStaticMarkup(
    createElement(BlockView, { block, onAnswerGate: noop, onRerun: noop, onStop: noop, onToggle: noop }),
  );
}

describe("BlockView", () => {
  it("shows the note when the brain changed mid-turn", () => {
    const html = render(
      newBlock({
        command: "open my email",
        mode: "do",
        status: "done",
        answer: "Opened it.",
        note: "Your PC's Claude couldn't take this step (Claude isn't signed in on this PC) — the cloud model answered instead.",
      }),
    );
    expect(html).toContain("Your PC&#x27;s Claude couldn&#x27;t take this step");
    expect(html).toContain("the cloud model answered instead");
    // Still shows the answer: a note is a footnote, never a replacement.
    expect(html).toContain("Opened it.");
  });

  it("shows nothing extra when the brain that was picked answered", () => {
    const html = render(newBlock({ command: "open my email", mode: "do", status: "done", answer: "Opened it." }));
    expect(html).not.toContain("answered instead");
    expect(html).toContain("Opened it.");
  });
});
