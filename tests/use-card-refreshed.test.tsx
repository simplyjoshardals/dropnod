// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useCard } from "@/lib/client/useCard";
import type { VendorCard } from "@/shared/card";

const TOKEN = "abcdefghij.v.klmnopqrstuvwxyz";
const vendor = (version: number) => ({ role: "v", version, status: "AWAITING_BUYER" }) as VendorCard;

let reply: () => Promise<Response>;
beforeEach(() => {
  window.location.hash = `#${TOKEN}`;
  Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
  reply = async () => new Response(JSON.stringify(vendor(1)), { status: 200 });
  vi.stubGlobal("fetch", vi.fn(() => reply()));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const comeBack = () => act(async () => document.dispatchEvent(new Event("visibilitychange")));

describe("useCard: refreshed", () => {
  it("starts at 0 once the card has loaded, then counts each check that got an answer", async () => {
    const { result } = renderHook(() => useCard<VendorCard>("v", { refreshOnReturn: true }));
    await waitFor(() => expect(result.current.state.kind).toBe("ready"));
    expect(result.current.refreshed).toBe(0);
    await comeBack();
    await waitFor(() => expect(result.current.refreshed).toBe(1));
    await comeBack();
    await waitFor(() => expect(result.current.refreshed).toBe(2));
  });

  it("counts a check by hand too", async () => {
    const { result } = renderHook(() => useCard<VendorCard>("v", { refreshOnReturn: true }));
    await waitFor(() => expect(result.current.state.kind).toBe("ready"));
    await act(async () => result.current.checkAgain());
    await waitFor(() => expect(result.current.refreshed).toBe(1));
  });

  it("does not count a check that failed: the old card is still on screen and may be old", async () => {
    const { result } = renderHook(() => useCard<VendorCard>("v", { refreshOnReturn: true }));
    await waitFor(() => expect(result.current.state.kind).toBe("ready"));
    reply = async () => {
      throw new TypeError("Failed to fetch");
    };
    await comeBack();
    await waitFor(() => expect(result.current.stale).toBe(true));
    expect(result.current.refreshed).toBe(0);
  });

  it("does not count putting a card on screen with replace()", async () => {
    const { result } = renderHook(() => useCard<VendorCard>("v", { refreshOnReturn: true }));
    await waitFor(() => expect(result.current.state.kind).toBe("ready"));
    act(() => result.current.replace(vendor(2)));
    expect(result.current.state.kind === "ready" && result.current.state.card.version).toBe(2);
    expect(result.current.refreshed).toBe(0);
  });
});
