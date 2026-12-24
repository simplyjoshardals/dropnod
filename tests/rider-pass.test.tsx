// @vitest-environment jsdom
import { act, cleanup, render, renderHook, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { RiderPass, riderVerdict } from "@/components/RiderPass";
import { useCard } from "@/lib/client/useCard";
import type { RiderCard } from "@/shared/card";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const START = Date.UTC(2026, 11, 15, 13, 0, 0) / 1000;
const card = (over: Partial<RiderCard> = {}): RiderCard =>
  ({
    role: "r", passNo: "ky3f", status: "CONFIRMED", version: 2, item: "sneakers", vendorName: "Ada's Closet", vendorPhone: "2348030000001",
    buyerName: "Tunde Bello", buyerPhone: "2348031234567", windowStart: START, windowEnd: START + 7200,
    serverNow: START - 3600, rider: null, pinTriesLeft: 5,
    landmark: "Blue gate", gateCode: "B-2291", instruction: "Ring twice.", lat: 6.5, lng: 3.3, ...over,
  }) as RiderCard;

const heading = (name: string) => screen.queryByRole("heading", { name });
const show = (over: Partial<RiderCard> = {}) =>
  render(<RiderPass card={card(over)} deliver={async () => ({ kind: "changed" })} onCard={() => {}} onChanged={() => {}} />);

describe("riderVerdict", () => {
  it("says what to do for every status, and when the time is over", () => {
    const word = (over: Partial<RiderCard>) => `${riderVerdict(card(over)).word}/${riderVerdict(card(over)).tone}`;
    expect(word({})).toBe("Go/go");
    expect(word({ status: "AWAITING_BUYER" })).toBe("No reply yet/wait");
    expect(word({ status: "RESCHEDULE_REQUESTED" })).toBe("Do not go/stop");
    expect(word({ status: "CANCELLED" })).toBe("Do not go/stop");
    expect(word({ status: "DELIVERED", serverNow: START + 9000 })).toBe("Delivered/go");
    expect(word({ serverNow: START + 7200 })).toBe("Call first/wait");
    expect(word({ status: "AWAITING_BUYER", serverNow: START + 7200 })).toBe("Call first/wait");
  });
  it("confirms a delivery without repeating what the header already says", () => {
    expect(riderVerdict(card({ status: "DELIVERED" })).line).toBe("Delivery recorded.");
  });
  it("writes the old time inside the sentence, not as a new one", () => {
    expect(riderVerdict(card({ serverNow: START + 7200 })).line).toBe(
      "The time was today, 2PM to 4PM.",
    );
  });
  it("sends the rider to the vendor when there is no customer number to call", () => {
    expect(riderVerdict(card({ status: "AWAITING_BUYER", buyerPhone: null })).line).toBe("Call Ada's Closet before you leave.");
  });
});

describe("RiderPass", () => {
  it("shows the gate code, landmark, note, map and customer", () => {
    show();
    expect(heading("Gate code")).toBeTruthy();
    expect(screen.getByRole("textbox", { name: "Gate code" })).toHaveProperty("value", "B-2291");
    expect(screen.getByText("Blue gate")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Open map" }).getAttribute("href")).toContain("destination=6.5,3.3");
    expect(screen.getByRole("link", { name: "Call Tunde" }).getAttribute("href")).toBe("tel:+2348031234567");
    expect(screen.getByText("0803 123 4567")).toBeTruthy();
  });
  it("puts the landmark in the big box on an open street", () => {
    show({ gateCode: null });
    expect(heading("Where to stop")).toBeTruthy();
    expect(heading("Gate code")).toBeNull();
  });
  it("leaves out what is missing and says when there is nothing", () => {
    show({ gateCode: null, landmark: null, instruction: null, lat: null, lng: null, buyerPhone: null });
    expect(screen.getByText(/^No directions yet\./)).toBeTruthy();
    expect(screen.getAllByRole("link").map((a) => a.getAttribute("aria-label"))).toEqual(["Call Ada's Closet"]); // no customer number, so the seller (051)
    expect(screen.queryByRole("heading", { name: /Gate code|Where to stop/ })).toBeNull();
  });
  it("keeps a long gate code whole", () => {
    const long = "Tell security flat 4, code 88213";
    show({ gateCode: long });
    const box = screen.getByRole("textbox", { name: "Gate code" });
    expect(box.tagName).toBe("TEXTAREA");
    expect(box).toHaveProperty("value", long);
  });
  it("shows no private details once finished", () => {
    for (const status of ["DELIVERED", "CANCELLED"] as const) {
      show({ status });
      expect(screen.queryByText("Blue gate")).toBeNull();
      expect(screen.queryByRole("textbox")).toBeNull();
      expect(screen.queryByRole("link")).toBeNull();
      cleanup();
    }
  });
});

describe("useCard refreshOnReturn", () => {
  const reply = (body: unknown, status = 200) => Promise.resolve(new Response(JSON.stringify(body), { status }));
  const comeBack = () => document.dispatchEvent(new Event("visibilitychange"));

  it("asks again on return, and keeps the old card (marked stale) if that fails", async () => {
    window.location.hash = "#" + "a".repeat(40);
    const fetch = vi.fn().mockImplementationOnce(() => reply(card()));
    vi.stubGlobal("fetch", fetch);
    const { result } = renderHook(() => useCard<RiderCard>("r", { refreshOnReturn: true }));
    await waitFor(() => expect(result.current.state.kind).toBe("ready"));

    fetch.mockImplementationOnce(() => Promise.reject(new TypeError("offline")));
    comeBack();
    await waitFor(() => expect(result.current.stale).toBe(true));
    expect(result.current.state.kind).toBe("ready");

    fetch.mockImplementationOnce(() => reply(card({ status: "CANCELLED" })));
    comeBack();
    await waitFor(() => expect(result.current.stale).toBe(false));
    expect(result.current.state).toMatchObject({ kind: "ready", card: { status: "CANCELLED" } });
  });

  it("lets the rider check again by hand", async () => {
    window.location.hash = "#" + "a".repeat(40);
    const fetch = vi.fn().mockImplementationOnce(() => reply(card()));
    vi.stubGlobal("fetch", fetch);
    const { result } = renderHook(() => useCard<RiderCard>("r", { refreshOnReturn: true }));
    await waitFor(() => expect(result.current.state.kind).toBe("ready"));
    fetch.mockImplementationOnce(() => Promise.reject(new TypeError("offline")));
    comeBack();
    await waitFor(() => expect(result.current.stale).toBe(true));

    fetch.mockImplementationOnce(() => reply(card({ status: "RESCHEDULE_REQUESTED" })));
    act(() => result.current.checkAgain());
    await waitFor(() => expect(result.current.stale).toBe(false));
    expect(result.current.checking).toBe(false);
    expect(result.current.state).toMatchObject({ card: { status: "RESCHEDULE_REQUESTED" } });
  });
});
