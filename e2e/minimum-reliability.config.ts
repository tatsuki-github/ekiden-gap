import { defineConfig } from "@playwright/test";
import assurance from "./assurance.config";

export default defineConfig({
  ...assurance,
  testMatch: "minimum-reliability.spec.ts",
  outputDir: "../test-results/minimum-reliability",
  reporter: [
    ["list"],
    ["json", { outputFile: "../test-results/minimum-reliability.json" }],
  ],
});
