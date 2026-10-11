import { defineConfig } from "@playwright/test";
import assurance from "./assurance.config";

export default defineConfig({
  ...assurance,
  testMatch: "creation-reliability.spec.ts",
  outputDir: "../test-results/creation-reliability",
  reporter: [
    ["list"],
    ["json", { outputFile: "../test-results/creation-reliability.json" }],
  ],
});
