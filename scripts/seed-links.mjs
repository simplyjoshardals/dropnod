// Prints the vendor, customer and rider links for the local seed cards, using your local secret.
// Usage: yarn seed:links [site-url]     (default http://localhost:3000)
// Node 22.18 or newer runs the TypeScript import below directly.
import { readFileSync } from "node:fs";
import { signToken } from "../worker/lib/tokens.ts";

const site = (process.argv[2] ?? "http://localhost:3000").replace(/\/$/, "");
let vars = "";
try {
  vars = readFileSync(new URL("../worker/.dev.vars", import.meta.url), "utf8");
} catch {
  // handled below
}
const secret = /^TOKEN_SECRET=(.+)$/m.exec(vars)?.[1]?.trim();
if (!secret) {
  console.error("Put TOKEN_SECRET=... in worker/.dev.vars first.");
  process.exit(1);
}

// Rider version 1 is the default for new cards; the seed rows keep it.
for (const id of ["seedAwaiting", "seedConfirmed", "seedReschedule", "seedExpired"]) {
  console.log(id);
  console.log(`  vendor    ${site}/v/#${await signToken(secret, id, "v")}`);
  console.log(`  customer  ${site}/c/#${await signToken(secret, id, "c")}`);
  console.log(`  rider     ${site}/r/#${await signToken(secret, id, "r", 1)}`);
}
