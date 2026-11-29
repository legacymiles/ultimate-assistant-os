import { describe, expect, it, vi } from "vitest";
import { SAMPLE_AVATAR, describeLive, parseLiveConfig, readLiveConfig } from "./liveConfig";

// The shape LiveTalking really answers with, copied from a running server.
const REAL = {
  code: 0,
  msg: "ok",
  data: {
    config: {
      config: "config.yaml",
      fps: 25,
      model: "wav2lip",
      avatar_id: "alex_live",
      batch_size: 16,
      modelres: 256,
      transport: "webrtc",
      listenport: 8010,
    },
  },
};

describe("parseLiveConfig", () => {
  it("reads the avatar actually running", () => {
    const cfg = parseLiveConfig(REAL);
    expect(cfg?.avatarId).toBe("alex_live");
    expect(cfg?.model).toBe("wav2lip");
    expect(cfg?.fps).toBe(25);
  });

  it("flags the project's demo avatar, which is never the owner's", () => {
    expect(parseLiveConfig(REAL)?.sample).toBe(false);
    const demo = { data: { config: { avatar_id: SAMPLE_AVATAR, model: "wav2lip" } } };
    expect(parseLiveConfig(demo)?.sample).toBe(true);
  });

  it("answers null on anything that is not a config", () => {
    expect(parseLiveConfig(null)).toBeNull();
    expect(parseLiveConfig({})).toBeNull();
    expect(parseLiveConfig({ data: {} })).toBeNull();
    expect(parseLiveConfig({ data: { config: {} } })).toBeNull();
  });

  it("defaults fps rather than reporting NaN", () => {
    const cfg = parseLiveConfig({ data: { config: { avatar_id: "alex_portrait", model: "wav2lip" } } });
    expect(cfg?.fps).toBe(25);
  });
});

describe("describeLive", () => {
  it("names the avatar and the backend", () => {
    expect(describeLive(parseLiveConfig(REAL))).toBe("alex_live · wav2lip");
  });

  it("says nothing when there is nothing to say", () => {
    expect(describeLive(null)).toBeNull();
  });
});

describe("readLiveConfig", () => {
  it("asks the running server", async () => {
    const fetchFn = vi.fn().mockResolvedValue({ ok: true, json: async () => REAL });
    const cfg = await readLiveConfig("http://127.0.0.1:8010", fetchFn);
    expect(fetchFn.mock.calls[0][0]).toBe("http://127.0.0.1:8010/api/admin/config");
    expect(cfg?.avatarId).toBe("alex_live");
  });

  it("answers null when it is not running, instead of throwing at the page", async () => {
    const down = vi.fn().mockRejectedValue(new Error("ECONNREFUSED"));
    expect(await readLiveConfig("http://127.0.0.1:8010", down)).toBeNull();
    const notOk = vi.fn().mockResolvedValue({ ok: false, json: async () => ({}) });
    expect(await readLiveConfig("http://127.0.0.1:8010", notOk)).toBeNull();
  });
});
