import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { budgetFor, measure, scriptsOf } from "@/scripts/size.mjs";

let out: string;
beforeEach(() => {
  out = mkdtempSync(join(tmpdir(), "size-"));
});
afterEach(() => {
  rmSync(out, { recursive: true, force: true });
});

const put = (path: string, text: string) => {
  mkdirSync(dirname(join(out, path)), { recursive: true });
  writeFileSync(join(out, path), text);
};

describe("the size check", () => {
  it("gives the pages that carry the app 180 KB and every other page 150", () => {
    expect(["/new/", "/v/", "/c/", "/r/"].map(budgetFor)).toEqual([180, 180, 180, 180]);
    expect(["/", "/privacy/", "/guides/stop-wasted-trips/", "/404.html"].map(budgetFor)).toEqual([150, 150, 150, 150]);
  });

  it("counts each script once and leaves out the ones only old browsers load", () => {
    const html = '<script src="/a.js" async=""></script><script src="/a.js"></script><script src="/old.js" noModule=""></script><script>inline()</script>';
    expect(scriptsOf(html)).toEqual(["/a.js"]);
  });

  it("adds up the compressed scripts of every page", () => {
    put("a.js", "const a = 1;".repeat(500));
    put("index.html", '<script src="/a.js"></script>');
    put("v/index.html", '<script src="/a.js"></script>');
    const pages = measure(out);
    expect(pages.map((p) => [p.page, p.budget])).toEqual([["/", 150], ["/v/", 180]]);
    expect(pages[0].kb).toBeGreaterThan(0);
    expect(pages[0].kb).toBeLessThan(1);
    expect(pages[1].kb).toBe(pages[0].kb);
  });
});
