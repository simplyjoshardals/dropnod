// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import "./helpers/dialog";
import { VendorPass, vendorVerdict } from "@/components/VendorPass";
import { ANSWER_MESSAGES, type AnswerOutcome, type VendorAnswers } from "@/lib/client/vendorAnswer";
import type { VendorCloses } from "@/lib/client/vendorClose";
import type { VendorCard } from "@/shared/card";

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
const noAnswers: VendorAnswers = {
  approve: async () => ({ kind: "reload" }),
  decline: async () => ({ kind: "reload" }),
  move: async () => ({ kind: "reload" }),
};
const noCloses: VendorCloses = {
  cancel: async () => ({ kind: "reload" }),
  deliverNoPin: async () => ({ kind: "reload" }),
  remove: async () => ({ kind: "reload" }),
};
const show = (over: Partial<VendorCard> = {}) =>
  render(
    <VendorPass
      card={card(over)}
      links={links}
      saveRider={async () => ({ kind: "reload" })}
      answers={noAnswers}
      closes={noCloses}
      refreshed={0}
      onCard={() => {}}
      onDeleted={() => {}}
      onReload={() => {}}
    />,
  );
const word = (over: Partial<VendorCard>) => {
  const v = vendorVerdict(card(over));
  return `${v.word}/${v.tone}`;
};

describe("vendorVerdict", () => {
  it("names every status", () => {
    expect(word({ status: "AWAITING_BUYER" })).toBe("No reply/wait");
    expect(word({ status: "CONFIRMED" })).toBe("Confirmed/go");
    expect(word({ status: "RESCHEDULE_REQUESTED" })).toBe("Wants a new time/wait");
    expect(word({ status: "DELIVERED", delivered: { at: START, via: "PIN", reason: null } })).toBe("Delivered/go");
    expect(word({ status: "CANCELLED" })).toBe("Cancelled/stop");
  });

  it("says when the time is over, for a pass nobody answered and for a confirmed one", () => {
    expect(word({ status: "AWAITING_BUYER", serverNow: START + 7200 })).toBe("Time passed/wait");
    expect(word({ serverNow: START + 7200 })).toBe("Time passed/wait");
  });

  it("flags a locked PIN above everything else, naming the rider", () => {
    expect(word({ pinLocked: true })).toBe("PIN locked/stop");
    expect(word({ pinLocked: true, serverNow: START + 7200 })).toBe("PIN locked/stop");
    expect(vendorVerdict(card({ pinLocked: true })).line).toBe("Musa used all 5 tries. Only you can mark it delivered or cancel it.");
    expect(vendorVerdict(card({ pinLocked: true, rider: null })).line).toContain("The rider used all 5 tries");
  });

  it("labels a delivery closed without the PIN, with its reason", () => {
    const v = vendorVerdict(
      card({ status: "DELIVERED", delivered: { at: START, via: "NO_PIN", reason: "Left with security" } }),
    );
    expect(v.word).toBe("Delivered without PIN");
    expect(v.line).toContain("Reason: Left with security.");
  });
});

describe("VendorPass", () => {
  it("shows whether the customer opened their link", () => {
    show();
    expect(screen.getByText("Tunde has not opened the link.")).toBeTruthy();
    cleanup();
    show({ buyerSeenAt: START - 7200 });
    expect(screen.getByText("Opened today, 12:00PM.")).toBeTruthy();
  });

  it("does not talk about the link once the delivery is over", () => {
    show({ status: "CANCELLED" });
    expect(screen.queryByText("Tunde has not opened the link.")).toBeNull();
    cleanup();
    show({ status: "DELIVERED", delivered: { at: START, via: "PIN", reason: null }, buyerSeenAt: START - 7200 });
    expect(screen.queryByText(/Opened/)).toBeNull();
  });

  it("starts the day with a capital in the header's small line", () => {
    show();
    expect(screen.getByText("sneakers for Tunde Bello · Today, 2PM to 4PM")).toBeTruthy();
  });

  it("says the time once in the header: in the reason when it is over, otherwise under it", () => {
    for (const over of [{}, { status: "AWAITING_BUYER" }, { serverNow: START + 7200 }, { pinLocked: true }] as Partial<VendorCard>[]) {
      show(over);
      expect(screen.getAllByText(/2PM to 4PM/), JSON.stringify(over)).toHaveLength(1);
      cleanup();
    }
  });

  it("still says the time on a locked pass after the time is over, since its reason line does not", () => {
    show({ pinLocked: true, serverNow: START + 7200 });
    expect(screen.getByText(/sneakers for Tunde Bello · .*2PM to 4PM/)).toBeTruthy();
  });

  it("does not repeat the numbers under the send buttons, which the pass already shows", () => {
    show();
    expect(screen.queryByText(/Opens WhatsApp with/)).toBeNull();
    cleanup();
    show({ buyerPhone: null, rider: null });
    expect(screen.getByText("Choose the customer in WhatsApp.")).toBeTruthy();
  });

  it("has a Call button for the customer and the rider, and copes with no customer number", () => {
    show();
    expect(screen.getByRole("link", { name: "Call Tunde" }).getAttribute("href")).toBe("tel:+2348051234567");
    expect(screen.getByRole("link", { name: "Call Musa" }).getAttribute("href")).toBe("tel:+2349011112222");
    cleanup();
    show({ buyerPhone: null, rider: null });
    expect(screen.queryByRole("link", { name: /^Call/ })).toBeNull();
    expect(screen.getByText("No rider added yet.")).toBeTruthy();
    expect(screen.getByText("Tunde has not opened the link.")).toBeTruthy();
  });

  it("shows the directions the customer gave, a map link only with a pin, or says there are none", () => {
    show({ landmark: "Blue gate", gateCode: "B-2291", instruction: "Ring twice.", lat: 6.5, lng: 3.3 });
    expect(screen.getByText("Blue gate")).toBeTruthy();
    expect(screen.getByText("B-2291")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Open map" }).getAttribute("href")).toContain("destination=6.5,3.3");
    cleanup();
    show({ landmark: "Blue gate" });
    expect(screen.queryByRole("link", { name: "Open map" })).toBeNull();
    cleanup();
    show();
    expect(screen.getByText("Tunde has not added directions yet.")).toBeTruthy();
  });

  it("shows the new time the customer asked for, and what it replaces", () => {
    show({ status: "RESCHEDULE_REQUESTED", reschedule: { windowStart: START + 86400, note: "I will be at work." } });
    const block = screen.getByRole("heading", { name: "Time they asked for" }).closest("section") as HTMLElement;
    // The day and the time are kept whole, so a narrow screen breaks between them, never inside the time.
    expect(within(block).getByText("Tomorrow,")).toBeTruthy();
    expect(within(block).getByText("2PM to 4PM")).toBeTruthy();
    expect(within(block).getByText("I will be at work.")).toBeTruthy();
    expect(within(block).getByText("It was set for today, 2PM to 4PM.")).toBeTruthy();
  });

  it("offers to send the links again only while the pass is open", () => {
    for (const status of ["AWAITING_BUYER", "CONFIRMED", "RESCHEDULE_REQUESTED"] as const) {
      show({ status });
      expect(screen.getByRole("heading", { name: "Send the links again" }), status).toBeTruthy();
      cleanup();
    }
    for (const status of ["DELIVERED", "CANCELLED"] as const) {
      show({ status, delivered: status === "DELIVERED" ? { at: START, via: "PIN", reason: null } : null });
      expect(screen.queryByRole("heading", { name: "Send the links again" }), status).toBeNull();
      expect(screen.queryByRole("heading", { name: "Where the rider stops" }), status).toBeNull();
      cleanup();
    }
  });

  it("sends the customer's and the rider's links by WhatsApp, to their numbers, without a 'save my link' button", () => {
    show();
    const customer = screen.getByRole("link", { name: "Send to customer" }).getAttribute("href") ?? "";
    expect(customer.startsWith("https://wa.me/2348051234567?text=")).toBe(true);
    expect(decodeURIComponent(customer)).toContain("https://x.test/c/#cust");
    const rider = screen.getByRole("link", { name: "Send to rider" }).getAttribute("href") ?? "";
    expect(rider.startsWith("https://wa.me/2349011112222?text=")).toBe(true);
    expect(decodeURIComponent(rider)).toContain("https://x.test/r/#ride");
    expect(screen.queryByRole("link", { name: "Save my link" })).toBeNull();
    // The links to copy are still there, including the vendor's own.
    expect(screen.getByText("Your private link. Keep it safe.")).toBeTruthy();
  });

  it("lets the vendor choose the rider in WhatsApp when none was added", () => {
    show({ rider: null });
    const rider = screen.getByRole("link", { name: "Send to rider" }).getAttribute("href") ?? "";
    expect(rider.startsWith("https://wa.me/?text=")).toBe(true);
  });

  it("offers to add a rider when there is none, and to change the rider when there is one", () => {
    show({ rider: null });
    expect(screen.getByRole("button", { name: "Add rider" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Change rider" })).toBeNull();
    cleanup();
    show();
    expect(screen.getByRole("button", { name: "Change rider" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Add rider" })).toBeNull();
  });

  it("does not let the rider change once the pass is delivered or cancelled", () => {
    for (const status of ["DELIVERED", "CANCELLED"] as const) {
      show({ status, delivered: status === "DELIVERED" ? { at: START, via: "PIN", reason: null } : null });
      expect(screen.queryByRole("button", { name: /rider/i }), status).toBeNull();
      cleanup();
    }
  });

  it("lets the rider be changed on a locked pass, and on one waiting for a new time", () => {
    for (const over of [{ pinLocked: true }, { status: "RESCHEDULE_REQUESTED" }, { status: "AWAITING_BUYER" }] as Partial<VendorCard>[]) {
      show(over);
      expect(screen.getByRole("button", { name: "Change rider" }), JSON.stringify(over)).toBeTruthy();
      cleanup();
    }
  });
});

describe("VendorPass: answering a new time and changing the time", () => {
  const asked = { status: "RESCHEDULE_REQUESTED", reschedule: { windowStart: START + 86400, note: null } } as const;
  const buttons = () => screen.queryAllByRole("button").map((b) => b.textContent);
  const change = () => screen.getByRole("button", { name: "Change time" });

  it("shows the three answers under the time they asked for, and no Change time", () => {
    show(asked);
    expect(screen.getByRole("heading", { name: "Time they asked for" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Approve this time" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Set another time" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Keep the old time" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Change time" })).toBeNull();
  });

  it("has no Approve for a request that holds only a note", () => {
    show({ status: "RESCHEDULE_REQUESTED", reschedule: { windowStart: null, note: "later please" } });
    expect(screen.queryByRole("button", { name: "Approve this time" })).toBeNull();
    expect(screen.getByRole("button", { name: "Keep the old time" })).toBeTruthy();
  });

  it("offers Change time on an open pass with no request, and nothing to answer", () => {
    for (const over of [{ status: "AWAITING_BUYER" }, { status: "CONFIRMED" }, { status: "CONFIRMED", pinLocked: true }] as Partial<VendorCard>[]) {
      show(over);
      expect(buttons(), JSON.stringify(over)).toContain("Change time");
      expect(screen.queryByRole("button", { name: "Approve this time" })).toBeNull();
      expect(screen.queryByRole("heading", { name: "Time they asked for" })).toBeNull();
      cleanup();
    }
  });

  it("offers neither on a pass that is over", () => {
    show({ status: "CANCELLED" });
    expect(buttons()).not.toContain("Change time");
    cleanup();
    show({ status: "DELIVERED", delivered: { at: START, via: "PIN", reason: null } });
    expect(buttons()).not.toContain("Change time");
    expect(screen.queryByRole("button", { name: "Approve this time" })).toBeNull();
  });

  it("puts Change time in the customer's block, after Call, and before the rider", () => {
    show();
    const call = screen.getByRole("link", { name: "Call Tunde" });
    const change = screen.getByRole("button", { name: "Change time" });
    const rider = screen.getByRole("link", { name: "Call Musa" });
    expect(call.compareDocumentPosition(change) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(change.compareDocumentPosition(rider) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // It is in the same block as the customer: nothing but that block's own content is between them.
    expect(change.closest("section")).toBe(call.closest("section"));
  });

  it("puts Change time in the customer's block when there is no number to call", () => {
    show({ buyerPhone: null });
    const name = screen.getByRole("heading", { name: /Tunde/ });
    expect(change().closest("section")).toBe(name.closest("section"));
  });

  /** The screen's own job: keep the card in state, so the answer's new card replaces the one on screen. */
  function Screen({ start, approve, refreshed = 0 }: { start: Partial<VendorCard>; approve?: () => Promise<AnswerOutcome>; refreshed?: number }) {
    const [current, setCurrent] = useState(card(start));
    const answers: VendorAnswers = { ...noAnswers, approve: approve ?? noAnswers.approve };
    return <VendorPass card={current} links={links} saveRider={async () => ({ kind: "reload" })} answers={answers} closes={noCloses} refreshed={refreshed} onCard={setCurrent} onDeleted={() => {}} onReload={() => {}} />;
  }

  it("after an answer, puts telling the customer first, and drops it when a form opens", async () => {
    const approved = card({ status: "CONFIRMED", version: 4, windowStart: START + 86400, windowEnd: START + 86400 + 7200, reschedule: null });
    render(<Screen start={asked} approve={async () => ({ kind: "saved", card: approved })} />);
    fireEvent.click(screen.getByRole("button", { name: "Approve this time" }));
    const send = await screen.findByRole("link", { name: "Send to Tunde" });
    const status = screen.getByRole("status");
    expect(status.textContent).toContain("Tunde is confirmed for tomorrow");
    await vi.waitFor(() => expect(document.activeElement).toBe(status)); // focus moves in an effect, just after the element appears
    // The request is gone, the answers are gone, the next step is above the customer's contact.
    expect(screen.queryByRole("button", { name: "Approve this time" })).toBeNull();
    expect(screen.queryByRole("heading", { name: "Time they asked for" })).toBeNull();
    expect(send.compareDocumentPosition(screen.getByRole("link", { name: "Call Tunde" })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Change time" }));
    expect(screen.queryByRole("link", { name: "Send to Tunde" })).toBeNull();
    expect(screen.getByRole("heading", { name: "Set another time" })).toBeTruthy();
  });

  it("says the pass changed, and shows the newer pass, when an answer did not go through", async () => {
    const newer = card({ status: "AWAITING_BUYER", version: 6, reschedule: null });
    render(<Screen start={asked} approve={async () => ({ kind: "changed", card: newer })} />);
    fireEvent.click(screen.getByRole("button", { name: "Approve this time" }));
    expect((await screen.findByRole("alert")).textContent).toContain(ANSWER_MESSAGES.changed);
    expect(screen.queryByRole("heading", { name: "Time they asked for" })).toBeNull();
    expect(screen.getByRole("button", { name: "Change time" })).toBeTruthy();
    expect(screen.queryByRole("link", { name: /^Send to Tunde/ })).toBeNull();
  });

  it("hides the next step if the pass ends meanwhile", async () => {
    const cancelled = card({ status: "CANCELLED", version: 5, reschedule: null });
    const approve = vi.fn(async (): Promise<AnswerOutcome> => ({ kind: "saved", card: cancelled }));
    render(<Screen start={asked} approve={approve} />);
    fireEvent.click(screen.getByRole("button", { name: "Approve this time" }));
    await vi.waitFor(() => expect(approve).toHaveBeenCalledOnce());
    expect(screen.queryByRole("link", { name: "Send to Tunde" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Change time" })).toBeNull();
  });
});

describe("VendorPass: the next step after an answer does not outlive what it says", () => {
  const asked = { status: "RESCHEDULE_REQUESTED", reschedule: { windowStart: START + 86400, note: null } } as const;
  const approved = card({ status: "CONFIRMED", version: 4, windowStart: START + 86400, windowEnd: START + 86400 + 7200, reschedule: null });

  function Screen({ refreshed, approve }: { refreshed: number; approve: () => Promise<AnswerOutcome> }) {
    const [current, setCurrent] = useState(card(asked));
    const answers: VendorAnswers = { approve, decline: async () => ({ kind: "reload" }), move: async () => ({ kind: "reload" }) };
    return <VendorPass card={current} links={links} saveRider={async () => ({ kind: "reload" })} answers={answers} closes={noCloses} refreshed={refreshed} onCard={setCurrent} onDeleted={() => {}} onReload={() => {}} />;
  }
  const saved = async (): Promise<AnswerOutcome> => ({ kind: "saved", card: approved });

  it("leaves when the pass is read from the server again, and does not come back", async () => {
    const { rerender } = render(<Screen refreshed={0} approve={saved} />);
    fireEvent.click(screen.getByRole("button", { name: "Approve this time" }));
    await screen.findByRole("link", { name: "Send to Tunde" });
    rerender(<Screen refreshed={1} approve={saved} />);
    expect(screen.queryByRole("link", { name: "Send to Tunde" })).toBeNull();
    expect(screen.queryByRole("status")).toBeNull();
    // The pass itself is still the one that was saved.
    expect(screen.getByRole("link", { name: "Call Tunde" })).toBeTruthy();
    rerender(<Screen refreshed={1} approve={saved} />);
    expect(screen.queryByRole("link", { name: "Send to Tunde" })).toBeNull();
  });

  it("stays while the pass has not been read again", async () => {
    const { rerender } = render(<Screen refreshed={3} approve={saved} />);
    fireEvent.click(screen.getByRole("button", { name: "Approve this time" }));
    await screen.findByRole("link", { name: "Send to Tunde" });
    rerender(<Screen refreshed={3} approve={saved} />);
    expect(screen.getByRole("link", { name: "Send to Tunde" })).toBeTruthy();
  });

  it("is only dropped by a read that comes after it: an answer after a read shows again", async () => {
    const { rerender } = render(<Screen refreshed={0} approve={saved} />);
    rerender(<Screen refreshed={2} approve={saved} />); // the page was read twice before the vendor answered
    fireEvent.click(screen.getByRole("button", { name: "Approve this time" }));
    expect(await screen.findByRole("link", { name: "Send to Tunde" })).toBeTruthy();
  });

  it("drops the “pass changed” notice the same way", async () => {
    const changed = async (): Promise<AnswerOutcome> => ({ kind: "changed", card: card({ status: "AWAITING_BUYER", version: 6, reschedule: null }) });
    const { rerender } = render(<Screen refreshed={0} approve={changed} />);
    fireEvent.click(screen.getByRole("button", { name: "Approve this time" }));
    await screen.findByRole("alert");
    rerender(<Screen refreshed={1} approve={changed} />);
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
