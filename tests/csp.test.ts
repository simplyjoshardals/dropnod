import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { buildCsp, inlineScriptHashes } from "@/scripts/csp.mjs";

const hash = (s: string) => `'sha256-${createHash("sha256").update(s).digest("base64")}'`;

describe("inlineScriptHashes", () => {
  it("hashes inline scripts exactly, including whitespace", () => {
    const body = ' self.__next_f.push([1,"a"]) ';
    expect(inlineScriptHashes(`<script id="x">${body}</script>`)).toEqual([hash(body)]);
  });

  it("skips external, empty and JSON scripts", () => {
    const html =
      '<script src="/a.js" async></script><script></script><script type="application/json">{}</script>';
    expect(inlineScriptHashes(html)).toEqual([]);
  });
});

describe("buildCsp", () => {
  const csp = buildCsp([hash("a"), hash("a"), hash("b")]);

  it("allows only self and the hashes for scripts, each hash once", () => {
    const script = csp.split("; ").find((d: string) => d.startsWith("script-src"))!;
    expect(script).not.toContain("unsafe-inline");
    expect(script).not.toContain("unsafe-eval");
    expect(script.match(/sha256-/g)).toHaveLength(2);
  });

  it("blocks framing, plugins, base changes and form posts", () => {
    for (const d of ["frame-ancestors 'none'", "object-src 'none'", "base-uri 'none'", "form-action 'none'", "default-src 'none'"]) {
      expect(csp).toContain(d);
    }
  });
});
