"use client";

// ---------------------------------------------------------------------------
// The sheet behind every block.
//
// A video block opens the whole thing: the prompt, its Custom VFX pacing, the
// owner's own video for it (or the reference images it is made from), how long
// it runs. A block on the VFX pacing lane opens the pacing alone. A lip-sync range opens a much smaller
// panel, because a lip-sync range is four numbers and a delete button — it
// has no prompt and never will.
// ---------------------------------------------------------------------------

import { useMemo, useRef, useState } from "react";
import { SINGS, blockSkin, secs, timecode } from "@/lib/seedance/constants";
import { composePrompt } from "@/lib/seedance/prompt";
import {
  MAX_BLOCK_SEC,
  MAX_LIP_SEC,
  MIN_BLOCK_SEC,
  MIN_LIP_SEC,
} from "@/lib/seedance/reel";
import type { DirectorPreset } from "@/lib/seedance/presets/types";
import type { LipRange, PlacedPrompt, Reel, UserClip, VideoPrompt } from "@/lib/seedance/types";
import { pacing, type DirectionBlock, type PacingId } from "@/lib/seedance/direction/vfxBlocks";
import { Icon } from "../icons";
import { PacingPicker } from "./PacingPicker";
import { EffectPicker } from "./fx/EffectPicker";
import type { ShotLook } from "@/lib/seedance/vfx/look";

export type SheetTarget =
  | { kind: "prompt"; placed: PlacedPrompt }
  | { kind: "lip"; range: LipRange; coveredCount: number }
  | { kind: "pacing"; block: DirectionBlock };

/** What the sheet needs to edit Custom VFX pacing and pick a shot's video. */
export interface SheetExtras {
  /** The pacing set on this shot (follows the shot), or the lane block being edited. */
  pacingBlock: DirectionBlock | null;
  onPickPacing: (id: PacingId) => void;
  onPatchPacing: (patch: Partial<DirectionBlock>) => void;
  onRemovePacing: () => void;
  /** What the PC saw in this shot; null until it has looked. */
  look: ShotLook | null;
  clips: UserClip[];
  onAddVideos: () => void;
}

export function PromptSheet({
  reel,
  target,
  onClose,
  onPatch,
  onResize,
  onAddRefs,
  onRemoveRef,
  onRender,
  onDuplicate,
  onAddAfter,
  onDelete,
  onMoveLip,
  onDeleteLip,
  presets,
  bpm,
  extras,
}: {
  reel: Reel;
  target: SheetTarget;
  extras: SheetExtras;
  /** The cut library, so this moment can take a different one. */
  presets: DirectorPreset[];
  /** The song's tempo, so a cut is described in this song's seconds. */
  bpm: number;
  onClose: () => void;
  onPatch: (patch: Partial<VideoPrompt>) => void;
  onResize: (durationSec: number) => void;
  onAddRefs: (files: FileList) => void;
  onRemoveRef: (refId: string) => void;
  onRender: () => void;
  onDuplicate: () => void;
  onAddAfter: () => void;
  onDelete: () => void;
  onMoveLip: (startSec: number, durationSec: number) => void;
  onDeleteLip: () => void;
}) {
  if (target.kind === "pacing") {
    return <PacingPanel block={target.block} extras={extras} onClose={onClose} />;
  }
  if (target.kind === "lip") {
    return (
      <LipPanel
        range={target.range}
        coveredCount={target.coveredCount}
        onClose={onClose}
        onMove={onMoveLip}
        onDelete={onDeleteLip}
      />
    );
  }
  return (
    <BlockPanel
      reel={reel}
      placed={target.placed}
      onClose={onClose}
      onPatch={onPatch}
      onResize={onResize}
      onAddRefs={onAddRefs}
      onRemoveRef={onRemoveRef}
      onRender={onRender}
      onDuplicate={onDuplicate}
      onAddAfter={onAddAfter}
      onDelete={onDelete}
      extras={extras}
    />
  );
}

// ---------------------------------------------------------------------------
// A block on the VFX pacing lane — its preset, what it reacts to, its words.
// ---------------------------------------------------------------------------

function PacingPanel({ block, extras, onClose }: { block: DirectionBlock; extras: SheetExtras; onClose: () => void }) {
  const p = pacing(block.pacing);
  return (
    <aside className="sd-sheet flex h-full w-full flex-col border-l border-line bg-panel" aria-label="Custom VFX pacing">
      <header className="flex items-start gap-2 border-b border-line px-3 py-2.5">
        <span className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded text-[10.5px] font-bold" style={{ background: `oklch(0.4 0.12 ${p.hue} / 0.5)`, color: `oklch(0.86 0.12 ${p.hue})` }}>
          {p.n}
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-sm font-semibold text-ink">Custom VFX pacing · {p.name}</h2>
          <p className="text-[10.5px] tabular-nums text-ink-muted">
            {timecode(block.startSec, true)} → {timecode(block.startSec + block.durationSec, true)} · {secs(block.durationSec)}
            {block.promptId ? " · follows its shot" : ""}
          </p>
        </div>
        <button onClick={onClose} aria-label="Close" className="rounded p-1 text-ink-faint transition hover:bg-panel-2 hover:text-ink">
          <Icon.Close width={14} height={14} />
        </button>
      </header>
      <div className="min-h-0 flex-1 space-y-3.5 overflow-y-auto p-3">
        <label className="block">
          <span className="text-[9.5px] font-semibold uppercase tracking-[0.09em] text-ink-faint">What happens in this stretch</span>
          <textarea
            value={block.prompt}
            onChange={(e) => extras.onPatchPacing({ prompt: e.target.value })}
            rows={3}
            placeholder="Optional — e.g. neon signs flicker on with every snare"
            className="mt-1 w-full resize-y rounded-lg border border-line bg-canvas px-2.5 py-2 text-[13px] leading-relaxed text-ink outline-none placeholder:text-ink-faint focus:border-accent focus:ring-2 focus:ring-accent/25"
          />
        </label>
        <PacingPicker
          block={block}
          onPick={extras.onPickPacing}
          onPatch={extras.onPatchPacing}
        />
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => extras.onPatchPacing({ enabled: !block.enabled })}
            className="min-h-[40px] flex-1 rounded-lg border border-line px-3 text-[12px] font-medium text-ink-muted hover:text-ink"
          >
            {block.enabled ? "Switch off" : "Switch on"}
          </button>
          <button
            type="button"
            onClick={extras.onRemovePacing}
            className="min-h-[40px] flex-1 rounded-lg border border-line px-3 text-[12px] font-medium text-red-300 hover:border-red-400"
          >
            Delete
          </button>
        </div>
        <p className="text-[10.5px] leading-relaxed text-ink-faint">Drag the block on the VFX pacing lane to move it; drag its edges to make it longer or shorter.</p>
      </div>
    </aside>
  );
}

// ---------------------------------------------------------------------------
// A video prompt — the only place a prompt lives.
// ---------------------------------------------------------------------------

function BlockPanel({
  reel,
  placed,
  onClose,
  onPatch,
  onResize,
  onAddRefs,
  onRemoveRef,
  onRender,
  onDuplicate,
  onAddAfter,
  onDelete,
  extras,
}: {
  reel: Reel;
  placed: PlacedPrompt;
  onClose: () => void;
  onPatch: (patch: Partial<VideoPrompt>) => void;
  onResize: (durationSec: number) => void;
  onAddRefs: (files: FileList) => void;
  onRemoveRef: (refId: string) => void;
  onRender: () => void;
  onDuplicate: () => void;
  onAddAfter: () => void;
  onDelete: () => void;
  extras: SheetExtras;
}) {
  const { block, index, startSec, durationSec, lipSynced, lipSec } = placed;
  const skin = blockSkin(lipSynced);
  const fileRef = useRef<HTMLInputElement>(null);
  const [showFull, setShowFull] = useState(false);
  const shotClip = block.clip ? extras.clips.find((c) => c.id === block.clip!.clipId) ?? null : null;
  const rendering = block.status === "generating";

  const full = useMemo(
    () => composePrompt({ reel, block, lipSynced }),
    [reel, block, lipSynced],
  );

  return (
    <aside className="sd-sheet flex h-full w-full flex-col border-l border-line bg-panel" aria-label="Video prompt">
      <header className="flex items-start gap-2 border-b border-line px-3 py-2.5">
        <span
          className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded text-[10px] font-semibold tabular-nums"
          style={{ background: skin.fill, border: `1px solid ${skin.edge}`, color: skin.text }}
        >
          {String(index + 1).padStart(2, "0")}
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="flex items-center gap-1.5 truncate text-sm font-semibold text-ink">
            Video prompt
            {lipSynced && (
              <span
                className="inline-flex items-center gap-1 rounded px-1.5 py-px text-[9.5px] font-semibold uppercase tracking-[0.06em]"
                style={{ background: SINGS.fill, color: SINGS.text }}
              >
                <Icon.Mic width={9} height={9} />
                Lip sync
              </span>
            )}
          </h2>
          <p className="text-[10.5px] tabular-nums text-ink-muted">
            {timecode(startSec, true)} → {timecode(startSec + durationSec, true)} · {secs(durationSec)}
          </p>
        </div>
        <button
          onClick={onClose}
          aria-label="Close"
          className="rounded p-1 text-ink-faint transition hover:bg-panel-2 hover:text-ink"
        >
          <Icon.Close width={14} height={14} />
        </button>
      </header>

      <div className="min-h-0 flex-1 space-y-3.5 overflow-y-auto p-3">
        {/* How long it runs */}
        <section className="space-y-2 rounded-lg border border-line bg-panel-2/60 p-2.5">
          <div className="flex items-baseline justify-between">
            <h3 className="text-[9.5px] font-semibold uppercase tracking-[0.09em] text-ink-faint">
              Runs for
            </h3>
            <span className="text-[11px] font-medium tabular-nums text-ink">{secs(durationSec)}</span>
          </div>
          <input
            type="range"
            min={MIN_BLOCK_SEC * 10}
            max={MAX_BLOCK_SEC * 10}
            value={Math.round(durationSec * 10)}
            onChange={(e) => onResize(Number(e.target.value) / 10)}
            aria-label="How long this shot runs"
            className="sd-range w-full"
          />
          <p className="text-[10px] leading-relaxed text-ink-muted">
            {lipSynced ? (
              <>
                A lip-sync range covers {secs(lipSec)} of this shot, so it sings. Move the range on
                the Lip sync lane to change that — nothing is set here.
              </>
            ) : (
              <>This shot plays under the music. Drop a range on the Lip sync lane to make it sing.</>
            )}
          </p>
        </section>

        {/* The prompt + the deck */}
        <section className="space-y-2">
          <h3 className="text-[9.5px] font-semibold uppercase tracking-[0.09em] text-ink-faint">
            This shot
          </h3>
          <textarea
            value={block.prompt}
            onChange={(e) => onPatch({ prompt: e.target.value })}
            rows={5}
            placeholder="Subject, action, place. What is on screen for these seconds…"
            className="w-full resize-y rounded-lg border border-line bg-canvas px-2.5 py-2 text-[13px] leading-relaxed text-ink outline-none transition placeholder:text-ink-faint focus:border-accent focus:ring-2 focus:ring-accent/25"
          />
        </section>

        {/* ----- Effects, for this shot ----- */}
        <section className="space-y-1.5">
          <h3 className="text-[15px] font-semibold text-ink">Effects on this shot</h3>
          <EffectPicker value={block.vfx} look={extras.look} onChange={(vfx) => onPatch({ vfx })} />
        </section>

        {/* ----- Custom VFX pacing, for this shot ----- */}
        <section className="space-y-1.5">
          <h3 className="text-[9.5px] font-semibold uppercase tracking-[0.09em] text-ink-faint">
            Custom VFX pacing
          </h3>
          <p className="pb-1 text-[10.5px] leading-relaxed text-ink-faint">
            {extras.pacingBlock
              ? `These ${secs(durationSec)} are cut as ${pacing(extras.pacingBlock.pacing).name}, and your words above say what happens.`
              : "Optional. Pick how these seconds are cut and move — 1 is calmest, 10 is wildest. Unset, the VFX editing style decides."}
          </p>
          <PacingPicker
            block={extras.pacingBlock}
            onPick={extras.onPickPacing}
            onPatch={extras.onPatchPacing}
            onRemove={extras.onRemovePacing}
          />
        </section>

        {/* ----- Your video for this shot ----- */}
        <section className="space-y-1.5">
          <div className="flex items-baseline justify-between">
            <h3 className="text-[9.5px] font-semibold uppercase tracking-[0.09em] text-ink-faint">Your video</h3>
            <button onClick={extras.onAddVideos} className="text-[10px] font-medium text-accent transition hover:text-accent-2">
              Add videos
            </button>
          </div>
          {extras.clips.length ? (
            <>
              <select
                value={block.clip?.clipId ?? ""}
                onChange={(e) => onPatch({ clip: e.target.value ? { clipId: e.target.value, fromSec: 0 } : null })}
                aria-label="Which of your videos plays in this shot"
                className="w-full rounded-lg border border-line bg-canvas px-2 py-2 text-[12.5px] text-ink"
              >
                <option value="">None — make this shot with H3 on my PC</option>
                {extras.clips.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({secs(c.durationSec)})
                  </option>
                ))}
              </select>
              {shotClip && block.clip && (
                <label className="block">
                  <span className="flex items-baseline justify-between text-[11px] text-ink-muted">
                    Starts at <b className="font-semibold tabular-nums text-ink">{secs(block.clip.fromSec)}</b>
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={Math.max(0, Math.round((shotClip.durationSec - Math.min(durationSec, shotClip.durationSec)) * 10))}
                    value={Math.round(block.clip.fromSec * 10)}
                    onChange={(e) => onPatch({ clip: { clipId: shotClip.id, fromSec: Number(e.target.value) / 10 } })}
                    aria-label="Where in your video this shot starts"
                    className="sd-range w-full"
                  />
                </label>
              )}
            </>
          ) : (
            <button
              onClick={extras.onAddVideos}
              className="flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-lg border border-dashed border-line px-3 py-3 text-[11px] font-medium text-ink-muted transition hover:border-accent hover:text-ink"
            >
              <Icon.Upload width={12} height={12} />
              Add your own videos — this shot can use one instead of being generated
            </button>
          )}
        </section>

        {/* Images */}
        <section className="space-y-1.5">
          <div className="flex items-baseline justify-between">
            <h3 className="text-[9.5px] font-semibold uppercase tracking-[0.09em] text-ink-faint">
              Images
            </h3>
            <button
              onClick={() => fileRef.current?.click()}
              className="text-[10px] font-medium text-accent transition hover:text-accent-2"
            >
              Add
            </button>
          </div>
          {block.refs.length ? (
            <ul className="grid grid-cols-4 gap-1.5">
              {block.refs.map((r) => (
                <li
                  key={r.id}
                  className="group relative aspect-square overflow-hidden rounded-md border border-line bg-canvas"
                >
                  {r.kind === "image" && r.url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={r.url} alt={r.name} className="h-full w-full object-cover" />
                  ) : (
                    <span className="flex h-full w-full items-center justify-center text-ink-faint">
                      <Icon.Film width={14} height={14} />
                    </span>
                  )}
                  <button
                    onClick={() => onRemoveRef(r.id)}
                    aria-label={`Remove ${r.name}`}
                    className="absolute right-0.5 top-0.5 rounded bg-canvas/85 p-0.5 text-ink-faint opacity-0 transition hover:text-red-400 group-hover:opacity-100 focus-visible:opacity-100"
                  >
                    <Icon.Close width={9} height={9} />
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <button
              onClick={() => fileRef.current?.click()}
              className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-dashed border-line px-3 py-3 text-[11px] font-medium text-ink-muted transition hover:border-accent hover:text-ink"
            >
              <Icon.Upload width={12} height={12} />
              The first image becomes this block&rsquo;s artwork
            </button>
          )}
        </section>

        {/* What the model actually reads */}
        <section className="rounded-lg border border-line bg-canvas/60">
          <button
            onClick={() => setShowFull((v) => !v)}
            aria-expanded={showFull}
            className="flex w-full items-center gap-1.5 px-2.5 py-2 text-left"
          >
            <Icon.Chevron
              width={12}
              height={12}
              className={"text-ink-faint transition-transform " + (showFull ? "rotate-90" : "")}
            />
            <span className="text-[9.5px] font-semibold uppercase tracking-[0.09em] text-ink-faint">
              What Seedance reads
            </span>
            <span className="ml-auto text-[9.5px] tabular-nums text-ink-faint">
              {full.length} chars
            </span>
          </button>
          {showFull && (
            <p className="border-t border-line-soft px-2.5 py-2 text-[11px] leading-relaxed text-ink-muted">
              {full}
            </p>
          )}
        </section>

        {block.status === "error" && block.error && (
          <p className="rounded-lg border border-red-500/40 bg-red-500/10 px-2.5 py-2 text-[11px] text-red-300">
            {block.error}
          </p>
        )}

        {/* Keep writing without going back to the timeline. */}
        <button
          onClick={onAddAfter}
          className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-dashed border-line px-3 py-2.5 text-[11.5px] font-medium text-ink-muted transition hover:border-accent hover:text-ink"
        >
          <Icon.Plus width={13} height={13} />
          Add the next prompt
        </button>
      </div>

      <footer className="flex items-center gap-2 border-t border-line px-3 py-2.5">
        <button
          onClick={onRender}
          disabled={rendering}
          className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-accent px-3 py-2 text-[12px] font-semibold text-canvas transition hover:bg-accent-2 disabled:opacity-50"
        >
          {rendering ? (
            <>
              <Icon.Refresh width={13} height={13} className="animate-spin" />
              Rendering…
            </>
          ) : (
            <>
              <Icon.Sparkles width={13} height={13} />
              Render this shot
            </>
          )}
        </button>
        <button
          onClick={onDuplicate}
          aria-label="Duplicate this prompt"
          title="Duplicate this prompt"
          className="rounded-lg border border-line p-2 text-ink-faint transition hover:border-accent hover:text-ink"
        >
          <Icon.Copy width={14} height={14} />
        </button>
        <button
          onClick={onDelete}
          aria-label="Delete this prompt"
          title="Delete this prompt"
          className="rounded-lg border border-line p-2 text-ink-faint transition hover:border-red-500/50 hover:text-red-400"
        >
          <Icon.Trash width={14} height={14} />
        </button>
      </footer>

      <input
        ref={fileRef}
        type="file"
        accept="image/*,video/*"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.length) onAddRefs(e.target.files);
          e.target.value = "";
        }}
      />
    </aside>
  );
}

// ---------------------------------------------------------------------------
// A lip-sync range — timing and nothing else.
// ---------------------------------------------------------------------------

function LipPanel({
  range,
  coveredCount,
  onClose,
  onMove,
  onDelete,
}: {
  range: LipRange;
  coveredCount: number;
  onClose: () => void;
  onMove: (startSec: number, durationSec: number) => void;
  onDelete: () => void;
}) {
  return (
    <aside className="sd-sheet flex h-full w-full flex-col border-l border-line bg-panel" aria-label="Lip sync range">
      <header className="flex items-start gap-2 border-b border-line px-3 py-2.5">
        <span
          className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded"
          style={{ background: SINGS.fill, border: `1px solid ${SINGS.edge}`, color: SINGS.text }}
        >
          <Icon.Mic width={12} height={12} />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-sm font-semibold text-ink">Lip sync</h2>
          <p className="text-[10.5px] tabular-nums text-ink-muted">
            {timecode(range.startSec, true)} → {timecode(range.startSec + range.durationSec, true)} ·{" "}
            {secs(range.durationSec)}
          </p>
        </div>
        <button
          onClick={onClose}
          aria-label="Close"
          className="rounded p-1 text-ink-faint transition hover:bg-panel-2 hover:text-ink"
        >
          <Icon.Close width={14} height={14} />
        </button>
      </header>

      <div className="min-h-0 flex-1 space-y-3.5 overflow-y-auto p-3">
        <p className="rounded-lg border border-line bg-panel-2/60 p-2.5 text-[11px] leading-relaxed text-ink-muted">
          This range holds no prompt. It marks the seconds of the song that get sung — whichever
          video prompts it lands on turn amber and lip-sync to the audio underneath them.
        </p>

        <div className="grid grid-cols-2 gap-2">
          <Stepper
            label="Starts at"
            value={range.startSec}
            step={0.1}
            format={(v) => timecode(v, true)}
            onChange={(v) => onMove(v, range.durationSec)}
          />
          <Stepper
            label="Runs for"
            value={range.durationSec}
            step={0.5}
            min={MIN_LIP_SEC}
            max={MAX_LIP_SEC}
            format={(v) => secs(v)}
            onChange={(v) => onMove(range.startSec, v)}
          />
        </div>

        <p className="text-[11px] text-ink-muted">
          Currently over{" "}
          <span className="font-medium text-ink">
            {coveredCount} video prompt{coveredCount === 1 ? "" : "s"}
          </span>
          . Drag it on the timeline, or trim either edge.
        </p>
      </div>

      <footer className="border-t border-line px-3 py-2.5">
        <button
          onClick={onDelete}
          className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-line px-3 py-2 text-[12px] font-medium text-ink-muted transition hover:border-red-500/50 hover:text-red-400"
        >
          <Icon.Trash width={13} height={13} />
          Delete this range
        </button>
      </footer>
    </aside>
  );
}

function Stepper({
  label,
  value,
  step,
  min = 0,
  max = Number.MAX_SAFE_INTEGER,
  format,
  onChange,
}: {
  label: string;
  value: number;
  step: number;
  min?: number;
  max?: number;
  format: (v: number) => string;
  onChange: (v: number) => void;
}) {
  const set = (v: number) => onChange(Math.min(max, Math.max(min, Math.round(v * 10) / 10)));
  return (
    <div>
      <span className="mb-1 block text-[9.5px] font-medium uppercase tracking-[0.06em] text-ink-faint">
        {label}
      </span>
      <div className="flex items-center rounded-md border border-line bg-canvas">
        <button
          onClick={() => set(value - step)}
          aria-label={`${label}: down`}
          className="px-2 py-1.5 text-ink-faint transition hover:text-ink"
        >
          <span aria-hidden>&minus;</span>
        </button>
        <span className="flex-1 text-center text-[12px] font-medium tabular-nums text-ink">
          {format(value)}
        </span>
        <button
          onClick={() => set(value + step)}
          aria-label={`${label}: up`}
          className="px-2 py-1.5 text-ink-faint transition hover:text-ink"
        >
          <span aria-hidden>+</span>
        </button>
      </div>
    </div>
  );
}
