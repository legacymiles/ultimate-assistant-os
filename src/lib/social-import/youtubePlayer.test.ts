// ---------------------------------------------------------------------------
// Reading YouTube's player answer.
//
// The fixtures are the shapes measured on 2026-12-09 (see youtubePlayer.ts's
// header): an ANDROID_VR answer with itag 18 progressive plus adaptive
// video-only formats, and the "Sign in to confirm you're not a bot" refusal
// that twelve of thirteen videos came back with. The refusal is asserted on
// purpose — reporting it faithfully is the feature.
// ---------------------------------------------------------------------------

import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./safeFetch", () => ({ fetchJsonPost: vi.fn() }));

import { fetchJsonPost } from "./safeFetch";
import {
  findYouTubeVideo,
  pickYouTubeFormat,
  playabilityProblem,
  playerRequestBody,
  YouTubePlayerError,
  youTubeDetails,
} from "./youtubePlayer";

const OK_ANSWER = {
  playabilityStatus: { status: "OK" },
  streamingData: {
    formats: [
      {
        itag: 18,
        url: "https://rr3---sn-x.googlevideo.com/videoplayback?itag=18",
        mimeType: 'video/mp4; codecs="avc1.42001E, mp4a.40.2"',
        width: 640,
        height: 360,
      },
    ],
    adaptiveFormats: [
      {
        itag: 401,
        url: "https://rr3---sn-x.googlevideo.com/videoplayback?itag=401",
        mimeType: 'video/mp4; codecs="av01.0.12M.08"',
        width: 3840,
        height: 2160,
        contentLength: "240334643",
      },
      {
        itag: 137,
        url: "https://rr3---sn-x.googlevideo.com/videoplayback?itag=137",
        mimeType: 'video/mp4; codecs="avc1.640028"',
        width: 1920,
        height: 1080,
        contentLength: "80911999",
      },
    ],
  },
  videoDetails: {
    title: "Rick Astley - Never Gonna Give You Up (Official Video) (4K Remaster)",
    author: "Rick Astley",
    shortDescription: "The official video for Never Gonna Give You Up.",
    lengthSeconds: "213",
    thumbnail: {
      thumbnails: [
        { url: "https://i.ytimg.com/vi/x/default.jpg", width: 120, height: 90 },
        { url: "https://i.ytimg.com/vi/x/sddefault.jpg", width: 640, height: 480 },
      ],
    },
  },
};

const BOT_CHECK = {
  playabilityStatus: { status: "LOGIN_REQUIRED", reason: "Sign in to confirm you’re not a bot" },
};

describe("playerRequestBody", () => {
  it("asks as the headset client, which is the one that answers unsigned", () => {
    const body = JSON.parse(playerRequestBody("dQw4w9WgXcQ"));
    expect(body.videoId).toBe("dQw4w9WgXcQ");
    expect(body.context.client.clientName).toBe("ANDROID_VR");
    expect(body.context.client.clientVersion).toMatch(/^\d+\.\d+/);
  });
});

describe("playabilityProblem", () => {
  it("is null when YouTube served the video", () => {
    expect(playabilityProblem(OK_ANSWER)).toBeNull();
  });

  it("says a bot check is a bot check, in plain words", () => {
    const said = playabilityProblem(BOT_CHECK);
    expect(said).toMatch(/isn't a bot/);
    // Never "sign in to YouTube and it'll work" — nobody can sign this server in.
    expect(said).not.toMatch(/connect youtube/i);
  });

  it("passes YouTube's own reason through for anything else", () => {
    expect(playabilityProblem({ playabilityStatus: { status: "ERROR", reason: "This video is unavailable" } })).toBe(
      "This video is unavailable",
    );
  });

  it("names the state when there is no reason, and copes with junk", () => {
    expect(playabilityProblem({ playabilityStatus: { status: "UNPLAYABLE" } })).toContain("UNPLAYABLE");
    expect(playabilityProblem({})).toMatch(/nothing usable/);
  });
});

describe("pickYouTubeFormat", () => {
  it("prefers the progressive format even when a taller video-only one exists", () => {
    const got = pickYouTubeFormat(OK_ANSWER);
    expect(got?.itag).toBe(18);
    expect(got?.progressive).toBe(true);
    expect([got?.width, got?.height]).toEqual([640, 360]);
  });

  it("falls back to the tallest video-only mp4 within the height cap", () => {
    const noProgressive = { ...OK_ANSWER, streamingData: { ...OK_ANSWER.streamingData, formats: [] } };
    const got = pickYouTubeFormat(noProgressive, 1080);
    expect(got?.itag).toBe(137);
    expect(got?.height).toBe(1080);
    expect(got?.contentLength).toBe(80911999);
  });

  it("ignores a signed format, rather than trying to decipher it", () => {
    const signed = {
      streamingData: {
        formats: [{ itag: 18, signatureCipher: "s=abc&url=https%3A%2F%2Fx", mimeType: "video/mp4", height: 360 }],
        adaptiveFormats: [],
      },
    };
    expect(pickYouTubeFormat(signed)).toBeNull();
  });

  it("is null when there is no streamingData at all", () => {
    expect(pickYouTubeFormat(BOT_CHECK)).toBeNull();
  });
});

describe("youTubeDetails", () => {
  it("takes the title, the full description, the author and the biggest cover", () => {
    const got = youTubeDetails(OK_ANSWER);
    expect(got.title).toContain("Never Gonna Give You Up");
    expect(got.caption).toBe("The official video for Never Gonna Give You Up.");
    expect(got.author).toBe("Rick Astley");
    expect(got.durationSec).toBe(213);
    expect(got.thumbnailUrl).toContain("sddefault");
  });

  it("gives empty values rather than throwing on a bare answer", () => {
    expect(youTubeDetails({})).toEqual({
      title: "",
      caption: "",
      author: "",
      thumbnailUrl: null,
      durationSec: null,
    });
  });
});

describe("findYouTubeVideo", () => {
  beforeEach(() => vi.mocked(fetchJsonPost).mockReset());

  it("returns the format and the words for a video YouTube serves", async () => {
    vi.mocked(fetchJsonPost).mockResolvedValue(OK_ANSWER);
    const got = await findYouTubeVideo(new URL("https://www.youtube.com/watch?v=dQw4w9WgXcQ"));
    expect(got?.format.itag).toBe(18);
    expect(got?.author).toBe("Rick Astley");
    expect(got?.caption.length).toBeGreaterThan(0);
  });

  it("works from a Shorts link too", async () => {
    vi.mocked(fetchJsonPost).mockResolvedValue(OK_ANSWER);
    const got = await findYouTubeVideo(new URL("https://www.youtube.com/shorts/dQw4w9WgXcQ"));
    expect(got?.format.itag).toBe(18);
    expect(JSON.parse(String(vi.mocked(fetchJsonPost).mock.calls[0][1])).videoId).toBe("dQw4w9WgXcQ");
  });

  it("throws YouTube's own refusal, so the trail can quote it", async () => {
    vi.mocked(fetchJsonPost).mockResolvedValue(BOT_CHECK);
    await expect(findYouTubeVideo(new URL("https://youtu.be/kJQP7kiw5Fk"))).rejects.toThrow(YouTubePlayerError);
    await expect(findYouTubeVideo(new URL("https://youtu.be/kJQP7kiw5Fk"))).rejects.toThrow(/isn't a bot/);
  });

  it("asks for nothing when the link carries no video id", async () => {
    expect(await findYouTubeVideo(new URL("https://www.youtube.com/results?search_query=x"))).toBeNull();
    expect(fetchJsonPost).not.toHaveBeenCalled();
  });

  it("throws when the player does not answer at all", async () => {
    vi.mocked(fetchJsonPost).mockResolvedValue(null);
    await expect(findYouTubeVideo(new URL("https://youtu.be/dQw4w9WgXcQ"))).rejects.toThrow(/didn't answer/);
  });
});
