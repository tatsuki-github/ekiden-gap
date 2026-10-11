import { defineConfig } from "@playwright/test";
import assurance from "./assurance.config";

export default defineConfig({
  ...assurance,
  testMatch: "undo-response-loss.spec.ts",
  outputDir: "../test-results/undo-response-loss",
  reporter: [
    ["list"],
    ["json", { outputFile: "../test-results/undo-response-loss.json" }],
  ],
});
