// ---------------------------------------------------------------------------
// Artist Persona Studio — the voice training pipeline.
//
// This is the real job, and it is deliberately split from the persona text:
//
//   1. collect several public reference recordings (not one song)
//   2. isolate the vocal with the GPU server when it is awake
//   3. trim, mono, loudness-normalise and measure each sample
//   4. create a PERSISTENT Fish Audio voice model from the prepared samples
//   5. poll the provider until it is trained
//   6. speak three test lines with the model and measure what came back
//   7. write a quality report and keep the samples/tests as account assets
//
// When Fish is not configured the caller uses the instant AuK path instead;
// this module never fabricates a model id or a "trained" state.
// ---------------------------------------------------------------------------

import "server-only";

import { lookupArtist } from "./catalogue";
import {
  createFishModel,
  fishAsr,
  fishConfigured,
  fishModel,
  fishTts,
  getFishModel,
} from "./fish";
import { putPersonaAsset } from "./library";
import type { QualityCheck, VoiceModelRecord, VoiceSample, VoiceTest } from "./persona";
import { fetchReferenceAudio, isolateVocals, prepareSample, probeAudio } from "./vocalAudio";

export interface TrainStage {
  stage: string;
  label: string;
  pct: number;
}

export interface TrainResult {
  model: VoiceModelRecord;
  warnings: string[];
}

const TEST_LINES = [
  {
    label: "Neutral speech",
    text: "This is the voice, speaking at an easy pace, with room between the words.",
  },
  {
    label: "Emotional delivery",
    text: "I still hear your name in the quiet after the record ends.",
  },
  {
    label: "Rhythmic phrasing",
    text: "One, two, three, stay with me; don't let the moment go.",
  },
];

function check(id: string, label: string, passed: boolean, detail: string): QualityCheck {
  return { id, label, passed, detail };
}

function score(checks: QualityCheck[]): number {
  if (!checks.length) return 0;
  return Math.round((checks.filter((c) => c.passed).length / checks.length) * 100);
}

function average(values: number[]): number | null {
  const clean = values.filter((v) => Number.isFinite(v));
  if (!clean.length) return null;
  return clean.reduce((a, b) => a + b, 0) / clean.length;
}

/**
 * Train a persistent model for one persona.
 *
 * `sampleUrls` are catalogue preview URLs. The route and the UI both pass the
 * top tracks so training sees more than one performance; the function keeps at
 * most three prepared samples so a 5-minute function can finish.
 */
export async function trainStudioVoice(input: {
  uid: string;
  artist: string;
  personaId: string;
  sampleUrls?: string[];
  title?: string;
  onStage?: (stage: TrainStage) => void;
}): Promise<TrainResult> {
  if (!fishConfigured()) {
    throw new Error(
      "No trained-voice provider is configured. Add FISH_API_KEY to create persistent voice models, or use Quick voice (AuK, reference-conditioned) instead.",
    );
  }
  const stage = (s: TrainStage) => input.onStage?.(s);
  const warnings: string[] = [];
  const log: string[] = [];
  const note = (line: string) => {
    log.push(line);
  };

  stage({ stage: "collect", label: "Finding reference recordings", pct: 6 });
  let urls = (input.sampleUrls ?? []).filter(Boolean).slice(0, 2);
  if (!urls.length) {
    const lookup = await lookupArtist(input.artist).catch(() => null);
    urls = (lookup?.previews ?? []).slice(0, 2).map((p) => p.url);
  }
  if (!urls.length) throw new Error("No public reference recordings were found for this artist.");
  note(`${urls.length} reference recordings queued.`);

  const samples: VoiceSample[] = [];
  const prepared: { bytes: Buffer; name: string }[] = [];
  for (let i = 0; i < urls.length; i++) {
    stage({
      stage: "isolate",
      label: `Preparing reference ${i + 1} of ${urls.length}${i === 0 ? " — isolating the vocal" : ""}`,
      pct: 12 + i * 12,
    });
    const raw = await fetchReferenceAudio(urls[i]);
    if (!raw) {
      warnings.push(`Reference ${i + 1} could not be downloaded.`);
      continue;
    }

    const isolatedBytes = await isolateVocals(raw);
    const isolated = !!isolatedBytes;
    if (!isolated) {
      warnings.push(
        "The GPU was asleep, so this sample is the raw catalogue mix, not an isolated vocal. Wake the GPU and retrain for a cleaner model.",
      );
    }

    let preparedAudio;
    try {
      preparedAudio = await prepareSample(isolatedBytes ?? raw, 24);
    } catch (err) {
      warnings.push(`Reference ${i + 1} could not be prepared: ${(err as Error).message}`);
      continue;
    }
    if (preparedAudio.probe.durationS < 8) {
      warnings.push(`Reference ${i + 1} was too short after preparation and was skipped.`);
      continue;
    }

    const storagePath = `personas/${input.personaId}/samples/sample-${i + 1}.mp3`;
    try {
      await putPersonaAsset(input.uid, storagePath, preparedAudio.bytes, "audio/mpeg");
    } catch {
      // Keeping the sample is useful, not required for training.
    }
    samples.push({
      id: `vs_${i + 1}`,
      title: `Reference ${i + 1}`,
      sourceUrl: urls[i],
      storagePath,
      durationS: Math.round(preparedAudio.probe.durationS * 10) / 10,
      isolated,
      lufs: preparedAudio.probe.lufs,
      centroid: preparedAudio.probe.centroid,
      note: isolated ? "Vocal isolated on the GPU" : "Raw catalogue mix — GPU separation unavailable",
    });
    prepared.push({ bytes: preparedAudio.bytes, name: `reference-${i + 1}.mp3` });
  }

  if (!prepared.length) throw new Error("None of the reference recordings could be prepared for training.");
  note(`${prepared.length} samples prepared (${samples.filter((s) => s.isolated).length} isolated).`);

  stage({ stage: "upload", label: "Creating the persistent voice model", pct: 55 });
  const created = await createFishModel({
    title: input.title ?? `${input.artist} — Artist Persona`,
    description: `Private persona voice model for ${input.artist}. Trained from ${samples.length} reference recordings in Artist Persona Studio.`,
    samples: prepared,
    enhanceAudio: true,
  });
  note(`Model ${created.id} created (state: ${created.state}).`);

  stage({ stage: "train", label: "Training the voice model", pct: 66 });
  let state = created.state;
  const deadline = Date.now() + 120_000;
  while (state === "created" || state === "training") {
    if (Date.now() > deadline) {
      warnings.push("The provider is still training. The model id is saved; open the persona later to check it.");
      break;
    }
    await new Promise((r) => setTimeout(r, 3_000));
    const current = await getFishModel(created.id);
    if (!current) break;
    state = current.state;
    stage({
      stage: "train",
      label: state === "training" ? "Training the voice model" : state === "trained" ? "Voice model trained" : "Waiting on the provider",
      pct: state === "trained" ? 78 : 68,
    });
  }

  if (String(state) === "failed") {
    throw new Error("The provider rejected the voice model. Try different reference recordings.");
  }

  const tests: VoiceTest[] = [];
  const testAudio: { index: number; bytes: Buffer; expected: string }[] = [];
  if (state === "trained") {
    stage({ stage: "test", label: "Testing the trained voice", pct: 82 });
    const testLufs: number[] = [];
    for (let i = 0; i < TEST_LINES.length; i++) {
      const line = TEST_LINES[i];
      try {
        const audio = await fishTts({ text: line.text, referenceId: created.id, format: "mp3" });
        const probe = await probeAudio(audio.bytes);
        const storagePath = `personas/${input.personaId}/tests/test-${i + 1}.mp3`;
        try {
          await putPersonaAsset(input.uid, storagePath, audio.bytes, "audio/mpeg");
        } catch {
          /* the test still counts if it could not be archived */
        }
        if (probe.lufs) testLufs.push(probe.lufs);
        testAudio.push({ index: i, bytes: audio.bytes, expected: line.text });
        tests.push({
          id: `vt_${i + 1}`,
          label: line.label,
          text: line.text,
          storagePath,
          passed: audio.bytes.length > 1_000 && probe.durationS > 1,
          notes: `${probe.durationS.toFixed(1)}s${probe.lufs ? ` · ${probe.lufs.toFixed(1)} LUFS` : ""}`,
          lufs: probe.lufs,
          durationS: probe.durationS,
          centroid: probe.centroid,
        });
      } catch (err) {
        tests.push({
          id: `vt_${i + 1}`,
          label: line.label,
          text: line.text,
          passed: false,
          notes: (err as Error).message,
        });
      }
    }
    // Intelligibility: ask the ASR what it heard. This catches a model that
    // produces confident, loud, wrong words — the robotic failure the level
    // and brightness checks cannot see. Fish ASR is a paid endpoint, so it is
    // off unless the owner turns FISH_ASR_ENABLED on.
    stage({ stage: "quality", label: "Checking pacing and consistency", pct: 92 });
    if (process.env.FISH_ASR_ENABLED === "1") {
      for (const clip of testAudio) {
        const heard = await fishAsr(clip.bytes).catch(() => null);
        if (!heard) continue;
        const match = wordMatch(clip.expected, heard);
        tests[clip.index] = {
          ...tests[clip.index],
          transcript: heard,
          intelligibility: match,
          notes: `${tests[clip.index].notes} · ${Math.round(match * 100)}% words heard`,
        };
      }
    } else {
      log.push("Pronunciation ASR skipped: FISH_ASR_ENABLED is off (paid endpoint).");
    }
  }

  const sampleLufs = average(samples.map((s) => s.lufs ?? NaN));
  const testLufs = average(tests.map((t) => t.lufs ?? NaN));
  const loudnessGap = sampleLufs != null && testLufs != null ? Math.abs(sampleLufs - testLufs) : null;
  const heardTests = tests.filter((t) => t.intelligibility != null);
  const paces = tests
    .filter((t) => (t.durationS ?? 0) > 0.5)
    .map((t) => syllables(t.text) / (t.durationS as number))
    .filter((n) => Number.isFinite(n) && n > 0);
  const averagePace = average(paces);
  const sampleCentroid = average(samples.map((s) => s.centroid ?? NaN));
  const testCentroid = average(tests.map((t) => t.centroid ?? NaN));
  const centroidGap =
    sampleCentroid != null && testCentroid != null && sampleCentroid > 0
      ? Math.abs(sampleCentroid - testCentroid) / sampleCentroid
      : null;
  const checks: QualityCheck[] = [
    check("state", "Model trained", state === "trained", state === "trained" ? "Provider reports trained." : `Provider state: ${state}.`),
    check("samples", "Reference recordings", samples.length >= 1, `${samples.length} prepared sample${samples.length === 1 ? "" : "s"}.`),
    check(
      "isolated",
      "Clean vocal reference",
      samples.some((s) => s.isolated),
      samples.some((s) => s.isolated)
        ? "At least one sample was isolated from its instrumental."
        : "Only raw mixes were available; wake the GPU and retrain for a cleaner clone.",
    ),
    check(
      "tests",
      "Voice tests",
      tests.filter((t) => t.passed).length >= 2,
      `${tests.filter((t) => t.passed).length} of ${tests.length} test lines produced usable audio.`,
    ),
    check(
      "loudness",
      "Consistent level",
      loudnessGap == null || loudnessGap <= 9,
      loudnessGap == null ? "Not enough level data." : `${loudnessGap.toFixed(1)} LU between the reference average and the test average.`,
    ),
    check(
      "brightness",
      "Spectral profile",
      centroidGap == null || centroidGap <= 0.35,
      centroidGap == null
        ? "Not enough spectral data."
        : `${Math.round(centroidGap * 100)}% centroid difference (${Math.round(sampleCentroid ?? 0)} Hz reference vs ${Math.round(testCentroid ?? 0)} Hz test).`,
    ),
    check(
      "pacing",
      "Natural pacing",
      averagePace == null || (averagePace >= 1.2 && averagePace <= 7),
      averagePace == null ? "No usable durations." : `${averagePace.toFixed(1)} syllables per second across the test lines.`,
    ),
    ...(heardTests.length
      ? [
          check(
            "intelligibility",
            "Pronunciation",
            heardTests.filter((t) => (t.intelligibility ?? 0) >= 0.55).length >= Math.min(2, heardTests.length),
            `${heardTests.filter((t) => (t.intelligibility ?? 0) >= 0.55).length} of ${heardTests.length} test lines were intelligible when transcribed back.`,
          ),
        ]
      : []),
  ];

  const model: VoiceModelRecord = {
    provider: "fish",
    mode: "studio",
    state: state === "trained" ? "ready" : state === "failed" ? "failed" : "training",
    modelId: created.id,
    checkpoint: `fish:${created.id}`,
    title: input.title ?? `${input.artist} — Artist Persona`,
    createdAt: Date.now(),
    trainedAt: state === "trained" ? Date.now() : undefined,
    samples,
    tests,
    checks,
    trainingLog: log,
    settings: {
      model: fishModel(),
      enhanceAudio: true,
      trainMode: "fast",
    },
  };

  stage({
    stage: "done",
    label: state === "trained" ? "Trained voice ready" : "Voice model is still training",
    pct: 100,
  });

  return { model, warnings };
}

/** Rough syllable count, for a natural pacing band rather than a model score. */
function syllables(text: string): number {
  return String(text ?? "")
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .reduce((total, word) => {
      const groups = word.replace(/[^a-z]/g, "").match(/[aeiouy]+/g);
      return total + Math.max(1, groups?.length ?? 1);
    }, 0);
}

/** Fraction of the script's content words that came back from the ASR. */
function wordMatch(expected: string, heard: string): number {
  const words = (value: string) =>
    value
      .toLowerCase()
      .replace(/[^a-z0-9'\s]/g, " ")
      .split(/\s+/)
      .filter(Boolean);
  const wanted = words(expected);
  if (!wanted.length) return 0;
  const got = new Set(words(heard));
  return wanted.filter((w) => got.has(w)).length / wanted.length;
}

/** A quality score for the UI, from the saved checks. */
export function qualityScore(model: VoiceModelRecord | undefined): number {
  if (!model?.checks?.length) return 0;
  return score(model.checks);
}
