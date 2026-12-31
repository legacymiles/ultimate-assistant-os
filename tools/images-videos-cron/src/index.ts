// POST /api/images-videos/caretaker/tick again and again until {done:true}.
// A tick that fails throws, so the run shows as failed instead of green.

export interface Env {
  APP_URL: string;
  IMAGES_VIDEOS_TICK_TOKEN: string;
}

// A cron run has 15 minutes; stop early and let the next hour carry on.
const MAX_MS = 12 * 60_000;
const MAX_TICKS = 100;
const TICK_TIMEOUT = 60_000;

export async function runNightShift(env: Env, send: typeof fetch = fetch, now: () => number = Date.now): Promise<{ ticks: number; checked: number; done: boolean }> {
  if (!env.APP_URL || !env.IMAGES_VIDEOS_TICK_TOKEN) throw new Error("APP_URL and IMAGES_VIDEOS_TICK_TOKEN must both be set");
  const url = `${env.APP_URL.replace(/\/$/, "")}/api/images-videos/caretaker/tick`;
  const started = now();
  let checked = 0, ticks = 0;
  while (ticks < MAX_TICKS && now() - started < MAX_MS) {
    const res = await send(url, { method: "POST", headers: { authorization: `Bearer ${env.IMAGES_VIDEOS_TICK_TOKEN}` }, redirect: "manual", signal: AbortSignal.timeout(TICK_TIMEOUT) });
    ticks++;
    if (res.status !== 200) throw new Error(`night shift tick failed: ${res.status} ${(await res.text().catch(() => "")).slice(0, 200)}`);
    const body = (await res.json().catch(() => null)) as { done?: unknown; checked?: unknown } | null;
    if (!body || typeof body.done !== "boolean") throw new Error("night shift tick failed: the app did not answer with {done}");
    checked += Number(body.checked) || 0;
    if (body.done) return { ticks, checked, done: true };
  }
  // Not an error: the cursor is saved and the next hour carries on.
  console.log(`night shift: stopped after ${ticks} ticks with work left`);
  return { ticks, checked, done: false };
}

const worker = {
  async scheduled(_event: unknown, env: Env): Promise<void> {
    const r = await runNightShift(env);
    console.log(`night shift: ${r.checked} checked in ${r.ticks} ticks`);
  },
};
export default worker;
