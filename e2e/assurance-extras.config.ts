import { defineConfig } from "@playwright/test";
import assurance from "./assurance.config";

export default defineConfig({
  ...assurance,
  testMatch: "assurance-extras.spec.ts",
  expect: { timeout: 6_000 },
  outputDir: "../test-results/assurance-extras",
  reporter: [
    ["list"],
    ["json", { outputFile: "../test-results/assurance-extras.json" }],
  ],
});
