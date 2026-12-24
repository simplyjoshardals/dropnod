// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { NewPass } from "@/app/new/NewPass";
import Home from "@/app/page";
import { DRAFT_NAME_KEY } from "@/lib/client/draftName";

afterEach(() => {
  cleanup();
  sessionStorage.clear();
  localStorage.clear();
  vi.restoreAllMocks();
});

const pass = () => screen.getByRole("region", { name: "Example delivery pass" });
const nameBox = () => screen.getByRole("textbox", { name: "Try it: your customer’s name" });
const type = (value: string) => fireEvent.change(nameBox(), { target: { value } });
const customerBox = () => screen.getByRole("textbox", { name: "Customer’s name" }) as HTMLInputElement;

describe("the landing page", () => {
  it("explains itself in the server's HTML, before any script runs", () => {
    const html = document.createElement("div");
    html.innerHTML = renderToString(<Home />);
    const text = html.textContent ?? "";
    for (const line of [
      "Make sure your customer is in before your rider leaves",
      "DropNod isn’t a courier",
      "For Tunde",
      "Example",
      "Waiting for Tunde’s yes",
      "Free. No sign-up. No app to install.",
      "Fill in one short form.",
      "gets a 4-digit PIN",
      "Enters the customer’s PIN when handing over the parcel.",
    ]) {
      expect(text).toContain(line);
    }
    expect(html.querySelector('a[href^="/new"]')?.textContent).toBe("Make a delivery pass");
  });

  it("has one button to make a pass, and a way back for a vendor", () => {
    render(<Home />);
    expect(screen.getByRole("link", { name: "Make a delivery pass" }).getAttribute("href")).toMatch(/^\/new\/?$/);
    expect(screen.getByRole("link", { name: "Your deliveries" }).getAttribute("href")).toMatch(/^\/v\/?$/);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Make sure your customer is in before your rider leaves");
  });

  it("prints the first name onto the example pass as it is typed", () => {
    render(<Home />);
    type("Chioma Okeke");
    expect(within(pass()).getByText("For Chioma")).toBeTruthy();
    expect(pass().textContent).toContain("Waiting for Chioma’s yes");
  });

  it("goes back to the sample name when the box is empty or only spaces", () => {
    render(<Home />);
    type("Bola");
    type("   ");
    expect(within(pass()).getByText("For Tunde")).toBeTruthy();
    expect(sessionStorage.getItem(DRAFT_NAME_KEY)).toBeNull();
  });

  it("keeps the name when the person comes back to the page", () => {
    render(<Home />);
    type("Bola");
    cleanup();
    render(<Home />);
    expect((nameBox() as HTMLInputElement).value).toBe("Bola");
    expect(within(pass()).getByText("For Bola")).toBeTruthy();
  });

  it("closes the keyboard on Enter", () => {
    render(<Home />);
    nameBox().focus();
    fireEvent.keyDown(nameBox(), { key: "Enter" });
    expect(document.activeElement).not.toBe(nameBox());
  });

  it("still works when the browser blocks storage", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("SecurityError");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("SecurityError");
    });
    render(<Home />);
    type("Bola");
    expect(within(pass()).getByText("For Bola")).toBeTruthy();
  });
});

describe("the name carried to /new", () => {
  it("is already in the customer box, in full", () => {
    render(<Home />);
    type("Chioma Okeke");
    cleanup();
    render(<NewPass />);
    expect(customerBox().value).toBe("Chioma Okeke");
  });

  it("leaves the box empty when nothing was tried", () => {
    render(<NewPass />);
    expect(customerBox().value).toBe("");
  });

  it("is forgotten once the pass is made", async () => {
    vi.stubGlobal("scrollTo", () => {});
    vi.stubGlobal("fetch", async () =>
      Response.json({
        buyerName: "Chioma Okeke",
        vendorName: "Ada",
        item: "shoes",
        windowStart: 2_000_000_000,
        windowEnd: 2_000_007_200,
        links: { customer: "/c/#a.c.sig", rider: "/r/#a.r.sig", vendor: "/v/#a.v.sig" },
        rider: null,
      }),
    );
    render(<Home />);
    type("Chioma Okeke");
    cleanup();
    render(<NewPass />);
    const fill = (label: string, value: string) => fireEvent.change(screen.getByRole("textbox", { name: label }), { target: { value } });
    fill("Your business name", "Ada");
    fill("Your WhatsApp number", "08031234567");
    fill("What are you sending?", "shoes");
    fireEvent.click(within(screen.getByRole("group", { name: "Which time?" })).getAllByRole("radio")[0]);
    fireEvent.click(screen.getByRole("button", { name: "Create pass" }));
    expect(await screen.findByRole("button", { name: "Create another pass" })).toBeTruthy();
    expect(sessionStorage.getItem(DRAFT_NAME_KEY)).toBeNull();
  });
});
