import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

/**
 * Test config for the webview UI component tests. Renders React components in a
 * jsdom DOM with Testing Library. Kept separate from vite.config.ts so the
 * production build output stays untouched.
 */
export default defineConfig({
  plugins: [react()],
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: ["./src/test/setup.ts"],
    include: ["src/**/*.test.tsx", "src/**/*.test.ts"],
  },
});
