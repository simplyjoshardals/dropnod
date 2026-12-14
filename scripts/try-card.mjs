// Makes a sample pass, then opens it three times, once with each private link, and prints which
// fields each person received. Usage: yarn try:card [site-url]   (default http://127.0.0.1:8787)
// Checks the rules that matter most: the rider never gets the PIN, the customer never gets a link.
const base = (process.argv[2] ?? "http://127.0.0.1:8787").replace(/\/$/, "");
const HOUR = 3600;
const body = {
  requestId: crypto.randomUUID(),
  vendorName: "Test Vendor",
  vendorPhone: "0803 000 0001",
  buyerName: "Test Buyer",
  buyerPhone: "0805 000 0002",
  item: "Test item",
  windowStart: (Math.floor(Date.now() / 1000 / HOUR) + 26) * HOUR,
  riderName: "Test Rider",
  riderPhone: "0901 000 0003",
  contactOptIn: false,
};

const created = await fetch(`${base}/api/cards`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
const made = await created.json();
if (created.status !== 201) {
  console.log("Could not create a pass:", created.status, JSON.stringify(made));
  process.exit(1);
}
const token = (path) => path.split("#")[1];
const call = (path, tok, method = "GET") =>
  fetch(`${base}${path}`, { method, headers: tok ? { authorization: `Pass ${tok}` } : {} });

let failed = false;
const check = (ok, message) => {
  console.log(`${ok ? "OK  " : "FAIL"} ${message}`);
  if (!ok) failed = true;
};

const cards = {};
for (const [name, path] of [["customer", made.links.customer], ["rider", made.links.rider], ["vendor", made.links.vendor]]) {
  const res = await call("/api/card", token(path));
  cards[name] = await res.json();
  console.log(`\n${name} (${res.status}) gets: ${Object.keys(cards[name]).sort().join(", ")}`);
}

const everything = (c) => JSON.stringify(c);
const pin = cards.customer.deliveryPin;
console.log("");
check(/^\d{4}$/.test(pin ?? ""), "the customer receives a 4-digit PIN");
check(!everything(cards.rider).includes(pin) && !("deliveryPin" in cards.rider), "the rider does NOT receive the PIN");
check(!everything(cards.vendor).includes(`"${pin}"`) && !("deliveryPin" in cards.vendor), "the vendor does NOT receive the PIN");
check(!("vendorPhone" in cards.rider), "the rider does NOT receive the vendor's phone");
check(!("links" in cards.customer) && !("buyerPhone" in cards.customer), "the customer receives no links and no buyer phone");

const before = cards.vendor.buyerSeenAt;
check(before === null, "before the customer opens it, the vendor sees buyerSeenAt = null");
const seen1 = await call("/api/card/seen", token(made.links.customer), "POST");
const vendor1 = await (await call("/api/card", token(made.links.vendor))).json();
const seen2 = await call("/api/card/seen", token(made.links.customer), "POST");
const vendor2 = await (await call("/api/card", token(made.links.vendor))).json();
check(seen1.status === 200 && vendor1.buyerSeenAt !== null, "marking it seen works and the vendor can see the time");
check(seen2.status === 200 && vendor2.buyerSeenAt === vendor1.buyerSeenAt, "opening again keeps the first time");
const riderSeen = await call("/api/card/seen", token(made.links.rider), "POST");
check(riderSeen.status === 403, "the rider cannot mark it seen (403)");
const forged = await call("/api/card", token(made.links.customer).slice(0, -2) + "xx");
check(forged.status === 404, "a forged link gets 404");
const none = await call("/api/card");
check(none.status === 404, "no link at all gets 404");
console.log("\nThe three links of this new card (add them to your site address, e.g. http://localhost:3000):");
for (const [name, path] of Object.entries(made.links)) console.log(`  ${name.padEnd(9)} ${path}`);
process.exit(failed ? 1 : 0);
