import { describe, expect, it } from "vitest";
import { explainExit, faceArgs } from "./face.mjs";

describe("the live face's command line", () => {
  it("is always Alex, on this PC's port, with his moves when they exist", () => {
    const a = faceArgs();
    expect(a[a.indexOf("--avatar_id") + 1]).toBe("alex_live");
    expect(a[a.indexOf("--listenport") + 1]).toBe("8010");
    expect(a).toContain("--customvideo_config");
    expect(faceArgs({ hasMoves: false })).not.toContain("--customvideo_config");
  });
});

describe("why it stopped, in plain words", () => {
  it("names the fix for the failures people actually hit", () => {
    expect(explainExit("torch.cuda.OutOfMemoryError: CUDA out of memory", 1)).toMatch(/graphics card/);
    expect(explainExit("OSError: [Errno 10048] error while attempting to bind", 1)).toMatch(/8010/);
    expect(explainExit("ModuleNotFoundError: No module named 'resampy'", 1)).toMatch(/resampy/);
    expect(explainExit("something new", 3)).toMatch(/code 3.*live-face\.log/);
  });
});
