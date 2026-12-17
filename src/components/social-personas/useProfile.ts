"use client";

// The samples and reference files for ONE persona.
//
// These are the only part of a persona that is NOT in the board blob, so this
// is the only hook in the studio that has a loading state. It is scoped to one
// persona and dropped when you leave it: a look book is dozens of pictures with
// signed links that expire in an hour, and keeping every persona's in memory
// would be both wasteful and stale.

import { useCallback, useEffect, useRef, useState } from "react";

import type { PersonaAsset, WritingSample } from "@/lib/social-personas/types";

/** An asset plus the short-lived link the screen can actually show. */
export type LoadedAsset = PersonaAsset & { url: string | null };

export interface ProfileState {
  samples: WritingSample[];
  assets: LoadedAsset[];
  loading: boolean;
  /** False when the install has no database — the screen says so rather than failing. */
  configured: boolean;
  /** Plain English, already fit to show (checklist R3). */
  error: string;
}

const EMPTY: ProfileState = { samples: [], assets: [], loading: true, configured: true, error: "" };

async function readError(res: Response, fallback: string): Promise<string> {
  try {
    const body = await res.json();
    return typeof body?.error === "string" && body.error ? body.error : fallback;
  } catch {
    return fallback;
  }
}

export function useProfile(personaId: string) {
  const [state, setState] = useState<ProfileState>(EMPTY);
  // Guards against a slow answer for the persona you just navigated away from
  // overwriting the one you are looking at now.
  const current = useRef(personaId);

  const load = useCallback(async () => {
    current.current = personaId;
    setState((s) => ({ ...s, loading: true, error: "" }));
    try {
      const res = await fetch(`/api/social-personas/profile?persona=${encodeURIComponent(personaId)}`);
      if (current.current !== personaId) return;
      if (!res.ok) {
        setState({ ...EMPTY, loading: false, error: await readError(res, "Couldn't load this profile just now.") });
        return;
      }
      const body = await res.json();
      if (current.current !== personaId) return;
      setState({
        samples: Array.isArray(body.samples) ? body.samples : [],
        assets: Array.isArray(body.assets) ? body.assets : [],
        loading: false,
        configured: body.configured !== false,
        error: "",
      });
    } catch {
      if (current.current !== personaId) return;
      setState({ ...EMPTY, loading: false, error: "Couldn't reach the server. Your connection may be down." });
    }
  }, [personaId]);

  useEffect(() => {
    void load();
  }, [load]);

  const addSample = useCallback(
    async (text: string, label: WritingSample["label"], source: WritingSample["source"] = "pasted") => {
      const res = await fetch("/api/social-personas/profile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ persona: personaId, sample: { text, label, source } }),
      });
      if (!res.ok) return { error: await readError(res, "Couldn't save that sample.") };
      const { sample } = await res.json();
      // Newest first, same as the server would answer (U6).
      setState((s) => ({ ...s, samples: [sample, ...s.samples] }));
      return { sample };
    },
    [personaId],
  );

  const removeSample = useCallback(
    async (id: string) => {
      const before = state.samples;
      setState((s) => ({ ...s, samples: s.samples.filter((x) => x.id !== id) }));
      const res = await fetch(`/api/social-personas/profile?persona=${encodeURIComponent(personaId)}&sample=${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        // Put it back rather than pretend: a sample that vanished from the
        // screen but not the database is the worst of both.
        const message = await readError(res, "Couldn't remove that sample.");
        setState((s) => ({ ...s, samples: before, error: message }));
      }
    },
    [personaId, state.samples],
  );

  /**
   * Upload bytes straight to Storage, then record the asset.
   *
   * Two steps on purpose: a function body is capped at 4.5 MB and a voice note
   * is bigger than that, so the file never passes through the server.
   */
  const addAsset = useCallback(
    async (file: File, kind: PersonaAsset["kind"], role: PersonaAsset["role"]) => {
      const link = await fetch("/api/social-personas/profile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ persona: personaId, upload: { kind, bytes: file.size } }),
      });
      if (!link.ok) return { error: await readError(link, "Couldn't start that upload.") };
      const { id, key, url } = await link.json();

      const put = await fetch(url, { method: "PUT", body: file, headers: { "Content-Type": file.type || "application/octet-stream" } });
      if (!put.ok) return { error: "The file didn't finish uploading. Nothing was saved — try again." };

      const saved = await fetch("/api/social-personas/profile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          persona: personaId,
          asset: { id, kind, role, use: kind === "voice" ? "clone-source" : "reference", storageKey: key, name: file.name, mime: file.type, bytes: file.size },
        }),
      });
      if (!saved.ok) return { error: await readError(saved, "The file uploaded but couldn't be filed.") };
      // Re-read so the new asset arrives with its signed link, like the rest.
      await load();
      return {};
    },
    [personaId, load],
  );

  const removeAsset = useCallback(
    async (id: string) => {
      const before = state.assets;
      setState((s) => ({ ...s, assets: s.assets.filter((x) => x.id !== id) }));
      const res = await fetch(`/api/social-personas/profile?persona=${encodeURIComponent(personaId)}&asset=${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const message = await readError(res, "Couldn't remove that file.");
        setState((s) => ({ ...s, assets: before, error: message }));
      }
    },
    [personaId, state.assets],
  );

  /**
   * Change what a file is FOR — today, marking a voice note as one this
   * channel’s voice may be cloned from.
   *
   * Permission is the whole point of this call: "reference" means listen to it,
   * "clone-source" means the owner has said it may be copied. It is saved by
   * re-writing the asset’s record (the row upserts on id), and the list is
   * moved first so the tick lands under the finger at once — put back if the
   * save fails, never left looking saved.
   */
  const setAssetUse = useCallback(
    async (id: string, use: PersonaAsset["use"]) => {
      const before = state.assets;
      const asset = before.find((a) => a.id === id);
      if (!asset) return;
      setState((s) => ({ ...s, assets: s.assets.map((a) => (a.id === id ? { ...a, use } : a)) }));
      const res = await fetch("/api/social-personas/profile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ persona: personaId, asset: { ...asset, use } }),
      }).catch(() => null);
      if (!res || !res.ok) {
        const message = res ? await readError(res, "Couldn’t save that.") : "That didn’t reach the server.";
        setState((s) => ({ ...s, assets: before, error: message }));
      }
    },
    [personaId, state.assets],
  );

  const clearError = useCallback(() => setState((s) => ({ ...s, error: "" })), []);

  return { ...state, reload: load, addSample, removeSample, addAsset, removeAsset, setAssetUse, clearError };
}
