"use client";

// Jarvis Remote: one remote for the things around you.

import {
  CalendarClock, Camera, LayoutGrid, Link2, Mic, Radar, Send, Sparkles, Square, Users, Wand2, Zap, type LucideIcon,
} from "lucide-react";
import { AnimatePresence, motion, MotionConfig } from "motion/react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useDictation } from "@/lib/new-jarvis/useDictation";
import { signInWithGoogle } from "@/lib/auth/google";
import { byRoom } from "@/lib/jarvis-remote/engine";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { DeviceRemote } from "./DeviceRemote";
import { DumbPanel, EnergyPanel, HouseholdPanel, ScenesPanel, SchedulesPanel, TilesPanel } from "./Panels";
import { Empty, Picture, PowerButton, SpotlightCard } from "./parts";
import { CameraPanel, ConnectPanel, ScanPanel } from "./ScanPanel";
import { useRemote } from "./useRemote";
import "./remote.css";

type Tab = "devices" | "scan" | "camera" | "scenes" | "schedules" | "smart" | "household" | "energy" | "tiles" | "connect";

const RAIL: { id: Tab; icon: LucideIcon; label: string; line: string; manage?: boolean }[] = [
  { id: "devices", icon: LayoutGrid, label: "Devices", line: "Room by room" },
  { id: "scan", icon: Radar, label: "Scan", line: "Find new things", manage: true },
  { id: "camera", icon: Camera, label: "Camera", line: "Point to pick" },
  { id: "scenes", icon: Sparkles, label: "Scenes", line: "Many at once" },
  { id: "schedules", icon: CalendarClock, label: "Schedules", line: "Runs by itself", manage: true },
  { id: "smart", icon: Wand2, label: "Make it smart", line: "For dumb things" },
  { id: "household", icon: Users, label: "Household", line: "Who can use it" },
  { id: "energy", icon: Zap, label: "Energy", line: "What it costs" },
  { id: "tiles", icon: Square, label: "Tiles", line: "Phone shortcuts" },
  { id: "connect", icon: Link2, label: "Connect", line: "Link devices", manage: true },
];

// Springs and slides stand still for anyone who asked their device for less motion.
export function JarvisRemoteApp() {
  return (
    <MotionConfig reducedMotion="user">
      <Remote />
    </MotionConfig>
  );
}

function Remote() {
  const remote = useRemote();
  const { view, load, toast, act, tell, refresh } = remote;
  const [tab, setTab] = useState<Tab>("devices");
  const [open, setOpen] = useState<string | null>(null);
  const [line, setLine] = useState("");
  const [dumb, setDumb] = useState("");
  const [join, setJoin] = useState("");
  const mic = useDictation(() => line, setLine);
  const close = useCallback(() => setOpen(null), []);
  // On a phone the rail fills the first screen, so picking a tab brings what it
  // opened into view; otherwise the press looks like it did nothing.
  const content = useRef<HTMLDivElement>(null);
  const first = useRef(true);
  useEffect(() => {
    if (first.current && tab === "devices") return;
    first.current = false;
    const el = content.current;
    if (el && el.getBoundingClientRect().top > window.innerHeight * 0.6) el.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [tab]);

  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    setJoin(q.get("join") ?? "");
    const t = q.get("tab");
    if (RAIL.some((r) => r.id === t)) setTab(t as Tab);
  }, []);

  async function acceptInvite() {
    const out = await act({ action: "join", code: join }, { quiet: true });
    if (!out) return;
    setJoin("");
    window.history.replaceState(null, "", "/apps/jarvis-remote");
    await refresh();
    tell("You’re in");
  }

  const toastView = (
    <AnimatePresence>
      {toast ? (
        <motion.div key={toast.at} className="jr-toast" data-bad={toast.bad ? "" : undefined} role={toast.bad ? "alert" : "status"} initial={{ y: 20, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ opacity: 0 }}>
          {toast.text}
        </motion.div>
      ) : null}
    </AnimatePresence>
  );

  if (load.state !== "ready" || !view) {
    return (
      <div className="jr" data-rail="remote-gate">
        <div className="jr-gate jr-glass">
          <h1>Jarvis Remote</h1>
          {load.state === "loading" ? <p className="jr-sub">Finding your home…</p> : null}
          {load.state === "signed-out" ? (
            <>
              <p>One remote for the lights, TVs, fans and plugs at home. Sign in to use yours.</p>
              <button type="button" className="jr-btn jr-primary" data-primary onClick={async () => {
                const sb = getSupabaseBrowserClient();
                if (!sb) return tell("Sign-in isn't set up on this copy.", true);
                await signInWithGoogle(sb, window.location.pathname + window.location.search).catch((e: Error) => tell(e.message, true));
              }}>
                Sign in with Google
              </button>
            </>
          ) : null}
          {load.state === "no-home" || load.state === "error" ? <p>{load.message}</p> : null}
          {load.state === "no-home" && join ? (
            <button type="button" className="jr-btn jr-primary" data-primary onClick={() => void acceptInvite()}>Join this home</button>
          ) : null}
          {load.state === "error" ? <button type="button" className="jr-btn" onClick={() => void refresh()}>Try again</button> : null}
        </div>
        {toastView}
      </div>
    );
  }

  const { home, manage } = view;
  const groups = byRoom(home.devices.filter((d) => !d.hidden), home.rooms);
  const hidden = home.devices.filter((d) => d.hidden);
  const onCount = home.devices.filter((d) => d.state.on && !d.hidden).length;
  const opened = home.devices.find((d) => d.id === open);
  const rail = RAIL.filter((r) => manage || !r.manage);
  const here = RAIL.find((r) => r.id === tab)!;

  return (
    <div className="jr">
      <header className="jr-head">
        <div>
          <p className="jr-kicker">{home.name}</p>
          <h1>{tab === "devices" ? (onCount ? `${onCount} thing${onCount === 1 ? "" : "s"} on` : "Everything’s off") : here.label}</h1>
        </div>
        <form
          className="jr-say jr-glass"
          onSubmit={(e) => {
            e.preventDefault();
            if (line.trim()) void act({ action: "say", text: line }, { key: "say" }).then((r) => r && setLine(""));
          }}
        >
          <input value={line} onChange={(e) => setLine(e.target.value)} placeholder="Turn off the living room lights" aria-label="Tell Jarvis what to switch" />
          {mic.supported ? (
            <button type="button" className="jr-btn" aria-pressed={mic.on} onClick={mic.toggle}>
              <Mic aria-hidden /> {mic.on ? "Stop" : "Speak"}
            </button>
          ) : null}
          <button type="submit" className="jr-btn" disabled={remote.busy === "say"}>
            <Send aria-hidden /> Do it
          </button>
        </form>
      </header>

      <nav className="jr-rail" data-rail="remote" aria-label="What this remote does">
        {rail.map((r) => (
          <button key={r.id} type="button" className="jr-tab" aria-current={tab === r.id ? "page" : undefined} onClick={() => setTab(r.id)}>
            <r.icon aria-hidden />
            <b>{r.label}</b>
            <span>{r.line}</span>
          </button>
        ))}
      </nav>

      {join ? (
        <div className="jr-banner jr-glass">
          <p>You have an invite to another home.</p>
          <button type="button" className="jr-btn" onClick={() => void acceptInvite()}>Join it</button>
        </div>
      ) : null}
      {view.demo ? (
        <div className="jr-banner jr-glass">
          <p>This is a practice home. Nothing real switches yet.</p>
          {manage ? <button type="button" className="jr-btn" onClick={() => setTab("connect")}><Link2 aria-hidden /> Connect my devices</button> : null}
        </div>
      ) : null}

      <div ref={content} />
      <motion.div key={tab} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ type: "spring", stiffness: 260, damping: 28 }}>
        {tab === "devices" ? (
          <div className="jr-stack" data-standout="rooms">
            {groups.length ? (
              <>
                <div className="jr-chips">
                  <button type="button" className="jr-btn jr-primary" data-primary onClick={() => {
                    const all = [...home.scenes, ...home.presets].find((s) => s.name === "All off");
                    if (all) void act({ action: "scene.run", id: all.id }).then((r) => r && tell("Everything’s off"));
                    else tell("There's nothing here that can switch off.", true);
                  }}>
                    Turn everything off
                  </button>
                </div>
                {groups.map((g) => (
                  <section key={g.room} aria-label={g.room}>
                    <h2>{g.room}</h2>
                    <div className="jr-grid">
                      {g.devices.map((d) => (
                        <SpotlightCard key={d.id} active={Boolean(d.state.on)}>
                          <button type="button" className="jr-card-open" onClick={() => setOpen(d.id)}>
                            <Picture d={d} />
                            <b>{d.name}</b>
                            <span>
                              {d.brand === "Practice" ? d.model : `${d.brand} ${d.model}`}
                              {!d.online ? " · Not answering" : d.caps.includes("temp") && d.state.temp ? ` · ${d.state.temp}°` : d.state.on && d.state.brightness ? ` · ${d.state.brightness}%` : ""}
                            </span>
                          </button>
                          <div className="jr-card-actions">
                            {d.caps.includes("power") ? <PowerButton d={d} onPress={() => void remote.command(d.id, { action: "power", value: !d.state.on })} /> : null}
                            <button type="button" className="jr-btn" onClick={() => setOpen(d.id)}>Open remote</button>
                          </div>
                        </SpotlightCard>
                      ))}
                    </div>
                  </section>
                ))}
              </>
            ) : (
              <Empty icon={Radar} title="No devices yet" text={manage ? "Scan to find the lights, TVs and plugs around you." : "Nothing has been shared with you yet. Ask the home's owner."}>
                {manage ? <button type="button" className="jr-btn jr-primary" data-primary onClick={() => setTab("scan")}><Radar aria-hidden /> Scan for devices</button> : null}
              </Empty>
            )}
            {manage && hidden.length ? (
              <section>
                <h2>Hidden</h2>
                <div className="jr-chips">{hidden.map((d) => <button key={d.id} type="button" className="jr-btn" onClick={() => setOpen(d.id)}>{d.name}</button>)}</div>
              </section>
            ) : null}
          </div>
        ) : tab === "scan" ? (
          <ScanPanel remote={remote} onOpen={setOpen} go={setTab} />
        ) : tab === "camera" ? (
          <CameraPanel remote={remote} onOpen={setOpen} onDumb={(q) => { setDumb(q); setTab("smart"); }} />
        ) : tab === "scenes" ? (
          <ScenesPanel remote={remote} />
        ) : tab === "schedules" ? (
          <SchedulesPanel remote={remote} />
        ) : tab === "smart" ? (
          <DumbPanel query={dumb} setQuery={setDumb} onConnect={() => setTab(manage ? "connect" : "devices")} />
        ) : tab === "household" ? (
          <HouseholdPanel remote={remote} />
        ) : tab === "energy" ? (
          <EnergyPanel remote={remote} />
        ) : tab === "tiles" ? (
          <TilesPanel remote={remote} />
        ) : (
          <ConnectPanel remote={remote} />
        )}
      </motion.div>

      {opened ? <DeviceRemote d={opened} remote={remote} onClose={close} /> : null}
      {toastView}
    </div>
  );
}
