import { defineConfig } from "@playwright/test";

// `yarn e2e` runs against your own computer and starts both servers if they are not running.
// `yarn e2e <site address>` runs against that site instead (scripts/e2e.mjs passes it on as E2E_SITE).
// It uses the Chrome already installed on your computer, so there is no browser to download.
const site = process.env.E2E_SITE;

export default defineConfig({
  testDir: "./e2e",
  timeout: 120_000,
  expect: { timeout: 20_000 }, // the dev server builds each page the first time it is opened
  reporter: "list",
  use: {
    baseURL: site ?? "http://localhost:3000",
    channel: "chrome",
    viewport: { width: 360, height: 740 }, // a small phone, what most people will use
    hasTouch: true,
    contextOptions: { reducedMotion: "reduce" },
  },
  webServer: site
    ? undefined
    : [
        { command: "yarn dev:api", url: "http://127.0.0.1:8787/api/health", reuseExistingServer: true },
        { command: "yarn dev", url: "http://localhost:3000", reuseExistingServer: true, timeout: 120_000 },
      ],
});
