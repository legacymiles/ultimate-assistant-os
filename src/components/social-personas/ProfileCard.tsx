"use client";

// The persona AS A PROFILE — one screen that answers "who is this, who is it
// for, how does it sound, what must it never do", in that order.
//
// What this replaces: eight fields in a definition list, which is a shape that
// reads as a form to fill in rather than as a character to work with. The facts
// were all there; nothing assembled them.
//
// The blocks are deliberately the same four the AI is handed (see
// src/lib/social-personas/profile.ts voiceCard): what the owner reads and what
// the model reads are the same thing, so there is no second place to keep in
// step and no surprise about what the AI "knows".

import { useMemo, useState } from "react";

import { Icon } from "../icons";
import { describeVoice, profileScore } from "@/lib/social-personas/profile";
import type { Persona } from "@/lib/social-personas/types";
import { Avatar } from "./bits";
import type { useProfile } from "./useProfile";
import { VoiceLookSheet } from "./VoiceLookSheet";

type Profile = ReturnType<typeof useProfile>;

export function ProfileCard({ persona, profile, onEdit }: { persona: Persona; profile: Profile; onEdit: () => void }) {
  const [sheet, setSheet] = useState<"voice" | "look" | null>(null);
  const score = useMemo(
    () => profileScore(persona, profile.samples, profile.assets),
    [persona, profile.samples, profile.assets],
  );

  const pictures = profile.assets.filter((a) => a.kind === "image" || a.kind === "video");
  const voices = profile.assets.filter((a) => a.kind === "voice");
  const onBrand = profile.samples.filter((s) => s.label === "on");

  return (
    <section className="space-y-3">
      {/* Identity ------------------------------------------------------- */}
      <div className="flex items-start gap-3 rounded-2xl border border-line bg-panel p-3 sm:p-4">
        <Avatar name={persona.name} hue={persona.hue} size={64} src={persona.avatar} alt="" />
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-xl font-semibold tracking-tight text-ink sm:text-2xl">{persona.name || "Untitled persona"}</h2>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-ink-muted">
            {persona.username && <span className="text-ink-faint">@{persona.username}</span>}
            {persona.nickname && <span className="rounded-md bg-panel-2 px-1.5 py-0.5 text-xs text-ink-muted">{persona.nickname}</span>}
          </p>
          <button
            onClick={onEdit}
            className="mt-2 inline-flex items-center gap-1.5 rounded-lg border border-line px-2.5 py-1.5 text-sm text-ink-muted hover:border-brand hover:text-ink"
          >
            <Icon.Edit width={13} height={13} /> Edit this profile
          </button>
        </div>
        <Ring percent={score.percent} done={score.done} total={score.total} />
      </div>

      {/* What the AI is told -------------------------------------------- */}
      <div className="grid gap-3 sm:grid-cols-2">
        <Block label="Purpose" icon={<Icon.Target width={13} height={13} />} text={persona.overview || persona.niche} onEdit={onEdit} ask={`Who is ${persona.name || "this persona"}, and what is it for?`}>
          {persona.contentTypes.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1">
              {persona.contentTypes.map((t) => (
                <span key={t} className="rounded-md bg-panel-2 px-1.5 py-0.5 text-xs text-ink-muted">
                  {t}
                </span>
              ))}
            </div>
          )}
        </Block>

        <Block label="Audience" icon={<Icon.Users width={13} height={13} />} text={persona.audience} onEdit={onEdit} ask="Who is it talking to? A post aimed at nobody reads like it." />

        <Block label="Voice" icon={<Icon.Waveform width={13} height={13} />} text={persona.tone} onEdit={onEdit} ask="How does it talk? Short bars, long essays, all caps?">
          <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-ink-muted">
            <span>{onBrand.length ? `${onBrand.length} writing sample${onBrand.length === 1 ? "" : "s"}` : "No samples yet"}</span>
            {describeVoice(profile.assets) && <span>· {describeVoice(profile.assets)}</span>}
          </div>
        </Block>

        <Block
          label="Never"
          icon={<Icon.Shield width={13} height={13} />}
          text={persona.avoid}
          onEdit={onEdit}
          ask="What must it never say or do? This is the guardrail it posts under."
          tone="warn"
        />
      </div>

      {/* The two things behind this screen, named and countable --------- */}
      <div className="grid gap-3 sm:grid-cols-2">
        <OpenButton
          onClick={() => setSheet("voice")}
          icon={<Icon.Mic width={16} height={16} />}
          title="Voice & samples"
          count={onBrand.length + voices.length}
          hint="How it writes, in its own words — paste examples or record a note"
          loading={profile.loading}
        />
        <OpenButton
          onClick={() => setSheet("look")}
          icon={<Icon.Image width={16} height={16} />}
          title="Look book"
          count={pictures.length}
          hint="What it looks like, so the videos made for it match"
          loading={profile.loading}
        />
      </div>

      {/* What is still missing, and why it matters ---------------------- */}
      {score.missing.length > 0 && (
        <div className="rounded-2xl border border-line bg-panel p-3">
          <h3 className="text-xs font-medium uppercase tracking-wider text-ink-faint">
            {score.done} of {score.total} filled in
          </h3>
          <ul className="mt-2 space-y-1.5">
            {score.missing.map((gap) => (
              <li key={gap.label}>
                <button
                  onClick={() => (gap.block === "look" ? setSheet("look") : gap.block === "voice" ? setSheet("voice") : onEdit())}
                  className="flex w-full items-start gap-2 rounded-lg px-1.5 py-1 text-left hover:bg-panel-2"
                >
                  <span className="mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full border border-line" />
                  <span className="min-w-0">
                    <span className="block text-sm text-ink">{gap.label}</span>
                    <span className="block text-xs text-ink-faint">{gap.why}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {profile.error && (
        <p role="status" className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-sm text-rose-200">
          {profile.error}{" "}
          <button onClick={() => void profile.reload()} className="underline hover:no-underline">
            Try again
          </button>
        </p>
      )}

      {!profile.configured && !profile.loading && (
        <p className="rounded-lg border border-line bg-panel-2 px-3 py-2 text-sm text-ink-muted">
          Samples and look-book files need the database connected. Everything else on this screen works without it.
        </p>
      )}

      {sheet && <VoiceLookSheet persona={persona} profile={profile} tab={sheet} onClose={() => setSheet(null)} />}
    </section>
  );
}

/**
 * The completeness ring.
 *
 * Big enough to read across the room, because its whole job is to be the thing
 * you notice before you notice anything else is missing.
 */
function Ring({ percent, done, total }: { percent: number; done: number; total: number }) {
  const r = 26;
  const c = 2 * Math.PI * r;
  return (
    <div data-standout className="relative hidden shrink-0 sm:block" title={`${done} of ${total} filled in`}>
      <svg width="68" height="68" viewBox="0 0 68 68" aria-hidden="true">
        <circle cx="34" cy="34" r={r} fill="none" stroke="currentColor" strokeWidth="5" className="text-panel-2" />
        <circle
          cx="34"
          cy="34"
          r={r}
          fill="none"
          stroke="currentColor"
          strokeWidth="5"
          strokeLinecap="round"
          className={percent === 100 ? "text-emerald-400" : "text-brand"}
          strokeDasharray={c}
          strokeDashoffset={c * (1 - percent / 100)}
          transform="rotate(-90 34 34)"
          style={{ transition: "stroke-dashoffset 600ms cubic-bezier(.22,1,.36,1)" }}
        />
      </svg>
      <span className="absolute inset-0 flex items-center justify-center text-sm font-semibold tabular-nums text-ink">{percent}%</span>
      <span className="sr-only">
        Profile {percent}% complete — {done} of {total} filled in
      </span>
    </div>
  );
}

function Block({
  label,
  icon,
  text,
  ask,
  onEdit,
  tone = "plain",
  children,
}: {
  label: string;
  icon: React.ReactNode;
  text: string;
  /** What to say when it is empty — a question, never "No data". */
  ask: string;
  onEdit: () => void;
  tone?: "plain" | "warn";
  children?: React.ReactNode;
}) {
  return (
    <div className={"rounded-2xl border bg-panel p-3 " + (tone === "warn" && text ? "border-amber-500/30" : "border-line")}>
      <h3 className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wider text-ink-faint">
        {icon}
        {label}
      </h3>
      {text ? (
        <p className="mt-1.5 whitespace-pre-wrap text-sm leading-relaxed text-ink">{text}</p>
      ) : (
        <button onClick={onEdit} className="mt-1.5 text-left text-sm text-ink-muted underline-offset-2 hover:text-brand hover:underline">
          {ask}
        </button>
      )}
      {children}
    </div>
  );
}

function OpenButton({
  onClick,
  icon,
  title,
  count,
  hint,
  loading,
}: {
  onClick: () => void;
  icon: React.ReactNode;
  title: string;
  count: number;
  hint: string;
  loading: boolean;
}) {
  return (
    <button
      onClick={onClick}
      className="group flex items-center gap-3 rounded-2xl border border-line bg-panel p-3 text-left hover:border-brand"
    >
      <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-panel-2 text-ink-muted group-hover:text-brand">
        {icon}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline gap-2">
          <span className="text-base font-medium text-ink">{title}</span>
          <span className="text-sm tabular-nums text-ink-faint">{loading ? "…" : count}</span>
        </span>
        <span className="mt-0.5 block text-xs text-ink-faint">{hint}</span>
      </span>
      <Icon.Chevron width={16} height={16} className="shrink-0 -rotate-90 text-ink-faint group-hover:text-brand" />
    </button>
  );
}
