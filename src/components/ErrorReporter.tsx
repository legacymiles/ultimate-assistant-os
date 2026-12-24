"use client";

// Mounted once in the root layout. Four things are watched here, and between
// them nothing on the hub fails silently (checklist R2, and the owner's rule
// of 2026-12-24 — every failure leaves a trace and a way out):
//
//   1. an uncaught error            → kind "error"
//   2. an unhandled rejection       → kind "rejection"
//   3. a request that failed        → kind "http"  (fetchGuard, all 347 callers)
//   4. a control that did nothing   → kind "dead"  (deadClick)

import { useEffect } from "react";
import { reportError } from "@/lib/site-errors/client";
import { installFetchReporter } from "@/lib/site-errors/fetchGuard";
import { installDeadClickWatch } from "@/lib/site-errors/deadClick";

export function ErrorReporter() {
  useEffect(() => {
    const onError = (e: ErrorEvent) => reportError(e.error ?? e.message, "error");
    const onRejection = (e: PromiseRejectionEvent) => reportError(e.reason, "rejection");
    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onRejection);
    const unfetch = installFetchReporter();
    const unclick = installDeadClickWatch();
    return () => {
      window.removeEventListener("error", onError);
      window.removeEventListener("unhandledrejection", onRejection);
      unfetch();
      unclick();
    };
  }, []);
  return null;
}
