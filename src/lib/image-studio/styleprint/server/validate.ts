// Body validation shared by Styleprint's routes. Every value a route reads
// from a request comes through here, so a bad field is a plain-English 400
// rather than a crash or a silently mangled row.

import "server-only";

import { HttpError, num, str } from "./access";
import { CATEGORIES, type Category, type MixPart, type Visibility } from "../types";
import { MAX_PARTS } from "../mix";
import { modelById, DEFAULT_MODEL_ID, sizeFor } from "../models";
import type { GenerationSettings } from "../types";

export const MAX_NAME = 48;
export const MAX_DESCRIPTION = 300;
export const MAX_PROMPT = 1200;
export const MAX_INSTRUCTION = 600;

export function name(v: unknown, fallback = ""): string {
  return str(v, MAX_NAME) || fallback;
}

export function description(v: unknown): string {
  return str(v, MAX_DESCRIPTION);
}

export function category(v: unknown): Category {
  const raw = str(v, 40).toLowerCase();
  return (CATEGORIES.find((c) => c.toLowerCase() === raw) ?? "Photography") as Category;
}

export function visibility(v: unknown): Visibility {
  return v === "public" ? "public" : "private";
}

export function id(v: unknown, what: string): string {
  const out = str(v, 80);
  if (!/^[A-Za-z0-9_-]{4,80}$/.test(out)) throw new HttpError(400, `That ${what} isn't valid.`);
  return out;
}

export function optionalId(v: unknown, what: string): string | null {
  const out = str(v, 80);
  return out ? id(out, what) : null;
}

/** Data URLs for a reference upload. */
export function images(v: unknown, max = 4): string[] {
  const list = Array.isArray(v) ? v : [];
  const out = list
    .filter((x): x is string => typeof x === "string" && /^data:image\/[a-z0-9.+-]+;base64,/i.test(x))
    .slice(0, max);
  if (!out.length) throw new HttpError(400, "Add a reference picture first.");
  return out;
}

export function prompt(v: unknown): string {
  return str(v, MAX_PROMPT);
}

export function instruction(v: unknown): string {
  const out = str(v, MAX_INSTRUCTION);
  if (!out) throw new HttpError(400, "Say what you want changed.");
  return out;
}

export function mixParts(v: unknown): MixPart[] {
  const list = Array.isArray(v) ? (v as Record<string, unknown>[]) : [];
  const parts = list
    .slice(0, MAX_PARTS)
    .map((p) => ({ styleprintId: str(p?.styleprintId, 80), influence: num(p?.influence, 0, 100, 0) }))
    .filter((p) => /^[A-Za-z0-9_-]{4,80}$/.test(p.styleprintId));
  if (parts.length < 2) throw new HttpError(400, "A mix needs at least two styles.");
  return parts;
}

/**
 * Generation settings, clamped to what the chosen model can actually do.
 *
 * This is the one place a request meets a model's limits, so the screen and the
 * server cannot disagree about whether a 2048 px 16:9 batch of four is allowed.
 */
export function settings(v: unknown): GenerationSettings {
  const raw = (v ?? {}) as Record<string, unknown>;
  const model = modelById(str(raw.modelId, 60)) ?? modelById(DEFAULT_MODEL_ID)!;
  const aspect = model.ratios.includes(str(raw.aspect, 10)) ? str(raw.aspect, 10) : model.ratios[0];
  const { width, height } = sizeFor(aspect, model.maxSide);
  return {
    modelId: model.id,
    aspect,
    width,
    height,
    count: num(raw.count, 1, model.maxCount, 1),
    negative: model.negative ? str(raw.negative, 400) : "",
  };
}
