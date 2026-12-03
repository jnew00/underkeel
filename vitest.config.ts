// Separate from vite.config.ts so tests run in plain Node, without the Workers runtime.
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: { include: ["src/**/*.test.ts"] },
});
