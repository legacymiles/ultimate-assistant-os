"use client";

// ---------------------------------------------------------------------------
// The one place the Styleprint screens talk to the server.
//
// Every call goes through `call()`, so a failure arrives as a plain-English
// string on `error` instead of an unhandled rejection, and every screen reports
// it the same way. Nothing here invents a success: if a route says the model
// declined, the screen says the model declined.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  Category,
  FacetDiffLike,
  Generation,
  ImageModelLike,
  Me,
  MixPart,
  Report,
  StyleDraft,
  Styleprint,
  StyleSpec,
} from "./types";
import type { CreatorCard, Shelf } from "./explore";
import { NO_ANSWER, wordsForStatus } from "./failureWords";

const API = "/api/image-studio/styleprint";

export interface ExploreData {
  /** Set when the library could not be read and the starter styles stood in. */
  notice?: string;
  styles: Styleprint[];
  shelves: Shelf[];
  creators: CreatorCard[];
  categories: Record<string, number>;
  favorites: string[];
  following: string[];
}

export interface LibraryData {
  notice?: string;
  owned: Styleprint[];
  favorites: string[];
  favoriteStyles: Styleprint[];
  signedIn: boolean;
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API}${path}`, {
      ...init,
      headers: init?.body ? { "Content-Type": "application/json", ...(init?.headers ?? {}) } : init?.headers,
    });
  } catch {
    // Never reached the server at all (offline, a dropped connection). The
    // browser's own message is "Failed to fetch", which helps nobody.
    throw new Error(NO_ANSWER);
  }
  let body: unknown = null;
  try {
    body = await res.json();
  } catch {
    /* an empty or non-JSON body — Cloudflare's own error page is HTML — is handled below */
  }
  if (!res.ok) {
    const message = (body as { error?: string } | null)?.error;
    throw new Error(message || wordsForStatus(res.status));
  }
  return body as T;
}

export function useStyleprint() {
  const [me, setMe] = useState<Me | null>(null);
  const [models, setModels] = useState<ImageModelLike[]>([]);
  const [explore, setExplore] = useState<ExploreData | null>(null);
  const [library, setLibrary] = useState<LibraryData | null>(null);
  const [history, setHistory] = useState<Generation[] | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const alive = useRef(true);
  // The reason the LAST action failed. `error` above is state, and a screen
  // that awaits an action and then looks at `error` sees the old value: the
  // update has not rendered yet. This one is current the instant the action
  // returns null.
  const failed = useRef("");

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  /** Run one action, with the button's own label as the busy state. */
  const run = useCallback(async <T,>(label: string, fn: () => Promise<T>): Promise<T | null> => {
    setBusy(label);
    setError("");
    failed.current = "";
    try {
      return await fn();
    } catch (err) {
      failed.current = err instanceof Error ? err.message : "Something went wrong.";
      if (alive.current) setError(failed.current);
      return null;
    } finally {
      if (alive.current) setBusy("");
    }
  }, []);

  const loadMe = useCallback(async () => {
    const out = await call<{ me: Me; models: ImageModelLike[] }>("/me").catch(() => null);
    if (out && alive.current) {
      setMe(out.me);
      setModels(out.models);
    }
  }, []);

  const loadExplore = useCallback(async () => {
    const out = await run("explore", () => call<ExploreData>("/explore"));
    if (out && alive.current) setExplore(out);
  }, [run]);

  const loadLibrary = useCallback(async () => {
    const out = await run("library", () => call<LibraryData>("/styleprints"));
    if (out && alive.current) setLibrary(out);
  }, [run]);

  const loadHistory = useCallback(async () => {
    const out = await run("history", () => call<{ generations: Generation[] }>("/history"));
    if (out && alive.current) setHistory(out.generations);
  }, [run]);

  useEffect(() => {
    void loadMe();
    void loadExplore();
  }, [loadMe, loadExplore]);

  const actions = useMemo(
    () => ({
      /** Why the last action returned null, in words. Empty when it did not fail. */
      lastError: () => failed.current,
      /** Read a reference picture into a style spec. */
      analyse: (images: string[], hint: string, draftId?: string, brain?: string) =>
        run("analyse", () =>
          call<{ draft: StyleDraft; scrubbed: string[]; offline?: boolean; warning?: string }>("/analyse", { method: "POST", body: JSON.stringify({ images, hint, draftId, brain }) }),
        ),

      draft: (id: string) => run("draft", () => call<{ draft: StyleDraft }>(`/drafts?id=${encodeURIComponent(id)}`)),
      drafts: () => run("drafts", () => call<{ drafts: StyleDraft[] }>("/drafts")),
      startDraft: (body: { name?: string; category?: Category }) => run("start", () => call<{ draft: StyleDraft }>("/drafts", { method: "POST", body: JSON.stringify(body) })),
      saveDraft: (body: Record<string, unknown>) => run("save", () => call<{ draft: StyleDraft }>("/drafts", { method: "PATCH", body: JSON.stringify(body) })),
      dropDraft: (id: string) => run("delete", () => call<{ ok: true }>(`/drafts?id=${encodeURIComponent(id)}`, { method: "DELETE" })),

      /** One instruction to the Style Director. */
      direct: (body: { draftId?: string; styleprintId?: string; instruction: string; brain?: string }) =>
        run("direct", () =>
          call<{ reply: string; spec: StyleSpec; version: number; changed: string[]; diff: FacetDiffLike[]; draft?: StyleDraft; style?: Styleprint; offline?: boolean; warning?: string }>("/direct", {
            method: "POST",
            body: JSON.stringify(body),
          }),
        ),

      /** Talk to the picture agent: the style is set, this decides the subject. */
      brief: (body: { styleprintId: string; message: string; past?: { role: "user" | "agent"; text: string }[]; images?: string[]; brain?: string }) =>
        run("brief", () => call<{ reply: string; subject: string; ideas: string[]; offline?: boolean }>("/brief", { method: "POST", body: JSON.stringify(body) })),

      /**
       * What to draw, without drawing it.
       *
       * The first half of a free local render: only the server can turn a
       * style into a prompt, and only the browser can reach WanGP on the
       * owner's own card (src/lib/image-studio/styleprint/localDraw.ts). This
       * asks for the prompt and the pixel size; the tab draws it and posts the
       * bytes back through `generate`. Nothing is charged or kept by this call.
       */
      planDraw: (body: Record<string, unknown>) =>
        run("generate", () =>
          call<{
            plan: true;
            prompt: { prompt: string; negative: string; blocks: { label: string; text: string }[] };
            lane: string;
            model: { id: string; name: string; lane: string };
            draw: { width: number; height: number; negative: string; seed: number };
          }>("/generate", { method: "POST", body: JSON.stringify({ ...body, plan: 1 }) }),
        ),

      /** One image. A batch of four is four calls — see the generate route. */
      generate: (body: Record<string, unknown>) =>
        run("generate", () => call<{ image: Generation["images"][number]; generation?: Generation; draft?: StyleDraft; prompt: { prompt: string; negative: string; blocks: { label: string; text: string }[] }; lane: string; note?: string }>("/generate", { method: "POST", body: JSON.stringify(body) })),

      planMix: (parts: MixPart[], locked?: { facet: string; styleprintId: string }[]) =>
        run("plan", () =>
          call<{ parts: { styleprintId: string; influence: number; name: string }[]; provenance: { facet: string; label: string; from: string; why: string }[]; preview: StyleSpec }>("/mix", {
            method: "POST",
            body: JSON.stringify({ action: "plan", parts, locked }),
          }),
        ),
      blendMix: (body: Record<string, unknown>) =>
        run("blend", () => call<{ draft: StyleDraft; provenance: { facet: string; label: string; from: string; why: string }[]; offline?: boolean; warning?: string }>("/mix", { method: "POST", body: JSON.stringify({ ...body, action: "blend" }) })),

      approve: (body: Record<string, unknown>) => run("approve", () => call<{ style: Styleprint }>("/styleprints", { method: "POST", body: JSON.stringify({ ...body, action: "approve" }) })),
      remix: (id: string, action: "remix" | "duplicate" = "remix") => run(action, () => call<{ style: Styleprint }>("/styleprints", { method: "POST", body: JSON.stringify({ action, id }) })),
      patch: (body: Record<string, unknown>) => run("patch", () => call<{ style: Styleprint }>("/styleprints", { method: "PATCH", body: JSON.stringify(body) })),
      remove: (id: string) => run("delete", () => call<{ ok: true }>(`/styleprints?id=${encodeURIComponent(id)}`, { method: "DELETE" })),

      detail: (id: string) =>
        run("detail", () => call<{ style: Styleprint; parents: Styleprint[]; related: Styleprint[]; favorited: boolean; canEdit: boolean }>(`/styleprints?id=${encodeURIComponent(id)}`)),

      favorite: (id: string, on: boolean) => run("favorite", () => call<{ on: boolean; favorites: number }>("/favorite", { method: "POST", body: JSON.stringify({ id, on }) })),
      follow: (creatorId: string, on: boolean) => run("follow", () => call<{ on: boolean; followers: number }>("/follow", { method: "POST", body: JSON.stringify({ creatorId, on }) })),
      creator: (id: string) =>
        run("creator", () =>
          call<{ creator: { id: string; handle: string; styles: number; uses: number; favorites: number; since: string | null; followers: number }; styles: Styleprint[]; following: boolean; isMe: boolean }>(
            `/creator?id=${encodeURIComponent(id)}`,
          ),
        ),

      report: (id: string, reason: string, note: string) => run("report", () => call<{ ok: true }>("/report", { method: "POST", body: JSON.stringify({ id, reason, note }) })),
      queue: (status = "open") => run("queue", () => call<{ reports: Report[]; styles: Styleprint[] }>(`/moderation?status=${status}`)),
      decide: (reportId: string, decision: "keep" | "remove") => run("decide", () => call<{ report: Report }>("/moderation", { method: "POST", body: JSON.stringify({ reportId, decision }) })),
    }),
    [run],
  );

  return {
    me,
    models,
    explore,
    library,
    history,
    error,
    busy,
    setError,
    loadMe,
    loadExplore,
    loadLibrary,
    loadHistory,
    ...actions,
  };
}

export type StyleprintApi = ReturnType<typeof useStyleprint>;
