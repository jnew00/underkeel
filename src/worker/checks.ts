import { and, desc, gt, inArray } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { poolChecks } from "../db/schema.ts";
import type { PoolCheckView } from "../lib/api.ts";

/** Jupiter checks from the last 48 hours by coin, newest first. A pool selling one coin is a different check from the same pool selling the other. */
export async function recentChecks(env: Env, coinIds: string[]): Promise<Map<string, PoolCheckView[]>> {
  const out = new Map<string, PoolCheckView[]>();
  if (coinIds.length === 0) return out;
  const rows = await drizzle(env.DB)
    .select()
    .from(poolChecks)
    .where(and(inArray(poolChecks.coinId, coinIds), gt(poolChecks.checkedAt, new Date(Date.now() - 48 * 3_600_000))))
    .orderBy(desc(poolChecks.checkedAt));
  for (const r of rows) {
    const { poolAddress: pool, checkedAt, reportedUsd, jupiterUsd, status } = r;
    const list = out.get(r.coinId) ?? [];
    list.push({ pool, checkedAt: checkedAt.toISOString(), reportedUsd, jupiterUsd, status });
    out.set(r.coinId, list);
  }
  return out;
}
