// Writes components/icons/ from Phosphor, keeping only the styles the app draws. Each Phosphor icon carries all six
// of its styles to the browser; the app uses two. To add an icon or a style, edit USED, then `node scripts/icons.mjs`.
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

export const USED = {
  ArrowDown: ["bold"],
  BellSlash: ["bold"],
  BookmarkSimple: ["bold"],
  CalendarBlank: ["bold"],
  CaretDown: ["bold"],
  Check: ["bold"],
  CheckCircle: ["bold", "fill"],
  Clock: ["fill"],
  ClockClockwise: ["bold", "fill"],
  CloudSlash: ["bold"],
  Copy: ["bold"],
  Eye: ["bold"],
  Hourglass: ["bold", "fill"],
  House: ["bold"],
  HouseLine: ["bold", "fill"],
  MapPin: ["bold", "fill"],
  Motorcycle: ["bold"],
  NavigationArrow: ["bold"],
  Password: ["fill"],
  Phone: ["bold"],
  Prohibit: ["fill"],
  SealCheck: ["fill"],
  SecurityCamera: ["bold"],
  Ticket: ["bold"],
  Trash: ["bold"],
  Warning: ["fill"],
  WhatsappLogo: ["bold", "fill"],
  WifiSlash: ["bold"],
  XCircle: ["bold", "fill"],
};

const require = createRequire(import.meta.url);

/** The path strings Phosphor draws for one icon in one style. */
export async function pathsOf(name, weight) {
  const { createElement } = require("react");
  const { renderToStaticMarkup } = require("react-dom/server");
  const icons = await import("@phosphor-icons/react/dist/ssr");
  const markup = renderToStaticMarkup(createElement(icons[`${name}Icon`], { weight }));
  const inner = markup.slice(markup.indexOf(">") + 1, -"</svg>".length);
  const paths = [...inner.matchAll(/<path d="([^"]+)"><\/path>/g)].map((m) => m[1]);
  if (paths.map((d) => `<path d="${d}"></path>`).join("") !== inner) throw new Error(`${name} ${weight} is not only paths`);
  return paths;
}

async function main(root) {
  const dir = join(root, "components", "icons");
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const header = "// Written by scripts/icons.mjs from Phosphor Icons (MIT). Do not edit.\n";
  writeFileSync(join(dir, "make.tsx"), `${header}import type { SVGProps } from "react";

export type IconProps<W extends string> = Omit<SVGProps<SVGSVGElement>, "children"> & { weight: W; size: number };

/** One icon, drawn as Phosphor draws it. \`paths\` holds only the styles the app uses, so another one is a type error. */
export function makeIcon<W extends string>(paths: Record<W, readonly string[]>) {
  return function Icon({ weight, size, ...rest }: IconProps<W>) {
    return (
      <svg xmlns="http://www.w3.org/2000/svg" width={size} height={size} fill="currentColor" viewBox="0 0 256 256" {...rest}>
        {paths[weight].map((d) => (
          <path key={d} d={d} />
        ))}
      </svg>
    );
  };
}
`);
  for (const [name, weights] of Object.entries(USED)) {
    const styles = [];
    for (const weight of weights) styles.push(`  ${weight}: ${JSON.stringify(await pathsOf(name, weight))},\n`);
    writeFileSync(
      join(dir, `${name}Icon.tsx`),
      `${header}import { makeIcon } from "./make";\n\nexport const ${name}Icon = makeIcon({\n${styles.join("")}});\n`,
    );
  }
  console.log(`Icons written: ${Object.keys(USED).length}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main(join(fileURLToPath(import.meta.url), "..", ".."));
