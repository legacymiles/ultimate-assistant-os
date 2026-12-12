// What happens when Facebook answers some pages and not others — the case
// that actually bites in production, where the same link behaves differently
// depending on which of Facebook's servers answers and from where.
import { beforeEach, describe, expect, it, vi } from "vitest";

const fetchText = vi.fn<(url?: string, maxBytes?: number, headers?: Record<string, string>) => Promise<string | null>>();

vi.mock("./safeFetch", () => ({
  fetchText: (url: string, maxBytes?: number, headers?: Record<string, string>) => fetchText(url, maxBytes, headers),
  safeFetch: vi.fn(),
  BROWSER_UA: "test",
}));

const { FacebookLoginWallError, findFacebookVideo } = await import("./facebook");

const POST = new URL("https://www.facebook.com/reel/1234567890123");
const LOGIN_WALL = '<meta property="og:title" content="Log into Facebook | Facebook" />';
const WITH_VIDEO = '<script>{"browser_native_hd_url":"https:\/\/video.xx.fbcdn.net\/v\/hd.mp4?x=1"}</script>';
const CAPTION = '<meta property="og:title" content="568K views | Beef kebabs" /><meta property="og:description" content="Grill them hot." />';
/** Facebook's current logged-out answer: its app shell, with only login chrome in it. */
const SHELL_WALL = '<html><head><title>Facebook</title></head><body><script>require("LoginFormController");</script></body></html>';

beforeEach(() => fetchText.mockReset());

describe("findFacebookVideo", () => {
  it("walks on to the next page when the first one has no video in it", async () => {
    fetchText.mockImplementation(async (url?: string) => ((url ?? "").includes("/plugins/video.php") ? "<html>nothing here</html>" : WITH_VIDEO + CAPTION));
    const found = await findFacebookVideo(POST, null);
    expect(found?.videoUrl).toBe("https://video.xx.fbcdn.net/v/hd.mp4?x=1");
    expect(found?.caption).toBe("Grill them hot.");
    // It did not stop at the embed player.
    expect(fetchText.mock.calls.length).toBeGreaterThan(1);
  });

  it("goes and gets the caption when the page that had the video had none", async () => {
    // The embed player carries the video but no og tags at all — measured.
    fetchText.mockImplementation(async (url?: string) => ((url ?? "").startsWith("https://m.facebook.com") ? CAPTION : WITH_VIDEO));
    const found = await findFacebookVideo(POST, null);
    expect(found?.videoUrl).toBe("https://video.xx.fbcdn.net/v/hd.mp4?x=1");
    expect(found?.caption).toBe("Grill them hot.");
    expect(found?.title).toBe("568K views | Beef kebabs");
    // The caption came from the small mobile page, not a second big one.
    expect(fetchText.mock.calls.map((c) => c[0])).toContain("https://m.facebook.com/reel/1234567890123");
  });

  it("says Facebook asked for a login when that is all any page gave", async () => {
    fetchText.mockResolvedValue(LOGIN_WALL);
    await expect(findFacebookVideo(POST, null)).rejects.toBeInstanceOf(FacebookLoginWallError);
  });

  it("does not blame a login when the pages simply had no video", async () => {
    fetchText.mockResolvedValue("<html><title>Beef kebabs | Facebook</title></html>");
    await expect(findFacebookVideo(POST, null)).resolves.toBeNull();
  });

  it("does not blame a login when no page answered at all", async () => {
    fetchText.mockResolvedValue(null);
    await expect(findFacebookVideo(POST, null)).resolves.toBeNull();
  });

  // The failure the owner actually hit on 2026-12-09, with share/r/1MatczN2ou.
  // Facebook's wall no longer says "Log into Facebook" anywhere: every page
  // answered HTTP 200 with 300-500 KB of app shell, title "Facebook", no og:*
  // tags and no video. The old code read that as "no video here", so the tile
  // said "try again later" and never offered a way in.
  it("knows the app-shell wall, which never says the word login in its title", async () => {
    fetchText.mockResolvedValue(SHELL_WALL);
    await expect(findFacebookVideo(POST, null)).rejects.toBeInstanceOf(FacebookLoginWallError);
  });

  it("says so when Facebook admits the post is 18+", async () => {
    fetchText.mockResolvedValue(`${SHELL_WALL}<a href="https://transparency.meta.com/policies/age-appropriate-content/">Learn more</a>`);
    await expect(findFacebookVideo(POST, null)).rejects.toMatchObject({ ageGated: true });
  });

  // Facebook hangs its login chrome off pages that DO serve a video. Judging a
  // page before looking for the video threw those away as "the login wall".
  it("takes the video off a page that carries login chrome as well", async () => {
    fetchText.mockResolvedValue(WITH_VIDEO + SHELL_WALL);
    const found = await findFacebookVideo(POST, null);
    expect(found?.videoUrl).toBe("https://video.xx.fbcdn.net/v/hd.mp4?x=1");
  });
});
