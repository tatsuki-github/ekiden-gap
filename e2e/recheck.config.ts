import { defineConfig } from "@playwright/test";
import audit from "./audit.config";

export default defineConfig({
  ...audit,
  testMatch: "edge-recheck.spec.ts",
  outputDir: "../test-results/edge-recheck",
  reporter: [
    ["list"],
    [
      "html",
      { outputFolder: "../playwright-report/edge-recheck", open: "never" },
    ],
    ["json", { outputFile: "../test-results/edge-recheck.json" }],
  ],
});
