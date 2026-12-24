// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { NewPass } from "@/app/new/NewPass";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  localStorage.clear();
  sessionStorage.clear();
});

const type = (label: string | RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

describe("a pass that could not be sent", () => {
  it("keeps the filled boxes free of errors, even when a box loses focus while sending", async () => {
    let fail: (reason: Error) => void = () => {};
    vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>((_, reject) => (fail = reject))));
    render(<NewPass />);
    type(/Your business name/, "Ada");
    type(/Your WhatsApp number/, "08030000001");
    type(/Customer’s name/, "Tunde");
    type(/What are you sending/, "Shoe");
    fireEvent.click(screen.getByRole("radio", { name: /Tomorrow/ }));
    fireEvent.click(screen.getByRole("radio", { name: /2.*4PM/ }));
    fireEvent.click(screen.getByRole("button", { name: "Create pass" }));
    await screen.findByRole("button", { name: "Sending…" });

    // A real browser fires this as the boxes are switched off.
    fireEvent.blur(screen.getByLabelText(/Customer’s name/));
    fail(new TypeError("offline"));

    await screen.findByText(/Not sent/);
    expect(screen.queryByText("Enter your business name.")).toBeNull();
    expect(screen.queryByText("Enter the customer’s name.")).toBeNull();
    expect(screen.getByLabelText(/Customer’s name/).getAttribute("aria-invalid")).not.toBe("true");
  });
});
