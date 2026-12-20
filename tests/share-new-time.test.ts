import { describe, expect, it } from "vitest";
import { newTimeMessage, type ShareCard } from "@/lib/client/share";

const START = Date.UTC(2026, 11, 15, 13, 0, 0) / 1000; // 2PM in Lagos, 15 December
const NOW = START - 3600; // 1PM
const card: ShareCard = { vendorName: "Ada's Closet", buyerName: "Tunde Bello", item: "sneakers", windowStart: START, rider: null };
const link = "https://x.test/c/#cust";

describe("newTimeMessage", () => {
  it("says yes, with the time that now holds, and asks for nothing", () => {
    expect(newTimeMessage(card, link, NOW, "approved")).toBe(
      "Good afternoon Tunde.\n\nAda's Closet has said yes. Your sneakers will come today, 2PM to 4PM.\n\nSee it here:\nhttps://x.test/c/#cust",
    );
  });

  it("says the time stays, and asks them to confirm it again", () => {
    expect(newTimeMessage(card, link, NOW, "kept")).toBe(
      "Good afternoon Tunde.\n\nAda's Closet cannot move your sneakers. The time stays today, 2PM to 4PM.\n\nPlease confirm here:\nhttps://x.test/c/#cust",
    );
  });

  it("gives the new time, and asks them to confirm it", () => {
    expect(newTimeMessage({ ...card, windowStart: START + 86400 }, link, NOW, "moved")).toBe(
      "Good afternoon Tunde.\n\nAda's Closet has set a new time for your sneakers: tomorrow, 2PM to 4PM.\n\nPlease confirm here:\nhttps://x.test/c/#cust",
    );
  });

  it("keeps the link alone on its last line", () => {
    for (const kind of ["approved", "kept", "moved"] as const) {
      expect(newTimeMessage(card, link, NOW, kind).split("\n").pop()).toBe(link);
    }
  });
});
