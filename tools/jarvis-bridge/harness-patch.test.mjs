import { describe, expect, it } from "vitest";

import { decide, patchFiles } from "./agents-unattended.mjs";
import { aliasFor } from "./harness-acp.mjs";
import { autoAllow, describeTool } from "./harness-gate.mjs";

// Jarvis's builder edits with `apply_patch`. Neither gate knew the name, so on
// 28 Dec 2026 a trusted build stopped at its first edit and a 22-minute
// unattended one was refused there. These pin both, and what must still stop.

const CWD = "C:/work/agent-1";
const patch = (...lines) => ({ input: ["*** Begin Patch", ...lines, "*** End Patch"].join("\n") });
const edit = (f) => [`*** Update File: ${f}`, "@@", "-a", "+b"];
const name = aliasFor("apply_patch");
const trusted = (input) => autoAllow(describeTool(name, input, CWD), { trust: "trusted", laneWrites: true });
const alone = (input) => decide(name, input, { roots: [CWD] }).allow;

describe("the builder's patch tool", () => {
  it("is passed inside its own copy, watched or not", () => {
    const p = patch(...edit("src/a.tsx"), ...edit("C:\\work\\agent-1\\src\\b.css"), "*** Add File: docs/c.md", "+hi");
    expect(trusted(p)).toBe(true);
    expect(alone(p)).toBe(true);
    expect(describeTool(name, p, CWD).title).toBe("Edit src/a.tsx, src/b.css, docs/c.md");
  });

  it("is stopped when ANY file is somewhere else", () => {
    for (const bad of ["C:/Users/me/real/x.ts", "../other/x.ts", "src/../../x.ts", "/etc/x", "node_modules/a/index.js", ".git/config", "C:/work/agent-1/../x.ts", "C:x.ts"]) {
      const p = patch(...edit("src/a.tsx"), ...edit(bad));
      expect(trusted(p), bad).toBe(false);
      expect(alone(p), bad).toBe(false);
    }
  });

  it("sees a move, and a header hidden by indentation", () => {
    expect(trusted(patch("*** Update File: a.ts", "*** Move to: ../b.ts", "@@", "-a", "+b"))).toBe(false);
    expect(alone(patch("*** Add File: a.ts", "+x", "  *** Add File: ../b.ts", "+y"))).toBe(false);
    expect(alone(patch("*** Add File: a.ts", "+x", " *** Delete File: b.ts"))).toBe(false);
  });

  it("is never passed when it cannot be read", () => {
    for (const p of [{}, { input: "" }, { input: "hello" }, patch("*** Rename File: a"), patch("***Add File: a"), patch("*** Add File:")]) {
      expect(trusted(p)).toBe(false);
      expect(alone(p)).toBe(false);
    }
  });

  it("does not delete with nobody watching", () => {
    expect(alone(patch("*** Delete File: src/a.ts"))).toBe(false);
  });

  it("is not confused by a file's own text", () => {
    expect(patchFiles(patch(...edit("a.md"), "+*** Update File: ../x", "+*** note").input)).toEqual({ files: ["a.md"], deletes: false });
  });

  it("still asks when the owner set it to ask", () => {
    expect(autoAllow(describeTool(name, patch(...edit("a.ts")), CWD), { trust: "ask" })).toBe(false);
  });
});
