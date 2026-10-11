import { defineConfig, devices } from "@playwright/test";
import base from "../playwright.config";

export default defineConfig({
  ...base,
  testDir: ".",
  testMatch: "soak-assurance.spec.ts",
  timeout: 720_000,
  outputDir: "../test-results/soak-assurance",
  reporter: [
    ["list"],
    ["json", { outputFile: "../test-results/soak-assurance.json" }],
  ],
  projects: [
    { name: "iphone-real-time-soak", use: { ...devices["iPhone 13"] } },
  ],
});
