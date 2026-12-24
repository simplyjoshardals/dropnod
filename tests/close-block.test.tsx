// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PassDeleted } from "@/components/PassDeleted";
import { VendorPass } from "@/components/VendorPass";
import { ANSWER_MESSAGES, type AnswerOutcome, type VendorAnswers } from "@/lib/client/vendorAnswer";
import type { DeleteOutcome, VendorCloses } from "@/lib/client/vendorClose";
import { NO_PIN_REASON_MESSAGE } from "@/shared/schemas";
import type { VendorCard } from "@/shared/card";
import "./helpers/dialog";

afterEach(cleanup);

const START = Date.UTC(2026, 11, 15, 13, 0, 0) / 1000; // 2PM in Lagos
const links = { customer: "https://x.test/c/#cust", rider: "https://x.test/r/#ride", vendor: "https://x.test/v/#mine" };
const card = (over: Partial<VendorCard> = {}): VendorCard =>
  ({
    role: "v", passNo: "ky3f", status: "CONFIRMED", version: 2, item: "sneakers", vendorName: "Ada's Closet",
    vendorPhone: "2348031234567", buyerName: "Tunde Bello", buyerPhone: "2348051234567", buyerSeenAt: null,
    windowStart: START, windowEnd: START + 7200, serverNow: START - 3600, rider: { name: "Musa Bello", phone: "2349011112222" },
    landmark: null, gateCode: null, instruction: null, lat: null, lng: null, reschedule: null, pinLocked: false,
    delivered: null, contactOptIn: false, links: { vendor: "/v/#mine", customer: "/c/#cust", rider: "/r/#ride" }, ...over,
  }) as VendorCard;
const cancelled = (over: Partial<VendorCard> = {}) => card({ status: "CANCELLED", version: 3, ...over });
const closedNoPin = (reason = "Left with security") =>
  card({ status: "DELIVERED", version: 3, delivered: { at: START - 1800, via: "NO_PIN", reason } });

const noAnswers: VendorAnswers = {
  approve: async () => ({ kind: "reload" }),
  decline: async () => ({ kind: "reload" }),
  move: async () => ({ kind: "reload" }),
};
type Cancel = VendorCloses["cancel"];
type NoPin = VendorCloses["deliverNoPin"];
type Remove = VendorCloses["remove"];

function setup(
  start: VendorCard,
  calls: { cancel?: Cancel; deliverNoPin?: NoPin; remove?: Remove } = {},
) {
  const closes = {
    cancel: vi.fn<Cancel>(calls.cancel ?? (async () => ({ kind: "saved", card: cancelled() }))),
    deliverNoPin: vi.fn<NoPin>(calls.deliverNoPin ?? (async () => ({ kind: "saved", card: closedNoPin() }))),
    remove: vi.fn<Remove>(calls.remove ?? (async () => ({ kind: "deleted" }))),
  };
  const onDeleted = vi.fn();
  const onReload = vi.fn();
  function Harness() {
    const [current, setCurrent] = useState(start);
    return (
      <VendorPass
        card={current}
        links={links}
        saveRider={async () => ({ kind: "reload" })}
        answers={noAnswers}
        closes={closes}
        refreshed={0}
        onCard={setCurrent}
        onDeleted={onDeleted}
        onReload={onReload}
      />
    );
  }
  render(<Harness />);
  return { closes, onDeleted, onReload };
}

/** A reply that the test lets through when it chooses, to look at the screen while a send is under way. */
function pending<T>() {
  let release: (value: T) => void = () => {};
  const promise = new Promise<T>((resolve) => {
    release = resolve;
  });
  return { promise, release };
}

const heading = (name: string | RegExp) => screen.getByRole("heading", { name });
const dialog = () => screen.getByRole("dialog");
const inDialog = () => within(dialog());
const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const pressIn = (name: string) => fireEvent.click(inDialog().getByRole("button", { name }));
const before = (a: HTMLElement, b: HTMLElement) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);

describe("the closing blocks", () => {
  it.each(["AWAITING_BUYER", "CONFIRMED", "RESCHEDULE_REQUESTED"] as const)("an open %s pass can be closed, cancelled or deleted", (status) => {
    setup(card({ status, reschedule: status === "RESCHEDULE_REQUESTED" ? { windowStart: START + 86400, note: null } : null }));
    expect(heading("Finish without the PIN")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Mark as delivered" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Cancel delivery" })).toBeTruthy();
    expect(heading("Delete this pass")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Delete pass" })).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it.each([
    ["delivered with the PIN", card({ status: "DELIVERED", delivered: { at: START, via: "PIN", reason: null } })],
    ["delivered without the PIN", closedNoPin()],
    ["cancelled", cancelled()],
  ])("a pass %s can only be deleted", (_name, finished) => {
    setup(finished);
    expect(screen.queryByRole("heading", { name: "Finish without the PIN" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Mark as delivered" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Cancel delivery" })).toBeNull();
    expect(screen.getByRole("button", { name: "Delete pass" })).toBeTruthy();
  });

  it("comes last on a normal pass, after Send the links again, with Delete after it", () => {
    setup(card());
    expect(before(heading("Send the links again"), heading("Finish without the PIN"))).toBe(true);
    expect(before(heading("Finish without the PIN"), heading("Delete this pass"))).toBe(true);
  });

  it("comes first, under the barrier, when the PIN is locked, and says only the vendor can close it", () => {
    setup(card({ pinLocked: true }));
    expect(before(heading("Finish without the PIN"), heading("Where the rider stops"))).toBe(true);
    expect(before(heading("Finish without the PIN"), heading("Send the links again"))).toBe(true);
    expect(screen.getByText("Mark it as delivered when you know it arrived, or cancel it.")).toBeTruthy();
    // Once only, wherever it is.
    expect(screen.getAllByRole("heading", { name: "Finish without the PIN" })).toHaveLength(1);
  });

  it("sends nothing until a dialog's own button is pressed", () => {
    const { closes } = setup(card());
    press("Cancel delivery");
    press("Keep delivery");
    press("Mark as delivered");
    pressIn("Go back");
    press("Delete pass");
    pressIn("Keep pass");
    expect(closes.cancel).not.toHaveBeenCalled();
    expect(closes.deliverNoPin).not.toHaveBeenCalled();
    expect(closes.remove).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("cancel delivery", () => {
  it("asks first, names who will see it, and starts on the safe button", () => {
    setup(card());
    press("Cancel delivery");
    expect(dialog().getAttribute("aria-labelledby")).toBeTruthy();
    expect(inDialog().getByRole("heading", { name: "Cancel this delivery?" })).toBeTruthy();
    expect(inDialog().getByText(/Tunde and Musa will see that it is cancelled/)).toBeTruthy();
    expect(inDialog().getByText(/DropNod does not message them, so tell them yourself/)).toBeTruthy();
    expect(inDialog().getByText("You cannot undo this.")).toBeTruthy();
    expect(document.activeElement).toBe(inDialog().getByRole("button", { name: "Keep delivery" }));
  });

  it("names only the customer when there is no rider", () => {
    setup(card({ rider: null }));
    press("Cancel delivery");
    expect(inDialog().getByText(/^Tunde will see that it is cancelled/)).toBeTruthy();
  });

  it("sends the card's version, then shows Cancelled and moves focus to the verdict", async () => {
    const { closes } = setup(card({ version: 7 }), { cancel: async () => ({ kind: "saved", card: cancelled({ version: 8 }) }) });
    press("Cancel delivery");
    pressIn("Yes, cancel delivery");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(closes.cancel).toHaveBeenCalledExactlyOnceWith(7);
    expect(heading("Cancelled")).toBeTruthy();
    // Focus moves in an effect, which can land a moment after the dialog is gone.
    await waitFor(() => expect(document.activeElement).toBe(heading("Cancelled")));
    expect(screen.queryByRole("button", { name: "Cancel delivery" })).toBeNull();
    expect(screen.getByRole("button", { name: "Delete pass" })).toBeTruthy();
  });

  it("while sending: says Saving…, disables both buttons, ignores a second press, Esc and a tap outside", async () => {
    const wait = pending<AnswerOutcome>();
    const { closes } = setup(card(), { cancel: () => wait.promise });
    press("Cancel delivery");
    pressIn("Yes, cancel delivery");

    const saving = inDialog().getByRole("button", { name: "Saving…" }) as HTMLButtonElement;
    expect(saving.disabled).toBe(true);
    expect(saving.getAttribute("aria-busy")).toBe("true");
    expect((inDialog().getByRole("button", { name: "Keep delivery" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(saving);
    fireEvent(dialog(), new Event("cancel", { cancelable: true }));
    fireEvent.click(dialog());
    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(closes.cancel).toHaveBeenCalledTimes(1);

    wait.release({ kind: "saved", card: cancelled() });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("keeps the dialog and says nothing was changed when the send fails, and lets them try again", async () => {
    const { closes } = setup(card(), {
      cancel: vi
        .fn<Cancel>()
        .mockResolvedValueOnce({ kind: "failed", message: ANSWER_MESSAGES.offline })
        .mockResolvedValueOnce({ kind: "saved", card: cancelled() }),
    });
    press("Cancel delivery");
    pressIn("Yes, cancel delivery");
    expect((await inDialog().findByRole("alert")).textContent).toContain("Network is poor. Nothing was changed. Try again.");
    expect((inDialog().getByRole("button", { name: "Yes, cancel delivery" }) as HTMLButtonElement).disabled).toBe(false);
    expect(screen.getByRole("dialog")).toBeTruthy();

    pressIn("Yes, cancel delivery");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(closes.cancel).toHaveBeenCalledTimes(2);
  });

  it("closes the dialog and shows the newer pass with a notice when the pass changed", async () => {
    const newer = card({ version: 3, status: "RESCHEDULE_REQUESTED", reschedule: { windowStart: START + 86400, note: "Later please" } });
    setup(card(), { cancel: async () => ({ kind: "changed", card: newer }) });
    press("Cancel delivery");
    pressIn("Yes, cancel delivery");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.getByRole("alert").textContent).toContain(ANSWER_MESSAGES.changed);
    expect(heading("Wants a new time")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Cancel delivery" })).toBeTruthy();
  });

  it("loads the real state when cancelling is no longer possible", async () => {
    const { onReload } = setup(card(), { cancel: async () => ({ kind: "reload" }) });
    press("Cancel delivery");
    pressIn("Yes, cancel delivery");
    await waitFor(() => expect(onReload).toHaveBeenCalledTimes(1));
  });

  it("closes on Esc and on a tap outside when idle, and puts nothing through", () => {
    const { closes } = setup(card());
    press("Cancel delivery");
    fireEvent(dialog(), new Event("cancel", { cancelable: true }));
    expect(screen.queryByRole("dialog")).toBeNull();
    press("Cancel delivery");
    fireEvent.click(dialog());
    expect(screen.queryByRole("dialog")).toBeNull();
    press("Cancel delivery");
    fireEvent.click(inDialog().getByText("You cannot undo this."));
    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(closes.cancel).not.toHaveBeenCalled();
  });
});

describe("mark as delivered", () => {
  const type = (text: string) => fireEvent.change(inDialog().getByRole("textbox", { name: /Why are you closing it without the PIN/ }), { target: { value: text } });

  it("asks why, says only the vendor sees it, and starts in the box", () => {
    setup(card());
    press("Mark as delivered");
    expect(inDialog().getByRole("heading", { name: "Mark as delivered?" })).toBeTruthy();
    expect(inDialog().getByText("You cannot undo this.")).toBeTruthy();
    expect(inDialog().getByText(/This pass will say “Delivered without PIN”/)).toBeTruthy();
    const box = inDialog().getByRole("textbox", { name: "Why are you closing it without the PIN?" });
    expect(box.getAttribute("aria-describedby")).toBeTruthy();
    expect(inDialog().getByText("Only you see this. Tunde sees Delivered.")).toBeTruthy();
    expect(document.activeElement).toBe(box);
  });

  it("sends the version and what was typed, then shows Delivered without PIN with the reason", async () => {
    const { closes } = setup(card({ version: 5 }), {
      deliverNoPin: async () => ({ kind: "saved", card: closedNoPin("Left with security") }),
    });
    press("Mark as delivered");
    type("Left with security");
    pressIn("Mark as delivered");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(closes.deliverNoPin).toHaveBeenCalledExactlyOnceWith(5, "Left with security");
    expect(heading("Delivered without PIN")).toBeTruthy();
    expect(screen.getByText(/Reason: Left with security\./)).toBeTruthy();
    await waitFor(() => expect(document.activeElement).toBe(heading("Delivered without PIN")));
    expect(screen.queryByRole("button", { name: "Mark as delivered" })).toBeNull();
  });

  it("submits with Enter in the box", async () => {
    const { closes } = setup(card());
    press("Mark as delivered");
    type("Customer collected it");
    fireEvent.submit(inDialog().getByRole("textbox").closest("form") as HTMLFormElement);
    await waitFor(() => expect(closes.deliverNoPin).toHaveBeenCalledTimes(1));
  });

  it("puts the server's words under the box, focuses it, and clears the words when typing", async () => {
    setup(card(), { deliverNoPin: async () => ({ kind: "invalid", fields: { reason: NO_PIN_REASON_MESSAGE } }) });
    press("Mark as delivered");
    pressIn("Mark as delivered");
    const box = await inDialog().findByRole("textbox");
    await waitFor(() => expect(box.getAttribute("aria-invalid")).toBe("true"));
    expect(inDialog().getByText(NO_PIN_REASON_MESSAGE)).toBeTruthy();
    await waitFor(() => expect(document.activeElement).toBe(box));
    expect(screen.getByRole("dialog")).toBeTruthy();

    type("x");
    expect(box.getAttribute("aria-invalid")).toBeNull();
    expect(inDialog().queryByText(NO_PIN_REASON_MESSAGE)).toBeNull();
  });

  it("keeps the dialog and the typed reason when the send fails", async () => {
    setup(card(), { deliverNoPin: async () => ({ kind: "failed", message: ANSWER_MESSAGES.timeout }) });
    press("Mark as delivered");
    type("Left with security");
    pressIn("Mark as delivered");
    expect((await inDialog().findByRole("alert")).textContent).toContain("It may not have saved");
    expect((inDialog().getByRole("textbox") as HTMLInputElement).value).toBe("Left with security");
    expect((inDialog().getByRole("button", { name: "Mark as delivered" }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("while sending: Saving…, both buttons and the box's Enter do nothing more, Esc does nothing", async () => {
    const wait = pending<AnswerOutcome>();
    const { closes } = setup(card(), { deliverNoPin: () => wait.promise });
    press("Mark as delivered");
    type("Left with security");
    pressIn("Mark as delivered");
    expect((inDialog().getByRole("button", { name: "Saving…" }) as HTMLButtonElement).disabled).toBe(true);
    expect((inDialog().getByRole("button", { name: "Go back" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.submit(inDialog().getByRole("textbox").closest("form") as HTMLFormElement);
    fireEvent(dialog(), new Event("cancel", { cancelable: true }));
    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(closes.deliverNoPin).toHaveBeenCalledTimes(1);
    wait.release({ kind: "saved", card: closedNoPin() });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("shows the newer pass with a notice when the rider's PIN closed it first", async () => {
    const byPin = card({ status: "DELIVERED", version: 3, delivered: { at: START, via: "PIN", reason: null } });
    setup(card(), { deliverNoPin: async () => ({ kind: "changed", card: byPin }) });
    press("Mark as delivered");
    type("Left with security");
    pressIn("Mark as delivered");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(heading("Delivered")).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Delivered without PIN" })).toBeNull();
  });

  it("is the solid way out on a locked pass, with a reason asked for all the same", () => {
    setup(card({ pinLocked: true }));
    press("Mark as delivered");
    expect(inDialog().getByRole("textbox", { name: /Why are you closing it without the PIN/ })).toBeTruthy();
  });
});

describe("delete pass", () => {
  it("on an open pass warns that the links stop at once without a word, and points to Cancel", () => {
    setup(card());
    press("Delete pass");
    expect(inDialog().getByRole("heading", { name: "Delete this pass?" })).toBeTruthy();
    expect(inDialog().getByText("This pass is still open.")).toBeTruthy();
    expect(inDialog().getByText(/Tunde and Musa will lose their links at once and will not be told why/)).toBeTruthy();
    expect(inDialog().getByText(/cancel it instead/)).toBeTruthy();
    expect(inDialog().getByText(/The pass and its three links are removed for good/)).toBeTruthy();
    expect(document.activeElement).toBe(inDialog().getByRole("button", { name: "Keep pass" }));
  });

  it("on a finished pass does not talk about an open delivery", () => {
    setup(cancelled());
    press("Delete pass");
    expect(inDialog().queryByText(/still open/)).toBeNull();
    expect(inDialog().getByText("You cannot undo this.")).toBeTruthy();
  });

  it("sends the card's version and tells the screen the pass is gone", async () => {
    const { closes, onDeleted } = setup(card({ version: 9 }));
    press("Delete pass");
    pressIn("Yes, delete pass");
    await waitFor(() => expect(onDeleted).toHaveBeenCalledTimes(1));
    expect(closes.remove).toHaveBeenCalledExactlyOnceWith(9);
  });

  it("while sending: Deleting…, nothing more can be pressed, Esc does nothing", async () => {
    const wait = pending<DeleteOutcome>();
    const { closes, onDeleted } = setup(card(), { remove: () => wait.promise });
    press("Delete pass");
    pressIn("Yes, delete pass");
    const deleting = inDialog().getByRole("button", { name: "Deleting…" }) as HTMLButtonElement;
    expect(deleting.disabled).toBe(true);
    expect((inDialog().getByRole("button", { name: "Keep pass" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(deleting);
    fireEvent(dialog(), new Event("cancel", { cancelable: true }));
    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(closes.remove).toHaveBeenCalledTimes(1);
    wait.release({ kind: "deleted" });
    await waitFor(() => expect(onDeleted).toHaveBeenCalledTimes(1));
  });

  it("keeps the pass and says why when the send fails", async () => {
    const { onDeleted } = setup(card(), { remove: async () => ({ kind: "failed", message: "This is taking too long. It may not have been deleted. Try again." }) });
    press("Delete pass");
    pressIn("Yes, delete pass");
    expect((await inDialog().findByRole("alert")).textContent).toContain("It may not have been deleted");
    expect(onDeleted).not.toHaveBeenCalled();
    expect((inDialog().getByRole("button", { name: "Yes, delete pass" }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("closes and shows the newer pass with a notice when it changed, and loads again when the link stopped", async () => {
    const newer = card({ version: 3, status: "RESCHEDULE_REQUESTED", reschedule: { windowStart: START + 86400, note: null } });
    const first = setup(card(), { remove: async () => ({ kind: "changed", card: newer }) });
    press("Delete pass");
    pressIn("Yes, delete pass");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(heading("Wants a new time")).toBeTruthy();
    expect(screen.getByRole("alert").textContent).toContain(ANSWER_MESSAGES.changed);
    expect(first.onDeleted).not.toHaveBeenCalled();
    cleanup();

    const second = setup(card(), { remove: async () => ({ kind: "reload" }) });
    press("Delete pass");
    pressIn("Yes, delete pass");
    await waitFor(() => expect(second.onReload).toHaveBeenCalledTimes(1));
  });
});

describe("PassDeleted", () => {
  it("says the links no longer work, and takes focus", () => {
    render(<PassDeleted />);
    expect(heading("Pass deleted")).toBeTruthy();
    expect(screen.getByText("The three links for this pass no longer work.")).toBeTruthy();
    expect(document.activeElement).toBe(heading("Pass deleted"));
  });
});
