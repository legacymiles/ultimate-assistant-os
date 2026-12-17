"use client";

// Voice & samples, and the look book — the two things that teach the AI how a
// persona sounds and what it looks like.
//
// One sheet with two tabs rather than two more rail tabs: the persona workspace
// already has ten, and these two are read together ("here is who it is") far
// more often than apart.

import { useCallback, useEffect, useRef, useState } from "react";

import { Icon } from "../icons";
import { assetsByRole } from "@/lib/social-personas/profile";
import { cloneBrief, CLONE_FOLDER, cloneReadiness } from "@/lib/social-personas/voiceClone";
import { fileRequest } from "@/lib/studio-home/fileRequest";
import type { AssetRole, Persona, WritingSample } from "@/lib/social-personas/types";
import { Btn, inputCls } from "./bits";
import type { LoadedAsset, useProfile } from "./useProfile";

type Profile = ReturnType<typeof useProfile>;

const ROLE_LABELS: Record<AssetRole, string> = {
  character: "The person",
  location: "Places",
  object: "Things & props",
  style: "Look & style",
  inspiration: "Inspiration",
  music: "Music",
  footage: "Clips",
  ask: "Not filed yet",
};

/** The roles worth offering for a look-book picture, in the order they are used. */
const PICKABLE: AssetRole[] = ["character", "style", "location", "object", "footage", "inspiration"];

export function VoiceLookSheet({
  persona,
  profile,
  tab: initialTab,
  onClose,
}: {
  persona: Persona;
  profile: Profile;
  tab: "voice" | "look";
  onClose: () => void;
}) {
  const [tab, setTab] = useState(initialTab);

  // Escape closes, like every other sheet in the studio.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-[999] flex items-end justify-center sm:items-center sm:p-3" onMouseDown={onClose}>
      <div className="absolute inset-0 bg-black/60" />
      <div
        role="dialog"
        aria-label={tab === "voice" ? "Voice and samples" : "Look book"}
        className="ps-sheet relative flex max-h-[94dvh] w-full max-w-3xl flex-col overflow-hidden rounded-t-2xl border border-line bg-panel shadow-2xl sm:rounded-2xl"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <header className="flex items-center gap-1 border-b border-line px-2 py-2">
          <Tab on={tab === "voice"} onClick={() => setTab("voice")} icon={<Icon.Mic width={14} height={14} />} label="Voice & samples" />
          <Tab on={tab === "look"} onClick={() => setTab("look")} icon={<Icon.Image width={14} height={14} />} label="Look book" />
          <button onClick={onClose} aria-label="Close" className="ml-auto rounded-lg p-2 text-ink-faint hover:bg-panel-2 hover:text-ink">
            <Icon.Close width={16} height={16} />
          </button>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto p-3 sm:p-4">
          {profile.error && (
            <p role="status" className="mb-3 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-sm text-rose-200">
              {profile.error}{" "}
              <button onClick={profile.clearError} className="underline hover:no-underline">
                Dismiss
              </button>
            </p>
          )}
          {tab === "voice" ? <VoiceTab persona={persona} profile={profile} /> : <LookTab profile={profile} />}
        </div>
      </div>
    </div>
  );
}

function Tab({ on, onClick, icon, label }: { on: boolean; onClick: () => void; icon: React.ReactNode; label: string }) {
  return (
    <button
      onClick={onClick}
      aria-current={on}
      className={
        "inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm " +
        (on ? "bg-panel-2 font-medium text-ink" : "text-ink-muted hover:bg-panel-2 hover:text-ink")
      }
    >
      {icon}
      {label}
    </button>
  );
}

// --- voice ------------------------------------------------------------------

function VoiceTab({ persona, profile }: { persona: Persona; profile: Profile }) {
  const [text, setText] = useState("");
  const [label, setLabel] = useState<WritingSample["label"]>("on");
  const [saving, setSaving] = useState(false);

  const save = async () => {
    const t = text.trim();
    if (!t || saving) return;
    setSaving(true);
    const res = await profile.addSample(t, label);
    setSaving(false);
    if (!("error" in res)) setText("");
  };

  const notes = profile.assets.filter((a) => a.kind === "voice");

  return (
    <div className="space-y-5">
      <section>
        <h3 className="text-sm font-medium text-ink">Paste something it has written</h3>
        <p className="mt-0.5 text-xs text-ink-faint">
          One real caption teaches the voice better than a paragraph describing it. Keep the off-brand ones too — &ldquo;not like
          this&rdquo; is just as useful.
        </p>
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={4}
          placeholder={`A caption, a reply, a hook — however ${persona.name || "it"} actually talks.`}
          className={inputCls + " mt-2 resize-y"}
        />
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <div className="flex rounded-lg border border-line p-0.5">
            <LabelPick on={label === "on"} onClick={() => setLabel("on")}>
              Sounds like it
            </LabelPick>
            <LabelPick on={label === "off"} onClick={() => setLabel("off")}>
              Does NOT sound like it
            </LabelPick>
          </div>
          <Btn onClick={() => void save()} disabled={!text.trim() || saving}>
            {saving ? "Saving…" : "Save this sample"}
          </Btn>
        </div>
      </section>

      <section>
        <h3 className="text-sm font-medium text-ink">Voice notes</h3>
        <p className="mt-0.5 text-xs text-ink-faint">
          Record or upload how it should sound out loud. Kept as the source a cloned voice can be built from later — nothing is cloned
          until you ask for it.
        </p>
        <Recorder profile={profile} />
        {notes.length > 0 && (
          <ul className="mt-3 space-y-2">
            {notes.map((n) => (
              <li key={n.id} className="flex items-center gap-2 rounded-xl border border-line bg-panel-2 p-2">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm text-ink">{n.name || "Voice note"}</p>
                  {n.url && <audio controls preload="none" src={n.url} className="mt-1 h-8 w-full" />}
                  {n.transcript && <p className="mt-1 line-clamp-2 text-xs text-ink-faint">{n.transcript}</p>}
                  {/* A voice is a person: cloning needs the owner to say so,
                      per note, and it is never assumed from an upload. */}
                  <label className="mt-1 flex items-center gap-1.5 text-xs text-ink-muted">
                    <input
                      type="checkbox"
                      checked={n.use === "clone-source" || n.use === "clone"}
                      disabled={n.use === "clone"}
                      onChange={(e) => void profile.setAssetUse(n.id, e.target.checked ? "clone-source" : "reference")}
                    />
                    This voice may be cloned
                  </label>
                </div>
                <Remove onClick={() => void profile.removeAsset(n.id)} what="voice note" />
              </li>
            ))}
          </ul>
        )}
        <MakeTheVoice persona={persona} profile={profile} />
      </section>

      <section>
        <h3 className="text-sm font-medium text-ink">
          Samples <span className="tabular-nums text-ink-faint">{profile.samples.length}</span>
        </h3>
        {profile.loading ? (
          <p className="mt-2 text-sm text-ink-faint">Loading…</p>
        ) : profile.samples.length === 0 ? (
          <p className="mt-2 rounded-xl border border-dashed border-line px-3 py-4 text-center text-sm text-ink-faint">
            Nothing yet. Paste one caption above and every idea after it gets closer to the real voice.
          </p>
        ) : (
          <ul className="mt-2 space-y-2">
            {profile.samples.map((s) => (
              <li key={s.id} className="flex items-start gap-2 rounded-xl border border-line bg-panel-2 p-2.5">
                <span
                  className={
                    "mt-0.5 shrink-0 rounded-md px-1.5 py-0.5 text-[11px] " +
                    (s.label === "on" ? "bg-emerald-500/15 text-emerald-300" : "bg-rose-500/15 text-rose-300")
                  }
                >
                  {s.label === "on" ? "Sounds like it" : "Not like this"}
                </span>
                <p className="min-w-0 flex-1 whitespace-pre-wrap text-sm text-ink">{s.text}</p>
                <Remove onClick={() => void profile.removeSample(s.id)} what="sample" />
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

/**
 * Making this channel’s voice — on the owner’s own machine.
 *
 * The hub cannot clone a voice and says so plainly rather than offering a
 * button that would fail. What it CAN do is hand the PC a precise job (every
 * note’s storage key, local and free, where to put the result) and show where
 * that job has got to. The reading comes from `cloneReadiness`, which also
 * writes the brief — so the screen and the PC can never disagree about
 * whether this is possible yet.
 */
function MakeTheVoice({ persona, profile }: { persona: Persona; profile: Profile }) {
  const [asked, setAsked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const readiness = cloneReadiness(profile.assets, asked);

  return (
    <div className="mt-3 rounded-xl border border-line bg-panel-2 p-3">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <h4 className="text-sm font-medium text-ink">This channel’s voice</h4>
        {readiness.seconds > 0 && <span className="text-xs tabular-nums text-ink-faint">{readiness.seconds}s clonable</span>}
        {readiness.state === "ready" && (
          <Btn
            className="ml-auto"
            disabled={busy}
            onClick={() => {
              setBusy(true);
              setProblem("");
              void fileRequest(CLONE_FOLDER, cloneBrief(persona, readiness))
                .then(() => setAsked(true))
                .catch((e: unknown) => setProblem(e instanceof Error ? e.message : "In Queue didn’t take it."))
                .finally(() => setBusy(false));
            }}
          >
            {busy ? "Asking your PC…" : "Make it on my PC"}
          </Btn>
        )}
      </div>
      <p className="mt-1 text-xs text-ink-muted">{readiness.reading}</p>
      {problem && <p className="mt-1 text-xs text-amber-200">{problem}</p>}
      {readiness.state === "ready" && (
        <p className="mt-1 text-[11px] text-ink-faint">Made locally and free on your own machine — never a paid voice service.</p>
      )}
    </div>
  );
}

function LabelPick({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      aria-pressed={on}
      className={"rounded-md px-2.5 py-1.5 text-xs " + (on ? "bg-brand/20 font-medium text-ink" : "text-ink-muted hover:text-ink")}
    >
      {children}
    </button>
  );
}

/**
 * Record in the browser, or pick a file.
 *
 * Recording is offered first because the owner asked for "a option for voice
 * note upload" and the phone in their hand IS the microphone — but a file
 * picker stays, because a browser with no mic permission must not be a dead
 * end (R4).
 */
function Recorder({ profile }: { profile: Profile }) {
  const [state, setState] = useState<"idle" | "recording" | "saving">("idle");
  const [note, setNote] = useState("");
  const rec = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);

  const stop = useCallback(() => {
    rec.current?.stop();
    rec.current?.stream.getTracks().forEach((t) => t.stop());
    rec.current = null;
  }, []);

  useEffect(() => stop, [stop]);

  const start = async () => {
    setNote("");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mr = new MediaRecorder(stream);
      chunks.current = [];
      mr.ondataavailable = (e) => e.data.size && chunks.current.push(e.data);
      mr.onstop = async () => {
        const blob = new Blob(chunks.current, { type: mr.mimeType || "audio/webm" });
        if (!blob.size) {
          setState("idle");
          setNote("That recording came out empty — nothing was saved.");
          return;
        }
        setState("saving");
        const name = `voice-note-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-")}.webm`;
        const res = await profile.addAsset(new File([blob], name, { type: blob.type }), "voice", "character");
        setState("idle");
        setNote("error" in res && res.error ? res.error : "");
      };
      mr.start();
      rec.current = mr;
      setState("recording");
    } catch {
      setNote("This browser wouldn't give access to the microphone. You can still upload a file instead.");
    }
  };

  return (
    <div className="mt-2 flex flex-wrap items-center gap-2">
      {state === "recording" ? (
        <button
          onClick={stop}
          className="inline-flex items-center gap-2 rounded-lg border border-rose-500/50 bg-rose-500/10 px-3 py-2 text-sm text-rose-200"
        >
          <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-rose-400" />
          Stop and save
        </button>
      ) : (
        <button
          onClick={() => void start()}
          disabled={state === "saving"}
          className="inline-flex items-center gap-2 rounded-lg border border-line px-3 py-2 text-sm text-ink hover:border-brand disabled:opacity-60"
        >
          <Icon.Mic width={14} height={14} />
          {state === "saving" ? "Saving…" : "Record a voice note"}
        </button>
      )}
      <FilePick
        accept="audio/*"
        label="Upload audio"
        onPick={async (file) => {
          setState("saving");
          const res = await profile.addAsset(file, "voice", "character");
          setState("idle");
          setNote("error" in res && res.error ? res.error : "");
        }}
      />
      {note && <span className="text-xs text-amber-300">{note}</span>}
    </div>
  );
}

// --- look book --------------------------------------------------------------

function LookTab({ profile }: { profile: Profile }) {
  const [role, setRole] = useState<AssetRole>("character");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const groups = assetsByRole(profile.assets);

  return (
    <div className="space-y-4">
      <section>
        <h3 className="text-sm font-medium text-ink">Add a picture or clip</h3>
        <p className="mt-0.5 text-xs text-ink-faint">
          Filed under what it shows. These are the same reference roles Video Director Chat uses, so a look book can be handed straight to
          a production.
        </p>
        <div className="mt-2 flex flex-wrap gap-1">
          {PICKABLE.map((r) => (
            <button
              key={r}
              onClick={() => setRole(r)}
              aria-pressed={role === r}
              className={
                "rounded-lg px-2.5 py-1.5 text-xs " +
                (role === r ? "bg-brand/20 font-medium text-ink" : "bg-panel-2 text-ink-muted hover:text-ink")
              }
            >
              {ROLE_LABELS[r]}
            </button>
          ))}
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <FilePick
            accept="image/*,video/*"
            label={busy ? "Uploading…" : `Add to ${ROLE_LABELS[role].toLowerCase()}`}
            disabled={busy}
            onPick={async (file) => {
              setBusy(true);
              setNote("");
              const res = await profile.addAsset(file, file.type.startsWith("video") ? "video" : "image", role);
              setBusy(false);
              setNote("error" in res && res.error ? res.error : "");
            }}
          />
          {note && <span className="text-xs text-amber-300">{note}</span>}
        </div>
      </section>

      {profile.loading ? (
        <p className="text-sm text-ink-faint">Loading…</p>
      ) : groups.length === 0 ? (
        <p className="rounded-xl border border-dashed border-line px-3 py-6 text-center text-sm text-ink-faint">
          No pictures yet. Add one and every video made for this persona has something to match.
        </p>
      ) : (
        groups.map((g) => (
          <section key={g.role}>
            <h3 className="text-xs font-medium uppercase tracking-wider text-ink-faint">
              {ROLE_LABELS[g.role]} <span className="tabular-nums">{g.items.length}</span>
            </h3>
            <ul className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
              {g.items.map((a) => (
                <li key={a.id} className="group relative overflow-hidden rounded-xl border border-line bg-panel-2">
                  <Thumb asset={a} />
                  <div className="absolute inset-x-0 bottom-0 flex items-center gap-1 bg-gradient-to-t from-black/80 to-transparent p-1.5">
                    <span className="min-w-0 flex-1 truncate text-[11px] text-white/80">{a.name}</span>
                    <Remove onClick={() => void profile.removeAsset(a.id)} what="picture" />
                  </div>
                </li>
              ))}
            </ul>
          </section>
        ))
      )}
    </div>
  );
}

function Thumb({ asset }: { asset: LoadedAsset }) {
  if (!asset.url) {
    return <div className="flex aspect-square items-center justify-center text-xs text-ink-faint">No preview</div>;
  }
  if (asset.kind === "video") {
    return <video src={asset.url} muted playsInline preload="metadata" className="aspect-square w-full object-cover" />;
  }
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={asset.url} alt={asset.name || "Look-book picture"} loading="lazy" className="aspect-square w-full object-cover" />;
}

// --- shared bits --------------------------------------------------------------

function FilePick({
  accept,
  label,
  onPick,
  disabled,
}: {
  accept: string;
  label: string;
  onPick: (file: File) => void | Promise<void>;
  disabled?: boolean;
}) {
  const input = useRef<HTMLInputElement | null>(null);
  return (
    <>
      <button
        onClick={() => input.current?.click()}
        disabled={disabled}
        className="inline-flex items-center gap-2 rounded-lg border border-line px-3 py-2 text-sm text-ink hover:border-brand disabled:opacity-60"
      >
        <Icon.Upload width={14} height={14} />
        {label}
      </button>
      <input
        ref={input}
        type="file"
        accept={accept}
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          // Clearing the value is what makes picking the SAME file twice work.
          e.target.value = "";
          if (file) void onPick(file);
        }}
      />
    </>
  );
}

/** Two presses to delete, because one press deleting a file is how files vanish (D6). */
function Remove({ onClick, what }: { onClick: () => void; what: string }) {
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const t = setTimeout(() => setArmed(false), 4000);
    return () => clearTimeout(t);
  }, [armed]);

  if (armed) {
    return (
      <button onClick={onClick} className="shrink-0 rounded-md bg-rose-500/20 px-2 py-1 text-[11px] text-rose-200">
        Delete it
      </button>
    );
  }
  return (
    <button
      onClick={() => setArmed(true)}
      aria-label={`Remove this ${what}`}
      className="shrink-0 rounded-md p-1.5 text-ink-faint hover:bg-panel hover:text-rose-300"
    >
      <Icon.Trash width={13} height={13} />
    </button>
  );
}
