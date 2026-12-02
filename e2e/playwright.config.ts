import { defineConfig, devices } from "@playwright/test";

const DEFAULT_BASE_URL = "http://localhost:3000";
const TEST_TIMEOUT_MS = 180_000;
const EXPECT_TIMEOUT_MS = 15_000;
const IS_CI = Boolean(process.env.CI);
const SCREENSHOT_VIEWPORT = { width: 1280, height: 800 };
const SCREENSHOT_SCALE = 2;

export default defineConfig({
  fullyParallel: false,
  workers: 1,
  forbidOnly: IS_CI,
  retries: IS_CI ? 1 : 0,
  timeout: TEST_TIMEOUT_MS,
  expect: { timeout: EXPECT_TIMEOUT_MS },
  outputDir: "test-results",
  reporter: [["list"], ["html", { open: "never", outputFolder: "playwright-report" }]],
  use: {
    baseURL: process.env.E2E_BASE_URL ?? DEFAULT_BASE_URL,
    locale: "pl-PL",
    timezoneId: "Europe/Warsaw",
    acceptDownloads: true,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    video: "retain-on-failure",
  },
  projects: [
    { name: "chromium", testDir: "./tests", use: { ...devices["Desktop Chrome"] } },
    {
      name: "screenshots",
      testDir: "./screenshots",
      use: {
        ...devices["Desktop Chrome"],
        viewport: SCREENSHOT_VIEWPORT,
        deviceScaleFactor: SCREENSHOT_SCALE,
      },
    },
  ],
});
