// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CustomerPass } from "@/components/CustomerPass";
import { DirectionsBlock, EMPTY_MESSAGE, NOT_CLEARABLE_MESSAGE, NOTHING_NEW_MESSAGE } from "@/components/DirectionsBlock";
import { DETAILS_MESSAGES, type Directions, type SaveOutcome } from "@/lib/client/details";
import type { LocationReading } from "@/lib/client/location";
import type { CustomerCard } from "@/shared/card";

afterEach(cleanup);

const START = Date.UTC(2026, 11, 15, 13, 0, 0) / 1000;
const card = (over: Partial<CustomerCard> = {}): CustomerCard =>
  ({
    role: "c", passNo: "ky3f", status: "CONFIRMED", version: 2, item: "sneakers",
    vendorName: "Ada's Closet", vendorPhone: "2348031234567", buyerName: "Tunde",
    windowStart: START, windowEnd: START + 7200, serverNow: START - 3600, rider: null,
    landmark: null, gateCode: null, instruction: null, lat: null, lng: null,
    deliveryPin: "4821", reschedule: null, ...over,
  }) as CustomerCard;

function setup(over: Partial<CustomerCard> = {}, outcome?: SaveOutcome, reading?: LocationReading) {
  const save = vi.fn<(d: Directions) => Promise<SaveOutcome>>(async () => outcome ?? { kind: "saved", card: card({ landmark: "Blue gate" }) });
  const onCard = vi.fn();
  const onReload = vi.fn();
  const locate = vi.fn(async () => reading ?? ({ kind: "denied" } as LocationReading));
  render(<DirectionsBlock card={card(over)} save={save} onCard={onCard} onReload={onReload} locate={locate} />);
  return { save, onCard, onReload, locate };
}

const landmark = () => screen.getByRole("textbox", { name: "Nearest landmark" });
const type = (value: string) => fireEvent.change(landmark(), { target: { value } });
const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

describe("DirectionsBlock", () => {
  it("saves a landmark after location is refused", async () => {
    const { save, onCard } = setup();
    press("Add my location");
    await screen.findByText(/Type the landmark instead/);
    type("Blue gate");
    press("Save directions");
    await screen.findByText("Saved. Your rider will see this.");
    expect(save).toHaveBeenCalledWith({ landmark: "Blue gate", gateCode: "", instruction: "", pin: null });
    expect(onCard).toHaveBeenCalled();
  });

  it("attaches a good location", async () => {
    const { save } = setup({}, undefined, { kind: "good", lat: 6.5, lng: 3.3, accuracyM: 12 });
    press("Add my location");
    await screen.findByText("Location ready. Save to send it.");
    press("Save directions");
    await screen.findByText("Saved. Your rider will see this.");
    expect(save.mock.calls[0][0].pin).toEqual({ lat: 6.5, lng: 3.3 });
  });

  it("attaches a weak location only when told to", async () => {
    const { save } = setup({}, { kind: "empty" }, { kind: "weak", lat: 6.5, lng: 3.3, accuracyM: 300 });
    press("Add my location");
    await screen.findByText(/about 300 m/);
    press("Save directions");
    await screen.findByText(EMPTY_MESSAGE);
    expect(save.mock.calls[0][0].pin).toBeNull();
    press("Use it anyway");
    press("Save directions");
    await vi.waitFor(() => expect(save.mock.calls[1]?.[0].pin).toEqual({ lat: 6.5, lng: 3.3 }));
  });

  it("offers no way to use a location that is only a network guess", async () => {
    const { save } = setup({}, { kind: "empty" }, { kind: "too-rough", accuracyM: 50000 });
    press("Add my location");
    await screen.findByText(/about 50 km/);
    expect(screen.queryByRole("button", { name: "Use it anyway" })).toBeNull();
    press("Save directions");
    await screen.findByText(EMPTY_MESSAGE);
    expect(save.mock.calls[0][0].pin).toBeNull();
  });

  it("moves to the box with the error, opening the gate fold if it is in there", async () => {
    setup({}, { kind: "empty" });
    press("Save directions");
    await screen.findByText(EMPTY_MESSAGE);
    await vi.waitFor(() => expect(document.activeElement).toBe(landmark())); // focus moves in an effect, just after the element appears
    cleanup();
    setup({}, { kind: "invalid", fields: { gateCode: "Use 40 characters or fewer." } });
    press("Save directions");
    await screen.findByText("Use 40 characters or fewer.");
    await vi.waitFor(() => expect(document.activeElement).toBe(screen.getByRole("textbox", { name: /Gate code/ })));
    expect(document.querySelector("details")?.open).toBe(true);
  });

  it("does not ask for a landmark when a location is already saved", async () => {
    setup({ lat: 6.5, lng: 3.3 }, { kind: "empty" });
    press("Change directions");
    press("Save directions");
    await screen.findByText(NOTHING_NEW_MESSAGE);
    expect(screen.queryByText(EMPTY_MESSAGE)).toBeNull();
  });

  it("keeps what was typed when the save fails", async () => {
    setup({}, { kind: "failed", message: DETAILS_MESSAGES.offline });
    type("Blue gate");
    press("Save directions");
    await screen.findByText(DETAILS_MESSAGES.offline);
    expect(landmark()).toHaveProperty("value", "Blue gate");
  });

  it("keeps what was typed when the pass changed", async () => {
    const { onCard } = setup({}, { kind: "changed", card: card({ version: 3 }) });
    type("Blue gate");
    press("Save directions");
    await screen.findByText(DETAILS_MESSAGES.changed);
    expect(landmark()).toHaveProperty("value", "Blue gate");
    expect(onCard).toHaveBeenCalled();
  });

  it("puts a field error on its box and reloads when saving is over", async () => {
    setup({}, { kind: "invalid", fields: { landmark: "Use 200 characters or fewer." } });
    press("Save directions");
    await screen.findByText("Use 200 characters or fewer.");
    expect(landmark().getAttribute("aria-invalid")).toBe("true");
    cleanup();
    const { onReload } = setup({}, { kind: "reload" });
    press("Save directions");
    await vi.waitFor(() => expect(onReload).toHaveBeenCalled());
  });

  it("shows saved details as a summary that can be changed, not cleared", async () => {
    const { save } = setup({ landmark: "Blue gate", gateCode: "B-2291" });
    expect(screen.getByText("B-2291")).toBeTruthy();
    expect(screen.queryByRole("textbox")).toBeNull();
    press("Change directions");
    type("");
    press("Save directions");
    await screen.findByText(NOT_CLEARABLE_MESSAGE);
    expect(save).not.toHaveBeenCalled();
    press("Keep as it was");
    expect(screen.getByText("Blue gate")).toBeTruthy();
  });
});

describe("CustomerPass and directions", () => {
  const show = (over: Partial<CustomerCard>) =>
    render(
      <CustomerPass card={card(over)} confirm={async () => ({ kind: "reload" })} saveDetails={async () => ({ kind: "reload" })}
        requestTime={async () => ({ kind: "reload" })} onCard={() => {}} onReload={() => {}} />,
    );
  const asked = () => screen.queryByRole("heading", { name: "Where should the rider stop?" });

  it("asks only on a confirmed pass whose time has not passed", () => {
    show({});
    expect(asked()).toBeTruthy();
    for (const over of [
      { status: "AWAITING_BUYER" },
      { status: "RESCHEDULE_REQUESTED" },
      { status: "DELIVERED" },
      { status: "CANCELLED" },
      { serverNow: START + 7200 },
    ] as Partial<CustomerCard>[]) {
      cleanup();
      show(over);
      expect(asked()).toBeNull();
    }
  });

  it("points to the form from the top until something is saved, and keeps the address as it is", () => {
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    const cue = () => screen.queryByRole("button", { name: "Next: tell the rider where to stop" });
    window.location.hash = "#the-pass-token";
    show({});
    fireEvent.click(cue()!);
    expect(scroll).toHaveBeenCalled();
    expect(window.location.hash).toBe("#the-pass-token");
    cleanup();
    show({ landmark: "Blue gate" });
    expect(cue()).toBeNull();
  });
});
