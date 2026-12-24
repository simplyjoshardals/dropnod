import type { ButtonHTMLAttributes, ReactNode } from "react";

const base =
  "flex min-h-14 w-full items-center justify-center gap-2 rounded-control px-[16px] py-2 text-lead font-bold disabled:cursor-wait [&>svg]:shrink-0";
const variants = {
  primary: "bg-ink text-ground",
  secondary: "border-2 border-ink text-ink",
  /** Ends something for good (cancel, delete). The stop colour, as on a verdict. */
  danger: "bg-stop text-on-stop",
};

/** The look shared by buttons and links that look like buttons. */
export const buttonClasses = (variant: keyof typeof variants, extra = "") => `${base} ${variants[variant]} ${extra}`;

/** 56px tall, an icon plus a verb. While sending, change the label and keep the width. */
export function Button({
  variant = "primary",
  icon,
  children,
  className = "",
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: keyof typeof variants; icon?: ReactNode }) {
  return (
    <button {...rest} className={buttonClasses(variant, className)}>
      {icon}
      {children}
    </button>
  );
}
