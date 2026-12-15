import { describe, expect, it } from "vitest";
import {
  dashboardTotals,
  economyOf,
  MAX_FAITH,
  ownerBySetting,
  pickSeed,
  resetRecord,
  roleFor,
  sanitizeProfile,
  STARTING_FAITH,
  validInviteEmail,
  validRoomCode,
  columnsOf,
} from "./account";
import { BILLING_ENABLED, entitled, entitlementsFor, FEATURES, PLANS } from "./plan";
import { buy, newProfile, recordMatch } from "./profile";
import { STARTER_IDS } from "./roster";
import { fighterItems } from "./economy";

describe("sanitizeProfile — the server never stores what the browser sent as-is", () => {
  it("keeps a real record exactly", () => {
    const p = newProfile("Willie");
    expect(sanitizeProfile(p)).toEqual(p);
  });

  it("drops unknown fighters and items, clamps Faith, trims the handle", () => {
    const p = {
      ...newProfile(),
      handle: "  Holy\u0000Roller with a very long name indeed  ",
      coins: 9e15,
      unlockedFighters: ["not-a-fighter", STARTER_IDS[0]],
      owned: ["made-up-item"],
      squads: [
        { name: "A", fighterId: "nope", weaponId: "nope", skinId: null },
        { name: "B", fighterId: STARTER_IDS[0], weaponId: null, skinId: null },
        { name: "C", fighterId: STARTER_IDS[0], weaponId: null, skinId: null },
      ],
      stats: { ...newProfile().stats, kills: -5, matches: 3.7 },
    };
    const s = sanitizeProfile(p);
    expect(s.handle.length).toBeLessThanOrEqual(18);
    expect(s.handle).not.toMatch(/\u0000/);
    expect(s.coins).toBe(MAX_FAITH);
    expect(s.unlockedFighters).not.toContain("not-a-fighter");
    expect(s.owned).toEqual([]);
    expect(s.squads[0].fighterId).not.toBe("nope");
    expect(s.squads[0].weaponId).toBeNull();
    expect(s.stats.kills).toBe(0);
    expect(s.stats.matches).toBe(3);
  });

  it("turns junk into a fresh record instead of throwing", () => {
    expect(sanitizeProfile(null).handle).toBe("Recruit");
    expect(sanitizeProfile("garbage").coins).toBe(STARTING_FAITH);
  });
});

describe("pickSeed — the first sign-in keeps whichever copy has the most progress", () => {
  it("prefers the copy with more matches", () => {
    const guest = recordMatch(newProfile("Guest"), { kills: 3, deaths: 1, damage: 900, won: true, tied: false, mvp: false, seconds: 90 }, 2).profile;
    const legacy = newProfile("Old");
    expect(pickSeed([guest, legacy]).handle).toBe("Guest");
    expect(pickSeed([legacy, guest]).handle).toBe("Guest");
  });

  it("gives a fresh record when there is nothing", () => {
    expect(pickSeed([null, undefined]).coins).toBe(STARTING_FAITH);
  });
});

describe("roles", () => {
  const owners = ["owner@example.com"];
  it("owner from the server's owner list, whatever the table says", () => {
    expect(roleFor("Owner@Example.com ", "player", owners)).toBe("owner");
    expect(ownerBySetting("owner@example.com", owners)).toBe(true);
  });
  it("owner from the stored role (promoted on the dashboard)", () => {
    expect(roleFor("willie@example.com", "owner", owners)).toBe("owner");
  });
  it("a player otherwise — including unknown stored values", () => {
    expect(roleFor("someone@example.com", "player", owners)).toBe("player");
    expect(roleFor("someone@example.com", "admin", owners)).toBe("player");
    expect(roleFor(null, null, owners)).toBe("player");
    expect(roleFor("x@y.z", null, [])).toBe("player");
  });
});

describe("the Faith economy the dashboard totals", () => {
  it("counts spending from what a player owns", () => {
    const item = fighterItems()[0];
    const rich = { ...newProfile(), coins: item.cost + 100 };
    const bought = buy(rich, item.id).profile;
    const e = economyOf(bought);
    expect(e.held).toBe(100);
    expect(e.spent).toBe(item.cost);
    expect(e.earned).toBe(100 + item.cost - STARTING_FAITH);
  });

  it("totals players, matches, activity and Faith", () => {
    const now = Date.parse("2026-12-13T12:00:00Z");
    const fresh = new Date(now - 3600_000).toISOString();
    const old = new Date(now - 30 * 24 * 3600_000).toISOString();
    const t = dashboardTotals(
      [
        { matches: 4, createdAt: fresh, updatedAt: fresh, economy: { held: 100, spent: 50, earned: 0 } },
        { matches: 6, createdAt: old, updatedAt: old, economy: { held: 200, spent: 0, earned: 10 } },
      ],
      { roomsOpened: 3, invitesSent: 2 },
      now,
    );
    expect(t).toEqual({
      players: 2,
      activeWeek: 1,
      newWeek: 1,
      matches: 10,
      roomsOpened: 3,
      invitesSent: 2,
      faithHeld: 300,
      faithSpent: 50,
      faithEarned: 10,
    });
  });

  it("pulls the dashboard columns out of the record", () => {
    const c = columnsOf(newProfile("Willie"));
    expect(c).toMatchObject({ handle: "Willie", faith: STARTING_FAITH, matches: 0, rank: "Recruit" });
  });
});

describe("reset", () => {
  it("wipes progress but keeps the handle and callsign", () => {
    const p = { ...newProfile("Willie"), coins: 99999, callsign: "Scott Free" };
    const r = resetRecord(p);
    expect(r.handle).toBe("Willie");
    expect(r.callsign).toBe("Scott Free");
    expect(r.coins).toBe(STARTING_FAITH);
    expect(r.stats.matches).toBe(0);
  });
});

describe("invites", () => {
  it("accepts real addresses and room codes only", () => {
    expect(validInviteEmail(" Friend@Example.com ")).toBe("friend@example.com");
    expect(validInviteEmail("not an email")).toBeNull();
    expect(validInviteEmail("a@b")).toBeNull();
    expect(validRoomCode("ab3k")).toBe("AB3K");
    expect(validRoomCode("A1O0")).toBeNull(); // 1, O and 0 are not in the alphabet
    expect(validRoomCode("ABCDE")).toBeNull();
  });
});

describe("billing — wired, switched off, no prices", () => {
  it("is off", () => {
    expect(BILLING_ENABLED).toBe(false);
  });
  it("entitles every plan (and an unknown one) to every feature while off", () => {
    for (const plan of ["free", "supporter", "anything", null]) {
      for (const f of FEATURES) expect(entitled(plan, f)).toBe(true);
    }
    expect(Object.values(entitlementsFor("free")).every(Boolean)).toBe(true);
  });
  it("carries no price anywhere", () => {
    expect(JSON.stringify(PLANS)).not.toMatch(/price|cost|\$|usd|amount/i);
  });
});

describe("where account emails point", () => {
  it("never mails a player a link to the machine that sent it", async () => {
    const { publicSiteUrl, DEFAULT_SITE } = await import("./server/mail");
    // OPENROUTER_SITE_URL is http://localhost:3000 on the owner's laptop.
    expect(publicSiteUrl({ OPENROUTER_SITE_URL: "http://localhost:3000" })).toBe(DEFAULT_SITE);
    expect(publicSiteUrl({ NEXT_PUBLIC_SITE_URL: "http://127.0.0.1:3210" })).toBe(DEFAULT_SITE);
    expect(publicSiteUrl({})).toBe(DEFAULT_SITE);
  });

  it("uses the public address when there is one, without a trailing slash", async () => {
    const { publicSiteUrl } = await import("./server/mail");
    expect(publicSiteUrl({ NEXT_PUBLIC_SITE_URL: "https://godsarmy.example/" })).toBe("https://godsarmy.example");
    expect(publicSiteUrl({ OPENROUTER_SITE_URL: "https://bighomieai.com" })).toBe("https://bighomieai.com");
    // A public address wins over a local one whatever order they are set in.
    expect(publicSiteUrl({ NEXT_PUBLIC_SITE_URL: "http://localhost:3000", GODS_ARMY_SITE_URL: "https://bighomieai.com" })).toBe("https://bighomieai.com");
  });
});
