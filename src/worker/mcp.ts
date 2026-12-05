// R10: the MCP server's HTTP end and its tools, stress_token and stress_wallet. They read what the token
// and wallet pages read (page.ts) and compute with the pages' own functions (stress.ts), so the numbers match.
import type { Context } from "hono";
import { failure, rpc, VERSIONS, type ToolResult } from "../lib/mcp.ts";
import { stress, stressWallet } from "../lib/method/stress.ts";
import { MAX_QUERY, SOLANA_ADDRESS } from "../lib/search.ts";
import { gate } from "./limits.ts";
import { pageReport, walletPageReport } from "./page.ts";
import { mintOf, search } from "./search.ts";

const MAX_SALE_USD = 1e10;
const MAX_BODY = 16_384;

export async function mcp(c: Context<{ Bindings: Env }>) {
  // Browsers may not drive it from another site (the transport's DNS-rebinding rule); agents send no Origin.
  const origin = new URL(c.req.url).origin;
  const from = c.req.header("origin");
  if (from && from !== origin) return c.json({ jsonrpc: "2.0", id: null, error: { code: -32600, message: "Origin not allowed" } }, 403);
  // After the handshake a client names the version agreed; one this server does not speak is refused.
  const version = c.req.header("mcp-protocol-version");
  if (version !== undefined && !VERSIONS.includes(version)) return c.json({ jsonrpc: "2.0", id: null, error: { code: -32600, message: `Unsupported protocol version ${version}` } }, 400);
  // A tool call is a few hundred bytes: a larger body is refused, by its declared length or as it is read.
  const tooLarge = () => c.json({ jsonrpc: "2.0", id: null, error: { code: -32600, message: "Request too large" } }, 413);
  if (Number(c.req.header("content-length") ?? 0) > MAX_BODY) return tooLarge();
  let msg: unknown;
  try {
    const text = await readBody(c.req.raw, MAX_BODY);
    if (text === null) return tooLarge();
    msg = JSON.parse(text);
  } catch {
    return c.json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }, 400);
  }
  const out = await rpc(msg, async (name, args) => {
    // A call costs what a page view does, so it passes that page's limits (limits.ts).
    const wallet = name === "stress_wallet";
    const g = await gate(c.env, c.req.header("cf-connecting-ip"), wallet ? "wallet" : "lookup");
    if (g === "rate") return failure(`Rate limited: ${wallet ? "3 wallets" : "30 lookups"} a minute per address, and a limit for all callers together. Try again in a minute.`);
    if (g === "budget") return failure("Underkeel has used its CoinGecko call allowance for now. Try again within the hour.");
    return wallet ? stressWalletTool(c.env, origin, args) : stressToken(c.env, origin, args);
  });
  return out.body === null ? c.body(null, 202) : c.json(out.body, out.status as 200);
}

/** The body as text, or null once it passes `max` bytes (the rest is not read). */
async function readBody(req: Request, max: number): Promise<string | null> {
  const reader = req.body?.getReader();
  if (!reader) return "";
  const decoder = new TextDecoder();
  let text = "";
  let bytes = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return text + decoder.decode();
    bytes += value.byteLength;
    if (bytes > max) {
      await reader.cancel();
      return null;
    }
    text += decoder.decode(value, { stream: true });
  }
}

async function stressToken(env: Env, origin: string, args: Record<string, unknown>): Promise<ToolResult> {
  const token = typeof args.token === "string" ? args.token.trim() : "";
  if (!token || token.length > MAX_QUERY) return failure("token is required: a CoinGecko coin ID, a ticker, a name or a Solana mint address.");
  const failed = args.failed_venue === undefined ? "none" : args.failed_venue;
  if (typeof failed !== "string" || failed.length > 200) return failure("failed_venue must be a venue ID or name, none, largest, all_exchanges or all_pools.");
  const sell = args.sell_usd;
  // Whole dollars from $1, as the page's sale is, so the result and its link agree.
  if (sell !== undefined && (typeof sell !== "number" || !(Math.round(sell) >= 1) || sell > MAX_SALE_USD))
    return failure("sell_usd must be a number of dollars, $1 or more.");

  const id = await resolve(env, token);
  if (!id.ok) return failure(id.message);
  const page = await pageReport(env, id.id);
  if (!page.ok) {
    return failure(page.status === 404 ? `CoinGecko has no venues for ${id.id}.` : `CoinGecko error ${page.status || "network"} reading ${id.id}; try again.`);
  }
  const s = stress(page.report, failed, sell === undefined ? undefined : Math.round(sell as number), origin);
  if (!s.ok) return failure(s.message);
  return { content: [{ type: "text", text: s.summary }, { type: "text", text: JSON.stringify(s.result) }], structuredContent: s.result };
}

async function stressWalletTool(env: Env, origin: string, args: Record<string, unknown>): Promise<ToolResult> {
  const address = typeof args.address === "string" ? args.address.trim() : "";
  if (!SOLANA_ADDRESS.test(address)) return failure("address must be a Solana wallet address (base58).");
  const report = await walletPageReport(env, address);
  if (!report.ok) {
    return failure(
      report.status === 400 || report.status === 404
        ? `CoinGecko has no balances for ${address}; check it is a Solana wallet address.`
        : `CoinGecko error ${report.status || "network"} reading the wallet; try again.`,
    );
  }
  const s = stressWallet(report, origin);
  return { content: [{ type: "text", text: s.summary }, { type: "text", text: JSON.stringify(s.result) }], structuredContent: s.result };
}

/** A token as the search box takes it: a mint opens directly; anything else goes through search (R1), then a coin ID. */
async function resolve(env: Env, token: string): Promise<{ ok: true; id: string } | { ok: false; message: string }> {
  if (SOLANA_ADDRESS.test(token)) return { ok: true, id: token };
  const r = await search(env, token);
  if (!r.ok) return { ok: false, message: `CoinGecko search failed (${r.status || "network"}); try again.` };
  if (r.best) return { ok: true, id: r.best };
  const exact = r.hits.find((h) => h.id === token);
  if (exact) return { ok: true, id: exact.id };
  if (/^[a-z0-9_-]+$/.test(token) && (await mintOf(env, token).catch(() => null))) return { ok: true, id: token };
  if (r.hits.length > 0) {
    const list = r.hits.slice(0, 8).map((h) => `${h.name} (${h.symbol.toUpperCase()}), id ${h.id}`);
    return { ok: false, message: `"${token}" matches more than one Solana token: ${list.join("; ")}. Call again with one of the IDs.` };
  }
  return { ok: false, message: `No Solana token found for "${token}". Give a CoinGecko coin ID, a ticker, a name or a mint address.` };
}

