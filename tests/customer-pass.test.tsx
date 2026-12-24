// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { CustomerPass } from "@/components/CustomerPass";
import type { CustomerCard } from "@/shared/card";

afterEach(cleanup);

const START = 1_798_117_200;

const card = (over: Partial<CustomerCard> = {}): CustomerCard => ({
  role: "c", passNo: "ky3f", status: "CONFIRMED", version: 2, item: "sneakers", vendorName: "Ada's Closet",
  vendorPhone: "2348030000001", buyerName: "Tunde Bello", windowStart: START, windowEnd: START + 7200,
  serverNow: START - 3600, rider: null, landmark: null, gateCode: null, instruction: null, lat: null, lng: null,
  deliveryPin: "0042", reschedule: null, ...over,
});

const never = () => new Promise<never>(() => {});
const show = (over: Partial<CustomerCard> = {}) =>
  render(<CustomerPass card={card(over)} confirm={never} saveDetails={never} requestTime={never} onCard={() => {}} onReload={() => {}} />);

const tell = () => screen.queryByRole("link", { name: "Tell Ada's Closet you said yes" });

describe("what the customer is told", () => {
  it("says what Yes gives before they tap it", () => {
    show({ status: "AWAITING_BUYER" });
    expect(screen.getByText("Tap Yes to get your delivery PIN.")).toBeTruthy();
    expect(tell()).toBeNull();
  });

  it("offers one WhatsApp message to the seller once confirmed, and says how to find the PIN again", () => {
    show();
    expect(tell()?.getAttribute("href")).toContain("https://wa.me/2348030000001?text=");
    expect(screen.queryByRole("link", { name: "WhatsApp Ada's Closet" })).toBeNull();
    expect(screen.getByText("Open this link again to see your PIN.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Next: tell the rider where to stop" })).toBeTruthy();
  });

  it("asks the seller about a late delivery instead of saying yes again", () => {
    show({ serverNow: START + 9000 });
    expect(tell()).toBeNull();
    expect(screen.getByRole("link", { name: "WhatsApp Ada's Closet" })).toBeTruthy();
  });
});
