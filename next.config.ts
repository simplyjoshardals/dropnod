import type { NextConfig } from "next";
import { PHASE_DEVELOPMENT_SERVER } from "next/constants";

export default function config(phase: string): NextConfig {
  const isDev = phase === PHASE_DEVELOPMENT_SERVER;

  return {
    // Static export for builds only. `next dev` keeps a server so it can rewrite /api.
    output: isDev ? undefined : "export",
    trailingSlash: true,
    // In development, send /api to the local Worker without adding a trailing slash.
    ...(isDev && {
      skipTrailingSlashRedirect: true,
      rewrites: async () => [
        { source: "/api/:path*", destination: "http://127.0.0.1:8787/api/:path*" },
      ],
    }),
    images: { unoptimized: true },
    turbopack: {
      rules: {
        "*.css": { loaders: ["@tailwindcss/turbopack"], as: "*.css" },
      },
    },
  };
}
