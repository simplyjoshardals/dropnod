// @vitest-environment jsdom
// Keyboard and screen reader users keep their place: closing a dialog or backing out of a form puts focus on the
// button that opened it (T7.3).
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { AnswerBlock, ChangeTimeBlock } from "@/components/AnswerBlock";
import { CustomerPass } from "@/components/CustomerPass";
import { Dialog } from "@/components/Dialog";
import { RiderBlock } from "@/components/RiderBlock";
import type { CustomerCard, VendorCard } from "@/shared/card";
import "./helpers/dialog";

afterEach(cleanup);

const START = 1_798_117_200;
const vendor = {
  role: "v", passNo: "ky3f", status: "AWAITING_BUYER", version: 2, item: "sneakers", vendorName: "Ada's Closet",
  vendorPhone: "2348030000001", buyerName: "Tunde Bello", buyerPhone: "2348050000002", buyerSeenAt: null,
  windowStart: START, windowEnd: START + 7200, serverNow: START - 3600, rider: { name: "Musa Ali", phone: "2349010000003" },
  landmark: null, gateCode: null, instruction: null, lat: null, lng: null, reschedule: null, pinLocked: false,
  delivered: null, contactOptIn: false, links: { vendor: "/v/#a", customer: "/c/#b", rider: "/r/#c" },
} as VendorCard;
const customer: CustomerCard = {
  role: "c", passNo: "ky3f", status: "AWAITING_BUYER", version: 2, item: "sneakers", vendorName: "Ada's Closet",
  vendorPhone: "2348030000001", buyerName: "Tunde Bello", windowStart: START, windowEnd: START + 7200,
  serverNow: START - 3600, rider: null, landmark: null, gateCode: null, instruction: null, lat: null, lng: null,
  deliveryPin: "0042", reschedule: null,
};

const never = () => new Promise<never>(() => {});
const answers = { approve: never, decline: never, move: never };
const wiring = { answers, onFollow: () => {}, onOpen: () => {}, onReload: () => {} };

const button = (name: string) => screen.getByRole("button", { name });
/** What a keyboard does: focus the button, then press it. */
const press = (name: string) => {
  button(name).focus();
  fireEvent.click(button(name));
};
const openAndBackOut = (opener: string, back: string) => {
  press(opener);
  expect(screen.queryByRole("button", { name: back })).toBeTruthy();
  press(back);
  expect(document.activeElement).toBe(button(opener));
};

describe("focus returns to the button that was used", () => {
  it("after a dialog closes", () => {
    function Screen() {
      const [open, setOpen] = useState(false);
      return (
        <>
          <button type="button" onClick={() => setOpen(true)}>Cancel delivery</button>
          {open && (
            <Dialog title="Cancel?" onClose={() => setOpen(false)}>
              <button type="button" onClick={() => setOpen(false)} data-autofocus>Keep delivery</button>
            </Dialog>
          )}
        </>
      );
    }
    render(<Screen />);
    openAndBackOut("Cancel delivery", "Keep delivery");
  });

  it("after backing out of the rider form, twice in a row", () => {
    render(<RiderBlock card={vendor} links={{ customer: "b", rider: "c", vendor: "a" }} save={never} onCard={() => {}} onReload={() => {}} />);
    openAndBackOut("Change rider", "Keep Musa");
    openAndBackOut("Change rider", "Keep Musa");
  });

  it("after backing out of “Change time”", () => {
    render(<ChangeTimeBlock card={vendor} {...wiring}>{(change) => <div>{change}</div>}</ChangeTimeBlock>);
    openAndBackOut("Change time", "Go back");
  });

  it("after backing out of “Set another time”", () => {
    const asked = { ...vendor, status: "RESCHEDULE_REQUESTED", reschedule: { windowStart: START + 86400, note: null } } as VendorCard;
    render(<AnswerBlock card={asked} {...wiring} />);
    openAndBackOut("Set another time", "Go back");
  });

  it("after the customer backs out of “I need a new time”", () => {
    render(<CustomerPass card={customer} confirm={never} saveDetails={never} requestTime={never} onCard={() => {}} onReload={() => {}} />);
    openAndBackOut("I need a new time", "Go back");
  });

  it("but the button does not take focus when the screen is first shown", () => {
    render(<CustomerPass card={customer} confirm={never} saveDetails={never} requestTime={never} onCard={() => {}} onReload={() => {}} />);
    expect(document.activeElement).toBe(document.body);
  });
});
