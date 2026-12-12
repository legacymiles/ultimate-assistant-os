// Projects every account starts with. A seed only fills a gap — it never
// overwrites a project someone has worked on (see server/store.ts withSeeds).

import { godsArmySeed } from "./projects/gods-army/seed";
import type { GameProject } from "./types";

export const SEED_PROJECTS: GameProject[] = [godsArmySeed()];
