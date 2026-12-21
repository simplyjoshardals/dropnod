// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { VendorScreen } from "@/app/v/VendorScreen";
import { savePass } from "@/lib/client/storage";
import { forgetLogbook } from "@/lib/client/useLogbook";
import type { VendorCard } from "@/shared/card";
import { lagosMidnight } from "@/shared/lagos";

const NOW = 1_797_850_800; // Mon 21 Dec 2026, 12:00 in Lagos
const START = lagosMidnight(NOW) + 14 * 3600;
const token = (name: string) => `${name}.v.signature-signature`;

const card = (name: string, extra: Partial<VendorCard> = {}) =>
  ({
    role: "v", buyerName: name, item: "shoes", status: "CONFIRMED", pinLocked: false,
    windowStart: START, windowEnd: START + 7200, serverNow: NOW, ...extra,
  }) as VendorCard;

let answers: Record<string, VendorCard | "offline" | "gone">;

function save(...names: string[]) {
  for (const name of names) {
    savePass({ vendorLink: `/v/#${token(name)}`, buyerName: name, item: "shoes", windowStart: START, createdAt: 1 });
  }
}

const rows = () => within(screen.getByRole("list")).getAllByRole("link").map((link) => link.textContent);

beforeEach(() => {
  window.location.hash = "";
  vi.stubGlobal("scrollTo", () => {});
  vi.stubGlobal("fetch", async (_path: string, init?: RequestInit) => {
    const sent = new Headers(init?.headers).get("authorization") ?? "";
    const answer = answers[sent.slice("Pass ".length).split(".")[0]] ?? "gone";
    if (answer === "offline") throw new TypeError("Failed to fetch");
    if (answer === "gone") return Response.json({ error: { code: "GONE" } }, { status: 404 });
    return Response.json(answer);
  });
});

afterEach(() => {
  cleanup();
  forgetLogbook();
  localStorage.clear();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("the logbook screen", () => {
  it("lists passes with their state, a new time first", async () => {
    save("Ada", "Bola");
    answers = { Ada: card("Ada"), Bola: card("Bola", { status: "RESCHEDULE_REQUESTED" }) };
    render(<VendorScreen />);
    await screen.findByRole("list");
    expect(rows()).toEqual([expect.stringContaining("Wants a new time"), expect.stringContaining("Expected")]);
    expect(screen.getByRole("link", { name: /Bola/ }).getAttribute("href")).toBe(`/v/#${token("Bola")}`);
    expect(screen.queryByRole("link", { name: "All deliveries" })).toBeNull();
  });

  it("offers to create a pass when there is nothing", async () => {
    render(<VendorScreen />);
    expect(await screen.findByText("Nothing going out today. Create a pass.")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Create a pass" }).getAttribute("href")).toMatch(/^\/new\/?$/);
  });

  it("says when storage is blocked, not that there is nothing", async () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("SecurityError");
    });
    render(<VendorScreen />);
    expect((await screen.findByRole("alert")).textContent).toContain("will not let DropNod read");
    expect(screen.queryByText(/Nothing going out/)).toBeNull();
  });

  it("keeps a pass it could not check, and checks again when asked", async () => {
    save("Ada", "Bola");
    answers = { Ada: card("Ada"), Bola: "offline" };
    render(<VendorScreen />);
    expect((await screen.findByRole("alert")).textContent).toContain("Network is poor.");
    expect(screen.getByRole("link", { name: /Bola/ }).textContent).toContain("Not checked");

    answers.Bola = card("Bola", { status: "CANCELLED" });
    fireEvent.click(screen.getByRole("button", { name: "Check again" }));
    await waitFor(() => expect(screen.getByRole("link", { name: /Bola/ }).textContent).toContain("Cancelled"));
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("keeps the badges when a later check fails", async () => {
    save("Ada");
    answers = { Ada: card("Ada") };
    render(<VendorScreen />);
    await screen.findByRole("list");

    answers.Ada = "offline";
    fireEvent(window, new Event("online"));
    expect((await screen.findByRole("alert")).textContent).toContain("may be out of date");
    expect(rows()).toEqual([expect.stringContaining("Expected")]);
  });

  it("says when it takes dead passes off the list", async () => {
    save("Ada");
    answers = {};
    render(<VendorScreen />);
    expect(await screen.findByText(/1 pass was taken off this list/)).toBeTruthy();
    expect(screen.queryByRole("list")).toBeNull();
  });

  it("shows the list at once, where it was, on coming back from a pass", async () => {
    save("Ada");
    answers = { Ada: card("Ada") };
    const scrollTo = vi.fn();
    vi.stubGlobal("scrollTo", scrollTo);
    render(<VendorScreen />);
    await screen.findByRole("list");

    vi.stubGlobal("scrollY", 640);
    vi.stubGlobal("fetch", () => new Promise(() => {})); // nothing answers any more
    fireEvent.click(screen.getByRole("link", { name: /Ada/ }));
    window.location.hash = `#${token("Ada")}`; // jsdom does not follow a link to another path
    fireEvent.click(await screen.findByRole("link", { name: "All deliveries" }));

    expect((await screen.findByRole("list")).textContent).toContain("Expected");
    expect(scrollTo).toHaveBeenLastCalledWith(0, 640);
  });

  it("goes back from a pass to the list", async () => {
    save("Ada");
    answers = { Ada: card("Ada") };
    window.location.hash = "#nonsense";
    render(<VendorScreen />);
    expect(screen.getByRole("heading", { name: "This link is not working" })).toBeTruthy();

    fireEvent.click(screen.getByRole("link", { name: "All deliveries" }));
    expect(await screen.findByRole("heading", { name: "Your deliveries" })).toBeTruthy();
    expect(await screen.findByRole("list")).toBeTruthy();
  });
});
