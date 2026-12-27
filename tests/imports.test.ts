import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const sources = ["app", "components", "lib", "shared", "worker"].flatMap((dir) =>
  readdirSync(dir, { recursive: true, encoding: "utf8" })
    .filter((f) => /\.tsx?$/.test(f) && !f.endsWith(".d.ts"))
    .map((f) => join(dir, f)),
);

// Both of these make every page heavier without breaking anything, so nothing else would catch them (DECISIONS 059).
describe("imports that keep the pages light", () => {
  it.each([
    ["the full zod library (use zod/mini)", /from "zod"/],
    ["Phosphor directly (use components/icons, see scripts/icons.mjs)", /from "@phosphor-icons/],
  ])("no source file imports %s", (_, pattern) => {
    expect(sources.filter((f) => pattern.test(readFileSync(f, "utf8")))).toEqual([]);
  });
});
