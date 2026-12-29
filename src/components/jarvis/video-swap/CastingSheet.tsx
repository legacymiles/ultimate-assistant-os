"use client";

// ---------------------------------------------------------------------------
// The casting sheet — the line-up over a chat.
//
// It is a SHELL, nothing more. Everything you see in it is <Casting>, the same
// component the app's own page renders, because the owner asked for exactly
// that on 2026-12-29: "i just wanted the pop up from the chat and the app to
// look the same … if u want to redesign just make sure both are the same."
//
// Keeping them the same is not a promise anybody has to remember — there is one
// component and one stylesheet, so a change to either reaches both by itself.
// ---------------------------------------------------------------------------

import { Casting, type CastingProps } from "./Casting";

export type CastingSheetProps = Omit<CastingProps, "page"> & { onClose: () => void };

export function CastingSheet(props: CastingSheetProps) {
  return <Casting {...props} />;
}
