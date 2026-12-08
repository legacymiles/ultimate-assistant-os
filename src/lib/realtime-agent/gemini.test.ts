import { describe, expect, it } from "vitest";

import {
  AUDIO_IN,
  LIMITS,
  LIVE_MODEL,
  RATES,
  blockerFromClose,
  capLine,
  checkFace,
  costOf,
  geminiBlockerText,
  limitLine,
  limitState,
  modelPath,
  money,
  perHour,
  sessionCapSec,
  setupMessage,
  shortMime,
  socketUrl,
} from "./gemini";

const BASE = { project: "my-proj", region: "us-central1", systemPrompt: "Be brief." };

describe("the socket", () => {
  it("is a Vertex address in the region asked for", () => {
    expect(socketUrl("eu", "tok")).toContain("wss://eu-aiplatform.googleapis.com/ws/");
    expect(socketUrl("eu", "tok")).toContain("BidiGenerateContent");
  });

  // A browser cannot set a header on a WebSocket, which is the whole reason
  // the token is in the query string rather than an Authorization header.
  it("carries the token in the query string, escaped", () => {
    expect(socketUrl("us-central1", "a/b+c")).toContain("access_token=a%2Fb%2Bc");
  });

  it("falls back to a real region rather than building a dead address", () => {
    expect(socketUrl("moon-base-1", "t")).toContain("us-central1-aiplatform");
  });

  it("names the model the way Vertex wants it", () => {
    expect(modelPath("p", "eu")).toBe(`projects/p/locations/eu/publishers/google/models/${LIVE_MODEL}`);
  });
});

describe("setupMessage", () => {
  it("asks for VIDEO, which is what asks for a face at all", () => {
    const m = setupMessage(BASE) as { setup: { generation_config: { response_modalities: string[] } } };
    expect(m.setup.generation_config.response_modalities).toEqual(["VIDEO"]);
  });

  // The trap: avatar_config sits NEXT TO generation_config, not inside it.
  // Nesting it is a setup Google accepts and then ignores.
  it("puts avatar_config beside generation_config, not inside it", () => {
    const setup = (setupMessage(BASE) as { setup: Record<string, unknown> }).setup;
    expect(setup).toHaveProperty("avatar_config");
    expect(setup.generation_config).not.toHaveProperty("avatar_config");
  });

  it("uses a built-in face when no photo was given", () => {
    const setup = (setupMessage(BASE) as { setup: { avatar_config: Record<string, unknown> } }).setup;
    expect(setup.avatar_config).toEqual({ avatar_name: "Ben" });
  });

  it("sends an uploaded photo as customized_avatar", () => {
    const setup = (
      setupMessage({ ...BASE, face: { data: "AAAA", mime: "image/png" } }) as {
        setup: { avatar_config: { customized_avatar: { image_data: string; image_mime_type: string } } };
      }
    ).setup;
    expect(setup.avatar_config.customized_avatar).toEqual({ image_data: "AAAA", image_mime_type: "png" });
  });

  it("turns both transcriptions on, because the transcript is a feature here", () => {
    const setup = (setupMessage(BASE) as { setup: Record<string, unknown> }).setup;
    expect(setup).toHaveProperty("input_audio_transcription");
    expect(setup).toHaveProperty("output_audio_transcription");
  });
});

// Google's own sample sends "png", not "image/png". The long form is a silent
// close, so this is worth its own test.
describe("shortMime", () => {
  it("is Google's short form, never the full type", () => {
    expect(shortMime("image/png")).toBe("png");
    expect(shortMime("image/jpeg")).toBe("jpeg");
    expect(shortMime("image/jpg")).toBe("jpeg");
    expect(shortMime("")).toBe("png");
  });
});

describe("checkFace", () => {
  it("takes a big enough portrait PNG", () => {
    expect(checkFace({ type: "image/png", size: 900_000 }, { w: 1024, h: 1536 })).toBeNull();
  });

  it("refuses a format Google doesn't document", () => {
    expect(checkFace({ type: "image/webp", size: 10 })).toContain("PNG");
  });

  it("gives the photo's own size when it is over 5 MB", () => {
    expect(checkFace({ type: "image/png", size: 7_400_000 })).toContain("7.4 MB");
  });

  // Google's minimum is a hard one, and the only fix is a bigger photo — so
  // the message has to carry both numbers.
  it("names both the minimum and what was given", () => {
    const why = checkFace({ type: "image/png", size: 10 }, { w: 400, h: 600 });
    expect(why).toContain("704 × 1280");
    expect(why).toContain("400 × 600");
  });

  it("refuses a landscape photo for a portrait avatar", () => {
    expect(checkFace({ type: "image/png", size: 10 }, { w: 1920, h: 1080 })).toContain("portrait");
  });
});

describe("what it costs", () => {
  it("is nothing before anybody speaks", () => {
    expect(costOf({ audioInSec: 0, audioOutSec: 0, videoInSec: 0 })).toBe(0);
    expect(money(0)).toBe("$0.00");
  });

  it("charges a minute of each at Google's published rate", () => {
    const c = costOf({ audioInSec: 60, audioOutSec: 60, videoInSec: 60 });
    expect(c).toBeCloseTo(RATES.audioInPerMin + RATES.audioOutPerMin + RATES.videoInPerMin, 6);
  });

  // Money is written as money. A raw float here is how "$0.0034000000000000002"
  // reaches a screen.
  it("writes small amounts without a float's tail", () => {
    expect(money(0.0034000000000000002)).toBe("$0.0034");
    expect(money(1.5)).toBe("$1.50");
  });

  it("projects an hour from the rate actually measured, not an assumed one", () => {
    // Half a minute of talking in a minute of session: an hour at that pace.
    const u = { audioInSec: 30, audioOutSec: 30, videoInSec: 0 };
    expect(perHour(u, 60)).toBeCloseTo(costOf(u) * 60, 6);
  });

  it("projects nothing from a session where nothing happened", () => {
    expect(perHour({ audioInSec: 0, audioOutSec: 0, videoInSec: 0 }, 0)).toBe(0);
  });
});

describe("the spending limit", () => {
  it("is off when there isn't one", () => {
    expect(limitState(5, null)).toBe("off");
    expect(limitState(5, 0)).toBe("off");
    expect(limitLine("off", 5, null)).toBe("");
  });

  it("warns before it stops, not after", () => {
    expect(limitState(0.5, 1)).toBe("fine");
    expect(limitState(0.85, 1)).toBe("near");
    expect(limitState(1, 1)).toBe("over");
  });

  it("says what happened and what to do, in money", () => {
    expect(limitLine("near", 0.85, 1)).toContain("$0.85");
    expect(limitLine("over", 1.2, 1)).toContain("Raise it");
  });
});

describe("how long a session can last", () => {
  // Google's own numbers: video eats tokens so much faster that the cap drops
  // from fifteen minutes to two. Showing the wrong one is promising time the
  // session has not got.
  it("drops sharply the moment a camera is on", () => {
    expect(sessionCapSec(false)).toBe(Math.min(LIMITS.audioOnlySec, LIMITS.connectionSec));
    expect(sessionCapSec(true)).toBe(LIMITS.withVideoSec);
    expect(sessionCapSec(true)).toBeLessThan(sessionCapSec(false));
  });

  it("never promises longer than Google keeps a connection open", () => {
    expect(sessionCapSec(false)).toBeLessThanOrEqual(LIMITS.connectionSec);
  });

  it("says the number out loud, and what to do about it", () => {
    expect(capLine(true)).toContain("2 minutes");
    expect(capLine(true)).toContain("Turn them off");
    expect(capLine(false)).toContain("10 minutes");
  });
});

describe("why it can't start", () => {
  // An allowlist problem does not arrive as a message — it arrives as the
  // socket shutting, and the REASON is the half that says which allowlist.
  it("believes Google's own words over the close code", () => {
    // Measured against Google on 2026-12-08, with billing live on the project:
    // a refused custom photo closes 1007, not 1008, saying exactly this.
    expect(
      blockerFromClose(1007, "Current project is not allowlisted for customized avatar feature.; [Session ID: x]"),
    ).toBe("no-custom-avatar");
  });

  it("does not report the whole project blocked when only the photo was", () => {
    // The bug this replaced: reading 1007 alone sent the owner to ask Google
    // for Live access they already had.
    expect(blockerFromClose(1007, "not allowlisted for customized avatar feature")).not.toBe("no-allowlist");
  });

  it("still guesses from the code when the close carried no reason", () => {
    expect(blockerFromClose(1008)).toBe("no-custom-avatar");
    expect(blockerFromClose(1007)).toBe("no-allowlist");
    expect(blockerFromClose(1007, "")).toBe("no-allowlist");
    expect(blockerFromClose(1000)).toBeNull();
    expect(blockerFromClose(1000, "going away")).toBeNull();
  });

  it("never pretends a stock face is what was asked for", () => {
    const text = geminiBlockerText("no-custom-avatar");
    expect(text).toContain("allowlisted");
    expect(text).toContain("your own doesn't");
  });

  it("says Vertex is needed rather than an AI Studio key", () => {
    expect(geminiBlockerText("no-project")).toContain("Vertex AI");
  });
});

describe("the audio contract", () => {
  it("is Google's exact mime string, rate included", () => {
    expect(AUDIO_IN.mime).toBe("audio/pcm;rate=16000");
    expect(AUDIO_IN.rate).toBe(16_000);
  });
});
