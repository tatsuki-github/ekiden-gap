import { defineConfig, devices } from "@playwright/test";
import base from "../playwright.config";

export default defineConfig({
  ...base,
  testDir: ".",
  testMatch: "production-audit.spec.ts",
  outputDir: "../test-results/audit",
  timeout: 45_000,
  reporter: [
    ["list"],
    ["html", { outputFolder: "../playwright-report/audit", open: "never" }],
    ["json", { outputFile: "../test-results/audit-results.json" }],
  ],
  use: {
    ...base.use,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "desktop-chromium", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile-webkit", use: { ...devices["iPhone 13"] } },
  ],
});
