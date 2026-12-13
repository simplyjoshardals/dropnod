// Sends a sample "create pass" request twice with the same requestId and checks you get the same
// links back. Usage: yarn try:create [site-url]    (default http://127.0.0.1:8787, the local API)
// Only made-up details are sent. On the real site this creates a real (fake-data) card.
const base = (process.argv[2] ?? "http://127.0.0.1:8787").replace(/\/$/, "");
const HOUR = 3600;
const start = (Math.floor(Date.now() / 1000 / HOUR) + 26) * HOUR; // a round hour, about a day ahead

const body = {
  requestId: crypto.randomUUID(),
  vendorName: "Test Vendor",
  vendorPhone: "0803 000 0001",
  buyerName: "Test Buyer",
  item: "Test item",
  windowStart: start,
  contactOptIn: false,
};

async function send() {
  const res = await fetch(`${base}/api/cards`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  return { status: res.status, json: await res.json() };
}

const first = await send();
const second = await send();
console.log("first :", first.status, first.status === 201 ? "created" : "");
console.log("second:", second.status, second.status === 200 ? "same card returned" : "");
if (first.status !== 201 || second.status !== 200) {
  console.log(JSON.stringify(first.json, null, 2));
  process.exit(1);
}
const same = JSON.stringify(first.json.links) === JSON.stringify(second.json.links);
console.log(same ? "OK: both requests gave the same links" : "FAIL: links differ");
for (const [name, path] of Object.entries(first.json.links)) console.log(`  ${name.padEnd(9)} ${path}`);
if (!same) process.exit(1);
