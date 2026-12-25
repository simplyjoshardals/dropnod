// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";
import { NewPass } from "@/app/new/NewPass";
import Home from "@/app/page";
import Privacy from "@/app/privacy/page";

afterEach(cleanup);

describe("/privacy", () => {
  it("is all there without scripts: deletion times, database history, contact and the right to complain", () => {
    const html = document.createElement("div");
    html.innerHTML = renderToString(<Privacy />);
    const text = html.textContent ?? "";
    for (const line of [
      "stops working 3 days after",
      "taps on “Make your own delivery pass”",
      "used to limit how many passes can be made",
      "never lasts more than 21 days",
      "recovered for up to 7 more days",
      "Stop contacting me",
      "practicepips@gmail.com",
      "Nigeria Data Protection Commission",
    ]) {
      expect(text).toContain(line);
    }
    expect(html.querySelector('a[href="mailto:practicepips@gmail.com"]')).toBeTruthy();
  });

  it("is linked from the home page", () => {
    render(<Home />);
    expect(screen.getByRole("link", { name: "Privacy" }).getAttribute("href")).toMatch(/^\/privacy\/?$/);
  });

  it("is linked beside the opt-in, in a new tab so the form is not lost", () => {
    render(<NewPass />);
    const a = screen.getByRole("link", { name: "Privacy (opens in a new tab)" });
    expect(a.getAttribute("href")).toBe("/privacy/");
    expect(a.getAttribute("target")).toBe("_blank");
  });
});
