import { describe, expect, it } from "vitest";
import { runNightShift } from "../../../../tools/images-videos-cron/src/index";

const env = { APP_URL: "https://app.test/", IMAGES_VIDEOS_TICK_TOKEN: "secret" };
const answers = (...list: [number, unknown][]) => {
  const calls: { url: string; auth: string }[] = [];
  const send = (async (url: string, init: RequestInit) => {
    calls.push({ url, auth: (init.headers as Record<string, string>).authorization });
    const [status, body] = list[Math.min(calls.length - 1, list.length - 1)];
    return new Response(JSON.stringify(body), { status });
  }) as unknown as typeof fetch;
  return { send, calls };
};

describe("the night timer", () => {
  it("ticks until the app says done", async () => {
    const a = answers([200, { done: false, checked: 3 }], [200, { done: true, checked: 2 }]);
    expect(await runNightShift(env, a.send)).toEqual({ ticks: 2, checked: 5, done: true });
    expect(a.calls[0]).toEqual({ url: "https://app.test/api/images-videos/caretaker/tick", auth: "Bearer secret" });
  });
  it("throws when a tick fails or answers nonsense, so it never looks green", async () => {
    await expect(runNightShift(env, answers([500, { error: "x" }]).send)).rejects.toThrow("500");
    await expect(runNightShift(env, answers([200, { hello: 1 }]).send)).rejects.toThrow("{done}");
    await expect(runNightShift({ ...env, IMAGES_VIDEOS_TICK_TOKEN: "" }, answers([200, {}]).send)).rejects.toThrow("must both be set");
  });
  it("stops on its own when work never ends", async () => {
    const r = await runNightShift(env, answers([200, { done: false, checked: 1 }]).send);
    expect(r).toMatchObject({ done: false, ticks: 100 });
  });
});
