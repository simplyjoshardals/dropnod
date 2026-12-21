import { afterEach, describe, expect, it, vi } from "vitest";
import { caretAfterSpacing, spacePhoneAsTyped } from "@/shared/phone";
import { postJson } from "@/lib/client/api";
import { checkForm, failureMessage, friendlyErrors, pickRequestId, type FormInput } from "@/lib/client/newPass";
import {
  readPasses, readVendor, removePass, savePass, saveVendor, type SavedPass,
} from "@/lib/client/storage";

const NOW = 1_800_000_000;
const good: FormInput = {
  vendorName: "Ada's Closet",
  vendorPhone: "0803 123 4567",
  buyerName: "Tunde",
  buyerPhone: "",
  item: "Sneakers",
  riderName: "",
  riderPhone: "",
  contactOptIn: false,
  windowStart: NOW + 86400,
};

describe("checkForm", () => {
  it("accepts a good form and drops the placeholder id", () => {
    const r = checkForm(good, NOW);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.body).not.toHaveProperty("requestId");
  });

  it("explains every empty required field, with no technical wording", () => {
    const r = checkForm({ ...good, vendorName: "", vendorPhone: "", buyerName: "", item: "", windowStart: null }, NOW);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.errors.vendorName).toBe("Enter your business name.");
      expect(r.errors.vendorPhone).toContain("Nigerian mobile number");
      expect(r.errors.buyerName).toBe("Enter the customer’s name.");
      expect(r.errors.item).toBe("Say what you are sending.");
      expect(r.errors.windowStart).toBe("Pick a time.");
      for (const message of Object.values(r.errors)) expect(message).not.toContain("Invalid input");
    }
  });

  it("checks the optional phone only when something is typed", () => {
    expect(checkForm({ ...good, buyerPhone: "" }, NOW).ok).toBe(true);
    const bad = checkForm({ ...good, buyerPhone: "123" }, NOW);
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.errors.buyerPhone).toContain("Nigerian mobile number");
  });

  it("needs the rider's name and number together", () => {
    const r = checkForm({ ...good, riderName: "Musa" }, NOW);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.riderPhone).toContain("both");
  });

  it("rejects a time that has passed and one too far ahead", () => {
    const ended = checkForm({ ...good, windowStart: NOW - 5 * 3600 }, NOW);
    const far = checkForm({ ...good, windowStart: NOW + 15 * 86400 }, NOW);
    expect(ended.ok || ended.errors.windowStart).toContain("already passed");
    expect(far.ok || far.errors.windowStart).toContain("14 days");
  });
});

describe("friendlyErrors", () => {
  it("replaces Required with an instruction and leaves other messages alone", () => {
    expect(friendlyErrors({ item: "Required", other: "Required", buyerPhone: "Enter a Nigerian mobile number, like 0803 123 4567." })).toEqual({
      item: "Say what you are sending.",
      other: "Fill this in.",
      buyerPhone: "Enter a Nigerian mobile number, like 0803 123 4567.",
    });
  });
});

describe("pickRequestId", () => {
  let n = 0;
  const make = () => `id-${++n}`;
  const body = { a: 1 };

  it("makes an id the first time", () => {
    expect(pickRequestId(null, body, make).id).toMatch(/^id-/);
  });
  it("reuses the id for a retry of the same details", () => {
    const first = pickRequestId(null, body, make);
    expect(pickRequestId(first, { a: 1 }, make)).toBe(first);
  });
  it("makes a new id when any detail changed", () => {
    const first = pickRequestId(null, body, make);
    const second = pickRequestId(first, { a: 2 }, make);
    expect(second.id).not.toBe(first.id);
  });
});

describe("failureMessage", () => {
  it("keeps the details-are-still-here promise", () => {
    for (const r of [{ kind: "offline" }, { kind: "timeout" }, { kind: "error", status: 503, error: { code: "UNAVAILABLE" } }] as const) {
      expect(failureMessage(r as never)).toContain("Your details are still here");
    }
  });
  it("tells different problems apart", () => {
    expect(failureMessage({ kind: "offline" })).toContain("Network is poor");
    expect(failureMessage({ kind: "timeout" })).toContain("too long");
    expect(failureMessage({ kind: "error", status: 429, error: { code: "RATE_LIMITED" } })).toContain("Wait a minute");
    expect(failureMessage({ kind: "error", status: 400, error: { code: "INVALID_INPUT" } })).toContain("boxes marked");
  });
});

describe("postJson", () => {
  const response = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });

  it("returns the data on success", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(response(201, { ok: 1 }));
    expect(await postJson("/x", {}, { fetchImpl })).toEqual({ kind: "ok", status: 201, data: { ok: 1 } });
  });
  it("returns the API error", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(response(400, { error: { code: "INVALID_INPUT", fields: { a: "b" } } }));
    expect(await postJson("/x", {}, { fetchImpl })).toMatchObject({ kind: "error", status: 400, error: { fields: { a: "b" } } });
  });
  it("treats a non-JSON failure as UNAVAILABLE", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(new Response("<html>bad gateway</html>", { status: 502 }));
    expect(await postJson("/x", {}, { fetchImpl })).toMatchObject({ kind: "error", error: { code: "UNAVAILABLE" } });
  });
  it("reports offline when fetch throws", async () => {
    const fetchImpl = vi.fn().mockRejectedValue(new TypeError("Failed to fetch"));
    expect(await postJson("/x", {}, { fetchImpl })).toEqual({ kind: "offline" });
  });
  it("reports a timeout when the server is too slow", async () => {
    const fetchImpl = vi.fn(
      (_url: unknown, init?: RequestInit) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
        }),
    ) as unknown as typeof fetch;
    expect(await postJson("/x", {}, { fetchImpl, timeoutMs: 20 })).toEqual({ kind: "timeout" });
  });
});

describe("storage", () => {
  const memory = () => {
    const data = new Map<string, string>();
    return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) };
  };
  const blocked = {
    getItem: () => {
      throw new DOMException("denied", "SecurityError");
    },
    setItem: () => {
      throw new DOMException("denied", "SecurityError");
    },
  };
  const pass = (link: string): SavedPass => ({ vendorLink: link, buyerName: "T", item: "i", windowStart: 1, createdAt: 2 });

  afterEach(() => vi.restoreAllMocks());

  it("remembers vendor details", () => {
    const store = memory();
    expect(saveVendor({ name: "Ada", phone: "0803" }, store)).toBe(true);
    expect(readVendor(store)).toEqual({ name: "Ada", phone: "0803" });
  });
  it("ignores damaged data", () => {
    const store = memory();
    store.setItem("dropnod:vendor", "{not json");
    store.setItem("dropnod:passes", JSON.stringify({ not: "a list" }));
    expect(readVendor(store)).toBeNull();
    expect(readPasses(store)).toEqual([]);
  });
  it("keeps newest first, without duplicates, capped at 50", () => {
    const store = memory();
    for (let i = 0; i < 55; i++) savePass(pass(`/v/#${i}`), store);
    savePass(pass("/v/#10"), store);
    const list = readPasses(store);
    expect(list).toHaveLength(50);
    expect(list[0].vendorLink).toBe("/v/#10");
    expect(list.filter((p) => p.vendorLink === "/v/#10")).toHaveLength(1);
  });
  it("reports failure instead of throwing when storage is blocked", () => {
    expect(saveVendor({ name: "A", phone: "B" }, blocked)).toBe(false);
    expect(savePass(pass("/v/#1"), blocked)).toBe(false);
    expect(readVendor(blocked)).toBeNull();
    expect(readPasses(blocked)).toEqual([]);
  });
  it("reports failure when there is no storage at all", () => {
    expect(saveVendor({ name: "A", phone: "B" }, null)).toBe(false);
    expect(removePass("/v/#1", null)).toBe("failed");
  });
  it("drops damaged entries and keeps the good ones", () => {
    const store = memory();
    const good = pass("/v/#abc_-.v.sig");
    const damaged = [
      null,
      "text",
      { vendorLink: "/v/#1" },
      { ...good, buyerName: 7 },
      { ...good, item: null },
      { ...good, windowStart: "1" },
      { ...good, createdAt: null },
    ];
    store.setItem("dropnod:passes", JSON.stringify([...damaged, good]));
    expect(readPasses(store)).toEqual([good]);
  });
  it("never returns a link that is not a vendor link on this site", () => {
    const store = memory();
    const links = ["javascript:alert(1)", "https://evil.example/v/#1", "//evil.example/v/#1", "/c/#1", "/v/#", "/v/#a b"];
    store.setItem("dropnod:passes", JSON.stringify(links.map(pass)));
    expect(readPasses(store)).toEqual([]);
  });
  it("removes one pass and leaves the rest in order", () => {
    const store = memory();
    for (const link of ["/v/#1", "/v/#2", "/v/#3"]) savePass(pass(link), store);
    expect(removePass("/v/#2", store)).toBe("removed");
    expect(readPasses(store).map((p) => p.vendorLink)).toEqual(["/v/#3", "/v/#1"]);
    expect(removePass("/v/#2", store)).toBe("not-saved");
  });
  it("says a removal failed when storage is blocked", () => {
    expect(removePass("/v/#1", blocked)).toBe("failed");
  });
  it("keeps the old list, and says so, when storage is full", () => {
    const store = memory();
    savePass(pass("/v/#1"), store);
    const full = {
      getItem: store.getItem,
      setItem: () => {
        throw new DOMException("full", "QuotaExceededError");
      },
    };
    expect(savePass(pass("/v/#2"), full)).toBe(false);
    expect(removePass("/v/#1", full)).toBe("failed");
    expect(readPasses(full)).toEqual([pass("/v/#1")]);
  });
  it("does not count a write that was silently ignored", () => {
    const store = memory();
    savePass(pass("/v/#1"), store);
    expect(savePass(pass("/v/#2"), { getItem: store.getItem, setItem: () => {} })).toBe(false);
  });
  it("survives a browser that throws just for touching localStorage", () => {
    const original = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      get: () => {
        throw new DOMException("denied", "SecurityError");
      },
    });
    try {
      expect(readPasses()).toEqual([]);
      expect(savePass(pass("/v/#1"))).toBe(false);
      expect(removePass("/v/#1")).toBe("failed");
    } finally {
      if (original) Object.defineProperty(globalThis, "localStorage", original);
      else Reflect.deleteProperty(globalThis, "localStorage");
    }
  });
});

describe("spacePhoneAsTyped", () => {
  it("spaces a local number as 0803 123 4567", () => {
    expect(spacePhoneAsTyped("0")).toBe("0");
    expect(spacePhoneAsTyped("0803")).toBe("0803");
    expect(spacePhoneAsTyped("08031")).toBe("0803 1");
    expect(spacePhoneAsTyped("0803123")).toBe("0803 123");
    expect(spacePhoneAsTyped("08031234")).toBe("0803 123 4");
    expect(spacePhoneAsTyped("08031234567")).toBe("0803 123 4567");
  });
  it("re-spaces pasted or messy input and drops digits beyond 11", () => {
    expect(spacePhoneAsTyped("0803-123-4567")).toBe("0803 123 4567");
    expect(spacePhoneAsTyped("(0803) 1234567")).toBe("0803 123 4567");
    expect(spacePhoneAsTyped("080312345678999")).toBe("0803 123 4567");
  });
  it("keeps trailing space-less typing stable and allows deleting down to nothing", () => {
    expect(spacePhoneAsTyped("0803 ")).toBe("0803");
    expect(spacePhoneAsTyped("")).toBe("");
  });
  it("leaves international and no-zero numbers exactly as typed", () => {
    expect(spacePhoneAsTyped("+2348031234567")).toBe("+2348031234567");
    expect(spacePhoneAsTyped("2348031234567")).toBe("2348031234567");
    expect(spacePhoneAsTyped("803 123 4567")).toBe("803 123 4567");
    expect(spacePhoneAsTyped("0803abc")).toBe("0803abc");
  });
  it("spaced numbers still count as valid", () => {
    expect(checkForm({ ...good, vendorPhone: spacePhoneAsTyped("08031234567") }, NOW).ok).toBe(true);
  });
});

describe("caretAfterSpacing", () => {
  it("keeps the cursor after the same digit", () => {
    expect(caretAfterSpacing("08031", 5, "0803 1")).toBe(6);
    expect(caretAfterSpacing("0803 1234", 4, "0803 123 4")).toBe(4);
    expect(caretAfterSpacing("0803 1234", 2, "0803 123 4")).toBe(2);
    expect(caretAfterSpacing("0803 1234", 0, "0803 123 4")).toBe(0);
  });
});
