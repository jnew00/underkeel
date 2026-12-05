import { afterEach, describe, expect, it, vi } from "vitest";
import { quoteOut } from "./jupiter.ts";

// Status and body as /swap/v1/quote answered on 5 Dec 2026.
const answer = (status: number, body?: object) => vi.stubGlobal("fetch", async () => new Response(body ? JSON.stringify(body) : null, { status }));

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("quoteOut", () => {
  it("is null only for Jupiter's no-route codes; any other error is a failure", async () => {
    answer(400, { error: "No routes found", errorCode: "NO_ROUTES_FOUND" });
    await expect(quoteOut("in", "out", "1")).resolves.toBeNull();
    answer(400, { error: "The token So11111111111111111111111111111111111111113 is not tradable", errorCode: "TOKEN_NOT_TRADABLE" });
    await expect(quoteOut("in", "out", "1")).resolves.toBeNull();

    // A malformed request, and a path that is not there (as a retired V1 would answer).
    answer(400, { error: "Query parameter inputMint cannot be parsed: WrongSize" });
    await expect(quoteOut("in", "out", "1")).rejects.toThrow("Jupiter 400");
    answer(404);
    await expect(quoteOut("in", "out", "1")).rejects.toThrow("Jupiter 404");
  });
});
