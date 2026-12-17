"use client";

// ---------------------------------------------------------------------------
// Starred apps, as promo posters at the top of Home.
//
// The owner's two rules (2026-12-17): the starred apps lead the page as real
// promo posters, and a link box appears in exactly ONE place — "i dont want to
// see it on the page 2 times". So the box that used to sit in a widget down
// the grid now sits on the app's own poster, and the widget version of that
// box stands down while the app is starred (see `dropLivesOnPoster`).
//
// Shape is the "Billboard" mockup they picked: the first starred app is a
// full-width 16:7 billboard with its title set huge and the paste box laid
// over the art; everything else starred is a 2:3 portrait spine under it with
// a compact box. The art itself is drawn from the app's own hues — see
// `src/lib/new-jarvis/poster.ts` for why it is drawn and not painted.
// ---------------------------------------------------------------------------

import { BorderBeam } from "../magicui/border-beam";
import { Icon } from "../icons";
import { LinkDrop } from "./LinkDrop";
import "./posters.css";
import { PROJECTS, type CatalogProject } from "@/lib/catalog";
import { ago, noteLaunch } from "@/lib/new-jarvis/launcher";
import { dropFor, posterArt, splitPosters, type PosterArt, type PosterShape } from "@/lib/new-jarvis/poster";
import type { StudioPlugin } from "@/lib/studio/plugins";

interface Props {
  /** The starred apps, in the owner's own order. */
  favorites: StudioPlugin[];
  /** When each was last opened, for the billboard's kicker. */
  lastOpened: Map<string, number>;
  onUnstar: (slug: string) => void;
}

const CATALOG = new Map(PROJECTS.map((p) => [p.slug, p]));

/**
 * The art for one card at the shape it is drawn at. A plugin that is not in
 * the catalog still gets a poster — its single plugin hue stands in for the
 * pair — rather than an empty card.
 */
function shapedArt(project: CatalogProject | undefined, app: StudioPlugin, shape: PosterShape): PosterArt {
  return posterArt(project ?? { slug: app.slug, hue: [app.hue, app.hue], iconStyle: "rings" }, shape);
}

/** The hue pair and figure as CSS custom properties. */
function artStyle(art: PosterArt): React.CSSProperties {
  return { ["--h1" as string]: art.h1, ["--h2" as string]: art.h2 };
}

/**
 * The figure on the art. Concentric shapes for the round styles and bands for
 * the flowing ones — four rings is enough for every one of them, because the
 * CSS gives each motif its own spacing and colour. Decorative, so hidden.
 */
function Motif({ art, className }: { art: PosterArt; className: string }) {
  return (
    <div className={`${className} pm pm--${art.motif}`} aria-hidden>
      <span />
      <span />
      <span />
      <span />
    </div>
  );
}

/** A painted poster when one exists, otherwise the drawn art. */
function Art({
  art,
  project,
  eager,
  children,
}: {
  art: PosterArt;
  project: CatalogProject | undefined;
  /** The billboard is the first thing on the page: never defer it. */
  eager?: boolean;
  children?: React.ReactNode;
}) {
  if (art.image) {
    return (
      <div className="pt-art pt-art--painted" style={artStyle(art)}>
        {/* Painted at this shape, so `cover` trims a few pixels, never a
            seventh of the picture. The hues stay set for the card's hover
            border, which still comes from the app rather than the photo. */}
        <img src={art.image} alt="" loading={eager ? "eager" : "lazy"} fetchPriority={eager ? "high" : undefined} decoding="async" />
        {children}
      </div>
    );
  }
  return (
    <div className={`pt-art pt-art--${project?.category?.toLowerCase() ?? "app"}`} style={artStyle(art)}>
      <Motif art={art} className="pt-motif" />
      {children}
    </div>
  );
}

export function StarredPosters({ favorites, lastOpened, onUnstar }: Props) {
  const { lead, rest } = splitPosters(favorites);
  if (!lead) return null;

  return (
    <div className="pt">
      <Billboard app={lead} lastOpened={lastOpened} onUnstar={onUnstar} />
      {rest.length > 0 && (
        <ul className="pt-spines">
          {rest.map((p) => (
            <Spine key={p.slug} app={p} onUnstar={onUnstar} />
          ))}
        </ul>
      )}
    </div>
  );
}

function Billboard({
  app,
  lastOpened,
  onUnstar,
}: {
  app: StudioPlugin;
  lastOpened: Map<string, number>;
  onUnstar: (slug: string) => void;
}) {
  const project = CATALOG.get(app.slug);
  const art = shapedArt(project, app, "wide");
  const drop = dropFor(app.slug);
  const at = lastOpened.get(app.slug);
  const open = () => noteLaunch("app", app.slug, app.title);

  return (
    <section className="pt-board" aria-label={app.title}>
      <Art art={art} project={project} eager>
        <div className="pt-veil" aria-hidden />
      </Art>

      <button type="button" className="pt-unstar" onClick={() => onUnstar(app.slug)} aria-label={`Unpin ${app.title}`}>
        <Icon.Star width={15} height={15} fill="currentColor" aria-hidden />
      </button>

      <div className="pt-copy">
        <span className="pt-kind">
          {project?.category ?? "App"}
          {at ? ` · opened ${ago(new Date(at).toISOString())}` : ""}
        </span>

        {/* The title opens the app — the poster is the door, as it looks. */}
        <a href={app.href} target="_blank" rel="noreferrer" onClick={open} className="pt-title">
          {app.title}
        </a>
        <p className="pt-tag">{app.tag}</p>

        {drop ? (
          <div className="pt-drop pt-drop--board">
            {/* The real Magic UI component, not an imitation of it. */}
            <BorderBeam
              dataComponent="@magicui/border-beam"
              size={70}
              duration={6}
              borderWidth={1.5}
              colorFrom="#3be3ff"
              colorTo="#ffffff"
              className="rounded-full"
            />
            <LinkDrop dest={drop} size="board" />
          </div>
        ) : (
          <a href={app.href} target="_blank" rel="noreferrer" onClick={open} className="pt-open">
            Open {app.title}
          </a>
        )}
      </div>
    </section>
  );
}

function Spine({ app, onUnstar }: { app: StudioPlugin; onUnstar: (slug: string) => void }) {
  const project = CATALOG.get(app.slug);
  const art = shapedArt(project, app, "tall");
  const drop = dropFor(app.slug);
  const open = () => noteLaunch("app", app.slug, app.title);

  return (
    <li className="pt-spine">
      <a href={app.href} target="_blank" rel="noreferrer" onClick={open} className="pt-spine__a">
        <Art art={art} project={project}>
          <div className="pt-shade" aria-hidden />
        </Art>
        <span className="pt-spine__name">{app.title}</span>
      </a>

      <button type="button" className="pt-unstar pt-unstar--sm" onClick={() => onUnstar(app.slug)} aria-label={`Unpin ${app.title}`}>
        <Icon.Star width={12} height={12} fill="currentColor" aria-hidden />
      </button>

      {drop ? (
        <div className="pt-drop pt-drop--spine">
          <LinkDrop dest={drop} size="spine" />
        </div>
      ) : (
        <p className="pt-spine__open">Opens the app — takes no links</p>
      )}
    </li>
  );
}
