import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

// The browser always talks to `/api` on its own origin (docs/arquitectura.md D-1):
// in dev Vite proxies it to the API, in compose nginx does.
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      "/api": {
        target: process.env.API_PROXY_TARGET ?? "http://localhost:3000",
      },
    },
  },
  test: {
    environment: "jsdom",
    globals: true,
    // Tests change the time zone with `vi.stubEnv("TZ", …)`: it reaches `Date` in
    // a child process, not in a worker thread. Do not switch to `threads`.
    pool: "forks",
    setupFiles: ["./src/test/setup.ts"],
    include: ["src/**/*.test.{ts,tsx}"],
  },
});
