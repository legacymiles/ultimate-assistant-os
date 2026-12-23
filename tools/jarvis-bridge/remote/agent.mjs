// Jarvis Remote on this laptop: ask the hub for work, do it on the home
// network, report back. Outbound only — nothing on the internet can reach in.
// Hue and TV pairing secrets stay in out/remote.json and are never sent.

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { hostname } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { originAllowed } from "../guard.mjs";
import { DRIVERS, discover } from "./drivers.mjs";
import { productPhotos } from "./photos.mjs";

const FILE = join(dirname(fileURLToPath(import.meta.url)), "..", "out", "remote.json");

const load = () => {
  try {
    return existsSync(FILE) ? JSON.parse(readFileSync(FILE, "utf8")) : {};
  } catch {
    return {};
  }
};
let memory = load();
const save = () => writeFileSync(FILE, JSON.stringify(memory, null, 2), { encoding: "utf8", mode: 0o600 });

let timer = null;
let pending = {};
let watch = [];
let lastRead = 0;
let problem = "";
let beat = "";

export function status() {
  return { linked: Boolean(memory.hub && memory.key), hub: memory.hub ?? "", seenAt: beat, problem };
}

/** Called by the page on this laptop: which hub, and this home's helper key. */
export function link({ hub, key }) {
  const origin = String(hub ?? "").replace(/\/+$/, "");
  if (!originAllowed(origin)) throw Object.assign(new Error("That isn't a Jarvis address."), { status: 403 });
  if (!/^[a-f0-9]{48}$/.test(String(key ?? ""))) throw Object.assign(new Error("That link key isn't right."), { status: 400 });
  memory = { ...memory, hub: origin, key };
  save();
  start();
  return status();
}

export function unlink() {
  delete memory.hub;
  delete memory.key;
  save();
  clearTimeout(timer);
  timer = null;
  return status();
}

async function run(job) {
  if (job.type === "scan") {
    const { found, notes } = await discover(memory);
    save();
    pending.found = found;
    pending.notes = notes;
    return {};
  }
  const device = job.device;
  const driver = DRIVERS[device?.driver];
  if (!driver) throw new Error("This laptop doesn't know that kind of device yet.");
  if (job.type === "photos") {
    pending.photos = { deviceId: `helper-${device.id}`, choices: await productPhotos(device.brand, device.model) };
    if (!pending.photos.choices.length) throw new Error("No product photo turned up. Take one with your camera instead.");
    return {};
  }
  await driver.send(device, job.cmd, memory);
  save();
  return { state: driver.read ? await driver.read(device, memory).catch(() => undefined) : undefined };
}

/** Readings from devices that can be asked, at most every 45 seconds. */
async function readings() {
  if (Date.now() - lastRead < 45_000) return undefined;
  lastRead = Date.now();
  return Promise.all(
    watch.filter((d) => DRIVERS[d.driver]?.read).slice(0, 30).map(async (d) => {
      try {
        return { id: d.id, state: await DRIVERS[d.driver].read(d, memory), online: true };
      } catch {
        return { id: d.id, state: {}, online: false };
      }
    }),
  );
}

async function poll() {
  let next = 15_000;
  const report = { host: hostname(), ...pending, states: await readings() };
  pending = {};
  try {
    const res = await fetch(`${memory.hub}/api/jarvis-remote/helper`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${memory.key}` },
      body: JSON.stringify(report),
      signal: AbortSignal.timeout(25_000),
    });
    const body = await res.json().catch(() => ({}));
    if (res.status === 401) {
      problem = body.error ?? "This laptop isn't linked any more.";
      return unlink();
    }
    if (!res.ok) throw new Error(body.error ?? `hub ${res.status}`);
    problem = "";
    beat = new Date().toISOString();
    watch = body.watch ?? [];
    next = body.next ?? next;
    for (const job of body.jobs ?? []) {
      try {
        (pending.results ??= []).push({ jobId: job.id, ok: true, ...(await run(job)) });
      } catch (e) {
        (pending.results ??= []).push({ jobId: job.id, ok: false, error: String(e?.message ?? e).slice(0, 160) });
      }
      next = 200;
    }
  } catch (e) {
    problem = String(e?.message ?? e);
    // Keep what we had to say; it goes with the next try.
    pending = { ...report, ...pending, states: undefined };
  }
  if (memory.hub) timer = setTimeout(poll, next);
}

export function start() {
  if (!memory.hub || !memory.key) return;
  clearTimeout(timer);
  timer = setTimeout(poll, 100);
}
