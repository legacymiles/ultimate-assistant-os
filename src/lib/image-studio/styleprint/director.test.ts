import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

// The one seam: every AI call in Styleprint goes through chat(). Mocking it is
// how a test can prove WHAT was sent to the model, which is the whole point of
// the two fixes below — one is "the picture is in the message", the other is
// "the real refusal reaches the screen".
const chat = vi.fn();
vi.mock("@/lib/image-studio/server", () => ({ chat: (...args: unknown[]) => chat(...args) }));
vi.mock("@/lib/ai/provider", () => ({ aiConfigured: () => true }));

import { direct, whyRefused } from "./server/ai";
import { emptySpec } from "./spec";

const answered = (content: string) => ({ choices: [{ message: { content } }] });

function style() {
  const spec = { ...emptySpec(), facets: { ...emptySpec().facets, lighting: "soft window light" } };
  return { spec, version: 1, history: [] };
}

// Braces matter: `() => chat.mockReset()` RETURNS the mock, and vitest calls a
// function returned from beforeEach as the test's teardown — so the throwing
// mock below was run again after its test passed, and failed it.
beforeEach(() => {
  chat.mockReset();
});

/**
 * The owner's ask, 26 Dec 2026: "i want to be able to talk to the agent about
 * the image to get the correct styleprint."
 *
 * Until then the Director read fourteen fields of TEXT and had never seen the
 * photograph they came from, so "you missed the grain" was an instruction it
 * had to take on faith. These tests are what stop that regressing: the picture
 * is either in the message or it is not, and only the message proves it.
 */
describe("the Style Director can see the reference picture", () => {
  const png = "data:image/webp;base64,AAAA";

  it("attaches the reference to the message it sends the model", async () => {
    chat.mockResolvedValue(answered('{"reply":"Colder now.","facets":{"color":"cooler, bluer shadows"}}'));
    await direct(style(), "colder", [], undefined, [png]);
    const parts = chat.mock.calls[0][1][1].content as { type: string; text?: string; image_url?: { url: string } }[];
    expect(Array.isArray(parts)).toBe(true);
    expect(parts.filter((p) => p.type === "image_url").map((p) => p.image_url?.url)).toEqual([png]);
    expect(String(parts[0].text)).toContain("Attached: the reference picture");
  });

  it("sends at most two pictures, because a turn is capped at 1,800 tokens", async () => {
    chat.mockResolvedValue(answered('{"reply":"ok","facets":{}}'));
    await direct(style(), "what do you see?", [], undefined, [`${png}1`, `${png}2`, `${png}3`, `${png}4`]);
    const parts = chat.mock.calls[0][1][1].content as { type: string }[];
    expect(parts.filter((p) => p.type === "image_url")).toHaveLength(2);
  });

  it("sends plain text when there is no reference, so a saved style still works", async () => {
    chat.mockResolvedValue(answered('{"reply":"ok","facets":{}}'));
    await direct(style(), "warmer");
    expect(typeof chat.mock.calls[0][1][1].content).toBe("string");
  });

  it("changes nothing when the Director only answers a question about the picture", async () => {
    chat.mockResolvedValue(answered('{"reply":"Hard flash, deep falloff behind.","facets":{}}'));
    const out = await direct(style(), "what do you see?", [], undefined, [png]);
    expect(out.changed).toEqual([]);
    expect(out.spec.facets.lighting).toBe("soft window light");
    expect(out.reply).toContain("Hard flash");
  });
});

/**
 * Why no model read the picture.
 *
 * Styleprint used to say "the vision model didn't answer" for every failure,
 * and on 26 Dec 2026 that cost a session: the free pool was answering 503
 * "content safety screening is temporarily unavailable", which no amount of
 * retrying fixes, and nothing on screen said so.
 */
describe("whyRefused", () => {
  it("pulls the provider's own sentence out of a status-prefixed error", () => {
    const err = new Error('503: {"error":{"message":"content safety screening is temporarily unavailable"}}');
    expect(whyRefused(err)).toBe("content safety screening is temporarily unavailable");
  });

  it("keeps a plain sentence as it is", () => {
    expect(whyRefused(new Error("429: every free pool is rate-limited right now"))).toBe("every free pool is rate-limited right now");
  });

  it("names a timeout as a timeout, not as a refusal", () => {
    expect(whyRefused(new Error("The operation was aborted due to timeout"))).toContain("too long");
  });

  it("still says something when there is nothing to say", () => {
    expect(whyRefused(new Error("502:"))).toContain("502");
    expect(whyRefused(undefined)).toBe("No picture-reader answered.");
  });

  it("treats a 200 that carries an error as the failure it is", async () => {
    // Measured: the free omni reader answers HTTP 200 after 182 seconds with no
    // `choices` and an aborted-upstream error in the body. Reading that as an
    // empty answer told the owner the model said nothing.
    chat.mockResolvedValue({ id: "gen-1", error: { message: "The operation was aborted", code: 504 } });
    const out = await direct(style(), "colder", [], undefined, ["data:image/webp;base64,AAAA"]);
    // Turned into plain words rather than echoed: "the operation was aborted"
    // is a provider's phrase, not a sentence anyone can act on.
    expect(out.reply).toContain("took too long");
    expect(out.warning).toContain("took too long");
    expect(out.changed).toEqual([]);
    // And it is a failure, not "nothing changed" — the style is untouched and
    // the person is told, instead of being handed an empty answer.
    expect(out.reply).not.toContain("Nothing in the style changed.");
  });

  it("tells the Director's failure reply the real reason", async () => {
    chat.mockImplementation(() => {
      throw new Error('503: {"error":{"message":"content safety screening is temporarily unavailable"}}');
    });
    const out = await direct(style(), "colder", [], undefined, ["data:image/webp;base64,AAAA"]);
    expect(out.reply).toContain("content safety screening");
    expect(out.warning).toContain("content safety screening");
    expect(out.changed).toEqual([]);
  });
});
