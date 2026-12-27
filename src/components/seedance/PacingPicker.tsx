"use client";

// ---------------------------------------------------------------------------
// Custom VFX pacing — how a stretch of the video is cut and moves. Ten presets
// from calmest (1 Slow Burn) to wildest (10 Chaos Mode); the preset sets the
// pace, the owner's prompt sets what happens. Used in a shot's sheet (the
// pacing follows that shot) and for a block on the VFX pacing lane.
// ---------------------------------------------------------------------------

import { PACING, RESPONSES, pacing, type DirectionBlock, type PacingId, type ResponseId } from "@/lib/seedance/direction/vfxBlocks";

export function PacingPicker({
  block,
  onPick,
  onPatch,
  onRemove,
  removeLabel = "No custom pacing — use the VFX editing style",
}: {
  block: DirectionBlock | null;
  /** A preset tapped: set it (creating the block if there is none). */
  onPick: (id: PacingId) => void;
  onPatch: (patch: Partial<DirectionBlock>) => void;
  onRemove?: () => void;
  removeLabel?: string;
}) {
  const on = block ? pacing(block.pacing) : null;
  return (
    <div className="space-y-2" data-component="@originui/radio-card-group">
      <div role="radiogroup" aria-label="Custom VFX pacing" className="grid grid-cols-2 gap-1.5">
        {PACING.map((p) => {
          const picked = block?.pacing === p.id;
          return (
            <button
              key={p.id}
              type="button"
              role="radio"
              aria-checked={picked}
              onClick={() => onPick(p.id)}
              title={p.short}
              className="flex min-h-[44px] items-center gap-2 rounded-lg border px-2 py-1.5 text-left transition hover:border-ink-muted focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent"
              style={{
                borderColor: picked ? `oklch(0.74 0.16 ${p.hue})` : "var(--color-line)",
                background: picked ? `oklch(0.4 0.12 ${p.hue} / 0.35)` : "transparent",
              }}
            >
              <span
                className="grid h-6 w-6 shrink-0 place-items-center rounded-md text-[10.5px] font-bold tabular-nums"
                style={{ background: `oklch(0.4 0.12 ${p.hue} / 0.5)`, color: `oklch(0.86 0.12 ${p.hue})` }}
              >
                {p.n}
              </span>
              <span className="min-w-0 truncate text-[12px] font-semibold text-ink">{p.name}</span>
            </button>
          );
        })}
      </div>

      {on && block && (
        <div className="space-y-2.5 rounded-lg border border-line bg-canvas/50 p-2.5">
          <p className="text-[11.5px] leading-relaxed text-ink-muted">{on.short}</p>
          <ul className="flex flex-wrap gap-1">
            {on.does.map((d) => (
              <li key={d} className="rounded-full border border-line px-2 py-0.5 text-[10.5px] text-ink-muted">
                {d}
              </li>
            ))}
          </ul>
          <label className="block">
            <span className="flex items-baseline justify-between text-[11px] text-ink-muted">
              Intensity <b className="font-semibold tabular-nums text-ink">{Math.round(block.intensity * 100)}%</b>
            </span>
            <input
              type="range"
              min={0}
              max={100}
              value={Math.round(block.intensity * 100)}
              onChange={(e) => onPatch({ intensity: Number(e.target.value) / 100 })}
              aria-label="Pacing intensity"
              className="sd-range w-full"
            />
          </label>
          <label className="block">
            <span className="text-[11px] text-ink-muted">Reacts to</span>
            <select
              value={block.response}
              onChange={(e) => onPatch({ response: e.target.value as ResponseId })}
              className="mt-1 w-full rounded-lg border border-line bg-canvas px-2 py-2 text-[12.5px] text-ink"
              aria-label="What the pacing reacts to in the music"
            >
              {RESPONSES.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name} — {r.short}
                </option>
              ))}
            </select>
          </label>
          {onRemove && (
            <button type="button" onClick={onRemove} className="text-[11px] font-medium text-ink-muted underline decoration-line underline-offset-2 hover:text-ink">
              {removeLabel}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
