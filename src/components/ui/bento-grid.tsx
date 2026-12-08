// Magic UI — Bento Grid. https://magicui.design/docs/components/bento-grid
// Installed from the @magicui registry (components.json), kept as the registry
// ships it apart from two substitutions this repo needs:
//   * `cn` comes from this repo's own utils;
//   * the registry's `Button` + `@radix-ui/react-icons` ArrowRightIcon are one
//     link and one chevron. Pulling in shadcn's Button, radix-slot and CVA for
//     those would be three dependencies for an arrow, so the link is inlined
//     and the arrow is this repo's own icon set.
// A re-add from the registry restores those imports; put these two back.

import { type ComponentPropsWithoutRef, type ReactNode } from "react";

import { cn } from "@/lib/utils";
import { Icon } from "../icons";

interface BentoGridProps extends ComponentPropsWithoutRef<"div"> {
  children: ReactNode;
  className?: string;
}

interface BentoCardProps extends ComponentPropsWithoutRef<"div"> {
  name: string;
  className: string;
  background: ReactNode;
  /** Narrowed from the registry's bare `React.ElementType`, which types the
   *  className this component passes it as `never` under this repo's React 19
   *  types. Same shape, it just type-checks. */
  Icon: React.ComponentType<{ className?: string }>;
  description: string;
  href: string;
  cta: string;
}

const BentoGrid = ({ children, className, ...props }: BentoGridProps) => {
  return (
    <div className={cn("grid w-full auto-rows-[22rem] grid-cols-3 gap-4", className)} {...props}>
      {children}
    </div>
  );
};

const BentoCard = ({
  name,
  className,
  background,
  Icon: Glyph,
  description,
  href,
  cta,
  ...props
}: BentoCardProps) => (
  <div
    key={name}
    className={cn(
      "group relative col-span-3 flex flex-col justify-between overflow-hidden rounded-xl",
      "bg-background [box-shadow:0_0_0_1px_rgba(0,0,0,.03),0_2px_4px_rgba(0,0,0,.05),0_12px_24px_rgba(0,0,0,.05)]",
      "transform-gpu [box-shadow:0_-20px_80px_-20px_#ffffff1f_inset] [border:1px_solid_rgba(255,255,255,.1)]",
      className,
    )}
    {...props}
  >
    <div>{background}</div>
    <div className="p-4">
      <div className="pointer-events-none z-10 flex transform-gpu flex-col gap-1 transition-all duration-300 lg:group-hover:-translate-y-10">
        <Glyph className="h-12 w-12 origin-left transform-gpu text-ink-muted transition-all duration-300 ease-in-out group-hover:scale-75" />
        <h3 className="text-xl font-semibold text-ink">{name}</h3>
        <p className="max-w-lg text-ink-faint">{description}</p>
      </div>

      <div className="pointer-events-none flex w-full translate-y-0 transform-gpu flex-row items-center transition-all duration-300 group-hover:translate-y-0 group-hover:opacity-100 lg:hidden">
        <a href={href} className="pointer-events-auto inline-flex items-center p-0 text-sm font-medium text-brand hover:underline">
          {cta}
          <Icon.ArrowRight width={14} height={14} className="ms-2" />
        </a>
      </div>
    </div>

    <div className="pointer-events-none absolute bottom-0 hidden w-full translate-y-10 transform-gpu flex-row items-center p-4 opacity-0 transition-all duration-300 group-hover:translate-y-0 group-hover:opacity-100 lg:flex">
      <a href={href} className="pointer-events-auto inline-flex items-center p-0 text-sm font-medium text-brand hover:underline">
        {cta}
        <Icon.ArrowRight width={14} height={14} className="ms-2" />
      </a>
    </div>

    <div className="pointer-events-none absolute inset-0 transform-gpu transition-all duration-300 group-hover:bg-neutral-800/10" />
  </div>
);

export { BentoCard, BentoGrid };
