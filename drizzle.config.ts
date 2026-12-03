// Generates SQL migrations into drizzle/; wrangler applies them to D1 (npm run db:migrate:*).
import { defineConfig } from "drizzle-kit";

export default defineConfig({
  dialect: "sqlite",
  schema: "./src/db/schema.ts",
  out: "./drizzle",
});
