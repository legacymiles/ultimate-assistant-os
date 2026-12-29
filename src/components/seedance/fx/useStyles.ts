"use client";

// Every style on offer, in both doors: the person's own (from their PC), the 30
// VFX editing styles, and the music video directors. One hook, so Create and
// Director can never list different things.

import { useCallback, useEffect, useMemo, useState } from "react";
import { cachedStyles, listStyles, type MyStyle } from "@/lib/seedance/create/myStyles.client";
import { BUILT_IN_PRESETS } from "@/lib/seedance/presets/library";
import { PRESET_STATE_KEY, emptyPresetState, publishedPresets, type PresetState } from "@/lib/seedance/presets/registry";
import type { DirectorPreset } from "@/lib/seedance/presets/types";
import { styleOfRecord } from "@/lib/seedance/vfx/mine";
import { loadLocal } from "@/lib/sync/appState";

export interface StyleLibrary {
  presets: DirectorPreset[];
  mine: MyStyle[];
  /** False when the PC could not be asked: the list is the last one seen. */
  live: boolean;
  why: string;
  reload: () => Promise<void>;
  /** A style just made or remade: show it at once, newest first. */
  put: (s: MyStyle) => void;
}

export function useStyles(): StyleLibrary {
  const [state, setState] = useState<PresetState>(emptyPresetState);
  const [mine, setMine] = useState<MyStyle[]>([]);
  const [live, setLive] = useState(true);
  const [why, setWhy] = useState("");

  const reload = useCallback(async () => {
    const got = await listStyles();
    setMine(got.styles);
    setLive(got.live);
    setWhy(got.why ?? "");
  }, []);
  useEffect(() => {
    setState(loadLocal<PresetState>(PRESET_STATE_KEY, emptyPresetState()));
    setMine(cachedStyles());
    void reload();
  }, [reload]);
  const put = useCallback((s: MyStyle) => setMine((m) => (m.some((x) => x.record.id === s.record.id) ? m.map((x) => (x.record.id === s.record.id ? s : x)) : [s, ...m])), []);

  const presets = useMemo(() => {
    const built = publishedPresets(state);
    return [...mine.map((s) => styleOfRecord(s.record)), ...(built.length ? built : BUILT_IN_PRESETS)];
  }, [mine, state]);
  return { presets, mine, live, why, reload, put };
}
