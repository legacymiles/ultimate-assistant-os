"use client";

// ---------------------------------------------------------------------------
// The live copy of the child's profile and progress, shared by every screen
// and every game without prop-drilling into canvas factories.
//
// Games read it synchronously (getKid(), getPhoto(), getProgress()) from
// inside their frame loop; React screens subscribe with useKid(). Both live in
// localStorage only — see kid.ts for why the photo never syncs.
// ---------------------------------------------------------------------------

import { useSyncExternalStore } from "react";
import { DEFAULT_KID, KID_KEY, PROGRESS_KEY, normalizeKid, type KidProfile } from "./kid";
import { EMPTY_PROGRESS, normalizeProgress, type Progress } from "./progress";

let kid: KidProfile = DEFAULT_KID;
let progress: Progress = EMPTY_PROGRESS;
let photo: HTMLImageElement | null = null;
let loaded = false;
const listeners = new Set<() => void>();
let snapshot: { kid: KidProfile; progress: Progress; photo: HTMLImageElement | null } = { kid, progress, photo };

function emit() {
  snapshot = { kid, progress, photo };
  for (const l of listeners) l();
}

function read<T>(key: string): unknown {
  try {
    const s = localStorage.getItem(key);
    return s ? (JSON.parse(s) as T) : null;
  } catch {
    return null;
  }
}

function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage full (a big photo on an old phone): the game still runs, the
    // profile just does not survive a reload. Never a crash.
  }
}

function loadPhoto(src: string | null) {
  if (!src) {
    photo = null;
    return;
  }
  const img = new Image();
  img.onload = () => {
    if (kid.photo === src) {
      photo = img;
      emit();
    }
  };
  img.src = src;
}

function ensure() {
  if (loaded || typeof window === "undefined") return;
  loaded = true;
  kid = normalizeKid(read(KID_KEY));
  progress = normalizeProgress(read(PROGRESS_KEY));
  snapshot = { kid, progress, photo };
  loadPhoto(kid.photo);
}

export function getKid(): KidProfile {
  ensure();
  return kid;
}

/** The decoded photo, or null when there is none or it is still decoding. */
export function getPhoto(): HTMLImageElement | null {
  ensure();
  return photo;
}

export function getProgress(): Progress {
  ensure();
  return progress;
}

export function setKid(next: KidProfile) {
  ensure();
  const photoChanged = next.photo !== kid.photo;
  kid = normalizeKid(next);
  write(KID_KEY, kid);
  if (photoChanged) {
    photo = null;
    loadPhoto(kid.photo);
  }
  emit();
}

export function setProgress(next: Progress) {
  ensure();
  progress = next;
  write(PROGRESS_KEY, progress);
  emit();
}

function subscribe(l: () => void) {
  ensure();
  listeners.add(l);
  return () => listeners.delete(l);
}

const server = { kid: DEFAULT_KID, progress: EMPTY_PROGRESS, photo: null as HTMLImageElement | null };

/** React screens: the profile, the progress and the decoded photo, live. */
export function useKid() {
  return useSyncExternalStore(
    subscribe,
    () => {
      ensure();
      return snapshot;
    },
    () => server,
  );
}
