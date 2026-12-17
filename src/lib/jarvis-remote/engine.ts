// Pure rules: what a device accepts, what a command does, who may send it.

import type { Cap, Command, Device, DeviceState, Home, Kind, Member, Scene, Step } from "./types";

export class RemoteError extends Error {
  constructor(message: string, public status = 400) {
    super(message);
  }
}

export const KIND_LABEL: Record<Kind, string> = {
  light: "Light", tv: "TV", speaker: "Speaker", fan: "Fan", thermostat: "Thermostat",
  ac: "Air conditioner", plug: "Plug", switch: "Switch", curtain: "Curtain", other: "Device",
};

export const NAV_KEYS = ["up", "down", "left", "right", "ok", "back", "home", "menu"] as const;

export const NEEDS: Record<Command["action"], Cap> = {
  power: "power", toggle: "power", brightness: "brightness", color: "color", kelvin: "kelvin",
  volume: "volume", volumeUp: "volume", volumeDown: "volume", mute: "mute",
  channelUp: "channel", channelDown: "channel", key: "nav", play: "transport", input: "input",
  temp: "temp", mode: "mode", speed: "speed", open: "open", button: "buttons", blink: "blink",
};

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Math.round(n)));

function num(v: unknown, what: string): number {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() ? Number(v) : NaN;
  if (!Number.isFinite(n)) throw new RemoteError(`${what} needs a number.`);
  return n;
}

export function supports(d: Device, action: Command["action"]): boolean {
  return d.caps.includes(NEEDS[action]);
}

/** Check a command against a device and tidy its value. Throws a plain sentence. */
export function cleanCommand(d: Device, cmd: Command): Command {
  if (!cmd || typeof cmd.action !== "string" || !Object.hasOwn(NEEDS, cmd.action)) throw new RemoteError("That isn't something a remote can do.");
  if (!supports(d, cmd.action)) throw new RemoteError(`${d.name} can't do that.`);
  const { action, value } = cmd;
  switch (action) {
    case "power": return { action, value: Boolean(value) };
    case "brightness": return { action, value: clamp(num(value, "Brightness"), 1, 100) };
    case "volume": return { action, value: clamp(num(value, "Volume"), 0, 100) };
    case "kelvin": return { action, value: clamp(num(value, "Warmth"), 2200, 6500) };
    case "temp": return { action, value: clamp(num(value, "Temperature"), 50, 90) };
    case "speed": return { action, value: clamp(num(value, "Fan speed"), 1, d.maxSpeed ?? 3) };
    case "open": return { action, value: clamp(num(value, "Position"), 0, 100) };
    case "color": {
      const hex = String(value ?? "").toLowerCase();
      if (!/^#[0-9a-f]{6}$/.test(hex)) throw new RemoteError("Pick a colour.");
      return { action, value: hex };
    }
    case "key": {
      const k = String(value ?? "");
      if (!(NAV_KEYS as readonly string[]).includes(k)) throw new RemoteError("That button isn't on this remote.");
      return { action, value: k };
    }
    case "mode": case "input": {
      const m = String(value ?? "").slice(0, 60);
      const list = action === "mode" ? d.modes : d.inputs;
      if (list?.length && !list.includes(m)) throw new RemoteError(`${d.name} has no “${m}” ${action}.`);
      return { action, value: m };
    }
    case "button": {
      const b = String(value ?? "");
      if (!d.buttons?.includes(b)) throw new RemoteError("That button hasn't been learned yet.");
      return { action, value: b };
    }
    default: return { action };
  }
}

/** What we expect the device to look like after the command (shown at once). */
export function applyCommand(state: DeviceState, cmd: Command): DeviceState {
  const s = { ...state };
  const v = cmd.value;
  switch (cmd.action) {
    case "power": s.on = Boolean(v); break;
    case "toggle": s.on = !s.on; break;
    case "brightness": s.brightness = Number(v); s.on = true; break;
    case "color": s.color = String(v); s.on = true; break;
    case "kelvin": s.kelvin = Number(v); delete s.color; s.on = true; break;
    case "volume": s.volume = Number(v); s.muted = false; break;
    case "volumeUp": s.volume = Math.min(100, (s.volume ?? 20) + 2); s.muted = false; break;
    case "volumeDown": s.volume = Math.max(0, (s.volume ?? 20) - 2); break;
    case "mute": s.muted = !s.muted; break;
    case "temp": s.temp = Number(v); break;
    case "mode": s.mode = String(v); break;
    case "speed": s.speed = Number(v); s.on = true; break;
    case "open": s.open = Number(v); break;
    default: break;
  }
  return s;
}

/** One short line saying what happened, for the activity list and chat replies. */
export function describe(d: Device, cmd: Command): string {
  const v = cmd.value;
  switch (cmd.action) {
    case "power": return `${d.name} ${v ? "on" : "off"}`;
    case "toggle": return `${d.name} ${d.state.on ? "off" : "on"}`;
    case "brightness": return `${d.name} at ${v}%`;
    case "color": return `${d.name} colour changed`;
    case "kelvin": return `${d.name} ${Number(v) < 3500 ? "warm" : "cool"} white`;
    case "volume": return `${d.name} volume ${v}`;
    case "volumeUp": return `${d.name} louder`;
    case "volumeDown": return `${d.name} quieter`;
    case "mute": return `${d.name} mute`;
    case "temp": return `${d.name} set to ${v}°`;
    case "speed": return `${d.name} speed ${v}`;
    case "blink": return `${d.name} blinked`;
    default: return `${d.name}: ${cmd.action}${v !== undefined ? ` ${v}` : ""}`;
  }
}

export function canManage(m: Member): boolean {
  return m.role === "owner" || m.role === "admin";
}

export function canControl(m: Member, d: Device): boolean {
  if (canManage(m) || m.all) return true;
  return m.allow.includes(d.id) || (d.room !== "" && m.allow.includes(`room:${d.room}`));
}

export function visibleDevices(home: Pick<Home, "devices">, m: Member): Device[] {
  return home.devices.filter((d) => !d.hidden && canControl(m, d));
}

export function byRoom(devices: Device[], rooms: string[]): { room: string; devices: Device[] }[] {
  const order = [...new Set([...rooms, ...devices.map((d) => d.room).filter(Boolean), ""])];
  return order
    .map((room) => ({ room: room || "No room yet", devices: devices.filter((d) => (d.room || "") === room) }))
    .filter((g) => g.devices.length);
}

/** Ready-made scenes built from whatever this home actually has. */
export function presetScenes(devices: Device[]): Scene[] {
  const of = (...k: Kind[]) => devices.filter((d) => k.includes(d.kind) && !d.hidden);
  const step = (d: Device, action: Command["action"], value?: Command["value"]): Step[] =>
    supports(d, action) ? [{ deviceId: d.id, cmd: { action, value } }] : [];
  const scenes: Scene[] = [
    {
      id: "preset-movie", name: "Movie night", icon: "Clapperboard",
      steps: [
        ...of("light").flatMap((d) => [...step(d, "brightness", 20), ...step(d, "kelvin", 2400)]),
        ...of("tv").flatMap((d) => step(d, "power", true)),
      ],
    },
    { id: "preset-off", name: "All off", icon: "Power", steps: of("light", "tv", "speaker", "fan", "plug", "ac").flatMap((d) => step(d, "power", false)) },
    {
      id: "preset-morning", name: "Good morning", icon: "Sunrise",
      steps: of("light").flatMap((d) => [...step(d, "power", true), ...step(d, "brightness", 80), ...step(d, "kelvin", 4500)]),
    },
    {
      id: "preset-bed", name: "Bedtime", icon: "Moon",
      steps: [
        ...of("tv", "speaker", "light").flatMap((d) => step(d, "power", false)),
        ...of("thermostat").flatMap((d) => step(d, "temp", 68)),
      ],
    },
  ];
  return scenes.filter((s) => s.steps.length);
}

/** Fold a scan (or a connector's list) into what we know, keeping names, rooms and photos. */
export function mergeDevices(known: Device[], found: Device[], via: Device["via"], now: string): Device[] {
  const merged = known
    // The practice devices leave the moment a real one arrives.
    .filter((d) => !(found.length && d.via === "demo"))
    .map((d) => {
      if (d.via !== via) return d;
      const f = found.find((x) => x.id === d.id);
      if (!f) return { ...d, online: false };
      return { ...f, name: d.name, room: d.room, photo: d.photo, hidden: d.hidden, state: { ...d.state, ...f.state }, online: true, lastSeen: now };
    });
  const added = found.filter((f) => !merged.some((d) => d.id === f.id)).map((f) => ({ ...f, online: true, lastSeen: now }));
  return [...merged, ...added];
}
