// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { VendorPass, vendorVerdict } from "@/components/VendorPass";
import type { VendorCard } from "@/shared/card";

afterEach(cleanup);

const START = Date.UTC(2026, 11, 15, 13, 0, 0) / 1000; // 2PM in Lagos
const links = { customer: "https://x.test/c/#cust", rider: "https://x.test/r/#ride", vendor: "https://x.test/v/#mine" };
const card = (over: Partial<VendorCard> = {}): VendorCard =>
  ({
    role: "v", passNo: "ky3f", status: "CONFIRMED", version: 2, item: "sneakers", vendorName: "Ada's Closet",
    vendorPhone: "2348031234567", buyerName: "Tunde Bello", buyerPhone: "2348051234567", buyerSeenAt: null,
    windowStart: START, windowEnd: START + 7200, serverNow: START - 3600, rider: { name: "Musa Bello", phone: "2349011112222" },
    landmark: null, gateCode: null, instruction: null, lat: null, lng: null, reschedule: null, pinLocked: false,
    delivered: null, contactOptIn: false, links: { vendor: "/v/#mine", customer: "/c/#cust", rider: "/r/#ride" }, ...over,
  }) as VendorCard;
const show = (over: Partial<VendorCard> = {}) =>
  render(<VendorPass card={card(over)} links={links} saveRider={async () => ({ kind: "reload" })} onCard={() => {}} onReload={() => {}} />);
const word = (over: Partial<VendorCard>) => {
  const v = vendorVerdict(card(over));
  return `${v.word}/${v.tone}`;
};

describe("vendorVerdict", () => {
  it("names every status", () => {
    expect(word({ status: "AWAITING_BUYER" })).toBe("No reply/wait");
    expect(word({ status: "CONFIRMED" })).toBe("Expected/go");
    expect(word({ status: "RESCHEDULE_REQUESTED" })).toBe("Wants a new time/wait");
    expect(word({ status: "DELIVERED", delivered: { at: START, via: "PIN", reason: null } })).toBe("Delivered/go");
    expect(word({ status: "CANCELLED" })).toBe("Cancelled/stop");
  });

  it("says when the time is over, for a pass nobody answered and for a confirmed one", () => {
    expect(word({ status: "AWAITING_BUYER", serverNow: START + 7200 })).toBe("Time passed/wait");
    expect(word({ serverNow: START + 7200 })).toBe("Time passed/wait");
  });

  it("flags a locked PIN above everything else, naming the rider", () => {
    expect(word({ pinLocked: true })).toBe("PIN locked/stop");
    expect(word({ pinLocked: true, serverNow: START + 7200 })).toBe("PIN locked/stop");
    expect(vendorVerdict(card({ pinLocked: true })).line).toBe("Musa used all 5 tries. Only you can close this pass now.");
    expect(vendorVerdict(card({ pinLocked: true, rider: null })).line).toContain("The rider used all 5 tries");
  });

  it("labels a delivery closed without the PIN, with its reason", () => {
    const v = vendorVerdict(
      card({ status: "DELIVERED", delivered: { at: START, via: "NO_PIN", reason: "Left with security" } }),
    );
    expect(v.word).toBe("Delivered without PIN");
    expect(v.line).toContain("Reason: Left with security.");
  });
});

describe("VendorPass", () => {
  it("shows whether the customer opened their link", () => {
    show();
    expect(screen.getByText("Not opened yet.")).toBeTruthy();
    cleanup();
    show({ buyerSeenAt: START - 7200 });
    expect(screen.getByText("Opened today, 12:00PM.")).toBeTruthy();
  });

  it("does not talk about the link once the delivery is over", () => {
    show({ status: "CANCELLED" });
    expect(screen.queryByText("Not opened yet.")).toBeNull();
    cleanup();
    show({ status: "DELIVERED", delivered: { at: START, via: "PIN", reason: null }, buyerSeenAt: START - 7200 });
    expect(screen.queryByText(/Opened/)).toBeNull();
  });

  it("starts the day with a capital in the header's small line", () => {
    show();
    expect(screen.getByText("sneakers for Tunde Bello · Today, 2PM to 4PM")).toBeTruthy();
  });

  it("says the time once in the header: in the reason when it is over, otherwise under it", () => {
    for (const over of [{}, { status: "AWAITING_BUYER" }, { serverNow: START + 7200 }, { pinLocked: true }] as Partial<VendorCard>[]) {
      show(over);
      expect(screen.getAllByText(/2PM to 4PM/), JSON.stringify(over)).toHaveLength(1);
      cleanup();
    }
  });

  it("has a Call button for the customer and the rider, and copes with no customer number", () => {
    show();
    expect(screen.getByRole("link", { name: "Call Tunde" }).getAttribute("href")).toBe("tel:+2348051234567");
    expect(screen.getByRole("link", { name: "Call Musa" }).getAttribute("href")).toBe("tel:+2349011112222");
    cleanup();
    show({ buyerPhone: null, rider: null });
    expect(screen.queryByRole("link", { name: /^Call/ })).toBeNull();
    expect(screen.getByText("No rider added yet.")).toBeTruthy();
    expect(screen.getByText("Not opened yet.")).toBeTruthy();
  });

  it("shows the directions the customer gave, a map link only with a pin, or says there are none", () => {
    show({ landmark: "Blue gate", gateCode: "B-2291", instruction: "Ring twice.", lat: 6.5, lng: 3.3 });
    expect(screen.getByText("Blue gate")).toBeTruthy();
    expect(screen.getByText("B-2291")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Open map" }).getAttribute("href")).toContain("destination=6.5,3.3");
    cleanup();
    show({ landmark: "Blue gate" });
    expect(screen.queryByRole("link", { name: "Open map" })).toBeNull();
    cleanup();
    show();
    expect(screen.getByText("Tunde has not added directions yet.")).toBeTruthy();
  });

  it("shows the new time the customer asked for, and what it replaces", () => {
    show({ status: "RESCHEDULE_REQUESTED", reschedule: { windowStart: START + 86400, note: "I will be at work." } });
    const block = screen.getByRole("heading", { name: "Time they asked for" }).closest("section") as HTMLElement;
    // The day and the time are kept whole, so a narrow screen breaks between them, never inside the time.
    expect(within(block).getByText("Tomorrow,")).toBeTruthy();
    expect(within(block).getByText("2PM to 4PM")).toBeTruthy();
    expect(within(block).getByText("I will be at work.")).toBeTruthy();
    expect(within(block).getByText("It was set for today, 2PM to 4PM.")).toBeTruthy();
  });

  it("offers to send the links again only while the pass is open", () => {
    for (const status of ["AWAITING_BUYER", "CONFIRMED", "RESCHEDULE_REQUESTED"] as const) {
      show({ status });
      expect(screen.getByRole("heading", { name: "Send again" }), status).toBeTruthy();
      cleanup();
    }
    for (const status of ["DELIVERED", "CANCELLED"] as const) {
      show({ status, delivered: status === "DELIVERED" ? { at: START, via: "PIN", reason: null } : null });
      expect(screen.queryByRole("heading", { name: "Send again" }), status).toBeNull();
      expect(screen.queryByRole("heading", { name: "Where the rider stops" }), status).toBeNull();
      cleanup();
    }
  });

  it("sends the customer's and the rider's links by WhatsApp, to their numbers, without a 'save my link' button", () => {
    show();
    const customer = screen.getByRole("link", { name: "Send to customer" }).getAttribute("href") ?? "";
    expect(customer.startsWith("https://wa.me/2348051234567?text=")).toBe(true);
    expect(decodeURIComponent(customer)).toContain("https://x.test/c/#cust");
    const rider = screen.getByRole("link", { name: "Send to rider" }).getAttribute("href") ?? "";
    expect(rider.startsWith("https://wa.me/2349011112222?text=")).toBe(true);
    expect(decodeURIComponent(rider)).toContain("https://x.test/r/#ride");
    expect(screen.queryByRole("link", { name: "Save my link" })).toBeNull();
    // The links to copy are still there, including the vendor's own.
    expect(screen.getByText("Your private link. Keep it safe.")).toBeTruthy();
  });

  it("lets the vendor choose the rider in WhatsApp when none was added", () => {
    show({ rider: null });
    const rider = screen.getByRole("link", { name: "Send to rider" }).getAttribute("href") ?? "";
    expect(rider.startsWith("https://wa.me/?text=")).toBe(true);
  });

  it("offers to add a rider when there is none, and to change the rider when there is one", () => {
    show({ rider: null });
    expect(screen.getByRole("button", { name: "Add rider" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Change rider" })).toBeNull();
    cleanup();
    show();
    expect(screen.getByRole("button", { name: "Change rider" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Add rider" })).toBeNull();
  });

  it("does not let the rider change once the pass is delivered or cancelled", () => {
    for (const status of ["DELIVERED", "CANCELLED"] as const) {
      show({ status, delivered: status === "DELIVERED" ? { at: START, via: "PIN", reason: null } : null });
      expect(screen.queryByRole("button", { name: /rider/i }), status).toBeNull();
      cleanup();
    }
  });

  it("lets the rider be changed on a locked pass, and on one waiting for a new time", () => {
    for (const over of [{ pinLocked: true }, { status: "RESCHEDULE_REQUESTED" }, { status: "AWAITING_BUYER" }] as Partial<VendorCard>[]) {
      show(over);
      expect(screen.getByRole("button", { name: "Change rider" }), JSON.stringify(over)).toBeTruthy();
      cleanup();
    }
  });
});