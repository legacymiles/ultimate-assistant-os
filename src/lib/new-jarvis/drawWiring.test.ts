import { describe, expect, it } from "vitest";

import { classify } from "./actions";
import { isHubTool, routeFor, toolByName, toolsFor } from "./agentTools";

// A tool nobody can reach is a tool that does not exist. Jarvis went months
// with two free drawing engines on the owner's own machine and no way to ask
// for a picture, so these four facts are worth a test of their own.
describe("Jarvis can draw", () => {
  it("offers draw_image as a hub tool, with the PC agent stopped", () => {
    // Hub, not bridge: the drawing happens in the owner's own tab, which is
    // the only thing in the chain that can reach 127.0.0.1.
    expect(routeFor("draw_image")).toBe("hub/draw_image");
    expect(isHubTool("draw_image")).toBe(true);
    expect(toolsFor({}).some((t) => t.name === "draw_image")).toBe(true);
  });

  it("tells the model when to reach for it, and that a photo is a reference", () => {
    const d = toolByName("draw_image")!.description;
    expect(d).toMatch(/picture/i);
    expect(d).toMatch(/reference/i);
    expect(d).toMatch(/free/i);
  });

  it("takes the prompt, the count and the shape", () => {
    const p = toolByName("draw_image")!.parameters as { properties: Record<string, unknown>; required: string[] };
    expect(Object.keys(p.properties).sort()).toEqual(["aspect", "count", "prompt"]);
    expect(p.required).toEqual(["prompt"]);
  });

  it("needs no approval — it costs nothing and nothing leaves the machine", () => {
    const v = classify({ route: "hub/draw_image", args: { prompt: "a red bicycle in snow" } });
    expect(v.confirm).toBe(false);
    expect(v.risk).toBe("read");
    expect(v.summary).toMatch(/a red bicycle in snow/);
  });
});
