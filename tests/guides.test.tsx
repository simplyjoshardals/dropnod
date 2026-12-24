// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import StopWastedTrips, { metadata as trips } from "@/app/guides/stop-wasted-trips/page";
import WhatToSend, { metadata as send } from "@/app/guides/what-to-send-your-rider/page";
import Home from "@/app/page";
import { GUIDES } from "@/lib/guides";

afterEach(cleanup);

describe("the guides", () => {
  it.each([
    [WhatToSend, "What to send your rider", send, GUIDES[0].path],
    [StopWastedTrips, "Stop wasted trips", trips, GUIDES[1].path],
  ])("has its heading, one address, and a way to /new and home", (Page, heading, metadata, path) => {
    render(<Page />);
    expect(screen.getByRole("heading", { level: 1, name: heading })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Make a delivery pass" }).getAttribute("href")).toBe("/new");
    expect(screen.getByRole("link", { name: "DropNod" }).getAttribute("href")).toBe("/");
    expect(metadata.alternates?.canonical).toBe(path);
  });

  it("are linked from the home page", () => {
    render(<Home />);
    for (const guide of GUIDES) {
      expect(screen.getByRole("link", { name: guide.link }).getAttribute("href")).toMatch(guide.path.replace(/\/$/, ""));
    }
  });
});
