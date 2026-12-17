"use client";

// ---------------------------------------------------------------------------
// The same post, as each platform will actually show it.
//
// One caption box is not a preview. TikTok cuts at about a line, Facebook's
// feed plays silent to people who read rather than listen, YouTube is the only
// one of the five that shows a title, and X counts 280 characters whatever the
// other four allow. Those differences are exactly what the owner needs to see
// BEFORE approving, so this renders the post per channel with a switcher on the
// post itself, and says in plain words what each one will do to it (R3).
//
// Every rule and number lives in src/lib/social-personas/preview.ts, tested
// there. This file only draws.
// ---------------------------------------------------------------------------

import { useEffect, useState } from "react";
import { PLATFORM_SPECS, platformsFor, previewFor } from "@/lib/social-personas/preview";
import { SOCIAL_PLATFORMS, type Draft, type Persona, type SocialPlatform } from "@/lib/social-personas/types";
import { Avatar, PlatformDot } from "./bits";

/** The phone frame the post sits in, shaped like the platform judges it. */
const FRAME: Record<string, string> = {
  "9:16": "aspect-[9/16] max-h-[26rem]",
  "1:1": "aspect-square",
  "16:9": "aspect-video",
};

export function PostPreview({ draft, persona }: { draft: Draft; persona: Persona }) {
  // Its own channels first; a persona with none still gets to see the shapes,
  // because "what would this look like on TikTok" is a fair question before the
  // account exists.
  const own = platformsFor(persona);
  const choices: SocialPlatform[] = own.length ? own : SOCIAL_PLATFORMS;
  const [platform, setPlatform] = useState<SocialPlatform>(choices[0]);
  useEffect(() => {
    if (!choices.includes(platform)) setPlatform(choices[0]);
  }, [choices, platform]);

  const p = previewFor(draft, persona, platform);

  return (
    <section className="space-y-2" data-standout aria-label="How this post will look">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-sm font-semibold">How it will look</h4>
        {/* Big enough to hit with a thumb, labelled in words, never an icon
            alone — the Obvious Features Law. */}
        <div className="inline-flex flex-wrap gap-1 rounded-lg border border-line p-0.5" role="tablist" aria-label="Channel">
          {choices.map((c) => (
            <button
              key={c}
              role="tab"
              aria-selected={platform === c}
              onClick={() => setPlatform(c)}
              className={
                "flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition " +
                (platform === c ? "bg-elevated text-ink" : "text-ink-muted hover:text-ink")
              }
            >
              <PlatformDot platform={c} />
              {PLATFORM_SPECS[c].label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-[minmax(0,15rem)_minmax(0,1fr)]">
        {/* The post itself */}
        <div className="overflow-hidden rounded-xl border border-line bg-black/40">
          <div className={"relative w-full bg-gradient-to-b from-white/10 to-transparent " + (FRAME[p.spec.aspect] ?? "aspect-video")}>
            <div className="absolute inset-0 flex items-center justify-center text-[11px] text-ink-muted">
              {draft.media ? draft.media.name : "no video yet"}
            </div>
            {!p.spec.soundOn && (
              <span className="absolute right-1.5 top-1.5 rounded bg-black/70 px-1.5 py-0.5 text-[10px] text-ink-muted">silent</span>
            )}
            <span className="absolute bottom-1.5 left-1.5 rounded bg-black/70 px-1.5 py-0.5 text-[10px] text-ink-muted">{p.spec.aspect}</span>
          </div>
          <div className="space-y-1.5 p-2.5">
            <div className="flex items-center gap-1.5">
              <Avatar name={persona.name} hue={persona.hue} size={22} src={persona.avatar} alt="" />
              <span className="truncate text-xs font-medium">{p.handle ?? persona.name}</span>
            </div>
            {p.title && <p className="text-xs font-semibold leading-snug">{p.title}</p>}
            <p className="text-[11.5px] leading-snug text-ink-muted">
              {p.firstLine || <span className="italic">no caption yet</span>}
            </p>
            {p.caption.length > p.firstLine.length && <span className="text-[10.5px] text-ink-muted">…more</span>}
          </div>
        </div>

        {/* What this channel does to it */}
        <div className="space-y-2 text-xs">
          <dl className="grid grid-cols-2 gap-x-3 gap-y-1">
            <Fact label="Caption" value={`${p.caption.length} / ${p.spec.captionMax}`} bad={p.over > 0} />
            <Fact label="Shows first" value={`~${p.spec.firstLineChars} chars`} />
            <Fact label="Shape" value={p.spec.aspect} />
            <Fact label="Sound" value={p.spec.soundOn ? "on" : "off by default"} />
            {p.spec.showsTitle && <Fact label="Title" value={`${(p.title ?? "").length} / ${p.spec.titleMax}`} bad={p.titleOver > 0} />}
            <Fact label="Account" value={p.handle ? (p.connected ? "connected" : "typed in, not connected") : "none yet"} bad={!p.handle} />
          </dl>

          {p.warnings.length > 0 ? (
            <ul className="space-y-1">
              {p.warnings.map((w) => (
                <li key={w} className="rounded-md border border-line-soft bg-black/20 px-2 py-1.5 leading-snug text-ink-muted">
                  {w}
                </li>
              ))}
            </ul>
          ) : (
            <p className="rounded-md border border-line-soft bg-black/20 px-2 py-1.5 text-ink-muted">
              Nothing to fix — this one is ready for {p.spec.label}.
            </p>
          )}
        </div>
      </div>
    </section>
  );
}

function Fact({ label, value, bad = false }: { label: string; value: string; bad?: boolean }) {
  return (
    <>
      <dt className="text-ink-muted">{label}</dt>
      <dd className={bad ? "font-medium text-amber-300" : "font-medium"}>{value}</dd>
    </>
  );
}
