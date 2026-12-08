"use client";

// ---------------------------------------------------------------------------
// The fourth agent's own furniture: the credit meter, the camera and screen
// controls, the photo it wears, and the Google setup box.
//
// It is a separate component because this agent is a different animal. The
// other three cost nothing and are given their words by the hub's brain.
// Gemini thinks for itself and Google bills it by the minute — so this is the
// only screen in the app with a running cost on it, and the meter is not
// decoration: it is the thing that justifies the agent being here at all.
//
// Honesty rules, from the owner's own brief:
//   * Estimated cost is labelled estimated. Google's per-minute rates are
//     published; what this session actually used is measured here, not read
//     back from Google, so it is an estimate and says so.
//   * A custom face is allowlisted by Google. When they refuse it, this says
//     so and does NOT quietly fall back to a stock face.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useRef, useState } from "react";
import {
  CircleAlert,
  ImagePlus,
  Loader2,
  MonitorUp,
  Radio,
  Square,
  Video,
  VideoOff,
} from "lucide-react";

import { AnimatedCircularProgressBar } from "@/components/magicui/animated-circular-progress-bar";
import { NumberTicker } from "@/components/magicui/number-ticker";
import {
  capLine,
  checkFace,
  costOf,
  faceRulesLine,
  geminiBlockerText,
  limitLine,
  limitState,
  money,
  perHour,
  planLineGemini,
} from "@/lib/realtime-agent/gemini";
import type { GeminiFace } from "@/lib/realtime-agent/useGeminiLive";

const KEY_URL = "/api/realtime-agent/gemini/key";

export interface SessionRecord {
  at: number;
  seconds: number;
  cost: number;
}

/** The meter. Shown while he is live and after, because "what did that cost" is asked after. */
export function GeminiMeter({
  live,
  past,
  limit,
  onLimit,
}: {
  live: Metered;
  past: SessionRecord[];
  limit: number | null;
  onLimit: (n: number | null) => void;
}) {
  const now = costOf(live.usage);
  const today = past
    .filter((p) => new Date(p.at).toDateString() === new Date().toDateString())
    .reduce((n, p) => n + p.cost, 0);
  const ever = past.reduce((n, p) => n + p.cost, 0);
  const hour = perHour(live.usage, live.elapsed);
  const state = limitState(now, limit);

  // What the ring measures, in order of what you actually want to watch:
  // your own limit if you set one, else the session Google will end for you,
  // else nothing worth drawing a ring around.
  const ring = limit
    ? { value: now, max: limit, label: money(now), title: `${money(now)} of your ${money(limit)} limit` }
    : live.state === "live"
      ? {
          value: Math.max(0, live.elapsed),
          max: Math.max(1, live.elapsed + live.leftSec),
          label: `${Math.ceil(live.leftSec)}s`,
          title: `${Math.ceil(live.leftSec)} seconds before Google ends this session`,
        }
      : null;

  return (
    <section className="rta-meter" data-limit={state} aria-live="polite">
      {ring && (
        <AnimatedCircularProgressBar
          className="rta-meter-ring"
          value={ring.value}
          max={ring.max}
          label={ring.label}
          title={ring.title}
          gaugePrimaryColor={state === "over" || state === "near" ? "#f0c66b" : "#6ea8ff"}
          gaugeSecondaryColor="rgba(255,255,255,0.09)"
          dataComponent="@magicui/animated-circular-progress-bar"
        />
      )}
      <div className="rta-free-cell">
        <div className="rta-free-label">This session, estimated</div>
        <div className="rta-free-figure">
          <span className="rta-meter-dollar">$</span>
          <NumberTicker value={Number(now.toFixed(4))} decimalPlaces={4} data-component="@magicui/number-ticker" />
        </div>
      </div>
      <div className="rta-free-cell">
        <div className="rta-free-label">An hour at this rate</div>
        <div className="rta-free-fact rta-free-count">{money(hour)}</div>
      </div>
      <div className="rta-free-cell">
        <div className="rta-free-label">Today</div>
        <div className="rta-free-fact rta-free-count">{money(today + now)}</div>
      </div>
      <div className="rta-free-cell">
        <div className="rta-free-label">All sessions</div>
        <div className="rta-free-fact rta-free-count">{money(ever + now)}</div>
      </div>
      {live.state === "live" && (
        <div className="rta-free-cell">
          <div className="rta-free-label">Google ends it in</div>
          <div className="rta-free-fact rta-free-count">{Math.ceil(live.leftSec)}s</div>
        </div>
      )}
      <span className="rta-free-spacer" />
      <label className="rta-meter-limit">
        <span className="rta-free-label">Stop at</span>
        <span className="rta-meter-field">
          $
          <input
            type="number"
            min="0"
            step="0.25"
            inputMode="decimal"
            value={limit ?? ""}
            placeholder="no limit"
            aria-label="Stop the session at this many dollars"
            onChange={(e) => {
              const n = Number(e.target.value);
              onLimit(e.target.value === "" || !Number.isFinite(n) || n <= 0 ? null : n);
            }}
          />
        </span>
      </label>
      <p className="rta-meter-note">
        {state !== "off" ? `${limitLine(state, now, limit)} ` : ""}
        These are estimates from Google&rsquo;s published per-minute rates, counted here — not billed figures read
        back from Google. Your Google Cloud bill is the real one.
      </p>
    </section>
  );
}

/**
 * Just the parts these controls and the meter actually touch.
 *
 * Narrowed on Dec 8 2026 so the fifth agent can use the same furniture: its
 * hook (useCombo) has its own type, and the alternative was a second set of
 * camera and screen buttons that would drift from these within a month.
 */
export interface Metered {
  state: string;
  usage: GeminiFace["usage"];
  elapsed: number;
  leftSec: number;
}

export interface FeedControls {
  feed: "none" | "camera" | "screen";
  setFeed: (f: "none" | "camera" | "screen") => void;
  stop: (why?: string) => void;
}

/** Camera, screen and ending it. Each one labelled; none of them an icon alone.
 *
 *  `capText` is for the combo agent, whose cap is Anam's three minutes rather
 *  than Google's ten — saying Google's there would promise time that agent has
 *  not got. */
export function GeminiControls({ live, capText }: { live: FeedControls; capText?: string }) {
  return (
    <div className="rta-gem-acts">
      <button
        className="rta-btn"
        data-on={live.feed === "camera"}
        onClick={() => live.setFeed(live.feed === "camera" ? "none" : "camera")}
      >
        {live.feed === "camera" ? <VideoOff size={17} aria-hidden /> : <Video size={17} aria-hidden />}
        {live.feed === "camera" ? "Stop the camera" : "Show him the camera"}
      </button>
      <button
        className="rta-btn"
        data-on={live.feed === "screen"}
        onClick={() => live.setFeed(live.feed === "screen" ? "none" : "screen")}
      >
        <MonitorUp size={17} aria-hidden />
        {live.feed === "screen" ? "Stop sharing" : "Share my screen"}
      </button>
      <button className="rta-btn" data-kind="stop" onClick={() => live.stop()}>
        <Square size={17} aria-hidden /> End the session
      </button>
      <span className="rta-gem-cap">{capText ?? capLine(live.feed !== "none")}</span>
    </div>
  );
}

/**
 * The start screen: pick the face, then go. The photo is read in the browser
 * so its size can be checked against Google's minimum before anything is sent
 * — a 400px photo refused here beats a session that closes with code 1008.
 */
export function GeminiStart({
  live,
  dropped,
  onTook,
}: {
  live: GeminiFace;
  /** A photo dropped on the page, handed down rather than re-picked here. */
  dropped?: File | null;
  onTook?: () => void;
}) {
  const [face, setFace] = useState<{ data: string; mime: string; url: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement | null>(null);

  const pick = useCallback(async (file: File) => {
    setError(null);
    const px = await new Promise<{ w: number; h: number } | undefined>((done) => {
      const img = new Image();
      const url = URL.createObjectURL(file);
      img.onload = () => {
        URL.revokeObjectURL(url);
        done({ w: img.naturalWidth, h: img.naturalHeight });
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        done(undefined);
      };
      img.src = url;
    });
    const wrong = checkFace({ type: file.type, size: file.size }, px);
    if (wrong) {
      setError(wrong);
      return;
    }
    const data = await new Promise<string>((done) => {
      const r = new FileReader();
      r.onload = () => done(String(r.result).split(",")[1] ?? "");
      r.readAsDataURL(file);
    });
    setFace({ data, mime: file.type, url: URL.createObjectURL(file) });
  }, []);

  // Dropping a photo on the page is the same as choosing one here.
  const took = useRef<File | null>(null);
  useEffect(() => {
    if (!dropped || took.current === dropped) return;
    took.current = dropped;
    void pick(dropped);
    onTook?.();
  }, [dropped, pick, onTook]);

  // The preview is a handle on memory; letting it go is this component's job.
  const url = useRef<string | null>(null);
  useEffect(() => {
    url.current = face?.url ?? null;
  }, [face]);
  useEffect(() => () => {
    if (url.current) URL.revokeObjectURL(url.current);
  }, []);

  return (
    <div className="rta-faces">
      <div className="rta-faces-main">
        <div className="rta-face-preview" data-has={Boolean(face)}>
          {face ? (
            // eslint-disable-next-line @next/next/no-img-element -- a blob URL of the owner's own photo
            <img src={face.url} alt="The photo he'll wear this session" />
          ) : (
            <ImagePlus size={28} aria-hidden />
          )}
        </div>
        <div className="rta-face-words">
          <h3 className="rta-face-title">{face ? "He'll wear your photo" : "Give him a face"}</h3>
          <p className="rta-face-line">
            {face
              ? "Google builds the talking face from this photo when the session opens. Custom faces are allowlisted — if your project hasn't got that access yet, Google refuses it and this says so rather than swapping in a stranger."
              : faceRulesLine()}
          </p>
          <div className="rta-face-acts">
            <button className="rta-btn" data-kind="strong" onClick={() => input.current?.click()}>
              <ImagePlus size={17} aria-hidden /> {face ? "Use a different photo" : "Upload a photo"}
            </button>
            {face && (
              <button className="rta-btn" onClick={() => setFace(null)}>
                Use Google&rsquo;s built-in face
              </button>
            )}
          </div>
          <input
            ref={input}
            type="file"
            accept="image/png,image/jpeg"
            className="rta-face-file"
            aria-label="Choose a photo for the Gemini avatar"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) void pick(f);
            }}
          />
        </div>
      </div>

      {error && (
        <p className="rta-face-error" role="alert">
          <CircleAlert size={16} aria-hidden /> {error}
        </p>
      )}

      <p className="rta-face-line rta-gem-plan">{planLineGemini()}</p>
      <span className="rta-empty-fix">
        <button
          className="rta-btn"
          data-kind="primary"
          data-primary
          onClick={() => live.start(face ? { data: face.data, mime: face.mime } : null)}
        >
          {live.state === "connecting" ? (
            <Loader2 size={17} className="rta-spin" aria-hidden />
          ) : (
            <Radio size={17} aria-hidden />
          )}
          {live.state === "connecting" ? "Connecting" : "Start Gemini Live"}
        </button>
      </span>
    </div>
  );
}

/** Pasting Google's service-account JSON, the same one-way door as the Anam key. */
export function GeminiSetup({ blocker, onSaved }: { blocker: string | null; onSaved: () => void }) {
  const [json, setJson] = useState("");
  const [proj, setProj] = useState("");
  const [region, setRegion] = useState("us-central1");
  const [regions, setRegions] = useState<string[]>(["us-central1"]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void fetch(KEY_URL)
      .then((r) => r.json())
      .then((v: { regions?: string[]; project?: string; region?: string }) => {
        if (v.regions?.length) setRegions(v.regions);
        if (v.project) setProj(v.project);
        if (v.region) setRegion(v.region);
      })
      .catch(() => undefined);
  }, []);

  const save = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(KEY_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ serviceAccount: json, project: proj, region }),
      });
      const body = (await res.json().catch(() => ({}))) as { error?: string; warn?: string };
      if (!res.ok) {
        setError(body.error || "Those credentials couldn't be saved.");
        return;
      }
      // Let go of the private key the moment it is saved.
      setJson("");
      if (body.warn) setError(body.warn);
      else onSaved();
    } catch {
      setError("Couldn't save those credentials. Check the connection and try again.");
    } finally {
      setBusy(false);
    }
  }, [json, onSaved, proj, region]);

  return (
    <div className="rta-key">
      <p className="rta-empty-line">{geminiBlockerText(blocker as never)}</p>
      <label className="rta-key-label" htmlFor="gem-sa">
        Paste your Google service-account JSON
      </label>
      <textarea
        id="gem-sa"
        className="rta-key-input rta-key-area"
        rows={4}
        value={json}
        spellCheck={false}
        placeholder='{ "type": "service_account", "project_id": … }'
        onChange={(e) => {
          setJson(e.target.value);
          setError(null);
        }}
      />
      <div className="rta-key-row rta-gem-row">
        <label className="rta-gem-field">
          <span className="rta-free-label">Project id</span>
          <input
            className="rta-key-input"
            value={proj}
            placeholder="my-project-123"
            onChange={(e) => setProj(e.target.value)}
          />
        </label>
        <label className="rta-gem-field">
          <span className="rta-free-label">Region</span>
          <select className="rta-key-input" value={region} onChange={(e) => setRegion(e.target.value)}>
            {regions.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
        </label>
        <button
          className="rta-btn"
          data-kind="primary"
          data-primary
          disabled={busy || !json.trim()}
          onClick={() => void save()}
        >
          {busy ? <Loader2 size={17} className="rta-spin" aria-hidden /> : null}
          {busy ? "Saving" : "Save and connect"}
        </button>
      </div>
      {error ? (
        <p className="rta-key-error" role="alert">
          <CircleAlert size={16} aria-hidden /> {error}
        </p>
      ) : (
        <p className="rta-key-note">
          Google Cloud → IAM &amp; Admin → Service Accounts → Keys → Add key → JSON. The account needs the{" "}
          <b>Vertex AI User</b> role. It&rsquo;s kept on the server and never comes back to this page.
        </p>
      )}
    </div>
  );
}
