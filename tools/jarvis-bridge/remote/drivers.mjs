// One driver per kind of Wi-Fi device: how to find it and how to switch it.
// Each find() returns devices in the hub's shape; each send() does one command.

import dgram from "node:dgram";
import net from "node:net";
import { isLanIp, lanRequest, mustLan, ssdp, udpAsk, wsSession, xml } from "./net.mjs";

const dev = (driver, id, ref, name, kind, brand, model, caps, state = {}, extra = {}) => ({
  id: `${driver}-${String(id).replace(/[^a-zA-Z0-9]/g, "")}`, driver, ref, name, kind, brand, model, caps, state, ...extra,
});

/** The device's own picture of itself, as a small data URL (or nothing). */
async function pictureFrom(descriptionUrl) {
  try {
    const { text } = await lanRequest(descriptionUrl);
    const path = xml(xml(text, "iconList"), "url") || xml(text, "url");
    if (!path) return undefined;
    const got = await lanRequest(new URL(path, descriptionUrl).href, { max: 180_000 });
    const type = /png/i.test(got.type + path) ? "image/png" : "image/jpeg";
    return `data:${type};base64,${got.buffer.toString("base64")}`;
  } catch {
    return undefined;
  }
}

const unique = (list, key) => [...new Map(list.map((x) => [key(x), x])).values()];
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

// --- Roku ---------------------------------------------------------------------

const ROKU_KEYS = { up: "Up", down: "Down", left: "Left", right: "Right", ok: "Select", back: "Back", home: "Home", menu: "Info" };

const roku = {
  async find() {
    const hits = unique((await ssdp("roku:ecp")).filter((h) => h.headers.location), (h) => h.ip);
    return Promise.all(hits.map(async ({ ip }) => {
      const { text } = await lanRequest(`http://${ip}:8060/query/device-info`);
      const isTv = xml(text, "is-tv") === "true";
      const caps = ["power", "nav", "transport", "input", ...(isTv ? ["volume", "mute", "channel"] : ["volume", "mute"])];
      return dev("roku", xml(text, "serial-number") || ip, ip, xml(text, "user-device-name") || xml(text, "friendly-device-name") || "Roku", "tv",
        xml(text, "vendor-name") || "Roku", xml(text, "model-name") || "Roku", caps, { on: xml(text, "power-mode") === "PowerOn" },
        { inputs: isTv ? ["HDMI 1", "HDMI 2", "HDMI 3", "TV tuner"] : undefined, picture: await pictureFrom(`http://${ip}:8060/`) });
    }));
  },
  async send(d, cmd) {
    const press = (k) => lanRequest(`http://${mustLan(d.ref)}:8060/keypress/${k}`, { method: "POST" }).catch((e) => {
      throw new Error(/403/.test(e.message) ? "Turn on Settings › System › Advanced › Control by mobile apps on the Roku." : e.message);
    });
    const v = cmd.value;
    if (cmd.action === "power") await press(v ? "PowerOn" : "PowerOff");
    else if (cmd.action === "toggle") await press("Power");
    else if (cmd.action === "volumeUp") await press("VolumeUp");
    else if (cmd.action === "volumeDown") await press("VolumeDown");
    else if (cmd.action === "volume") {
      // Roku has no "set volume": step from where we think it is.
      const steps = Number(v) - (d.state?.volume ?? Number(v));
      for (let i = 0; i < Math.min(30, Math.abs(steps)); i++) await press(steps > 0 ? "VolumeUp" : "VolumeDown");
    } else if (cmd.action === "mute") await press("VolumeMute");
    else if (cmd.action === "channelUp") await press("ChannelUp");
    else if (cmd.action === "channelDown") await press("ChannelDown");
    else if (cmd.action === "key") await press(ROKU_KEYS[v]);
    else if (cmd.action === "play") await press("Play");
    else if (cmd.action === "input") await press(v === "TV tuner" ? "InputTuner" : `Input${String(v).replace(/\s/g, "")}`);
  },
  async read(d) {
    const { text } = await lanRequest(`http://${mustLan(d.ref)}:8060/query/device-info`);
    return { on: xml(text, "power-mode") === "PowerOn" };
  },
};

// --- Sonos ----------------------------------------------------------------------

async function soap(ip, service, action, args = "") {
  const path = service === "AVTransport" ? "/MediaRenderer/AVTransport/Control" : "/MediaRenderer/RenderingControl/Control";
  const urn = `urn:schemas-upnp-org:service:${service}:1`;
  const body = `<?xml version="1.0"?><s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/" s:encodingStyle="http://schemas.xmlsoap.org/soap/encoding/"><s:Body><u:${action} xmlns:u="${urn}"><InstanceID>0</InstanceID>${args}</u:${action}></s:Body></s:Envelope>`;
  const { text } = await lanRequest(`http://${mustLan(ip)}:1400${path}`, { method: "POST", headers: { "Content-Type": 'text/xml; charset="utf-8"', SOAPACTION: `"${urn}#${action}"` }, body });
  return text;
}
const MASTER = "<Channel>Master</Channel>";

const sonos = {
  async find() {
    const hits = unique(await ssdp("urn:schemas-upnp-org:device:ZonePlayer:1"), (h) => h.ip);
    return Promise.all(hits.map(async ({ ip }) => {
      const url = `http://${ip}:1400/xml/device_description.xml`;
      const { text } = await lanRequest(url);
      return dev("sonos", xml(text, "serialNum") || ip, ip, xml(text, "roomName") || "Sonos", "speaker", "Sonos", xml(text, "modelName") || "Sonos",
        ["power", "volume", "mute", "transport"], await this.read({ ref: ip }).catch(() => ({})), { picture: await pictureFrom(url) });
    }));
  },
  async send(d, cmd) {
    const vol = (n) => soap(d.ref, "RenderingControl", "SetVolume", `${MASTER}<DesiredVolume>${Math.max(0, Math.min(100, n))}</DesiredVolume>`);
    const now = async () => Number(xml(await soap(d.ref, "RenderingControl", "GetVolume", MASTER), "CurrentVolume"));
    const playing = async () => xml(await soap(d.ref, "AVTransport", "GetTransportInfo"), "CurrentTransportState") === "PLAYING";
    const play = (on) => soap(d.ref, "AVTransport", on ? "Play" : "Pause", on ? "<Speed>1</Speed>" : "");
    if (cmd.action === "power") await play(Boolean(cmd.value));
    else if (cmd.action === "toggle" || cmd.action === "play") await play(!(await playing()));
    else if (cmd.action === "volume") await vol(Number(cmd.value));
    else if (cmd.action === "volumeUp") await vol((await now()) + 2);
    else if (cmd.action === "volumeDown") await vol((await now()) - 2);
    else if (cmd.action === "mute") {
      const muted = xml(await soap(d.ref, "RenderingControl", "GetMute", MASTER), "CurrentMute") === "1";
      await soap(d.ref, "RenderingControl", "SetMute", `${MASTER}<DesiredMute>${muted ? 0 : 1}</DesiredMute>`);
    }
  },
  async read(d) {
    const volume = Number(xml(await soap(d.ref, "RenderingControl", "GetVolume", MASTER), "CurrentVolume"));
    const on = xml(await soap(d.ref, "AVTransport", "GetTransportInfo"), "CurrentTransportState") === "PLAYING";
    return { volume, on };
  },
};

// --- WiZ bulbs -------------------------------------------------------------------

const WIZ = 38899;
const wizAsk = async (ip, method, params) => {
  const [answer] = await udpAsk(Buffer.from(JSON.stringify({ method, params })), WIZ, { host: mustLan(ip), ms: 1200 });
  if (!answer) throw new Error("The bulb didn't answer. Is its switch on?");
  const json = JSON.parse(answer.msg.toString());
  if (json.error) throw new Error("The bulb refused that.");
  return json.result ?? {};
};
const wizState = (r) => ({ on: Boolean(r.state), brightness: r.dimming, kelvin: r.temp });

const wiz = {
  async find() {
    const hits = unique(await udpAsk(Buffer.from(JSON.stringify({ method: "getPilot", params: {} })), WIZ), (h) => h.ip);
    return Promise.all(hits.map(async ({ ip, msg }) => {
      const r = JSON.parse(msg.toString()).result ?? {};
      const config = await wizAsk(ip, "getSystemConfig", {}).catch(() => ({}));
      const module = String(config.moduleName ?? "");
      const plug = /SOCKET|PLUG/i.test(module);
      const caps = plug ? ["power", "blink"] : ["power", "brightness", "blink", ...(/RGB/i.test(module) ? ["color", "kelvin"] : /TW/i.test(module) ? ["kelvin"] : [])];
      return dev("wiz", r.mac ?? ip, ip, `WiZ ${plug ? "plug" : "bulb"} ${String(r.mac ?? "").slice(-4)}`.trim(), plug ? "plug" : "light", "WiZ", module || "WiZ", caps, wizState(r));
    }));
  },
  async send(d, cmd) {
    const set = (params) => wizAsk(d.ref, "setPilot", params);
    const v = cmd.value;
    if (cmd.action === "power") await set({ state: Boolean(v) });
    else if (cmd.action === "toggle") await set({ state: !(await wizAsk(d.ref, "getPilot", {})).state });
    else if (cmd.action === "brightness") await set({ state: true, dimming: Math.max(10, Number(v)) });
    else if (cmd.action === "kelvin") await set({ state: true, temp: Number(v) });
    else if (cmd.action === "color") { const [r, g, b] = rgb(v); await set({ state: true, r, g, b }); }
    else if (cmd.action === "blink") {
      const on = (await wizAsk(d.ref, "getPilot", {})).state;
      for (let i = 0; i < 2; i++) { await set({ state: !on }); await sleep(600); await set({ state: Boolean(on) }); await sleep(600); }
    }
  },
  async read(d) {
    return wizState(await wizAsk(d.ref, "getPilot", {}));
  },
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// --- Kasa plugs and bulbs -------------------------------------------------------

/** Kasa's scramble: each byte XORed with the one before it, starting at 171. */
export function kasaEncrypt(text) {
  let key = 171;
  return Buffer.from(Buffer.from(text, "utf8").map((b) => (key = b ^ key)));
}
export function kasaDecrypt(buf) {
  let key = 171;
  return Buffer.from(buf.map((b) => { const out = b ^ key; key = b; return out; })).toString("utf8");
}

function kasaAsk(ip, message) {
  mustLan(ip);
  return new Promise((ok, fail) => {
    const sock = net.connect(9999, ip);
    let buf = Buffer.alloc(0);
    const timer = setTimeout(() => { sock.destroy(); fail(new Error("The plug didn't answer.")); }, 4000);
    sock.on("error", (e) => { clearTimeout(timer); fail(e); });
    sock.on("connect", () => {
      const body = kasaEncrypt(JSON.stringify(message));
      const head = Buffer.alloc(4);
      head.writeUInt32BE(body.length);
      sock.write(Buffer.concat([head, body]));
    });
    sock.on("data", (c) => {
      buf = Buffer.concat([buf, c]);
      if (buf.length < 4 || buf.length < 4 + buf.readUInt32BE(0)) return;
      clearTimeout(timer);
      sock.destroy();
      try { ok(JSON.parse(kasaDecrypt(buf.subarray(4)))); } catch (e) { fail(e); }
    });
  });
}

const sysinfo = async (ip) => (await kasaAsk(ip, { system: { get_sysinfo: {} } })).system.get_sysinfo;
const BULB_SERVICE = "smartlife.iot.smartbulb.lightingservice";

function kasaState(info, watts) {
  const light = info.light_state;
  if (light) return { on: Boolean(light.on_off), brightness: light.brightness };
  return { on: Boolean(info.relay_state), ...(watts === undefined ? {} : { watts }) };
}

async function kasaWatts(ip, info) {
  if (!String(info.feature ?? "").includes("ENE")) return undefined;
  const r = (await kasaAsk(ip, { emeter: { get_realtime: {} } })).emeter?.get_realtime ?? {};
  return r.power_mw !== undefined ? r.power_mw / 1000 : r.power;
}

const kasa = {
  async find() {
    const hits = unique(await udpAsk(kasaEncrypt(JSON.stringify({ system: { get_sysinfo: {} } })), 9999), (h) => h.ip);
    return (await Promise.all(hits.map(async ({ ip, msg }) => {
      let info;
      try { info = JSON.parse(kasaDecrypt(msg)).system.get_sysinfo; } catch { return null; }
      if (info.children) return null; // power strips need per-socket control; not yet
      const bulb = /BULB/i.test(info.mic_type ?? info.type ?? "");
      const watts = await kasaWatts(ip, info).catch(() => undefined);
      const caps = bulb
        ? ["power", "blink", ...(info.is_dimmable ? ["brightness"] : []), ...(info.is_color ? ["color"] : []), ...(info.is_variable_color_temp ? ["kelvin"] : [])]
        : ["power", ...(watts === undefined ? [] : ["energy"])];
      return dev("kasa", info.deviceId ?? ip, ip, info.alias || "Kasa device", bulb ? "light" : "plug", "TP-Link Kasa", info.model ?? "Kasa", caps, kasaState(info, watts));
    }))).filter(Boolean);
  },
  async send(d, cmd) {
    const bulb = d.caps?.includes("blink") || (await sysinfo(d.ref)).light_state !== undefined;
    const on = async () => kasaState(await sysinfo(d.ref)).on;
    const light = (s) => kasaAsk(d.ref, { [BULB_SERVICE]: { transition_light_state: { ignore_default: 1, ...s } } });
    const power = (v) => (bulb ? light({ on_off: v ? 1 : 0 }) : kasaAsk(d.ref, { system: { set_relay_state: { state: v ? 1 : 0 } } }));
    const v = cmd.value;
    if (cmd.action === "power") await power(v);
    else if (cmd.action === "toggle") await power(!(await on()));
    else if (cmd.action === "brightness") await light({ on_off: 1, brightness: Number(v) });
    else if (cmd.action === "kelvin") await light({ on_off: 1, color_temp: Number(v) });
    else if (cmd.action === "color") { const [h, s] = hueSat(v); await light({ on_off: 1, color_temp: 0, hue: h, saturation: s }); }
    else if (cmd.action === "blink") { const was = await on(); await power(!was); await sleep(800); await power(was); }
  },
  async read(d) {
    const info = await sysinfo(d.ref);
    return kasaState(info, await kasaWatts(d.ref, info).catch(() => undefined));
  },
};

/** #rrggbb → [hue 0-360, saturation 0-100]. */
export function hueSat(hex) {
  const [r, g, b] = rgb(hex).map((n) => n / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  const h = d === 0 ? 0 : max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [Math.round(h * 60), Math.round(max === 0 ? 0 : (d / max) * 100)];
}

// --- Yeelight ----------------------------------------------------------------------

function yeeSend(ref, method, params) {
  const ip = mustLan(ref);
  return new Promise((ok, fail) => {
    const sock = net.connect(55443, ip);
    const timer = setTimeout(() => { sock.destroy(); fail(new Error("The bulb didn't answer. Is LAN Control on in the Yeelight app?")); }, 4000);
    sock.on("error", (e) => { clearTimeout(timer); fail(e); });
    sock.on("connect", () => sock.write(`${JSON.stringify({ id: 1, method, params })}\r\n`));
    sock.on("data", () => { clearTimeout(timer); sock.destroy(); ok(); });
  });
}

const yeelight = {
  async find() {
    const hits = unique((await ssdp("wifi_bulb", 2500, 1982)).filter((h) => h.headers.id), (h) => h.headers.id);
    return hits.map(({ ip, headers }) => {
      const support = headers.support ?? "";
      const caps = ["power", "brightness", "blink", ...(support.includes("set_rgb") ? ["color"] : []), ...(support.includes("set_ct_abx") ? ["kelvin"] : [])];
      return dev("yeelight", headers.id, ip, headers.name || "Yeelight", "light", "Yeelight", headers.model ?? "Yeelight", caps,
        { on: headers.power === "on", brightness: Number(headers.bright) || undefined, kelvin: Number(headers.ct) || undefined });
    });
  },
  async send(d, cmd) {
    const v = cmd.value;
    const smooth = ["smooth", 400];
    if (cmd.action === "power") await yeeSend(d.ref, "set_power", [v ? "on" : "off", ...smooth]);
    else if (cmd.action === "toggle") await yeeSend(d.ref, "toggle", []);
    else if (cmd.action === "brightness") { await yeeSend(d.ref, "set_power", ["on", ...smooth]); await yeeSend(d.ref, "set_bright", [Number(v), ...smooth]); }
    else if (cmd.action === "color") { const [r, g, b] = rgb(v); await yeeSend(d.ref, "set_power", ["on", ...smooth]); await yeeSend(d.ref, "set_rgb", [(r << 16) + (g << 8) + b, ...smooth]); }
    else if (cmd.action === "kelvin") { await yeeSend(d.ref, "set_power", ["on", ...smooth]); await yeeSend(d.ref, "set_ct_abx", [Number(v), ...smooth]); }
    else if (cmd.action === "blink") { await yeeSend(d.ref, "toggle", []); await sleep(800); await yeeSend(d.ref, "toggle", []); }
  },
};

// --- Philips Hue ------------------------------------------------------------------

async function hueApi(ip, path, method = "GET", body) {
  const opts = { method, body: body && JSON.stringify(body) };
  const res = await lanRequest(`http://${mustLan(ip)}/api${path}`, opts).catch(() => lanRequest(`https://${ip}/api${path}`, opts));
  return JSON.parse(res.text);
}

async function hueBridges() {
  const hits = (await ssdp("upnp:rootdevice", 2500)).filter((h) => h.headers["hue-bridgeid"]);
  return unique(hits.map((h) => h.ip), (ip) => ip);
}

const hue = {
  async find(memory, notes) {
    const out = [];
    for (const ip of await hueBridges()) {
      let user = memory.hue?.[ip];
      if (!user) {
        const [answer] = await hueApi(ip, "", "POST", { devicetype: "jarvis_remote#laptop" });
        user = answer?.success?.username;
        if (!user) { notes.push("Found a Philips Hue Bridge. Press the round button on top of it, then Scan again within 30 seconds."); continue; }
        (memory.hue ??= {})[ip] = user;
      }
      const lights = await hueApi(ip, `/${user}/lights`);
      for (const [n, l] of Object.entries(lights)) {
        const color = /color/i.test(l.type), ct = color || /temperature|ambiance/i.test(l.type);
        const plug = /plug/i.test(l.type);
        const caps = ["power", "blink", ...(plug ? [] : ["brightness"]), ...(color ? ["color"] : []), ...(ct && !plug ? ["kelvin"] : [])];
        out.push(dev("hue", l.uniqueid ?? `${ip}${n}`, `${ip}|${n}`, l.name, plug ? "plug" : "light", "Philips Hue", l.productname || l.modelid, caps,
          { on: l.state.on, brightness: l.state.bri ? Math.round((l.state.bri / 254) * 100) : undefined }));
      }
    }
    return out;
  },
  async send(d, cmd, memory) {
    const [ip, n] = d.ref.split("|");
    const user = memory.hue?.[mustLan(ip)];
    if (!user) throw new Error("Press the button on the Hue Bridge, then Scan again.");
    const v = cmd.value;
    const state =
      cmd.action === "power" ? { on: Boolean(v) }
      : cmd.action === "toggle" ? { on: !(await hueApi(ip, `/${user}/lights/${Number(n)}`)).state.on }
      : cmd.action === "brightness" ? { on: true, bri: Math.max(1, Math.round((Number(v) / 100) * 254)) }
      : cmd.action === "kelvin" ? { on: true, ct: Math.min(500, Math.max(153, Math.round(1_000_000 / Number(v)))) }
      : cmd.action === "color" ? { on: true, hue: Math.round((hueSat(v)[0] / 360) * 65535), sat: Math.round((hueSat(v)[1] / 100) * 254) }
      : { alert: "lselect" };
    await hueApi(ip, `/${user}/lights/${Number(n)}/state`, "PUT", state);
  },
};

// --- Samsung TVs -------------------------------------------------------------------

const SAMSUNG_KEYS = { up: "KEY_UP", down: "KEY_DOWN", left: "KEY_LEFT", right: "KEY_RIGHT", ok: "KEY_ENTER", back: "KEY_RETURN", home: "KEY_HOME", menu: "KEY_MENU" };

/** The "magic packet" that wakes a sleeping TV. */
export function magicPacket(mac) {
  const bytes = Buffer.from(String(mac).replace(/[^0-9a-fA-F]/g, ""), "hex");
  if (bytes.length !== 6) throw new Error("No hardware address to wake it with.");
  return Buffer.concat([Buffer.alloc(6, 0xff), ...Array(16).fill(bytes)]);
}

async function wake(mac) {
  const sock = dgram.createSocket("udp4");
  await new Promise((r) => sock.bind(0, r));
  sock.setBroadcast(true);
  await new Promise((r) => sock.send(magicPacket(mac), 9, "255.255.255.255", r));
  sock.close();
}

const samsungInfo = async (ip) => JSON.parse((await lanRequest(`http://${mustLan(ip)}:8001/api/v2/`)).text).device ?? {};

const samsung = {
  async find() {
    const hits = unique(await ssdp("urn:samsung.com:device:RemoteControlReceiver:1"), (h) => h.ip);
    return (await Promise.all(hits.map(async ({ ip }) => {
      try {
        const info = await samsungInfo(ip);
        return dev("samsung", info.wifiMac ?? ip, `${ip}|${info.wifiMac ?? ""}`, String(info.name ?? "Samsung TV").replace(/^\[TV\]\s*/, ""), "tv", "Samsung",
          info.modelName ?? "TV", ["power", "volume", "mute", "nav", "transport", "channel"], { on: info.PowerState ? info.PowerState === "on" : true });
      } catch { return null; }
    }))).filter(Boolean);
  },
  async send(d, cmd, memory) {
    const [ip, mac] = d.ref.split("|");
    mustLan(ip);
    const awake = await samsungInfo(ip).then((i) => i.PowerState !== "standby", () => false);
    if (cmd.action === "power" && cmd.value && !awake) return wake(mac);
    if (cmd.action === "power" && Boolean(cmd.value) === awake) return;
    const key =
      cmd.action === "power" || cmd.action === "toggle" ? "KEY_POWER"
      : cmd.action === "volumeUp" ? "KEY_VOLUP" : cmd.action === "volumeDown" ? "KEY_VOLDOWN"
      : cmd.action === "mute" ? "KEY_MUTE" : cmd.action === "channelUp" ? "KEY_CHUP" : cmd.action === "channelDown" ? "KEY_CHDOWN"
      : cmd.action === "play" ? "KEY_PLAY_BACK" : cmd.action === "key" ? SAMSUNG_KEYS[cmd.value] : null;
    const steps = cmd.action === "volume" ? Number(cmd.value) - (d.state?.volume ?? Number(cmd.value)) : 0;
    const keys = key ? [key] : Array(Math.min(30, Math.abs(steps))).fill(steps > 0 ? "KEY_VOLUP" : "KEY_VOLDOWN");
    const token = memory.samsung?.[ip];
    const url = `wss://${ip}:8002/api/v2/channels/samsung.remote.control?name=${Buffer.from("Jarvis Remote").toString("base64")}${token ? `&token=${encodeURIComponent(token)}` : ""}`;
    await wsSession(url, (first) => {
      const hello = JSON.parse(first);
      if (hello.event === "ms.channel.unauthorized") throw new Error("The TV blocked Jarvis. Allow it under Settings › General › External Device Manager.");
      if (hello.data?.token) (memory.samsung ??= {})[ip] = hello.data.token;
      return keys.map((k) => JSON.stringify({ method: "ms.remote.control", params: { Cmd: "Click", DataOfCmd: k, Option: "false", TypeOfRemote: "SendRemoteKey" } }));
    });
  },
};

export const DRIVERS = { roku, sonos, wiz, kasa, yeelight, hue, samsung };

/** Look for everything at once; one brand failing never hides the others. */
export async function discover(memory) {
  const notes = [];
  const results = await Promise.allSettled(Object.values(DRIVERS).map((d) => d.find(memory, notes)));
  const found = results.flatMap((r) => (r.status === "fulfilled" ? r.value : []));
  return { found: found.filter((d) => isLanIp(d.ref.split("|")[0])), notes };
}
