// ---------------------------------------------------------------------------
// Reading a video pin, in both of the page shapes Pinterest serves.
//
// The two fixtures are the real shapes measured on 2026-12-09 (see
// pinterest.ts's header), trimmed: the Redux one with `video_list`/`V_720P`,
// and the Relay one with `videoList`/`v720P` and a `pinner` object that has no
// name in it. Both carry the same schema.org VideoObject.
//
// Every one of these tests passes against the Redux shape alone, which is how
// the first version of this file shipped a parser that failed one live request
// in three. The Relay fixture is the point of this file.
//
// Nothing here touches the network — the tests that need a page hand
// `fetchText` a canned answer.
// ---------------------------------------------------------------------------

import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./safeFetch", () => ({ fetchText: vi.fn() }));

import { fetchText } from "./safeFetch";
import {
  extractPinterestVideo,
  findPinterestVideo,
  isoDurationSec,
  pinterestAuthor,
  pinterestCaption,
  pinterestRenditions,
  pinterestVideoObject,
  pixels,
  stringField,
  stripDatePrefix,
} from "./pinterest";

const MP4 = "https://v1.pinimg.com/videos/iht/expMp4/cc/0c/5f/cc0c5f23bfb7c8ec6745e55797fed2ba_720w.mp4";
const HLS = "https://v1.pinimg.com/videos/iht/hls/cc/0c/5f/cc0c5f23bfb7c8ec6745e55797fed2ba.m3u8";
const MPD = "https://v1.pinimg.com/videos/iht/av1-control-v4/cc/0c/5f/cc0c5f23bfb7c8ec6745e55797fed2ba.mpd";
const THUMB = "https://i.pinimg.com/videos/thumbnails/originals/cc/0c/5f/cc0c5f23bfb7c8ec6745e55797fed2ba.0000000.jpg";
const TEXT = "DIY Magic Drawing Watch\\n\\nWho knew a simple watch could turn into a surprise?\\n\\nEasy to make";

/** The schema.org block both shapes carry, with Pinterest's own odd units. */
const VIDEO_OBJECT = [
  '<script type="application/ld+json">',
  JSON.stringify({
    "@context": "https://schema.org",
    "@type": "VideoObject",
    name: "DIY Magic Drawing Watch… [Video] | Diy watch for kids, Crafts",
    description: "10 Jan 2026 — DIY Magic Drawing Watch\n\nWho knew a simple watch could turn into a surprise?",
    thumbnailUrl: THUMB,
    uploadDate: "2026-09-20T14:06:16.000Z",
    duration: "PT19S",
    width: "720 px",
    height: "1280 px",
    contentUrl: MP4,
    creator: { "@type": "Person", name: "Healthy Mum & Bub", url: "https://www.pinterest.com/healthymumandbub/" },
  }),
  "</script>",
].join("");

/** Shape 1: the Redux store, snake_case with SHOUTING rendition names. */
const REDUX_PIN = [
  '<html><head><meta property="og:title" content="DIY Magic Drawing Watch [Video] | Diy watch for kids" />',
  '<meta property="og:description" content="10 Jan 2026 — DIY Magic Drawing Watch Who knew a simple watch" />',
  '<meta property="og:image" content="https://i.pinimg.com/736x/10/31/92/og.jpg" />',
  VIDEO_OBJECT,
  '</head><body><script id="__PWS_DATA__" type="application/json">{"props":{"initialReduxState":{"pins":{',
  `"844493677059040":{"description":"${TEXT}","closeup_unified_description":"${TEXT}","grid_title":"",`,
  '"pinner":{"node_id":"VXNlcjo4NA==","website_url":null,"full_name":"Vicki Boscacci","type":"user"},',
  `"videos":{"video_list":{"V_720P":{"url":"${MP4}","width":720,"height":1280,"duration":19533,"thumbnail":"${THUMB}"},`,
  `"V_HLSV4":{"url":"${HLS}","width":720,"height":1280,"duration":19533,"thumbnail":"${THUMB}"}}}`,
  "}}}}</script></body></html>",
].join("");

/** Shape 2: the Relay cache, camelCase, and the pinner object carries no name. */
const RELAY_PIN = [
  '<html><head><meta property="og:title" content="DIY Magic Drawing Watch [Video] | Diy watch for kids" />',
  '<meta property="og:description" content="10 Jan 2026 — DIY Magic Drawing Watch Who knew a simple watch" />',
  VIDEO_OBJECT,
  '</head><body><script>{"data":{"v3GetPinQuery":{"data":{',
  `"description":"${TEXT}","closeupUnifiedDescription":"${TEXT}","gridTitle":"",`,
  '"pinner":{"domainUrl":null,"domainVerified":false,"entityId":"844631088562456","id":"VXNlcjo4NA==","connectionType":"Cable/DSL"},',
  `"videoList":{"vHLSV4":{"captionsUrls":null,"duration":19533,"height":1280,"width":720,"url":"${HLS}"},`,
  `"v720P":{"captionsUrls":null,"duration":19533,"height":1280,"width":720,"url":"${MP4}"},"__typename":"VideoList"}`,
  "}}}}</script></body></html>",
].join("");

/** A pin that merely links to a YouTube short: no video of Pinterest's own. */
const LINK_PIN = [
  '<html><head><meta property="og:title" content="shorts craft idea" />',
  '<meta property="og:description" content="Oct 8, 2026 — Enjoy the videos and music you love" /></head><body>',
  '<script id="__PWS_DATA__" type="application/json">{"props":{"pins":{"676736281556321667":{',
  '"description":"shorts craft idea","pinner":{"full_name":"Tonni Art"},"videos":null}}}}</script>',
  "</body></html>",
].join("");

const SHAPES: [string, string][] = [
  ["Redux shape", REDUX_PIN],
  ["Relay shape", RELAY_PIN],
];

describe.each(SHAPES)("extractPinterestVideo — %s", (_name, html) => {
  it("finds the mp4", () => {
    expect(extractPinterestVideo(html)?.videoUrl).toBe(MP4);
  });

  it("brings back the pin's own words, line breaks kept", () => {
    const got = extractPinterestVideo(html);
    expect(got?.caption).toContain("\n\n");
    expect(got?.caption.startsWith("DIY Magic Drawing Watch")).toBe(true);
    // Not og:description, which is flattened and prefixed with the date.
    expect(got?.caption).not.toMatch(/^10 Jan 2026/);
  });

  it("titles it with the first line, not the SEO tail", () => {
    expect(extractPinterestVideo(html)?.title).toBe("DIY Magic Drawing Watch");
  });

  it("credits the account that made the video", () => {
    expect(extractPinterestVideo(html)?.author).toBe("Healthy Mum & Bub");
  });

  it("reports the size and length", () => {
    const got = extractPinterestVideo(html);
    expect([got?.width, got?.height]).toEqual([720, 1280]);
    expect(got?.durationSec).toBe(20);
    expect(got?.thumbnailUrl).toBe(THUMB);
  });
});

describe("pinterestRenditions", () => {
  it("reads the rendition name in either shape", () => {
    expect(pinterestRenditions(REDUX_PIN).map((r) => r.name)).toEqual(["V_720P"]);
    expect(pinterestRenditions(RELAY_PIN).map((r) => r.name)).toEqual(["v720P"]);
  });

  it("leaves HLS and DASH playlists alone", () => {
    const urls = pinterestRenditions(`{"v720P":{"url":"${MP4}"},"vHLS":{"url":"${HLS}"},"vDASH":{"url":"${MPD}"}}`);
    expect(urls.map((r) => r.url)).toEqual([MP4]);
  });

  it("puts the tallest mp4 first and never repeats a URL", () => {
    const html =
      `{"V_480P":{"url":"https://v1.pinimg.com/a_480w.mp4","height":854},` +
      `"V_1080P":{"url":"https://v1.pinimg.com/b_1080w.mp4","height":1920},` +
      `"v1080Pdup":{"url":"https://v1.pinimg.com/b_1080w.mp4","height":1920}}`;
    expect(pinterestRenditions(html).map((r) => r.height)).toEqual([1920, 854]);
  });

  it("ignores a video URL that is not Pinterest's", () => {
    expect(pinterestRenditions(`{"V_720P":{"url":"https://evil.example/x.mp4","height":1280}}`)).toEqual([]);
  });

  it("finds nothing in a pin that only links somewhere else", () => {
    expect(pinterestRenditions(LINK_PIN)).toEqual([]);
  });
});

describe("the VideoObject fallback", () => {
  it("carries the pin on its own, with no rendition object anywhere", () => {
    const ldOnly = `<html><head>${VIDEO_OBJECT}</head><body>nothing else</body></html>`;
    const got = extractPinterestVideo(ldOnly);
    expect(got?.videoUrl).toBe(MP4);
    expect(got?.rendition).toBe("VideoObject");
    expect([got?.width, got?.height]).toEqual([720, 1280]);
    expect(got?.durationSec).toBe(19);
    expect(got?.author).toBe("Healthy Mum & Bub");
    // With no inline field, the date prefix comes off the JSON-LD description.
    expect(got?.caption.startsWith("DIY Magic Drawing Watch")).toBe(true);
  });

  it("is ignored when its contentUrl is not a Pinterest mp4", () => {
    const foreign = `<script type="application/ld+json">${JSON.stringify({
      "@type": "VideoObject",
      contentUrl: "https://www.youtube.com/watch?v=x",
    })}</script>`;
    expect(pinterestVideoObject(foreign)).not.toBeNull();
    expect(extractPinterestVideo(foreign)).toBeNull();
  });
});

describe("pinterestAuthor", () => {
  it("prefers the creator over the pinner", () => {
    expect(pinterestAuthor(REDUX_PIN)).toBe("Healthy Mum & Bub");
  });

  it("falls back to the name inside the pinner object", () => {
    const html = `{"related":{"full_name":"Someone Else"},"pinner":{"node_id":"x","full_name":"Vicki Boscacci"}}`;
    expect(pinterestAuthor(html)).toBe("Vicki Boscacci");
  });

  it("accepts the camelCase name when that is all there is", () => {
    expect(pinterestAuthor(`{"fullName":"Vicki Boscacci"}`)).toBe("Vicki Boscacci");
  });

  it("is empty when nobody is named", () => {
    expect(pinterestAuthor(`{"a":"b"}`)).toBe("");
  });
});

describe("pinterestCaption", () => {
  it("prefers the inline field in either shape", () => {
    for (const [, html] of SHAPES) expect(pinterestCaption(html)).toContain("\n\n");
  });

  it("falls back to og:description, date prefix removed", () => {
    expect(pinterestCaption('<meta property="og:description" content="Oct 8, 2026 — a caption" />')).toBe("a caption");
  });
});

describe("the small readers", () => {
  it("reads a value whole, through escaped quotes and newlines", () => {
    const html = String.raw`{"description":"she said \"wow\"\nthen left","other":"x"}`;
    expect(stringField(html, "description")).toBe('she said "wow"\nthen left');
  });

  it("skips a key whose value is not a string", () => {
    expect(stringField(`{"videos":null,"videos":"later"}`, "videos")).toBe("later");
  });

  it("turns Pinterest's units into numbers", () => {
    expect(pixels("720 px")).toBe(720);
    expect(pixels(1280)).toBe(1280);
    expect(pixels("auto")).toBeNull();
  });

  it("reads an ISO duration", () => {
    expect(isoDurationSec("PT19S")).toBe(19);
    expect(isoDurationSec("PT1M19S")).toBe(79);
    expect(isoDurationSec("PT1H0M5S")).toBe(3605);
    expect(isoDurationSec("19")).toBeNull();
  });

  it("strips a date prefix only when it is really a prefix", () => {
    expect(stripDatePrefix("10 Jan 2026 — hello")).toBe("hello");
    expect(stripDatePrefix("Oct 8, 2026 — hello")).toBe("hello");
    expect(stripDatePrefix("10 minutes - hello")).toBe("10 minutes - hello");
    expect(stripDatePrefix("Jan 2026 is the date we met")).toBe("Jan 2026 is the date we met");
  });
});

describe("findPinterestVideo", () => {
  beforeEach(() => vi.mocked(fetchText).mockReset());

  it("reads the page it is given", async () => {
    vi.mocked(fetchText).mockResolvedValue(RELAY_PIN);
    const got = await findPinterestVideo(new URL("https://www.pinterest.com/pin/844493677059040/"));
    expect(got?.videoUrl).toBe(MP4);
    expect(vi.mocked(fetchText).mock.calls[0][0]).toBe("https://www.pinterest.com/pin/844493677059040/");
  });

  it("is null when the page would not open", async () => {
    vi.mocked(fetchText).mockResolvedValue(null);
    expect(await findPinterestVideo(new URL("https://www.pinterest.com/pin/1/"))).toBeNull();
  });
});
