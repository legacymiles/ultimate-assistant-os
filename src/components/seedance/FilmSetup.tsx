"use client";

// ---------------------------------------------------------------------------
// Film setup — what every prompt on the timeline inherits.
//
// The owner asked for two things by name: "add the 'how it looks' and 'how its
// cut' style options to the film setup in the director tab", and "film setup
// stays the same from original prompt unless users change anything in it".
//
// So the panel leads with those two rails, and every row carries the one fact
// that makes inheritance readable at a glance:
//
//   amber dot   inherited — this is the reel's answer
//   cyan dot    changed here — this moment overrides the reel
//
// The same component serves the reel (where nothing can be "inherited", so the
// dots read set / unset) and a single prompt (where they read the real thing).
// One component, because a rail that behaves differently in two places is a
// rail nobody trusts.
// ---------------------------------------------------------------------------

import { useMemo, useState } from "react";
import { LOOKS, cutImage, lookImage } from "@/lib/seedance/create/styles";
import { specOf } from "@/lib/seedance/create/mix";
import {
  cutName,
  cutPlain,
  cutRate,
  lookName,
  lookPlain,
  type FilmSetup as Setup,
} from "@/lib/seedance/filmSetup";
import type { DirectorPreset } from "@/lib/seedance/presets/types";
import type { RenderingStyleId } from "@/lib/seedance/taxonomy";
import { Icon } from "../icons";

export interface FilmSetupProps {
  /** What this level says for itself. A block leaves a rail out to inherit it. */
  own: Setup;
  /**
   * What it would inherit. Undefined at reel level — the reel inherits from
   * nobody, and pretending otherwise would invent a parent that does not exist.
   */
  inherited?: Setup;
  presets: DirectorPreset[];
  /** The song's tempo, so the pace is described in this song's seconds. */
  bpm: number;
  onLook: (id: RenderingStyleId | null) => void;
  onCut: (id: string | null) => void;
}

export function FilmSetup({ own, inherited, presets, bpm, onLook, onCut }: FilmSetupProps) {
  const atReel = inherited === undefined;
  const look = own.look ?? inherited?.look;
  const cut = own.cut ?? inherited?.cut;

  return (
    <div className="flex flex-col">
      <Rail
        title="Art style"
        /* Never "Auto": the Create screen calls an unset style the director's
           choice, and one app must not have two names for one state. */
        value={lookName(look) ?? "Director's choice"}
        note={lookPlain(look) ?? "Whatever the chosen cut would pick."}
        image={look ? lookImage(look as RenderingStyleId) : null}
        here={Boolean(own.look)}
        atReel={atReel}
        onClear={() => onLook(null)}
      >
        <div className="flex gap-2 overflow-x-auto pb-3">
          {LOOKS.map((l) => (
            <Pick
              key={l.id}
              image={l.image}
              label={l.name}
              on={look === l.id}
              onClick={() => onLook(look === l.id && own.look ? null : l.id)}
            />
          ))}
        </div>
      </Rail>

      <CutRail
        cut={cut}
        own={own.cut}
        presets={presets}
        bpm={bpm}
        atReel={atReel}
        onCut={onCut}
      />
    </div>
  );
}

// ---------------------------------------------------------------------------

function CutRail({
  cut,
  own,
  presets,
  bpm,
  atReel,
  onCut,
}: {
  cut: string | undefined;
  own: string | undefined;
  presets: DirectorPreset[];
  bpm: number;
  atReel: boolean;
  onCut: (id: string | null) => void;
}) {
  const rate = cutRate(cut, presets, bpm);
  // A mix is two presets at a ratio; its thumbnail is the dominant half's, so
  // the row still shows a picture instead of a blank square.
  const spec = cut ? specOf(cut) : null;
  const face = spec ? (spec.blend > 0.5 && spec.b ? spec.b : spec.a) : null;

  return (
    <Rail
      title="VFX editing style"
      value={cutName(cut, presets) ?? "Director's choice"}
      note={cutPlain(cut, presets, bpm) ?? "The cut that suits what you asked for."}
      image={face ? cutImage(face) : null}
      badge={rate ? `${rate} cuts a minute` : undefined}
      here={Boolean(own)}
      atReel={atReel}
      onClear={() => onCut(null)}
    >
      <div className="flex gap-2 overflow-x-auto pb-3">
        {presets.map((p) => (
          <Pick
            key={p.id}
            image={cutImage(p.id)}
            label={p.name}
            on={cut === p.id}
            onClick={() => onCut(cut === p.id && own ? null : p.id)}
          />
        ))}
      </div>
      <p className="pb-3 text-[10.5px] leading-relaxed text-ink-faint">
        Mixing two cuts is on the Create screen. A mix picked there arrives here whole and
        keeps its exact blend.
      </p>
    </Rail>
  );
}

function Rail({
  title,
  value,
  note,
  image,
  badge,
  here,
  atReel,
  onClear,
  children,
}: {
  title: string;
  value: string;
  note: string;
  image: string | null;
  badge?: string;
  /** This level answered the rail itself, rather than inheriting it. */
  here: boolean;
  atReel: boolean;
  onClear: () => void;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const state = atReel
    ? here
      ? "Set for the whole reel"
      : "Not set — the director chooses"
    : here
      ? "Changed for this moment only"
      : "Inherited from the reel";

  return (
    <details
      className="mvd-rl border-b border-line last:border-b-0"
      open={open}
      onToggle={(e) => setOpen((e.currentTarget as HTMLDetailsElement).open)}
    >
      <summary className="flex items-center gap-3 py-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
        <span className="mvd-dot" data-here={here ? "1" : "0"} aria-hidden />
        <span
          className="mvd-th h-[42px] w-[56px] shrink-0 rounded-[10px] border border-line bg-cover bg-center"
          data-set={image ? "1" : "0"}
          style={image ? { backgroundImage: `url(${image})` } : undefined}
          aria-hidden
        />
        <span className="min-w-0">
          <span className="block text-[13px] font-semibold text-ink">{title}</span>
          <span className="block truncate text-[11.5px] text-ink-muted">{value}</span>
          <span className="sr-only">{state}</span>
        </span>
        <span className="ml-auto flex shrink-0 items-center gap-1.5">
          {badge && (
            <span className="hidden rounded-full border border-line px-2 py-1 text-[10px] tabular-nums text-ink-faint sm:inline">
              {badge}
            </span>
          )}
          <span
            className={
              "rounded-full border px-2.5 py-1 text-[11px] transition " +
              (here
                ? "border-accent/40 bg-accent/10 text-accent"
                : "border-line text-ink-faint")
            }
          >
            {open ? "Close" : "Change"}
          </span>
        </span>
      </summary>

      <p className="pb-2 pl-[82px] text-[11.5px] leading-relaxed text-ink-faint">{note}</p>
      <div className="pl-[82px]">{children}</div>

      {here && (
        <button
          onClick={onClear}
          className="mb-3 ml-[82px] inline-flex items-center gap-1.5 rounded-full border border-line px-2.5 py-1 text-[11px] text-ink-muted transition hover:border-accent hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          <Icon.Close width={10} height={10} />
          {atReel ? "Let the director choose" : "Go back to the reel's answer"}
        </button>
      )}
    </details>
  );
}

function Pick({
  image,
  label,
  on,
  onClick,
}: {
  image: string;
  label: string;
  on: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={on}
      className="mvd-pick w-[74px] shrink-0 text-center focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
    >
      <i
        className="block h-[50px] rounded-[9px] border border-line bg-panel-2 bg-cover bg-center"
        style={{ backgroundImage: `url(${image})` }}
      />
      <span className="mt-1.5 block truncate text-[10.5px] text-ink-faint">{label}</span>
    </button>
  );
}

/** The one line the stage shows under the film: both rails, as names. */
export function useSetupLine(setup: Setup, presets: DirectorPreset[]): string {
  return useMemo(() => {
    const parts = [lookName(setup.look), cutName(setup.cut, presets)].filter(Boolean);
    return parts.length ? parts.join(" · ") : "Director's choice";
  }, [setup.look, setup.cut, presets]);
}
