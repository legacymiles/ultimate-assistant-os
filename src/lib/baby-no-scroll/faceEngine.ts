"use client";

// ---------------------------------------------------------------------------
// The face tracker, created once per page and reused.
//
// Building MediaPipe's FaceLandmarker means fetching its WASM and model and
// compiling GPU shaders — about a second on a phone. The old camera game did
// its equivalent every time the game opened. This keeps ONE promise for the
// page's life: the parent's "Allow the camera" (or opening the arcade's
// camera card) warms it, and every later open of Silly Faces is instant.
//
// The model is looked for on this site first (public/baby-no-scroll/face/
// face_landmarker.task, so it works offline and fetches nothing from anyone)
// and only then from Google's public MediaPipe model bucket. Either way only
// the MODEL is downloaded: camera frames are processed on this device and are
// never sent anywhere.
// ---------------------------------------------------------------------------

import type { FaceLandmarker } from "@mediapipe/tasks-vision";

const WASM = "/mediapipe/wasm";
const LOCAL_MODEL = "/baby-no-scroll/face/face_landmarker.task";
const PUBLIC_MODEL =
  "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task";

export const MAX_FACES = 4;

let engine: Promise<FaceLandmarker> | null = null;

async function build(): Promise<FaceLandmarker> {
  const { FilesetResolver, FaceLandmarker } = await import("@mediapipe/tasks-vision");
  const files = await FilesetResolver.forVisionTasks(WASM);
  const make = (modelAssetPath: string, delegate: "GPU" | "CPU") =>
    FaceLandmarker.createFromOptions(files, {
      baseOptions: { modelAssetPath, delegate },
      runningMode: "VIDEO",
      numFaces: MAX_FACES,
      minFaceDetectionConfidence: 0.45,
      minFacePresenceConfidence: 0.45,
      minTrackingConfidence: 0.4,
      outputFaceBlendshapes: false,
      outputFacialTransformationMatrixes: false,
    });
  let model = LOCAL_MODEL;
  try {
    const head = await fetch(LOCAL_MODEL, { method: "HEAD" });
    if (!head.ok) model = PUBLIC_MODEL;
  } catch {
    model = PUBLIC_MODEL;
  }
  try {
    return await make(model, "GPU");
  } catch {
    // No WebGL2 or a GPU the delegate refuses: the CPU path is slower but works.
    return await make(model, "CPU");
  }
}

/** The shared tracker. Rejects (and lets the next call retry) when it cannot be built. */
export function faceEngine(): Promise<FaceLandmarker> {
  if (!engine) {
    engine = build().catch((err) => {
      engine = null;
      throw err;
    });
  }
  return engine;
}

/** Start building it now, quietly, so the game opens with the tracker ready. */
export function prewarmFaces(): void {
  if (typeof window === "undefined") return;
  void faceEngine().catch(() => {});
}
