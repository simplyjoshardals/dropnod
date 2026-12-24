import { describe, expect, it } from "vitest";
import { customerMessage, firstName, greeting, newTimeMessage, riderMessage, type ShareCard, vendorReplyMessage, whatsappUrl, yourLinkMessage } from "@/lib/client/share";

// 13 Dec 2026, 00:00 in Lagos.
const MID = Date.UTC(2026, 11, 12, 23, 0, 0) / 1000;
const H = 3600;
const at = (hour: number) => MID + hour * H;

const card: ShareCard = {
  vendorName: "Ada's Closet",
  buyerName: "Tunde Bakare",
  item: "sneakers",
  windowStart: at(14), // today 2PM to 4PM
  rider: null,
};

describe("greeting", () => {
  it("follows Lagos time of day", () => {
    expect(greeting(at(0))).toBe("Good morning");
    expect(greeting(at(11.99))).toBe("Good morning");
    expect(greeting(at(12))).toBe("Good afternoon");
    expect(greeting(at(16.99))).toBe("Good afternoon");
    expect(greeting(at(17))).toBe("Good evening");
    expect(greeting(at(23.99))).toBe("Good evening");
  });
  it("does not depend on the phone's own time zone", () => {
    // 10:30 UTC is 11:30 in Lagos (still morning), 12:30 in a UTC+2 place.
    expect(greeting(Date.UTC(2026, 11, 13, 10, 30) / 1000)).toBe("Good morning");
  });
});

describe("firstName", () => {
  it("takes the first word", () => {
    expect(firstName("Tunde Bakare")).toBe("Tunde");
    expect(firstName("  Ada  ")).toBe("Ada");
    expect(firstName("Tunde")).toBe("Tunde");
    expect(firstName("")).toBe("");
  });
});

describe("customerMessage", () => {
  it("reads the way DESIGN.md says", () => {
    expect(customerMessage(card, "https://dropnod.pages.dev/c/#tok", at(13))).toBe(
      "Good afternoon Tunde.\n\nAda's Closet is sending your sneakers today, 2PM to 4PM.\n\nPlease confirm here:\nhttps://dropnod.pages.dev/c/#tok",
    );
  });
  it("says tomorrow, or the date for a later day", () => {
    expect(customerMessage({ ...card, windowStart: at(24 + 8) }, "L", at(9))).toContain("tomorrow, 8AM to 10AM");
    expect(customerMessage({ ...card, windowStart: at(24 * 5 + 10) }, "L", at(9))).toContain("Fri 18 Dec, 10AM to 12PM");
  });
  it("greets by the time it is sent, not the delivery time", () => {
    expect(customerMessage(card, "L", at(8))).toMatch(/^Good morning Tunde\.\n\n/);
    expect(customerMessage(card, "L", at(19))).toMatch(/^Good evening Tunde\.\n\n/);
  });
});

describe("message layout", () => {
  it("puts the link alone on the last line, after a label line", () => {
    for (const text of [customerMessage(card, "LINK", at(9)), riderMessage(card, "LINK", at(9)), yourLinkMessage(card, "LINK", at(9))]) {
      const parts = text.split("\n");
      expect(parts.at(-1)).toBe("LINK");
      expect(parts.at(-2)).toMatch(/:$/);
      expect(parts.at(-3)).toBe(""); // blank line before the label
      expect(text).not.toMatch(/\n\n\n/); // never two blank lines in a row
    }
  });
});

describe("riderMessage", () => {
  it("uses the rider's first name when there is one", () => {
    const withRider = { ...card, rider: { name: "Musa Ibrahim", phone: "2348051234567" } };
    expect(riderMessage(withRider, "https://x/r/#t", at(9))).toBe(
      "Good morning Musa.\n\nDelivery for Tunde from Ada's Closet, today, 2PM to 4PM.\n\nOpen this when you are on your way:\nhttps://x/r/#t",
    );
  });
  it("still reads well with no rider details", () => {
    expect(riderMessage(card, "L", at(9))).toBe(
      "Good morning.\n\nDelivery for Tunde from Ada's Closet, today, 2PM to 4PM.\n\nOpen this when you are on your way:\nL",
    );
  });
});

describe("yourLinkMessage", () => {
  it("is a note to self with the private link", () => {
    expect(yourLinkMessage(card, "https://x/v/#t", at(9))).toBe(
      "My private DropNod link for Tunde's delivery (sneakers, today, 2PM to 4PM).\n\nKeep it safe:\nhttps://x/v/#t",
    );
  });
});

describe("whatsappUrl", () => {
  it("goes straight to the chat when there is a number", () => {
    expect(whatsappUrl("2348031234567", "Hi")).toBe("https://wa.me/2348031234567?text=Hi");
  });
  it("opens the contact picker when there is no number", () => {
    expect(whatsappUrl(null, "Hi")).toBe("https://wa.me/?text=Hi");
  });
  it("encodes characters that would break the link", () => {
    const url = whatsappUrl("2348031234567", "Ada's & Sons #1 100% ✓\nline two: https://x/c/#a=b");
    expect(url.startsWith("https://wa.me/2348031234567?text=")).toBe(true);
    const text = url.slice(url.indexOf("?text=") + 6);
    expect(text).not.toMatch(/[ &#\n]/); // a raw space, &, # or newline would cut the text short
    expect(decodeURIComponent(text)).toBe("Ada's & Sons #1 100% ✓\nline two: https://x/c/#a=b");
  });
  it("keeps only digits of a number", () => {
    expect(whatsappUrl("+234 803-123-4567", "x")).toBe("https://wa.me/2348031234567?text=x");
  });
});

describe("a day further off than tomorrow", () => {
  const WINDOW = 1_798_117_200;
  const later = { vendorName: "Ada's Closet", buyerName: "Tunde", item: "sneakers", windowStart: WINDOW, rider: null };

  it("reads as a sentence, with “on” before the date", () => {
    const threeDaysBefore = WINDOW - 3 * 86_400;
    expect(customerMessage(later, "L", threeDaysBefore)).toMatch(/is sending your sneakers on \w{3} \d+ \w{3}, /);
    expect(vendorReplyMessage(later, threeDaysBefore)).toMatch(/I can receive my sneakers on \w{3} \d+ \w{3}, /);
    expect(newTimeMessage(later, "L", threeDaysBefore, "approved")).toMatch(/will come on \w{3} \d+ \w{3}, /);
  });
});
