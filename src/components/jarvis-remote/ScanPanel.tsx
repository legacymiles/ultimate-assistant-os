"use client";

// Scan for nearby devices, connect brands, link the laptop, and point the camera.

import { Camera, Laptop, Link2, Radar, Router, Unlink } from "lucide-react";
import { createRef, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { AnimatedBeam } from "@/components/magicui/animated-beam";
import { findDumbThing, DUMB_THINGS } from "@/lib/jarvis-remote/addons";
import { call } from "@/lib/new-jarvis/bridge";
import type { Device } from "@/lib/jarvis-remote/types";
import { KIND_ICON, Picture, SpotlightCard } from "./parts";
import { smallPhoto, type Remote } from "./useRemote";

export function ScanPanel({ remote, onOpen, go }: { remote: Remote; onOpen: (id: string) => void; go: (tab: "connect") => void }) {
  const { view, act } = remote;
  const home = view!.home;
  const scanning = remote.busy === "scan" || home.jobs.some((j) => j.type === "scan" && (j.status === "waiting" || j.status === "taken"));
  const real = home.devices.filter((d) => d.via !== "demo");
  const shown = (real.length ? real : home.devices).slice(0, 6);
  const box = useRef<HTMLDivElement>(null);
  const hub = useRef<HTMLDivElement>(null);
  const ids = shown.map((d) => d.id).join(",");
  // eslint-disable-next-line react-hooks/exhaustive-deps -- one ref per shown device
  const ends = useMemo(() => shown.map(() => createRef<HTMLButtonElement>()), [ids]);
  const nothing = !home.helper.online && !Object.values(view!.connected).some(Boolean);

  return (
    <div className="jr-stack">
      <div className="jr-glass jr-scanner" ref={box} data-component="@magicui/animated-beam" data-standout="scan-beams">
        <div className="jr-hubnode" ref={hub} data-busy={scanning ? "" : undefined}>
          <Radar aria-hidden />
          <b>{scanning ? "Looking around…" : "Jarvis"}</b>
          <span>{home.lastScan ? `Last scan found ${home.lastScan.found}` : "Not scanned yet"}</span>
        </div>
        <div className="jr-ends">
          {shown.map((d, i) => {
            const Icon = KIND_ICON[d.kind];
            return (
              <button key={d.id} ref={ends[i]} type="button" className="jr-end" onClick={() => onOpen(d.id)}>
                <Icon aria-hidden />
                <span>{d.name}</span>
              </button>
            );
          })}
        </div>
        {shown.map((d, i) => (
          <AnimatedBeam
            key={d.id}
            containerRef={box}
            fromRef={hub}
            toRef={ends[i] as RefObject<HTMLElement | null>}
            duration={scanning ? 1.4 : 6}
            delay={i * 0.15}
            curvature={(i - shown.length / 2) * 14}
            pathColor="#7dd3fc"
            gradientStartColor="#22d3ee"
            gradientStopColor="#a78bfa"
          />
        ))}
      </div>

      {view!.manage ? (
        <div className="jr-chips">
          <button type="button" className="jr-btn jr-primary" data-primary disabled={scanning} onClick={async () => {
            const out = await act({ action: "scan" }, { key: "scan", quiet: true });
            if (!out) return;
            const notes = (out.notes as string[] | undefined) ?? [];
            if (notes.length) remote.tell(notes[0], true);
            else if (out.laptop) remote.tell("Your laptop is looking now. Results appear here.");
            else if (out.found) remote.tell(`Found ${out.found} from your brand accounts.`);
            else remote.tell("Nothing to search yet. Link your laptop or connect a brand first.", true);
          }}>
            <Radar aria-hidden /> {scanning ? "Scanning…" : "Scan for devices"}
          </button>
          {nothing ? (
            <button type="button" className="jr-btn" onClick={() => go("connect")}>
              <Link2 aria-hidden /> Connect a brand or my laptop first
            </button>
          ) : null}
        </div>
      ) : null}
      {home.lastScan?.notes?.map((n) => <p key={n} className="jr-hint">{n}</p>)}
      <p className="jr-sub">
        A web page can’t search your Wi-Fi by itself, so the search is done by your laptop helper and by the brand accounts you connect.
      </p>
    </div>
  );
}

export function CameraPanel({ remote, onOpen, onDumb }: { remote: Remote; onOpen: (id: string) => void; onDumb: (query: string) => void }) {
  const { view } = remote;
  const file = useRef<HTMLInputElement>(null);
  const [photo, setPhoto] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<{ thing: string; type: string; matches: string[] } | null>(null);
  const matched = (result?.matches ?? []).flatMap((id) => view!.home.devices.find((d) => d.id === id) ?? []);
  const dumb = result ? (DUMB_THINGS.find((d) => d.id === result.type) ?? findDumbThing(result.thing)) : null;

  async function look(f: File) {
    setError("");
    setResult(null);
    setBusy(true);
    try {
      const image = await smallPhoto(f, 768);
      setPhoto(image);
      const res = await fetch("/api/jarvis-remote/identify", { method: "POST", body: JSON.stringify({ image }) });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || "That didn't work. Pick from the list below.");
      setResult(body);
    } catch (e) {
      setError(e instanceof Error ? e.message : "That didn't work.");
    } finally {
      setBusy(false);
    }
  }

  const card = (d: Device, best: boolean) => (
    <SpotlightCard key={d.id} active={best}>
      <button type="button" className="jr-card-open" onClick={() => onOpen(d.id)}>
        <Picture d={d} />
        <b>{d.name}</b>
        <span>{best ? "Best match · " : ""}{d.brand} {d.model}</span>
      </button>
    </SpotlightCard>
  );

  return (
    <div className="jr-stack">
      <button type="button" className="jr-btn jr-primary" data-primary disabled={busy} onClick={() => file.current?.click()}>
        <Camera aria-hidden /> {busy ? "Looking…" : "Point the camera at it"}
      </button>
      <input ref={file} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void look(f); }} />
      {photo ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img className="jr-shot" src={photo} alt="What you pointed at" />
      ) : (
        <p className="jr-sub">Aim at the lamp, TV or fan. Jarvis highlights which of your devices it is. You still tap to confirm.</p>
      )}
      {error ? <p className="jr-hint" role="alert">{error}</p> : null}
      {result && matched.length ? (
        <>
          <p className="jr-sub">That looks like {result.thing || "one of these"}.</p>
          <div className="jr-grid">{matched.map((d, i) => card(d, i === 0))}</div>
        </>
      ) : null}
      {result && !matched.length ? (
        <div className="jr-glass jr-pad-md">
          <h3>{result.thing || "That"} isn’t connected yet</h3>
          <p className="jr-sub">{dumb ? `It can be made smart with a ${dumb.best.name}, ${dumb.best.price}.` : "Scan first, or see which add-on would work."}</p>
          <button type="button" className="jr-btn" onClick={() => onDumb(dumb?.label ?? result.thing)}>Show me what to buy</button>
        </div>
      ) : null}
      {error || (result && !matched.length) ? <div className="jr-grid">{view!.home.devices.filter((d) => !d.hidden).map((d) => card(d, false))}</div> : null}
    </div>
  );
}

const BRANDS = [
  { id: "switchbot", name: "SwitchBot", covers: "Plugs, curtains, bots, bulbs, and any infrared remote through a SwitchBot hub", how: "SwitchBot app › Profile › Preferences › tap App version 10 times › Developer options. Copy the token and the secret.", url: "https://github.com/OpenWonderLabs/SwitchBotAPI#getting-started", secret: true },
  { id: "govee", name: "Govee", covers: "Govee lights, strips and plugs", how: "Govee app › Profile › Settings › Apply for API key. It arrives by email.", url: "https://developer.govee.com/reference/apply-you-govee-api-key", secret: false },
  { id: "lifx", name: "LIFX", covers: "LIFX bulbs and strips", how: "Sign in at cloud.lifx.com › Settings › Generate new token.", url: "https://cloud.lifx.com/settings", secret: false },
] as const;

export function ConnectPanel({ remote }: { remote: Remote }) {
  const { view, act } = remote;
  const helper = view!.home.helper;
  const [local, setLocal] = useState<"checking" | "none" | "ready" | "linked" | "old">("checking");
  const [keys, setKeys] = useState<Record<string, { token: string; secret: string }>>({});

  useEffect(() => {
    call<{ linked: boolean }>("remote/status").then(
      (s) => setLocal(s.linked ? "linked" : "ready"),
      (e: { status?: number }) => setLocal(e?.status === 404 ? "old" : "none"),
    );
  }, []);

  // One main button per screen: the laptop link when this is that laptop, otherwise the first brand.
  const primaryBrand = local === "ready" || local === "linked" ? null : BRANDS.find((b) => !view!.connected[b.id])?.id;

  async function linkThisLaptop() {
    const out = await act({ action: "helper.key" }, { quiet: true });
    if (!out) return;
    try {
      await call("remote/link", { hub: window.location.origin, key: out.key });
      setLocal("linked");
      remote.tell("This laptop is linked. Press Scan for devices.");
    } catch (e) {
      remote.tell(e instanceof Error ? e.message : "The helper didn't accept the link.", true);
    }
  }

  return (
    <div className="jr-stack">
      <div className="jr-glass jr-pad-md">
        <h3><Laptop aria-hidden /> Your laptop (Wi-Fi devices)</h3>
        <p className="jr-sub">Finds and switches Roku, Sonos, Samsung TVs, Philips Hue, WiZ, Kasa and Yeelight while the laptop is on at home. Nothing on the internet can reach into your network: the laptop only asks Jarvis for work.</p>
        <p className="jr-status" data-on={helper.online ? "" : undefined}>
          <Router aria-hidden /> {helper.online ? `Online: ${helper.host || "laptop"}` : helper.ever ? "Laptop is off or asleep" : "No laptop linked yet"}
        </p>
        {local === "ready" || local === "linked" ? (
          <button type="button" className="jr-btn jr-primary" data-primary onClick={() => void linkThisLaptop()}>
            <Link2 aria-hidden /> {local === "linked" ? "Link this laptop again" : "Connect this laptop"}
          </button>
        ) : local === "old" ? (
          <p className="jr-hint">The helper on this laptop is an older copy. Update the code folder it runs from and restart it, then reload this page.</p>
        ) : local === "none" ? (
          <p className="jr-hint">To link it, open this page on the laptop that runs the Jarvis helper (tools/jarvis-bridge) and press Connect this laptop.</p>
        ) : null}
        {local === "linked" ? (
          <button type="button" className="jr-btn" onClick={() => void call("remote/unlink").then(() => setLocal("ready"))}>
            <Unlink aria-hidden /> Unlink this laptop
          </button>
        ) : null}
      </div>

      {BRANDS.map((b) => {
        const k = keys[b.id] ?? { token: "", secret: "" };
        const set = (patch: Partial<typeof k>) => setKeys((all) => ({ ...all, [b.id]: { ...k, ...patch } }));
        return (
          <div key={b.id} className="jr-glass jr-pad-md">
            <h3>{b.name}{view!.connected[b.id] ? <em>Connected</em> : null}</h3>
            <p className="jr-sub">{b.covers}. Works with the laptop off.</p>
            <p className="jr-sub">{b.how} <a href={b.url} target="_blank" rel="noreferrer">Open the {b.name} page</a></p>
            {view!.connected[b.id] ? (
              <button type="button" className="jr-btn jr-danger" onClick={() => { if (window.confirm(`Disconnect ${b.name}? Its devices leave this home.`)) void act({ action: "connect.remove", brand: b.id }); }}>
                <Unlink aria-hidden /> Disconnect {b.name}
              </button>
            ) : (
              <form className="jr-row" onSubmit={(e) => { e.preventDefault(); void act({ action: "connect.save", brand: b.id, ...k }, { key: b.id }).then((r) => r && remote.tell(`${b.name}: ${r.found} devices added`)); }}>
                <input type="password" autoComplete="off" value={k.token} onChange={(e) => set({ token: e.target.value })} placeholder={b.secret ? "Token" : "API key"} aria-label={`${b.name} ${b.secret ? "token" : "key"}`} />
                {b.secret ? <input type="password" autoComplete="off" value={k.secret} onChange={(e) => set({ secret: e.target.value })} placeholder="Secret" aria-label={`${b.name} secret`} /> : null}
                <button
                  type="submit"
                  className={primaryBrand === b.id ? "jr-btn jr-primary" : "jr-btn"}
                  data-primary={primaryBrand === b.id ? true : undefined}
                  disabled={remote.busy === b.id}
                >
                  <Link2 aria-hidden /> {remote.busy === b.id ? "Connecting…" : `Connect ${b.name}`}
                </button>
              </form>
            )}
          </div>
        );
      })}
      <p className="jr-sub">Not supported yet: Google/Nest, Chromecast, LG, Ecobee and Tuya / Smart Life.</p>
    </div>
  );
}
