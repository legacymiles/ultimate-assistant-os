"use client";

// The Bold opener: a link or a file goes in, a Study comes out — and the
// pipeline beside it shows where what it learns goes next.

import { grabVideoWithPc, pcWorthAsking } from "@/lib/social-import/pcVideoDirect";
import { parseLink } from "@/lib/social-import/platform";
import { useRef, useState, type DragEvent } from "react";
import { Link2, Upload } from "lucide-react";
import type { Brain } from "./useBrain";

const MAX_BYTES = 20 * 1024 * 1024;

export interface Studied {
  studyId: string;
  /** A blob: URL of the video in this tab, when it is still here. */
  localUrl: string;
}

export function BrainHero({ brain, onStudied }: { brain: Brain; onStudied: (s: Studied) => void }) {
  const [link, setLink] = useState("");
  const [phase, setPhase] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  const study = async (blob: Blob, source: string) => {
    if (blob.size > MAX_BYTES) throw new Error(`That video is ${(blob.size / 1048576).toFixed(0)} MB; the Study watches up to 20 MB. Trim it to the part that matters.`);
    setPhase("Watching it with its audio — about a minute");
    const res = await fetch(`/api/video-knowledge/study?source=${encodeURIComponent(source)}`, {
      method: "POST",
      headers: { "Content-Type": blob.type || "video/mp4" },
      body: blob,
    });
    const j = (await res.json().catch(() => ({}))) as { study?: { id: string }; error?: string };
    if (!res.ok || !j.study) throw new Error(j.error ?? `The Study failed (HTTP ${res.status}).`);
    onStudied({ studyId: j.study.id, localUrl: URL.createObjectURL(blob) });
    await brain.reload();
  };

  const fromLink = async () => {
    const url = link.trim();
    if (!/^https?:\/\//i.test(url)) {
      setError("Paste a full link that starts with https://");
      return;
    }
    setError(null);
    try {
      setPhase("Fetching the video");
      // Facebook and Instagram: ask this PC first — the deployed site is a
      // Worker and cannot run yt-dlp, so for those two there is nothing else.
      const platform = parseLink(url)?.platform ?? "web";
      if (await pcWorthAsking(platform)) {
        setPhase("Asking this PC for the video");
        const got = await grabVideoWithPc(url, "h3-lab");
        if (got) {
          await study(got.file, url);
          setLink("");
          return;
        }
        setPhase("Fetching the video");
      }
      const res = await fetch("/api/video-knowledge/fetch", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url }) });
      if (!res.ok) {
        const j = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(j.error ?? `Could not fetch that video (HTTP ${res.status}).`);
      }
      await study(await res.blob(), url);
      setLink("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "That did not work.");
    } finally {
      setPhase(null);
    }
  };

  const fromFile = async (f: File) => {
    if (!f.type.startsWith("video/") && !/\.(mp4|mov|webm|m4v|mkv)$/i.test(f.name)) {
      setError(`${f.name} is not a video file.`);
      return;
    }
    setError(null);
    try {
      await study(f, f.name);
    } catch (e) {
      setError(e instanceof Error ? e.message : "That did not work.");
    } finally {
      setPhase(null);
      if (input.current) input.current.value = "";
    }
  };

  const onDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setOver(false);
    const f = e.dataTransfer.files?.[0];
    if (f) void fromFile(f);
  };

  const s = brain.stats;
  const proposed = brain.cards.reduce((n, c) => n + c.versions.filter((v) => v.status !== "production").length, 0);
  const attempts = brain.recreations.reduce((n, r) => n + r.attempts, 0);

  return (
    <section className="rb-hero">
      <div>
        <span className="eyebrow">Research · Video Reverse Engineering</span>
        <h1 className="rb-title">
          Show it a video.
          <em>It learns how it was made.</em>
        </h1>
        <p className="rb-lede">
          Paste a Facebook, Instagram, TikTok or YouTube link — or drop a file. The whole clip is studied with its audio, then rebuilt on H3 attempt after attempt beside the original until it matches. Every lesson lands in the knowledge your Studio cards and video chat read.
        </p>
        <div className="rb-intake">
          <label className="sr-only" htmlFor="rb-link">Video link</label>
          <input
            id="rb-link"
            className="in"
            value={link}
            onChange={(e) => setLink(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && !phase && void fromLink()}
            placeholder="Paste a link…"
            disabled={Boolean(phase)}
          />
          <button type="button" className="btn primary" onClick={() => void fromLink()} disabled={Boolean(phase) || !link.trim()}>
            <Link2 size={15} /> Fetch &amp; study
          </button>
        </div>
        <div
          className="rb-drop"
          data-over={over}
          role="button"
          tabIndex={0}
          onClick={() => !phase && input.current?.click()}
          onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && !phase && input.current?.click()}
          onDragOver={(e) => {
            e.preventDefault();
            setOver(true);
          }}
          onDragLeave={() => setOver(false)}
          onDrop={onDrop}
        >
          <Upload size={15} />
          <span><b>or drop a video here</b> · MP4 or WebM, up to 20 MB</span>
        </div>
        <input ref={input} type="file" accept="video/*" hidden onChange={(e) => e.target.files?.[0] && void fromFile(e.target.files[0])} />
        {phase ? (
          <div aria-live="polite" style={{ marginTop: 12 }}>
            <span className="muted" style={{ fontSize: 13 }}>{phase}…</span>
            <div className="rb-progress"><i /></div>
          </div>
        ) : null}
        {error ? <div className="notice bad" style={{ marginTop: 12 }}>{error}</div> : null}
      </div>

      <div className="rb-glass rb-pipe" data-component="@magicui/animated-beam" aria-label="Where what it learns goes">
        <svg viewBox="0 0 480 250" preserveAspectRatio="none" aria-hidden="true">
          <defs>
            <linearGradient id="rb-grad" x1="0" x2="1">
              <stop offset="0" stopColor="#f2a93b" />
              <stop offset="1" stopColor="#ff6b6b" />
            </linearGradient>
          </defs>
          {[
            "M146 58 C 200 58, 190 125, 240 125",
            "M146 192 C 200 192, 190 125, 240 125",
            "M240 125 C 290 125, 280 58, 334 58",
            "M240 125 C 290 125, 280 192, 334 192",
          ].map((d, i) => (
            <g key={d}>
              <path className="track" d={d} />
              <path className="beam" d={d} style={{ animationDelay: `${i * 0.45}s` }} />
            </g>
          ))}
        </svg>
        <div className="rb-node l t"><span>References</span><b>{s?.studies ?? 0}</b> studied</div>
        <div className="rb-node l b"><span>Your renders</span><b>{attempts}</b> attempts</div>
        <div className="rb-node hub"><span>Knowledge</span><b>{s?.entries ?? 0}</b> lessons</div>
        <div className="rb-node r t"><span>Studio cards</span><b>{proposed}</b> to review</div>
        <div className="rb-node r b"><span>Video chat</span>reads it live</div>
      </div>
    </section>
  );
}
