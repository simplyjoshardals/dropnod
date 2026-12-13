import type { AnchorHTMLAttributes, ReactNode } from "react";
import { buttonClasses } from "./Button";

/**
 * A real link that looks like a button. Used for "open WhatsApp": a plain link keeps working in the
 * in-app browsers (X, Instagram) where scripted window.open calls are often blocked. It opens in a
 * new tab so the pass and its links stay on screen.
 */
export function LinkButton({
  variant = "primary",
  icon,
  children,
  ...rest
}: AnchorHTMLAttributes<HTMLAnchorElement> & { variant?: "primary" | "secondary"; icon?: ReactNode }) {
  return (
    <a {...rest} target="_blank" rel="noopener noreferrer" className={buttonClasses(variant, "text-center")}>
      {icon}
      {children}
    </a>
  );
}
