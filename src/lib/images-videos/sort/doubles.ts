// "Have I already got this picture?" — the hub's own rule, with one guard.

import { findSamePhoto, type PhotoIdentity } from "@/lib/recall/photos/sameness";

/** A flat picture (all black, a blank page) hashes to nearly nothing; two of them are not one photo. */
export function usableHash(hash: string | null | undefined): string | undefined {
  if (!hash) return undefined;
  const ones = [...hash].reduce((n, c) => n + parseInt(c, 16).toString(2).replace(/0/g, "").length, 0);
  return ones >= 6 && ones <= 58 ? hash : undefined;
}

export function doubleOf(file: PhotoIdentity, have: readonly PhotoIdentity[]): string | null {
  return findSamePhoto({ ...file, hash: usableHash(file.hash) }, have.map((h) => ({ ...h, hash: usableHash(h.hash) })))?.id ?? null;
}
