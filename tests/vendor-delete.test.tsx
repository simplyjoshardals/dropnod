// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { VendorScreen } from "@/app/v/VendorScreen";
import { readPasses, savePass } from "@/lib/client/storage";

// Only the wiring is under test: the pass itself is a button that reports a finished delete.
vi.mock("@/components/VendorPass", () => ({
  VendorPass: ({ onDeleted }: { onDeleted: () => void }) => <button onClick={onDeleted}>Finish delete</button>,
  VendorSkeleton: () => null,
}));
vi.mock("@/lib/client/useCard", () => ({
  useCard: () => ({
    state: { kind: "ready", card: { links: { vendor: "/v/#mine", customer: "/c/#x", rider: "/r/#y" } } },
    token: "mine",
    stale: false,
  }),
}));

describe("deleting a pass", () => {
  beforeEach(() => {
    window.location.hash = "#mine"; // no hash would be the logbook
  });
  afterEach(() => {
    cleanup();
    localStorage.clear();
  });

  it("removes it from this device and keeps the others", () => {
    for (const vendorLink of ["/v/#other", "/v/#mine"]) {
      savePass({ vendorLink, buyerName: "T", item: "i", windowStart: 1, createdAt: 2 });
    }
    render(<VendorScreen />);
    fireEvent.click(screen.getByRole("button", { name: "Finish delete" }));
    expect(readPasses().map((p) => p.vendorLink)).toEqual(["/v/#other"]);
    expect(screen.getByRole("heading", { name: "Pass deleted" })).toBeTruthy();
  });
});
