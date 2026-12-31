import type { PileView } from "@/lib/images-videos/types";

/** The pile for photos that fit nowhere. The server gives it this name. */
export const isNotSure = (p: Pick<PileView, "kind" | "label">) => p.kind === "other" && p.label === "Not sure";
