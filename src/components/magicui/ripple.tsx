// Magic UI "Ripple" (magicui.design/r/ripple), fitted to the circle it sits
// behind instead of a fixed pixel size.

import "./ripple.css";

export function Ripple({ rings = 3, reach = 1.65, className = "" }: { rings?: number; reach?: number; className?: string }) {
  return (
    <span aria-hidden data-component="@magicui/ripple" className={`mui-ripple ${className}`} style={{ ["--reach" as string]: reach }}>
      {Array.from({ length: rings }, (_, i) => (
        <i key={i} style={{ animationDelay: `${i * 0.85}s` }} />
      ))}
    </span>
  );
}
