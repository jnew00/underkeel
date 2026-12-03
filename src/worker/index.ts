import { Hono } from "hono";
import { COIN_ID } from "../lib/api.ts";
import { tokenReport } from "./token.ts";

const app = new Hono<{ Bindings: Env }>();

app.get("/api/token/:id", async (c) => {
  const id = c.req.param("id");
  if (!COIN_ID.test(id)) return c.json({ ok: false, status: 400 }, 400);
  const report = await tokenReport(c.env.CG_API_KEY, id);
  if (!report.ok) return c.json(report, report.status === 404 ? 404 : 502);
  c.header("cache-control", "public, max-age=60");
  return c.json(report);
});

export default app;
