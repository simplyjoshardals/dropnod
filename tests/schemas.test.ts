import { describe, expect, it } from "vitest";
import {
  confirmSchema, createCardSchema, deliverSchema, fieldErrors, NO_PIN_REASON_MESSAGE, noPinSchema, rescheduleSchema, riderSchema,
} from "@/shared/schemas";

const valid = {
  requestId: "6f1c2c1e-0b8e-4a55-9a53-1d6c3f1b2a10",
  vendorName: "Ada's Closet",
  vendorPhone: "0803 123 4567",
  buyerName: "Tunde",
  item: "Sneakers",
  windowStart: 1_800_000_000,
  contactOptIn: false,
};

describe("createCardSchema", () => {
  it("accepts the minimum and normalises phones", () => {
    const r = createCardSchema.parse(valid);
    expect(r.vendorPhone).toBe("2348031234567");
    expect(r.buyerPhone).toBeUndefined();
    expect(r.riderName).toBeUndefined();
  });

  it("treats empty optional boxes as not sent", () => {
    const r = createCardSchema.parse({ ...valid, buyerPhone: "  ", riderName: "", riderPhone: "" });
    expect(r.buyerPhone).toBeUndefined();
    expect(r.riderPhone).toBeUndefined();
  });

  it("trims text", () => {
    expect(createCardSchema.parse({ ...valid, buyerName: "  Tunde  " }).buyerName).toBe("Tunde");
  });

  it("needs both rider name and number, or neither", () => {
    expect(createCardSchema.safeParse({ ...valid, riderName: "Musa" }).success).toBe(false);
    expect(createCardSchema.safeParse({ ...valid, riderPhone: "08031234567" }).success).toBe(false);
    const both = createCardSchema.parse({ ...valid, riderName: "Musa", riderPhone: "08031234567" });
    expect(both.riderPhone).toBe("2348031234567");
  });

  it("reports which field is wrong, in plain words", () => {
    const r = createCardSchema.safeParse({ ...valid, vendorPhone: "123", buyerName: "", item: "x".repeat(101) });
    expect(r.success).toBe(false);
    if (!r.success) {
      const e = fieldErrors(r.error);
      expect(e.vendorPhone).toContain("Nigerian mobile number");
      expect(e.buyerName).toBe("Required");
      expect(e.item).toContain("100");
    }
  });

  it("says Required (not a technical message) when a field is missing", () => {
    const rest: Record<string, unknown> = { ...valid };
    delete rest.vendorName;
    delete rest.vendorPhone;
    const r = createCardSchema.safeParse(rest);
    expect(r.success).toBe(false);
    if (!r.success) {
      const e = fieldErrors(r.error);
      expect(e.vendorName).toBe("Required");
      expect(e.vendorPhone).toContain("Nigerian mobile number");
    }
  });

  it("rejects bad types and a request id that is not a UUID", () => {
    expect(createCardSchema.safeParse({ ...valid, requestId: "abc" }).success).toBe(false);
    expect(createCardSchema.safeParse({ ...valid, windowStart: 1.5 }).success).toBe(false);
    expect(createCardSchema.safeParse({ ...valid, contactOptIn: "yes" }).success).toBe(false);
    expect(createCardSchema.safeParse({ ...valid, vendorName: undefined }).success).toBe(false);
  });
});

describe("confirmSchema", () => {
  it("allows a bare one-tap confirm", () => {
    expect(confirmSchema.parse({ version: 1 })).toEqual({ version: 1 });
  });
  it("drops empty details so saved ones are kept", () => {
    const r = confirmSchema.parse({ version: 2, landmark: "", gateCode: "  " });
    expect(r.landmark).toBeUndefined();
    expect(r.gateCode).toBeUndefined();
  });
  it("needs latitude and longitude together and in range", () => {
    expect(confirmSchema.safeParse({ version: 1, lat: 6.4 }).success).toBe(false);
    expect(confirmSchema.safeParse({ version: 1, lat: 6.4, lng: 3.4 }).success).toBe(true);
    expect(confirmSchema.safeParse({ version: 1, lat: 91, lng: 3.4 }).success).toBe(false);
    expect(confirmSchema.safeParse({ version: 1, lat: 6.4, lng: 181 }).success).toBe(false);
  });
  it("limits lengths like the database", () => {
    expect(confirmSchema.safeParse({ version: 1, gateCode: "x".repeat(41) }).success).toBe(false);
    expect(confirmSchema.safeParse({ version: 1, landmark: "x".repeat(201) }).success).toBe(false);
  });
  it("needs a version of 1 or more", () => {
    expect(confirmSchema.safeParse({}).success).toBe(false);
    expect(confirmSchema.safeParse({ version: 0 }).success).toBe(false);
  });
});

describe("other bodies", () => {
  it("reschedule needs a time or a note", () => {
    expect(rescheduleSchema.safeParse({ version: 1 }).success).toBe(false);
    expect(rescheduleSchema.safeParse({ version: 1, note: "" }).success).toBe(false);
    expect(rescheduleSchema.safeParse({ version: 1, note: "Tomorrow please" }).success).toBe(true);
    expect(rescheduleSchema.safeParse({ version: 1, windowStart: 1_800_000_000 }).success).toBe(true);
  });
  it("rider needs a name and a valid number", () => {
    expect(riderSchema.safeParse({ version: 1, riderName: "Musa", riderPhone: "x" }).success).toBe(false);
    expect(riderSchema.parse({ version: 1, riderName: "Musa", riderPhone: "+2348031234567" }).riderPhone).toBe("2348031234567");
  });
  it("no-PIN delivery needs a reason, asked for in plain words", () => {
    expect(noPinSchema.safeParse({ version: 1, reason: " " }).success).toBe(false);
    for (const bad of [{ version: 1 }, { version: 1, reason: "" }, { version: 1, reason: "  " }, { version: 1, reason: 7 }]) {
      const parsed = noPinSchema.safeParse(bad);
      expect(parsed.success).toBe(false);
      if (!parsed.success) expect(fieldErrors(parsed.error)).toEqual({ reason: NO_PIN_REASON_MESSAGE });
    }
  });
  it("no-PIN reason is trimmed and held to 200 characters", () => {
    expect(noPinSchema.parse({ version: 1, reason: "  Left with security  " }).reason).toBe("Left with security");
    expect(noPinSchema.safeParse({ version: 1, reason: "x".repeat(200) }).success).toBe(true);
    const long = noPinSchema.safeParse({ version: 1, reason: "x".repeat(201) });
    expect(long.success).toBe(false);
    if (!long.success) expect(fieldErrors(long.error)).toEqual({ reason: "Use 200 characters or fewer." });
  });
  it("PIN is exactly four digits", () => {
    for (const bad of ["123", "12345", "12a4", "", " 123"]) expect(deliverSchema.safeParse({ pin: bad }).success, bad).toBe(false);
    expect(deliverSchema.safeParse({ pin: "0042" }).success).toBe(true);
  });
});
