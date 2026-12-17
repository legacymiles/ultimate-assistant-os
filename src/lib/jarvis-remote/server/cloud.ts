import "server-only";

// ---------------------------------------------------------------------------
// The brands with an internet API, called straight from the hub so they work
// with the laptop off: Govee, LIFX and SwitchBot (which also covers infrared
// remotes). Each has `list` (what you own) and `send` (one command).
// ---------------------------------------------------------------------------

import { createHmac, randomUUID } from "node:crypto";
import { RemoteError } from "../engine";
import type { Cap, Command, Device, DeviceState, Kind } from "../types";
import type { Secrets } from "./store";

export type CloudVia = "govee" | "lifx" | "switchbot";
export const CLOUD: CloudVia[] = ["govee", "lifx", "switchbot"];

async function call(brand: string, url: string, init: RequestInit): Promise<unknown> {
  let res: Response;
  try {
    res = await fetch(url, { ...init, signal: AbortSignal.timeout(10_000), cache: "no-store" });
  } catch {
    throw new RemoteError(`${brand} didn't answer. Try again in a moment.`, 502);
  }
  if (res.status === 401 || res.status === 403) throw new RemoteError(`${brand} refused the key. Paste it again under Connect.`, 401);
  if (res.status === 429) throw new RemoteError(`${brand} says too many presses. Wait a minute.`, 429);
  if (!res.ok) throw new RemoteError(`${brand} had a problem (${res.status}).`, 502);
  return res.json().catch(() => ({}));
}

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const slug = (s: string) => s.replace(/[^a-zA-Z0-9]/g, "").slice(-24);

function device(via: CloudVia, ref: string, name: string, kind: Kind, brand: string, model: string, caps: Cap[], state: DeviceState = {}, extra: Partial<Device> = {}): Device {
  return { id: `${via}-${slug(ref)}`, name, kind, brand, model, room: "", via, ref, caps, state, online: true, lastSeen: "", ...extra };
}

// --- Govee -------------------------------------------------------------------

const GOVEE = "https://openapi.api.govee.com/router/api/v1";

async function goveeList(key: string): Promise<Device[]> {
  const body = (await call("Govee", `${GOVEE}/user/devices`, { headers: { "Govee-API-Key": key } })) as {
    data?: { sku: string; device: string; deviceName?: string; type?: string; capabilities?: { instance: string }[] }[];
  };
  return (body.data ?? []).map((d) => {
    const has = new Set((d.capabilities ?? []).map((c) => c.instance));
    const caps: Cap[] = [];
    if (has.has("powerSwitch")) caps.push("power");
    if (has.has("brightness")) caps.push("brightness");
    if (has.has("colorRgb")) caps.push("color");
    if (has.has("colorTemperatureK")) caps.push("kelvin");
    if (caps.includes("power")) caps.push("blink");
    const kind: Kind = /socket|plug/i.test(d.type ?? "") ? "plug" : /heater|fan/i.test(d.type ?? "") ? "fan" : "light";
    return device("govee", `${d.sku}|${d.device}`, d.deviceName || d.sku, kind, "Govee", d.sku, caps);
  });
}

async function goveeSend(key: string, d: Device, cmd: Command): Promise<void> {
  const [sku, mac] = d.ref.split("|");
  const send = (type: string, instance: string, value: unknown) =>
    call("Govee", `${GOVEE}/device/control`, {
      method: "POST",
      headers: { "Govee-API-Key": key, "Content-Type": "application/json" },
      body: JSON.stringify({ requestId: randomUUID(), payload: { sku, device: mac, capability: { type: `devices.capabilities.${type}`, instance, value } } }),
    });
  const power = (on: boolean) => send("on_off", "powerSwitch", on ? 1 : 0);
  switch (cmd.action) {
    case "power": await power(Boolean(cmd.value)); break;
    case "toggle": await power(!d.state.on); break;
    case "brightness": await send("range", "brightness", cmd.value); break;
    case "color": { const [r, g, b] = rgb(String(cmd.value)); await send("color_setting", "colorRgb", (r << 16) + (g << 8) + b); break; }
    case "kelvin": await send("color_setting", "colorTemperatureK", cmd.value); break;
    case "blink": await power(!d.state.on); await new Promise((r) => setTimeout(r, 1200)); await power(Boolean(d.state.on)); break;
  }
}

// --- LIFX ----------------------------------------------------------------------

const LIFX = "https://api.lifx.com/v1";

async function lifxList(token: string): Promise<Device[]> {
  const list = (await call("LIFX", `${LIFX}/lights/all`, { headers: { Authorization: `Bearer ${token}` } })) as {
    id: string; label: string; power: string; brightness: number; connected: boolean;
    product?: { name?: string; capabilities?: { has_color?: boolean; has_variable_color_temp?: boolean } };
    color?: { kelvin?: number };
  }[];
  return (Array.isArray(list) ? list : []).map((l) => {
    const caps: Cap[] = ["power", "brightness", "blink"];
    if (l.product?.capabilities?.has_color) caps.push("color");
    if (l.product?.capabilities?.has_variable_color_temp) caps.push("kelvin");
    return device("lifx", l.id, l.label, "light", "LIFX", l.product?.name ?? "Light", caps,
      { on: l.power === "on", brightness: Math.round(l.brightness * 100), kelvin: l.color?.kelvin }, { online: l.connected });
  });
}

async function lifxSend(token: string, d: Device, cmd: Command): Promise<void> {
  const headers = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
  const at = `${LIFX}/lights/id:${encodeURIComponent(d.ref)}`;
  if (cmd.action === "blink") {
    await call("LIFX", `${at}/effects/breathe`, { method: "POST", headers, body: JSON.stringify({ color: "white", period: 0.7, cycles: 3, power_on: true }) });
    return;
  }
  if (cmd.action === "toggle") {
    await call("LIFX", `${at}/toggle`, { method: "POST", headers });
    return;
  }
  const state =
    cmd.action === "power" ? { power: cmd.value ? "on" : "off" }
    : cmd.action === "brightness" ? { power: "on", brightness: Number(cmd.value) / 100 }
    : cmd.action === "color" ? { power: "on", color: String(cmd.value) }
    : { power: "on", color: `kelvin:${cmd.value}` };
  await call("LIFX", `${at}/state`, { method: "PUT", headers, body: JSON.stringify(state) });
}

// --- SwitchBot ---------------------------------------------------------------

const SB = "https://api.switch-bot.com/v1.1";

function sbHeaders(k: { token: string; secret: string }): Record<string, string> {
  const t = Date.now().toString();
  const nonce = randomUUID();
  const sign = createHmac("sha256", k.secret).update(k.token + t + nonce).digest("base64");
  return { Authorization: k.token, sign, t, nonce, "Content-Type": "application/json" };
}

async function sbCall(k: { token: string; secret: string }, path: string, init: RequestInit = {}): Promise<Record<string, unknown>> {
  const body = (await call("SwitchBot", `${SB}${path}`, { ...init, headers: sbHeaders(k) })) as { statusCode?: number; message?: string; body?: Record<string, unknown> };
  if (body.statusCode !== 100) {
    throw new RemoteError(body.statusCode === 161 || body.statusCode === 171 ? "SwitchBot can't reach that device. Is its hub plugged in?" : `SwitchBot said: ${body.message ?? "no"}`, 502);
  }
  return body.body ?? {};
}

const AC_MODES: Record<string, number> = { auto: 1, cool: 2, dry: 3, fan: 4, heat: 5 };

function sbDevice(d: { deviceId: string; deviceName: string; deviceType?: string; remoteType?: string }, infrared: boolean): Device | null {
  const type = (infrared ? d.remoteType : d.deviceType) ?? "";
  const clean = type.replace(/^DIY /, "");
  if (infrared) {
    const one = { oneWay: true };
    const mk = (kind: Kind, caps: Cap[], extra: Partial<Device> = {}) => device("switchbot", d.deviceId, d.deviceName, kind, "SwitchBot infrared", clean, caps, {}, { ...one, ...extra });
    if (/TV|Projector|Set Top Box|Streamer|DVD/i.test(clean)) return mk("tv", ["power", "volume", "mute", "channel"]);
    if (/Speaker/i.test(clean)) return mk("speaker", ["power", "volume", "mute"]);
    if (/Air Conditioner/i.test(clean)) return mk("ac", ["power", "temp", "mode"], { modes: Object.keys(AC_MODES) });
    if (/Fan|Purifier/i.test(clean)) return mk("fan", ["power", "speed"], { maxSpeed: 3 });
    if (/Light/i.test(clean)) return mk("light", ["power"]);
    return mk("other", ["power", "buttons"], { buttons: [] });
  }
  const mk = (kind: Kind, caps: Cap[]) => device("switchbot", d.deviceId, d.deviceName, kind, "SwitchBot", type, caps);
  if (/Hub|Meter|Sensor|Remote|Keypad|Camera|Lock/i.test(type)) return null; // nothing to switch from here
  if (/Plug/i.test(type)) return mk("plug", ["power", "energy"]);
  if (/Curtain|Blind|Roller/i.test(type)) return mk("curtain", ["open"]);
  if (/Bulb|Strip|Light/i.test(type)) return mk("light", ["power", "brightness", "color", "kelvin", "blink"]);
  if (/Fan/i.test(type)) return mk("fan", ["power"]);
  return mk("switch", ["power"]);
}

async function sbList(k: { token: string; secret: string }): Promise<Device[]> {
  const body = (await sbCall(k, "/devices")) as {
    deviceList?: { deviceId: string; deviceName: string; deviceType?: string }[];
    infraredRemoteList?: { deviceId: string; deviceName: string; remoteType?: string }[];
  };
  const found = [...(body.deviceList ?? []).map((d) => sbDevice(d, false)), ...(body.infraredRemoteList ?? []).map((d) => sbDevice(d, true))];
  return found.filter((d): d is Device => d !== null);
}

/** Plug power readings, for the energy page. */
export async function sbWatts(k: { token: string; secret: string }, ref: string): Promise<number | null> {
  const s = (await sbCall(k, `/devices/${encodeURIComponent(ref)}/status`)) as { weight?: number };
  return typeof s.weight === "number" ? s.weight : null;
}

async function sbSend(k: { token: string; secret: string }, d: Device, cmd: Command): Promise<void> {
  const send = (command: string, parameter: string = "default", commandType = "command") =>
    sbCall(k, `/devices/${encodeURIComponent(d.ref)}/commands`, { method: "POST", body: JSON.stringify({ command, parameter, commandType }) });
  if (d.kind === "ac" && (cmd.action === "temp" || cmd.action === "mode")) {
    // An infrared AC takes the whole setting at once, in Celsius.
    const f = cmd.action === "temp" ? Number(cmd.value) : (d.state.temp ?? 72);
    const mode = cmd.action === "mode" ? String(cmd.value) : (d.state.mode ?? "cool");
    await send("setAll", `${Math.round(((f - 32) * 5) / 9)},${AC_MODES[mode] ?? 2},1,on`);
    return;
  }
  switch (cmd.action) {
    case "power": await send(cmd.value ? "turnOn" : "turnOff"); break;
    case "toggle": await send(d.state.on ? "turnOff" : "turnOn"); break;
    case "brightness": await send("setBrightness", String(cmd.value)); break;
    case "color": await send("setColor", rgb(String(cmd.value)).join(":")); break;
    case "kelvin": await send("setColorTemperature", String(cmd.value)); break;
    case "volumeUp": await send("volumeAdd"); break;
    case "volumeDown": await send("volumeSub"); break;
    case "mute": await send("setMute"); break;
    case "channelUp": await send("channelAdd"); break;
    case "channelDown": await send("channelSub"); break;
    case "speed": await send(["lowSpeed", "middleSpeed", "highSpeed"][Number(cmd.value) - 1] ?? "lowSpeed"); break;
    case "open": await send("setPosition", `0,ff,${100 - Number(cmd.value)}`); break;
    case "button": await send(String(cmd.value), "default", "customize"); break;
    case "blink": await send(d.state.on ? "turnOff" : "turnOn"); await new Promise((r) => setTimeout(r, 1200)); await send(d.state.on ? "turnOn" : "turnOff"); break;
  }
}

// --- one door ----------------------------------------------------------------

export async function cloudList(via: CloudVia, s: Secrets): Promise<Device[]> {
  if (via === "govee" && s.govee) return goveeList(s.govee.key);
  if (via === "lifx" && s.lifx) return lifxList(s.lifx.token);
  if (via === "switchbot" && s.switchbot) return sbList(s.switchbot);
  throw new RemoteError("That brand isn't connected yet.");
}

export async function cloudSend(d: Device, cmd: Command, s: Secrets): Promise<void> {
  if (d.via === "govee" && s.govee) return goveeSend(s.govee.key, d, cmd);
  if (d.via === "lifx" && s.lifx) return lifxSend(s.lifx.token, d, cmd);
  if (d.via === "switchbot" && s.switchbot) return sbSend(s.switchbot, d, cmd);
  throw new RemoteError(`Connect ${d.brand} again: its key is missing.`);
}
