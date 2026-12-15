"use client";

// "Use my own video" — on the Local agent's stage. The owner drops a 15–30 s
// clip of themselves; their PC (Jarvis's PC helper) turns it into a
// LiveTalking face and the Local agent wears it: their real footage, only the
// mouth redrawn. Free, and the video never leaves their PC — it goes from this
// browser to 127.0.0.1 only (src/lib/realtime-agent/useOwnVideo.ts).
//
// The owner's picked mockup: a wide panel, words on the left, a big filmstrip
// drop area on the right; while it builds, the drop area shows the status and
// a progress bar; when ready, a "Wear: Alex | My face" switch.

import { useCallback, useRef, useState, type DragEvent } from "react";
import { Loader2 } from "lucide-react";
import { BorderBeam } from "../magicui/border-beam";
import { ACCEPT, barValue, isWorking, statusLine, wearLine, type Wear } from "@/lib/realtime-agent/ownVideo";
import { useOwnVideo } from "@/lib/realtime-agent/useOwnVideo";
import "./own-video.css";

export function OwnVideoBox({ onReady }: { onReady?: () => void }) {
  const ov = useOwnVideo({ onReady });
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);

  const s = ov.status;
  const uploading = ov.uploaded !== null;
  const working = uploading || isWorking(s?.state);
  const ready = !working && Boolean(s?.hasOwn);
  const bar = barValue(ov.uploaded, s);

  const pick = useCallback(() => input.current?.click(), []);
  const take = useCallback(
    (files: FileList | null) => {
      const f = files?.[0];
      if (f) void ov.send(f);
    },
    [ov],
  );

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setOver(false);
    if (!working) take(e.dataTransfer.files);
  };
  const onDragOver = (e: DragEvent) => {
    e.preventDefault();
    if (!working) setOver(true);
  };

  const fileInput = (
    <input
      ref={input}
      type="file"
      accept={ACCEPT}
      className="rta-ov-file"
      tabIndex={-1}
      aria-hidden
      onChange={(e) => {
        take(e.currentTarget.files);
        e.currentTarget.value = "";
      }}
    />
  );

  let side: React.ReactNode;
  if (ov.helper === "checking") {
    side = (
      <div className="rta-ov-off" role="status">
        <Loader2 size={20} className="rta-spin" aria-hidden /> Looking for Jarvis&apos;s PC helper on this computer…
      </div>
    );
  } else if (ov.helper !== "connected") {
    side = (
      <div className="rta-ov-off">
        <p className="rta-ov-off-line">{ov.helperWhy || "Jarvis's PC helper isn't connected on this computer."}</p>
        <p className="rta-ov-off-sub">Your video is turned into a face on your own PC, so the helper has to be running there first.</p>
        <button type="button" className="rta-btn" onClick={ov.refresh}>
          Check again
        </button>
      </div>
    );
  } else if (ready) {
    side = (
      <div className="rta-ov-ready" onDragOver={onDragOver} onDragLeave={() => setOver(false)} onDrop={onDrop} data-over={over || undefined}>
        <div className="rta-ov-wear" role="radiogroup" aria-label="Which face the Local agent wears">
          <span className="rta-ov-wear-label">Wear:</span>
          {(["alex", "own"] as Wear[]).map((w) => (
            <button
              key={w}
              type="button"
              role="radio"
              aria-checked={s?.wear === w}
              className="rta-ov-seg"
              data-on={s?.wear === w || undefined}
              disabled={ov.switching}
              onClick={() => s?.wear !== w && void ov.wear(w)}
            >
              {w === "alex" ? "Alex" : "My face"}
            </button>
          ))}
        </div>
        <p className="rta-ov-line" aria-live="polite">
          {ov.switching ? "Switching faces — he restarts if he's live…" : wearLine(s?.wearing ?? "alex")}
        </p>
        <button type="button" className="rta-btn" onClick={pick}>
          Use a different video
        </button>
      </div>
    );
  } else {
    side = (
      <div
        className="rta-ov-drop"
        data-component="@magicui/border-beam"
        data-over={over || undefined}
        data-working={working || undefined}
        onDragOver={onDragOver}
        onDragLeave={() => setOver(false)}
        onDrop={onDrop}
      >
        {working ? (
          <>
            <BorderBeam size={140} duration={5} colorFrom="#6ea8ff" colorTo="#7af2e0" borderWidth={2} />
            <p className="rta-ov-line" aria-live="polite">
              {uploading ? "Sending your video to your PC…" : statusLine(s)}
            </p>
            <div className="rta-ov-bar" role="progressbar" aria-label="Making your face" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(bar * 100)}>
              <span style={{ width: `${Math.max(3, bar * 100)}%` }} />
            </div>
            <p className="rta-ov-sub">This takes about 5–10 minutes on your PC — you can leave this page open.</p>
            {s?.note ? <p className="rta-ov-sub">{s.note}</p> : null}
          </>
        ) : (
          <>
            <p className="rta-ov-drop-title">Drop your video here</p>
            <p className="rta-ov-sub">MP4, MOV or WebM · 15–30 seconds · up to 200 MB</p>
            <button type="button" className="rta-btn" data-kind="strong" onClick={pick}>
              Choose a video
            </button>
          </>
        )}
      </div>
    );
  }

  const problem = ov.error || (s?.state === "failed" && !working ? s.problem : "");

  return (
    <section className="rta-ov" aria-labelledby="rta-ov-title">
      <div className="rta-ov-copy">
        <h3 id="rta-ov-title" className="rta-ov-title">
          Use my own video
        </h3>
        <p className="rta-ov-lede">A 15–30 second clip of you becomes your own lip-synced face on your PC. Free, and it never leaves your PC.</p>
        <p className="rta-ov-tips">Look at the camera · mouth closed · head still · blink naturally · good light</p>
      </div>
      <div className="rta-ov-side">
        {side}
        {problem ? (
          <p className="rta-ov-problem" role="alert">
            {problem}
          </p>
        ) : ov.hint && working ? (
          <p className="rta-ov-hint">{ov.hint}</p>
        ) : null}
        {fileInput}
      </div>
    </section>
  );
}
