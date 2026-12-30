import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "e2e",
  timeout: 60000,
  workers: 1, // tests share one backend and reset it
  use: { headless: true, viewport: { width: 1500, height: 1000 } },
});
