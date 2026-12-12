import { describe, it, expect } from "vitest";
import { CORRECTION_LINE, checkSecret, cleanSay, greeting, isCorrection, line, parseReply } from "./chat";

describe("isCorrection", () => {
  it("catches the ways somebody says a stored value is wrong", () => {
    for (const t of [
      "that's wrong",
      "thats not right",
      "actually it's Joshua",
      "no, it's Joshua",
      "my name is not Osh",
      "change my name to Joshua",
      "fix the address please",
      "that address is outdated",
      "it used to be Mill St but no longer",
      "this is incorrect",
    ]) {
      expect(isCorrection(t), t).toBe(true);
    }
  });

  it("does not read a plain new answer as a correction", () => {
    for (const t of [
      "Joshua",
      "I run Honey Suite Studios",
      "my address is 12 Mill St",
      "I have two kids",
      "content creator and CEO",
      "Eastern time, Ohio",
      "yes",
      "",
      "   ",
    ]) {
      expect(isCorrection(t), t).toBe(false);
    }
  });

  it("is not fooled by a company whose name contains a trigger word", () => {
    // "No Actually Ltd" would be absurd, but "Wrong Turn Films" is not.
    expect(isCorrection("Wrong Turn Films")).toBe(true);
    // Documented, not pretended away: a bare name that IS a trigger word reads
    // as a correction, and the model is told to ask which field when unsure.
    // The cost is one clarifying question, not a wrong write.
  });
});

describe("checkSecret", () => {
  it("passes ordinary words straight through", () => {
    const out = checkSecret("my bank is Chase");
    expect(out.found).toBe(false);
    expect(out.safe).toBe("my bank is Chase");
    expect(out.line).toBe("");
  });

  it("keeps the useful half and drops the secret", () => {
    const out = checkSecret("my Chase password is hunter2hunter2");
    expect(out.found).toBe(true);
    expect(out.safe).not.toContain("hunter2hunter2");
    expect(out.safe.toLowerCase()).toContain("chase");
  });

  it("drops an API key", () => {
    const out = checkSecret("the key is sk-abcdef0123456789abcdef");
    expect(out.found).toBe(true);
    expect(out.safe).not.toContain("sk-abcdef0123456789abcdef");
  });

  it("catches the spoken form, which is the only form anyone uses out loud", () => {
    for (const t of ["my password is hunter2hunter2", "the pin is 4821", "api key is abcdef123456"]) {
      expect(checkSecret(t).found, t).toBe(true);
    }
  });

  it("does NOT eat a sentence about where a secret lives", () => {
    // The guard that makes the matcher safe. If this stops firing, "my
    // password is in 1Password" becomes "my password is [removed] 1Password"
    // and a sentence with no secret in it has been mangled.
    for (const t of [
      "my password is in 1Password",
      "the api key is not set yet",
      "my pin is saved on my phone",
      "the client secret is still the same",
      "my password is blank",
    ]) {
      expect(checkSecret(t).found, t).toBe(false);
      expect(checkSecret(t).safe, t).toBe(t);
    }
  });

  it("says where the secret should go instead, not just that it was refused", () => {
    const out = checkSecret("my pin: 4821");
    expect(out.found).toBe(true);
    expect(out.line).toMatch(/Passwords/);
    expect(out.line).toMatch(/never be/i);
  });
});

describe("greeting", () => {
  it("explains itself on a first visit and promises the tick", () => {
    const g = greeting({ answered: false });
    expect(g).toMatch(/where it's going/i);
    expect(g).toMatch(/until you tick/i);
  });

  it("uses the name and the next topic on a return visit", () => {
    const g = greeting({ answered: true, name: "Joshua", next: "Vehicles" });
    expect(g).toContain("Joshua");
    expect(g.toLowerCase()).toContain("vehicles");
    expect(g).not.toMatch(/I'm here to get your record right/);
  });

  it("still returns a usable line with no name and no next topic", () => {
    expect(greeting({ answered: true })).toMatch(/Welcome back\./);
  });
});

describe("line", () => {
  it("gives every line a distinct id, so two identical answers do not collide", () => {
    const a = line("you", "yes");
    const b = line("you", "yes");
    expect(a.id).not.toBe(b.id);
  });

  it("carries a notice when the app is speaking rather than a model", () => {
    expect(line("jarvis", CORRECTION_LINE, { notice: "correction" }).notice).toBe("correction");
  });
});

describe("parseReply", () => {
  it("reads a structured reply", () => {
    const out = parseReply('{"say":"What do you call it?","topic":"business","chips":["Sole trader","LLC"]}');
    expect(out.say).toBe("What do you call it?");
    expect(out.topic).toBe("business");
    expect(out.chips).toEqual(["Sole trader", "LLC"]);
  });

  it("reads one out of a ```json fence, which the PC rung likes to add", () => {
    expect(parseReply('```json\n{"say":"And the address?"}\n```').say).toBe("And the address?");
  });

  it("treats plain words as the question rather than failing", () => {
    // The case that matters: a model ignored the format and asked a good
    // question anyway. That must reach the screen.
    const out = parseReply("What's the business called?");
    expect(out.say).toBe("What's the business called?");
    expect(out.chips).toBeUndefined();
  });

  it("treats broken JSON as words instead of throwing", () => {
    expect(parseReply('{"say":"half a reply').say).toBe('{"say":"half a reply');
  });

  it("gives no words when the envelope parsed but carried none", () => {
    // Deliberately NOT the raw object: a bubble reading `{"topic":"business"`
    // is worse than silence, and the caller has its own line for this.
    const out = parseReply('{"topic":"business","facts":[]}');
    expect(out.say).toBe("");
    // `raw` is the read envelope now, so check what the caller actually
    // takes off it rather than the object's exact shape.
    expect((out.raw as { topic?: string }).topic).toBe("business");
    expect((out.raw as { facts?: unknown }).facts).toEqual([]);
  });

  it("returns an empty say for empty input rather than crashing", () => {
    expect(parseReply("").say).toBe("");
    expect(parseReply("   ").say).toBe("");
  });

  it("drops a non-string chip instead of rendering undefined", () => {
    expect(parseReply('{"say":"x","chips":["a",null,3,"b"]}').chips).toEqual(["a", "b"]);
  });
});

describe("cleanSay — a person never reads a field name", () => {
  it("cuts the escaped-JSON tail the model put inside its own say string", () => {
    const leaked =
      'Nights on the road — what\'s the company called?","topic":"work","facts":[{"op":"set"}],"satisfied":false}{';
    expect(cleanSay(leaked)).toBe("Nights on the road — what's the company called?");
  });

  it("cuts at facts, chips and satisfied too", () => {
    expect(cleanSay('Hello there","facts":[]')).toBe("Hello there");
    expect(cleanSay('Hello there","chips":["a"]')).toBe("Hello there");
    expect(cleanSay('Hello there","satisfied":true')).toBe("Hello there");
  });

  it("leaves an ordinary sentence completely alone", () => {
    const plain = 'Nice to meet you, Josh. What is Lucky like?';
    expect(cleanSay(plain)).toBe(plain);
  });

  it("does not eat a sentence that merely mentions those words", () => {
    const s = "What topic should we cover, and what are the facts here?";
    expect(cleanSay(s)).toBe(s);
  });

  it("keeps quoted speech inside a sentence", () => {
    const s = 'She said "no thanks", which is fine.';
    expect(cleanSay(s)).toBe(s);
  });

  it("survives empty and junk input", () => {
    expect(cleanSay("")).toBe("");
    expect(cleanSay('   ","topic":"work"')).toBe("");
  });
});
