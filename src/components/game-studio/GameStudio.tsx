"use client";

// ---------------------------------------------------------------------------
// Game Studio — make a game, and finish the ones in progress.
//
// Projects (default) is the reference-to-game pipeline: references, blueprint,
// assets, engine, live preview, real playtests and visual QA per game.
//
// Catalog is the browsable wall of every PS4/PS5 title in the catalog — a
// static page under public/game-catalog/ framed same-origin (GameCatalog.tsx).
//
// The StudioHome shell with Game Creator mounted `embedded` as Create, and the
// Unfinished games shelf beside it. /apps/game-creator redirects to Create;
// game detail pages stay at /apps/game-creator/<id>.
// ---------------------------------------------------------------------------

import dynamic from "next/dynamic";
import { HomeSkeleton, StudioHome, type SectionComponent } from "../studio-home/StudioHome";
import { GAME_DEFAULT, GAME_REMEMBER, GAME_SECTIONS, type GameSection } from "@/lib/studio-home/games";

const COMPONENTS: Record<GameSection, SectionComponent> = {
  projects: dynamic(() => import("./GameProjects").then((m) => m.GameProjects), {
    ssr: false,
    loading: () => <HomeSkeleton />,
  }),
  catalog: dynamic(() => import("./GameCatalog").then((m) => m.GameCatalog), {
    ssr: false,
    loading: () => <HomeSkeleton shape="grid" />,
  }),
  create: dynamic(() => import("../game-creator/GameCreator").then((m) => m.GameCreator), {
    ssr: false,
    loading: () => <HomeSkeleton shape="grid" />,
  }),
  unfinished: dynamic(() => import("./UnfinishedGames").then((m) => m.UnfinishedGames), {
    ssr: false,
    loading: () => <HomeSkeleton />,
  }),
};

export function GameStudio({ initialSection }: { initialSection: GameSection | null }) {
  return (
    <StudioHome
      brand={{ name: "Game", em: "Studio", tagline: "Give it a reference, get a playable game — with proof", icon: "Flag" }}
      sections={GAME_SECTIONS}
      components={COMPONENTS}
      rememberKey={GAME_REMEMBER}
      initialSection={initialSection}
      defaultSection={GAME_DEFAULT}
    />
  );
}
