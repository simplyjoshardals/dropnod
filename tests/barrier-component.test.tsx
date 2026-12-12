import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Barrier } from "@/components/Barrier";

describe("Barrier", () => {
  it("is hidden from screen readers in every state", () => {
    for (const state of ["down", "lifting", "up"] as const) {
      const html = renderToString(<Barrier state={state} />);
      expect(html).toContain('aria-hidden="true"');
      expect(html).toContain(`data-state="${state}"`);
    }
  });

  it("is level when down and raised 9 degrees otherwise", () => {
    expect(renderToString(<Barrier state="down" />)).toContain("rotate(0deg)");
    expect(renderToString(<Barrier state="lifting" />)).toContain("rotate(-9deg)");
    expect(renderToString(<Barrier state="up" />)).toContain("rotate(-9deg)");
  });

  it("turns the movement off for reduced motion", () => {
    expect(renderToString(<Barrier state="up" />)).toContain("motion-reduce:transition-none");
  });
});
