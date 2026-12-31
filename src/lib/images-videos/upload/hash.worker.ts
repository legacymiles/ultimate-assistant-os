// Hashing off the page's thread, so a big video does not freeze the screen.

import { hashBlob } from "./sha256";

const scope = self as unknown as { onmessage: ((e: MessageEvent<{ id: number; blob: Blob }>) => void) | null; postMessage(m: unknown): void };
scope.onmessage = async (e) => {
  try {
    scope.postMessage({ id: e.data.id, sha256: await hashBlob(e.data.blob) });
  } catch (err) {
    scope.postMessage({ id: e.data.id, error: err instanceof Error ? err.message : "could not read the file" });
  }
};
