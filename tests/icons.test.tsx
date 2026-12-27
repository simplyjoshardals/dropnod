import type { ComponentType } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import * as Phosphor from "@phosphor-icons/react/dist/ssr";
import { describe, expect, it } from "vitest";
import { USED } from "@/scripts/icons.mjs";

type Icon = ComponentType<Record<string, unknown>>;
const cases = Object.entries(USED as Record<string, string[]>).flatMap(([name, weights]) => weights.map((weight) => [name, weight]));

describe("the app's own copies of the icons", () => {
  it.each(cases)("%s %s draws exactly what Phosphor draws", async (name, weight) => {
    const ours = (await import(`../components/icons/${name}Icon.tsx`)) as Record<string, Icon>;
    const Ours = ours[`${name}Icon`];
    const Theirs = (Phosphor as unknown as Record<string, Icon>)[`${name}Icon`];
    const props = { weight, size: 26, "aria-hidden": "true", className: "shrink-0" };
    expect(renderToStaticMarkup(<Ours {...props} />)).toBe(renderToStaticMarkup(<Theirs {...props} />));
  });
});
