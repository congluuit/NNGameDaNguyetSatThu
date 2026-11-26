import { defineConfig } from "vitest/config";

// Chạy: npx vitest run --config tools/balance/vitest.config.ts
export default defineConfig({
  test: {
    include: ["tools/balance/**/*.sim.ts"],
    environment: "node",
    testTimeout: 3_600_000,
  },
});
