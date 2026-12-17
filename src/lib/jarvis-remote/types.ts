// Jarvis Remote: the shapes. Pure — shared by the browser, the server and tests.

export type Kind = "light" | "tv" | "speaker" | "fan" | "thermostat" | "ac" | "plug" | "switch" | "curtain" | "other";

export type Cap =
  | "power" | "brightness" | "color" | "kelvin" | "volume" | "mute" | "channel"
  | "nav" | "transport" | "input" | "temp" | "mode" | "speed" | "open" | "buttons" | "energy" | "blink";

export type Via = "demo" | "helper" | "govee" | "lifx" | "switchbot";

export type Driver = "roku" | "wiz" | "kasa" | "sonos" | "yeelight" | "hue" | "samsung";

export interface DeviceState {
  on?: boolean;
  brightness?: number; // 1-100
  color?: string; // #rrggbb
  kelvin?: number; // 2200-6500
  volume?: number; // 0-100
  muted?: boolean;
  temp?: number; // target, °F
  roomTemp?: number; // measured, °F
  mode?: string;
  speed?: number; // 1..maxSpeed
  open?: number; // 0-100
  watts?: number;
}

export interface Device {
  id: string;
  name: string;
  kind: Kind;
  brand: string;
  model: string;
  room: string;
  via: Via;
  driver?: Driver;
  /** The connector's own address for it: LAN IP, Hue light id, Govee sku|mac, … */
  ref: string;
  caps: Cap[];
  state: DeviceState;
  /** Infrared remote buttons a blaster learned. */
  buttons?: string[];
  inputs?: string[];
  modes?: string[];
  maxSpeed?: number;
  /** True when we can only send, never read (infrared). */
  oneWay?: boolean;
  online: boolean;
  lastSeen: string;
  /** device = its own picture · you = your photo · web = a suggested product photo. */
  photo?: { source: "device" | "you" | "web"; at: string; confirmed: boolean };
  hidden?: boolean;
}

export type Action =
  | "power" | "toggle" | "brightness" | "color" | "kelvin" | "volume" | "volumeUp" | "volumeDown" | "mute"
  | "channelUp" | "channelDown" | "key" | "play" | "input" | "temp" | "mode" | "speed" | "open" | "button" | "blink";

export interface Command {
  action: Action;
  value?: string | number | boolean;
}

export interface Step {
  deviceId: string;
  cmd: Command;
}

export interface Scene {
  id: string;
  name: string;
  icon: string;
  steps: Step[];
}

export interface Schedule {
  id: string;
  name: string;
  enabled: boolean;
  /** "HH:MM" in the home's time zone, or "sunrise" / "sunset". */
  at: string;
  /** Minutes before (negative) or after a sun event. */
  offset: number;
  days: number[]; // 0 = Sunday
  sceneId?: string;
  step?: Step;
  lastRun?: string; // YYYY-MM-DD, home time
}

export type Role = "owner" | "admin" | "member";

export interface Member {
  uid: string;
  email: string;
  name: string;
  role: Role;
  all: boolean;
  /** Device ids, or "room:<name>". */
  allow: string[];
  joinedAt: string;
}

export interface Invite {
  code: string;
  createdAt: string;
  role: "admin" | "member";
  all: boolean;
  allow: string[];
}

export interface Job {
  id: string;
  type: "command" | "scan" | "photos";
  deviceId?: string;
  cmd?: Command;
  createdAt: string;
  by: string;
  status: "waiting" | "taken" | "done" | "failed";
  error?: string;
  doneAt?: string;
}

export interface PhotoChoice {
  url: string; // data: URL
  title: string;
}

export interface Sample {
  at: string;
  deviceId: string;
  watts: number;
}

export interface Home {
  v: 1;
  rev: number;
  id: string;
  ownerUid: string;
  name: string;
  tz: string;
  location?: { lat: number; lng: number };
  /** Price of one kWh. */
  rate: number;
  devices: Device[];
  rooms: string[];
  scenes: Scene[];
  schedules: Schedule[];
  members: Member[];
  invites: Invite[];
  jobs: Job[];
  samples: Sample[];
  photoChoices: Record<string, PhotoChoice[]>;
  helper?: { seenAt: string; host: string };
  /** When someone last had the remote open, so the laptop checks more often. */
  watchedAt?: string;
  lastScan?: { at: string; found: number; notes?: string[] };
  log: { at: string; by: string; text: string }[];
}
