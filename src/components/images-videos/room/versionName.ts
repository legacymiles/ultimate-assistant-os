import type { VersionView } from "@/lib/images-videos/types";

/** "Version 3", or "Rooftop video, version 3" when the room holds more than one piece. */
export const versionName = (v: VersionView, all: VersionView[]) => `${new Set(all.map((x) => x.cutName)).size > 1 ? `${v.cutName}, version` : "Version"} ${v.number}`;
