import { describe, expect, it } from "vitest";

import { OWN_FACE_SYSTEM, comboSetup } from "./combo";
import {
  DEFAULT_VOICE,
  VOICES,
  VOICE_FOR,
  cleanVoice,
  findVoice,
  mayAutoPick,
  readVoiceChoice,
  sessionVoice,
  voiceForFace,
  voiceLine,
  voicesBySound,
} from "./voices";

describe("the voice list", () => {
  it("has Google's 30 prebuilt voices, each once", () => {
    expect(VOICES).toHaveLength(30);
    expect(new Set(VOICES.map((v) => v.name)).size).toBe(30);
  });

  it("shows four female and four male voices before More voices", () => {
    expect(voicesBySound("female")).toHaveLength(4);
    expect(voicesBySound("male")).toHaveLength(4);
    expect(voicesBySound("female", true).length + voicesBySound("male", true).length).toBe(30);
  });

  it("starts a woman's face on a female voice and a man's on a male one", () => {
    expect(findVoice(voiceForFace("female"))?.sound).toBe("female");
    expect(findVoice(voiceForFace("male"))?.sound).toBe("male");
    expect(VOICE_FOR.female).not.toBe(DEFAULT_VOICE);
  });

  it("keeps the old default when the photo can't tell", () => {
    expect(voiceForFace("unsure")).toBe(DEFAULT_VOICE);
  });
});

describe("what may reach Google's setup frame", () => {
  it("only ever a listed name, in Google's spelling", () => {
    expect(cleanVoice("kore")).toBe("Kore");
    expect(cleanVoice(" Charon ")).toBe("Charon");
    expect(cleanVoice("Robot")).toBeNull();
    expect(cleanVoice('Kore"}],"x":"')).toBeNull();
    expect(cleanVoice(42)).toBeNull();
  });

  it("opens a session on the request, then the stored pick, then the default", () => {
    const stored = { voice: "Aoede", auto: false, faceId: "f1" };
    expect(sessionVoice("Leda", stored)).toBe("Leda");
    expect(sessionVoice("nonsense", stored)).toBe("Aoede");
    expect(sessionVoice(undefined, null)).toBe(DEFAULT_VOICE);
  });

  it("is what the combo setup frame actually carries", () => {
    const voice = (frame: Record<string, unknown>) =>
      (frame as { setup: { generation_config: { speech_config: { voice_config: { prebuilt_voice_config: { voice_name: string } } } } } })
        .setup.generation_config.speech_config.voice_config.prebuilt_voice_config.voice_name;
    expect(voice(comboSetup({ project: "p", region: "us-central1", systemPrompt: "s", voice: "kore" }))).toBe("Kore");
    expect(voice(comboSetup({ project: "p", region: "us-central1", systemPrompt: "s", voice: "evil" }))).toBe(DEFAULT_VOICE);
  });
});

describe("when the photo may change the voice", () => {
  it("always for a first face, and for every new face", () => {
    expect(mayAutoPick(null, "f1")).toBe(true);
    expect(mayAutoPick({ voice: "Puck", auto: false, faceId: "f1" }, "f2")).toBe(true);
  });

  it("never undoes a pick for the same face", () => {
    expect(mayAutoPick({ voice: "Puck", auto: false, faceId: "f1" }, "f1")).toBe(false);
    expect(mayAutoPick({ voice: "Kore", auto: true, faceId: "f1" }, "f1")).toBe(false);
  });
});

describe("the stored choice", () => {
  it("reads only a clean record", () => {
    expect(readVoiceChoice({ voice: "kore", auto: true, faceId: "f", presents: "female" })).toEqual({
      voice: "Kore",
      auto: true,
      faceId: "f",
      presents: "female",
    });
    expect(readVoiceChoice({ voice: "nope" })).toBeNull();
    expect(readVoiceChoice(null)).toBeNull();
    expect(readVoiceChoice({ voice: "Puck", presents: "robot" })).toEqual({ voice: "Puck", auto: false, faceId: "" });
  });

  it("says where the voice came from, honestly", () => {
    expect(voiceLine({ voice: "Kore", auto: true, presents: "female" })).toMatch(/picked from your photo/);
    expect(voiceLine({ voice: "Puck", auto: true, presents: "unsure" })).toMatch(/didn't say clearly/);
    expect(voiceLine({ voice: "Orus", auto: false })).toMatch(/your pick/);
  });
});

describe("what the own-face brain is told", () => {
  it("is not Alex — the face may be a woman's", () => {
    expect(OWN_FACE_SYSTEM).not.toMatch(/Alex/);
  });

  it("invites accent and style changes, and is honest about the voice itself", () => {
    expect(OWN_FACE_SYSTEM).toMatch(/accent/i);
    expect(OWN_FACE_SYSTEM).toMatch(/Southern/);
    expect(OWN_FACE_SYSTEM).toMatch(/start screen/);
  });
});
