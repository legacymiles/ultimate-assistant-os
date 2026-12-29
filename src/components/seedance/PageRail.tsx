import type { ReactNode } from "react";
import "./page-rail.css";

/** The page introducing itself. Not a menu: every line names something already on this page. */
export function PageRail({ page, items }: { page: string; items: { icon: ReactNode; name: string; line: string }[] }) {
  return (
    <ul className="pgr" data-rail={page} aria-label="What you can do here">
      {items.map((x) => (
        <li key={x.name}>
          {x.icon}
          <b>{x.name}</b>
          <span>{x.line}</span>
        </li>
      ))}
    </ul>
  );
}
