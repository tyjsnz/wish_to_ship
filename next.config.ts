import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The container build opts into a self-contained server. Local `next start`
  // keeps the regular output so the documented development commands stay valid.
  output: process.env.NEXT_OUTPUT === "standalone" ? "standalone" : undefined,
  poweredByHeader: false,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
