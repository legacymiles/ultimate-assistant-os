import { afterEach, describe, expect, it, vi } from "vitest";
import { disconnectBank, disconnectMessage, type DisconnectStore } from "./disconnect";
import { endConnection, linkTokenRequest, plaidProvider } from "./plaid";
import { simplefinProvider } from "./simplefin";
import type { BankProvider, Connection } from "./types";

const CONN: Connection = { id: "conn-1", accessToken: "tok", cursor: null };

function makeStore(calls: string[]): DisconnectStore {
  return {
    releasePayments: async () => void calls.push("releasePayments"),
    deleteAlerts: async () => void calls.push("deleteAlerts"),
    deleteConnection: async () => void calls.push("deleteConnection"),
  };
}

function withEnd(end: BankProvider["endConnection"]): BankProvider {
  return { ...plaidProvider, endConnection: end };
}

describe("disconnectBank", () => {
  it("ends it at the provider, frees the payments, then deletes", async () => {
    const calls: string[] = [];
    const provider = withEnd(async () => void calls.push("provider"));
    expect(await disconnectBank(provider, CONN, "conn-1", makeStore(calls))).toBe("ended");
    // Payments before the connection: a 'transaction' payment whose charge is
    // deleted under it breaks finance_bill_payments_evidence.
    expect(calls).toEqual(["provider", "releasePayments", "deleteAlerts", "deleteConnection"]);
  });

  // Deleting the token first would leave a live, billed link nobody can end.
  it("deletes nothing when the provider cannot be reached", async () => {
    const calls: string[] = [];
    const provider = withEnd(async () => {
      throw new Error("down");
    });
    await expect(disconnectBank(provider, CONN, "conn-1", makeStore(calls))).rejects.toThrow("down");
    expect(calls).toEqual([]);
  });

  it("does not delete the connection if the payments could not be freed", async () => {
    const calls: string[] = [];
    const store = { ...makeStore(calls), releasePayments: async () => Promise.reject(new Error("db")) };
    await expect(disconnectBank(withEnd(async () => {}), CONN, "conn-1", store)).rejects.toThrow("db");
    expect(calls).toEqual([]);
  });

  it("still deletes our copy when the token can no longer be read", async () => {
    const calls: string[] = [];
    expect(await disconnectBank(plaidProvider, null, "conn-1", makeStore(calls))).toBe("by-hand");
    expect(calls).toContain("deleteConnection");
  });

  it("deletes a SimpleFIN link here and says it must be removed there too", async () => {
    const calls: string[] = [];
    const side = await disconnectBank(simplefinProvider, CONN, "conn-1", makeStore(calls));
    expect(side).toBe("by-hand");
    expect(calls).toContain("deleteConnection");
    expect(disconnectMessage("simplefin", "PNC", side)).toMatch(/SimpleFIN account/);
  });
});

describe("Plaid", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  function answer(status: number, body: unknown) {
    vi.stubEnv("PLAID_CLIENT_ID", "id");
    vi.stubEnv("PLAID_SECRET", "secret");
    vi.stubEnv("PLAID_ENV", "sandbox");
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => new Response(JSON.stringify(body), { status }));
    vi.stubGlobal("fetch", fetchMock);
    return fetchMock;
  }

  it("removes the item", async () => {
    const fetchMock = answer(200, { request_id: "r" });
    await endConnection(CONN);
    expect(fetchMock.mock.calls[0][0]).toBe("https://sandbox.plaid.com/item/remove");
    expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body)).access_token).toBe("tok");
  });

  it.each(["ITEM_NOT_FOUND", "INVALID_ACCESS_TOKEN"])("treats %s as already ended, so a retry finishes", async (code) => {
    answer(400, { error_code: code });
    await expect(endConnection(CONN)).resolves.toBeUndefined();
  });

  it("does not swallow any other refusal", async () => {
    answer(500, { error_code: "INTERNAL_SERVER_ERROR" });
    await expect(endConnection(CONN)).rejects.toThrow();
  });

  // Plaid refuses the whole Link request if any product, in any product list,
  // is not enabled for the account in every country named. The access asked for
  // is Transactions, in the US.
  it("asks for Transactions in the US and nothing else", () => {
    const req = linkTokenRequest("user-1", "https://example.com/hook");
    expect(req.products).toEqual(["transactions"]);
    expect(req.country_codes).toEqual(["US"]);
    expect(Object.keys(req).filter((k) => /products/.test(k))).toEqual(["products"]);
    expect(req.webhook).toBe("https://example.com/hook");
    expect(linkTokenRequest("user-1")).not.toHaveProperty("webhook");
  });

  // Every sync would fail on it: /liabilities/get is outside Transactions.
  it("never asks for card terms", () => {
    expect(plaidProvider.fetchCardTerms).toBeUndefined();
    expect(plaidProvider.capabilities.cardStatements).toBe(false);
  });
});
