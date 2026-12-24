// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CustomerScreen } from "@/app/c/CustomerScreen";
import { RiderPass } from "@/components/RiderPass";
import { useCard } from "@/lib/client/useCard";
import type { RiderCard } from "@/shared/card";

const NOW = 1_800_000_000;
const card = (over: Partial<RiderCard> = {}) =>
  ({
    role: "r",
    status: "CONFIRMED",
    version: 1,
    serverNow: NOW,
    windowStart: NOW - 3600,
    windowEnd: NOW + 60,
    passNo: "AB12",
    vendorName: "Ada Closet",
    vendorPhone: "2348031234567",
    buyerName: "Tunde",
    buyerPhone: "",
    item: "Sneakers",
    gateCode: "",
    landmark: "",
    instruction: "",
    lat: null,
    lng: null,
    pinTriesLeft: 5,
    ...over,
  }) as RiderCard;

let online = true;
let body: unknown;
const fetchMock = vi.fn(async () => {
  if (!online) throw new TypeError("Failed to fetch");
  return new Response(JSON.stringify(body), { status: 200 });
});

beforeEach(() => {
  vi.useFakeTimers();
  online = true;
  body = card();
  window.location.hash = "#abcdefghij.r.klmnopqrstuvwxyz";
  Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

const settle = (ms = 0) => act(() => vi.advanceTimersByTimeAsync(ms));
const fire = (name: string) => act(async () => void window.dispatchEvent(new Event(name)));
const open = async () => {
  const hook = renderHook(() => useCard<RiderCard>("r", { refreshOnReturn: true }));
  await settle();
  return hook;
};

describe("an open pass when the network or the time changes", () => {
  it("is marked old as soon as the phone goes offline, and fresh again when it returns", async () => {
    const { result } = await open();
    await fire("offline");
    expect(result.current.stale).toBe(true);
    await fire("online");
    await settle();
    expect(result.current.stale).toBe(false);
  });

  it("\"You are offline\" loads by itself when the connection returns", async () => {
    online = false;
    const { result } = await open();
    expect(result.current.state.kind).toBe("offline");
    online = true;
    await fire("online");
    await settle();
    expect(result.current.state.kind).toBe("ready");
  });

  it("checks again at the moment the delivery time ends", async () => {
    await open();
    await settle(59_000);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    body = card({ serverNow: NOW + 60 });
    await settle(1_000);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    await settle(120_000);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("shows the time as over even when that check cannot get through", async () => {
    const { result } = await open();
    online = false;
    await settle(60_000);
    const state = result.current.state;
    expect(state.kind === "ready" && state.card.serverNow).toBe(NOW + 60);
    expect(result.current.stale).toBe(true);
  });

  it("the customer's screen says when its pass may be old", async () => {
    window.location.hash = "#abcdefghij.c.klmnopqrstuvwxyz";
    body = { ...card(), role: "c", contactPhone: "", rider: null };
    render(<CustomerScreen />);
    await settle();
    await fire("offline");
    expect(screen.getByText(/This may be out of date/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Check again" })).toBeTruthy();
  });

  it("keeps the PIN digits already typed when the time ends under the rider's fingers", () => {
    const props = { deliver: vi.fn(), onCard: vi.fn(), onChanged: vi.fn() };
    const { rerender, container } = render(<RiderPass card={card()} {...props} />);
    const box = container.querySelector("input")!;
    fireEvent.change(box, { target: { value: "12" } });
    rerender(<RiderPass card={card({ serverNow: NOW + 60 })} {...props} />);
    expect(screen.getByRole("heading", { level: 1, name: /Call first/ })).toBeTruthy();
    expect(container.querySelector("input")?.value).toBe("12");
  });
});
