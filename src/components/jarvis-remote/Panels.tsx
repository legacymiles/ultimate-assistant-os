"use client";

// Scenes, schedules, the dumb-device helper, household, energy and tiles.

import {
  CalendarClock, Clapperboard, Copy, LocateFixed, Link2, Moon, Play, Power, Sparkles, Sunrise, Trash2, UserPlus, Users, Wand2, Zap, type LucideIcon,
} from "lucide-react";
import { useEffect, useState } from "react";
import { DUMB_THINGS, findDumbThing, type Addon } from "@/lib/jarvis-remote/addons";
import type { Command, Device, Member, Step } from "@/lib/jarvis-remote/types";
import { Empty } from "./parts";
import type { Remote } from "./useRemote";

const SCENE_ICON: Record<string, LucideIcon> = { Clapperboard, Power, Sunrise, Moon, Sparkles };
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

const copy = (remote: Remote, text: string, what: string) =>
  navigator.clipboard.writeText(text).then(() => remote.tell(`${what} copied`), () => remote.tell("Couldn't copy. Select the text and copy it.", true));

export function ScenesPanel({ remote }: { remote: Remote }) {
  const { view, act } = remote;
  const { home, manage } = view!;
  const [name, setName] = useState("");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const scenes = [...home.scenes, ...home.presets];

  return (
    <div className="jr-stack">
      {scenes.length ? (
        <div className="jr-grid">
          {scenes.map((s) => {
            const Icon = SCENE_ICON[s.icon] ?? Sparkles;
            const own = home.scenes.some((x) => x.id === s.id);
            return (
              <div key={s.id} className="jr-glass jr-pad-md jr-scene">
                <Icon aria-hidden strokeWidth={1.3} />
                <h3>{s.name}</h3>
                <p className="jr-sub">{new Set(s.steps.map((x) => x.deviceId)).size} devices</p>
                <button type="button" className="jr-btn" onClick={() => void act({ action: "scene.run", id: s.id }).then((r) => r && remote.tell(`${s.name}: done`))}>
                  <Play aria-hidden /> Run {s.name}
                </button>
                {own && manage ? (
                  <button type="button" className="jr-btn jr-danger" onClick={() => { if (window.confirm(`Delete the scene ${s.name}? Schedules that use it go too.`)) void act({ action: "scene.delete", id: s.id }); }}>
                    <Trash2 aria-hidden /> Delete
                  </button>
                ) : null}
              </div>
            );
          })}
        </div>
      ) : (
        <Empty icon={Sparkles} title="Scenes switch several things at once" text="Set your devices how you like them, then save that as one button." />
      )}
      {manage ? (
        <form
          className="jr-glass jr-pad-md jr-stack"
          onSubmit={(e) => {
            e.preventDefault();
            // A scene is "put these back how they are right now".
            const steps: Step[] = home.devices.filter((d) => picked.has(d.id)).flatMap((d) => snapshot(d).map((cmd) => ({ deviceId: d.id, cmd })));
            void act({ action: "scene.save", name, steps }).then((r) => { if (r) { setName(""); setPicked(new Set()); remote.tell("Scene saved"); } });
          }}
        >
          <h3>Make your own</h3>
          <p className="jr-sub">Set each device the way you want it, tick them here, and name the scene.</p>
          <div className="jr-chips">
            {home.devices.filter((d) => !d.hidden).map((d) => (
              <button key={d.id} type="button" className="jr-btn" aria-pressed={picked.has(d.id)} onClick={() => setPicked((p) => { const n = new Set(p); if (!n.delete(d.id)) n.add(d.id); return n; })}>
                {d.name}
              </button>
            ))}
          </div>
          <div className="jr-row">
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Scene name, e.g. Reading" aria-label="Scene name" maxLength={30} />
            <button type="submit" className="jr-btn jr-primary" data-primary><Sparkles aria-hidden /> Save scene</button>
          </div>
        </form>
      ) : null}
    </div>
  );
}

function snapshot(d: Device): Command[] {
  const s = d.state;
  if (d.caps.includes("temp")) return s.temp ? [{ action: "temp", value: s.temp }] : [];
  if (d.caps.includes("open")) return [{ action: "open", value: s.open ?? 0 }];
  if (!d.caps.includes("power")) return [];
  const out: Command[] = [{ action: "power", value: Boolean(s.on) }];
  if (!s.on) return out;
  if (d.caps.includes("brightness") && s.brightness) out.push({ action: "brightness", value: s.brightness });
  if (d.caps.includes("color") && s.color) out.push({ action: "color", value: s.color });
  else if (d.caps.includes("kelvin") && s.kelvin) out.push({ action: "kelvin", value: s.kelvin });
  if (d.caps.includes("volume") && s.volume !== undefined) out.push({ action: "volume", value: s.volume });
  return out;
}

export function SchedulesPanel({ remote }: { remote: Remote }) {
  const { view, act } = remote;
  const { home, manage } = view!;
  const scenes = [...home.scenes, ...home.presets];
  const [what, setWhat] = useState("");
  const [on, setOn] = useState(true);
  const [when, setWhen] = useState<"time" | "sunset" | "sunrise">("time");
  const [time, setTime] = useState("19:00");
  const [days, setDays] = useState<number[]>([0, 1, 2, 3, 4, 5, 6]);

  // The home's time zone is whatever the person setting a schedule is in.
  useEffect(() => {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (manage && tz && tz !== home.tz) void act({ action: "settings", tz }, { quiet: true });
  }, [manage, home.tz, act]);

  if (!manage) return <Empty icon={CalendarClock} title="Schedules run the home by themselves" text="The home's owner or an admin sets these." />;

  const locate = () =>
    navigator.geolocation.getCurrentPosition(
      (p) => void act({ action: "settings", location: { lat: p.coords.latitude, lng: p.coords.longitude } }).then((r) => r && remote.tell("Home location saved")),
      () => remote.tell("Allow location for this page, then press it again.", true),
    );

  return (
    <div className="jr-stack">
      {home.schedules.length ? (
        home.schedules.map((s) => (
          <div key={s.id} className="jr-glass jr-pad-md jr-line">
            <div>
              <h3>{s.name}</h3>
              <p className="jr-sub">At {s.at} · {s.days.length === 7 ? "Every day" : s.days.map((d) => DAYS[d]).join(", ")}</p>
            </div>
            <button type="button" className="jr-btn" aria-pressed={s.enabled} onClick={() => void act({ action: "schedule.save", schedule: { ...s, enabled: !s.enabled } })}>
              {s.enabled ? "On" : "Paused"}
            </button>
            <button type="button" className="jr-btn jr-danger" onClick={() => void act({ action: "schedule.delete", id: s.id })}>
              <Trash2 aria-hidden /> Delete
            </button>
          </div>
        ))
      ) : (
        <Empty icon={CalendarClock} title="Schedules run the home by themselves" text="Porch light on at sunset, fan off at 2am. Add your first one below." />
      )}

      <form
        className="jr-glass jr-pad-md jr-stack"
        onSubmit={(e) => {
          e.preventDefault();
          const scene = scenes.find((s) => s.id === what);
          const d = home.devices.find((x) => x.id === what);
          if (!scene && !d) return remote.tell("Choose what it should switch.", true);
          const name = scene ? scene.name : `${d!.name} ${on ? "on" : "off"}`;
          void act({ action: "schedule.save", schedule: { name, at: when === "time" ? time : when, offset: 0, days, sceneId: scene?.id, step: d ? { deviceId: d.id, cmd: { action: "power", value: on } } : undefined } }).then((r) => r && remote.tell("Schedule saved"));
        }}
      >
        <h3>New schedule</h3>
        <label>
          What
          <select value={what} onChange={(e) => setWhat(e.target.value)}>
            <option value="">Choose a device or scene</option>
            {home.devices.filter((d) => d.caps.includes("power")).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            {scenes.map((s) => <option key={s.id} value={s.id}>Scene: {s.name}</option>)}
          </select>
        </label>
        {home.devices.some((d) => d.id === what) ? (
          <div className="jr-chips">
            <button type="button" className="jr-btn" aria-pressed={on} onClick={() => setOn(true)}>Turn on</button>
            <button type="button" className="jr-btn" aria-pressed={!on} onClick={() => setOn(false)}>Turn off</button>
          </div>
        ) : null}
        <div className="jr-chips">
          {(["time", "sunset", "sunrise"] as const).map((w) => (
            <button key={w} type="button" className="jr-btn" aria-pressed={when === w} onClick={() => setWhen(w)}>
              {w === "time" ? "At a time" : w === "sunset" ? "At sunset" : "At sunrise"}
            </button>
          ))}
          {when === "time" ? <input type="time" value={time} onChange={(e) => setTime(e.target.value)} aria-label="Time" /> : null}
          {when !== "time" && !home.location ? (
            <button type="button" className="jr-btn" onClick={locate}><LocateFixed aria-hidden /> Set home location (stand at home)</button>
          ) : null}
        </div>
        <div className="jr-chips">
          {DAYS.map((label, i) => (
            <button key={label} type="button" className="jr-btn" aria-pressed={days.includes(i)} onClick={() => setDays((all) => (all.includes(i) ? all.filter((x) => x !== i) : [...all, i]))}>{label}</button>
          ))}
        </div>
        <button type="submit" className="jr-btn jr-primary" data-primary><CalendarClock aria-hidden /> Save schedule</button>
        <p className="jr-sub">Brand-account devices run within 15 minutes of the time even with your laptop off. Wi-Fi devices need the laptop on.</p>
      </form>
    </div>
  );
}

function AddonCard({ a, title }: { a: Addon; title: string }) {
  return (
    <div className="jr-glass jr-pad-md">
      <p className="jr-sub">{title}</p>
      <h3>{a.name}</h3>
      <p className="jr-price">{a.price}</p>
      <p>{a.unlocks}</p>
      <p className="jr-sub">{a.needs}</p>
      <p className="jr-sub">Once it’s set up, connect {a.connects} here and it appears on your remote.</p>
    </div>
  );
}

export function DumbPanel({ query, setQuery, onConnect }: { query: string; setQuery: (q: string) => void; onConnect: () => void }) {
  const thing = DUMB_THINGS.find((d) => d.label === query) ?? findDumbThing(query);
  return (
    <div className="jr-stack">
      <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="What won't connect? e.g. window AC" aria-label="What won't connect?" />
      <div className="jr-chips">
        {DUMB_THINGS.map((d) => (
          <button key={d.id} type="button" className="jr-btn" aria-pressed={thing?.id === d.id} onClick={() => setQuery(d.label)}>{d.label}</button>
        ))}
      </div>
      {thing ? (
        <div className="jr-grid">
          <AddonCard a={thing.best} title={`Best way to control your ${thing.label.toLowerCase()}`} />
          {thing.also ? <AddonCard a={thing.also} title="Also works" /> : null}
        </div>
      ) : (
        <Empty icon={Wand2} title="Make a dumb device smart" text="Pick what you have, and Jarvis names the add-on that connects it. Prices are approximate." />
      )}
      <button type="button" className="jr-btn jr-primary" data-primary onClick={onConnect}>
        <Link2 aria-hidden /> I have it, connect it
      </button>
    </div>
  );
}

export function HouseholdPanel({ remote }: { remote: Remote }) {
  const { view, act } = remote;
  const { home, manage, me } = view!;
  const [link, setLink] = useState("");
  const [rooms, setRooms] = useState<string[]>([]);
  const [all, setAll] = useState(true);
  const toggle = (list: string[], v: string) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
  const share = (m: Member, room: string) => void act({ action: "member.update", uid: m.uid, all: false, allow: toggle(m.allow, `room:${room}`) });

  return (
    <div className="jr-stack">
      {home.members.map((m) => (
        <div key={m.uid} className="jr-glass jr-pad-md jr-stack">
          <h3><Users aria-hidden /> {m.name} {m.uid === me.uid && m.name !== "You" ? <em>You</em> : null}</h3>
          <p className="jr-sub">{m.email} · {m.role}</p>
          {manage && m.role !== "owner" ? (
            <>
              <div className="jr-chips">
                <button type="button" className="jr-btn" aria-pressed={m.all} onClick={() => void act({ action: "member.update", uid: m.uid, all: !m.all })}>Everything</button>
                {!m.all && m.role === "member" ? home.rooms.map((r) => (
                  <button key={r} type="button" className="jr-btn" aria-pressed={m.allow.includes(`room:${r}`)} onClick={() => share(m, r)}>{r}</button>
                )) : null}
              </div>
              <div className="jr-chips">
                {me.role === "owner" ? (
                  <button type="button" className="jr-btn" aria-pressed={m.role === "admin"} onClick={() => void act({ action: "member.update", uid: m.uid, role: m.role === "admin" ? "member" : "admin" })}>
                    Admin (can set things up)
                  </button>
                ) : null}
                <button type="button" className="jr-btn jr-danger" onClick={() => { if (window.confirm(`Remove ${m.name}? They lose control of this home right away.`)) void act({ action: "member.remove", uid: m.uid }); }}>
                  <Trash2 aria-hidden /> Remove
                </button>
              </div>
            </>
          ) : null}
        </div>
      ))}

      {manage ? (
        <div className="jr-glass jr-pad-md jr-stack">
          <h3>Invite someone</h3>
          <p className="jr-sub">They sign in with their own Google account. The link works once.</p>
          <div className="jr-chips">
            <button type="button" className="jr-btn" aria-pressed={all} onClick={() => setAll(true)}>Everything</button>
            {home.rooms.map((r) => (
              <button key={r} type="button" className="jr-btn" aria-pressed={!all && rooms.includes(r)} onClick={() => { setAll(false); setRooms((x) => toggle(x, r)); }}>{r} only</button>
            ))}
          </div>
          <button type="button" className="jr-btn jr-primary" data-primary onClick={async () => {
            const out = await act({ action: "invite.create", all, allow: rooms.map((r) => `room:${r}`) }, { quiet: true });
            if (!out) return;
            const url = `${window.location.origin}/apps/jarvis-remote?join=${out.code}`;
            setLink(url);
            void copy(remote, url, "Invite link");
          }}>
            <UserPlus aria-hidden /> Make an invite link
          </button>
          {link ? <input readOnly value={link} aria-label="Invite link" onFocus={(e) => e.target.select()} /> : null}
          {home.invites.map((i) => (
            <div key={i.code} className="jr-line">
              <p className="jr-sub">Unused invite from {new Date(i.createdAt).toLocaleDateString()}</p>
              <button type="button" className="jr-btn jr-danger" onClick={() => void act({ action: "invite.revoke", code: i.code })}>Cancel invite</button>
            </div>
          ))}
        </div>
      ) : null}

      {manage && home.log.length ? (
        <div className="jr-glass jr-pad-md">
          <h3>Who did what</h3>
          <ul className="jr-log">
            {home.log.slice(0, 20).map((l, i) => (
              <li key={i}><span>{new Date(l.at).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</span>{l.by}: {l.text}</li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

export function EnergyPanel({ remote }: { remote: Remote }) {
  const { view, act } = remote;
  const { home, energy, manage } = view!;
  const meters = home.devices.filter((d) => d.caps.includes("energy"));
  const month = meters.reduce((n, d) => n + (energy.month[d.id] ?? 0), 0);
  const [rate, setRate] = useState(String(home.rate));
  if (!meters.length) return <Empty icon={Zap} title="See what's costing money" text="Energy smart plugs (Kasa KP115, SwitchBot Plug Mini) report their power. Connect one and its use shows here." />;
  return (
    <div className="jr-stack">
      <div className="jr-glass jr-pad-md jr-total">
        <p className="jr-sub">Last 30 days, what was measured</p>
        <b>{month.toFixed(2)} kWh</b>
        <span>about {(month * home.rate).toFixed(2)} at {home.rate} per kWh</span>
      </div>
      {meters.map((d) => (
        <div key={d.id} className="jr-glass jr-pad-md jr-line">
          <div>
            <h3>{d.name}</h3>
            <p className="jr-sub">Now {d.state.watts ?? 0} W · today {(energy.day[d.id] ?? 0).toFixed(2)} kWh</p>
          </div>
          <p className="jr-price">{((energy.month[d.id] ?? 0) * home.rate).toFixed(2)}</p>
        </div>
      ))}
      {manage ? (
        <form className="jr-row" onSubmit={(e) => { e.preventDefault(); void act({ action: "settings", rate: Number(rate) }).then((r) => r && remote.tell("Price saved")); }}>
          <label>Your price per kWh<input inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value)} /></label>
          <button type="submit" className="jr-btn jr-primary" data-primary>Save price</button>
        </form>
      ) : null}
    </div>
  );
}

export function TilesPanel({ remote }: { remote: Remote }) {
  const { view, act } = remote;
  const { home } = view!;
  const [key, setKey] = useState("");
  const items = [
    ...[...home.scenes, ...home.presets].map((s) => ({ label: s.name, q: `s=${encodeURIComponent(s.id)}` })),
    ...home.devices.filter((d) => d.caps.includes("power")).map((d) => ({ label: `${d.name} on/off`, q: `d=${encodeURIComponent(d.id)}` })),
  ];
  return (
    <div className="jr-stack">
      <div className="jr-glass jr-pad-md">
        <h3>One tap from your phone’s home screen</h3>
        <ol className="jr-steps">
          <li>Copy a tile’s link below.</li>
          <li>iPhone: Shortcuts app › new shortcut › add “Get contents of URL” › paste.</li>
          <li>Tap the shortcut’s name › Add to Home Screen.</li>
        </ol>
        <p className="jr-sub">The link is private to you and only switches what you’re allowed to. Android: use any “HTTP shortcut” app with the same link.</p>
      </div>
      {!key ? (
        <button type="button" className="jr-btn jr-primary" data-primary onClick={() => void act({ action: "tile.key" }, { quiet: true }).then((r) => r && setKey(String(r.key)))}>
          <Zap aria-hidden /> Show my tile links
        </button>
      ) : (
        <>
          {items.map((i) => (
            <div key={i.q} className="jr-glass jr-pad-md jr-line">
              <h3>{i.label}</h3>
              <button type="button" className="jr-btn" onClick={() => void copy(remote, `${window.location.origin}/api/jarvis-remote/run?k=${key}&${i.q}`, "Tile link")}>
                <Copy aria-hidden /> Copy link
              </button>
            </div>
          ))}
          <button type="button" className="jr-btn jr-danger" onClick={() => { if (window.confirm("Make new links? Tiles you already made stop working.")) void act({ action: "tile.key", rotate: true }, { quiet: true }).then((r) => r && setKey(String(r.key))); }}>
            Cancel old links and make new ones
          </button>
        </>
      )}
    </div>
  );
}
