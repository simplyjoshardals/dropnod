// Written by scripts/icons.mjs from Phosphor Icons (MIT). Do not edit.
import type { SVGProps } from "react";

export type IconProps<W extends string> = Omit<SVGProps<SVGSVGElement>, "children"> & { weight: W; size: number };

/** One icon, drawn as Phosphor draws it. `paths` holds only the styles the app uses, so another one is a type error. */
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
