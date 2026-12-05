// R10: the MCP protocol for one tool over Streamable HTTP (stateless, JSON responses, no stream).
// The Worker (src/worker/mcp.ts) supplies the tool call; this answers the JSON-RPC around it.

// Versions without JSON-RPC batches (2025-03-26 requires them, and 2024-11-05 is the older SSE transport).
export const VERSIONS = ["2025-11-25", "2025-06-18"];

export const TOOL = {
  name: "stress_token",
  title: "Stress a Solana token's exit",
  description:
    "How much of a Solana token can be sold before the price falls 2%, venue by venue (exchanges and Solana pools), and how much is left " +
    "if one venue fails. Returns the counted sell depth, the venues holding it, the dependence score (0-100, the largest venue's share), " +
    "the depth left without the failed venue, and, given sell_usd, the sale against the depth left and against a day's trading. " +
    "The same figures as the token page on Underkeel, which the result links to. Data by Coingecko API.",
  inputSchema: {
    type: "object",
    properties: {
      token: { type: "string", description: "A CoinGecko coin ID, a ticker, a name or a Solana mint address, e.g. kamino, JUP, Bonk." },
      failed_venue: {
        type: "string",
        description:
          "The venue that goes away: a venue ID or name from the result's venue list (an exchange such as binance, or a pool address), " +
          "a DEX such as orca (all its pools), or one of largest, all_exchanges, all_pools. Default largest.",
      },
      sell_usd: { type: "number", description: "A sale in US dollars to set against the depth left, as the page's exit plan does." },
    },
    required: ["token"],
    additionalProperties: false,
  },
  annotations: { readOnlyHint: true, openWorldHint: true },
};

export type ToolResult = { content: { type: "text"; text: string }[]; structuredContent?: Record<string, unknown>; isError?: boolean };

type Rpc = { jsonrpc?: unknown; id?: string | number | null; method?: unknown; params?: Record<string, unknown> };

export const failure = (text: string): ToolResult => ({ content: [{ type: "text", text }], isError: true });
const rpcError = (id: Rpc["id"], code: number, message: string) => ({ jsonrpc: "2.0", id: id ?? null, error: { code, message } });

/** One JSON-RPC message in, the HTTP status and body out (body null: 202, nothing to answer). */
export async function rpc(msg: unknown, callTool: (args: Record<string, unknown>) => Promise<ToolResult>): Promise<{ status: number; body: unknown }> {
  const m = msg as Rpc;
  if (!m || typeof m !== "object" || Array.isArray(m) || m.jsonrpc !== "2.0") return { status: 400, body: rpcError(null, -32600, "Invalid request") };
  // Notifications (no id) and responses get no answer.
  if (m.id === undefined || typeof m.method !== "string") return { status: 202, body: null };
  const id = m.id;
  const ok = (result: unknown) => ({ status: 200, body: { jsonrpc: "2.0", id, result } });
  switch (m.method) {
    case "initialize": {
      const asked = m.params?.protocolVersion;
      return ok({
        protocolVersion: typeof asked === "string" && VERSIONS.includes(asked) ? asked : VERSIONS[0],
        capabilities: { tools: {} },
        serverInfo: { name: "underkeel", title: "Underkeel", version: "0.1.0" },
        instructions:
          "Underkeel answers how much of a Solana token a holder can sell within 2% of the price, and what is left if a venue goes away. " +
          "Call stress_token with a token; name a failed_venue from its venue list to knock that one out.",
      });
    }
    case "ping":
      return ok({});
    case "tools/list":
      return ok({ tools: [TOOL] });
    case "tools/call":
      if (m.params?.name !== TOOL.name) return { status: 200, body: rpcError(id, -32602, `Unknown tool: ${String(m.params?.name)}`) };
      return ok(await callTool((m.params?.arguments ?? {}) as Record<string, unknown>));
    default:
      return { status: 200, body: rpcError(id, -32601, `Method not found: ${m.method}`) };
  }
}
