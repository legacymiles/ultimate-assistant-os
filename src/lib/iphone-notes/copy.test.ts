import { describe, expect, it, vi } from "vitest";
import { copyVia, type CopyEffects } from "./copy";

/**
 * The ladder that replaced a `window.prompt` fallback. That fallback threw
 * "prompt() is not supported" in an embedded page, so the button copied
 * nothing and still said nothing — which is the one outcome worth testing for.
 */
function effects(over: Partial<CopyEffects> = {}): CopyEffects {
  return {
    write: vi.fn(async () => {}),
    exec: vi.fn(() => true),
    select: vi.fn(() => true),
    ...over,
  };
}

const refused = () => Promise.reject(new Error("Document is not focused."));

describe("copyVia", () => {
  it("uses the clipboard when it is allowed, and stops there", async () => {
    const fx = effects();
    expect(await copyVia("the whole note", fx)).toBe("copied");
    expect(fx.write).toHaveBeenCalledWith("the whole note");
    expect(fx.exec).not.toHaveBeenCalled();
    expect(fx.select).not.toHaveBeenCalled();
  });

  it("falls to execCommand when the clipboard is refused", async () => {
    const fx = effects({ write: vi.fn(refused) });
    expect(await copyVia("x", fx)).toBe("copied");
    expect(fx.exec).toHaveBeenCalledWith("x");
    expect(fx.select).not.toHaveBeenCalled();
  });

  it("selects the text, and says so, when nothing can reach the clipboard", async () => {
    const fx = effects({ write: vi.fn(refused), exec: vi.fn(() => false) });
    // "selected" is not "copied": the label must not claim a copy that did
    // not happen, because the owner would paste whatever was there before.
    expect(await copyVia("x", fx)).toBe("selected");
    expect(fx.select).toHaveBeenCalled();
  });

  it("says failed when there is no field to select either", async () => {
    const fx = effects({ write: vi.fn(refused), exec: vi.fn(() => false), select: vi.fn(() => false) });
    expect(await copyVia("x", fx)).toBe("failed");
  });

  it("survives a fallback that throws rather than returns false", async () => {
    // The actual bug: the fallback threw, the promise rejected unhandled, and
    // the button never left "Copy all".
    const fx = effects({
      write: vi.fn(refused),
      exec: vi.fn(() => {
        throw new Error("prompt() is not supported.");
      }),
    });
    await expect(copyVia("x", fx)).resolves.toBe("selected");
  });

  it("survives every route throwing", async () => {
    const boom = () => {
      throw new Error("no");
    };
    const fx = effects({ write: vi.fn(refused), exec: vi.fn(boom), select: vi.fn(boom) });
    await expect(copyVia("x", fx)).resolves.toBe("failed");
  });

  it("copies nothing for an empty draft, and touches no route", async () => {
    const fx = effects();
    expect(await copyVia("", fx)).toBe("failed");
    expect(fx.write).not.toHaveBeenCalled();
  });

  it("hands the text over whole, however long", async () => {
    const long = "a".repeat(19_999);
    const fx = effects();
    await copyVia(long, fx);
    expect((fx.write as ReturnType<typeof vi.fn>).mock.calls[0][0]).toHaveLength(19_999);
  });
});
