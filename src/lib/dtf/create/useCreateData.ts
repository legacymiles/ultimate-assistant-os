"use client";

// ---------------------------------------------------------------------------
// The saved styles and designs, for Create, Explore and My designs.
//
// One hook so all three pages agree: a style saved in Create is in Explore's
// list the moment Explore opens, and a design drawn in Create is in My designs.
// Every failure is reported (reportCaught) AND returned as plain words the page
// shows with a Try again button — never an empty list standing in for a 500.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useState } from "react";
import { reportCaught } from "@/lib/site-errors/client";
import { createApi } from "./client";
import type { Design, ShirtStyle } from "./types";

export function useStyles() {
  const [styles, setStyles] = useState<ShirtStyle[]>([]);
  const [signedIn, setSignedIn] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const r = await createApi.styles();
      setStyles(r.styles);
      setSignedIn(r.signedIn);
    } catch (err) {
      reportCaught(err, "dtf-create/styles-load");
      setError(err instanceof Error ? err.message : "Your styles couldn't be loaded.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  /** Run an action and adopt the server's list. Throws plain words for the page to show. */
  const act = useCallback(async (body: Record<string, unknown>): Promise<ShirtStyle | null> => {
    try {
      const r = await createApi.styleAction(body);
      setStyles(r.styles);
      return r.style;
    } catch (err) {
      reportCaught(err, `dtf-create/style-${String(body.action)}`);
      throw err instanceof Error ? err : new Error("That didn't save.");
    }
  }, []);

  return { styles, signedIn, loading, error, reload, act };
}

export function useDesigns() {
  const [designs, setDesigns] = useState<Design[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const r = await createApi.designs();
      setDesigns(r.designs);
    } catch (err) {
      reportCaught(err, "dtf-create/designs-load");
      setError(err instanceof Error ? err.message : "Your designs couldn't be loaded.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  const act = useCallback(async (body: Record<string, unknown>): Promise<Design | null> => {
    try {
      const r = await createApi.designAction(body);
      const d = r.design;
      setDesigns((list) => {
        if (body.action === "delete") return list.filter((x) => x.id !== body.id);
        if (!d) return list;
        const rest = list.filter((x) => x.id !== d.id);
        return [d, ...rest];
      });
      return d;
    } catch (err) {
      reportCaught(err, `dtf-create/design-${String(body.action)}`);
      throw err instanceof Error ? err : new Error("That didn't save.");
    }
  }, []);

  return { designs, loading, error, reload, act };
}
