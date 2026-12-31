"use client";

// The browser's one way to call the app. A failure always carries plain words
// and a button, and anything unexpected is logged before the page shows it.

import { reportCaught } from "@/lib/site-errors/client";
import type { ApiError } from "./types";

export class ApiFailure extends Error {
  constructor(message: string, public code: string, public status: number, public button: NonNullable<ApiError["button"]>) {
    super(message);
  }
}

const RETRY = { label: "Try again", action: "retry" };

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  const where = `images-videos/${path.split("?")[0].replace(/[0-9a-f-]{36}/gi, "id")}`;
  let res: Response;
  try {
    res = await fetch(`/api/images-videos/${path}`, {
      method,
      headers: body === undefined ? undefined : { "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch (err) {
    if (navigator.onLine) reportCaught(err, where);
    throw new ApiFailure(navigator.onLine ? "We couldn't reach the shoebox." : "You're offline. We'll be right here when you're back.", "offline", 0, RETRY);
  }
  // A body that is not JSON becomes null, which is reported below.
  const data = (await res.json().catch(() => null)) as (T & Partial<ApiError>) | null;
  if (res.ok && data !== null) return data;
  const failure = new ApiFailure(data?.error ?? "Something slipped on our side. Nothing was lost.", data?.code ?? "server", res.status, data?.button ?? RETRY);
  // The server logs its own 5xx; one with no readable body never reached our code.
  if (data === null) reportCaught(failure, where);
  throw failure;
}

export const api = {
  get: <T>(path: string) => call<T>("GET", path),
  post: <T>(path: string, body: unknown = {}) => call<T>("POST", path, body),
  patch: <T>(path: string, body: unknown) => call<T>("PATCH", path, body),
  del: <T>(path: string) => call<T>("DELETE", path),
};
