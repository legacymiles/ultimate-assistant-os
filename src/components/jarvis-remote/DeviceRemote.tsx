"use client";

// The remote for one device: only the buttons that device really has.

import {
  ArrowDown, ArrowLeft, ArrowUp, ArrowRight, Camera, ChevronLeft, Eye, EyeOff, Home as HomeIcon, ImageIcon, Lightbulb, Menu,
  Minus, Play, Plus, Search, Trash2, VolumeX,
} from "lucide-react";
import { useRef, useState } from "react";
import type { Command, Device } from "@/lib/jarvis-remote/types";
import { Picture, PowerButton, Sheet } from "./parts";
import { smallPhoto, type Remote } from "./useRemote";

const SWATCHES: [string, string][] = [
  ["Red", "#ff3b30"], ["Orange", "#ff8a00"], ["Yellow", "#ffd60a"], ["Green", "#2fd158"],
  ["Cyan", "#32d7ff"], ["Blue", "#2f6bff"], ["Purple", "#a855f7"], ["Pink", "#ff4fa3"],
];
const WHITES: [string, number][] = [["Candle", 2200], ["Warm", 2700], ["Neutral", 4000], ["Daylight", 5500]];

function Slider({ label, value, min, max, unit, onDone }: { label: string; value: number; min: number; max: number; unit: string; onDone: (v: number) => void }) {
  const [drag, setDrag] = useState<number | null>(null);
  const shown = drag ?? value;
  const commit = () => {
    if (drag !== null) onDone(drag);
    setDrag(null);
  };
  return (
    <label className="jr-slider">
      <span>
        {label}
        <b>
          {shown}
          {unit}
        </b>
      </span>
      <input type="range" min={min} max={max} value={shown} onChange={(e) => setDrag(Number(e.target.value))} onPointerUp={commit} onKeyUp={commit} />
    </label>
  );
}

export function DeviceRemote({ d, remote, onClose }: { d: Device; remote: Remote; onClose: () => void }) {
  const { view, command, act, busy } = remote;
  const manage = view!.manage;
  const has = (c: Device["caps"][number]) => d.caps.includes(c);
  const send = (cmd: Command) => void command(d.id, cmd);
  const file = useRef<HTMLInputElement>(null);
  const [name, setName] = useState(d.name);
  const [room, setRoom] = useState(d.room);
  const [button, setButton] = useState("");
  const choices = view!.home.photoChoices[d.id];
  const finding = view!.home.jobs.some((j) => j.type === "photos" && j.deviceId === d.id && (j.status === "waiting" || j.status === "taken"));

  // A function, not a component: a component declared here would be rebuilt on
  // every refresh and drop keyboard focus from the button just pressed.
  const big = (label: string, Icon: typeof Plus, cmd: Command) => (
    <button type="button" className="jr-btn jr-key" onClick={() => send(cmd)}>
      <Icon aria-hidden />
      {label}
    </button>
  );

  return (
    <Sheet title={d.name} onClose={onClose}>
      <div className="jr-remote">
        <Picture d={d} className="jr-pic-hero" />
        <p className="jr-sub">
          {d.brand} · {d.model} · {d.room || "No room yet"}
          {d.via === "demo" ? " · Practice device, nothing real switches" : d.online ? "" : " · Not answering"}
        </p>
        {d.oneWay ? <p className="jr-hint">Infrared only sends. Jarvis can’t see whether it is on, so the switch shows the last thing you pressed.</p> : null}

        {has("power") ? <PowerButton d={d} onPress={() => send({ action: "power", value: !d.state.on })} /> : null}
        {has("blink") ? (
          <button
            type="button"
            className="jr-btn"
            onClick={() => {
              send({ action: "blink" });
              remote.tell(d.via === "demo" ? "A real one would blink now" : "Blinking now");
            }}
          >
            <Lightbulb aria-hidden /> Blink it, so I know which one this is
          </button>
        ) : null}

        {has("brightness") ? <Slider label="Brightness" min={1} max={100} unit="%" value={d.state.brightness ?? 100} onDone={(v) => send({ action: "brightness", value: v })} /> : null}
        {has("color") ? (
          <fieldset className="jr-set">
            <legend>Colour</legend>
            <div className="jr-chips">
              {SWATCHES.map(([label, hex]) => (
                <button key={hex} type="button" className="jr-btn jr-swatch" aria-pressed={d.state.color === hex} onClick={() => send({ action: "color", value: hex })}>
                  <i style={{ background: hex }} />
                  {label}
                </button>
              ))}
            </div>
          </fieldset>
        ) : null}
        {has("kelvin") ? (
          <fieldset className="jr-set">
            <legend>White</legend>
            <div className="jr-chips">
              {WHITES.map(([label, k]) => (
                <button key={k} type="button" className="jr-btn" aria-pressed={!d.state.color && d.state.kelvin === k} onClick={() => send({ action: "kelvin", value: k })}>
                  {label}
                </button>
              ))}
            </div>
          </fieldset>
        ) : null}

        {has("temp") ? (
          <div className="jr-dial">
            <button type="button" className="jr-btn jr-key" onClick={() => send({ action: "temp", value: (d.state.temp ?? 72) - 1 })}>
              <Minus aria-hidden /> Cooler
            </button>
            <div>
              <b>
                {d.state.temp ?? 72}°
              </b>
              <span>{d.state.roomTemp ? `Room is ${d.state.roomTemp}°` : "Set to"}</span>
            </div>
            <button type="button" className="jr-btn jr-key" onClick={() => send({ action: "temp", value: (d.state.temp ?? 72) + 1 })}>
              <Plus aria-hidden /> Warmer
            </button>
          </div>
        ) : null}
        {has("mode") && d.modes ? (
          <div className="jr-chips">
            {d.modes.map((m) => (
              <button key={m} type="button" className="jr-btn" aria-pressed={d.state.mode === m} onClick={() => send({ action: "mode", value: m })}>
                {m[0].toUpperCase() + m.slice(1)}
              </button>
            ))}
          </div>
        ) : null}
        {has("speed") ? (
          <fieldset className="jr-set">
            <legend>Fan speed</legend>
            <div className="jr-chips">
              {Array.from({ length: d.maxSpeed ?? 3 }, (_, i) => i + 1).map((s) => (
                <button key={s} type="button" className="jr-btn" aria-pressed={d.state.speed === s && Boolean(d.state.on)} onClick={() => send({ action: "speed", value: s })}>
                  Speed {s}
                </button>
              ))}
            </div>
          </fieldset>
        ) : null}
        {has("open") ? <Slider label="Open" min={0} max={100} unit="%" value={d.state.open ?? 0} onDone={(v) => send({ action: "open", value: v })} /> : null}

        {has("nav") ? (
          <div className="jr-pad" role="group" aria-label="Arrows">
            <span />
            {big("Up", ArrowUp, { action: "key", value: "up" })}
            <span />
            {big("Left", ArrowLeft, { action: "key", value: "left" })}
            <button type="button" className="jr-btn jr-key jr-ok" onClick={() => send({ action: "key", value: "ok" })}>OK</button>
            {big("Right", ArrowRight, { action: "key", value: "right" })}
            {big("Back", ChevronLeft, { action: "key", value: "back" })}
            {big("Down", ArrowDown, { action: "key", value: "down" })}
            {big("Home", HomeIcon, { action: "key", value: "home" })}
          </div>
        ) : null}
        {has("volume") || has("transport") || has("channel") ? (
          <div className="jr-keys">
            {has("volume") ? big("Quieter", Minus, { action: "volumeDown" }) : null}
            {has("volume") ? big("Louder", Plus, { action: "volumeUp" }) : null}
            {has("mute") ? big("Mute", VolumeX, { action: "mute" }) : null}
            {has("transport") ? big("Play / pause", Play, { action: "play" }) : null}
            {has("nav") ? big("Menu", Menu, { action: "key", value: "menu" }) : null}
            {has("channel") ? big("Channel −", ArrowDown, { action: "channelDown" }) : null}
            {has("channel") ? big("Channel +", ArrowUp, { action: "channelUp" }) : null}
          </div>
        ) : null}
        {has("input") && d.inputs ? (
          <fieldset className="jr-set">
            <legend>Input</legend>
            <div className="jr-chips">
              {d.inputs.map((i) => (
                <button key={i} type="button" className="jr-btn" onClick={() => send({ action: "input", value: i })}>{i}</button>
              ))}
            </div>
          </fieldset>
        ) : null}
        {has("buttons") ? (
          <fieldset className="jr-set">
            <legend>Learned buttons</legend>
            <div className="jr-chips">
              {(d.buttons ?? []).map((b) => (
                <button key={b} type="button" className="jr-btn" onClick={() => send({ action: "button", value: b })}>{b}</button>
              ))}
            </div>
            {manage ? (
              <form className="jr-row" onSubmit={(e) => { e.preventDefault(); if (button.trim()) void act({ action: "device.update", id: d.id, buttons: [...(d.buttons ?? []), button.trim()] }).then(() => setButton("")); }}>
                <input value={button} onChange={(e) => setButton(e.target.value)} placeholder="Button name, exactly as in the SwitchBot app" aria-label="Button name" />
                <button type="submit" className="jr-btn">Add button</button>
              </form>
            ) : null}
          </fieldset>
        ) : null}

        {manage ? (
          <fieldset className="jr-set">
            <legend>So you never mix it up</legend>
            <div className="jr-chips">
              <button type="button" className="jr-btn" onClick={() => file.current?.click()}>
                <Camera aria-hidden /> Take a photo of it
              </button>
              {d.via === "helper" ? (
                <button type="button" className="jr-btn" disabled={finding} onClick={() => void act({ action: "photo.find", id: d.id })}>
                  <Search aria-hidden /> {finding ? "Looking…" : "Find its product photo"}
                </button>
              ) : null}
              <input
                ref={file}
                type="file"
                accept="image/*"
                capture="environment"
                hidden
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  e.target.value = "";
                  if (!f) return;
                  try {
                    await act({ action: "photo.set", id: d.id, url: await smallPhoto(f) }, { key: "photo" });
                  } catch {
                    remote.tell("That picture couldn't be read. Try another.", true);
                  }
                }}
              />
              {busy === "photo" ? <span className="jr-sub">Saving…</span> : null}
            </div>
            {choices?.length ? (
              <div className="jr-choices">
                <p className="jr-sub">Which one is yours? Tap it.</p>
                {choices.map((c, i) => (
                  <button key={i} type="button" className="jr-choice" onClick={() => void act({ action: "photo.pick", id: d.id, index: i })}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={c.url} alt={c.title} />
                    <span><ImageIcon aria-hidden /> Use this one</span>
                  </button>
                ))}
              </div>
            ) : null}
            <form className="jr-row" onSubmit={(e) => { e.preventDefault(); void act({ action: "device.update", id: d.id, name, room }).then((r) => r && remote.tell("Saved")); }}>
              <label>Name<input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} /></label>
              <label>
                Room
                <input value={room} onChange={(e) => setRoom(e.target.value)} list="jr-rooms" maxLength={30} placeholder="Living room" />
                <datalist id="jr-rooms">{view!.home.rooms.map((r) => <option key={r} value={r} />)}</datalist>
              </label>
              <button type="submit" className="jr-btn">Save name and room</button>
            </form>
            <div className="jr-chips">
              <button type="button" className="jr-btn" onClick={() => void act({ action: "device.update", id: d.id, hidden: !d.hidden })}>
                {d.hidden ? <Eye aria-hidden /> : <EyeOff aria-hidden />} {d.hidden ? "Show on the remote" : "Hide from the remote"}
              </button>
              <button type="button" className="jr-btn jr-danger" onClick={() => { if (window.confirm(`Remove ${d.name} from this home? Scanning will find it again.`)) void act({ action: "device.remove", id: d.id }).then(onClose); }}>
                <Trash2 aria-hidden /> Remove from this home
              </button>
            </div>
          </fieldset>
        ) : null}
      </div>
    </Sheet>
  );
}
