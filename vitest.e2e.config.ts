import { defineConfig } from "vitest/config"

// Plays the built app in headless Chromium. Run with `pnpm test:e2e`.
export default defineConfig({
  test: {
    include: ["test/e2e/**/*.test.ts"],
    testTimeout: 90_000,
    hookTimeout: 60_000,
    fileParallelism: false
  }
})
