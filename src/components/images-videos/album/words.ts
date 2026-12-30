import type { FileView } from "@/lib/images-videos/types";

export const SAFE: Record<FileView["safe"], string> = {
  waiting: "Waiting for your yes",
  uploading: "On its way to Drive",
  in_drive: "In Drive, being checked",
  checked: "Safe in Drive",
  problem: "Needs a look",
};

/** The day by the clock where it was taken, whatever zone the reader is in. */
export const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : "No date yet");
