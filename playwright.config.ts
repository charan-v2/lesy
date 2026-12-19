import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "tests",
  use: {
    baseURL: "http://127.0.0.1:5173",
    deviceScaleFactor: 2,
    viewport: { width: 390, height: 700 },
    isMobile: true,
    hasTouch: true,
    launchOptions: { executablePath: process.env.CHROMIUM_PATH },
  },
  webServer: {
    gracefulShutdown: { signal: "SIGTERM", timeout: 3000 },
    command: "npm run reader",
    env: { LESY_MODE: "demo" },
    url: "http://127.0.0.1:5173",
  },
});
