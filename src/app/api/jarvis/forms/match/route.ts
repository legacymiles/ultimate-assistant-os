import { NextResponse } from "next/server";
import { decide, decisionsConfigured } from "@/lib/ai/decide";
import { labelForKey } from "@/lib/jarvis/record/types";
import { keyIsReal, keyIsSensitive } from "@/lib/new-jarvis/forms/keys";
import {
  askRequest,
  batches,
  confirmRequest,
  readAsk,
  readConfirm,
  splitAsk,
  type Match,
} from "@/lib/new-jarvis/forms/match";
import { clean } from "@/lib/new-jarvis/forms/recognize";
import type { FormControl } from "@/lib/new-jarvis/forms/types";

// ---------------------------------------------------------------------------
// The only part of form filling that leaves the owner's machine.
//
// It is given the boxes the page's own words could not place, and a list of
// which saved details EXIST by key and label. It answers with keys. No value
// of the owner's is in the request, in the response, or anywhere in between —
// that is the whole reason this route is this small.
//
// Three checks, because the request comes from a browser and the answer comes
// from a model, and neither is trusted:
//
//   in   a key offered in the request is only passed on if it is a real
//        Record key and not a sensitive one. A caller cannot widen the option
//        list into the owner's SSN by sending it.
//   out  a key the model returns is only passed on if it was offered. See
//        `readAsk`.
//   both labels from the page are capped, because a page wrote them.
//
// No key configured is not an error: the deterministic matcher already ran on
// the device and placed most of the form. This route failing costs the owner
// some blank rows to fill in, never a wrong answer.
//
// FREE FIRST (owner's rule, Dec 2026: "do this super fast with a free decisions
// model — Jev is not free, other decision models are"). A box with exactly one
// plausible saved detail is a yes/no question, and the free model answers those
// at no cost; only a box with several rival candidates is a multiple choice,
// which is the one thing Jev is needed for. The two rounds start together, so
// free costs no latency either, and `passes` in the response says how many
// boxes went each way.
// ---------------------------------------------------------------------------

export const runtime = "nodejs";
export const maxDuration = 30;

/** Boxes per request. A form with more than this is matched in several calls. */
const MAX_ASK = 60;
const MAX_OFFER = 120;

interface Body {
  ask?: unknown;
  offer?: unknown;
  title?: unknown;
}

function readControls(raw: unknown): FormControl[] {
  if (!Array.isArray(raw)) return [];
  const out: FormControl[] = [];
  for (const r of raw.slice(0, MAX_ASK)) {
    const c = (r ?? {}) as Record<string, unknown>;
    const ref = clean(c.ref, 40);
    if (!ref) continue;
    out.push({
      ref,
      key: clean(c.key, 120),
      label: clean(c.label, 180),
      kind: (clean(c.kind, 20) || "text") as FormControl["kind"],
      section: clean(c.section, 180) || undefined,
      options: Array.isArray(c.options) ? c.options.slice(0, 12).map((o) => clean(o, 120)).filter(Boolean) : undefined,
      required: c.required === true || undefined,
      filled: false,
      preview: "",
      secret: false,
    });
  }
  return out;
}

/** Offered keys, re-checked against the catalogue. Sensitive keys are dropped. */
function readOffer(raw: unknown): { key: string; label: string }[] {
  if (!Array.isArray(raw)) return [];
  const out: { key: string; label: string }[] = [];
  const seen = new Set<string>();
  for (const r of raw.slice(0, MAX_OFFER)) {
    const key = clean((r as { key?: unknown })?.key, 120);
    if (!key || seen.has(key)) continue;
    if (!keyIsReal(key) || keyIsSensitive(key)) continue;
    seen.add(key);
    out.push({ key, label: labelForKey(key) ?? key });
  }
  return out;
}

export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as Body;
  const ask = readControls(body.ask);
  const offer = readOffer(body.offer);
  const title = clean(body.title, 120) || "this form";

  if (!ask.length) return NextResponse.json({ matches: [] as Match[] });
  if (!offer.length) {
    return NextResponse.json({
      matches: ask.map((c) => unplaced(c, "There is nothing saved yet that could answer this.")),
      reason: "nothing-on-file",
    });
  }
  if (!decisionsConfigured()) {
    return NextResponse.json({
      matches: ask.map((c) => unplaced(c, "Jarvis could not place this one, so it was left blank.")),
      reason: "no-key",
    });
  }

  const offered = new Set(offer.map((o) => o.key));
  const matches: Match[] = [];

  // Free first. A box with one clear candidate is a yes/no question, and the
  // free model answers those; only the ambiguous ones cost anything.
  const { confirm, choose } = splitAsk(ask, offered);

  // Both rounds at once: they look at disjoint boxes, so waiting for the free
  // one before starting the paid one would add its latency for nothing.
  const [confirmed, chosen] = await Promise.all([
    (async () => {
      const out: Match[] = [];
      const left: FormControl[] = [];
      for (const group of batches(confirm)) {
        const result = await decide(confirmRequest(group, title), { app: "forms", timeoutMs: 6_000 });
        const read = readConfirm(result, group);
        out.push(...read.matches);
        left.push(...read.undecided);
      }
      return { out, left };
    })(),
    (async () => {
      const out: Match[] = [];
      for (const group of batches(choose)) {
        const result = await decide(askRequest(group, offer, title), { app: "forms", timeoutMs: 6_000 });
        out.push(...readAsk(result, group, offered));
      }
      return out;
    })(),
  ]);

  matches.push(...confirmed.out, ...chosen);

  // Second round, and only for what the free model declined. On a form whose
  // labels were readable this list is empty and Jev is never called at all.
  for (const group of batches(confirmed.left)) {
    const result = await decide(askRequest(group, offer, title), { app: "forms", timeoutMs: 6_000 });
    matches.push(...readAsk(result, group, offered));
  }

  return NextResponse.json({
    matches,
    // What it cost, in plain terms, so the panel can say "free" honestly.
    passes: { free: confirm.length, paid: choose.length + confirmed.left.length },
  });
}

function unplaced(c: FormControl, why: string): Match {
  return { ref: c.ref, controlKey: c.key, key: null, confidence: 0, how: "none", why };
}
