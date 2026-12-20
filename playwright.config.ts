import { defineConfig } from "@playwright/test";
const preview = process.env.LESY_TEST_PREVIEW === "1";
export default defineConfig({
  testDir: "tests",
  testMatch: preview
    ? /(?:\.preview|(contents|remove|opening)\.spec)\.ts$/
    : /\.spec\.ts$/,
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
    env: {
      LESY_MODE: "demo",
      VERCEL_ENV: preview ? "preview" : "",
      VERCEL: preview ? "1" : "",
      VERCEL_GIT_COMMIT_REF: preview ? "feat/mobile-reader" : "",
    },
    url: "http://127.0.0.1:5173",
  },
});
