"use client";

// Magic UI's Bento Grid (https://magicui.design/r/bento-grid.json, MIT), ported
// from its registry source. Changes, all for this repo rather than taste:
//   - className joined with tailwind-merge directly, as border-beam.tsx and
//     magic-card.tsx do. It has to be the merging one here and not the hub's
//     plain `cn`: the registry's card is `col-span-3` by default and expects
//     the caller's own span to replace it, which a joiner would not do — every
//     tile would come out full width.
//   - the registry's `@radix-ui/react-icons` arrow and its shadcn `Button` are
//     not installed here, so the call to action is a plain button or anchor
//     with an inline SVG arrow.
//   - `href`/`cta` become optional, and `onOpen` was added beside them: the
//     tiles this grid was ported for open an album in place (state), not a
//     page, and a link that goes nowhere is worse than a button.
//   - `Icon` is optional too. A card whose `background` IS the subject — an
//     album's own photographs — does not want a glyph sitting on top of it.
//   - the registry's hardcoded light/dark box-shadows and `bg-background` are
//     swapped for this app's surfaces, because its tokens are not defined here.
//   - the lift and the call to action hold still under `prefers-reduced-motion`
//     (a `motion-reduce:` variant), like the beam and the spotlight.
// Everything else — the auto-rows grid, the span-by-className sizing, the text
// block that rises to make room for the call to action on hover, and the
// hover wash over the whole card — is the registry's own behaviour.

import { type ComponentPropsWithoutRef, type ReactNode } from "react";
import { twMerge } from "tailwind-merge";

interface BentoGridProps extends ComponentPropsWithoutRef<"div"> {
  children: ReactNode;
  className?: string;
}

interface BentoCardProps extends Omit<ComponentPropsWithoutRef<"div">, "onClick"> {
  /** The card's title. */
  name: string;
  className?: string;
  /** Whatever fills the card behind its words — a photograph, a wash, a pattern. */
  background?: ReactNode;
  /** Typed as a component taking a className — the registry's bare
   *  `React.ElementType` resolves its props to `never` under this repo's
   *  stricter settings, so `className` could not be handed to it. */
  Icon?: React.ComponentType<{ className?: string }>;
  description?: ReactNode;
  /** A link, for a card that goes to a page. */
  href?: string;
  /** Or a handler, for a card that opens something in place. */
  onOpen?: () => void;
  /** The words on the call to action. Nothing is rendered without it. */
  cta?: string;
  /** The call to action's colour. Amber is this grid's first caller; a page on
   *  another accent passes its own, so one tile is not the odd hue out. */
  ctaClassName?: string;
  /** A card that cannot be opened yet: dimmed, and its call to action gone. */
  disabled?: boolean;
  children?: ReactNode;
}

const BentoGrid = ({ children, className, ...props }: BentoGridProps) => (
  <div className={twMerge("grid w-full auto-rows-[22rem] grid-cols-3 gap-4", className)} {...props}>
    {children}
  </div>
);

const Arrow = () => (
  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden>
    <path d="M5 12h13M13 6l6 6-6 6" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

const BentoCard = ({
  name,
  className,
  background,
  Icon,
  description,
  href,
  onOpen,
  cta,
  ctaClassName,
  disabled,
  children,
  ...props
}: BentoCardProps) => {
  const action = cta && !disabled ? (
    <span className={twMerge("pointer-events-none flex items-center gap-1.5 text-[11px] font-medium text-amber-200", ctaClassName)}>
      {cta}
      <Arrow />
    </span>
  ) : null;

  return (
    <div
      key={name}
      className={twMerge(
        "group relative col-span-3 flex flex-col justify-between overflow-hidden rounded-[18px]",
        "border border-line bg-gradient-to-br from-panel-2 to-panel",
        "shadow-[inset_0_1px_0_rgba(255,255,255,0.04),0_18px_44px_-26px_rgba(0,0,0,0.9)]",
        "transition-[border-color,box-shadow,transform] duration-300",
        disabled
          ? "opacity-50"
          : "hover:-translate-y-px hover:border-amber-400/40 hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_24px_56px_-24px_rgba(0,0,0,0.95),0_0_0_1px_rgba(245,158,11,0.13)] motion-reduce:hover:translate-y-0",
        className,
      )}
      {...props}
    >
      {background}
      <div className="pointer-events-none relative z-10 mt-auto flex transform-gpu flex-col gap-1.5 p-4 transition-transform duration-300 group-hover:-translate-y-5 motion-reduce:group-hover:translate-y-0">
        {Icon ? <Icon className="h-7 w-7 origin-left transform-gpu text-ink-muted transition-transform duration-300 group-hover:scale-75" /> : null}
        <h3 className="text-[15px] font-bold tracking-tight text-ink">{name}</h3>
        {description ? <p className="text-[11px] leading-relaxed text-ink-muted">{description}</p> : null}
        {children}
      </div>
      {action ? (
        <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 flex translate-y-5 transform-gpu items-center p-4 opacity-0 transition-[transform,opacity] duration-300 group-hover:translate-y-0 group-hover:opacity-100 motion-reduce:translate-y-0">
          {href ? (
            <a href={href} className="pointer-events-auto">
              {action}
            </a>
          ) : (
            action
          )}
        </div>
      ) : null}
      {onOpen && !disabled ? (
        <button
          type="button"
          onClick={onOpen}
          aria-label={`Open ${name}`}
          className="absolute inset-0 z-20 cursor-pointer rounded-[18px] focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/60"
        />
      ) : null}
    </div>
  );
};

export { BentoCard, BentoGrid };
