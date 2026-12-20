// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AnswerBlock, AnswerFollowUp, ChangeTimeBlock, type Followed } from "@/components/AnswerBlock";
import { CHECK_MESSAGE } from "@/components/MoveTimeForm";
import { ANSWER_MESSAGES, type AnswerOutcome, type VendorAnswers } from "@/lib/client/vendorAnswer";
import type { VendorCard } from "@/shared/card";
import { availableWindows, formatDay, formatWindow, lagosMidnight } from "@/shared/lagos";

const START = Date.UTC(2026, 11, 15, 13, 0, 0) / 1000; // 2PM in Lagos, 15 December
const NOW = START - 3600; // 1PM
const DAY = 86400;
const TOMORROW_WINDOWS = availableWindows(lagosMidnight(NOW) + DAY, NOW);
const ASKED = TOMORROW_WINDOWS[1];

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW * 1000);
});
afterEach(() => {
  vi.useRealTimers();
  cleanup();
});

const MUSA = { name: "Musa Bello", phone: "2349011112222" };
const card = (over: Partial<VendorCard> = {}): VendorCard =>
  ({
    role: "v", passNo: "ky3f", status: "AWAITING_BUYER", version: 3, item: "sneakers", vendorName: "Ada's Closet",
    vendorPhone: "2348031234567", buyerName: "Tunde Bello", buyerPhone: "2348051234567", buyerSeenAt: null,
    windowStart: START, windowEnd: START + 7200, serverNow: NOW, rider: MUSA,
    landmark: null, gateCode: null, instruction: null, lat: null, lng: null, reschedule: null, pinLocked: false,
    delivered: null, contactOptIn: false, links: { vendor: "/v/#mine", customer: "/c/#cust", rider: "/r/#ride" }, ...over,
  }) as VendorCard;
const asking = (over: Partial<VendorCard> = {}) =>
  card({ status: "RESCHEDULE_REQUESTED", reschedule: { windowStart: ASKED, note: null }, ...over });
const noteOnly = () => asking({ reschedule: { windowStart: null, note: "Please can it be later? I will be at work." } });
const links = { customer: "https://x.test/c/#cust", rider: "https://x.test/r/#ride", vendor: "https://x.test/v/#mine" };

/** The answers, each one a spy that gives `outcome` (or the saved card of that answer). */
function setup(shown: VendorCard, outcome?: AnswerOutcome | Promise<AnswerOutcome>, where: "request" | "change" = "request") {
  const answers = {
    approve: vi.fn<VendorAnswers["approve"]>(async () => outcome ?? { kind: "saved", card: card({ status: "CONFIRMED", version: 4, windowStart: ASKED }) }),
    decline: vi.fn<VendorAnswers["decline"]>(async () => outcome ?? { kind: "saved", card: card({ version: 4 }) }),
    move: vi.fn<VendorAnswers["move"]>(async () => outcome ?? { kind: "saved", card: card({ version: 4, windowStart: TOMORROW_WINDOWS[2] }) }),
  };
  const onFollow = vi.fn();
  const onOpen = vi.fn();
  const onReload = vi.fn();
  const props = { card: shown, answers, onFollow, onOpen, onReload };
  render(
    where === "request" ? (
      <AnswerBlock {...props} />
    ) : (
      <ChangeTimeBlock {...props}>
        {(change) => (
          <section aria-label="Customer">
            <p>Tunde, your customer</p>
            {change}
          </section>
        )}
      </ChangeTimeBlock>
    ),
  );
  return { answers, onFollow, onOpen, onReload };
}

const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const button = (name: string) => screen.getByRole("button", { name }) as HTMLButtonElement;
const timeButtons = () => within(screen.getByRole("group", { name: "Which time?" })).getAllByRole("radio");
const pickTomorrow = (index: number) => {
  fireEvent.click(screen.getByRole("radio", { name: /Tomorrow/ }));
  fireEvent.click(timeButtons()[index]);
};

describe("AnswerBlock: looking at it", () => {
  it("shows the time they asked for, the old time, and the three answers", () => {
    setup(asking());
    expect(screen.getByRole("heading", { name: "Time they asked for" })).toBeTruthy();
    expect(screen.getByText(new RegExp(`^Tomorrow,$`))).toBeTruthy();
    expect(screen.getByText("It was set for today, 2PM to 4PM.")).toBeTruthy();
    const names = screen.getAllByRole("button").map((b) => b.textContent);
    expect(names).toEqual(["Approve this time", "Set another time", "Keep the old time"]);
    expect(screen.getByText("If you keep the old time, Tunde needs to say yes to it.")).toBeTruthy();
  });

  it("has no Approve when the request holds only a note, shows the note, and does not call it a time", () => {
    setup(noteOnly());
    expect(screen.queryByRole("heading", { name: "Time they asked for" })).toBeNull();
    expect(screen.getByRole("heading", { name: "Their request" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Approve this time" })).toBeNull();
    expect(screen.getByText("Please can it be later? I will be at work.")).toBeTruthy();
    expect(screen.getAllByRole("button").map((b) => b.textContent)).toEqual(["Set another time", "Keep the old time"]);
  });

  it("shows nothing when no request is waiting", () => {
    setup(card());
    expect(screen.queryByRole("heading")).toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
  });
});

describe("AnswerBlock: approving and keeping", () => {
  it("approves the time on screen with the card's version, and hands over the new card", async () => {
    const { answers, onFollow } = setup(asking());
    press("Approve this time");
    await vi.waitFor(() => expect(onFollow).toHaveBeenCalledOnce());
    expect(answers.approve).toHaveBeenCalledWith(3, ASKED);
    expect(onFollow).toHaveBeenCalledWith("approved", card({ status: "CONFIRMED", version: 4, windowStart: ASKED }));
    expect(answers.decline).not.toHaveBeenCalled();
  });

  it("keeps the old time: sends the pass's current window, and hands over the new card", async () => {
    const { answers, onFollow } = setup(asking());
    press("Keep the old time");
    await vi.waitFor(() => expect(onFollow).toHaveBeenCalledOnce());
    expect(answers.decline).toHaveBeenCalledWith(3, START);
    expect(onFollow).toHaveBeenCalledWith("kept", card({ version: 4 }));
  });

  it("keeps the old time for a note-only request", async () => {
    const { answers, onFollow } = setup(noteOnly());
    press("Keep the old time");
    await vi.waitFor(() => expect(onFollow).toHaveBeenCalledOnce());
    expect(answers.decline).toHaveBeenCalledWith(3, START);
  });

  it("shows Saving…, disables every answer, and ignores a second tap", async () => {
    let finish: (outcome: AnswerOutcome) => void = () => {};
    const { answers, onFollow } = setup(asking(), new Promise<AnswerOutcome>((resolve) => (finish = resolve)));
    fireEvent.click(button("Approve this time"));
    const busy = await screen.findByRole("button", { name: "Saving…" });
    expect(busy.getAttribute("aria-busy")).toBe("true");
    for (const b of screen.getAllByRole("button")) expect((b as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(busy);
    fireEvent.click(screen.getByRole("button", { name: "Keep the old time" }));
    expect(answers.approve).toHaveBeenCalledOnce();
    expect(answers.decline).not.toHaveBeenCalled();
    finish({ kind: "saved", card: card({ status: "CONFIRMED", version: 4 }) });
    await vi.waitFor(() => expect(onFollow).toHaveBeenCalledOnce());
  });

  it("says nothing was saved when the network fails, and leaves every answer ready to try again", async () => {
    const { onFollow } = setup(asking(), { kind: "failed", message: ANSWER_MESSAGES.offline });
    press("Approve this time");
    expect((await screen.findByRole("alert")).textContent).toContain(ANSWER_MESSAGES.offline);
    for (const b of screen.getAllByRole("button")) expect((b as HTMLButtonElement).disabled).toBe(false);
    expect(onFollow).not.toHaveBeenCalled();
    press("Approve this time"); // the notice is cleared when they try again
    await vi.waitFor(() => expect(screen.getByRole("alert").textContent).toContain(ANSWER_MESSAGES.offline));
  });

  it("shows the server's words when the time they asked for cannot be approved", async () => {
    const text = "That time has already passed. Pick a later time.";
    const { onFollow } = setup(asking(), { kind: "invalid", fields: { windowStart: text } });
    press("Approve this time");
    expect((await screen.findByRole("alert")).textContent).toContain(text);
    expect(screen.getByRole("button", { name: "Set another time" })).toBeTruthy();
    expect(onFollow).not.toHaveBeenCalled();
  });

  it("says check the time when the server refuses without saying which", async () => {
    setup(asking(), { kind: "invalid", fields: { _: "Send JSON." } });
    press("Approve this time");
    expect((await screen.findByRole("alert")).textContent).toContain(CHECK_MESSAGE);
  });

  it("hands over the newer card when the pass changed under the vendor", async () => {
    const newer = card({ status: "AWAITING_BUYER", version: 5 });
    const { onFollow } = setup(asking(), { kind: "changed", card: newer });
    press("Keep the old time");
    await vi.waitFor(() => expect(onFollow).toHaveBeenCalledWith("changed", newer));
  });

  it("loads the real state when the answer is no longer possible", async () => {
    const { onReload, onFollow } = setup(asking(), { kind: "reload" });
    press("Approve this time");
    await vi.waitFor(() => expect(onReload).toHaveBeenCalledOnce());
    expect(onFollow).not.toHaveBeenCalled();
  });
});

describe("AnswerBlock: set another time", () => {
  it("opens the form under the request, which stays on screen, warns, and takes focus", () => {
    const { onOpen } = setup(asking());
    press("Set another time");
    expect(onOpen).toHaveBeenCalledOnce();
    expect(screen.getByRole("heading", { name: "Set another time" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Time they asked for" })).toBeTruthy();
    expect(screen.getByText("Tunde will be asked to say yes to the new time.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Approve this time" })).toBeNull();
    expect(document.activeElement?.id).toBe("move-time");
    expect(timeButtons().every((b) => !(b as HTMLInputElement).checked)).toBe(true);
    expect(screen.getByRole("button", { name: "Set this time" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Go back" })).toBeTruthy();
  });

  it("goes back to the answers without saving", () => {
    const { answers } = setup(asking());
    press("Set another time");
    press("Go back");
    expect(screen.getByRole("button", { name: "Approve this time" })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Set another time" })).toBeNull();
    expect(answers.move).not.toHaveBeenCalled();
  });

  it("sets the picked time with the card's version, and hands over the new card", async () => {
    const { answers, onFollow } = setup(noteOnly());
    press("Set another time");
    pickTomorrow(2);
    press("Set this time");
    await vi.waitFor(() => expect(onFollow).toHaveBeenCalledOnce());
    expect(answers.move).toHaveBeenCalledWith(3, TOMORROW_WINDOWS[2]);
    expect(onFollow).toHaveBeenCalledWith("moved", card({ version: 4, windowStart: TOMORROW_WINDOWS[2] }));
    // The form is gone: the answers are back for the next screen to decide what to show.
    expect(screen.queryByRole("heading", { name: "Set another time" })).toBeNull();
  });

  it("asks for a time when none is picked, under the picker, and moves to it", async () => {
    const { answers } = setup(asking());
    answers.move.mockResolvedValueOnce({ kind: "invalid", fields: { windowStart: ANSWER_MESSAGES.pickATime } });
    press("Set another time");
    press("Set this time");
    expect(await screen.findByText(ANSWER_MESSAGES.pickATime)).toBeTruthy();
    expect(answers.move).toHaveBeenCalledWith(3, null);
    await vi.waitFor(() => expect(document.activeElement?.closest("fieldset")).toBeTruthy());
  });

  it("shows the server's words under the picker, keeps the pick, and clears them when the pick changes", async () => {
    const words = "This pass is too old for that time. Pick a sooner time, or make a new pass.";
    const { answers } = setup(asking());
    answers.move.mockResolvedValueOnce({ kind: "invalid", fields: { windowStart: words } });
    press("Set another time");
    pickTomorrow(1);
    press("Set this time");
    expect(await screen.findByText(words)).toBeTruthy();
    expect((timeButtons()[1] as HTMLInputElement).checked).toBe(true);
    fireEvent.click(timeButtons()[0]);
    expect(screen.queryByText(words)).toBeNull();
  });

  it("keeps the pick and says nothing was saved when the network fails", async () => {
    const { answers, onFollow } = setup(asking(), { kind: "failed", message: ANSWER_MESSAGES.offline });
    press("Set another time");
    pickTomorrow(1);
    press("Set this time");
    expect((await screen.findByRole("alert")).textContent).toContain(ANSWER_MESSAGES.offline);
    expect((timeButtons()[1] as HTMLInputElement).checked).toBe(true);
    expect(button("Set this time").disabled).toBe(false);
    expect(onFollow).not.toHaveBeenCalled();
    expect(answers.move).toHaveBeenCalledOnce();
  });

  it("shows Saving… and ignores a second send while the first is on its way", async () => {
    let finish: (outcome: AnswerOutcome) => void = () => {};
    const { answers, onFollow } = setup(asking(), new Promise<AnswerOutcome>((resolve) => (finish = resolve)));
    press("Set another time");
    pickTomorrow(0);
    fireEvent.click(button("Set this time"));
    const busy = await screen.findByRole("button", { name: "Saving…" });
    expect((busy as HTMLButtonElement).disabled).toBe(true);
    expect(button("Go back").disabled).toBe(true);
    fireEvent.submit(busy.closest("form") as HTMLFormElement);
    expect(answers.move).toHaveBeenCalledOnce();
    finish({ kind: "saved", card: card({ version: 4 }) });
    await vi.waitFor(() => expect(onFollow).toHaveBeenCalledOnce());
  });

  it("hands over the newer card when the pass changed, and loads the real state when it cannot change", async () => {
    const newer = card({ version: 6 });
    const first = setup(asking(), { kind: "changed", card: newer });
    press("Set another time");
    pickTomorrow(0);
    press("Set this time");
    await vi.waitFor(() => expect(first.onFollow).toHaveBeenCalledWith("changed", newer));
    cleanup();
    const second = setup(asking(), { kind: "reload" });
    press("Set another time");
    pickTomorrow(0);
    press("Set this time");
    await vi.waitFor(() => expect(second.onReload).toHaveBeenCalledOnce());
  });
});

describe("ChangeTimeBlock", () => {
  it("is one button inside the customer's block, with no time of its own", () => {
    setup(card(), undefined, "change");
    expect(screen.getAllByRole("button").map((b) => b.textContent)).toEqual(["Change time"]);
    expect(within(screen.getByRole("region", { name: "Customer" })).getByRole("button", { name: "Change time" })).toBeTruthy();
    expect(screen.queryByText(/2PM/)).toBeNull();
  });

  it("keeps the customer's block while the form is open, without the button, and puts the form right under it", () => {
    setup(card(), undefined, "change");
    press("Change time");
    expect(screen.getByText("Tunde, your customer")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Change time" })).toBeNull();
    const form = screen.getByRole("heading", { name: "Set another time" });
    expect(screen.getByRole("region", { name: "Customer" }).compareDocumentPosition(form) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("opens the form, and clears the last answer's next step", () => {
    const { onOpen } = setup(card({ status: "CONFIRMED" }), undefined, "change");
    press("Change time");
    expect(onOpen).toHaveBeenCalledOnce();
    expect(screen.getByRole("heading", { name: "Set another time" })).toBeTruthy();
    expect(document.activeElement?.id).toBe("move-time");
    press("Go back");
    expect(screen.getByRole("button", { name: "Change time" })).toBeTruthy();
  });

  it("closes the form when the time is saved", async () => {
    const { answers, onFollow } = setup(card(), undefined, "change");
    press("Change time");
    pickTomorrow(2);
    press("Set this time");
    await vi.waitFor(() => expect(onFollow).toHaveBeenCalledWith("moved", expect.objectContaining({ windowStart: TOMORROW_WINDOWS[2] })));
    expect(answers.move).toHaveBeenCalledWith(3, TOMORROW_WINDOWS[2]);
    expect(screen.queryByRole("heading", { name: "Set another time" })).toBeNull();
    expect(screen.getByRole("button", { name: "Change time" })).toBeTruthy();
  });
});

describe("AnswerFollowUp", () => {
  const follow = (kind: Followed["kind"]): Followed => ({ id: 1, kind }) as Followed;
  const decoded = () => decodeURIComponent(screen.getByRole("link", { name: "Send to Tunde" }).getAttribute("href") ?? "");

  it("after approving: says it is confirmed, takes focus, and offers the customer the news", () => {
    render(<AnswerFollowUp followed={follow("approved")} card={card({ status: "CONFIRMED", windowStart: ASKED })} links={links} />);
    const status = screen.getByRole("status");
    expect(status.textContent).toBe(`Saved. Tunde is confirmed for ${formatDay(ASKED, NOW)}, ${formatWindow(ASKED)}.`);
    expect(document.activeElement).toBe(status);
    expect(screen.getByRole("link", { name: "Send to Tunde" }).getAttribute("href")?.startsWith("https://wa.me/2348051234567?text=")).toBe(true);
    expect(decoded()).toContain("has said yes");
    expect(decoded()).toContain("https://x.test/c/#cust");
    // Not "nothing to send": the button right above says Send, and only the customer needs to hear this.
    expect(screen.getByText("Your rider’s link still works.")).toBeTruthy();
    expect(screen.queryByText(/nothing to send/i)).toBeNull();
  });

  it("after keeping the old time: says it stays and that the customer must say yes again", () => {
    render(<AnswerFollowUp followed={follow("kept")} card={card()} links={links} />);
    expect(screen.getByRole("status").textContent).toBe("Saved. The time stays today, 2PM to 4PM. Tunde needs to say yes to it.");
    expect(decoded()).toContain("cannot move your sneakers");
    expect(screen.getByText("Your rider’s link still works. They will see the pass is waiting for Tunde.")).toBeTruthy();
  });

  it("after setting another time: gives the new time and asks the customer to confirm it", () => {
    render(<AnswerFollowUp followed={follow("moved")} card={card({ windowStart: ASKED })} links={links} />);
    expect(screen.getByRole("status").textContent).toContain(`The new time is ${formatDay(ASKED, NOW)}, ${formatWindow(ASKED)}.`);
    expect(screen.getByRole("status").textContent).toContain("Tunde needs to say yes to it.");
    expect(decoded()).toContain("has set a new time for your sneakers");
    expect(decoded()).toContain("Please confirm here:");
  });

  it("lets the vendor choose the contact in WhatsApp when there is no customer number, and skips the rider line with no rider", () => {
    render(<AnswerFollowUp followed={follow("kept")} card={card({ buyerPhone: null, rider: null })} links={links} />);
    expect(screen.getByRole("link", { name: "Send to Tunde" }).getAttribute("href")?.startsWith("https://wa.me/?text=")).toBe(true);
    expect(screen.queryByText(/link still works/)).toBeNull();
  });

  it("says the pass changed, as an alert, when an answer did not go through", () => {
    render(<AnswerFollowUp followed={follow("changed")} card={card()} links={links} />);
    expect(screen.getByRole("alert").textContent).toContain(ANSWER_MESSAGES.changed);
    expect(screen.queryByRole("link", { name: /^Send to/ })).toBeNull();
  });
});
