// Runs after `next build`. On Windows, Next.js 16 writes a page's prefetch files into folders
// (__next.new/__PAGE__.txt), but the browser asks for one file with dots (__next.new.__PAGE__.txt), so every
// prefetch is a 404 (vercel/next.js issue 92339). This gives each file its dotted name. On Linux and macOS the
// names are already right and nothing changes. Remove it once Next.js fixes the export.
import { readdirSync, renameSync, rmSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

/** Moves every file under `folder` up into `parent`, joining the folder names with dots. */
function lift(parent, folder, prefix) {
  let moved = 0;
  for (const entry of readdirSync(folder, { withFileTypes: true })) {
    const from = join(folder, entry.name);
    const name = `${prefix}.${entry.name}`;
    if (entry.isDirectory()) moved += lift(parent, from, name);
    else {
      renameSync(from, join(parent, name));
      moved += 1;
    }
  }
  return moved;
}

export function flattenPrefetch(dir) {
  let moved = 0;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const path = join(dir, entry.name);
    if (entry.name.startsWith("__next.")) {
      moved += lift(dir, path, entry.name);
      rmSync(path, { recursive: true });
    } else moved += flattenPrefetch(path);
  }
  return moved;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  console.log(`Prefetch files renamed: ${flattenPrefetch(process.argv[2] ?? "out")}`);
}
