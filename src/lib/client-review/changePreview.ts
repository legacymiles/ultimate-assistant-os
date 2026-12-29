"use client";

import { BridgeError, call } from "@/lib/new-jarvis/bridge";

/** First port tried for the preview of a change that is not live yet. */
const PREVIEW_PORT = 3290;

/** Serve a build's own folder on this PC and return the page's address there. */
export async function openChange(threadId: string, path = ""): Promise<string> {
  for (let i = 0; ; i++) {
    try {
      const { url } = await call<{ url: string }>("harness/preview", { id: threadId, port: PREVIEW_PORT + i });
      return `${url}${path}`;
    } catch (e) {
      // The port is taken by something else: the next one along.
      if (e instanceof BridgeError && e.status === 409 && i < 3) continue;
      throw e;
    }
  }
}
