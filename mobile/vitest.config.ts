import { defineConfig } from "vitest/config";

// Tests cover src/core, which is plain TypeScript; the React Native screens aren't run here.
export default defineConfig({
  // Resolve @fh/shared to its TypeScript source, as the API's tests do, so they don't run
  // against a stale build. Setting conditions replaces Vite's defaults, so they're listed again.
  ssr: { resolve: { conditions: ["source", "module", "node", "development|production"] } },
  test: { include: ["test/**/*.test.ts"] },
});
