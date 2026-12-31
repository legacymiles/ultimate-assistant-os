import { describe, expect, it } from "vitest";
// The design brief the mockup gate requires before any screen is written.
// The script lives in claude-home (mirrored to ~/.claude/tools/mockup-gate).
import { AXES, bankRows, checkBrief, detectKinds, EXAMPLE, loadGrammar, similar } from "../../../claude-home/tools/mockup-gate/brief.mjs";

const g = loadGrammar(new URL("../../../claude-home/tools/mockup-gate/grammar.json", import.meta.url).pathname.replace(/^\/(\w:)/, "$1"));
const copy = () => JSON.parse(JSON.stringify(EXAMPLE));

describe("design brief", () => {
  it("passes the worked example", () => {
    expect(checkBrief(copy(), g, [])).toEqual([]);
  });

  it("refuses the tile grid the owner named", () => {
    const b = copy();
    b.layout = "card-grid";
    expect(checkBrief(b, g).join()).toMatch(/boring default/);
  });

  it("refuses feelings that fit every website", () => {
    const b = copy();
    b.personality.feeling = ["modern", "clean", "sleek"];
    expect(checkBrief(b, g).join()).toMatch(/every website/);
  });

  it("refuses a lead that is not a design skill", () => {
    const b = copy();
    b.lead.skill = "supabase";
    expect(checkBrief(b, g).join()).toMatch(/not a design lead/);
  });

  it("needs three directions on three different layouts", () => {
    const b = copy();
    b.directions = b.directions.map((d: { layout: string }) => ({ ...d, layout: "control-room" }));
    expect(checkBrief(b, g).join()).toMatch(/three DIFFERENT layouts/);
  });

  it("needs a control among the components", () => {
    const b = copy();
    b.components = b.components.map((c: { job: string }) => ({ ...c, job: "text" }));
    expect(checkBrief(b, g).join()).toMatch(/CONTROL/);
  });

  it("refuses a look that repeats a recent build", () => {
    const recent = [{ date: "2026-12-25", app: "Old", ...EXAMPLE.axes }];
    expect(checkBrief(copy(), g, recent).join()).toMatch(/only 0 of 8 differ/);
  });

  it("counts a re-planned app once", () => {
    const row = { date: "2026-12-25", app: "Old", ...EXAMPLE.axes };
    expect(checkBrief(copy(), g, [row, row]).filter((f: string) => f.includes("differ"))).toHaveLength(1);
  });

  it("reads the design bank table", () => {
    const md = "| Date | App |\n|---|---|\n| 2026-12-23 | Motion Lab | a | b | c | d | e | f | g | h | not run |\n";
    expect(bankRows(md)).toEqual([{ date: "2026-12-23", app: "Motion Lab", ground: "a", palette: "b", type: "c", layout: "d", hero: "e", signature: "f", imagery: "g", motion: "h" }]);
  });

  it("treats shared words as the same axis value", () => {
    expect(similar("warm studio black with tungsten", "studio black, tungsten glow")).toBe(true);
    expect(similar("bright daylight paper", "neon night city")).toBe(false);
    expect(AXES).toHaveLength(8);
  });
});

describe("what the site is for", () => {
  // The Email desk, 2026-12-29: fifteen addresses to organise, drawn as a wallet.
  const email = () => {
    const b = copy();
    b.request = "i need a app to show my emails and there purpose, organized";
    b.purpose = { ...b.purpose, kind: "email-productivity", said: "show my emails and there purpose" };
    return b;
  };

  it("refuses a prop world on a tool people work in", () => {
    const b = email();
    b.personality.metaphor = "a wallet: every address is a pass card";
    expect(checkBrief(b, g).join()).toMatch(/gets no prop world/);
  });

  it("allows it when the owner asked in those words", () => {
    const b = email();
    b.request += " and make it look like a wallet";
    b.personality.concept = "a wallet";
    b.personality.asked = "look like a wallet";
    expect(checkBrief(b, g).join()).not.toMatch(/prop world/);
  });

  it("holds the brief to the owner's own words", () => {
    const b = email();
    b.purpose.said = "a fast inbox that answers mail";
    expect(checkBrief(b, g).join()).toMatch(/purpose\.said/);
    delete b.purpose.not;
    expect(checkBrief(b, g).join()).toMatch(/purpose\.not/);
  });

  it("does not take a site from memory", () => {
    expect(checkBrief(copy(), g, [], { studied: () => false }).join()).toMatch(/never photographed/);
  });

  it("knows the kind from the request", () => {
    expect(detectKinds("an app to categorize my emails")[0]).toBe("email-productivity");
  });
});

describe("design brief sources and assets", () => {
  it("needs a gallery and a registry reference", () => {
    const b = copy();
    b.references = [{ url: "https://example.com", took: "nothing in particular here really" }];
    const f = checkBrief(b, g).join();
    expect(f).toMatch(/Awwwards/);
    expect(f).toMatch(/21st\.dev/);
  });

  it("needs an asset skill from the free studio", () => {
    const b = copy();
    b.assets = [{ skill: "supabase", makes: "nothing visible" }];
    expect(checkBrief(b, g).join()).toMatch(/asset skill/);
  });
});
