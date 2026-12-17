// The practice home: shown until a real device is connected, always labelled so.

import type { Cap, Device, DeviceState, Kind } from "./types";

function demo(id: string, name: string, kind: Kind, model: string, room: string, caps: Cap[], state: DeviceState, extra: Partial<Device> = {}): Device {
  return { id: `demo-${id}`, name, kind, brand: "Practice", model, room, via: "demo", ref: id, caps, state, online: true, lastSeen: new Date(0).toISOString(), ...extra };
}

export const DEMO_ROOMS = ["Living room", "Bedroom", "Hallway"];

export function demoDevices(): Device[] {
  return [
    demo("lamp", "Floor lamp", "light", "Colour bulb", "Living room", ["power", "brightness", "color", "kelvin", "blink"], { on: true, brightness: 64, kelvin: 2700 }),
    demo("tv", "Living room TV", "tv", "Smart TV", "Living room", ["power", "volume", "mute", "nav", "transport", "channel", "input"], { on: false, volume: 18 }, { inputs: ["HDMI 1", "HDMI 2", "Apps"] }),
    demo("speaker", "Speaker", "speaker", "Wi-Fi speaker", "Living room", ["power", "volume", "mute", "transport"], { on: false, volume: 30 }),
    demo("bed-light", "Bedside light", "light", "Dimmable bulb", "Bedroom", ["power", "brightness", "kelvin", "blink"], { on: false, brightness: 40, kelvin: 2400 }),
    demo("fan", "Ceiling fan", "fan", "3-speed fan", "Bedroom", ["power", "speed"], { on: false, speed: 2 }, { maxSpeed: 3 }),
    demo("thermostat", "Thermostat", "thermostat", "Thermostat", "Hallway", ["temp", "mode"], { temp: 72, roomTemp: 74, mode: "cool" }, { modes: ["cool", "heat", "auto", "off"] }),
    demo("plug", "Coffee maker plug", "plug", "Smart plug", "Hallway", ["power", "energy"], { on: false, watts: 0 }),
  ];
}
