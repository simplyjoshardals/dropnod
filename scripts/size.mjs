// Fails if a page's first-load JavaScript is over its budget (REQUIREMENTS, DECISIONS 059). Run after `yarn build`.
// It counts what the page's HTML asks for, compressed with Brotli at level 4, which came within 1 KB of what the
// live site sent for five pages (25 December 2026).
import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { brotliCompressSync, constants } from "node:zlib";

/** KB, compressed. Making a pass and the three pass pages carry the app itself; every other page only reads. */
export const APP_PAGES = ["/new/", "/v/", "/c/", "/r/"];
export const budgetFor = (page) => (APP_PAGES.includes(page) ? 180 : 150);

/** The scripts a page loads at first. `noModule` ones are for old browsers only and are never sent to current ones. */
export function scriptsOf(html) {
  const tags = html.match(/<script\b[^>]*>/g) ?? [];
  const sources = tags.filter((tag) => !/\bnomodule\b/i.test(tag)).map((tag) => /\bsrc="(\/[^"]+\.js)"/.exec(tag)?.[1]);
  return [...new Set(sources.filter(Boolean))];
}

export function measure(dir) {
  const sizes = new Map();
  const sizeOf = (src) => {
    if (!sizes.has(src)) {
      const file = readFileSync(join(dir, src));
      sizes.set(src, brotliCompressSync(file, { params: { [constants.BROTLI_PARAM_QUALITY]: 4 } }).length);
    }
    return sizes.get(src);
  };
  return readdirSync(dir, { recursive: true, encoding: "utf8" })
    .filter((file) => file.endsWith("index.html") || file === "404.html")
    .map((file) => {
      const path = relative(dir, join(dir, file)).split(sep).join("/");
      const page = `/${path.replace(/index\.html$/, "")}`;
      const kb = scriptsOf(readFileSync(join(dir, file), "utf8")).reduce((sum, src) => sum + sizeOf(src), 0) / 1024;
      return { page, kb, budget: budgetFor(page) };
    })
    .sort((a, b) => a.page.localeCompare(b.page));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const pages = measure(process.argv[2] ?? "out");
  for (const { page, kb, budget } of pages) {
    // A page with no scripts means the build changed shape and nothing was measured, which must not pass.
    const note = kb === 0 ? "NOTHING MEASURED" : kb > budget ? "OVER" : "ok";
    console.log(`${note.padEnd(5)} ${kb.toFixed(1).padStart(6)} KB of ${budget}  ${page}`);
    if (note !== "ok") process.exitCode = 1;
  }
  if (pages.length === 0) {
    console.log("No pages found. Run `yarn build` first.");
    process.exitCode = 1;
  }
}
