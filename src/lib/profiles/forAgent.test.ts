import { describe, expect, it } from "vitest";
import { MASKED, agentOutline, agentView, destinations, factCount } from "./forAgent";
import { readSample } from "./style";
import { ROOT } from "./seed";
import type { Item, ProfileNode, ProfilesData } from "./types";

const item = (id: string, k: string, v: string, over: Partial<Item> = {}): Item => ({ id, k, v, ...over });

const nodeOf = (id: string, name: string, over: Partial<ProfileNode> = {}): ProfileNode => ({
  id,
  name,
  kind: "person",
  label: "Person",
  sub: "",
  children: [],
  links: [],
  sections: [],
  media: [],
  ...over,
});

function web(nodes: ProfileNode[]): ProfilesData {
  const root = nodeOf(ROOT, "Everything", { kind: "thing", label: "Root", children: nodes.map((n) => n.id) });
  return {
    version: 1,
    nodes: Object.fromEntries([root, ...nodes].map((n) => [n.id, n])),
    memory: [],
    log: [],
    examples: false,
    settings: { mask: true, brain: "auto" },
  };
}

const me = () =>
  nodeOf("me", "Osh", {
    sub: "that's me",
    sections: [
      {
        id: "s1",
        title: "Contact",
        items: [
          item("i1", "Email", "osh@example.com"),
          item("i2", "Gas code", "4471", { secret: true }),
          item("i3", "Social security", "000-00-0000", { noAi: true }),
        ],
      },
    ],
  });

describe("what an outside agent is shown", () => {
  it("gives it the ordinary facts, so it stops asking what it already knows", () => {
    const out = agentOutline(web([me()]));
    expect(out).toContain("Osh");
    expect(out).toContain("osh@example.com");
  });

  it("names a private row but never its value", () => {
    const out = agentOutline(web([me()]));
    expect(out).toContain("Gas code");
    expect(out).toContain(MASKED);
    expect(out).not.toContain("4471");
  });

  it("leaves a no-AI row out entirely \u2014 not even its label", () => {
    const out = agentOutline(web([me()]));
    expect(out).not.toContain("Social security");
    expect(out).not.toContain("000-00-0000");
  });

  it("skips a profile the owner hid from Jarvis, and everything in it", () => {
    const secretive = nodeOf("h1", "Not your business", {
      hidden: true,
      sections: [{ id: "s", title: "Notes", items: [item("x", "Thing", "do not show this")] }],
    });
    const out = agentOutline(web([me(), secretive]));
    expect(out).not.toContain("Not your business");
    expect(out).not.toContain("do not show this");
  });

  it("skips an archived profile", () => {
    const gone = nodeOf("a1", "Old job", { archived: true, sections: [{ id: "s", title: "Work", items: [item("x", "Employer", "Former Corp")] }] });
    expect(agentOutline(web([me(), gone]))).not.toContain("Former Corp");
  });

  it("leaves the seeded examples out, because they are not facts", () => {
    const fake = nodeOf("e1", "Leo", { example: true, sections: [{ id: "s", title: "School", items: [item("x", "Grade", "4th")] }] });
    expect(agentOutline(web([me(), fake]))).not.toContain("Leo");
    expect(agentOutline(web([me(), fake]), { withExamples: true })).toContain("Leo");
  });

  it("does not print the root container as if it were a person", () => {
    expect(destinations(web([me()]))).toEqual(["#me Osh (person)"]);
  });

  it("counts only real facts, examples and withheld rows included in neither" , () => {
    const fake = nodeOf("e1", "Leo", { example: true, sections: [{ id: "s", title: "School", items: [item("x", "Grade", "4th")] }] });
    // Three rows on Osh, one of them noAi — the count is of rows on file, and
    // the example profile's row is not one of them.
    expect(factCount(web([me(), fake]))).toBe(3);
  });

  it("carries the writing and speaking style, and no audio with it", () => {
    const styled = nodeOf("me", "Osh", {
      writing: { text: "Shipped it. Works great!", at: "x", read: readSample("Shipped it. Works great!") },
      voice: { src: "data:audio/webm;base64,SECRETAUDIO", mime: "audio/webm", secs: 20, said: "Shipped it. Works great!", at: "x", read: readSample("Shipped it. Works great!", undefined, 20) },
    });
    const out = agentOutline(web([styled]));
    expect(out).toContain("[Voice and writing]");
    expect(out).toContain("writes:");
    expect(out).toContain("speaks:");
    expect(out).not.toContain("SECRETAUDIO");
    expect(out).not.toContain("data:audio");
  });

  it("omits a section whose every row was withheld, rather than printing an empty one", () => {
    const n = nodeOf("n1", "Papers", { sections: [{ id: "s", title: "Private", items: [item("x", "SSN", "1", { noAi: true })] }] });
    expect(agentOutline(web([n]))).not.toContain("[Private]");
  });
});

describe("agentView \u2014 the whole thing, with its rules", () => {
  it("says plainly when there is nothing on file, and forbids filling it in", () => {
    const view = agentView(web([]));
    expect(view).toContain("empty");
    expect(view).toContain("Do not invent");
  });

  it("counts what it has and tells the agent it cannot write", () => {
    const view = agentView(web([me()]));
    expect(view).toContain("3 facts across 1 profiles");
    expect(view).toContain("You cannot write here");
  });

  it("tells the agent what a masked value means, so it never writes a placeholder", () => {
    const view = agentView(web([me()]));
    expect(view).toContain("Never guess one");
  });

  it("never carries a private value, however it is assembled", () => {
    const view = agentView(web([me()]));
    expect(view).not.toContain("4471");
    expect(view).not.toContain("000-00-0000");
  });
});
