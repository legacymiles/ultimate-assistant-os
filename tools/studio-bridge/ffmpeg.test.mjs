import { delimiter, join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { ffmpegDir, useFfmpeg } from "./ffmpeg.mjs";

const x = process.platform === "win32" ? ".exe" : "";
const home = join("C:", "Users", "someone");
const pkgs = join(home, "AppData", "Local", "Microsoft", "WinGet", "Packages");
const pkg = join(pkgs, "Gyan.FFmpeg_x");
const files = (dirs) => new Set(dirs.flatMap((d) => [join(d, `ffmpeg${x}`), join(d, `ffprobe${x}`)]));
const folders = { [pkgs]: ["Other.Tool", "Gyan.FFmpeg_x"], [pkg]: ["ffmpeg-9.0.1-full_build", "ffmpeg-10.0-full_build", "readme.txt"] };
const list = (d) => { if (!folders[d]) throw new Error("ENOENT"); return folders[d]; };

describe("finding ffmpeg", () => {
  const nine = join(pkg, "ffmpeg-9.0.1-full_build", "bin"), ten = join(pkg, "ffmpeg-10.0-full_build", "bin");
  it("finds a login's own install from a service that cannot see that login's PATH, newest first", () => {
    const have = files([nine, ten]);
    expect(ffmpegDir({ PATH: join("C:", "Windows") }, home, (f) => have.has(f), list)).toBe(ten);
  });
  it("uses the one on PATH before looking anywhere else, and needs ffprobe beside it", () => {
    // Real folders for whichever system runs this: "D:/tools" on a Linux PATH is two entries, split at the colon.
    const mine = resolve("/", "tools"), half = resolve("/", "half");
    const have = files([mine, nine]);
    have.add(join(half, `ffmpeg${x}`));
    expect(ffmpegDir({ PATH: [half, mine].join(delimiter) }, home, (f) => have.has(f), list)).toBe(mine);
  });
  it("says so when there is none, and never overrides a path set by hand", () => {
    expect(ffmpegDir({ PATH: "" }, home, () => false, list)).toBeNull();
    const env = { Path: "a", FFMPEG_PATH: "mine" };
    useFfmpeg(env, "dir");
    expect(env).toEqual({ Path: ["a", "dir"].join(delimiter), FFMPEG_PATH: "mine", FFPROBE_PATH: join("dir", `ffprobe${x}`) });
  });
});
