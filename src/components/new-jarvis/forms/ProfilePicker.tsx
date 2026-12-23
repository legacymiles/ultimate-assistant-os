"use client";

// ---------------------------------------------------------------------------
// Your profiles, and the one this form is being answered as.
//
// Two jobs in one component on purpose. The owner asked to SEE their personal
// and business profiles here, and to CONFIRM which one a form is filled from
// before it fills — and those are the same picture. A separate read-only list
// plus a separate dropdown would be two places showing the same thing, and the
// dropdown is the version nobody checks.
//
// So: one card per profile, each showing what it can actually answer — how many
// facts, which sections, a few rows — and picking a card is the confirmation.
// The facts count is the honest signal: a business card reading "0 facts" is
// why a form came back blank, and it says so where the owner is about to press
// fill, not afterwards.
// ---------------------------------------------------------------------------

import { Icon } from "../../icons";
import { MagicCard } from "../../magicui/magic-card";
import { NumberTicker } from "../../magicui/number-ticker";
import type { ProfileCard, ScopeBoard } from "@/lib/new-jarvis/forms/scope";
import { scopeChoices } from "@/lib/new-jarvis/forms/scope";

/** A business is square and blue; a person is round and warm. Profiles' own rule. */
function tone(card: ProfileCard): { hue: number; Glyph: typeof Icon.User } {
  return card.kind === "business"
    ? { hue: card.hue ?? 208, Glyph: Icon.Building }
    : { hue: card.hue ?? 34, Glyph: Icon.User };
}

export function ProfilePicker({
  board,
  picked,
  onPick,
  onOpenProfiles,
}: {
  board: ScopeBoard;
  /** The chosen card's id, or "" for "everything on file". */
  picked: string;
  onPick: (cardId: string) => void;
  onOpenProfiles?: () => void;
}) {
  const cards = scopeChoices(board);

  if (!cards.length) {
    return (
      <p className="rounded-xl border border-line-soft bg-black/20 px-3 py-3 text-[15px] leading-relaxed text-ink-muted">
        You have no profiles yet, so a form can only be filled from your Life Record. Tell the chat below about yourself or
        your business — &quot;my shop is Northside Prints, EIN 88-1234567&quot; — and the details appear here to keep.
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      {/* The page's standout: the wall of profile cards you choose between.
          Deliberately made of content, not motion — the spotlight on each card
          is a nicety, so with reduced motion on the wall is still all there. */}
      <ul
        className="grid gap-2 sm:grid-cols-2"
        role="radiogroup"
        aria-label="Whose form is this"
        data-standout="the wall of profile cards, each showing what it can answer"
      >
        {cards.map((card) => {
          const on = card.id === picked;
          const { hue, Glyph } = tone(card);
          return (
            <li key={card.id}>
              <MagicCard
                mode="gradient"
                gradientColor={`hsl(${hue} 90% 60%)`}
                gradientOpacity={on ? 0.2 : 0.1}
                gradientSize={200}
                className="h-full rounded-xl"
                data-component="magicui/magic-card"
              >
                <button
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => onPick(on ? "" : card.id)}
                  className={`flex h-full w-full flex-col gap-2 rounded-xl border px-3 py-3 text-left transition ${
                    on ? "border-accent/70 bg-accent/5" : "border-transparent hover:bg-white/[0.03]"
                  }`}
                >
                  <span className="flex items-start gap-2.5">
                    <span
                      aria-hidden
                      className={`grid size-9 shrink-0 place-items-center text-canvas ${
                        card.kind === "business" ? "rounded-lg" : "rounded-full"
                      }`}
                      style={{ background: `hsl(${hue} 80% 55%)` }}
                    >
                      <Glyph width={17} height={17} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-base font-semibold text-ink">{card.name}</span>
                      <span className="block truncate text-[15px] text-ink-muted">
                        {card.label}
                        {card.sub ? ` · ${card.sub}` : ""}
                      </span>
                    </span>
                    {on && (
                      <span aria-hidden className="grid size-5 shrink-0 place-items-center rounded-full bg-accent text-canvas">
                        <Icon.Check width={12} height={12} />
                      </span>
                    )}
                  </span>

                  <span className="flex flex-wrap items-baseline gap-x-2 gap-y-1 text-[15px] text-ink-muted">
                    <span className="font-semibold tabular-nums text-ink">
                      <NumberTicker value={card.facts} />
                    </span>
                    <span>{card.facts === 1 ? "saved detail" : "saved details"}</span>
                    {card.example && (
                      <span className="rounded-full border border-line-soft px-1.5 py-px text-[15px] text-ink-muted">example</span>
                    )}
                  </span>

                  {card.sections.length > 0 && (
                    <span className="flex flex-wrap gap-1">
                      {card.sections.slice(0, 4).map((s) => (
                        <span key={s} className="rounded-full border border-line-soft px-1.5 py-px text-[15px] text-ink-muted">
                          {s}
                        </span>
                      ))}
                      {card.sections.length > 4 && (
                        <span className="text-[15px] text-ink-muted">+{card.sections.length - 4}</span>
                      )}
                    </span>
                  )}

                  {card.sample.length > 0 && (
                    <span className="flex flex-col gap-0.5 border-t border-line-soft pt-1.5 text-[15px]">
                      {card.sample.slice(0, 3).map((row) => (
                        <span key={row.k} className="flex gap-1.5 truncate">
                          <span className="shrink-0 text-ink-muted">{row.k}</span>
                          <span className="truncate text-ink-muted">{row.v}</span>
                        </span>
                      ))}
                    </span>
                  )}

                  {!card.facts && (
                    <span className="text-[15px] leading-snug text-amber-300/90">
                      Nothing saved on this one yet — a form filled as {card.name} would come back blank. Tell the chat its
                      details.
                    </span>
                  )}
                </button>
              </MagicCard>
            </li>
          );
        })}
      </ul>

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => onPick("")}
          aria-pressed={!picked}
          className={`min-h-11 rounded-lg border px-3 py-1.5 text-[15px] font-medium transition ${
            picked ? "border-line bg-panel text-ink-muted hover:bg-elevated hover:text-ink" : "border-accent/60 bg-accent/10 text-ink"
          }`}
        >
          Everything on file
        </button>
        {onOpenProfiles && (
          <button
            type="button"
            onClick={onOpenProfiles}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-line bg-panel px-3 py-1.5 text-[15px] font-medium text-ink-muted transition hover:bg-elevated hover:text-ink"
          >
            <Icon.Launch width={12} height={12} /> Edit them in Profiles
          </button>
        )}
      </div>
    </div>
  );
}
