// Runs after `next build`. A static export has inline scripts and no per-request
// nonces, so we hash every inline script and allow exactly those hashes.
// The policy replaces the placeholder line in out/_headers as a real header (a <meta> tag
// cannot carry frame-ancestors).
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const CSP_PLACEHOLDER = "__CSP__";
const INLINE_SCRIPT = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;

export function inlineScriptHashes(html) {
  const hashes = [];
  for (const [, attrs, body] of html.matchAll(INLINE_SCRIPT)) {
    if (/\ssrc\s*=/i.test(attrs)) continue; // external file: allowed by 'self'
    if (/\stype\s*=\s*["']?application\/(ld\+)?json/i.test(attrs)) continue; // data, never run
    if (body.trim() === "") continue;
    hashes.push(`'sha256-${createHash("sha256").update(body, "utf8").digest("base64")}'`);
  }
  return hashes;
}

export function buildCsp(hashes) {
  const unique = [...new Set(hashes)].sort();
  return [
    "default-src 'none'",
    `script-src 'self' ${unique.join(" ")}`.trim(),
    "style-src 'self'",
    "style-src-attr 'unsafe-inline'", // the Barrier arm sets its angle with a style attribute
    "img-src 'self' data:",
    "font-src 'self'",
    "connect-src 'self'",
    "manifest-src 'self'",
    "base-uri 'none'",
    "form-action 'none'",
    "frame-ancestors 'none'",
    "object-src 'none'",
  ].join("; ");
}

function htmlFiles(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? htmlFiles(join(dir, e.name)) : e.name.endsWith(".html") ? [join(dir, e.name)] : [],
  );
}

export function writeCsp(outDir) {
  const hashes = htmlFiles(outDir).flatMap((f) => inlineScriptHashes(readFileSync(f, "utf8")));
  const csp = buildCsp(hashes);
  const headersPath = join(outDir, "_headers");
  const template = readFileSync(headersPath, "utf8");
  const line = `Content-Security-Policy: ${CSP_PLACEHOLDER}`;
  if (template.split(line).length !== 2) {
    throw new Error(`${headersPath} must contain exactly one "${line}" line`);
  }
  // One policy for every path: the 404 page is served on any unknown URL, so it
  // must allow the same scripts as the others. The line sits in the shared /* block.
  writeFileSync(headersPath, template.replace(line, () => `Content-Security-Policy: ${csp}`));
  return { files: htmlFiles(outDir).length, hashes: new Set(hashes).size, length: csp.length };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const r = writeCsp(process.argv[2] ?? "out");
  console.log(`CSP written: ${r.hashes} script hashes from ${r.files} pages`);
}
