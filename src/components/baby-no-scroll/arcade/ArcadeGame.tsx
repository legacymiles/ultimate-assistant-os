"use client";

// ---------------------------------------------------------------------------
// Every arcade game by id, each its own chunk so the library downloads only
// the game being played. The original baby games take no props (they never
// win or lose); the new ones take ArcadeGameProps.
// ---------------------------------------------------------------------------

import dynamic from "next/dynamic";
import type { ComponentType } from "react";
import type { ArcadeId } from "@/lib/baby-no-scroll/ages";
import type { GameId } from "@/lib/baby-no-scroll/types";
import { GameStage } from "../GameStage";
import type { ArcadeGameProps } from "./types";

const load = (f: () => Promise<ComponentType<ArcadeGameProps>>) => dynamic(f, { ssr: false });

const NEW: Partial<Record<ArcadeId, ComponentType<ArcadeGameProps>>> = {
  race: load(() => import("../games/RaceTrack").then((m) => m.RaceTrack)),
  rescue: load(() => import("../games/AnimalRescue").then((m) => m.AnimalRescue)),
  shapes: load(() => import("../games/ShapeBuilder").then((m) => m.ShapeBuilder)),
  memory: load(() => import("../games/MemoryPairs").then((m) => m.MemoryPairs)),
  count: load(() => import("../games/CountFeed").then((m) => m.CountFeed)),
  messages: load(() => import("../games/Messages").then((m) => m.Messages)),
  turbo: load(() => import("../games/TurboTrack").then((m) => m.TurboTrack)),
  catcher: load(() => import("../games/StarCatcher").then((m) => m.StarCatcher)),
  puzzle: load(() => import("../games/PuzzleAdventure").then((m) => m.PuzzleAdventure)),
  colorlab: load(() => import("../games/ColorLab").then((m) => m.ColorLab)),
  city: load(() => import("../games/CityBuilder").then((m) => m.CityBuilder)),
  musicmaker: load(() => import("../games/MusicMaker").then((m) => m.MusicMaker)),
  blast: load(() => import("../games/SpaceBlasters").then((m) => m.SpaceBlasters)),
  dash: load(() => import("../games/DinoDash").then((m) => m.DinoDash)),
  fishing: load(() => import("../games/FishingFriends").then((m) => m.FishingFriends)),
  sort: load(() => import("../games/TidyTime").then((m) => m.TidyTime)),
  tower: load(() => import("../games/BlockTower").then((m) => m.BlockTower)),
  popup: load(() => import("../games/PopUpPals").then((m) => m.PopUpPals)),
};

export function ArcadeGame({ id, ...props }: ArcadeGameProps & { id: ArcadeId }) {
  const Game = NEW[id];
  if (Game) return <Game {...props} />;
  // The original eleven: every touch is correct, nothing to win.
  return <GameStage game={id as GameId} />;
}
