// The whole journey once, in a real browser: the seller makes a pass, the customer says yes, the rider enters
// the PIN, the seller sees it delivered. Every screen is checked for accessibility faults on the way.
// It makes one pass with made-up details and deletes it at the end.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

/** The seller's token, kept so the test pass can be deleted even if a step fails. */
let sellerToken: string | null = null;

test.afterEach(async ({ request }) => {
  if (!sellerToken) return;
  const headers = { authorization: `Pass ${sellerToken}` };
  const current = await request.get("/api/card", { headers });
  if (!current.ok()) return;
  const { version } = (await current.json()) as { version: number };
  await request.delete("/api/card", { headers, data: { version } });
});

async function noFaults(page: Page, screen: string) {
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .exclude("nextjs-portal") // the dev server's own badge, not part of the site
    .analyze();
  const found = violations.map((v) => `${v.id}: ${v.help} (${v.nodes.map((n) => n.target.join(" ")).join(", ")})`);
  expect(found, `accessibility faults on ${screen}`).toEqual([]);
}

test("a delivery, from new pass to delivered", async ({ browser, page: seller, request }) => {
  // Each person has their own phone: a separate browser context, so nothing is shared between them.
  const customer = await (await browser.newContext()).newPage();
  const rider = await (await browser.newContext()).newPage();
  let links = { customer: "", rider: "", seller: "" };

  await test.step("seller makes a pass", async () => {
    await seller.goto("/new/");
    await expect(seller.getByRole("button", { name: "Create pass" })).toBeEnabled();
    await noFaults(seller, "new pass form");
    await seller.getByLabel("Your business name").fill("Test Seller");
    await seller.getByLabel("Your WhatsApp number").fill("08000000001");
    await seller.getByLabel("Customer’s name").fill("Amaka Test");
    await seller.getByLabel("What are you sending?").fill("Test parcel");
    // The customer's number is left out on purpose: the rider must then get no button to call them.
    await seller.locator("label", { hasText: "Tomorrow" }).click();
    await seller.getByRole("group", { name: "Which time?" }).locator("label").first().click();
    await seller.getByText("Add the rider (optional)").click();
    await seller.getByLabel("Rider’s name").fill("Musa Test");
    await seller.getByLabel("Rider’s number").fill("08000000002");
    await seller.getByRole("button", { name: "Create pass" }).click();

    await expect(seller.getByRole("heading", { name: "Your pass for Amaka is ready." })).toBeVisible();
    await seller.getByText("Show or copy the links").click();
    links = {
      customer: await seller.getByRole("textbox", { name: "Customer’s link" }).inputValue(),
      rider: await seller.getByRole("textbox", { name: "Rider’s link" }).inputValue(),
      seller: await seller.getByRole("textbox", { name: "Your private link. Keep it safe." }).inputValue(),
    };
    sellerToken = links.seller.split("#")[1];
    await noFaults(seller, "pass ready");
  });

  await test.step("all three open their links, and nothing changes by itself", async () => {
    await seller.goto(links.seller);
    await expect(seller.getByRole("heading", { level: 1 })).toBeVisible();
    await customer.goto(links.customer);
    await expect(customer.getByRole("heading", { name: "Can you receive your Test parcel?" })).toBeVisible();
    await rider.goto(links.rider);
    await expect(rider.getByRole("heading", { name: "No reply yet" })).toBeVisible();

    const res = await request.get("/api/card", { headers: { authorization: `Pass ${sellerToken}` } });
    expect(((await res.json()) as { status: string }).status).toBe("AWAITING_BUYER");

    await noFaults(seller, "seller, waiting");
    await noFaults(customer, "customer, asked");
    await noFaults(rider, "rider, no reply yet");
  });

  let pin = "";
  await test.step("customer says yes and gets the PIN", async () => {
    await customer.getByRole("button", { name: "Yes, I can receive it" }).click();
    await expect(customer.getByRole("heading", { name: "Delivery confirmed" })).toBeVisible();
    pin = await customer.getByRole("textbox", { name: "Delivery PIN" }).inputValue();
    expect(pin).toMatch(/^\d{4}$/);
    await noFaults(customer, "customer, confirmed");
  });

  await test.step("rider enters the PIN", async () => {
    await rider.reload();
    await expect(rider.getByRole("heading", { name: "Go", exact: true })).toBeVisible();
    await expect(rider.getByRole("link", { name: "Call Test Seller" })).toBeVisible();
    await expect(rider.getByRole("link", { name: "Call Amaka" })).toHaveCount(0);
    await noFaults(rider, "rider, go");
    await rider.getByLabel("Customer’s PIN, 4 digits").fill(pin);
    await rider.getByRole("button", { name: "Confirm delivery" }).click();
    await expect(rider.getByRole("heading", { name: "Delivered" })).toBeVisible();
    await noFaults(rider, "rider, delivered");
  });

  await test.step("seller sees it delivered", async () => {
    await seller.reload();
    await expect(seller.getByRole("heading", { name: "Delivered", exact: true })).toBeVisible();
    await noFaults(seller, "seller, delivered");
  });
});
