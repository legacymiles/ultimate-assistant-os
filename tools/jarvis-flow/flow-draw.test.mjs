import { describe, expect, it } from "vitest";

import { attachReference, attachUpload, uploadLanded } from "./flow-draw.mjs";

// The bug, measured 2026-12-30: an upload went into Flow's library, nothing
// appeared in the prompt box, and attachUpload answered `attached: true` because
// the prompt box was visible. Every test here is about one thing -- "attached"
// means a new chip in the prompt box, and nothing else.
//
// No browser: a page that behaves like the measured menu. `waitForTimeout`
// returns at once, so the retry loops run as fast as they can.

function flow({ lists = true, attaches = true, chips = 0, leadListed = true, others = [] } = {}) {
  const state = { menu: false, chips, library: [...others], picks: 0 };

  const locator = (items) => ({
    first: () => locator(items.slice(0, 1)),
    filter: ({ hasText, hasNotText } = {}) => {
      const has = (item, want) => (want instanceof RegExp ? want.test(item.text) : item.text.includes(want));
      return locator(items.filter((i) => (!hasText || has(i, hasText)) && (!hasNotText || !has(i, hasNotText))));
    },
    count: async () => items.length,
    click: async () => items[0]?.click?.(),
  });

  // Picking an entry attaches it and closes the menu -- or, when `attaches` is
  // false, only closes the menu: the failure that was measured.
  const pick = () => {
    state.picks += 1;
    if (attaches) state.chips += 1;
    state.menu = false;
  };

  let chooserWaiting = null;
  const uploadButton = { text: "Upload media", click: () => chooserWaiting?.({ setFiles }) };
  const setFiles = async (path) => {
    if (lists) state.library.push(`image ${String(path).split(/[\\/]/).pop()} Image`);
  };

  const entries = () => (state.menu ? state.library.map((text) => ({ text, click: pick })) : []);

  return {
    state,
    locator: (selector) => {
      if (selector.startsWith("flow-ingredient-bar")) return locator(Array.from({ length: state.chips }, () => ({ text: "" })));
      if (selector.startsWith("button[aria-label=\"Add ingredients")) {
        return locator([{ text: "add", click: () => (state.menu = !state.menu) }]);
      }
      if (selector === ".cdk-overlay-container [role='option']") return locator(entries());
      if (selector === "[data-gflow-pick]") return locator([{ text: "lead", click: pick }]);
      // Every other overlay selector: the upload button, and no "Add to prompt".
      return locator(state.menu ? [uploadButton] : []);
    },
    // With no argument it is the rights-dialog check; with one, the lead search.
    evaluate: async (_fn, arg) => (arg === undefined ? false : leadListed),
    waitForTimeout: async () => {},
    waitForEvent: () => new Promise((resolve) => (chooserWaiting = resolve)),
    keyboard: { press: async (key) => key === "Escape" && (state.menu = false) },
  };
}

const FILE = "C:\\temp\\gflow-abc123-1.png";
const quick = { timeoutMs: 40 };

describe("attachUpload only says attached when the chip is there", () => {
  it("reports a miss when the upload only reaches the library", async () => {
    const page = flow({ attaches: false });
    const res = await attachUpload(page, FILE, quick);
    expect(res.attached).toBe(false);
    expect(res.why).toContain("never reached the prompt box");
    expect(page.state.picks).toBeGreaterThan(0);
    expect(page.state.menu).toBe(false);
  });

  it("says attached once the chip appears, and leaves the menu shut", async () => {
    const page = flow();
    const res = await attachUpload(page, FILE, quick);
    expect(res.attached).toBe(true);
    expect(page.state.chips).toBe(1);
    expect(page.state.picks).toBe(1);
    expect(page.state.menu).toBe(false);
  });

  it("is not fooled by a chip that was already there", async () => {
    const page = flow({ attaches: false, chips: 1 });
    expect((await attachUpload(page, FILE, quick)).attached).toBe(false);
  });

  it("reports a miss when the file is never listed", async () => {
    const res = await attachUpload(flow({ lists: false }), FILE, quick);
    expect(res.attached).toBe(false);
    expect(res.why).toContain("never finished");
  });
});

describe("attachReference only says attached when the chip is there", () => {
  const lead = "https://flow.google.com/asb/abc=s512";

  it("says attached when the chip appears", async () => {
    expect((await attachReference(flow(), lead)).attached).toBe(true);
  });

  it("reports a miss when picking the lead adds nothing", async () => {
    const res = await attachReference(flow({ attaches: false }), lead);
    expect(res.attached).toBe(false);
    expect(res.why).toContain("never reached the prompt box");
  });

  it("reports a lead that is not in the list", async () => {
    const res = await attachReference(flow({ leadListed: false }), lead);
    expect(res.attached).toBe(false);
    expect(res.why).toContain("not in the Recent list");
  });
});

describe("uploadLanded, the proof allow-uploads records", () => {
  it("does not take other pictures in the library for this upload", async () => {
    // What pressing Cancel on Google's terms looks like in a used project.
    expect(await uploadLanded(flow({ others: ["image holiday.jpg Image"] }), FILE)).toBe(false);
  });

  it("does not take a half-finished upload", async () => {
    expect(await uploadLanded(flow({ others: ["Uploading gflow-abc123-1.png"] }), FILE)).toBe(false);
  });

  it("is true once this file is listed", async () => {
    expect(await uploadLanded(flow({ others: ["image gflow-abc123-1.png Image"] }), FILE)).toBe(true);
  });
});
