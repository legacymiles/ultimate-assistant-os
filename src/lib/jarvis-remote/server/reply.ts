import "server-only";

import { NextResponse } from "next/server";
import { RemoteError } from "../engine";

/** Turn a thrown error into a sentence the screen can show. */
export function fail(e: unknown): NextResponse {
  const status = e instanceof RemoteError ? e.status : 500;
  if (status === 500) console.error("jarvis-remote:", e);
  const error = e instanceof RemoteError ? e.message : "Something went wrong on our side. Try again.";
  return NextResponse.json({ ok: false, error }, { status });
}
