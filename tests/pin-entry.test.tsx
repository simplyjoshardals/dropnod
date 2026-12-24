// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PinEntry } from "@/components/PinEntry";
import { RiderPass } from "@/components/RiderPass";
import { DELIVER_MESSAGES, type DeliverOutcome } from "@/lib/client/deliver";
import type { RiderCard } from "@/shared/card";

afterEach(cleanup);

const START = Date.UTC(2026, 11, 15, 13, 0, 0) / 1000;
const card = (over: Partial<RiderCard> = {}): RiderCard =>
  ({
    role: "r", passNo: "ky3f", status: "CONFIRMED", version: 2, item: "sneakers", vendorName: "Ada's Closet", vendorPhone: "2348030000001",
    buyerName: "Tunde Bello", buyerPhone: "2348031234567", windowStart: START, windowEnd: START + 7200,
    serverNow: START - 3600, rider: null, pinTriesLeft: 5, landmark: "Blue gate", gateCode: "B-2291",
    instruction: null, lat: null, lng: null, ...over,
  }) as RiderCard;
const deliveredCard = card({ status: "DELIVERED" });

function setup(outcome: DeliverOutcome | (() => Promise<DeliverOutcome>), triesLeft = 5) {
  const deliver = vi.fn(typeof outcome === "function" ? outcome : async () => outcome);
  const onDelivered = vi.fn();
  const onChanged = vi.fn();
  render(
    <PinEntry triesLeft={triesLeft} vendorName="Ada's Closet" buyerName="Tunde" deliver={deliver} onDelivered={onDelivered} onChanged={onChanged} />,
  );
  return { deliver, onDelivered, onChanged };
}

const box = () => screen.getByRole("textbox", { name: /Customer’s PIN/ }) as HTMLInputElement;
const type = (value: string) => fireEvent.change(box(), { target: { value } });
const confirm = () => fireEvent.click(screen.getByRole("button", { name: /Confirm delivery|Checking/ }));

describe("PinEntry typing", () => {
  it("opens the number keyboard and keeps only four digits", () => {
    setup({ kind: "delivered", card: deliveredCard });
    expect(box().getAttribute("inputmode")).toBe("numeric");
    type("12 a3-4 5");
    expect(box().value).toBe("1234");
  });

  it("keeps leading zeros and sends them as typed", async () => {
    const { deliver } = setup({ kind: "delivered", card: deliveredCard });
    type("0042");
    expect(box().value).toBe("0042");
    confirm();
    await waitFor(() => expect(deliver).toHaveBeenCalledWith("0042"));
  });

  it("sends nothing until all four digits are there, and says so", async () => {
    const { deliver } = setup({ kind: "delivered", card: deliveredCard });
    type("12");
    confirm();
    await screen.findByText("Enter all 4 digits.");
    expect(deliver).not.toHaveBeenCalled();
    await vi.waitFor(() => expect(document.activeElement).toBe(box())); // focus moves in an effect, just after the element appears
  });
});

describe("PinEntry outcomes", () => {
  it("hands over the delivered card", async () => {
    const { onDelivered } = setup({ kind: "delivered", card: deliveredCard });
    type("1234");
    confirm();
    await waitFor(() => expect(onDelivered).toHaveBeenCalledWith(deliveredCard));
  });

  it("after a wrong PIN, says how many tries are left, clears the box and focuses it", async () => {
    setup({ kind: "wrong", triesLeft: 3 });
    type("1234");
    confirm();
    await screen.findByText("That PIN is not correct. 3 tries left.");
    expect(box().value).toBe("");
    await vi.waitFor(() => expect(document.activeElement).toBe(box())); // focus moves in an effect, just after the element appears
    // The notice says it, so the line under the box is not repeated; typing again brings that line back.
    expect(screen.getAllByText(/3 tries left/)).toHaveLength(1);
    type("5");
    expect(screen.getByText("3 tries left.")).toBeTruthy();
    expect(screen.queryByText("That PIN is not correct. 3 tries left.")).toBeNull();
  });

  it("keeps the box focused while checking, so the phone keyboard stays up", async () => {
    let finish: (o: DeliverOutcome) => void = () => {};
    setup(() => new Promise<DeliverOutcome>((resolve) => (finish = resolve)));
    type("1234");
    (document.activeElement as HTMLElement | null)?.blur();
    confirm();
    await screen.findByRole("button", { name: "Checking…" });
    await vi.waitFor(() => expect(document.activeElement).toBe(box())); // focus moves in an effect, just after the element appears
    await act(async () => finish({ kind: "wrong", triesLeft: 4 }));
    await vi.waitFor(() => expect(document.activeElement).toBe(box())); // focus moves in an effect, just after the element appears
  });

  it("makes the last tries stand out", () => {
    setup({ kind: "locked" }, 1);
    expect(screen.getByText("1 try left.").className).toContain("text-stop");
    cleanup();
    setup({ kind: "locked" }, 4);
    expect(screen.getByText("4 tries left.").className).not.toContain("text-stop");
  });

  it("says '1 try left' in the singular", async () => {
    setup({ kind: "wrong", triesLeft: 1 });
    type("1234");
    confirm();
    await screen.findByText("That PIN is not correct. 1 try left.");
  });

  it("locks when the last try is wrong, and when the server says locked", async () => {
    setup({ kind: "wrong", triesLeft: 0 });
    type("1234");
    confirm();
    await screen.findByText("PIN locked. Ask Ada's Closet to confirm the delivery.");
    expect(screen.queryByRole("textbox")).toBeNull();
    cleanup();
    setup({ kind: "locked" });
    type("1234");
    confirm();
    await screen.findByText(/PIN locked/);
  });

  it("starts locked when the card says no tries are left", () => {
    setup({ kind: "locked" }, 0);
    expect(screen.getByText(/PIN locked/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Confirm delivery" })).toBeNull();
  });

  it("starts with the tries the card says are left", () => {
    setup({ kind: "locked" }, 2);
    expect(screen.getAllByText("2 tries left.").length).toBeGreaterThan(0);
  });

  it("never shows success when the network fails: it says not yet recorded and keeps the PIN", async () => {
    const { onDelivered } = setup({ kind: "not-recorded", message: DELIVER_MESSAGES.offline });
    type("1234");
    confirm();
    await screen.findByText(DELIVER_MESSAGES.offline);
    expect(onDelivered).not.toHaveBeenCalled();
    expect(box().value).toBe("1234");
    expect(screen.getByRole("button", { name: "Confirm delivery" })).toBeTruthy();
  });

  it("can be tried again after a failure", async () => {
    const answers: DeliverOutcome[] = [
      { kind: "not-recorded", message: DELIVER_MESSAGES.timeout },
      { kind: "delivered", card: deliveredCard },
    ];
    const { deliver, onDelivered } = setup(async () => answers.shift() as DeliverOutcome);
    type("1234");
    confirm();
    await screen.findByText(DELIVER_MESSAGES.timeout);
    confirm();
    await waitFor(() => expect(onDelivered).toHaveBeenCalled());
    expect(deliver).toHaveBeenCalledTimes(2);
    expect(deliver).toHaveBeenNthCalledWith(2, "1234");
  });

  it("asks for a fresh look when the pass changed", async () => {
    const { onChanged } = setup({ kind: "changed" });
    type("1234");
    confirm();
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
  });

  it("sends once when the button is pressed twice or the form is submitted again, and ignores typing meanwhile", async () => {
    let finish: (o: DeliverOutcome) => void = () => {};
    const { deliver } = setup(() => new Promise<DeliverOutcome>((resolve) => (finish = resolve)));
    type("1234");
    confirm();
    confirm();
    fireEvent.submit(box().form as HTMLFormElement); // the Enter key submits the form without the button
    await screen.findByRole("button", { name: "Checking…" });
    expect(deliver).toHaveBeenCalledTimes(1);
    type("5678"); // the box is not read-only (that would close the phone keyboard), but typing is ignored
    expect(box().value).toBe("1234");
    await vi.waitFor(() => expect(document.activeElement).toBe(box())); // focus moves in an effect, just after the element appears
    await act(async () => finish({ kind: "wrong", triesLeft: 4 }));
    expect(screen.getByRole("button", { name: "Confirm delivery" })).toBeTruthy();
  });
});

describe("the PIN block on the rider pass", () => {
  const show = (over: Partial<RiderCard>, rerender?: boolean) => {
    const element = (c: RiderCard) => (
      <RiderPass card={c} deliver={async () => ({ kind: "changed" })} onCard={() => {}} onChanged={() => {}} />
    );
    const view = render(element(card(over)));
    return rerender ? { view, element } : { view, element };
  };
  const hasPin = () => screen.queryByRole("heading", { name: "Customer’s PIN" }) !== null;

  it("shows only on a confirmed pass, including when the time is over", () => {
    show({});
    expect(hasPin()).toBe(true);
    cleanup();
    show({ serverNow: START + 7200 });
    expect(hasPin()).toBe(true);
    for (const status of ["AWAITING_BUYER", "RESCHEDULE_REQUESTED", "DELIVERED", "CANCELLED"] as const) {
      cleanup();
      show({ status });
      expect(hasPin(), status).toBe(false);
    }
  });

  it("comes before the customer's number on a go, and after it when the rider should call first", () => {
    const order = () => {
      const pin = screen.getByRole("heading", { name: "Customer’s PIN" });
      const call = screen.getByRole("link", { name: "Call Tunde" });
      return pin.compareDocumentPosition(call) & Node.DOCUMENT_POSITION_FOLLOWING ? "pin first" : "call first";
    };
    show({});
    expect(order()).toBe("pin first");
    cleanup();
    show({ serverNow: START + 7200 });
    expect(order()).toBe("call first");
  });

  it("keeps the digits when the pass is refreshed under the rider", () => {
    const { view, element } = show({});
    fireEvent.change(box(), { target: { value: "4821" } });
    view.rerender(element(card({ version: 3, serverNow: START - 3000 })));
    expect(box().value).toBe("4821");
  });

  it("locks when the card says no tries are left", () => {
    show({ pinTriesLeft: 0 });
    expect(screen.getByText("PIN locked. Ask Ada's Closet to confirm the delivery.")).toBeTruthy();
  });
});
