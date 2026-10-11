import { defineConfig, devices } from "@playwright/test";
import base from "../playwright.config";

export default defineConfig({
  ...base,
  testDir: ".",
  testMatch: "assurance.spec.ts",
  timeout: 60_000,
  expect: { timeout: 4_000 },
  outputDir: "../test-results/assurance",
  reporter: [
    ["list"],
    ["json", { outputFile: "../test-results/assurance.json" }],
    ["html", { outputFolder: "../playwright-report/assurance", open: "never" }],
  ],
  use: {
    ...base.use,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "desktop-chromium", use: { ...devices["Desktop Chrome"] } },
    { name: "desktop-firefox", use: { ...devices["Desktop Firefox"] } },
    { name: "desktop-webkit", use: { ...devices["Desktop Safari"] } },
    { name: "mobile-chromium", use: { ...devices["Pixel 7"] } },
    { name: "mobile-webkit", use: { ...devices["iPhone 13"] } },
  ],
});
