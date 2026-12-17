// "turn off the living room lights" → commands. No model needed. Pure.

import { presetScenes, supports } from "./engine";
import type { Command, Device, Kind, Scene, Step } from "./types";

const COLORS: Record<string, string> = {
  red: "#ff3b30", orange: "#ff8a00", yellow: "#ffd60a", green: "#2fd158", cyan: "#32d7ff",
  blue: "#2f6bff", purple: "#a855f7", pink: "#ff4fa3",
};

const KIND_WORDS: [RegExp, Kind[]][] = [
  [/\b(lights?|lamps?|bulbs?)\b/, ["light"]],
  [/\b(tvs?|television|telly)\b/, ["tv"]],
  [/\b(speakers?|music|sonos)\b/, ["speaker"]],
  [/\bfans?\b/, ["fan"]],
  [/\b(thermostat|heat|heating|temperature)\b/, ["thermostat", "ac"]],
  [/\b(ac|air ?con(ditioner|ditioning)?)\b/, ["ac", "thermostat"]],
  [/\b(plugs?|outlets?)\b/, ["plug"]],
  [/\b(curtains?|blinds?|shades?)\b/, ["curtain"]],
];

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9%# ]+/g, " ").replace(/\s+/g, " ").trim();
const hasPhrase = (text: string, phrase: string) => phrase !== "" && ` ${text} `.includes(` ${phrase} `);

type Want = (d: Device) => Command | null;

function wanted(text: string): Want | null {
  const n = /\b(\d{1,3}) ?(%|percent|degrees?)?/.exec(text);
  const value = n ? Number(n[1]) : null;
  const color = Object.keys(COLORS).find((c) => new RegExp(`\\b${c}\\b`).test(text));
  const c = (action: Command["action"], v?: Command["value"]): Want => (d) => (supports(d, action) ? { action, value: v } : null);
  if (/\b(volume up|louder|turn (it |the .+ )?up)\b/.test(text)) return c("volumeUp");
  if (/\b(volume down|quieter|turn (it |the .+ )?down)\b/.test(text)) return c("volumeDown");
  if (/\b(un)?mute\b/.test(text)) return c("mute");
  if (/\b(pause|play|resume)\b/.test(text)) return c("play");
  if (/\b(blink|flash)\b/.test(text)) return c("blink");
  if (value !== null) {
    if (/\bvolume\b/.test(text)) return c("volume", value);
    if (/\b(degrees?|thermostat|temperature|heat|ac)\b/.test(text)) return c("temp", value);
    if (/\b(speed|fan)\b/.test(text) && value <= 6) return c("speed", value);
    if (/\b(curtain|blind|shade|open)s?\b/.test(text)) return c("open", value);
    return c("brightness", value);
  }
  if (color) return c("color", COLORS[color]);
  if (/\bwarm\b/.test(text)) return c("kelvin", 2400);
  if (/\b(cool white|cold white|daylight|white)\b/.test(text)) return c("kelvin", 5000);
  if (/\bdim\b/.test(text)) return c("brightness", 25);
  if (/\b(bright|brighter|full)\b/.test(text)) return c("brightness", 100);
  if (/\b(off|shut down|kill)\b/.test(text)) return c("power", false);
  if (/\b(on|start|wake)\b/.test(text)) return c("power", true);
  if (/\bopen\b/.test(text)) return c("open", 100);
  if (/\bclose\b/.test(text)) return c("open", 0);
  return null;
}

export type Parsed = { steps: Step[]; said: string } | { error: string };

export function parseCommand(input: string, devices: Device[], scenes: Scene[]): Parsed {
  const text = norm(input);
  if (!text) return { error: "Say what to do, like “turn off the living room lights”." };
  const all = [...scenes, ...presetScenes(devices).filter((p) => !scenes.some((s) => s.name === p.name))];
  const scene = all.find((s) => hasPhrase(text, norm(s.name)));
  if (scene) return { steps: scene.steps, said: scene.name };

  let targets = devices.filter((d) => hasPhrase(text, norm(d.name)));
  // Take the names out first, so a lamp called "Green lamp" isn't turned green.
  const rest = targets.reduce((t, d) => t.replace(norm(d.name), " "), text);
  const want = wanted(norm(rest));
  if (!want) return { error: `I didn't catch what to do in “${input}”. Try on, off, a percent, a colour or a temperature.` };

  if (!targets.length) {
    const room = [...new Set(devices.map((d) => d.room).filter(Boolean))].find((r) => hasPhrase(text, norm(r)));
    const kinds = KIND_WORDS.filter(([re]) => re.test(text)).flatMap(([, k]) => k);
    const everything = /\b(everything|all)\b/.test(text);
    if (!room && !kinds.length && !everything) return { error: "Which device? Say its name, its room, or “the lights”." };
    targets = devices.filter((d) => (!room || d.room === room) && (!kinds.length || kinds.includes(d.kind)));
  }
  const steps = targets.flatMap((d) => {
    const cmd = want(d);
    return cmd ? [{ deviceId: d.id, cmd }] : [];
  });
  if (!steps.length) return { error: targets.length ? `${targets[0].name} can't do that.` : "No device matches that." };
  const names = steps.map((s) => devices.find((d) => d.id === s.deviceId)!.name);
  return { steps, said: names.length > 3 ? `${names.length} devices` : names.join(", ") };
}
