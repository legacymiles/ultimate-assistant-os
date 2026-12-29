"use client";

// ---------------------------------------------------------------------------
// "Your videos" — the one place the owner's own clips go in, on both screens:
// the Create chat and Director mode. Many at once, by drop or by picker; each
// is copied to the owner's PC (the studio bridge keeps the file, the page keeps
// its id, name, length, a small frame and how busy it is). Then the editor cuts,
// trims and rearranges them to the song in the VFX editing style.
//
// Nothing here ever fails silently: a clip that did not copy stays in the tray
// with what went wrong and a Retry button, and the failure is logged.
// ---------------------------------------------------------------------------

import { useCallback, useRef, useState } from "react";
import { reportCaught } from "@/lib/site-errors/client";
import { bridgeState, BRIDGE_HELP } from "@/lib/seedance/create/bridge";
import { uploadClip } from "@/lib/seedance/create/timeline.client";
import { clipsLine } from "@/lib/seedance/create/yourVideos";
import type { UserClip } from "@/lib/seedance/types";
import "./your-videos.css";

/** What a picker / drop counts as video. */
export const VIDEO_ACCEPT = "video/*,.mp4,.mov,.m4v,.webm,.mkv,.avi";
export const isVideoFile = (f: File) => f.type.startsWith("video/") || /\.(mp4|mov|m4v|webm|mkv|avi)$/i.test(f.name);

interface Pending {
  key: string;
  file: File;
  progress: number;
  error?: string;
}

/** Phone and AI-tool files share a long start and differ at the end, so the end is the part that stays. */
export function shortName(name: string, max = 18): string {
  const base = name.replace(/\.[a-z0-9]{2,4}$/i, "");
  return base.length <= max ? base : `${base.slice(0, 5)}…${base.slice(-(max - 6))}`;
}

const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;

/**
 * The upload queue, as a hook, so a screen can feed it files from its own drop
 * zone (the chat box, the whole page) as well as from the tray's button.
 */
export function useVideoUploads(onAdded: (clips: UserClip[]) => void) {
  const [pending, setPending] = useState<Pending[]>([]);
  const [problem, setProblem] = useState("");
  const running = useRef(0);

  const one = useCallback(
    async (p: Pending) => {
      try {
        const clip = await uploadClip(p.file, (progress) => setPending((list) => list.map((x) => (x.key === p.key ? { ...x, progress } : x))));
        setPending((list) => list.filter((x) => x.key !== p.key));
        onAdded([clip]);
      } catch (e) {
        reportCaught(e, "seedance-studio/your-videos/upload");
        setPending((list) => list.map((x) => (x.key === p.key ? { ...x, error: e instanceof Error ? e.message : "That video didn't copy to your PC." } : x)));
      }
    },
    [onAdded],
  );

  const add = useCallback(
    async (files: File[]) => {
      const vids = files.filter(isVideoFile);
      if (!vids.length) return;
      setProblem("");
      const st = await bridgeState();
      if (st !== "ok") {
        setProblem(BRIDGE_HELP[st]);
        reportCaught(new Error(`bridge ${st} when adding videos`), "seedance-studio/your-videos/bridge");
        return;
      }
      const made = vids.map((file) => ({ key: `${file.name}-${file.size}-${Math.random().toString(36).slice(2, 7)}`, file, progress: 0 }));
      setPending((list) => [...list, ...made]);
      // Two at a time: the PC writes each file to disk, and a dozen at once
      // only makes every one of them slower.
      const queue = [...made];
      const worker = async () => {
        running.current++;
        try {
          for (let p = queue.shift(); p; p = queue.shift()) await one(p);
        } finally {
          running.current--;
        }
      };
      await Promise.all([worker(), worker()]);
    },
    [one],
  );

  const retry = (key: string) => {
    const p = pending.find((x) => x.key === key);
    if (!p) return;
    const fresh = { ...p, progress: 0, error: undefined };
    setPending((list) => list.map((x) => (x.key === key ? fresh : x)));
    void one(fresh);
  };
  const drop = (key: string) => setPending((list) => list.filter((x) => x.key !== key));

  return { pending, problem, add, retry, drop, busy: pending.some((p) => !p.error) };
}

/**
 * The tray: what is in, what is copying, and the way to add more. `compact`
 * is the chat's version — one row of thumbnails under the box.
 */
export function YourVideos({
  clips,
  uploads,
  onRemove,
  action,
  compact = false,
}: {
  clips: UserClip[];
  uploads: ReturnType<typeof useVideoUploads>;
  onRemove: (id: string) => void;
  /** The screen's next step for these clips ("Edit them onto the timeline"). */
  action?: { label: string; onClick: () => void; disabled?: boolean } | null;
  compact?: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const { pending, problem, add, retry, drop } = uploads;

  return (
    <section
      className={`mvy${compact ? " is-compact" : ""}${over ? " is-over" : ""}`}
      aria-label="Your videos"
      data-component="@aceternity/file-upload"
      onDragOver={(e) => {
        if (Array.from(e.dataTransfer.items).some((i) => i.type.startsWith("video/"))) {
          e.preventDefault();
          setOver(true);
        }
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        const files = Array.from(e.dataTransfer.files).filter(isVideoFile);
        if (!files.length) return;
        e.preventDefault();
        e.stopPropagation();
        setOver(false);
        void add(files);
      }}
    >
      <div className="mvy-head">
        <b>Your videos</b>
        <span>{clips.length ? clipsLine(clips) : "add as many as you like: I cut, trim and rearrange them to the song"}</span>
        <button type="button" className="mvy-add" onClick={() => input.current?.click()}>
          + Add videos
        </button>
        <input
          ref={input}
          type="file"
          multiple
          accept={VIDEO_ACCEPT}
          className="hidden"
          aria-label="Add your videos"
          onChange={(e) => {
            void add(Array.from(e.target.files ?? []));
            e.target.value = "";
          }}
        />
      </div>

      {(clips.length > 0 || pending.length > 0) && (
        <ul className="mvy-list">
          {clips.map((c) => (
            <li key={c.id} className="mvy-clip">
              {c.thumb ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={c.thumb} alt="" />
              ) : (
                <span className="mvy-noimg" aria-hidden>▶</span>
              )}
              <span className="mvy-meta">
                <b title={c.name}>{shortName(c.name)}</b>
                <s>
                  {fmt(c.durationSec)}
                  {c.motion?.length ? ` · ${busyWord(c.motion)}` : ""}
                </s>
              </span>
              <button type="button" className="mvy-x" aria-label={`Remove ${c.name}`} onClick={() => onRemove(c.id)}>
                ×
              </button>
            </li>
          ))}
          {pending.map((p) => (
            <li key={p.key} className={`mvy-clip is-pending${p.error ? " is-bad" : ""}`}>
              <span className="mvy-noimg" aria-hidden>{p.error ? "!" : "↑"}</span>
              <span className="mvy-meta">
                <b title={p.file.name}>{shortName(p.file.name)}</b>
                {p.error ? <s className="mvy-err">{p.error}</s> : <s>copying to your PC · {Math.round(p.progress * 100)}%</s>}
                {!p.error && (
                  <span className="mvy-bar" role="progressbar" aria-valuenow={Math.round(p.progress * 100)} aria-valuemin={0} aria-valuemax={100} aria-label={`Copying ${p.file.name}`} data-component="@magicui/animated-circular-progress-bar">
                    <i style={{ width: `${Math.max(4, p.progress * 100)}%` }} />
                  </span>
                )}
              </span>
              {p.error ? (
                <span className="mvy-fix">
                  <button type="button" onClick={() => retry(p.key)}>Retry</button>
                  <button type="button" onClick={() => drop(p.key)} aria-label={`Forget ${p.file.name}`}>×</button>
                </span>
              ) : null}
            </li>
          ))}
        </ul>
      )}

      {problem && (
        <p className="mvy-problem" role="alert">
          {problem}{" "}
          <button type="button" onClick={() => input.current?.click()}>Try again</button>
        </p>
      )}

      {action && clips.length > 0 && (
        <button type="button" className="mvy-go" onClick={action.onClick} disabled={action.disabled}>
          {action.label}
        </button>
      )}
    </section>
  );
}

function busyWord(motion: number[]): string {
  const m = motion.reduce((a, b) => a + b, 0) / Math.max(1, motion.length);
  return m > 0.12 ? "lots of movement" : m > 0.05 ? "some movement" : "calm";
}
