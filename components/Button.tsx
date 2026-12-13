import type { ButtonHTMLAttributes, ReactNode } from "react";

const base =
  "flex min-h-14 w-full items-center justify-center gap-2 rounded-control px-6 py-2 text-lead font-bold disabled:cursor-wait";
const variants = {
  primary: "bg-ink text-ground",
  secondary: "border-2 border-ink text-ink",
};

/** 56px tall, an icon plus a verb. While sending, change the label and keep the width. */
export function Button({
  variant = "primary",
  icon,
  children,
  className = "",
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: keyof typeof variants; icon?: ReactNode }) {
  return (
    <button {...rest} className={`${base} ${variants[variant]} ${className}`}>
      {icon}
      {children}
    </button>
  );
}
