import { defineConfig } from "@playwright/test";
import assurance from "./assurance.config";

export default defineConfig({
  ...assurance,
  testMatch: [
    "admin-race.spec.ts",
    "home-help.spec.ts",
    "live-measure.spec.ts",
    "measure-practice.spec.ts",
    "production-audit.spec.ts",
    "edge-recheck.spec.ts",
  ],
  timeout: 90_000,
  expect: { timeout: 15_000 },
  outputDir: "../test-results/assurance-regression",
  reporter: [
    ["list"],
    ["json", { outputFile: "../test-results/assurance-regression.json" }],
  ],
});
