import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { flattenPrefetch } from "@/scripts/flatten-prefetch.mjs";

let out: string;
beforeEach(() => {
  out = mkdtempSync(join(tmpdir(), "out-"));
});
afterEach(() => {
  rmSync(out, { recursive: true, force: true });
});

const put = (path: string) => {
  mkdirSync(dirname(join(out, path)), { recursive: true });
  writeFileSync(join(out, path), path);
};
const files = () =>
  readdirSync(out, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile())
    .map((e) => join(e.parentPath, e.name).slice(out.length + 1).replaceAll("\\", "/"))
    .sort();

describe("flattenPrefetch", () => {
  it("gives the files a Windows build nests in folders the dotted names the browser asks for", () => {
    put("new/__next.new/__PAGE__.txt");
    put("guides/stop-wasted-trips/__next.guides/stop-wasted-trips/__PAGE__.txt");
    put("new/__next._tree.txt");
    put("new/index.html");
    expect(flattenPrefetch(out)).toBe(2);
    expect(files()).toEqual([
      "guides/stop-wasted-trips/__next.guides.stop-wasted-trips.__PAGE__.txt",
      "new/__next._tree.txt",
      "new/__next.new.__PAGE__.txt",
      "new/index.html",
    ]);
    expect(readFileSync(join(out, "new/__next.new.__PAGE__.txt"), "utf8")).toBe("new/__next.new/__PAGE__.txt");
  });

  it("changes nothing in a build that is already right", () => {
    put("new/__next.new.__PAGE__.txt");
    put("_next/static/chunks/a.js");
    expect(flattenPrefetch(out)).toBe(0);
    expect(files()).toEqual(["_next/static/chunks/a.js", "new/__next.new.__PAGE__.txt"]);
  });
});
