import "server-only";

// ---------------------------------------------------------------------------
// Everything the remote can be asked to do. A command goes one of three ways:
// practice devices change on the spot, brand-cloud devices are called from
// here, and Wi-Fi devices are queued for the laptop helper to pick up.
// ---------------------------------------------------------------------------

import { RemoteError, applyCommand, canControl, canManage, cleanCommand, describe, mergeDevices, presetScenes, supports, visibleDevices } from "../engine";
import { addSample, kwhByDevice } from "../energy";
import { parseCommand } from "../parse";
import { dueSchedules } from "../schedule";
import type { Command, Device, Home, Job, Member, Scene, Schedule, Step } from "../types";
import { CLOUD, cloudList, cloudSend, sbWatts, type CloudVia } from "./cloud";
import { cleanPhoto, newId, readHome, readIndex, readPhoto, readSecrets, updateHome, updateIndex, writePhoto, writeSecrets } from "./store";
import type { Person } from "./auth";

const HELPER_FRESH_MS = 75_000;
const JOB_TIMEOUT_MS = 60_000;
const WATCH_MS = 60_000;

const nowIso = () => new Date().toISOString();
const text = (v: unknown, max = 60) => String(v ?? "").trim().slice(0, max);

export const helperOnline = (h: Home) => Boolean(h.helper && Date.now() - Date.parse(h.helper.seenAt) < HELPER_FRESH_MS);

function log(h: Home, by: string, line: string) {
  h.log = [{ at: nowIso(), by, text: line }, ...h.log].slice(0, 60);
}

/** Give up on jobs the laptop never answered, and forget old finished ones. */
function tidyJobs(h: Home) {
  const now = Date.now();
  for (const j of h.jobs) {
    if ((j.status === "waiting" || j.status === "taken") && now - Date.parse(j.createdAt) > JOB_TIMEOUT_MS) {
      j.status = "failed";
      j.error = "Your laptop didn't answer. Is it on and on the home Wi-Fi?";
      j.doneAt = nowIso();
    }
  }
  h.jobs = h.jobs.filter((j) => !j.doneAt || now - Date.parse(j.doneAt) < 3 * 60_000).slice(-60);
}

function queue(h: Home, by: string, job: Pick<Job, "type" | "deviceId" | "cmd">): Job {
  const j: Job = { ...job, id: newId(6), createdAt: nowIso(), by, status: "waiting" };
  h.jobs.push(j);
  return j;
}

function needHelper(h: Home) {
  if (!helperOnline(h)) throw new RemoteError("Your laptop helper is off. Turn the laptop on, or open this on the laptop and press Connect this laptop.", 409);
}

// --- sending commands --------------------------------------------------------

export interface Ran {
  done: string[];
  failed: string[];
}

export async function runSteps(homeId: string, me: Member, steps: Step[]): Promise<Ran> {
  const home = await readHome(homeId);
  if (!home) throw new RemoteError("That home no longer exists.", 404);
  if (!steps.length) throw new RemoteError("There's nothing to do there.");
  const failed: string[] = [];
  const ok: { device: Device; cmd: Command }[] = [];
  const secrets = steps.some((s) => CLOUD.includes(home.devices.find((d) => d.id === s.deviceId)?.via as CloudVia)) ? await readSecrets(homeId) : {};

  await Promise.all(
    steps.slice(0, 60).map(async (s) => {
      const device = home.devices.find((d) => d.id === s.deviceId);
      if (!device || !canControl(me, device)) return void failed.push("That device isn't shared with you.");
      try {
        const cmd = cleanCommand(device, s.cmd);
        if (CLOUD.includes(device.via as CloudVia)) await cloudSend(device, cmd, secrets);
        else if (device.via === "helper") needHelper(home);
        ok.push({ device, cmd });
      } catch (e) {
        failed.push(e instanceof Error ? e.message : `${device.name} didn't answer.`);
      }
    }),
  );

  if (ok.length) {
    await updateHome(homeId, (h) => {
      tidyJobs(h);
      for (const { device, cmd } of ok) {
        const d = h.devices.find((x) => x.id === device.id);
        if (!d) continue;
        if (d.via === "helper") queue(h, me.uid, { type: "command", deviceId: d.id, cmd });
        log(h, me.name, describe(d, cmd));
        d.state = applyCommand(d.state, cmd);
        if (d.via === "demo" && d.caps.includes("energy")) d.state.watts = d.state.on ? 900 : 0;
      }
    });
  }
  return { done: ok.map((o) => describe(o.device, o.cmd)), failed: [...new Set(failed)] };
}

export async function say(homeId: string, me: Member, line: string): Promise<{ said: string; failed: string[] }> {
  const home = await readHome(homeId);
  if (!home) throw new RemoteError("That home no longer exists.", 404);
  const parsed = parseCommand(text(line, 200), visibleDevices(home, me), home.scenes);
  if ("error" in parsed) throw new RemoteError(parsed.error);
  const steps = parsed.steps.filter((s) => {
    const d = home.devices.find((x) => x.id === s.deviceId);
    return d && supports(d, s.cmd.action);
  });
  const ran = await runSteps(homeId, me, steps);
  if (!ran.done.length) throw new RemoteError(ran.failed[0] ?? "Nothing happened.", 502);
  return { said: ran.done.length > 3 ? `${parsed.said}: done` : ran.done.join(", "), failed: ran.failed };
}

export function sceneById(home: Home, me: Member, id: string): Scene | undefined {
  return [...home.scenes, ...presetScenes(visibleDevices(home, me))].find((s) => s.id === id);
}

// --- schedules ----------------------------------------------------------------

export async function runDueSchedules(homeId: string): Promise<void> {
  const home = await readHome(homeId);
  if (!home || !dueSchedules(home, new Date()).length) return;
  // Claim first, so two ticks can't both run one.
  const { out: claimed } = await updateHome(homeId, (h) =>
    dueSchedules(h, new Date()).map(({ schedule, date }) => {
      h.schedules.find((s) => s.id === schedule.id)!.lastRun = date;
      return schedule;
    }),
  );
  const owner = home.members.find((m) => m.role === "owner")!;
  for (const s of claimed) {
    const scene = s.sceneId ? sceneById(home, owner, s.sceneId) : undefined;
    const steps = scene?.steps ?? (s.step ? [s.step] : []);
    if (steps.length) await runSteps(homeId, { ...owner, name: `Schedule “${s.name}”` }, steps).catch(() => undefined);
  }
}

export async function tickAll(): Promise<number> {
  const homes = [...new Set(Object.values((await readIndex()).users))];
  for (const id of homes) await runDueSchedules(id).catch((e) => console.error("jarvis-remote tick", e));
  return homes.length;
}

// --- what one person sees ------------------------------------------------------

export async function view(homeId: string, uid: string, opts: { watching?: boolean } = {}) {
  await runDueSchedules(homeId).catch(() => undefined);
  let home = await readHome(homeId);
  const me = home?.members.find((m) => m.uid === uid);
  if (!home || !me) throw new RemoteError("You were removed from this home.", 403);
  if (opts.watching !== false && (!home.watchedAt || Date.now() - Date.parse(home.watchedAt) > 20_000)) {
    home = (await updateHome(homeId, (h) => {
      h.watchedAt = nowIso();
      tidyJobs(h);
    })).home;
  }
  const manage = canManage(me);
  const devices = manage ? home.devices : visibleDevices(home, me);
  const ids = new Set(devices.map((d) => d.id));
  const secrets = manage ? await readSecrets(homeId) : {};
  const now = new Date();
  return {
    me,
    manage,
    home: {
      id: home.id, name: home.name, tz: home.tz, location: home.location, rate: home.rate, rooms: home.rooms,
      devices,
      scenes: home.scenes.filter((s) => s.steps.some((x) => ids.has(x.deviceId))),
      presets: presetScenes(visibleDevices(home, me)).filter((p) => !home.scenes.some((s) => s.name === p.name)),
      schedules: manage ? home.schedules : [],
      members: manage ? home.members : [me],
      invites: manage ? home.invites : [],
      photoChoices: manage ? home.photoChoices : {},
      log: manage ? home.log : [],
      jobs: home.jobs.filter((j) => !j.deviceId || ids.has(j.deviceId)).map(({ id, type, deviceId, status, error, createdAt }) => ({ id, type, deviceId, status, error, createdAt })),
      lastScan: home.lastScan,
      helper: { online: helperOnline(home), host: home.helper?.host ?? "", ever: Boolean(home.helper) },
    },
    connected: { govee: Boolean(secrets.govee), lifx: Boolean(secrets.lifx), switchbot: Boolean(secrets.switchbot) },
    energy: {
      day: kwhByDevice(home.samples.filter((s) => ids.has(s.deviceId)), now, 1),
      month: kwhByDevice(home.samples.filter((s) => ids.has(s.deviceId)), now, 30),
    },
    demo: home.devices.length > 0 && home.devices.every((d) => d.via === "demo"),
  };
}

export type View = Awaited<ReturnType<typeof view>>;

// --- every other button ----------------------------------------------------------

type Body = Record<string, unknown>;

function admin(me: Member) {
  if (!canManage(me)) throw new RemoteError("Only the home's owner or an admin can change that.", 403);
}

async function syncCloud(homeId: string, via: CloudVia): Promise<number> {
  const secrets = await readSecrets(homeId);
  const found = await cloudList(via, secrets);
  if (via === "switchbot" && secrets.switchbot) {
    for (const d of found.filter((x) => x.caps.includes("energy"))) {
      const watts = await sbWatts(secrets.switchbot, d.ref).catch(() => null);
      if (watts !== null) d.state = { ...d.state, watts, on: watts > 0 ? true : d.state.on };
    }
  }
  const now = nowIso();
  await updateHome(homeId, (h) => {
    h.devices = mergeDevices(h.devices, found, via, now);
    for (const d of found) if (d.state.watts !== undefined) h.samples = addSample(h.samples, { at: now, deviceId: d.id, watts: d.state.watts });
    h.lastScan = { at: now, found: found.length };
  });
  return found.length;
}

export async function act(p: Person, homeId: string, me: Member, body: Body): Promise<Record<string, unknown>> {
  const action = String(body.action ?? "");
  const id = String(body.id ?? "");
  const mustDevice = (h: Home) => {
    const d = h.devices.find((x) => x.id === id);
    if (!d) throw new RemoteError("That device is gone. Scan again.", 404);
    return d;
  };

  switch (action) {
    case "command":
      return runSteps(homeId, me, [{ deviceId: id, cmd: body.cmd as Command }]) as unknown as Record<string, unknown>;
    case "say":
      return say(homeId, me, String(body.text ?? ""));
    case "scene.run": {
      const home = (await readHome(homeId))!;
      const scene = sceneById(home, me, id);
      if (!scene) throw new RemoteError("That scene is gone.", 404);
      const steps = scene.steps.filter((s) => home.devices.some((d) => d.id === s.deviceId && canControl(me, d)));
      return runSteps(homeId, me, steps) as unknown as Record<string, unknown>;
    }
    case "scan": {
      admin(me);
      const secrets = await readSecrets(homeId);
      const notes: string[] = [];
      let found = 0;
      for (const via of CLOUD.filter((v) => secrets[v])) {
        try {
          found += await syncCloud(homeId, via);
        } catch (e) {
          notes.push(e instanceof Error ? e.message : `${via} failed.`);
        }
      }
      const { out: laptop } = await updateHome(homeId, (h) => {
        tidyJobs(h);
        if (!helperOnline(h)) return false;
        queue(h, me.uid, { type: "scan" });
        return true;
      });
      return { found, laptop, notes };
    }
    case "connect.save": {
      admin(me);
      const brand = body.brand as CloudVia;
      const token = text(body.token, 400);
      const secret = text(body.secret, 400);
      if (!CLOUD.includes(brand) || !token || (brand === "switchbot" && !secret)) throw new RemoteError("Paste the whole key first.");
      const before = await readSecrets(homeId);
      const next = { ...before, [brand]: brand === "govee" ? { key: token } : brand === "lifx" ? { token } : { token, secret } };
      await writeSecrets(homeId, next);
      try {
        return { found: await syncCloud(homeId, brand) };
      } catch (e) {
        await writeSecrets(homeId, before);
        throw e;
      }
    }
    case "connect.remove": {
      admin(me);
      const brand = body.brand as CloudVia;
      const s = await readSecrets(homeId);
      delete s[brand];
      await writeSecrets(homeId, s);
      await updateHome(homeId, (h) => void (h.devices = h.devices.filter((d) => d.via !== brand)));
      return {};
    }
    case "device.update": {
      admin(me);
      await updateHome(homeId, (h) => {
        const d = mustDevice(h);
        if (body.name !== undefined) d.name = text(body.name, 40) || d.name;
        if (body.room !== undefined) {
          d.room = text(body.room, 30);
          if (d.room && !h.rooms.includes(d.room)) h.rooms.push(d.room);
        }
        if (body.hidden !== undefined) d.hidden = Boolean(body.hidden);
        if (Array.isArray(body.buttons) && d.caps.includes("buttons")) d.buttons = body.buttons.map((b) => text(b, 30)).filter(Boolean).slice(0, 24);
      });
      return {};
    }
    case "device.remove":
      admin(me);
      await updateHome(homeId, (h) => void (h.devices = h.devices.filter((d) => d.id !== id)));
      return {};
    case "room.add":
      admin(me);
      await updateHome(homeId, (h) => {
        const room = text(body.name, 30);
        if (!room) throw new RemoteError("Name the room first.");
        if (!h.rooms.some((r) => r.toLowerCase() === room.toLowerCase())) h.rooms.push(room);
      });
      return {};
    case "room.remove":
      admin(me);
      await updateHome(homeId, (h) => {
        const room = String(body.name ?? "");
        h.rooms = h.rooms.filter((r) => r !== room);
        for (const d of h.devices) if (d.room === room) d.room = "";
      });
      return {};
    case "photo.set": {
      admin(me);
      const url = cleanPhoto(body.url);
      await writePhoto(homeId, id, url);
      await updateHome(homeId, (h) => void (mustDevice(h).photo = { source: "you", at: nowIso(), confirmed: true }));
      return {};
    }
    case "photo.find":
      admin(me);
      await updateHome(homeId, (h) => {
        needHelper(h);
        mustDevice(h);
        queue(h, me.uid, { type: "photos", deviceId: id });
      });
      return {};
    case "photo.pick": {
      admin(me);
      const home = (await readHome(homeId))!;
      const choice = home.photoChoices[id]?.[Number(body.index)];
      if (!choice) throw new RemoteError("That picture is gone. Search again.", 404);
      await writePhoto(homeId, id, choice.url);
      await updateHome(homeId, (h) => {
        mustDevice(h).photo = { source: "web", at: nowIso(), confirmed: true };
        delete h.photoChoices[id];
      });
      return {};
    }
    case "scene.save": {
      admin(me);
      const name = text(body.name, 30);
      const steps = (Array.isArray(body.steps) ? (body.steps as Step[]) : []).slice(0, 40);
      if (!name) throw new RemoteError("Name the scene first.");
      if (!steps.length) throw new RemoteError("Choose at least one device for the scene.");
      await updateHome(homeId, (h) => {
        const clean = steps.map((s) => {
          const d = h.devices.find((x) => x.id === s.deviceId);
          if (!d) throw new RemoteError("A device in this scene is gone.", 404);
          return { deviceId: d.id, cmd: cleanCommand(d, s.cmd) };
        });
        const sceneId = id && h.scenes.some((s) => s.id === id) ? id : newId(6);
        h.scenes = [...h.scenes.filter((s) => s.id !== sceneId && s.name.toLowerCase() !== name.toLowerCase()), { id: sceneId, name, icon: "Sparkles", steps: clean }];
      });
      return {};
    }
    case "scene.delete":
      admin(me);
      await updateHome(homeId, (h) => {
        h.scenes = h.scenes.filter((s) => s.id !== id);
        h.schedules = h.schedules.filter((s) => s.sceneId !== id);
      });
      return {};
    case "schedule.save": {
      admin(me);
      const s = (body.schedule ?? {}) as Partial<Schedule>;
      const at = String(s.at ?? "");
      if (!/^(sunrise|sunset|([01]\d|2[0-3]):[0-5]\d)$/.test(at)) throw new RemoteError("Pick a time.");
      const days = [...new Set((s.days ?? []).map(Number).filter((n) => n >= 0 && n <= 6))];
      if (!days.length) throw new RemoteError("Pick at least one day.");
      await updateHome(homeId, (h) => {
        if ((at === "sunset" || at === "sunrise") && !h.location) throw new RemoteError("Set your home's location first, so sunset can be worked out.");
        let step: Step | undefined;
        if (!s.sceneId) {
          const d = h.devices.find((x) => x.id === s.step?.deviceId);
          if (!d || !s.step) throw new RemoteError("Choose what it should switch.");
          step = { deviceId: d.id, cmd: cleanCommand(d, s.step.cmd) };
        }
        const sid = s.id && h.schedules.some((x) => x.id === s.id) ? s.id : newId(6);
        const next: Schedule = { id: sid, name: text(s.name, 40) || "Schedule", enabled: s.enabled !== false, at, offset: Math.max(-180, Math.min(180, Number(s.offset) || 0)), days, sceneId: s.sceneId ? String(s.sceneId) : undefined, step };
        h.schedules = [...h.schedules.filter((x) => x.id !== sid), next];
      });
      return {};
    }
    case "schedule.delete":
      admin(me);
      await updateHome(homeId, (h) => void (h.schedules = h.schedules.filter((s) => s.id !== id)));
      return {};
    case "settings":
      admin(me);
      await updateHome(homeId, (h) => {
        if (body.name !== undefined) h.name = text(body.name, 40) || h.name;
        if (body.tz !== undefined) h.tz = text(body.tz, 60) || h.tz;
        if (body.rate !== undefined) h.rate = Math.max(0, Math.min(5, Number(body.rate) || 0));
        const loc = body.location as { lat?: unknown; lng?: unknown } | undefined;
        if (loc) {
          const lat = Number(loc.lat), lng = Number(loc.lng);
          if (!(Math.abs(lat) <= 90 && Math.abs(lng) <= 180)) throw new RemoteError("That location didn't come through.");
          h.location = { lat: Math.round(lat * 100) / 100, lng: Math.round(lng * 100) / 100 };
        }
      });
      return {};
    case "invite.create": {
      admin(me);
      const role: "admin" | "member" = body.role === "admin" && me.role === "owner" ? "admin" : "member";
      const allow = (Array.isArray(body.allow) ? body.allow : []).map((a) => text(a, 80)).filter(Boolean);
      const code = newId(12);
      await updateHome(homeId, (h) => void (h.invites = [...h.invites, { code, createdAt: nowIso(), role, all: Boolean(body.all), allow }].slice(-10)));
      await updateIndex((i) => void (i.invites[code] = homeId));
      return { code };
    }
    case "invite.revoke": {
      admin(me);
      const code = String(body.code ?? "");
      await updateHome(homeId, (h) => void (h.invites = h.invites.filter((x) => x.code !== code)));
      await updateIndex((i) => void delete i.invites[code]);
      return {};
    }
    case "member.update":
    case "member.remove": {
      admin(me);
      const uid = String(body.uid ?? "");
      await updateHome(homeId, (h) => {
        const m = h.members.find((x) => x.uid === uid);
        if (!m) throw new RemoteError("That person isn't in this home.", 404);
        if (m.role === "owner") throw new RemoteError("The owner can't be changed or removed.", 403);
        if (m.role === "admin" && me.role !== "owner") throw new RemoteError("Only the owner can change an admin.", 403);
        if (action === "member.remove") h.members = h.members.filter((x) => x.uid !== uid);
        else {
          if (body.all !== undefined) m.all = Boolean(body.all);
          if (Array.isArray(body.allow)) m.allow = body.allow.map((a) => text(a, 80)).filter(Boolean);
          if (body.role !== undefined && me.role === "owner") m.role = body.role === "admin" ? "admin" : "member";
        }
      });
      if (action === "member.remove") {
        await updateIndex((i) => {
          delete i.users[uid];
          for (const [k, v] of Object.entries(i.tileKeys)) if (v.uid === uid) delete i.tileKeys[k];
        });
      }
      return {};
    }
    case "helper.key": {
      admin(me);
      return {
        key: await updateIndex((i) => {
          const has = Object.entries(i.helperKeys).find(([, h]) => h === homeId)?.[0];
          if (has && !body.rotate) return has;
          if (has) delete i.helperKeys[has];
          const key = newId(24);
          i.helperKeys[key] = homeId;
          return key;
        }),
      };
    }
    case "tile.key":
      return {
        key: await updateIndex((i) => {
          const has = Object.entries(i.tileKeys).find(([, v]) => v.uid === p.uid && v.home === homeId)?.[0];
          if (has && !body.rotate) return has;
          if (has) delete i.tileKeys[has];
          const key = newId(24);
          i.tileKeys[key] = { home: homeId, uid: p.uid };
          return key;
        }),
      };
    default:
      throw new RemoteError("That button isn't wired to anything.");
  }
}

/** Join a home with an invite link. */
export async function join(p: Person, code: string): Promise<void> {
  const index = await readIndex();
  const homeId = index.invites[code];
  if (!homeId) throw new RemoteError("That invite has been used or cancelled. Ask for a new one.", 404);
  if (index.users[p.uid] && index.users[p.uid] !== homeId) {
    const current = await readHome(index.users[p.uid]);
    if (current && current.ownerUid === p.uid && current.devices.some((d) => d.via !== "demo")) {
      throw new RemoteError("You already run a home with real devices. One account belongs to one home.", 409);
    }
  }
  await updateHome(homeId, (h) => {
    const invite = h.invites.find((i) => i.code === code);
    if (!invite) throw new RemoteError("That invite has been used or cancelled. Ask for a new one.", 404);
    h.invites = h.invites.filter((i) => i.code !== code);
    if (!h.members.some((m) => m.uid === p.uid)) {
      h.members.push({ uid: p.uid, email: p.email, name: p.name, role: invite.role, all: invite.all, allow: invite.allow, joinedAt: nowIso() });
      log(h, p.name, "joined the home");
    }
  });
  await updateIndex((i) => {
    delete i.invites[code];
    i.users[p.uid] = homeId;
  });
}

// --- the laptop helper -------------------------------------------------------------

export interface HelperReport {
  host?: string;
  results?: { jobId: string; ok: boolean; error?: string; state?: Device["state"] }[];
  /** Everything a scan found. Present only after a scan. */
  found?: (Device & { picture?: string })[];
  /** Things the person has to do, e.g. press a bridge's button. */
  notes?: string[];
  photos?: { deviceId: string; choices: { url: string; title: string }[] };
  /** Fresh readings from devices that report them. */
  states?: { id: string; state: Device["state"]; online: boolean }[];
}

const STATE_KEYS = ["on", "brightness", "color", "kelvin", "volume", "muted", "temp", "roomTemp", "mode", "speed", "open", "watts"] as const;
function cleanState(s: unknown): Device["state"] {
  const out: Record<string, unknown> = {};
  const from = (s ?? {}) as Record<string, unknown>;
  for (const k of STATE_KEYS) if (["number", "boolean", "string"].includes(typeof from[k])) out[k] = typeof from[k] === "string" ? String(from[k]).slice(0, 30) : from[k];
  return out as Device["state"];
}

export async function helperPoll(homeId: string, report: HelperReport) {
  const now = nowIso();
  const pictures: [string, string][] = [];
  const found = report.found?.slice(0, 80).map((raw) => {
    const d: Device = {
      id: `helper-${text(raw.id, 60).replace(/[^a-zA-Z0-9-]/g, "")}`,
      name: text(raw.name, 40) || "Device", kind: raw.kind, brand: text(raw.brand, 30), model: text(raw.model, 60), room: "",
      via: "helper", driver: raw.driver, ref: text(raw.ref, 120), caps: (raw.caps ?? []).slice(0, 20), state: cleanState(raw.state),
      inputs: raw.inputs?.slice(0, 30).map((s) => text(s, 40)), online: true, lastSeen: now,
    };
    if (raw.picture) {
      try {
        pictures.push([d.id, cleanPhoto(raw.picture)]);
      } catch {}
    }
    return d;
  });
  const choices = report.photos?.choices.slice(0, 4).flatMap((c) => {
    try {
      return [{ url: cleanPhoto(c.url), title: text(c.title, 80) }];
    } catch {
      return [];
    }
  });

  for (const [dev, url] of pictures) {
    // Never replace a photo the person took or chose.
    const current = (await readHome(homeId))?.devices.find((d) => d.id === dev)?.photo;
    if (!current || current.source === "device") await writePhoto(homeId, dev, url);
  }

  const { home, out: jobs } = await updateHome(homeId, (h) => {
    h.helper = { seenAt: now, host: text(report.host, 40) };
    tidyJobs(h);
    for (const r of report.results ?? []) {
      const j = h.jobs.find((x) => x.id === r.jobId);
      if (!j) continue;
      j.status = r.ok ? "done" : "failed";
      j.error = r.ok ? undefined : text(r.error, 160);
      j.doneAt = now;
      const d = h.devices.find((x) => x.id === j.deviceId);
      if (d && r.state) d.state = { ...d.state, ...cleanState(r.state) };
      if (!r.ok && d) log(h, "Laptop", `${d.name}: ${j.error}`);
    }
    if (found) {
      h.devices = mergeDevices(h.devices, found, "helper", now);
      for (const [dev] of pictures) {
        const d = h.devices.find((x) => x.id === dev);
        if (d && !d.photo) d.photo = { source: "device", at: now, confirmed: true };
      }
      h.lastScan = { at: now, found: found.length, notes: (report.notes ?? []).slice(0, 4).map((n) => text(n, 200)) };
    }
    if (report.photos && choices) h.photoChoices[report.photos.deviceId] = choices;
    for (const s of report.states ?? []) {
      const d = h.devices.find((x) => x.id === s.id);
      if (!d) continue;
      d.state = { ...d.state, ...cleanState(s.state) };
      d.online = Boolean(s.online);
      if (s.online) d.lastSeen = now;
      if (typeof d.state.watts === "number") h.samples = addSample(h.samples, { at: now, deviceId: d.id, watts: d.state.watts });
    }
    return h.jobs.filter((j) => j.status === "waiting").map((j) => {
      j.status = "taken";
      const d = h.devices.find((x) => x.id === j.deviceId);
      return { id: j.id, type: j.type, cmd: j.cmd, device: d && { id: d.id.replace(/^helper-/, ""), driver: d.driver, ref: d.ref, brand: d.brand, model: d.model, name: d.name, state: d.state } };
    });
  });
  await runDueSchedules(homeId).catch(() => undefined);
  const watched = home.watchedAt && Date.now() - Date.parse(home.watchedAt) < WATCH_MS;
  return {
    jobs,
    next: watched ? 1200 : 15_000,
    watch: home.devices.filter((d) => d.via === "helper").map((d) => ({ id: d.id, driver: d.driver, ref: d.ref })),
  };
}

export async function helperHome(key: string): Promise<string | null> {
  if (!/^[a-f0-9]{48}$/.test(key)) return null;
  return (await readIndex()).helperKeys[key] ?? null;
}

export async function tileOwner(key: string): Promise<{ home: Home; me: Member } | null> {
  if (!/^[a-f0-9]{48}$/.test(key)) return null;
  const hit = (await readIndex()).tileKeys[key];
  const home = hit ? await readHome(hit.home) : null;
  const me = home?.members.find((m) => m.uid === hit!.uid);
  return home && me ? { home, me } : null;
}

export async function photoFor(homeId: string, me: Member, deviceId: string): Promise<string | null> {
  const home = await readHome(homeId);
  const d = home?.devices.find((x) => x.id === deviceId);
  if (!d || !(canManage(me) || canControl(me, d))) return null;
  return readPhoto(homeId, deviceId);
}
