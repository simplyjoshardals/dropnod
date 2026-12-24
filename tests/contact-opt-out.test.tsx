// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ContactOptOut } from "@/components/ContactOptOut";
import type { WithdrawOutcome } from "@/lib/client/contact";
import type { VendorCard } from "@/shared/card";

afterEach(cleanup);

const card = { role: "v", contactOptIn: false } as VendorCard;
const button = () => screen.queryByRole("button", { name: "Stop contacting me" });

function show(outcome: WithdrawOutcome, optedIn = true) {
  const props = { withdraw: vi.fn(async () => outcome), onCard: vi.fn(), onReload: vi.fn() };
  const view = render(<ContactOptOut optedIn={optedIn} {...props} />);
  return { ...props, rerender: (next: boolean) => view.rerender(<ContactOptOut optedIn={next} {...props} />) };
}

describe("Stop contacting me", () => {
  it("is not shown to a number that is not on the list", () => {
    show({ kind: "reload" }, false);
    expect(button()).toBeNull();
    expect(screen.queryByRole("heading")).toBeNull();
  });

  it("says it is removing, then that it is done, and moves focus there", async () => {
    const { onCard, rerender } = show({ kind: "withdrawn", card });
    fireEvent.click(button()!);
    expect(screen.getByRole("button", { name: "Removing…" }).hasAttribute("disabled")).toBe(true);
    await vi.waitFor(() => expect(onCard).toHaveBeenCalledWith(card));
    rerender(false);
    const done = screen.getByText("Done. Your number is off the list.").closest("p");
    await vi.waitFor(() => expect(document.activeElement).toBe(done)); // focus moves in an effect, just after the element appears
    expect(button()).toBeNull();
  });

  it("says why it failed and lets them try again", async () => {
    const { withdraw } = show({ kind: "failed", message: "Network is poor." });
    fireEvent.click(button()!);
    expect((await screen.findByRole("alert")).textContent).toContain("Network is poor.");
    fireEvent.click(button()!);
    await vi.waitFor(() => expect(withdraw).toHaveBeenCalledTimes(2));
  });

  it("loads the real state when the link no longer works", async () => {
    const { onReload } = show({ kind: "reload" });
    fireEvent.click(button()!);
    await vi.waitFor(() => expect(onReload).toHaveBeenCalled());
  });
});
