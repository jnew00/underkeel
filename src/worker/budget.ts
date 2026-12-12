// The call budget: the per-minute limits (limits.ts) stop a burst, not a slow drain, so the routes
// that spend CoinGecko calls also stop when the Worker as a whole has sent too many. The key's
// monthly quota and per-minute limit are shared with another project.
import { gt, lt, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { callBudget } from "../db/schema.ts";
import { takeCallCount } from "../lib/coingecko/client.ts";

const HOUR_MS = 3_600_000;
/** Calls in the current clock hour, crons included (about 135 an hour; 750 in the leaderboard's hour). */
export const HOURLY_CALLS = 1500;
/** Calls in the last 24 clock hours, crons included (about 3,500 a day). */
export const DAILY_CALLS = 12_000;
/** Calls in the last 30 days, crons included (about 104,000): the project's allowance on the shared key. */
export const MONTHLY_CALLS = 150_000;
const MONTH_HOURS = 30 * 24;
// D1 is read once per isolate every 30 s: a D1 read on every view would cost more than it saves.
// Between reads the isolate adds its own calls to what it read, so it stops itself at once; calls
// from other isolates are seen at the next read, so the limits can be passed by what all of them
// send in 30 s (bounded by the per-minute limits).
const TTL_MS = 30_000;
let known: { at: number; hour: number; inHour: number; inDay: number; inMonth: number } | null = null;

const hourOf = (ms: number) => Math.floor(ms / HOUR_MS);
const open = (k: NonNullable<typeof known>) => k.inHour < HOURLY_CALLS && k.inDay < DAILY_CALLS && k.inMonth < MONTHLY_CALLS;

/** False once the hour's, the day's or the month's calls are spent. A failed read leaves the routes open. */
export async function budgetOpen(env: Env): Promise<boolean> {
  const hour = hourOf(Date.now());
  if (known && known.hour === hour && Date.now() - known.at < TTL_MS) return open(known);
  try {
    const sum = (from: number) => sql<number>`coalesce(sum(case when ${callBudget.hour} > ${from} then ${callBudget.calls} end), 0)`;
    const row = await drizzle(env.DB)
      .select({ inHour: sum(hour - 1), inDay: sum(hour - 24), inMonth: sum(hour - MONTH_HOURS) })
      .from(callBudget)
      .where(gt(callBudget.hour, hour - MONTH_HOURS))
      .get();
    known = { at: Date.now(), hour, inHour: row?.inHour ?? 0, inDay: row?.inDay ?? 0, inMonth: row?.inMonth ?? 0 };
  } catch {
    // The table is missing or D1 is down: the per-minute limits still apply.
    return true;
  }
  return open(known);
}

/** Adds the calls sent since the last record to this hour's count. Run after each request and job; a job also drops hours past the month. */
export async function recordCalls(env: Env, prune = false) {
  const calls = takeCallCount();
  const db = drizzle(env.DB);
  const hour = hourOf(Date.now());
  if (known && calls > 0) known = { ...known, inHour: known.inHour + calls, inDay: known.inDay + calls, inMonth: known.inMonth + calls };
  try {
    if (calls > 0) {
      await db
        .insert(callBudget)
        .values({ hour, calls })
        .onConflictDoUpdate({ target: callBudget.hour, set: { calls: sql`${callBudget.calls} + ${calls}` } });
    }
    if (prune) await db.delete(callBudget).where(lt(callBudget.hour, hour - MONTH_HOURS - 24));
  } catch (e) {
    console.log(`call budget not recorded (${calls} calls): ${e instanceof Error ? e.message : e}`);
  }
}
