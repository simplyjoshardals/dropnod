import { describe, expect, it } from "vitest";
import { formatPhone, normalizePhone } from "@/shared/phone";

describe("normalizePhone accepts", () => {
  const same = "2348031234567";
  it.each([
    "08031234567",
    "0803 123 4567",
    "0803-123-4567",
    "(0803) 1234567",
    "+234 803 123 4567",
    "+2348031234567",
    "2348031234567",
    "234 803 123 4567",
    "002348031234567",
    "+2340803 123 4567", // extra 0 after the country code
    "8031234567", // typed without the 0
    "  0803 123 4567  ",
  ])("%s", (input) => expect(normalizePhone(input)).toBe(same));

  it.each([
    ["07012345678", "2347012345678"],
    ["08121234567", "2348121234567"],
    ["09011234567", "2349011234567"],
    ["09121234567", "2349121234567"],
  ])("other prefixes: %s", (input, out) => expect(normalizePhone(input)).toBe(out));
});

describe("normalizePhone rejects", () => {
  it.each([
    "",
    "   ",
    "abc",
    "0803 123 456", // too short
    "0803 123 45678", // too long
    "0803 123 456a",
    "0201 234 5678", // landline style
    "0603 123 4567", // not a mobile prefix
    "0823 123 4567", // second digit must be 0 or 1
    "+1 415 555 2671", // other country
    "+233 24 123 4567", // Ghana
    "234803123456", // 12 digits
    "23408031234567890",
    "0803+1234567",
  ])("%j", (input) => expect(normalizePhone(input)).toBeNull());
});

describe("formatPhone", () => {
  it("shows a stored number the way people write it", () => {
    expect(formatPhone("2348031234567")).toBe("0803 123 4567");
  });
  it("leaves anything else alone", () => {
    expect(formatPhone("hello")).toBe("hello");
  });
});
