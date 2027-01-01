import "dotenv/config";

import path from "node:path";
import { defineConfig, devices } from "@playwright/test";

const isCI = Boolean(process.env.CI);
const port = process.env.E2E_PORT ?? "3000";
// Next.js 16 normalizes loopback request URLs to `localhost`; use the same
// origin for browser pages, Auth.js callbacks, invitation links, and cookies.
const baseURL = `http://localhost:${port}`;
const healthURL = `http://127.0.0.1:${port}/health`;
const captureDirectory = path.resolve(
  process.env.EMAIL_CAPTURE_DIR ?? path.join(".tmp", "mail"),
);
process.env.EMAIL_CAPTURE_DIR = captureDirectory;

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: true,
  forbidOnly: isCI,
  retries: isCI ? 1 : 0,
  workers: isCI ? 1 : undefined,
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  webServer: {
    command: `pnpm start --hostname 127.0.0.1 --port ${port}`,
    url: healthURL,
    env: {
      NODE_ENV: "production",
      APP_URL: baseURL,
      AUTH_URL: baseURL,
      AUTH_TRUST_HOST: "true",
      EMAIL_PROVIDER: process.env.EMAIL_PROVIDER || "file",
      EMAIL_CAPTURE_DIR: captureDirectory,
      ALLOW_LOCAL_EMAIL_CAPTURE: "true",
      EMAIL_WORKER_TOKEN:
        process.env.EMAIL_WORKER_TOKEN ?? "e2e-worker-token-0123456789",
    },
    reuseExistingServer: !isCI,
    timeout: 120_000,
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
});
