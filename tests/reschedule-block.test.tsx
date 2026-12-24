// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CustomerPass } from "@/components/CustomerPass";
import { CHECK_MESSAGE, RescheduleBlock } from "@/components/RescheduleBlock";
import { RESCHEDULE_MESSAGES, type RescheduleDetails, type RescheduleOutcome } from "@/lib/client/reschedule";
import type { CustomerCard } from "@/shared/card";
import { availableWindows, lagosMidnight } from "@/shared/lagos";

const START = Date.UTC(2026, 11, 15, 13, 0, 0) / 1000;
const NOW = START - 3600; // 1PM in Lagos on 15 December, an hour before the pass's own window starts
const DAY = 86400;
const TODAY = lagosMidnight(NOW);
const TOMORROW_WINDOWS = availableWindows(TODAY + DAY, NOW);
const TODAY_WINDOWS = availableWindows(TODAY, NOW);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW * 1000);
});
afterEach(() => {
  vi.useRealTimers();
  cleanup();
});

const card = (over: Partial<CustomerCard> = {}): CustomerCard =>
  ({
    role: "c", passNo: "ky3f", status: "AWAITING_BUYER", version: 2, item: "sneakers",
    vendorName: "Ada's Closet", vendorPhone: "2348031234567", buyerName: "Tunde",
    windowStart: START, windowEnd: START + 7200, serverNow: NOW, rider: null,
    landmark: null, gateCode: null, instruction: null, lat: null, lng: null,
    deliveryPin: "4821", reschedule: null, ...over,
  }) as CustomerCard;
const asked = (over: Partial<CustomerCard> = {}) =>
  card({ status: "RESCHEDULE_REQUESTED", version: 3, reschedule: { windowStart: TOMORROW_WINDOWS[0], note: null }, ...over });

function setup(outcome?: RescheduleOutcome | Promise<RescheduleOutcome>) {
  const request = vi.fn<(version: number, details: RescheduleDetails) => Promise<RescheduleOutcome>>(
    async () => outcome ?? { kind: "done", card: asked() },
  );
  const onCard = vi.fn();
  const onAsked = vi.fn();
  const onReload = vi.fn();
  const onClose = vi.fn();
  render(<RescheduleBlock card={card()} request={request} onCard={onCard} onAsked={onAsked} onReload={onReload} onClose={onClose} />);
  return { request, onCard, onAsked, onReload, onClose };
}

const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const dayButton = (name: RegExp) => screen.getByRole("radio", { name });
const timeButtons = () => within(screen.getByRole("group", { name: "Which time?" })).getAllByRole("radio");
const note = () => screen.getByRole("textbox", { name: /^Message for Ada's Closet/ });
const typeNote = (value: string) => fireEvent.change(note(), { target: { value } });

describe("RescheduleBlock: the form", () => {
  it("opens with nothing chosen, says who will answer, and takes focus", () => {
    setup();
    expect(screen.getByRole("heading", { name: "Ask for a new time" })).toBeTruthy();
    expect(screen.getByText("Choose a new time, write a note, or both. Ada's Closet will answer.")).toBeTruthy();
    expect(timeButtons().every((b) => !(b as HTMLInputElement).checked)).toBe(true);
    expect((note() as HTMLInputElement).value).toBe("");
    expect(document.activeElement?.id).toBe("reschedule");
    expect(screen.getByRole("button", { name: "Send request" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Go back" })).toBeTruthy();
  });

  it("offers today's windows that have not ended, and tomorrow's all of them", () => {
    setup();
    expect(timeButtons()).toHaveLength(TODAY_WINDOWS.length);
    fireEvent.click(dayButton(/Tomorrow/));
    expect(timeButtons()).toHaveLength(TOMORROW_WINDOWS.length);
  });

  it("starts on tomorrow when no time is left today", () => {
    vi.setSystemTime((TODAY + 21 * 3600) * 1000); // 9PM
    setup();
    expect((dayButton(/Tomorrow/) as HTMLInputElement).checked).toBe(true);
    expect(timeButtons()).toHaveLength(6);
  });

  it("asks for a date on Other day, and says to pick one to see the times", () => {
    setup();
    fireEvent.click(dayButton(/Other day/));
    expect(screen.getByText("Pick a date")).toBeTruthy();
    expect(screen.getByText("Pick a date to see the times.")).toBeTruthy();
  });

  it("sends the chosen time with the note", async () => {
    const { request, onAsked, onCard } = setup();
    fireEvent.click(dayButton(/Tomorrow/));
    fireEvent.click(timeButtons()[2]);
    typeNote("  after the church service ");
    press("Send request");
    await vi.waitFor(() => expect(onAsked).toHaveBeenCalledOnce());
    expect(request).toHaveBeenCalledWith(2, { windowStart: TOMORROW_WINDOWS[2], note: "  after the church service " });
    expect(onCard).toHaveBeenCalledWith(asked());
  });

  it("sends a time alone, and a note alone", async () => {
    const { request } = setup();
    fireEvent.click(timeButtons()[0]);
    press("Send request");
    await vi.waitFor(() => expect(request).toHaveBeenCalledTimes(1));
    expect(request.mock.calls[0][1]).toEqual({ windowStart: TODAY_WINDOWS[0], note: "" });
    typeNote("any time next week");
    fireEvent.click(dayButton(/Tomorrow/)); // changing the day drops the time
    press("Send request");
    await vi.waitFor(() => expect(request).toHaveBeenCalledTimes(2));
    expect(request.mock.calls[1][1]).toEqual({ windowStart: null, note: "any time next week" });
  });

  it("drops the chosen time when the day changes, so a time that is not shown is never sent", async () => {
    const { request } = setup();
    fireEvent.click(timeButtons()[0]);
    expect((timeButtons()[0] as HTMLInputElement).checked).toBe(true);
    fireEvent.click(dayButton(/Tomorrow/));
    expect(timeButtons().every((b) => !(b as HTMLInputElement).checked)).toBe(true);
    typeNote("x");
    press("Send request");
    await vi.waitFor(() => expect(request).toHaveBeenCalledOnce());
    expect(request.mock.calls[0][1].windowStart).toBeNull();
  });

  it("goes back without asking", () => {
    const { request, onClose } = setup();
    typeNote("something");
    press("Go back");
    expect(onClose).toHaveBeenCalledOnce();
    expect(request).not.toHaveBeenCalled();
  });
});

describe("RescheduleBlock: when it does not work", () => {
  it("says to pick a time or write a note, under the time buttons, and moves to them", async () => {
    setup({ kind: "invalid", fields: { windowStart: "Pick a new time or write a note." } });
    press("Send request");
    const message = await screen.findByText("Pick a new time or write a note.");
    const group = screen.getByRole("group", { name: "Which time?" });
    expect(group.getAttribute("aria-describedby")).toBe(message.id);
    await vi.waitFor(() => expect(timeButtons()).toContain(document.activeElement));
  });

  it("puts a note error under the note box, moves to it, and clears it as they type", async () => {
    setup({ kind: "invalid", fields: { note: "Use 200 characters or fewer." } });
    typeNote("x");
    press("Send request");
    await screen.findByText("Use 200 characters or fewer.");
    expect(note().getAttribute("aria-invalid")).toBe("true");
    await vi.waitFor(() => expect(document.activeElement).toBe(note()));
    typeNote("shorter");
    expect(screen.queryByText("Use 200 characters or fewer.")).toBeNull();
    expect(note().getAttribute("aria-invalid")).toBeNull();
  });

  it("says check your request when the server refuses something no box is to blame for", async () => {
    setup({ kind: "invalid", fields: { version: "Reload the page." } });
    typeNote("x");
    press("Send request");
    expect((await screen.findByRole("alert")).textContent).toContain(CHECK_MESSAGE);
  });

  it("keeps the time and the note when the network fails, and says nothing was sent", async () => {
    const { onAsked } = setup({ kind: "failed", message: RESCHEDULE_MESSAGES.offline });
    fireEvent.click(timeButtons()[1]);
    typeNote("after 4pm");
    press("Send request");
    expect((await screen.findByRole("alert")).textContent).toContain(RESCHEDULE_MESSAGES.offline);
    expect((timeButtons()[1] as HTMLInputElement).checked).toBe(true);
    expect((note() as HTMLInputElement).value).toBe("after 4pm");
    expect((screen.getByRole("button", { name: "Send request" }) as HTMLButtonElement).disabled).toBe(false);
    expect(onAsked).not.toHaveBeenCalled();
  });

  it("takes the fresh card when the pass changed, and keeps what was typed", async () => {
    const newer = card({ status: "CONFIRMED", version: 5 });
    const { onCard, onAsked } = setup({ kind: "changed", card: newer });
    typeNote("after 4pm");
    press("Send request");
    expect((await screen.findByRole("alert")).textContent).toContain(RESCHEDULE_MESSAGES.changed);
    expect(onCard).toHaveBeenCalledWith(newer);
    expect((note() as HTMLInputElement).value).toBe("after 4pm");
    expect(onAsked).not.toHaveBeenCalled();
  });

  it("loads the real state when a request is no longer possible", async () => {
    const { onReload, onCard, onAsked } = setup({ kind: "reload" });
    typeNote("x");
    press("Send request");
    await vi.waitFor(() => expect(onReload).toHaveBeenCalledOnce());
    expect(onCard).not.toHaveBeenCalled();
    expect(onAsked).not.toHaveBeenCalled();
  });

  it("shows Sending… and ignores a second send while the first is on its way", async () => {
    let finish: (outcome: RescheduleOutcome) => void = () => {};
    const { request } = setup(new Promise<RescheduleOutcome>((resolve) => (finish = resolve)));
    typeNote("after 4pm");
    fireEvent.click(screen.getByRole("button", { name: "Send request" }));
    const busy = await screen.findByRole("button", { name: "Sending…" });
    expect((busy as HTMLButtonElement).disabled).toBe(true);
    expect(busy.getAttribute("aria-busy")).toBe("true");
    expect((screen.getByRole("button", { name: "Go back" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.submit(busy.closest("form") as HTMLFormElement);
    expect(request).toHaveBeenCalledOnce();
    finish({ kind: "done", card: asked() });
  });
});

describe("CustomerPass and the new-time button", () => {
  /** Holds the card the way the screen does, so a saved request replaces the card on screen. */
  function show(start: Partial<CustomerCard> = {}, outcome?: RescheduleOutcome) {
    const requestTime = vi.fn<(version: number, details: RescheduleDetails) => Promise<RescheduleOutcome>>(
      async () => outcome ?? { kind: "done", card: asked() },
    );
    function Screen() {
      const [current, setCurrent] = useState(card(start));
      return (
        <CustomerPass
          card={current}
          confirm={async () => ({ kind: "reload" })}
          saveDetails={async () => ({ kind: "reload" })}
          requestTime={requestTime}
          onCard={setCurrent}
          onReload={() => {}}
        />
      );
    }
    render(<Screen />);
    return { requestTime };
  }
  const button = () => screen.queryByRole("button", { name: "I need a new time" });
  const OVER = { serverNow: START + 7200 + 60 };

  it("sits under Yes while the pass is awaiting", () => {
    show();
    const yes = screen.getByRole("button", { name: "Yes, I can receive it" });
    expect(yes.compareDocumentPosition(button() as HTMLElement) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("is also there once the customer has confirmed, under the directions, with the PIN still shown", () => {
    show({ status: "CONFIRMED" });
    expect(button()).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Your delivery PIN" })).toBeTruthy();
    const directions = screen.getByRole("heading", { name: "Where should the rider stop?" });
    expect(directions.compareDocumentPosition(button() as HTMLElement) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("is not offered once the time has passed, after a request, or when the pass is finished", () => {
    for (const over of [
      { ...OVER },
      { status: "CONFIRMED", ...OVER },
      { status: "RESCHEDULE_REQUESTED", reschedule: { windowStart: null, note: "later" } },
      { status: "DELIVERED" },
      { status: "CANCELLED" },
    ] as Partial<CustomerCard>[]) {
      show(over);
      expect(button(), JSON.stringify(over)).toBeNull();
      cleanup();
    }
  });

  it("opens the form in place of the Yes block, and Go back brings Yes back", () => {
    show();
    fireEvent.click(button() as HTMLElement);
    expect(screen.getByRole("heading", { name: "Ask for a new time" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Yes, I can receive it" })).toBeNull();
    press("Go back");
    expect(screen.getByRole("button", { name: "Yes, I can receive it" })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Ask for a new time" })).toBeNull();
  });

  it("keeps the PIN on screen while the form is open on a confirmed pass", () => {
    show({ status: "CONFIRMED" });
    fireEvent.click(button() as HTMLElement);
    expect(screen.getByRole("heading", { name: "Ask for a new time" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Your delivery PIN" })).toBeTruthy();
    expect(button()).toBeNull();
  });

  it("after a saved request shows the waiting pass, moves focus to its heading and announces it", async () => {
    const { requestTime } = show();
    fireEvent.click(button() as HTMLElement);
    fireEvent.click(timeButtons()[0]);
    press("Send request");
    const heading = await screen.findByRole("heading", { name: "New time requested" });
    await vi.waitFor(() => expect(document.activeElement).toBe(heading)); // focus moves in an effect, just after the element appears
    expect(screen.getByRole("status").textContent).toBe("Request sent. Ada's Closet will answer.");
    expect(requestTime).toHaveBeenCalledWith(2, { windowStart: TODAY_WINDOWS[0], note: "" });
    expect(screen.getByText("Waiting for Ada's Closet to answer.")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Time you asked for" })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Ask for a new time" })).toBeNull();
    expect(button()).toBeNull();
  });
});
