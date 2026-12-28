// Runs the security cases in docs/DATA_MODEL.md section 7 against a running site, and says PASS or FAIL for each.
// Usage: yarn check:security <site address>
//   yarn check:security https://dropnod.pages.dev      the live site
//   yarn check:security http://127.0.0.1:8787          the local API (yarn dev:api)
//
// It makes its own test passes with made-up details and deletes them at the end. One is left expired on purpose,
// for the hourly cleanup to remove. To expire it, the script uses wrangler to change that one row in the database
// behind the site (your live database for a live address, so wrangler must be signed in).
// Nothing secret is printed: no links and no PINs.
import { spawnSync } from "node:child_process";

const site = (process.argv[2] ?? "").replace(/\/$/, "");
if (!/^https?:\/\//.test(site)) {
  console.log("Usage: yarn check:security <site address>   e.g. https://dropnod.pages.dev");
  process.exit(1);
}
const local = /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(site);

// Words that must never appear in the Worker's logs (case 15).
const GATE = "LOGCHECK-GATE";
const BUYER_PHONE = "08000000999";
const VENDOR_PHONE = "08000000001";

const made = []; // test passes still to delete
let failures = 0;

const pause = (seconds) => new Promise((done) => setTimeout(done, seconds * 1000));

/** One request. A 429 waits a minute and tries once more, unless the caller is counting 429s itself. */
async function call(method, path, token, body, { keep429 = false } = {}) {
  for (let attempt = 1; ; attempt++) {
    const res = await fetch(site + path, {
      method,
      headers: {
        ...(token ? { authorization: `Pass ${token}` } : {}),
        ...(body ? { "content-type": "application/json" } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    if (res.status === 429 && !keep429 && attempt === 1) {
      console.log("  (rate limit reached; waiting one minute)");
      await pause(61);
      continue;
    }
    const json = await res.json().catch(() => null);
    return { status: res.status, json, code: json?.error?.code ?? null };
  }
}

const read = (token) => call("GET", "/api/card", token);

/** Throws if a step the test depends on did not work, so a broken setup never looks like a pass. */
function need(response, status, what) {
  if (response.status !== status) {
    throw new Error(`${what}: expected ${status}, got ${response.status} ${response.code ?? ""}`);
  }
  return response.json;
}

function check(number, title, problems) {
  const wrong = problems.filter(([ok]) => !ok).map(([, why]) => why);
  if (wrong.length) failures++;
  console.log(`${wrong.length ? "FAIL" : "PASS"}  ${String(number).padStart(2)}. ${title}`);
  for (const why of wrong) console.log(`          ${why}`);
}

async function createPass(extra = {}) {
  const start = (Math.floor(Date.now() / 1000 / 3600) + 26) * 3600; // a round hour, about a day ahead
  const card = need(
    await call("POST", "/api/cards", null, {
      requestId: crypto.randomUUID(),
      vendorName: "Security Check",
      vendorPhone: VENDOR_PHONE,
      buyerName: "Test Buyer",
      item: "Test item",
      windowStart: start,
      riderName: "Test Rider",
      riderPhone: "08000000002",
      contactOptIn: false,
      ...extra,
    }),
    201,
    "make a test pass",
  );
  const token = (link) => link.split("#")[1];
  const pass = { v: token(card.links.vendor), c: token(card.links.customer), r: token(card.links.rider), start };
  made.push(pass);
  return pass;
}

/** The seller's view without the clock: equal before and after means nothing was changed. */
async function snapshot(pass) {
  const card = need(await read(pass.v), 200, "read the test pass");
  const rest = { ...card };
  delete rest.serverNow;
  return JSON.stringify(rest);
}

async function confirm(pass, details = {}) {
  const card = need(await read(pass.c), 200, "read as the customer");
  return need(await call("POST", "/api/card/confirm", pass.c, { version: card.version, ...details }), 200, "confirm");
}

const pinOf = async (pass) => need(await read(pass.c), 200, "read as the customer").deliveryPin;
const wrongPin = (pin) => String((Number(pin) + 1) % 10000).padStart(4, "0");
const deliver = (pass, pin, options) => call("POST", "/api/card/deliver", pass.r, { pin }, options);
const isGone = (response) => response.status === 404 && response.code === "GONE";

function wrangler(sql) {
  return spawnSync(
    process.execPath,
    [
      "node_modules/wrangler/bin/wrangler.js",
      "d1",
      "execute",
      "dropnod",
      local ? "--local" : "--remote",
      "-c",
      "worker/wrangler.jsonc",
      "--command",
      sql,
    ],
    { encoding: "utf8" },
  );
}

async function run() {
  console.log(`Checking ${site}\n`);
  const health = await call("GET", "/api/health", null);
  need(health, 200, "health check (is the address right, and is the database reachable?)");

  const a = await createPass({ buyerPhone: BUYER_PHONE });
  const b = await createPass(); // no customer number

  // 1 and 2: a changed token. The signature covers the card id and the role, so both must be refused.
  {
    const before = await snapshot(b);
    const [, role, signature] = a.v.split(".");
    const forged = `${b.v.split(".")[0]}.${role}.${signature}`;
    const got = await read(forged);
    const wrote = await call("DELETE", "/api/card", forged, { version: 1 });
    check(1, "A's link with B's card id is rejected", [
      [isGone(got), `reading answered ${got.status}`],
      [isGone(wrote), `deleting answered ${wrote.status}`],
      [(await snapshot(b)) === before, "pass B changed"],
    ]);
  }
  {
    const before = await snapshot(a);
    const forged = a.c.replace(".c.", ".v.");
    const got = await read(forged);
    const wrote = await call("POST", "/api/card/cancel", forged, { version: 1 });
    check(2, "a customer link edited into a seller link is rejected", [
      [isGone(got), `reading answered ${got.status}`],
      [isGone(wrote), `cancelling answered ${wrote.status}`],
      [(await snapshot(a)) === before, "the pass changed"],
    ]);
  }

  // 3: the right link, the wrong job.
  {
    const before = await snapshot(a);
    const tries = [
      ["customer cancels", "POST", "/api/card/cancel", a.c, { version: 1 }],
      ["customer deletes", "DELETE", "/api/card", a.c, { version: 1 }],
      ["customer changes rider", "PUT", "/api/card/rider", a.c, { version: 1, riderName: "X", riderPhone: "08000000003" }],
      ["customer changes time", "PUT", "/api/card/window", a.c, { version: 1, windowStart: a.start + 3600 }],
      ["customer approves a time", "POST", "/api/card/reschedule/approve", a.c, { version: 1 }],
      ["customer declines a time", "POST", "/api/card/reschedule/decline", a.c, { version: 1 }],
      ["customer closes without PIN", "POST", "/api/card/delivered-no-pin", a.c, { version: 1, reason: "test" }],
      ["customer delivers", "POST", "/api/card/deliver", a.c, { pin: "0000" }],
      ["rider confirms", "POST", "/api/card/confirm", a.r, { version: 1 }],
      ["rider asks a new time", "POST", "/api/card/reschedule", a.r, { version: 1, note: "test" }],
      ["rider cancels", "POST", "/api/card/cancel", a.r, { version: 1 }],
    ];
    const problems = [];
    for (const [who, method, path, token, body] of tries) {
      const got = await call(method, path, token, body);
      problems.push([got.status === 403 && got.code === "FORBIDDEN", `${who}: answered ${got.status}`]);
    }
    problems.push([(await snapshot(a)) === before, "the pass changed"]);
    check(3, "customer and rider links cannot do someone else's job", problems);
  }

  // 13 (before anything confirms A): looking never changes the status. "seen" is what the customer page does by itself.
  {
    const before = need(await read(a.v), 200, "read the test pass");
    need(await read(a.c), 200, "read as the customer");
    need(await read(a.r), 200, "read as the rider");
    need(await call("POST", "/api/card/seen", a.c), 200, "mark as seen");
    const after = need(await read(a.v), 200, "read the test pass");
    check(13, "opening all three links changes nothing", [
      [after.status === before.status, `status went from ${before.status} to ${after.status}`],
      [after.version === before.version, "the version moved"],
    ]);
  }

  // 10: extra fields cannot set the status.
  {
    const confirmed = await confirm(a, { gateCode: GATE, status: "DELIVERED" });
    const asked = await call("POST", "/api/card/reschedule", a.c, {
      version: confirmed.version,
      note: "Security check",
      status: "DELIVERED",
    });
    const made2 = await createPass({ status: "DELIVERED" });
    const fresh = need(await read(made2.v), 200, "read the new pass");
    const after = need(await read(a.v), 200, "read the test pass");
    check(10, 'sending "status": "DELIVERED" does nothing', [
      [confirmed.status === "CONFIRMED", `confirm gave ${confirmed.status}`],
      [asked.status === 200 && after.status === "RESCHEDULE_REQUESTED", `new time gave ${after.status}`],
      [fresh.status === "AWAITING_BUYER", `a new pass started as ${fresh.status}`],
    ]);
  }

  // 4 and 5: what each person is sent.
  {
    const rider = need(await read(a.r), 200, "read as the rider");
    check(4, "the rider gets the seller's number, never the PIN", [
      [!("deliveryPin" in rider), "the rider was sent the PIN"],
      [!("links" in rider), "the rider was sent links"],
      [rider.vendorPhone === `234${VENDOR_PHONE.slice(1)}`, "the seller's number is missing"],
    ]);
    const customer = need(await read(a.c), 200, "read as the customer");
    const text = JSON.stringify(customer);
    check(5, "the customer gets no links and not their own number", [
      [!("links" in customer), "the customer was sent links"],
      [!("buyerPhone" in customer) && !text.includes(BUYER_PHONE.slice(1)), "the customer's number was sent"],
      [!text.includes(a.v) && !text.includes(a.r), "another person's link was sent"],
    ]);
  }

  // 6: no customer number.
  {
    const rider = need(await read(b.r), 200, "read as the rider");
    check(6, "a pass without the customer's number saves, and the rider is sent none", [
      [rider.buyerPhone === null, "the rider was sent a number"],
    ]);
  }

  // 11: an old screen cannot overwrite a newer pass.
  {
    const old = need(await read(b.v), 200, "read the test pass").version;
    need(
      await call("PUT", "/api/card/rider", b.v, { version: old, riderName: "New Rider", riderPhone: "08000000004" }),
      200,
      "change the rider",
    );
    const before = await snapshot(b);
    const cancel = await call("POST", "/api/card/cancel", b.v, { version: old });
    const yes = await call("POST", "/api/card/confirm", b.c, { version: old });
    check(11, "saving from an old screen is refused and overwrites nothing", [
      [cancel.status === 409 && cancel.code === "CONFLICT", `seller cancel answered ${cancel.status}`],
      [yes.status === 409 && yes.code === "CONFLICT", `customer yes answered ${yes.status}`],
      [(await snapshot(b)) === before, "the pass changed"],
    ]);
  }

  // 7: after the change above, B's first rider link is the old one.
  {
    await confirm(b);
    const pin = await pinOf(b);
    const see = await read(b.r);
    const close = await deliver(b, pin);
    const after = need(await read(b.v), 200, "read the test pass");
    const fresh = await read(after.links.rider.split("#")[1]);
    check(7, "after a rider change the old rider link cannot read or deliver", [
      [isGone(see), `reading answered ${see.status}`],
      [isGone(close), `delivering answered ${close.status}`],
      [after.status === "CONFIRMED", `status is ${after.status}`],
      [fresh.status === 200, "the new rider link does not work"],
    ]);
  }

  // 8: five wrong PINs lock the pass, and the right one no longer helps.
  {
    const pass = await createPass();
    await confirm(pass);
    const pin = await pinOf(pass);
    const problems = [];
    for (let i = 1; i <= 5; i++) {
      const got = await deliver(pass, wrongPin(pin));
      problems.push([got.code === "WRONG_PIN", `wrong try ${i} answered ${got.status} ${got.code ?? ""}`]);
    }
    const right = await deliver(pass, pin);
    const after = need(await read(pass.v), 200, "read the test pass");
    problems.push([right.status === 423 && right.code === "PIN_LOCKED", `the right PIN answered ${right.status}`]);
    problems.push([after.status === "CONFIRMED" && after.pinLocked, `status ${after.status}, locked ${after.pinLocked}`]);
    check(8, "five wrong PINs lock the pass, even against the right PIN", problems);
  }

  // 9: many guesses at the same moment still only get five checks.
  {
    const pass = await createPass();
    await confirm(pass);
    const pin = await pinOf(pass);
    const answers = await Promise.all(Array.from({ length: 20 }, () => deliver(pass, wrongPin(pin), { keep429: true })));
    const checked = answers.filter((x) => x.code === "WRONG_PIN").length;
    const odd = answers.filter((x) => !["WRONG_PIN", "PIN_LOCKED", "RATE_LIMITED"].includes(x.code));
    const after = need(await read(pass.v), 200, "read the test pass");
    check(9, `20 wrong PINs at once: ${checked} checked (at most 5 allowed)`, [
      [checked <= 5, `${checked} guesses were checked`],
      [odd.length === 0, `unexpected answers: ${odd.map((x) => x.status).join(", ")}`],
      [after.pinLocked && after.status === "CONFIRMED", `status ${after.status}, locked ${after.pinLocked}`],
    ]);
  }

  // 12: deleted, then expired.
  {
    const gone = await createPass();
    const version = need(await read(gone.v), 200, "read the test pass").version;
    need(await call("DELETE", "/api/card", gone.v, { version }), 200, "delete the test pass");
    made.splice(made.indexOf(gone), 1);

    const old = await createPass();
    made.splice(made.indexOf(old), 1); // left for the hourly cleanup
    const id = old.v.split(".")[0];
    if (!/^[A-Za-z0-9_-]+$/.test(id)) throw new Error("unexpected card id");
    const aged = wrangler(`UPDATE cards SET expires_at = unixepoch() - 60 WHERE id = '${id}'`);

    const problems = [];
    for (const role of ["v", "c", "r"]) {
      const deleted = await read(gone[role]);
      problems.push([isGone(deleted), `deleted pass, ${role} link: answered ${deleted.status}`]);
    }
    if (aged.status === 0) {
      for (const role of ["v", "c", "r"]) {
        const expired = await read(old[role]);
        problems.push([isGone(expired), `expired pass, ${role} link: answered ${expired.status}`]);
      }
    } else {
      problems.push([false, `could not expire a test pass with wrangler:\n${(aged.stderr || aged.stdout).trim()}`]);
    }
    check(12, "links for a deleted or expired pass no longer work", problems);

    if (aged.status === 0) {
      console.log("\nCase 14 (hourly cleanup): after the next full hour, this must show 0:");
      console.log(
        `  yarn wrangler d1 execute dropnod ${local ? "--local" : "--remote"} -c worker/wrangler.jsonc --command "SELECT COUNT(*) AS n FROM cards WHERE id='${id}'"`,
      );
    }
  }
}

async function cleanUp() {
  for (const pass of made) {
    const current = await read(pass.v);
    if (current.status !== 200) continue;
    const got = await call("DELETE", "/api/card", pass.v, { version: current.json.version });
    if (got.status !== 200) console.log(`Could not delete a test pass (${got.status}). It will expire by itself.`);
  }
}

try {
  await run();
} catch (error) {
  failures++;
  console.log(`\nSTOPPED: ${error.message}`);
} finally {
  await cleanUp().catch(() => console.log("Could not delete the test passes. They will expire by themselves."));
}

console.log(`\nCase 15 (logs): in the "wrangler tail" window, none of these may appear:`);
console.log(`  ${GATE}   ${BUYER_PHONE.slice(1)}   ${VENDOR_PHONE.slice(1)}   .v.   .c.   .r1.`);
console.log(failures ? `\n${failures} check(s) FAILED.` : "\nAll automatic checks passed (cases 1 to 13).");
process.exitCode = failures ? 1 : 0;
