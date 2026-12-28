import type { Metadata } from "next";
import localFont from "next/font/local";
import type { ReactNode } from "react";
import { HOME_PREVIEW_LINE, HOME_PREVIEW_TITLE, preview, SITE_DESCRIPTION, SITE_URL } from "@/lib/previews";
import "./globals.css";

// Self-hosted: no request to Google, and the build works offline.
const shoulders = localFont({
  src: "./fonts/big-shoulders-latin-800-normal.woff2",
  weight: "800",
  variable: "--font-shoulders",
  display: "swap",
});

const atkinson = localFont({
  src: [
    { path: "./fonts/atkinson-hyperlegible-latin-400-normal.woff2", weight: "400", style: "normal" },
    { path: "./fonts/atkinson-hyperlegible-latin-700-normal.woff2", weight: "700", style: "normal" },
  ],
  variable: "--font-atkinson",
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: "DropNod",
  description: SITE_DESCRIPTION,
  // Proves to Google Search Console that the site is ours. Public, and it must stay: Google checks it again later.
  verification: { google: "ALZDGDk04I4lwp05i-vyzoPomGvw_gNkJlKahVrXFPs" },
  ...preview(HOME_PREVIEW_TITLE, HOME_PREVIEW_LINE),
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${shoulders.variable} ${atkinson.variable}`}>
      <body>{children}</body>
    </html>
  );
}
