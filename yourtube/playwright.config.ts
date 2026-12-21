import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  timeout: 60_000,
  expect: { timeout: 15_000 },
  workers: 1,
  reporter: "list",
  use: {
    baseURL: "http://localhost:3100",
    // The installed Chrome can play H.264; bundled Chromium cannot. It uses a temporary profile.
    channel: "chrome",
    screenshot: "only-on-failure",
    launchOptions: { args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] },
    permissions: ["camera", "microphone"],
  },
  webServer: [
    {
      command: "node ../server/scripts/e2eServer.js",
      url: "http://localhost:5055/api/health",
      reuseExistingServer: false,
      gracefulShutdown: { signal: "SIGTERM", timeout: 5000 },
    },
    {
      command: "npx next dev -p 3100",
      url: "http://localhost:3100",
      reuseExistingServer: false,
      timeout: 120_000,
      env: { NEXT_PUBLIC_BACKEND_URL: "http://localhost:5055" },
    },
  ],
});
