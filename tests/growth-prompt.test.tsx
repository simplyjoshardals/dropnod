// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GrowthPrompt } from "@/components/GrowthPrompt";
import type { Status } from "@/shared/status";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const link = () => screen.queryByRole("link", { name: "Make your own delivery pass, free (opens in a new tab)" });

describe("the growth prompt", () => {
  it("stays away while the customer has not answered", () => {
    render(<GrowthPrompt status="AWAITING_BUYER" />);
    expect(link()).toBeNull();
    expect(screen.queryByText("You sell too?")).toBeNull();
  });

  it.each<Status>(["CONFIRMED", "RESCHEDULE_REQUESTED", "DELIVERED", "CANCELLED"])("shows once %s, opening /new in a new tab", (status) => {
    render(<GrowthPrompt status={status} />);
    expect(link()?.getAttribute("href")).toBe("/new/");
    expect(link()?.getAttribute("target")).toBe("_blank");
  });

  it("counts the tap with no token or body, and a failed count is ignored", async () => {
    const fetchMock = vi.fn(() => Promise.reject(new Error("offline")));
    vi.stubGlobal("fetch", fetchMock);
    render(<GrowthPrompt status="CONFIRMED" />);
    fireEvent.click(link()!);
    await Promise.resolve();
    expect(fetchMock).toHaveBeenCalledExactlyOnceWith("/api/events/growth", { method: "POST", keepalive: true });
  });
});
