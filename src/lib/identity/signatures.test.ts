import { describe, expect, it } from "vitest";
import { applyChanges } from "@/lib/profiles/changes";
import { emptyProfiles } from "@/lib/profiles/seed";
import { cleanSignature, consentedIds, mayKeep, pickDiverse, scoreAgainst } from "./signatures";

const vec = (i: number, j = -1, w = 0) => {
  const v = new Array(128).fill(0);
  v[i] = Math.sqrt(1 - w * w);
  if (j >= 0) v[j] = w;
  return v;
};

describe("face signatures", () => {
  it("accepts only a 128-number signature and scales it to length 1", () => {
    expect(cleanSignature([1, 2, 3])).toBeNull();
    expect(cleanSignature(new Array(128).fill(0))).toBeNull();
    expect(cleanSignature(new Array(128).fill(NaN))).toBeNull();
    expect(Math.hypot(...cleanSignature(new Array(128).fill(5))!)).toBeCloseTo(1, 3);
  });
  it("scores by the three closest, so one odd saved face does not decide", () => {
    const saved = [vec(0), vec(0), vec(0), vec(5)];
    expect(scoreAgainst(vec(0), saved)).toBeCloseTo(1);
    expect(scoreAgainst(vec(5), saved)).toBeCloseTo(1 / 3);
    expect(scoreAgainst(vec(0), [])).toBe(-1);
  });
  it("keeps at most 12, preferring the ones that differ", () => {
    const same = Array.from({ length: 30 }, () => ({ signature: vec(0) }));
    const odd = { signature: vec(9) };
    const kept = pickDiverse([...same, odd]);
    expect(kept).toHaveLength(12);
    expect(kept).toContain(odd);
  });
  it("keeps nothing without remember, and a child only with a guardian's yes", () => {
    expect(mayKeep({ remember: false, minor: false })).toBe("name_only");
    expect(mayKeep({ remember: true, minor: true })).toBe("ask_guardian");
    expect(mayKeep({ remember: true, minor: true, guardianConfirmed: false })).toBe("name_only");
    expect(mayKeep({ remember: true, minor: true, guardianConfirmed: true })).toBe("keep");
  });
  it("counts only people whose consent is on", () => {
    let data = emptyProfiles();
    data = applyChanges(data, [{ op: "add_node", ref: "new:a", parent: "root", name: "Brandy", kind: "person" }]).data;
    const id = data.nodes.root.children.at(-1)!;
    expect(consentedIds(data).has(id)).toBe(false);
    data = applyChanges(data, [{ op: "patch_node", node: id, patch: { faceConsent: { granted: true, at: "x", by: "owner" } } }]).data;
    expect(consentedIds(data).has(id)).toBe(true);
    expect(consentedIds(null).size).toBe(0);
  });
});
