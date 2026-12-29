"use client";

// The session's resale estimates as a hook, shared by the flip finder, the flip
// sheet and the analyzer: ask the resale route once per item, keep the answer
// for the session, and remember a sold price the owner typed.

import { useCallback, useRef, useState } from "react";
import { readResales, resaleKey, sessionStore, writeResale, type ResaleRead } from "@/lib/money-deals/flipResale";
import { soldChecks, type Resale } from "@/lib/money-deals/resale";
import { reportCaught } from "@/lib/site-errors/client";
import { post } from "../scout";

export function useResales(where: string) {
  const [reads, setReads] = useState<Record<string, ResaleRead>>(() => readResales(sessionStore()));
  const [pending, setPending] = useState<Record<string, true>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const live = useRef(reads);
  live.current = reads;

  const put = useCallback((read: ResaleRead) => {
    setReads((all) => writeResale(sessionStore(), all, read));
  }, []);

  const readOf = useCallback((title: string): ResaleRead | undefined => reads[resaleKey(title)], [reads]);

  /** Ask for an estimate; resolves to the read (or null when the request failed — the error is on screen). */
  const estimate = useCallback(
    async (title: string, details: string): Promise<ResaleRead | null> => {
      const k = resaleKey(title);
      setPending((p) => ({ ...p, [k]: true }));
      setErrors((e) => {
        const n = { ...e };
        delete n[k];
        return n;
      });
      try {
        const out = await post<{ resale: Resale | null; checks?: { name: string; url: string }[]; why?: string }>("resale", { title, details });
        const read: ResaleRead = {
          title,
          resale: out.resale,
          checks: out.resale?.checks ?? out.checks ?? soldChecks(title),
          why: out.resale ? null : out.why ?? "No estimate came back. Check the sold listings and type the price you find.",
          typed: live.current[k]?.typed ?? null,
          at: new Date().toISOString(),
        };
        put(read);
        return read;
      } catch (err) {
        reportCaught(err, `deal-scout/${where}/resale`);
        setErrors((e) => ({ ...e, [k]: err instanceof Error ? err.message : "The estimate did not answer. Try again in a minute." }));
        return null;
      } finally {
        setPending((p) => {
          const n = { ...p };
          delete n[k];
          return n;
        });
      }
    },
    [put, where],
  );

  /** A sold price the owner found; null clears it. */
  const setTyped = useCallback(
    (title: string, typed: number | null) => {
      const old = live.current[resaleKey(title)];
      put({ title, resale: old?.resale ?? null, checks: old?.checks ?? soldChecks(title), why: old?.why ?? null, typed: typed && typed > 0 ? Math.round(typed) : null, at: new Date().toISOString() });
    },
    [put],
  );

  return {
    reads,
    readOf,
    estimate,
    setTyped,
    isPending: (title: string) => !!pending[resaleKey(title)],
    errorOf: (title: string) => errors[resaleKey(title)] ?? null,
  };
}
