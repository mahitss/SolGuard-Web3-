import { defineConfig, devices } from "@playwright/test";

const PORT = 3100;
const BASE_URL = `http://127.0.0.1:${PORT}`;

/**
 * Deterministic browser E2E suite for the SolGuard console.
 *
 * The console talks to the gateway through `@solguard/sdk`; every gateway call
 * (`GET /health`, `POST /v1/simulate`, `POST /v1/decode-evaluate`) is
 * intercepted with `page.route(...)` in `e2e/console.spec.ts`. No live
 * gateway, engine, or Solana RPC is required.
 *
 * Run `pnpm build` first, then `pnpm test:e2e` (or `pnpm exec playwright test`).
 */
export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: "list",
  use: {
    baseURL: BASE_URL,
    trace: "on-first-retry",
  },
  projects: [
    {
      name: "desktop",
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 1280, height: 800 },
      },
    },
    {
      name: "mobile",
      use: {
        ...devices["Pixel 5"],
        viewport: { width: 390, height: 844 },
      },
    },
  ],
  webServer: {
    command: `pnpm exec next start -p ${PORT}`,
    url: BASE_URL,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
