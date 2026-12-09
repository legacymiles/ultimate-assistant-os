import { describe, expect, it } from "vitest";

import { AVATAR_MODEL, CLIENT_LLM, FREE_PLAN } from "./anam";
import {
  ANAM_ENCODING,
  COMBO_MODEL,
  anamAudioConfig,
  comboBlocker,
  comboBlockerText,
  comboCapLine,
  comboCapSec,
  comboFaceLine,
  comboPlanLine,
  comboSetup,
  comboTokenRequest,
  rateFromMime,
} from "./combo";
import { AUDIO_OUT_RATE, LIVE_MODEL } from "./gemini";

const BASE = { project: "my-proj", region: "us-central1", systemPrompt: "Be brief." };

describe("the brain half's setup frame", () => {
  // The two load-bearing facts, both measured against Google on 2026-12-08.
  it("asks for AUDIO, because VIDEO is asking Google for a face", () => {
    const m = comboSetup(BASE) as { setup: { generation_config: { response_modalities: string[] } } };
    expect(m.setup.generation_config.response_modalities).toEqual(["AUDIO"]);
  });

  // This absence IS the feature. A session with avatar_config closes 1007
  // ("Current project is not allowlisted for customized avatar feature");
  // without it, the same project opens fine. Anyone adding it back has broken
  // the only agent that works without the allowlist.
  it("sends NO avatar_config at all — that is what dodges the allowlist", () => {
    const setup = (comboSetup(BASE) as { setup: Record<string, unknown> }).setup;
    expect(setup).not.toHaveProperty("avatar_config");
    expect(setup.generation_config).not.toHaveProperty("avatar_config");
    expect(JSON.stringify(setup)).not.toContain("customized_avatar");
  });

  it("names the same model as the Gemini agent", () => {
    const m = comboSetup(BASE) as { setup: { model: string } };
    expect(COMBO_MODEL).toBe(LIVE_MODEL);
    expect(m.setup.model).toContain(LIVE_MODEL);
    expect(m.setup.model).toContain("my-proj");
  });

  it("turns both transcriptions on, so the page can show what was said", () => {
    const setup = (comboSetup(BASE) as { setup: Record<string, unknown> }).setup;
    expect(setup).toHaveProperty("input_audio_transcription");
    expect(setup).toHaveProperty("output_audio_transcription");
  });

  it("carries the system prompt, since Google is the only half that thinks", () => {
    const m = comboSetup(BASE) as { setup: { system_instruction: { parts: { text: string }[] } } };
    expect(m.setup.system_instruction.parts[0].text).toBe("Be brief.");
  });
});

describe("the join between the two halves", () => {
  // The whole reason the rate is read rather than assumed: getting it wrong is
  // silent. Nothing errors — the voice just plays at the wrong speed and the
  // face lip-syncs a chipmunk.
  it("reads the rate Google actually declared", () => {
    expect(rateFromMime("audio/pcm;rate=24000")).toBe(24_000);
    expect(rateFromMime("audio/pcm;rate=16000")).toBe(16_000);
    expect(rateFromMime("AUDIO/PCM;RATE=44100")).toBe(44_100);
  });

  it("falls back to Gemini's own rate rather than refusing to speak", () => {
    expect(rateFromMime(undefined)).toBe(AUDIO_OUT_RATE);
    expect(rateFromMime("audio/pcm")).toBe(AUDIO_OUT_RATE);
    expect(rateFromMime("nonsense")).toBe(AUDIO_OUT_RATE);
  });

  it("ignores a rate outside anything audio could be", () => {
    expect(rateFromMime("audio/pcm;rate=1")).toBe(AUDIO_OUT_RATE);
    expect(rateFromMime("audio/pcm;rate=999999")).toBe(AUDIO_OUT_RATE);
  });

  // Measured: Google sends audio/pcm;rate=24000, and 24 kHz mono s16 is Anam's
  // native rate. If either side ever moves, this is the test that says so
  // instead of a user hearing a chipmunk.
  it("hands Anam exactly what Gemini emits, with no resampling", () => {
    const cfg = anamAudioConfig("audio/pcm;rate=24000");
    expect(cfg).toEqual({ encoding: ANAM_ENCODING, sampleRate: 24_000, channels: 1 });
    expect(cfg.sampleRate).toBe(AUDIO_OUT_RATE);
  });

  it("is mono and 16-bit, the only encoding Anam takes", () => {
    expect(anamAudioConfig().channels).toBe(1);
    expect(anamAudioConfig().encoding).toBe("pcm_s16le");
  });
});

describe("the face half's token", () => {
  it("turns audio passthrough on — the key that lets us drive the face", () => {
    const req = comboTokenRequest({ avatarId: "av_1", voiceId: "vo_1" });
    expect(req.personaConfig.enableAudioPassthrough).toBe(true);
  });

  // The difference from the API agent, and it matters: there the hub writes
  // the sentence and Anam speaks it, so Anam needs a client LLM and a prompt.
  // Here Anam is handed finished audio. A prompt would be a second
  // personality, and an llmId would be a second brain.
  it("gives Anam no brain and no prompt of its own", () => {
    const req = comboTokenRequest({ avatarId: "av_1", voiceId: "vo_1" });
    expect(req.personaConfig).not.toHaveProperty("llmId");
    expect(req.personaConfig).not.toHaveProperty("systemPrompt");
    expect(JSON.stringify(req)).not.toContain(CLIENT_LLM);
  });

  it("uses the avatar model that can be built from a photo", () => {
    expect(comboTokenRequest({ avatarId: "a", voiceId: "v" }).personaConfig.avatarModel).toBe(AVATAR_MODEL);
  });

  it("never asks for longer than the free plan allows", () => {
    const req = comboTokenRequest({ avatarId: "a", voiceId: "v", maxSessionSeconds: 99_999 });
    expect(req.personaConfig.maxSessionLengthSeconds).toBe(FREE_PLAN.maxConversationSeconds);
  });

  it("asks for what is left of the month when that is less", () => {
    const req = comboTokenRequest({ avatarId: "a", voiceId: "v", maxSessionSeconds: 45 });
    expect(req.personaConfig.maxSessionLengthSeconds).toBe(45);
  });

  it("waits to be spoken to rather than opening with a greeting", () => {
    expect(comboTokenRequest({ avatarId: "a", voiceId: "v" }).personaConfig.skipGreeting).toBe(true);
  });
});

describe("how long it can run", () => {
  // Two caps apply and the SHORTER one is the truth. Google's ten minutes is
  // the famous one; Anam's free plan cuts a conversation at three, so showing
  // Google's would promise seven minutes that do not exist.
  it("takes Anam's three minutes over Google's ten", () => {
    expect(comboCapSec()).toBe(FREE_PLAN.maxConversationSeconds);
    expect(comboCapSec()).toBeLessThan(10 * 60);
  });

  it("shortens again when the month is nearly out", () => {
    expect(comboCapSec(40)).toBe(40);
  });

  it("never goes negative on an exhausted month", () => {
    expect(comboCapSec(-10)).toBe(0);
  });

  it("says the number, and what to do about it", () => {
    expect(comboCapLine()).toContain("3 minutes");
    expect(comboCapLine()).toContain("Start him again");
  });
});

describe("which half is missing", () => {
  const ALL = {
    googleReady: true,
    googleAccount: true,
    anamKey: true,
    avatar: true,
    voice: true,
    minutesLeft: true,
  };

  it("is nothing when both halves are set up", () => {
    expect(comboBlocker(ALL)).toBeNull();
  });

  // The agent needs two accounts at once, so "it didn't start" is useless —
  // it sends the owner to look at the wrong one.
  it("names Google before Anam, because Google is the half that charges", () => {
    expect(comboBlocker({ ...ALL, googleAccount: false, anamKey: false })).toBe("no-google");
    expect(comboBlocker({ ...ALL, googleReady: false })).toBe("no-project");
  });

  it("names each missing piece of the Anam half separately", () => {
    expect(comboBlocker({ ...ALL, anamKey: false })).toBe("no-anam");
    expect(comboBlocker({ ...ALL, avatar: false })).toBe("no-avatar");
    expect(comboBlocker({ ...ALL, voice: false })).toBe("no-voice");
    expect(comboBlocker({ ...ALL, minutesLeft: false })).toBe("no-minutes");
  });

  it("says where to get a face, not just that there isn't one", () => {
    expect(comboBlockerText("no-avatar")).toContain("photo");
    expect(comboBlockerText("no-anam")).toContain("free");
  });

  it("says running out is the plan working, not a fault", () => {
    expect(comboBlockerText("no-minutes")).toContain("nothing was charged");
  });

  it("explains that Google is the half that sees", () => {
    expect(comboBlockerText("no-google")).toContain("sees your screen");
  });
});

describe("what it costs", () => {
  // One half charges and one half stops. A line that named only the charging
  // half would read as though the face cost money too.
  it("names the billed half and the free one", () => {
    const line = comboPlanLine();
    expect(line).toContain("Google");
    expect(line).toContain("Anam");
    expect(line).toContain("free");
    expect(line).toContain("$1.38");
  });
});

describe("whose face answers", () => {
  // The agent is literally called "your own face". A stock avatar reading
  // "Ready" with no qualifier is how an owner finds out too late that the
  // thing they just showed somebody was not them.
  it("says plainly when the face is NOT the owner's, and what to do", () => {
    const line = comboFaceLine("Mia", false);
    expect(line).toContain("Mia");
    expect(line).toContain("stock");
    expect(line).toContain("not yours");
    expect(line.toLowerCase()).toContain("upload a photo");
  });

  it("confirms the owner's own face without nagging them to upload again", () => {
    const line = comboFaceLine("Osh", true);
    expect(line).toContain("Osh");
    expect(line).toContain("your own photo");
    expect(line).not.toContain("stock");
  });

  it("asks for a photo when there is no face at all", () => {
    const line = comboFaceLine("", false);
    expect(line.toLowerCase()).toContain("no face on file");
    expect(line.toLowerCase()).toContain("photo");
  });

  it("never claims a stock face is the owner's, whatever it is called", () => {
    for (const name of ["Osh", "Your Face", "Mia"]) {
      expect(comboFaceLine(name, false)).toContain("not yours");
    }
  });
});
