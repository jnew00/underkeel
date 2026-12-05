import { describe, expect, it } from "vitest";
import { failure, rpc } from "./mcp.ts";

describe("MCP transport", () => {
  const call = (body: unknown) => rpc(body, async () => failure("not called here"));

  it("answers the handshake and lists the tool", async () => {
    const init = (v: string) => call({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: v } });
    expect(await init("2025-06-18")).toMatchObject({ status: 200, body: { id: 1, result: { protocolVersion: "2025-06-18", capabilities: { tools: {} } } } });
    expect(await init("1999-01-01")).toMatchObject({ body: { result: { protocolVersion: "2025-11-25" } } });
    expect(await call({ jsonrpc: "2.0", method: "notifications/initialized" })).toEqual({ status: 202, body: null });
    expect(await call({ jsonrpc: "2.0", id: 2, method: "tools/list" })).toMatchObject({ body: { result: { tools: [{ name: "stress_token" }, { name: "stress_wallet" }] } } });
    expect(await call({ jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "stress_token" } })).toMatchObject({ body: { result: { isError: true } } });
    expect(await call({ jsonrpc: "2.0", id: 4, method: "resources/list" })).toMatchObject({ body: { error: { code: -32601 } } });
    expect(await call([{ jsonrpc: "2.0", id: 5, method: "ping" }])).toMatchObject({ status: 400 });
  });
});
