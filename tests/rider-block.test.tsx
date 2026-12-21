// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CHECK_MESSAGE, RiderBlock } from "@/components/RiderBlock";
import { RIDER_MESSAGES, type RiderDetails, type RiderOutcome } from "@/lib/client/rider";
import type { VendorCard } from "@/shared/card";

afterEach(cleanup);

const START = Date.UTC(2026, 11, 15, 13, 0, 0) / 1000;
const MUSA = { name: "Musa Bello", phone: "2349011112222" };
const KOLA = { name: "Kola Ade", phone: "2348023334444" };
const card = (over: Partial<VendorCard> = {}): VendorCard =>
  ({
    role: "v", passNo: "ky3f", status: "CONFIRMED", version: 2, item: "sneakers", vendorName: "Ada's Closet",
    vendorPhone: "2348031234567", buyerName: "Tunde Bello", buyerPhone: "2348051234567", buyerSeenAt: null,
    windowStart: START, windowEnd: START + 7200, serverNow: START - 3600, rider: MUSA,
    landmark: null, gateCode: null, instruction: null, lat: null, lng: null, reschedule: null, pinLocked: false,
    delivered: null, contactOptIn: false, links: { vendor: "/v/#mine", customer: "/c/#cust", rider: "/r/#r1" }, ...over,
  }) as VendorCard;
const links = { customer: "https://x.test/c/#cust", rider: "https://x.test/r/#r2", vendor: "https://x.test/v/#mine" };

/** Holds the card the way the screen does, so a saved card replaces the one on screen. */
function setup(start: Partial<VendorCard> = {}, outcome?: RiderOutcome | Promise<RiderOutcome>) {
  const save = vi.fn<(rider: RiderDetails) => Promise<RiderOutcome>>(async () => outcome ?? { kind: "saved", card: card({ rider: KOLA, version: 3 }) });
  const onCard = vi.fn();
  const onReload = vi.fn();
  function Screen() {
    const [current, setCurrent] = useState(card(start));
    return (
      <RiderBlock
        card={current}
        links={links}
        save={save}
        onCard={(next) => {
          onCard(next);
          setCurrent(next);
        }}
        onReload={onReload}
      />
    );
  }
  render(<Screen />);
  return { save, onCard, onReload };
}

const nameBox = () => screen.getByRole("textbox", { name: "Rider’s name" });
const phoneBox = () => screen.getByRole("textbox", { name: "Rider’s number" });
const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const fill = (name: string, phone: string) => {
  fireEvent.change(nameBox(), { target: { value: name } });
  fireEvent.change(phoneBox(), { target: { value: phone } });
};

describe("RiderBlock: looking at it", () => {
  it("shows the rider with Call and a Change rider button", () => {
    setup();
    expect(screen.getByText("Musa")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Call Musa" }).getAttribute("href")).toBe("tel:+2349011112222");
    expect(screen.getByRole("button", { name: "Change rider" })).toBeTruthy();
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("says there is no rider, and offers Add rider", () => {
    setup({ rider: null });
    expect(screen.getByText("No rider added yet.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Add rider" })).toBeTruthy();
  });
});

describe("RiderBlock: the form", () => {
  it("opens with empty boxes, the name box focused, and warns who loses access", () => {
    setup();
    press("Change rider");
    expect(screen.getByRole("heading", { name: "Change rider" })).toBeTruthy();
    expect(screen.getByText("Musa loses access to this pass as soon as you save.")).toBeTruthy();
    expect((nameBox() as HTMLInputElement).value).toBe("");
    expect((phoneBox() as HTMLInputElement).value).toBe("");
    expect(document.activeElement).toBe(nameBox());
    expect(screen.getByRole("button", { name: "Replace Musa" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Keep Musa" })).toBeTruthy();
  });

  it("adding the first rider has no warning and says Save rider", () => {
    setup({ rider: null });
    press("Add rider");
    expect(screen.getByRole("heading", { name: "Add a rider" })).toBeTruthy();
    expect(screen.queryByText(/loses access/)).toBeNull();
    expect(screen.getByRole("button", { name: "Save rider" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Cancel" })).toBeTruthy();
  });

  it("goes back without saving when the vendor keeps the rider", () => {
    const { save } = setup();
    press("Change rider");
    press("Keep Musa");
    expect(screen.getByRole("link", { name: "Call Musa" })).toBeTruthy();
    expect(save).not.toHaveBeenCalled();
  });

  it("spaces the number as it is typed, and sends what is in the boxes", async () => {
    const { save } = setup();
    press("Change rider");
    fill("Kola Ade", "08023334444");
    expect((phoneBox() as HTMLInputElement).value).toBe("0802 333 4444");
    press("Replace Musa");
    await screen.findByText(/^Saved\./);
    expect(save).toHaveBeenCalledWith({ name: "Kola Ade", phone: "0802 333 4444" });
  });

  it("leaves a number that does not start with 0 exactly as typed", () => {
    setup();
    press("Change rider");
    fireEvent.change(phoneBox(), { target: { value: "+234 802 333 4444" } });
    expect((phoneBox() as HTMLInputElement).value).toBe("+234 802 333 4444");
  });
});

describe("RiderBlock: after a save", () => {
  it("shows the new rider, says old links are dead, and offers to send the new link", async () => {
    const { onCard } = setup();
    press("Change rider");
    fill("Kola Ade", "08023334444");
    press("Replace Musa");
    const status = await screen.findByRole("status");
    expect(status.textContent).toBe("Saved. Earlier rider links no longer work. Send Kola the new one.");
    expect(onCard).toHaveBeenCalledOnce();
    expect(screen.getByRole("link", { name: "Call Kola" })).toBeTruthy();
    expect(screen.queryByText("Musa")).toBeNull();
    // Focus moves to the confirmation, since the Save button is gone.
    await waitFor(() => expect(document.activeElement).toBe(status));
    // The WhatsApp button goes to the NEW rider's number, with the NEW link in the message.
    const href = screen.getByRole("link", { name: "Send to Kola" }).getAttribute("href") ?? "";
    expect(href.startsWith("https://wa.me/2348023334444?text=")).toBe(true);
    expect(decodeURIComponent(href)).toContain("https://x.test/r/#r2");
    expect(decodeURIComponent(href)).toContain("Kola");
  });

  it("works the same for the first rider on a pass", async () => {
    setup({ rider: null }, { kind: "saved", card: card({ rider: KOLA, version: 3 }) });
    press("Add rider");
    fill("Kola Ade", "08023334444");
    press("Save rider");
    await screen.findByText(/Send Kola the new one/);
    expect(screen.getByRole("link", { name: "Send to Kola" })).toBeTruthy();
  });

  it("stops offering to send once the vendor opens the form again", async () => {
    setup();
    press("Change rider");
    fill("Kola Ade", "08023334444");
    press("Replace Musa");
    await screen.findByRole("link", { name: "Send to Kola" });
    press("Change rider");
    expect(screen.queryByRole("link", { name: "Send to Kola" })).toBeNull();
    expect(screen.getByText("Kola loses access to this pass as soon as you save.")).toBeTruthy();
  });
});

describe("RiderBlock: when it does not work", () => {
  it("names the box that is wrong, moves to it, keeps the other box, and clears the error as they type", async () => {
    setup({}, { kind: "invalid", fields: { riderPhone: "Enter a Nigerian mobile number, like 0803 123 4567." } });
    press("Change rider");
    fill("Kola Ade", "12345");
    press("Replace Musa");
    await screen.findByText("Enter a Nigerian mobile number, like 0803 123 4567.");
    expect(phoneBox().getAttribute("aria-invalid")).toBe("true");
    expect(nameBox().getAttribute("aria-invalid")).toBeNull();
    await vi.waitFor(() => expect(document.activeElement).toBe(phoneBox()));
    expect((nameBox() as HTMLInputElement).value).toBe("Kola Ade");
    fireEvent.change(phoneBox(), { target: { value: "0802 333 4444" } });
    expect(screen.queryByText(/Enter a Nigerian mobile number/)).toBeNull();
    expect(phoneBox().getAttribute("aria-invalid")).toBeNull();
  });

  it("describes an error through the box, so a screen reader reads it with the label", async () => {
    setup({}, { kind: "invalid", fields: { riderName: "Required" } });
    press("Change rider");
    press("Replace Musa");
    const message = await screen.findByText("Required");
    expect(nameBox().getAttribute("aria-describedby")).toContain(message.id);
  });

  it("says check the boxes when the server refuses something no box is to blame for", async () => {
    setup({}, { kind: "invalid", fields: { _: "Send JSON." } });
    press("Change rider");
    fill("Kola Ade", "08023334444");
    press("Replace Musa");
    expect((await screen.findByRole("alert")).textContent).toContain(CHECK_MESSAGE);
  });

  it("keeps everything typed when the network fails, and says nothing was changed", async () => {
    const { onCard } = setup({}, { kind: "failed", message: RIDER_MESSAGES.offline });
    press("Change rider");
    fill("Kola Ade", "08023334444");
    press("Replace Musa");
    expect((await screen.findByRole("alert")).textContent).toContain(RIDER_MESSAGES.offline);
    expect((nameBox() as HTMLInputElement).value).toBe("Kola Ade");
    expect((phoneBox() as HTMLInputElement).value).toBe("0802 333 4444");
    expect((screen.getByRole("button", { name: "Replace Musa" }) as HTMLButtonElement).disabled).toBe(false);
    expect(onCard).not.toHaveBeenCalled();
  });

  it("takes the fresh card when the pass changed, and keeps what was typed", async () => {
    const newer = card({ rider: { name: "Bayo Ojo", phone: "2348035556666" }, version: 5 });
    const { onCard } = setup({}, { kind: "changed", card: newer });
    press("Change rider");
    fill("Kola Ade", "08023334444");
    press("Replace Musa");
    expect((await screen.findByRole("alert")).textContent).toContain(RIDER_MESSAGES.changed);
    expect(onCard).toHaveBeenCalledWith(newer);
    // The warning now names the rider the pass really has.
    expect(screen.getByText("Bayo loses access to this pass as soon as you save.")).toBeTruthy();
    expect((nameBox() as HTMLInputElement).value).toBe("Kola Ade");
    expect(screen.getByRole("button", { name: "Replace Bayo" })).toBeTruthy();
  });

  it("loads the real state when the change is no longer possible", async () => {
    const { onReload, onCard } = setup({}, { kind: "reload" });
    press("Change rider");
    fill("Kola Ade", "08023334444");
    press("Replace Musa");
    await vi.waitFor(() => expect(onReload).toHaveBeenCalledOnce());
    expect(onCard).not.toHaveBeenCalled();
  });

  it("shows Saving… and ignores a second tap while the first is on its way", async () => {
    let finish: (outcome: RiderOutcome) => void = () => {};
    const { save } = setup({}, new Promise<RiderOutcome>((resolve) => (finish = resolve)));
    press("Change rider");
    fill("Kola Ade", "08023334444");
    const submit = screen.getByRole("button", { name: "Replace Musa" });
    fireEvent.click(submit);
    const busy = await screen.findByRole("button", { name: "Saving…" });
    expect((busy as HTMLButtonElement).disabled).toBe(true);
    expect(busy.getAttribute("aria-busy")).toBe("true");
    expect((screen.getByRole("button", { name: "Keep Musa" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.submit(busy.closest("form") as HTMLFormElement);
    expect(save).toHaveBeenCalledOnce();
    finish({ kind: "saved", card: card({ rider: KOLA, version: 3 }) });
    await screen.findByText(/^Saved\./);
  });

  it("has no confirmation until a rider has been saved", () => {
    setup();
    expect(screen.queryByRole("status")).toBeNull();
    expect(screen.queryByRole("link", { name: /^Send to/ })).toBeNull();
  });

  it("puts the next step above the rider's contact, so Call does not come between", async () => {
    setup();
    press("Change rider");
    fill("Kola Ade", "08023334444");
    press("Replace Musa");
    const send = await screen.findByRole("link", { name: "Send to Kola" });
    const call = screen.getByRole("link", { name: "Call Kola" });
    expect(send.compareDocumentPosition(call) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});
