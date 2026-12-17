"use client";

// ---------------------------------------------------------------------------
// EA Lab on the Jarvis Dashboard — the drop folder, on the homepage.
//
// The owner's ask was literal: "a folder on my homepage widget with this app's
// name" that EAs get dropped into and tested by themselves. So the card IS the
// drop target: drag an .ex4 onto it and the runner takes it, compiles it if it
// is source, backtests it and the result appears here. The watched folder on
// disk is named on the card too, because dropping a file in Explorer does the
// same thing and that is often easier than finding the browser.
// ---------------------------------------------------------------------------

import { useRef, useState } from "react";
import type { DragEvent } from "react";
import { Icon } from "../icons";
import { MiniBtn, Widget, WidgetSheet } from "../new-jarvis/Widgets";
import { scan, upload } from "@/lib/ea-lab/client";
import { useLab } from "./useLab";
import { EaLab } from "./EaLab";

export function EaLabWidget({ onExpand }: { onExpand: () => void }) {
  const { views, hp, down, forward, refresh } = useLab();
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const depth = useRef(0);

  const waiting = hp?.waiting ?? 0;
  const queue = hp?.queue ?? 0;
  const live = forward.filter((f) => f.status === "running").length;
  const rated = (views ?? [])
    .filter((v) => v.rating.score !== null)
    .sort((a, b) => (b.rating.score ?? 0) - (a.rating.score ?? 0));

  const take = async (files: FileList | File[]) => {
    const list = [...files];
    if (!list.length) return;
    setBusy(true);
    try {
      let queued = 0;
      for (const f of list) queued += (await upload(f)).queued.length;
      setSaid(queued > 0
        ? `${list.length} taken in and queued. Testing now.`
        : `${list.length} taken in.`);
      await refresh();
    } catch (e) {
      setSaid(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
      if (fileInput.current) fileInput.current.value = "";
    }
  };

  const hasFiles = (e: DragEvent) => e.dataTransfer.types.includes("Files");

  const status = down
    ? "Runner not running on this computer"
    : queue > 0 ? `Testing · ${queue} queued`
    : waiting > 0 ? `${waiting} file${waiting === 1 ? "" : "s"} waiting in the folder`
    : live > 0 ? `${live} bot${live === 1 ? "" : "s"} on a live feed`
    : said ?? `${rated.length} of ${views?.length ?? 0} measured`;

  return (
    <Widget
      title="EA Lab"
      icon="Bot"
      count={waiting || queue || undefined}
      live={queue > 0 || live > 0}
      onExpand={onExpand}
      status={status}
      actions={
        <>
          <MiniBtn label="Take in whatever is in the folder now" onClick={() => {
            setBusy(true);
            scan().then(() => refresh()).catch(() => {}).finally(() => setBusy(false));
          }}>
            <Icon.Refresh width={12} height={12} aria-hidden />
          </MiniBtn>
          <MiniBtn label="Open EA Lab in its own tab" onClick={() => window.open("/apps/trading-studio?section=lab", "_blank", "noopener")}>
            <Icon.Launch width={12} height={12} aria-hidden />
          </MiniBtn>
        </>
      }
    >
      <input
        ref={fileInput}
        type="file"
        accept=".ex4,.ex5,.mq4,.mq5"
        multiple
        className="hidden"
        onChange={(e) => e.target.files && take(e.target.files)}
      />

      <div
        onClick={(e) => { e.stopPropagation(); if (!down) fileInput.current?.click(); }}
        onDragEnter={(e) => { if (down || !hasFiles(e)) return; e.preventDefault(); depth.current++; setDragging(true); }}
        onDragOver={(e) => { if (!down && hasFiles(e)) e.preventDefault(); }}
        onDragLeave={() => { depth.current = Math.max(0, depth.current - 1); if (!depth.current) setDragging(false); }}
        onDrop={(e) => {
          if (down) return;
          e.preventDefault();
          e.stopPropagation();
          depth.current = 0;
          setDragging(false);
          take(e.dataTransfer.files);
        }}
        className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-3 py-4 text-center transition ${
          down
            ? "cursor-default border-[var(--line)] opacity-60"
            : dragging
              ? "border-[var(--hud)] bg-[color-mix(in_oklab,var(--hud)_14%,transparent)]"
              : "border-[var(--line)] hover:border-[var(--hud)]"
        }`}
      >
        <Icon.Upload width={16} height={16} className="text-[var(--hud)]" aria-hidden />
        <p className="mt-1.5 text-[12.5px] font-medium text-ink">
          {busy ? "Taking it in…" : down ? "Runner is off" : "Drop an EA here"}
        </p>
        <p className="mt-0.5 font-mono text-[10.5px] leading-relaxed text-ink-faint">
          {down ? "Start it on the machine with MetaTrader" : ".ex4 .ex5 tested · .mq4 .mq5 compiled first"}
        </p>
      </div>

      {!down && (
        <p className="mt-2 break-all font-mono text-[10.5px] leading-relaxed text-ink-faint">
          or drop into {hp?.inbox ?? "C:\\EA-Lab\\inbox"}
        </p>
      )}

      {rated.length > 0 && (
        <ul className="mt-2 space-y-1">
          {rated.slice(0, 3).map((v) => (
            <li key={v.ea.id} className="flex items-center gap-2 text-[12px]">
              <span className="min-w-0 flex-1 truncate text-ink-muted">{v.ea.name}</span>
              <span
                className={`shrink-0 font-mono tabular-nums ${
                  (v.rating.score ?? 0) >= 60 ? "text-emerald-400"
                    : (v.rating.score ?? 0) >= 40 ? "text-amber-400" : "text-rose-400"
                }`}
              >
                {v.rating.score}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Widget>
  );
}

export function EaLabExpanded({ onClose }: { onClose: () => void }) {
  return (
    <WidgetSheet
      title="EA Lab"
      kicker="Accounts, backtests, forward tests and today's two picks"
      onClose={onClose}
      actions={
        <a href="/apps/trading-studio?section=lab" target="_blank" rel="noopener" className="deck-btn">
          <Icon.Launch width={12} height={12} aria-hidden /> Own tab
        </a>
      }
    >
      <EaLab embedded hideTitle />
    </WidgetSheet>
  );
}
