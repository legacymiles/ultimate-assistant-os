"use client";

// ---------------------------------------------------------------------------
// Music Creator — the pieces every tool reuses.
//
// Deliberately small and unopinionated about layout. Each tool is supposed to
// look like the instrument it is, so what is shared here is the machinery that
// must behave identically everywhere — the take list, the progress bar, the
// reason a render is unavailable, the writing-assistant hook — and not the
// arrangement of the screen.
// ---------------------------------------------------------------------------

import { useCallback, useState } from "react";
import { Icon } from "../icons";
import { type WriteTask, downloadUrl, playUrl, write } from "@/lib/music-creator/client";
import type { Render, ServerState } from "@/lib/music-creator/types";
import type { Requirement, ToolDef } from "@/lib/music-creator/tools";
import { useStudio } from "./studio";

// ----- form fields ---------------------------------------------------------

export function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <label className="mc-field">
      <span className="mc-field-l">
        {label}
        {hint && <i>{hint}</i>}
      </span>
      {children}
    </label>
  );
}

export function Text({
  value,
  onChange,
  placeholder,
  rows,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  rows?: number;
}) {
  return rows ? (
    <textarea className="mc-input mc-area" rows={rows} value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
  ) : (
    <input className="mc-input" value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
  );
}

// ----- the writing assistant ----------------------------------------------

/**
 * Calls the writing route and remembers how the answer was produced.
 *
 * `engine` is surfaced by every caller: a local draft assembled from the user's
 * own words must never be mistaken for something a model wrote.
 */
export function useWriter() {
  const [busy, setBusy] = useState(false);
  const [engine, setEngine] = useState<"ai" | "local" | null>(null);
  const [warning, setWarning] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const run = useCallback(async (task: WriteTask, input: Record<string, unknown>) => {
    setBusy(true);
    setError(null);
    setWarning(null);
    try {
      const body = await write(task, input);
      setEngine((body.engine as "ai" | "local") ?? null);
      setWarning((body.warning as string) ?? null);
      return (body.result ?? {}) as Record<string, unknown>;
    } catch (err) {
      setError((err as Error).message);
      return null;
    } finally {
      setBusy(false);
    }
  }, []);

  return { run, busy, engine, warning, error };
}

export function WriterNote({ engine, warning, error }: { engine: "ai" | "local" | null; warning: string | null; error: string | null }) {
  if (error) return <p className="mc-note is-bad">{error}</p>;
  if (warning) return <p className="mc-note is-warn">{warning}</p>;
  if (engine === "ai") return <p className="mc-note">Written by the model. Edit anything — it is only a draft until you render it.</p>;
  return null;
}

// ----- server availability -------------------------------------------------

export function missingFor(tool: ToolDef, server: ServerState | null, pcUp = false): Requirement[] {
  return tool.requires.filter((req) => {
    if (req === "ai") return false; // the writing route degrades on its own
    // The music studio on the owner's PC (tools/music-local) sings songs too.
    if (req === "yue2" && pcUp) return false;
    // A sleeping RunPod pod is woken by the render itself (studio.watch).
    if (!server?.reachable) return !gpuWakeable(server);
    return !server.health?.engines?.[req]?.available;
  });
}

/** True when the server is down only because its RunPod pod is stopped. */
export function gpuWakeable(server: ServerState | null): boolean {
  return !!server && !server.reachable && !!server.pod?.managed && !server.pod.error && server.pod.status !== "TERMINATED";
}

const ENGINE_NAMES: Record<string, string> = {
  yue2: "YuE2",
  auk: "AuK",
  sheetsage: "SheetSage2",
};

/**
 * Why this tool cannot render right now, in the tool itself.
 *
 * Three different states with three different fixes, kept distinct because
 * "nothing configured", "configured but unreachable" and "reachable but that
 * model is not installed" need different things from the user.
 */
export function ServerNotice({ tool }: { tool: ToolDef }) {
  const { server, checkingServer, refreshServer, pcUp } = useStudio();
  const missing = missingFor(tool, server, pcUp);
  if (pcUp && !missing.length) {
    return (
      <div className="mc-notice">
        <div className="mc-notice-h">
          <Icon.Server width={14} height={14} />
          <strong>Your PC is making the songs — free</strong>
        </div>
        <p>Takes are recorded on your own card (ACE-Step 1.5 on WanGP) and play straight from your PC. After a take, tell the Producer below what to change.</p>
      </div>
    );
  }
  if (checkingServer) return null;
  if (gpuWakeable(server)) return <GpuAsleep />;
  if (!missing.length) return <GpuAwake />;

  const names = missing.map((m) => ENGINE_NAMES[m] ?? m).join(" and ");
  const noServer = !server?.reachable;

  return (
    <div className="mc-notice">
      <div className="mc-notice-h">
        <Icon.Server width={14} height={14} />
        <strong>{noServer ? "No GPU server" : `${names} is not installed on the server`}</strong>
        <button type="button" className="mc-btn mc-btn-s" onClick={refreshServer}>
          <Icon.Refresh width={12} height={12} /> Check again
        </button>
      </div>
      <p>
        {noServer
          ? `${server?.reason ?? "The music server has not been reached."} The music studio on your PC isn't answering either — start it with node tools/music-local/server.mjs.`
          : `The server answered, but ${names} is not available on it.`}
      </p>
      <p className="mc-notice-fix">
        {tool.offlineNote} Set up <code>tools/music-creator</code> on a 24 GB NVIDIA GPU and point{" "}
        <code>MUSIC_SERVER_URL</code> at it to render.
      </p>
    </div>
  );
}

/** The pod is stopped: say so, and that pressing Render wakes it. */
function GpuAsleep() {
  const { server, refreshServer } = useStudio();
  const [waking, setWaking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pod = server?.pod;
  const booting = pod?.status === "RUNNING" || pod?.status === "STARTING" || pod?.status === "PROVISIONING";

  async function wake() {
    setWaking(true);
    setError(null);
    try {
      const res = await fetch("/api/music-creator/gpu", { method: "POST" });
      const body = await res.json();
      if (body.error) setError(body.error);
      refreshServer();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setWaking(false);
    }
  }

  return (
    <div className="mc-notice is-sleep">
      <div className="mc-notice-h">
        <Icon.Server width={14} height={14} />
        <strong>{booting ? "GPU is starting up" : "GPU is asleep"}</strong>
        {!booting && (
          <button type="button" className="mc-btn mc-btn-s" onClick={wake} disabled={waking}>
            {waking ? "Waking…" : "Wake it now"}
          </button>
        )}
        <button type="button" className="mc-btn mc-btn-s" onClick={refreshServer}>
          <Icon.Refresh width={12} height={12} /> Check again
        </button>
      </div>
      <p>
        {booting
          ? "The pod is booting and the music server is loading. Renders queue as soon as it answers."
          : "Pressing Render wakes it automatically — the first render waits 3-8 minutes while it boots."}{" "}
        {pod?.gpu ? `${pod.gpu}` : "RunPod GPU"}
        {typeof pod?.costPerHour === "number" ? ` · ~$${pod.costPerHour.toFixed(2)}/hr while running` : ""} · it
        stops itself after 20 idle minutes.
      </p>
      {error && <p className="mc-note is-bad">{error}</p>}
    </div>
  );
}

/** One quiet line when the GPU is up, so "is it on?" never needs guessing. */
function GpuAwake() {
  const { server } = useStudio();
  const gpu = server?.health?.gpu;
  const idle = server?.health?.idle_stop;
  if (!server?.reachable) return null;
  return (
    <p className="mc-note mc-gpu-on">
      <span className="mc-dot" /> GPU online{gpu?.name ? ` · ${gpu.name}` : ""}
      {idle?.enabled ? ` · sleeps after ${idle.limit_minutes} idle min` : ""}
    </p>
  );
}

// ----- takes ---------------------------------------------------------------

export function RunBar() {
  const { running, cancelWatch } = useStudio();
  if (!running) return null;
  const pct = Math.round(Math.min(1, Math.max(0, running.progress)) * 100);
  return (
    <div className="mc-run">
      <div className="mc-run-h">
        <span className="mc-dot" />
        <strong>{running.label}</strong>
        <em>{running.stage}</em>
        <button type="button" className="mc-btn mc-btn-s" onClick={cancelWatch}>
          Stop watching
        </button>
      </div>
      <div className="mc-run-bar">
        <i style={{ width: `${pct || 6}%` }} className={pct ? "" : "is-idle"} />
      </div>
      <p className="mc-run-note">
        The GPU keeps working if you leave this page. Renders take minutes, not seconds.
      </p>
    </div>
  );
}

export function Takes({ renders, empty }: { renders: Render[]; empty?: string }) {
  const project = useOpenProjectId();
  if (!renders.length) return <p className="mc-empty">{empty ?? "No takes yet."}</p>;

  return (
    <ul className="mc-takes">
      {renders.map((r) => (
        <li key={r.id} className={`mc-take ${r.error ? "is-bad" : ""}`}>
          <div className="mc-take-h">
            <strong>{r.label}</strong>
            <span className="mc-take-kind">{r.kind}</span>
            <time>{new Date(r.created).toLocaleString()}</time>
          </div>
          {r.error ? (
            <p className="mc-take-err">{r.error}</p>
          ) : r.fileId || r.saved ? (
            <>
              <TakePlayer render={r} />
              <div className="mc-take-f">
                <TakeActions projectId={project} render={r} />
                {truncatedNote(r) && <span className="mc-take-warn">{truncatedNote(r)}</span>}
              </div>
            </>
          ) : (
            <p className="mc-take-err">The job finished without producing a file.</p>
          )}
        </li>
      ))}
    </ul>
  );
}

function useOpenProjectId(): string {
  const { view } = useStudio();
  return view.kind === "tool" ? view.projectId : "";
}

/**
 * A take's player. Plays the library copy, so it works with the GPU asleep.
 * `key` on the src means a take that gets saved mid-view swaps to the copy.
 */
export function TakePlayer({ render }: { render: Render }) {
  const src = playUrl(render);
  if (!src) return null;
  return <audio key={src} controls preload="none" src={src} />;
}

/** Download + whether the take is safe in the account's library. */
export function TakeActions({ projectId, render }: { projectId: string; render: Render }) {
  const { saving, saveTake, server } = useStudio();
  const href = downloadUrl(render);
  const busy = saving.has(render.id);
  return (
    <>
      {href && (
        <a className="mc-btn mc-btn-s" href={href} download>
          <Icon.Download width={12} height={12} /> Download
        </a>
      )}
      {render.saved ? (
        <span className="mc-saved is-ok">
          <Icon.Check width={11} height={11} /> saved to your account
        </span>
      ) : busy ? (
        <span className="mc-saved">
          {server?.reachable ? "saving to your account…" : "waking the GPU to save it (a few minutes)…"}
        </span>
      ) : (
        <>
          <button
            type="button"
            className="mc-btn mc-btn-s"
            onClick={() => void saveTake(projectId, render.id)}
            disabled={!projectId}
            title="Wakes the GPU if it is asleep, copies this take into your account, and it plays forever after"
          >
            <Icon.Upload width={12} height={12} /> Save to my account
          </button>
          <span className="mc-saved is-warn">{render.saveError ?? "only on the GPU — won't play while it sleeps"}</span>
        </>
      )}
    </>
  );
}

/**
 * YuE2 reports per-stage truncation flags. A truncated song still plays, so
 * saying nothing would let a cut-off ending pass for a finished one.
 */
function truncatedNote(render: Render): string | null {
  const truncated = render.meta?.truncated as Record<string, boolean> | undefined;
  if (!truncated) return null;
  const hit = Object.entries(truncated).filter(([, v]) => v).map(([k]) => k);
  return hit.length ? `Hit the token limit during ${hit.join(" and ")} — this take may end early.` : null;
}
