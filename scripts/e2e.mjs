// Runs the end-to-end test. Usage: yarn e2e [site address] [any Playwright option, such as --headed]
//   yarn e2e                               your own computer
//   yarn e2e https://dropnod.pages.dev     the live site
import { spawnSync } from "node:child_process";

const args = process.argv.slice(2);
const at = args.findIndex((a) => /^https?:\/\//.test(a));
const site = at === -1 ? undefined : args.splice(at, 1)[0].replace(/\/$/, "");

const run = spawnSync(process.execPath, ["node_modules/@playwright/test/cli.js", "test", ...args], {
  stdio: "inherit",
  env: { ...process.env, ...(site ? { E2E_SITE: site } : {}) },
});
process.exit(run.status ?? 1);
